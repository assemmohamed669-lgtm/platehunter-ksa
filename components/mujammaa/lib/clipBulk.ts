/**
 * 📚 «تفريغ/مسح/مشاركة كل المقاطع» في «التسجيل» (المالك ١٩ ديسمبر ٢٠٢٦).
 *
 *  · الزراير التلاتة تحت مربع «المقاطع» بتشتغل على **المحدد** لو المندوب حدّد، وإلا على **كل** المقاطع.
 *  · الترتيب دايماً **مقطع ١ الأول** (الأقدم) — التفريغ بيدخل الطابور بالدور، وجدول الكل والشيت: لوحات مقطع ١ فوق
 *    ومقطع ٢ تحتهم وهكذا. (القايمة نفسها بتفضل الأحدث فوق — المالك: «الأحدث فوق زي دلوقتي».)
 *  · «تفريغ الكل» مابيفرّغش المتفرّغ تاني (ده «فرّغ تاني» قدام المقطع بتحذيره) — بيفرّغ اللي لسه، وبعدين الجدول
 *    بيعرض لوحات الكل (المتفرّغ قبل كده كمان).
 */
import type { ClipResult, StoredClip } from "./clipStore";
import type { PlateEntry } from "./plateEntry";
import { countPinned } from "./platePin";

/** مقطع ١ الأول — عكس ترتيب القايمة (الأحدث فوق) */
export function clipsInOrder<T extends Pick<StoredClip, "startEpoch" | "seqNo">>(clips: readonly T[]): T[] {
  return clips.slice().sort((a, b) => a.startEpoch - b.startEpoch || (a.seqNo || 0) - (b.seqNo || 0));
}

/** المقاطع اللي الزراير هتشتغل عليها: المحدد (اللي لسه موجود) لو فيه، وإلا الكل — من غير اللي بيتسجّل دلوقتي */
export function bulkTargets(
  clips: readonly StoredClip[],
  selected: ReadonlySet<string>,
  recordingId: string | null
): StoredClip[] {
  const live = clips.filter((c) => c.id !== recordingId && c.status !== "recording");
  const picked = live.filter((c) => selected.has(c.id));
  const anySelected = [...selected].some((id) => clips.some((c) => c.id === id));
  return clipsInOrder(anySelected ? picked : live);
}

/**
 * اللي هيدخل الطابور فعلاً: جاهز/اتقطع/فشل **من غير لوحات** — بالترتيب. المتفرّغ (أو اللي فشل بعد ما لوحاته طلعت)
 * مابيتفرّغش تاني من هنا: ده كان بيكرّر لوحاته في السجلات من غير ما المندوب ياخد باله.
 */
export function bulkTranscribeIds(targets: readonly StoredClip[]): string[] {
  return targets
    .filter((c) => (c.status === "ready" || c.status === "interrupted" || c.status === "failed") && !c.result)
    .map((c) => c.id);
}

/** جدول الكل: لوحات كل مقطع بالترتيب اللي اتقالت بيه، مقطع ١ فوق — و`ids` = المقاطع اللي ليها لوحات */
export function combineClipEntries(clips: readonly StoredClip[]): { entries: PlateEntry[]; ids: string[] } {
  const entries: PlateEntry[] = [];
  const ids: string[] = [];
  for (const c of clipsInOrder(clips)) {
    const list = c.result?.entries ?? [];
    if (list.length === 0) continue;
    ids.push(c.id);
    entries.push(...list);
  }
  return { entries, ids };
}

/**
 * نتيجة مقطع بعد تعديل/مسح/تصدير في جدول الكل: لوحاته **هو** بس (بالمعرّف) زي ما هي في الجدول، و`exported` = معرّفات
 * اللي اتحفظ في السجلات ⇒ بيتعدّ منها اللي من المقطع ده بس.
 */
export function clipResultFromTable(
  result: ClipResult,
  table: readonly PlateEntry[],
  exported: ReadonlySet<string> | undefined,
  now: number
): ClipResult {
  const own = new Set(result.entries.map((e) => e.id));
  const entries = table.filter((e) => own.has(e.id));
  const n = exported ? result.entries.filter((e) => exported.has(e.id)).length : 0;
  return {
    ...result,
    entries,
    plates: entries.length,
    pinned: countPinned(entries),
    ...(n > 0 ? { exportedAt: now, exportedCount: (result.exportedCount ?? 0) + n } : {}),
  };
}

const busy = (c: Pick<StoredClip, "status">) => c.status === "queued" || c.status === "working" || c.status === "recording";

/** اللي ينفع يتمسح (اللي في الدور/بيتفرّغ/بيتسجّل لأ) — بالترتيب */
export function bulkDeletableIds(targets: readonly StoredClip[]): string[] {
  return targets.filter((c) => !busy(c)).map((c) => c.id);
}

/** رسالة تأكيد «مسح كل المقاطع» — بتحذّر من الصوت اللي لسه ماتفرّغش واللوحات اللي لسه ماتصدّرتش */
export function bulkDeleteWarning(targets: readonly StoredClip[]): string {
  const del = targets.filter((c) => !busy(c));
  const lines = [`تمسح ${del.length} مقطع؟ صوتهم ولوحاتهم المحفوظة معاهم هيتمسحوا (التقارير بتفضل).`];
  const raw = del.filter((c) => !c.result).length;
  if (raw > 0) lines.push(`⚠️ منهم ${raw} لسه ماتفرّغش — صوتهم هيروح خالص ومش هيرجع.`);
  const unexported = del.filter((c) => (c.result?.entries.length ?? 0) > 0).length;
  if (unexported > 0) lines.push(`⚠️ منهم ${unexported} فيهم لوحات لسه ماتصدّرتش للسجلات.`);
  const skipped = targets.length - del.length;
  if (skipped > 0) lines.push(`(${skipped} في الدور أو بيتفرّغ — مش هيتمسحوا.)`);
  return lines.join("\n");
}

/**
 * السؤال بعد «تصدير للسجلات» (المالك: «لو داس نعم يتمسحو لو لا يفضلون لحد ما هو يمسحهم يدوي») — جدول الكل، و(١٩ ديسمبر
 * ٢٠٢٦) المقطع الواحد كمان: «يسال المندوب لو عايز يمسح المقطع او يسيبو علشان يشاركه». `1` ⇒ بالمفرد.
 */
export function deleteAfterExportQuestion(n: number): string {
  if (n === 1) {
    return "اللوحات اتصدّرت للسجلات ✅\nتحب تمسح المقطع الصوتي ده من الموبايل؟\nلو لأ هيفضل عشان تقدر تشاركه، لحد ما تمسحه بإيدك.";
  }
  return `اللوحات اتصدّرت للسجلات ✅\nتحب تمسح المقاطع الصوتية اللي اتفرّغت (${n} مقطع) من الموبايل؟\nلو لأ هتفضل عشان تقدر تشاركها، لحد ما تمسحها بإيدك.`;
}
