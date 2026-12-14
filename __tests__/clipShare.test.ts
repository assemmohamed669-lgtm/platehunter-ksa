/**
 * 📤 «مشاركة» قدام كل مقطع في «التسجيل» — المالك (١١ ديسمبر ٢٠٢٦): «قدام كل مقطع المندوب بيسجله يقدر يعمل للمقطع دة
 * مشاركه … يشارك المقطع دة علي واتس اب اكنه مسجله علي تسجيل الموبايل … يبعت المقطع لحد يراجع ورا البرنامج».
 *
 *  · الآيفون بيسجّل m4a ⇒ بيتبعت زي ما هو (واتساب بيشغّله).
 *  · الأندرويد بيسجّل WebM/Opus ⇒ واتساب مابيشغّلوش ⇒ **إعادة تغليف** لـOgg/Opus (صيغة الفويس نوت بتاعة واتساب) من غير
 *    ما الصوت يتلمس (نفس الباكتات بالبايت).
 *  · كان السوبر أدمن الأول؛ المالك جرّبه واتفتح للكل ١٤ ديسمبر (`MJ_CLIP_SHARE_FOR_DELEGATES = true`).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { opusPacketSamples, oggCrc32, webmOpusToOgg } from "@/components/mujammaa/lib/webmToOgg";
import { clipShareFileName, clipShareFormat } from "@/components/mujammaa/lib/clipShare";
import { MJ_CLIP_SHARE_FOR_DELEGATES } from "@/lib/mujammaaAccess";

/* ───────────── بنّاء WebM صغير زي اللي بيطلّعه MediaRecorder في كروم/أندرويد ───────────── */

