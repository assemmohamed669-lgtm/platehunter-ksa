/**
 * ══════════════════════════════════════════════════════════════════════
 *  🎙️ مستوى صوت المايك في الصندوق الأسود — عادل عطية بس (المالك ٢ ديسمبر ٢٠٢٦: «يلا اعمله خلينا نشوف»)
 * ══════════════════════════════════════════════════════════════════════
 * ١/١٢ ١١:٣٣م عادل (آيفون) «مستني ومياخدش لوحات»: الميك «شغّال» والوسيط/السيرفر تمام، بس بوابة السكوت رفضت ٤٢ نافذة في ٧٠ث
 * والكاشف (الصوت المعالَج) ماسمعش كلام، و٤ مرات إيقاف/بدء ماصلّحوش. الصندوق مابيقولش **الصوت كان واطي قد إيه** ⇒ مش عارفين:
 * مايك الآيفون نفسه وطّى/علّق؟ ولا صوته مش واصل للموبايل؟
 *
 * هنا سطر `rv2-level` كل ١٠ث وهو بيسجّل: قمة/متوسط الخام والمعالج بالـdB + نسبة الأصفار (سكوت رقمي = الميك مابيبعتش حاجة) +
 * الكاشف سامع كلام دلوقتي؟ + كام نافذة اترفضت «سكوت». **قياس بس** — مابيغيّرش أي حاجة في التسجيل ولا اللوحات ولا النت.
 * شيل الرقم أول ما السبب يبان.
 */

/** عادل عطية (آيفون) — هو بس. */
export const MIC_LEVEL_DIAG_IDS: string[] = ["b6c7d5a7-e967-4d80-9265-3b1a42795c9e"];

export const MIC_LEVEL_EVERY_MS = 10_000;

export function micLevelDiagFor(uid: string | null | undefined, ids: string[] = MIC_LEVEL_DIAG_IDS): boolean {
  return !!uid && ids.includes(uid);
}

export interface MicLevelSnapshot {
  rawPeakDb: number;
  rawRmsDb: number;
  /** ٪ العيّنات اللي صفر بالظبط — ١٠٠ = الميك مابيبعتش صوت خالص */
  rawZeroPct: number;
  rawSec: number;
  procPeakDb: number;
  procRmsDb: number;
  procSec: number;
}

/** اللي بيطلع للصفحة كل ١٠ث (`rv2-level`) */
export interface MicStats extends MicLevelSnapshot {
  /** الكاشف (`Vad`) سامع كلام دلوقتي؟ (نفس «● بيسمع صوتك» / «○ مستني…») */
  speaking: boolean;
  /** نوافذ اترفضت «سكوت» (`silence_gate`) من آخر سطر */
  gated: number;
}

const FLOOR_DB = -120;
const r1 = (x: number) => Math.round(x * 10) / 10;
const db = (x: number) => (x > 0 ? Math.max(FLOOR_DB, r1(20 * Math.log10(x))) : FLOOR_DB);

class Acc {
  peak = 0;
  sumSq = 0;
  n = 0;
  zeros = 0;
  add(c: Float32Array): void {
    let peak = this.peak, sumSq = this.sumSq, zeros = this.zeros;
    for (let i = 0; i < c.length; i++) {
      const v = c[i];
      const a = v < 0 ? -v : v;
      if (a > peak) peak = a;
      sumSq += v * v;
      if (v === 0) zeros++;
    }
    this.peak = peak; this.sumSq = sumSq; this.zeros = zeros; this.n += c.length;
  }
}

/** بيتغذّى من قطع الميك (الخام والمعالج) ويطلّع لقطة ويبدأ من الأول. */
export class MicLevelMeter {
  private raw = new Acc();
  private proc = new Acc();
  constructor(private rate = 16_000) {}

  /** معدّل العيّنات الحقيقي (بعد ما الميك يفتح) — للثواني بس */
  setRate(rate: number): void { if (rate > 0) this.rate = rate; }

  addRaw(c: Float32Array): void { this.raw.add(c); }
  addProc(c: Float32Array): void { this.proc.add(c); }

  snapshot(): MicLevelSnapshot {
    const { raw, proc } = this;
    const s: MicLevelSnapshot = {
      rawPeakDb: db(raw.peak),
      rawRmsDb: raw.n ? db(Math.sqrt(raw.sumSq / raw.n)) : FLOOR_DB,
      rawZeroPct: raw.n ? r1((100 * raw.zeros) / raw.n) : 0,
      rawSec: r1(raw.n / this.rate),
      procPeakDb: db(proc.peak),
      procRmsDb: proc.n ? db(Math.sqrt(proc.sumSq / proc.n)) : FLOOR_DB,
      procSec: r1(proc.n / this.rate),
    };
    this.raw = new Acc();
    this.proc = new Acc();
    return s;
  }
}
