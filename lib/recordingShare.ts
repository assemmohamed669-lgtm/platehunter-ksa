/**
 * ══════════════════════════════════════════════════════════════════════
 *  📤 «مشاركة التسجيل» — شيت اللوحات اللي في صفحة التسجيل بس (المالك ٢ ديسمبر ٢٠٢٦)
 * ══════════════════════════════════════════════════════════════════════
 * المالك: «زر مشاركه لما المشترك يدوس عليه يشارك معاه التسجيلات اللي فرغها واتس اب والشيت اللي بيشاركه يتشارك
 * بأسم "تسجيل ويكتب تاريخ اليوم والوقت اللي سجل وفرغ دة فيه المهم اللي يتشارك معاك اللي موجود في الصفحه مش كل
 * التسجيلات لانه بيضيفه يومي علي الداتا بتاعته … البيانات من اليمين لليسار والخط بولد ولو فيه لوحات متشابهه تبقي
 * ملونه بلون واحد … ولو لوحات تاني يبقي لون جديد وهكذا واللون يبقي واضح مش باهت».
 *
 *  · الصفوف = جدول «اللوحات المستخرجة» بأعمدته (`PlateTable` في وضع المندوب) من غير «الحالة» — مش شيت السجلات.
 *  · الاسم: «تسجيل 02-12-2026 11.24» — وقت **أقدم لوحة** في الصفحة (وقت ما سجّل)، مش وقت الضغط.
 *  · التنسيق (بولد + يمين لليسار + ألوان واضحة) من نفس شيت نتيجة الفرز: `buildSortBlobBestEffort` بيحوّل
 *    كل لون لدرجته الغامقة (`vividDupColor`).
 *
 * منطق نقي هنا عشان يتختبر — صفحة التسجيل بتبني الملف وتشاركه.
 */
import type { PlateEntry } from "@/components/mujammaa/lib/plateEntry";
import { toMapsLink } from "./gps";
import { normalizePlate } from "./plateParser";
import { combinedDupColorMap } from "./dupColors";
import { STREET_KEY } from "./streetName";

/** نفس ألوان المكرر في الفرز/المطلوب — الإكسيل بيغمّقها (`vividDupColor`). */
export const RECORDING_DUP_HEX: readonly string[] = [
  "#FEF9C3", "#DBEAFE", "#DCFCE7", "#F3E8FF", "#FFEDD5", "#FCE7F3", "#CCFBF1", "#FEE2E2",
];

const p2 = (n: number) => String(n).padStart(2, "0");

/** «تسجيل 02-12-2026 11.24.xlsx» — «:» ممنوعة في أسماء الملفات (نفس شكل «ملف الشاص»). */
export function recordingShareName(at: Date, ext: string): string {
  return `تسجيل ${p2(at.getDate())}-${p2(at.getMonth() + 1)}-${at.getFullYear()} ${p2(at.getHours())}.${p2(at.getMinutes())}.${ext}`;
}

/** وقت التسجيل = أقدم لوحة في الصفحة. مفيش وقت سليم ⇒ null. */
export function recordingShareTime(entries: readonly PlateEntry[]): Date | null {
  let min = Infinity;
  for (const e of entries) if (Number.isFinite(e?.capturedAt) && e.capturedAt < min) min = e.capturedAt;
  return Number.isFinite(min) ? new Date(min) : null;
}

function dateText(ms: number): string {
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  return `${p2(d.getDate())}-${p2(d.getMonth() + 1)}-${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

const txt = (v: unknown) => String(v ?? "").trim();

/**
 * صفوف الشيت بأعمدة جدول الصفحة، بالترتيب الزمني (اللي اتقال الأول فوق)، و`rowColors` = لون كل صف: اللوحة اللي
 * اتكررت (بعد التطبيع) كل نسخها بلون واحد وكل لوحة مكررة لون جديد، واللي مرة واحدة `null`.
 * «اسم الشارع» و«اسم المسجّل» بيطلعوا بس لو فيه قيمة (زي الجدول).
 * 📚 `keepOrder` (جدول «تفريغ كل المقاطع» — المالك ١٩ ديسمبر ٢٠٢٦): الصفوف بترتيب الجدول نفسه = لوحات مقطع ١ فوق ومقطع ٢
 * تحتهم … حتى لو وقت مقطع مرفوع متداخل مع اللي بعده.
 */
export function recordingShareRows(entries: readonly PlateEntry[], opts?: { keepOrder?: boolean }): {
  rows: Record<string, string>[];
  rowColors: (string | null)[];
} {
  const sorted = opts?.keepOrder
    ? entries.slice()
    : entries
        .map((e, i) => ({ e, i }))
        .sort((a, b) => (a.e.capturedAt - b.e.capturedAt) || (a.i - b.i))
        .map(({ e }) => e);
  const showStreet = sorted.some((e) => txt(e.streetName) !== "");
  const showRecorder = sorted.some((e) => txt(e.recorderName) !== "");

  const rows = sorted.map((e) => {
    const r: Record<string, string> = {
      "رقم اللوحة": txt(e.review?.plate),
      // ⛔ من غير «الحالة» (مطلوبة/غير مطلوبة) — المالك ٢ ديسمبر ٢٠٢٦: «مش عايز عامود الحاله دة بلاش منه»
      النوع: txt(e.vehicleType),
      "اسم الحي": txt(e.neighborhood),
    };
    if (showStreet) r[STREET_KEY] = txt(e.streetName);
    if (showRecorder) r["اسم المسجّل"] = txt(e.recorderName);
    r["ملاحظة"] = txt(e.note);
    r["GPS"] = e.pin && Number.isFinite(e.pin.lat) && Number.isFinite(e.pin.lng) ? toMapsLink(e.pin.lat, e.pin.lng) : "";
    r["التاريخ"] = dateText(e.capturedAt);
    return r;
  });

  const keys = sorted.map((e) => normalizePlate(txt(e.review?.plate)));
  const color = combinedDupColorMap([keys], RECORDING_DUP_HEX.length);
  const rowColors = keys.map((k) => {
    const i = color.get(k);
    return i === undefined ? null : RECORDING_DUP_HEX[i];
  });
  return { rows, rowColors };
}
