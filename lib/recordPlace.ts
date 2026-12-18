/**
 * 📍 عنوان وحي سجل المندوب — لنتيجة فرز الشهايد ونافذة السجلات في «فرز المطلوب».
 *
 * المالك (١٨ ديسمبر ٢٠٢٦): «الناس لما بتفرز علي الشهايد ليه مش بيظهر في نتيجه الفرز عمود العنوان».
 * النافذتين كانوا بيقروا «الشارع»/«العنوان» بس، وحي المندوب متسجّل بأسامي تانية حسب المصدر:
 *  · التشييك «الحي-الشارع» · Voice PRO «اسم الحي - الشارع» (الاتنين عبر `areaOf`)
 *  · المجمّع «اسم الحي» (`mujammaaDistrictOf`) · «اسم الشارع» اللي المندوب بيكتبه (`STREET_KEY`)
 *  · التسجيل «الشارع» (+ «الحي» لو موجود)
 * نفس فكرة `lib/recordArea.ts` للفرز العادي: حي المندوب **قبل** «العنوان» اللي جاي من ملف البنك (عنوان صاحب العربية).
 *
 * العنوان = الشارع اللي المندوب كتبه › حي المندوب › «العنوان» من الملف.
 * الحي    = «الحي»/«اسم الموقع» › حي المندوب لو العنوان أخد الشارع (مايتكررش في عمودين).
 */
import { areaOf } from "./fieldCheckView";
import { isMujammaaRecord, mujammaaDistrictOf } from "./mujammaaRecords";
import { STREET_KEY } from "./streetName";

export interface RecordPlace { address: string; district: string }

export function recordPlaceOf(e: { id?: string | null; row?: Record<string, unknown> | null }): RecordPlace {
  const row = e.row ?? {};
  const s = (k: string) => String(row[k] ?? "").trim();
  const area = String(isMujammaaRecord(e) ? mujammaaDistrictOf(row) : areaOf(row)).trim();
  const street = s("الشارع") || s(STREET_KEY);
  const address = street || area || s("العنوان");
  const district = s("الحي") || s("اسم الموقع") || (area && area !== address ? area : "");
  return { address, district };
}
