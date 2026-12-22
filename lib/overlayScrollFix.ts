/**
 * ══════════════════════════════════════════════════════════════════════
 *  📜 السكرول جوّه القايمة الجانبية والنوافذ مايحرّكش الصفحة اللي وراها — ٢١ ديسمبر ٢٠٢٦
 * ══════════════════════════════════════════════════════════════════════
 * المالك: «لو فاتح القائمه الجانبيه … وبنزل تحت … لما القايمه تجيب اخرها الصفحه اللي واراها تتحرك ونفس الكلام دة بيحصل
 * لما اضيف مستخدم جديد واعمل سكرول لتحت الاقي قايمه المستخدمين اللي في خلف الصفحه تتحرك».
 *
 * السبب: الموبايل لما مربع السكرول يوصل لآخره بيكمّل السكرول على الصفحة نفسها (scroll chaining).
 * الحل مرة واحدة لكل القوايم والنوافذ (قاعدة واحدة في \`app/globals.css\` — من غير ما كل نافذة تتعدّل):
 *  ١. أي مربع سكرول جوّه حاجة ثابتة على الشاشة (القايمة الجانبية / نافذة) ⇒ السكرول مايعدّيش منه (\`overscroll-behavior\`).
 *  ٢. طول ما فيه خلفية سودا مفتوحة (\`fixed inset-0\` — كل النوافذ والقايمة الجانبية) ⇒ الصفحة اللي وراها ثابتة،
 *     ولما تتقفل الصفحة بترجع زي ما كانت بالظبط. الزينة اللي فوق الشاشة ومابتتلمسش (\`pointer-events-none\` — العجلة) برّه.
 *
 * السوبر أدمن الأول. الرجوع/الفتح للكل: \`OVERLAY_SCROLL_FIX_FOR_ALL\`.
 */

/** للكل؟ — false = السوبر أدمن بس (لحد ما المالك يجرّب ويقول «ارفعه للكل»). */
export const OVERLAY_SCROLL_FIX_FOR_ALL = false;

export const OVERLAY_SCROLL_ATTR = "data-overlay-scroll-fix";

export function overlayScrollFixFor(isSuper: boolean): boolean {
  return OVERLAY_SCROLL_FIX_FOR_ALL || isSuper;
}

/** بيحط/يشيل العلامة على \`<html>\` — القواعد في \`app/globals.css\` شغّالة بيها بس. */
export function applyOverlayScrollFix(
  on: boolean,
  root: HTMLElement | null = typeof document !== "undefined" ? document.documentElement : null,
): void {
  if (!root) return;
  if (on) root.setAttribute(OVERLAY_SCROLL_ATTR, "1");
  else root.removeAttribute(OVERLAY_SCROLL_ATTR);
}
