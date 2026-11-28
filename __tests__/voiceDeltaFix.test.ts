/**
 * 🎯 «طبق الأصل» (`lib/voiceDeltaFix.ts`) — المالك (٢٨ نوفمبر ٢٠٢٦): «… من غير ما نخسر دقه البرنامج او حاجه تتأثر».
 *
 * مقيس: كوهير بيدّي نفس النص لنفس النافذة ٤٠/٤٠، بس للنافذة اللي الوسيط بيبنيها (فرق تقريب في ~٠.١٪ من العيّنات) ٣٧/٤٠.
 * فالموبايل بيحسب **نفس اللي الوسيط هيبنيه**، ويبعت الفرق (تصحيحات) + بصمة نافذته ⇒ الوسيط يطلّع نفس البايتات بالظبط
 * أو يرفض (٤١٢) والموبايل يبعت كامل.
 *
 * `fixtures/deltaFixParity.json` متولّد من `serving/delta_gateway.py` نفسه (بايثون) — يعني الاختبار ده بيثبت إن حساب
 * الموبايل والوسيط **نفس الأرقام بالبِت** (مش بس إن كل واحد متّسق مع نفسه).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { encodeWav, normalizePeak } from "@/lib/wav";
import { quantize24 } from "@/lib/voiceDelta";
import {
  FIX_MAX_BYTES, VOICE_DELTA_EXACT_FOR_ALL, appPcm, crc32, decodeFix, encodeFix, exactFor, exactQuery, gatewayPcm,
  pcmCrcHex, voiceDeltaExactFor,
} from "@/lib/voiceDeltaFix";

const fx = JSON.parse(readFileSync(path.join(process.cwd(), "__tests__/fixtures/deltaFixParity.json"), "utf8")) as {
  cases: { name: string; raw: string; q24: string; gw: string; app: string; fix: string; crc: string; ndiff: number }[];
};
const bytes = (b64: string) => new Uint8Array(Buffer.from(b64, "base64"));
const f32 = (b64: string) => { const u = bytes(b64); return new Float32Array(u.buffer, u.byteOffset, u.byteLength / 4).slice(); };
const i32 = (b64: string) => { const u = bytes(b64); return new Int32Array(u.buffer, u.byteOffset, u.byteLength / 4).slice(); };
const i16 = (b64: string) => { const u = bytes(b64); return new Int16Array(u.buffer, u.byteOffset, u.byteLength / 2).slice(); };

describe("مين", () => {
  it("للكل (المالك ٢٩ نوفمبر بعد المراجعة)", () => {
    expect(VOICE_DELTA_EXACT_FOR_ALL).toBe(true);
    expect(voiceDeltaExactFor(true)).toBe(true);
    expect(voiceDeltaExactFor(false)).toBe(true);
  });
});

describe("أوطى صوت بيعدّي بوابة السكوت (قمة ‎-22dB‎ ≈ ٠.٠٨) — التصحيح لسه صغير", () => {
  it("نافذة ٥.٨ث بقمة ٠.٠٧٩٤ ⇒ exactFor مش null والتصحيح أصغر بكتير من الحد", () => {
    // ضوضاء + نغمة (شبه صوت حقيقي) بقمة على حد بوابة السكوت بالظبط — أعلى تعلية ممكنة (~١٢×)
    const n = Math.round(5.8 * 16000);
    const raw = new Float32Array(n);
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
    for (let i = 0; i < n; i++) raw[i] = 0.5 * Math.sin(i * 0.07) * Math.sin(i * 0.0011) + 0.3 * rnd();
    let pk = 0;
    for (const v of raw) pk = Math.max(pk, Math.abs(v));
    for (let i = 0; i < n; i++) raw[i] = Math.fround((raw[i] * 0.0794) / pk);
    const e = exactFor(raw);
    expect(e).not.toBeNull();
    expect(e!.fix.length).toBeLessThan(FIX_MAX_BYTES / 2);
    // والتصحيح بيرجّع نفس بايتات الموبايل بالظبط
    const gw = gatewayPcm(e!.q);
    for (const [i, d] of decodeFix(e!.fix, gw.length)!) gw[i] += d;
    expect(pcmCrcHex(gw)).toBe(pcmCrcHex(appPcm(raw)));
    expect(Array.from(gw)).toEqual(Array.from(appPcm(raw)));
  });
});

describe("نفس أرقام الوسيط (بايثون) بالبِت", () => {
  for (const c of fx.cases) {
    it(`${c.name}: الموبايل = اللي بيبعته النهارده · الوسيط = اللي بايثون بيبنيه · التصحيح والبصمة نفسهم`, () => {
      const raw = f32(c.raw);
      const q = quantize24(raw);
      expect(Array.from(q)).toEqual(Array.from(i32(c.q24)));
      expect(Array.from(appPcm(raw))).toEqual(Array.from(i16(c.app)));
      expect(Array.from(gatewayPcm(q))).toEqual(Array.from(i16(c.gw)));
      expect(Array.from(encodeFix(appPcm(raw), gatewayPcm(q)) ?? [])).toEqual(Array.from(bytes(c.fix)));
      expect(pcmCrcHex(appPcm(raw))).toBe(c.crc);
    });
  }

  it("appPcm = بيانات الـWAV اللي الموبايل بيبعتها النهارده (encodeWav(normalizePeak(raw))) بالبايت", async () => {
    const raw = f32(fx.cases[2].raw);
    const wav = new Uint8Array(await encodeWav(normalizePeak(raw), 16000).arrayBuffer());
    const pcm = appPcm(raw);
    expect(Array.from(wav.subarray(44))).toEqual(Array.from(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)));
  });
});

describe("التصحيحات", () => {
  it("فك التصحيح على نافذة الوسيط ⇒ نافذة الموبايل بالظبط", () => {
    for (const c of fx.cases) {
      const app = i16(c.app), gw = i16(c.gw);
      const fix = encodeFix(app, gw)!;
      const out = Int16Array.from(gw);
      for (const [i, d] of decodeFix(fix, gw.length)!) out[i] += d;
      expect(Array.from(out)).toEqual(Array.from(app));
    }
  });

  it("مسافات كبيرة (varint متعدد البايتات) وفروق سالبة", () => {
    const gw = new Int16Array(100_000);
    const app = Int16Array.from(gw);
    app[0] = 1; app[200] = -1; app[70_000] = 2; app[99_999] = -3;
    const fix = encodeFix(app, gw)!;
    expect(decodeFix(fix, gw.length)).toEqual([[0, 1], [200, -1], [70_000, 2], [99_999, -3]]);
  });

  it("مافيش فروق ⇒ تصحيح فاضي · فرق أكبر من بايت أو تصحيح ضخم ⇒ null (الطريق القديم)", () => {
    const a = new Int16Array(10);
    expect(encodeFix(a, a)?.length).toBe(0);
    const b = Int16Array.from(a); b[3] = 500;
    expect(encodeFix(b, a)).toBeNull();
    const many = new Int16Array(FIX_MAX_BYTES * 2); const z = new Int16Array(many.length);
    for (let i = 0; i < many.length; i++) many[i] = 1;
    expect(encodeFix(many, z)).toBeNull();
  });

  it("CRC32 القياسي (نفس zlib.crc32 في بايثون)", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    expect(pcmCrcHex(new Int16Array(0))).toBe("00000000");
  });

  it("exactFor: الأرقام اللي هتتبعت + التصحيح + البصمة — والرابط", () => {
    const raw = f32(fx.cases[1].raw);
    const e = exactFor(raw)!;
    expect(Array.from(e.q)).toEqual(Array.from(quantize24(raw)));
    expect(Array.from(e.fix)).toEqual(Array.from(bytes(fx.cases[1].fix)));
    expect(e.h).toBe(fx.cases[1].crc);
    expect(exactQuery(e)).toBe(`&c=${e.fix.length}&h=${e.h}`);
  });
});
