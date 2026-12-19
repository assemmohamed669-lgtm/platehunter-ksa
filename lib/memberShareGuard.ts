/**
 * 🔒 حارس مشاركة الشيتات للأعضاء (المالك ٢٠ ديسمبر ٢٠٢٦): لما مسئول المجموعة يقفل «مايحمّلوش السجلات» أو «مايشوفوش
 * سجلاتهم» ⇒ «يقدر فقط يشارك مقاطع الصوت بس يتقفل عليه مشاركه الداتا او التسجيل او التشييك ميقدرش يشارك الشيت ابدا».
 *
 * الحارس قاعد في **أدوات المشاركة نفسها** (\`lib/share.ts\` / \`lib/excel.ts\` / مشاركة صفحة التسجيل / النسخ) — فأي زرار
 * مشاركة جديد بيتقفل لوحده. المقاطع الصوتية (\`components/mujammaa/lib/clipShare.ts\`) والشهادات PDF برّه الحارس.
 * التصدير **للسجلات** نفسه شغّال (بيوصل للمسئولين). المسئول والأدمن والسوبر عمرهم ما بيتقفل عليهم (\`memberLocks\`).
 */
import { loadCachedLocks, sheetShareLocked } from "./groupLocks";
import { stripLocationText } from "./locationPrivacy";

export const SHEET_SHARE_LOCKED_MSG =
  "🔒 مسئول المجموعة قافل مشاركة الشيتات — تقدر تصدّر للسجلات (بتوصل للمسئولين) وتشارك مقاطع الصوت بس.";

/** العضو ممنوع يشارك شيتات دلوقتي؟ (من الأقفال المحفوظة على الجهاز — بتشتغل من غير نت) */
export function sheetShareLockedNow(): boolean {
  return sheetShareLocked(loadCachedLocks());
}

/** قبل أي مشاركة/تنزيل/نسخ شيت: مقفول ⇒ رسالة و\`true\` (ماتكمّلش). مفتوح ⇒ \`false\`. */
export function blockSheetShare(): boolean {
  if (!sheetShareLockedNow()) return false;
  try { window.alert(SHEET_SHARE_LOCKED_MSG); } catch { /* مافيش نافذة */ }
  return true;
}

/** خطأ برسالة القفل — للأدوات اللي بترمي غلط والزرار بيعرضه. */
export class SheetShareLockedError extends Error {
  constructor() { super(SHEET_SHARE_LOCKED_MSG); this.name = "SheetShareLockedError"; }
}

/**
 * 📍🔒 نص هيتشارك/يتنسخ من عضو: لو «الموقع للمسئولين بس» مقفول عليه ⇒ لينكات الخرائط وسطور الموقع بتتشال.
 * (المشاركة نفسها لو مقفولة ⇒ \`blockSheetShare\` قبلها.)
 */
export function memberShareText(text: string): string {
  return loadCachedLocks().location ? stripLocationText(text) : text;
}

/** نسخ داتا (لوحة/صف/قايمة) للحافظة من عضو: مقفول ⇒ رسالة و\`false\`؛ الموقع مقفول ⇒ بيتشال من النص. */
export async function copyMemberData(text: string): Promise<boolean> {
  if (blockSheetShare()) return false;
  await navigator.clipboard.writeText(memberShareText(text));
  return true;
}
