/** 📧 مين بيشوف شهايد «سفروت» (السيرفر بس) — القاعدة في `lib/safrot.ts`. */
import type { CertAccessMode } from "./certPrivate";
import { SAFROT_FOR_ALL, safrotConfigured } from "./safrot";
import { isSuperUser } from "./superUser";

/** المختار «الجديد بس» من الشهايد الخاصة ⇒ لأ. المفتاح مش متحط ⇒ لأ من غير أي سؤال للداتابيز. */
export async function seesSafrot(userId: string, mode: CertAccessMode | null): Promise<boolean> {
  if (!safrotConfigured() || mode === "private_only") return false;
  return SAFROT_FOR_ALL || isSuperUser(userId);
}
