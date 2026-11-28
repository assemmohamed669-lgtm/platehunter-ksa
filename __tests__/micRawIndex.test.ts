/**
 * 🎯 (المالك ٢٩ نوفمبر: «شوف كدة حد دخل وسجل») بعد #562 الوسيط رفض ١٢ نافذة «ماطابقتش» (٤١٢) في أول جلسات حقيقية — وكلها
 * جلسات أطول من ٩٠ث. السبب: الميك بيكتب في ذاكرتين (المعالجة `chunks` والخام `rawChunks`) من نقطتين منفصلين، وكل واحدة بتتقصّ
 * لوحدها لما توصل ٩٠ث — بس القصّ من الخام كان بيتحسب بعدّاد **المعالجة** (`droppedSamples`). لو قطعة الخام وصلت قبل قطعة
 * المعالجة بلحظة (وده بيحصل)، نفس رقم العيّنة بيشاور على صوت متزحزح ١٠٢٤ عيّنة (٦٤ms) ⇒ النافذة المتبعتة للوسيط مش في مكانها.
 * هنا: الخام بعدّاده هو ⇒ رقم العيّنة يشاور على نفس الصوت دايماً، مهما كان ترتيب وصول القطع.
 */
import { describe, expect, it } from "vitest";
import { LIVE_CHUNK_SAMPLES, LIVE_RING_SECONDS, MicEngine } from "@/lib/micEngine";

const RATE = 16000;
const SCALE = 2 ** 20;
/** قيمة كل عيّنة خام = رقمها المطلق (مضبوطة بالبِت في float32) ⇒ نعرف كل عيّنة جت منين */
const rawChunk = (start: number) => {
  const c = new Float32Array(LIVE_CHUNK_SAMPLES);
  for (let i = 0; i < c.length; i++) c[i] = ((start + i) % SCALE) / SCALE;
  return c;
};
const procChunk = () => new Float32Array(LIVE_CHUNK_SAMPLES).fill(0.01);

function liveMic() {
  const m = new MicEngine({ mode: "live" });
  const p = m as unknown as { running: boolean; actualSampleRate: number; handleChunk(c: Float32Array): void; handleRawChunk(c: Float32Array): void };
  p.running = true;
  p.actualSampleRate = RATE;
  return { m, p };
}

function expectAligned(m: MicEngine, fromSec: number, toSec: number) {
  const s = m.sliceRaw(fromSec, toSec, 0.2)!;
  expect(s).not.toBeNull();
  for (let j = 0; j < s.raw.length; j += 97) expect(Math.round(s.raw[j] * SCALE)).toBe((s.a + j) % SCALE);
  expect(Math.round(s.raw[s.raw.length - 1] * SCALE)).toBe((s.b - 1) % SCALE);
  return s;
}

describe("رقم العيّنة الخام بيشاور على نفس الصوت دايماً (`sliceRaw` — «الجديد بس» و«طبق الأصل»)", () => {
  it("بعد ما الذاكرة تتملي (٩٠ث+) والخام سابق المعالجة بقطعة ⇒ لسه متطابق", () => {
    const { m, p } = liveMic();
    const total = Math.ceil(((LIVE_RING_SECONDS + 20) * RATE) / LIVE_CHUNK_SAMPLES);
    let n = 0;
    for (; n < total; n++) {
      p.handleRawChunk(rawChunk(n * LIVE_CHUNK_SAMPLES));
      // اللحظة اللي بين قطعة الخام وقطعة المعالجة — النافذة بتتقصّ هنا أحياناً في الشارع
      if (n * LIVE_CHUNK_SAMPLES > (LIVE_RING_SECONDS + 5) * RATE && n % 7 === 0) {
        const now = (n * LIVE_CHUNK_SAMPLES) / RATE;
        expectAligned(m, now - 5.6, now - 0.2);
      }
      p.handleChunk(procChunk());
    }
    const now = (n * LIVE_CHUNK_SAMPLES) / RATE;
    expectAligned(m, now - 5.6, now - 0.2);
  });

  it("نفس الرقم في لحظتين مختلفتين (قبل وبعد وصول قطعة المعالجة) ⇒ نفس العيّنات بالظبط", () => {
    const { m, p } = liveMic();
    const total = Math.ceil(((LIVE_RING_SECONDS + 10) * RATE) / LIVE_CHUNK_SAMPLES);
    for (let n = 0; n < total; n++) { p.handleRawChunk(rawChunk(n * LIVE_CHUNK_SAMPLES)); p.handleChunk(procChunk()); }
    const now = (total * LIVE_CHUNK_SAMPLES) / RATE;
    const before = m.sliceRaw(now - 6, now - 1, 0.2)!;
    p.handleRawChunk(rawChunk(total * LIVE_CHUNK_SAMPLES));       // الخام وصل…
    const mid = m.sliceRaw(now - 6, now - 1, 0.2)!;              // …والنافذة اتقصّت قبل المعالجة
    p.handleChunk(procChunk());
    const after = m.sliceRaw(now - 6, now - 1, 0.2)!;
    for (const s of [mid, after]) {
      const lo = Math.max(before.a, s.a), hi = Math.min(before.b, s.b);
      expect(hi - lo).toBeGreaterThan(RATE * 4);
      expect(Array.from(s.raw.subarray(lo - s.a, hi - s.a))).toEqual(Array.from(before.raw.subarray(lo - before.a, hi - before.a)));
    }
  });

  it("أول ٩٠ث (مافيش قصّ) ⇒ زي النهارده بالظبط", () => {
    const { m, p } = liveMic();
    for (let n = 0; n < 600; n++) { p.handleRawChunk(rawChunk(n * LIVE_CHUNK_SAMPLES)); p.handleChunk(procChunk()); }
    const s = expectAligned(m, 20, 25.4);
    expect(s.a).toBe(Math.floor(19.8 * RATE));
    expect(s.b).toBe(Math.ceil(25.6 * RATE));
  });

  it("`sliceWav(..., true)` = نفس عيّنات `sliceRaw` بعد التعلية (الموبايل والوسيط على نفس النافذة)", async () => {
    const { m, p } = liveMic();
    const total = Math.ceil(((LIVE_RING_SECONDS + 10) * RATE) / LIVE_CHUNK_SAMPLES);
    for (let n = 0; n < total; n++) { p.handleRawChunk(rawChunk(n * LIVE_CHUNK_SAMPLES)); if (n < total - 1) p.handleChunk(procChunk()); }
    const now = (total * LIVE_CHUNK_SAMPLES) / RATE - 0.5;
    const { appPcm } = await import("@/lib/voiceDeltaFix");
    const s = m.sliceRaw(now - 5.4, now, 0.2)!;
    const wav = m.sliceWav(now - 5.4, now, 0.2, true)!;
    const pcm = new Int16Array((await wav.arrayBuffer()).slice(44));
    expect(Array.from(pcm)).toEqual(Array.from(appPcm(s.raw)));
  });
});
