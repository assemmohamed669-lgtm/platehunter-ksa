/**
 * 🗜️ توفير نت Voice PRO — المرحلة التانية (المالك ٢٨ نوفمبر ٢٠٢٦: «اة اعمل كدة وقيس وشوف اكتر حاجه نقدر ننزل فيها في حجم
 * استخدام النت من غير ما نخسر دقه البرنامج او حاجه تتأثر»).
 *
 *  ١. 🐞 «الجديد بس» كان بيتقفل دقيقة كاملة كل ما نافذة النطق الكامل تيجي جوّه صوت اتبعت خلاص (جسم فاضي ⇒
 *     `postAudioForPlate` بيرجّع null من غير كود ⇒ «الوسيط واقع»). مقيس: ~٤٠٪ بس من النوافذ كانت ماشية على الوسيط.
 *  ٢. 🏷️ سؤال النوع كان بيرفع النافذة كاملة تاني (٢–٣ مرات لكل لوحة ⇒ ~٣٥٪ من النت) — صوتها عند الوسيط أصلاً.
 * الاتنين: نفس الصوت اللي الموديل/كوهير بيسمعه بالظبط، وأي مشكلة ⇒ الطريق القديم. للسوبر أدمن الأول.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { postAudioForPlate } from "@/lib/plateJudgeClient";
import { VOICE_DELTA_EMPTY_FOR_ALL, voiceDeltaEmptyFor } from "@/lib/voiceDelta";
import {
  TYPE_DELTA_OFF_MS, TYPE_DELTA_TIMEOUT_MS, TYPE_DELTA_URL, TypeDeltaGate, TypeNetBytes, VOICE_TYPE_DELTA_FOR_ALL,
  postTypeDelta, typeDeltaOutcome, typeDeltaUrl, voiceTypeDeltaFor,
} from "@/lib/voiceTypeDelta";

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

describe("مين (السوبر أدمن الأول — قاعدة المالك)", () => {
  it("الجسم الفاضي و سؤال النوع عبر الوسيط: السوبر أدمن بس لحد ما المالك يجرّب", () => {
    expect(VOICE_DELTA_EMPTY_FOR_ALL).toBe(false);
    expect(voiceDeltaEmptyFor(true)).toBe(true);
    expect(voiceDeltaEmptyFor(false)).toBe(false);
    expect(VOICE_TYPE_DELTA_FOR_ALL).toBe(false);
    expect(voiceTypeDeltaFor(true)).toBe(true);
    expect(voiceTypeDeltaFor(false)).toBe(false);
  });
});

describe("postAudioForPlate — الجسم الفاضي", () => {
  it("من غير allowEmpty: زي النهارده — مابيبعتش", async () => {
    const f = vi.fn(async () => okJson({ plate: "", accepted: false }));
    const r = await postAudioForPlate(new Blob([]), { transcribeUrl: "https://x/d/transcribe", token: "t", fetchImpl: f as never });
    expect(r).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
  it("allowEmpty: بيبعت الطلب (الوسيط بيبني النافذة من اللي عنده) ويرجّع الرد", async () => {
    const f = vi.fn(async () => okJson({ plate: "رقع8295", accepted: true }));
    const r = await postAudioForPlate(new Blob([]), {
      transcribeUrl: "https://x/d/transcribe?sid=abcdefgh12&a=0&b=10&u=10&rate=16000", token: "t", fetchImpl: f as never,
      allowEmpty: true, attempts: 1,
    });
    expect(f).toHaveBeenCalledTimes(1);
    expect(r?.plate).toBe("رقع8295");
  });
});

describe("سؤال النوع عبر الوسيط", () => {
  it("الرابط بالمدى المطلق للنافذة", () => {
    expect(TYPE_DELTA_URL).toBe("https://batch.qannas-ksa.com/d/type");
    expect(typeDeltaUrl(TYPE_DELTA_URL, { sid: "abcdefgh12", a: 24000, b: 110400, rate: 16000 }))
      .toBe("https://batch.qannas-ksa.com/d/type?sid=abcdefgh12&a=24000&b=110400&rate=16000");
  });

  it("الرد ⇒ القرار: ٢٠٠ نستخدمه · ٥٠٣ كوهير مزحوم (نفس السيرفر — مانرفعش تاني) · ٤٠٩ الصوت مش عنده (القديم) · غيره/نت ⇒ القديم + دقيقة", () => {
    expect(typeDeltaOutcome(200)).toBe("use");
    expect(typeDeltaOutcome(503)).toBe("busy");
    expect(typeDeltaOutcome(409)).toBe("missing");
    for (const s of [401, 404, 500, 502, 400]) expect(typeDeltaOutcome(s)).toBe("down");
    expect(typeDeltaOutcome(null)).toBe("down");
  });

  it("الوسيط مش تمام ⇒ دقيقة على الطريق القديم", () => {
    const g = new TypeDeltaGate();
    expect(g.usable(1000)).toBe(true);
    g.down(1000);
    expect(TYPE_DELTA_OFF_MS).toBe(60_000);
    expect(g.usable(1000 + TYPE_DELTA_OFF_MS - 1)).toBe(false);
    expect(g.usable(1000 + TYPE_DELTA_OFF_MS)).toBe(true);
  });

  it("الطلب: POST جسمه فاضي + المفتاح في Authorization (زي الطريق القديم)", async () => {
    const f = vi.fn(async (_u: string, _i: RequestInit) => okJson({ ok: true, text: "ونيت" }));
    const r = await postTypeDelta({ sid: "abcdefgh12", a: 0, b: 86400, rate: 16000 }, "tok", { fetchImpl: f as never });
    expect(r?.status).toBe(200);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://batch.qannas-ksa.com/d/type?sid=abcdefgh12&a=0&b=86400&rate=16000");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(init.body).toBeUndefined();
  });

  it("النت وقع / المهلة خلصت ⇒ null (الصفحة ترجع للطريق القديم) — مابيرميش", async () => {
    const boom = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
    expect(await postTypeDelta({ sid: "abcdefgh12", a: 0, b: 10, rate: 16000 }, "tok", { fetchImpl: boom as never })).toBeNull();
    const hang = vi.fn((_u: string, i: RequestInit) => new Promise<Response>((_, rej) => {
      i.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")));
    }));
    const t0 = Date.now();
    expect(await postTypeDelta({ sid: "abcdefgh12", a: 0, b: 10, rate: 16000 }, "tok", { fetchImpl: hang as never, timeoutMs: 50 })).toBeNull();
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(TYPE_DELTA_TIMEOUT_MS).toBeLessThanOrEqual(4000);   // مهلة السؤال كله ٨ث ⇒ يفضل وقت للطريق القديم
  });

  it("لو السؤال كله اتلغى (المهلة الكبيرة) ⇒ طلب الوسيط يتلغى معاه", async () => {
    const outer = new AbortController();
    const hang = vi.fn((_u: string, i: RequestInit) => new Promise<Response>((_, rej) => {
      i.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")));
    }));
    const p = postTypeDelta({ sid: "abcdefgh12", a: 0, b: 10, rate: 16000 }, "tok", { fetchImpl: hang as never, signal: outer.signal, timeoutMs: 10_000 });
    outer.abort();
    expect(await p).toBeNull();
  });

  it("عدّاد نت النوع للصندوق: كان هيترفع كام · اترفع كام · كام سؤال عبر الوسيط", () => {
    const b = new TypeNetBytes();
    b.add(172_844, 0, true);
    b.add(172_844, 100_000, false);
    expect(b.snapshot()).toEqual({ asks: 2, delta: 1, wavKB: 338, sentKB: 98, pct: 29 });
  });
});

describe("الربط", () => {
  const E = readFileSync(path.join(process.cwd(), "lib/voicexEngine.ts"), "utf8").replace(/\r\n/g, "\n");
  const P = readFileSync(path.join(process.cwd(), "app/(app)/registration-v2/page.tsx"), "utf8").replace(/\r\n/g, "\n");
  const D = readFileSync(path.join(process.cwd(), "lib/deviceDiag.ts"), "utf8").replace(/\r\n/g, "\n");

  it("المحرّك: الجسم الفاضي مسموح لطلب الوسيط بس (بالفلاج)", () => {
    expect(E).toMatch(/deltaEmpty\?: boolean;/);
    expect(E).toMatch(/const deltaEmptyOn = opts\.deltaEmpty === true;/);
    expect(E).toMatch(/timeoutMs: DELTA_TIMEOUT_MS, attempts: 1, allowEmpty: deltaEmptyOn(?: \|\| exactOn)?,/);
  });

  it("المحرّك: النافذة بتتسلّم للصفحة ومعاها مداها عند الوسيط (لو ماشية عليه)", () => {
    expect(E).toMatch(/onAudioWindow\?: \(wav: Blob, tMs: number, ref\?: TypeDeltaRef\) => void;/);
    const iDelta = E.indexOf("mic.sliceRaw(fromSec, toSec, 0.2) : null;");
    const iWin = E.indexOf("opts.onAudioWindow?.(wav, tMs,");
    expect(iDelta).toBeGreaterThan(0);
    expect(iWin).toBeGreaterThan(iDelta);   // المدى بيتحسب الأول
    expect(E).toMatch(/opts\.onAudioWindow\?\.\(wav, tMs, delta && deltaState \? \{\s*sid: deltaState\.sid, a: delta\.a, b: delta\.b, rate: delta\.rate,/);
  });

  it("الصفحة: الفلاجات + سؤال النوع عبر الوسيط الأول وبعدين القديم + العدّاد في الصندوق", () => {
    expect(P).toMatch(/deltaEmpty: voiceDeltaEmptyFor\(isSuperRef\.current\)/);
    expect(P).toMatch(/if \(ref\?\.h && voiceTypeDeltaFor\(isSuperRef\.current\) && typeDeltaGateRef\.current\.usable\(Date\.now\(\)\)\)/);
    expect(P).toMatch(/const r = await postTypeDelta\(ref, token, \{ signal: ac\.signal \}\);/);
    expect(P).toMatch(/if \(o === "use" \|\| o === "busy"\) \{ res = r; typeBytesRef\.current\.add\(wav\.size, ref\.fix\?\.length \?\? 0, true\); \}/);
    expect(P).toMatch(/else if \(o === "down"\) typeDeltaGateRef\.current\.down\(Date\.now\(\)\);/);
    expect(P).toMatch(/if \(!res\) \{/);
    expect(P).toMatch(/diagNote\("rv2-type-bytes", t\)/);
    expect(D).toMatch(/"rv2-type-bytes"/);
  });
});

describe("🎯 طبق الأصل — الربط", () => {
  const E = readFileSync(path.join(process.cwd(), "lib/voicexEngine.ts"), "utf8").replace(/\r\n/g, "\n");
  const P = readFileSync(path.join(process.cwd(), "app/(app)/registration-v2/page.tsx"), "utf8").replace(/\r\n/g, "\n");
  const T = readFileSync(path.join(process.cwd(), "lib/voiceTypeDelta.ts"), "utf8").replace(/\r\n/g, "\n");

  it("المحرّك: لو طبق الأصل شغّال ومش متاح للنافذة دي ⇒ مابنستخدمش الوسيط خالص (الطريق القديم)", () => {
    expect(E).toMatch(/exact\?: boolean;/);
    expect(E).toMatch(/const exactOn = opts\.exact === true && deltaState !== null;/);
    expect(E).toMatch(/if \(delta && exactOn\) \{\s*let ex: DeltaExact \| null = null;\s*try \{ ex = exactFor\(delta\.raw\); \} catch \{ ex = null; \}\s*delta = ex \? \{ \.\.\.delta, exact: ex \} : null;/);
  });

  it("المحرّك: الجسم = الجديد + التصحيح، والرابط فيه c/h — والمدى للنوع معاه التصحيح والبصمة", () => {
    expect(E).toMatch(/const q = delta\.exact \? delta\.exact\.q\.subarray\(u - delta\.a\) : quantize24\(delta\.raw\.subarray\(u - delta\.a\)\);/);
    expect(E).toMatch(/const dBody = new Blob\(\[up as BlobPart, \(delta\.exact\?\.fix \?\? new Uint8Array\(0\)\) as BlobPart\], \{ type: "audio\/flac" \}\);/);
    expect(E).toMatch(/transcribeUrl: deltaUrl\(DELTA_URL, deltaState\.sid, \{ a: delta\.a, b: delta\.b, u, rate: delta\.rate \}\) \+ \(delta\.exact \? exactQuery\(delta\.exact\) : ""\),/);
    expect(E).toMatch(/allowEmpty: deltaEmptyOn \|\| exactOn,/);
    expect(E).toMatch(/\.\.\.\(delta\.exact \? \{ fix: delta\.exact\.fix, h: delta\.exact\.h \} : \{\}\)/);
  });

  it("المحرّك: البصمة ماطابقتش (٤١٢) ⇒ دقيقة على القديم، وتالت مرة ⇒ الجلسة كلها على القديم", () => {
    expect(E).toMatch(/else if \(dErr === "http_412"\) \{ deltaMismatch \+= 1; if \(deltaMismatch >= 3\) deltaState\.kill\(\); else deltaState\.down\(Date\.now\(\)\); \}/);
  });

  it("سؤال النوع عبر الوسيط بس لو النافذة طبق الأصل (فيها بصمة) — والطلب بيحمل التصحيح والبصمة", () => {
    expect(P).toMatch(/if \(ref\?\.h && voiceTypeDeltaFor\(isSuperRef\.current\) && typeDeltaGateRef\.current\.usable\(Date\.now\(\)\)\)/);
    expect(T).toMatch(/fix\?: Uint8Array; h\?: string/);
    expect(P).toMatch(/exact: voiceDeltaExactFor\(isSuperRef\.current\)/);
  });
});