function vint(n: number): number[] {
  // حجم بـ٤ بايت (0x10 marker) — كفاية للاختبار
  return [0x10 | ((n >>> 24) & 0x0f), (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}
const UNKNOWN = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
function el(id: number[], body: number[]): number[] {
  return [...id, ...vint(body.length), ...body];
}
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u16le = (n: number) => [n & 0xff, (n >> 8) & 0xff];
const u32le = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];

const OPUS_HEAD = [...ascii("OpusHead"), 1, 1, ...u16le(312), ...u32le(48000), 0, 0, 0];

function simpleBlock(track: number, tc: number, payload: number[]): number[] {
  return el([0xa3], [0x80 | track, (tc >> 8) & 0xff, tc & 0xff, 0x80, ...payload]);
}

/** EBML + Segment (حجم مجهول) + Tracks + Clusters (حجم مجهول) — زي التسجيل الحي بالظبط */
function chromeWebm(packets: number[][], opts: { codec?: string; perCluster?: number } = {}): Uint8Array {
  const out: number[] = [];
  out.push(...el([0x1a, 0x45, 0xdf, 0xa3], el([0x42, 0x82], ascii("webm"))));
  out.push(0x18, 0x53, 0x80, 0x67, ...UNKNOWN);
  out.push(...el([0x15, 0x49, 0xa9, 0x66], el([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40])));
  const entry = [
    ...el([0xd7], [1]),
    ...el([0x86], ascii(opts.codec ?? "A_OPUS")),
    ...el([0x63, 0xa2], OPUS_HEAD),
    ...el([0xe1], el([0x9f], [1])),
  ];
  out.push(...el([0x16, 0x54, 0xae, 0x6b], el([0xae], entry)));
  const per = opts.perCluster ?? 3;
  for (let i = 0; i < packets.length; i += per) {
    out.push(0x1f, 0x43, 0xb6, 0x75, ...UNKNOWN);
    out.push(...el([0xe7], [0, 0, (i * 20) & 0xff]));
    packets.slice(i, i + per).forEach((p, j) => out.push(...simpleBlock(1, j * 20, p)));
  }
  return new Uint8Array(out);
}

/* ───────────── قارئ Ogg بسيط للتحقق ───────────── */

interface Page { type: number; granule: bigint; serial: number; seq: number; crcOk: boolean; packets: Uint8Array[] }
function readOgg(b: Uint8Array): Page[] {
  const pages: Page[] = [];
  let i = 0;
  while (i < b.length) {
    expect(String.fromCharCode(...b.subarray(i, i + 4))).toBe("OggS");
    const dv = new DataView(b.buffer, b.byteOffset + i);
    const nseg = b[i + 26];
    const lacing = b.subarray(i + 27, i + 27 + nseg);
    const bodyLen = lacing.reduce((a, x) => a + x, 0);
    const len = 27 + nseg + bodyLen;
    const copy = b.slice(i, i + len);
    copy[22] = copy[23] = copy[24] = copy[25] = 0;
    const packets: Uint8Array[] = [];
    let cur: number[] = [];
    let off = i + 27 + nseg;
    for (const l of lacing) {
      cur.push(...b.subarray(off, off + l));
      off += l;
      if (l < 255) { packets.push(new Uint8Array(cur)); cur = []; }
    }
    pages.push({
      type: b[i + 5],
      granule: dv.getBigUint64(6, true),
      serial: dv.getUint32(14, true),
      seq: dv.getUint32(18, true),
      crcOk: oggCrc32(copy) === dv.getUint32(22, true),
      packets,
    });
    i += len;
  }
  return pages;
}

/** CRC الـOgg بالطريقة البطيئة (بت ببت) — مرجع مستقل عن جدول الكود */
function slowCrc(data: Uint8Array): number {
  let crc = 0;
  for (const byte of data) {
    crc ^= byte << 24;
    for (let k = 0; k < 8; k++) crc = crc & 0x80000000 ? (crc << 1) ^ 0x04c11db7 : crc << 1;
    crc >>>= 0;
  }
  return crc >>> 0;
}

/** باكت Opus: TOC 0xF8 = CELT ٢٠ms فريم واحد (٩٦٠ عينة) */
const pkt = (n: number, len = 40) => [0xf8, ...Array.from({ length: len - 1 }, (_, k) => (n * 7 + k) & 0xff)];

describe("📦 WebM/Opus ⇒ Ogg/Opus (صيغة فويس نوت واتساب)", () => {
  it("🔴 CRC الـOgg مطابق للمرجع", () => {
    const d = new Uint8Array([79, 103, 103, 83, 0, 2, 1, 2, 3, 250, 128, 7]);
    expect(oggCrc32(d)).toBe(slowCrc(d));
  });

  it("🔴 مدة الباكت من بايت الـTOC", () => {
    expect(opusPacketSamples(new Uint8Array([0xf8]))).toBe(960);       // CELT 20ms × 1
    expect(opusPacketSamples(new Uint8Array([0xf9, 0]))).toBe(1920);    // CELT 20ms × 2
    expect(opusPacketSamples(new Uint8Array([0x08]))).toBe(960);        // SILK NB 20ms
    expect(opusPacketSamples(new Uint8Array([0x18]))).toBe(2880);       // SILK NB 60ms
    expect(opusPacketSamples(new Uint8Array([0xfb, 0x03]))).toBe(2880); // CELT 20ms × 3 (كود ٣)
    expect(opusPacketSamples(new Uint8Array([0x80]))).toBe(120);        // CELT 2.5ms
  });

  it("🔴 تسجيل حي (أحجام مجهولة): نفس الباكتات بالبايت + OpusHead + OpusTags + granule + EOS", () => {
    const packets = Array.from({ length: 10 }, (_, n) => pkt(n));
    const ogg = webmOpusToOgg(chromeWebm(packets));
    expect(ogg).not.toBeNull();
    const pages = readOgg(ogg!);
    expect(pages.every((p) => p.crcOk)).toBe(true);
    expect(pages.map((p) => p.seq)).toEqual(pages.map((_, i) => i));
    expect(new Set(pages.map((p) => p.serial)).size).toBe(1);
    // ١) OpusHead زي ما هو من CodecPrivate، صفحة لوحده بعلامة البداية
    expect(pages[0].type).toBe(0x02);
    expect([...pages[0].packets[0]]).toEqual(OPUS_HEAD);
    expect(pages[0].granule).toBe(0n);
    // ٢) OpusTags صفحة لوحده
    expect(String.fromCharCode(...pages[1].packets[0].subarray(0, 8))).toBe("OpusTags");
    expect(pages[1].packets).toHaveLength(1);
    // ٣) الصوت: نفس الباكتات بالترتيب وبالبايت
    const audio = pages.slice(2).flatMap((p) => p.packets.map((x) => [...x]));
    expect(audio).toEqual(packets);
    const last = pages[pages.length - 1];
    expect(last.type & 0x04).toBe(0x04);
    expect(last.granule).toBe(BigInt(10 * 960));
  });

  it("باكتات كتير ⇒ صفحات كتير، وكل صفحة granule بتاعها = العينات لحد آخر باكت فيها", () => {
    const packets = Array.from({ length: 400 }, (_, n) => pkt(n, 300)); // ٣٠٠ بايت = ٢ سيجمنت لكل باكت
    const pages = readOgg(webmOpusToOgg(chromeWebm(packets, { perCluster: 50 }))!);
    expect(pages.length).toBeGreaterThan(4);
    let seen = 0;
    for (const p of pages.slice(2)) {
      seen += p.packets.length;
      expect(p.granule).toBe(BigInt(seen * 960));
    }
    expect(seen).toBe(400);
  });

  it("باكت طوله مضاعف ٢٥٥ بالظبط بيتقفل صح (سيجمنت صفر في الآخر)", () => {
    const packets = [pkt(1, 255), pkt(2, 510), pkt(3, 10)];
    const pages = readOgg(webmOpusToOgg(chromeWebm(packets))!);
    expect(pages.slice(2).flatMap((p) => p.packets.map((x) => [...x]))).toEqual(packets);
  });

  it("🔴 مش Opus / مش WebM / فاضي ⇒ null (المشاركة بتبعت الأصلي)", () => {
    expect(webmOpusToOgg(chromeWebm([pkt(1)], { codec: "A_VORBIS" }))).toBeNull();
    expect(webmOpusToOgg(new Uint8Array([1, 2, 3, 4, 5]))).toBeNull();
    expect(webmOpusToOgg(chromeWebm([]))).toBeNull();
  });
});

describe("📤 صيغة واسم الملف اللي بيتشارك", () => {
  it("🔴 الآيفون m4a زي ما هو · الأندرويد WebM ⇒ ogg", () => {
    expect(clipShareFormat("audio/mp4")).toEqual({ ext: "m4a", type: "audio/mp4", remux: false });
    expect(clipShareFormat("audio/mp4;codecs=mp4a.40.2")).toEqual({ ext: "m4a", type: "audio/mp4", remux: false });
    expect(clipShareFormat("audio/webm;codecs=opus")).toEqual({ ext: "ogg", type: "audio/ogg", remux: true });
    expect(clipShareFormat("audio/webm")).toEqual({ ext: "ogg", type: "audio/ogg", remux: true });
    expect(clipShareFormat("audio/ogg;codecs=opus")).toEqual({ ext: "ogg", type: "audio/ogg", remux: false });
    expect(clipShareFormat("")).toEqual({ ext: "ogg", type: "audio/ogg", remux: true });
  });

  it("الاسم فيه التاريخ والوقت ورقم المقطع — زي تسجيل الموبايل", () => {
    const at = new Date(2026, 11, 11, 10, 25);
    const n = clipShareFileName({ startEpoch: at.getTime(), label: "مقطع 3" }, "m4a");
    expect(n).toBe("تسجيل 11-12-2026 10.25 مقطع 3.m4a"); // نفس شكل «مشاركة التسجيل»
    expect(clipShareFileName({ startEpoch: at.getTime(), label: 'م/ق:3' }, "ogg")).not.toMatch(/[\\/:*?"<>|]/);
  });
});

describe("🔌 التوصيل — السوبر أدمن الأول", () => {
  const read = (...p: string[]) => readFileSync(join(process.cwd(), ...p), "utf8").replace(/\r\n/g, "\n");
  const LIST = read("components", "mujammaa", "components", "ClipList.tsx");
  const PAGE = read("components", "mujammaa", "pages", "BatchPage.tsx");
  const SECTION = read("components", "mujammaa", "MujammaaSection.tsx");
  const REG = read("app", "(app)", "registration", "page.tsx");

  it("🟢 مفتوح للكل بعد تجربة المالك (١٤ ديسمبر: «انا جربته وشغال افتحه للكل»)", () => {
    expect(MJ_CLIP_SHARE_FOR_DELEGATES).toBe(true);
    expect(REG).toMatch(/canShareClip=\{superOk \|\| MJ_CLIP_SHARE_FOR_DELEGATES\}/);
    expect(SECTION).toMatch(/canShareClip=\{canShareClip\}/);
  });

  it("🔴 الزرار قدام كل مقطع (لو فيه صوت) وبيوصل لـshareClip", () => {
    expect(LIST).toMatch(/onShare && \(/);
    expect(LIST).toMatch(/onClick=\{\(\) => onShare\(c\.id\)\}/);
    expect(LIST).toMatch(/disabled=\{!canPlay\(c\) \|\| sharingId === c\.id\}/);
    expect(PAGE).toMatch(/onShare=\{canShareClip \? \(id\) => void shareClip\(id\) : undefined\}/);
  });
});
