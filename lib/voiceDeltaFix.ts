/**
 * ══════════════════════════════════════════════════════════════════════
 *  🎯 «الجديد بس» **طبق الأصل** — الوسيط بيطلّع نفس بايتات الموبايل بالظبط أو مابيبعتش (المالك ٢٨ نوفمبر ٢٠٢٦)
 * ══════════════════════════════════════════════════════════════════════
 * المالك: «اة اعمل كدة وقيس وشوف اكتر حاجه نقدر ننزل فيها في حجم استخدام النت من غير ما نخسر دقه البرنامج او حاجه تتأثر».
 *
 * الوسيط (`serving/delta_gateway.py`) بيبني النافذة من الخام بعد تقريبه لـ٢٤-بت، فبيطلع مختلف عن نافذة الموبايل في ~٠.١٪ من
 * العيّنات بخطوة واحدة (١/٣٢٧٦٨). موديل اللوحات ماحسّش (٣٠٠/٣٠٠ + ١٧١/١٧١)، بس **كوهير حسّ**: نفس النافذة مرتين ⇒ نفس النص
 * ٤٠/٤٠، والمبنية عند الوسيط ⇒ ٣٧/٤٠. فهنا:
 *  ١. الموبايل بيحسب **نفس اللي الوسيط هيبنيه** (`gatewayPcm` — نفس الحساب بالبِت، مثبوت باختبار على أرقام بايثون نفسه).
 *  ٢. الفرق عن نافذته (`appPcm` = نفس بايتات الـWAV النهارده) بيتبعت **تصحيحات** (~٢٠٠ بايت) + **بصمة** CRC32 لنافذته.
 *  ٣. الوسيط بيصحّح ويتأكد من البصمة ⇒ الموديل وكوهير بيسمعوا **نفس البايتات بالظبط**. ماطابقتش ⇒ ٤١٢ والنافذة كاملة زي النهارده.
 */
import { floatToPcm16, normalizePeak } from "./wav";
import { quantize24 } from "./voiceDelta";

/**
 * 🟢 للكل — المالك (٢٩ نوفمبر ٢٠٢٦) بعد المراجعة: «لو ملقتش فيه اي تأثير سلبي … انشر للكل». مقيس على المحرّك الحقيقي: ٣٧٤/٣٧٤
 * نافذة طابقت البصمة، وأوطى صوت بيعدّي بوابة السكوت تصحيحه ≤ ٢.٧ك (الحد ٨ك). الرجوع: هنا `false`.
 */
export const VOICE_DELTA_EXACT_FOR_ALL = true;

export function voiceDeltaExactFor(isSuper: boolean): boolean {
  return VOICE_DELTA_EXACT_FOR_ALL || isSuper === true;
}

const SCALE24 = 8388607;
/** أكبر تصحيح يستاهل (أكبر من كده ⇒ الطريق القديم). النافذة الحقيقية ~٢٠٠ بايت. */
export const FIX_MAX_BYTES = 8192;

/** نافذة الموبايل النهارده لعيّنات خام (= بيانات `encodeWav(normalizePeak(raw))` بالبايت). */
export function appPcm(raw: Float32Array): Int16Array {
  return floatToPcm16(normalizePeak(raw));
}

/** اللي الوسيط هيبنيه من أرقام ٢٤-بت (`build_pcm` في الوسيط: ÷٨٣٨٨٦٠٧ ⇒ float32 ⇒ نفس التعلية). */
export function gatewayPcm(q24: Int32Array): Int16Array {
  const x = new Float32Array(q24.length);
  for (let i = 0; i < q24.length; i++) x[i] = q24[i] / SCALE24;
  return floatToPcm16(normalizePeak(x));
}

/** لكل عيّنة مختلفة: varint(المسافة من اللي قبلها، أول واحدة من ‎-1‎) + int8(الفرق). فرق > ١٢٧ أو تصحيح ضخم ⇒ null. */
export function encodeFix(app: Int16Array, gw: Int16Array): Uint8Array | null {
  if (app.length !== gw.length) return null;
  const out: number[] = [];
  let prev = -1;
  for (let i = 0; i < app.length; i++) {
    const d = app[i] - gw[i];
    if (d === 0) continue;
    if (d > 127 || d < -128) return null;
    let gap = i - prev;
    prev = i;
    for (;;) {
      const b = gap & 0x7f;
      gap >>>= 7;
      out.push(gap ? b | 0x80 : b);
      if (!gap) break;
    }
    out.push(d & 0xff);
    if (out.length > FIX_MAX_BYTES) return null;
  }
  return Uint8Array.from(out);
}

/** عكس `encodeFix` (نفس اللي الوسيط بيعمله) — للاختبارات. */
export function decodeFix(fix: Uint8Array, n: number): Array<[number, number]> | null {
  const res: Array<[number, number]> = [];
  let i = -1;
  let p = 0;
  while (p < fix.length) {
    let gap = 0;
    let shift = 0;
    for (;;) {
      if (p >= fix.length || shift > 28) return null;
      const b = fix[p++];
      gap |= (b & 0x7f) << shift;
      shift += 7;
      if (!(b & 0x80)) break;
    }
    if (p >= fix.length || gap < 1) return null;
    const d = fix[p] > 127 ? fix[p] - 256 : fix[p];
    p++;
    i += gap;
    if (i >= n) return null;
    res.push([i, d]);
  }
  return res;
}

let CRC_TABLE: Uint32Array | null = null;

/** CRC32 القياسي (نفس `zlib.crc32`). */
export function crc32(bytes: Uint8Array): number {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** بصمة عيّنات النافذة (little-endian زي الـWAV) — ٨ حروف hex. */
export function pcmCrcHex(pcm: Int16Array): string {
  const le = new Uint8Array(pcm.length * 2);
  const v = new DataView(le.buffer);
  for (let i = 0; i < pcm.length; i++) v.setInt16(i * 2, pcm[i], true);
  return crc32(le).toString(16).padStart(8, "0");
}

export interface DeltaExact { q: Int32Array; fix: Uint8Array; h: string }

/** كل اللي «طبق الأصل» محتاجه لنافذة: أرقام ٢٤-بت (اللي بتتبعت) + التصحيح + البصمة. مش ممكن ⇒ null (الطريق القديم). */
export function exactFor(raw: Float32Array): DeltaExact | null {
  const q = quantize24(raw);
  const app = appPcm(raw);
  const fix = encodeFix(app, gatewayPcm(q));
  if (!fix) return null;
  return { q, fix, h: pcmCrcHex(app) };
}

export function exactQuery(e: { fix: Uint8Array; h: string }): string {
  return `&c=${e.fix.length}&h=${e.h}`;
}
