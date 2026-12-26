/**
 * 🔎 **البحث باللوحة جوّه الشهادة نفسها** (السيرفر بس).
 *
 * المالك (٢٦ ديسمبر ٢٠٢٦): «برقم اللوحه مش بتظهر بس برقم الشهادة هيا اللي بتظهر» — شهايد اسم ملفها رقم الشهادة
 * («REPO-290-00284592.pdf») واترفعت قبل ١٢ نوفمبر ٢٠٢٦ (أول يوم في `cert_daily`): الاسم مافيهوش اللوحة، ومحدش
 * قراها. درايف بيفهرس الكلام اللي جوّه الـPDF، واللوحة الإنجليزي مكتوبة نص سليم حتى في «السجل» اللي عربيه متلخبط
 * («5771-JRS» = س ر ح 5771) — اتجرّب على درايف حقيقي قبل ما يتكتب.
 *
 * 🛑 **نتيجة درايف مجرد ترشيح.** «السجل» بيكتب الإنجليزي بطريقتين (#549)، ودرايف بيدوّر بالكلمات مش بالمعنى ⇒ كل
 * مرشّحة بتتفتح وتتقري بنفس القارئ المتشدد (`parseCertText`)، ومابتطلعش غير لو لوحتها **نفس اللوحة بالظبط**.
 * ماقدرناش نقراها ⇒ ماتطلعش (المالك ١٩ نوفمبر: «مش عايز اي غلط ابدا … مشكله مع الشرطه»).
 */
import { bankPlateToArabic, normalizePlate } from "./plateParser";
import { toLatinDigits, plateDigitForms } from "./certificateMatch";
import { parseCertText } from "./certParse";

/** false = السوبر أدمن بس (لحد ما المالك يجرّب). */
export const CERT_INSIDE_FOR_ALL = false;
/** أقصى شهايد بنفتحها في البحث الواحد (العادي واحدة أو اتنين). */
export const INSIDE_MAX_FILES = 8;
const PARALLEL = 4;

/** حروف اللوحات الرسمية — عكس `EN_TO_AR` (ح = J وم = Z زي ما الشهايد بتكتبها). */
const AR_TO_EN: Record<string, string> = {
  "ا": "A", "ب": "B", "ح": "J", "د": "D", "ر": "R", "س": "S", "ص": "X", "ط": "T", "ع": "E",
  "ق": "G", "ك": "K", "ل": "L", "م": "Z", "ن": "N", "ه": "H", "و": "U", "ي": "V",
};

/** لوحة كاملة (٣ حروف + ١–٤ أرقام) ⇒ حروفها وأرقامها من غير أصفار في الأول. غير كده null. */
function fullPlate(input: string): { letters: string[]; digits: string } | null {
  const k = toLatinDigits(normalizePlate(bankPlateToArabic(toLatinDigits(input))));
  const m = k.match(/^([^\d]*)(\d{1,4})([^\d]*)$/);
  if (!m || (m[1] && m[3])) return null;
  const letters = [...(m[1] || m[3])];
  if (letters.length !== 3 || !letters.every((c) => c in AR_TO_EN)) return null;
  return { letters, digits: m[2].replace(/^0+(?=\d)/, "") };
}

/** مفتاح المقارنة («يهل76» = «يهل0076») — "" لو مش لوحة كاملة. */
export function insidePlateKey(input: string): string {
  const p = fullPlate(input);
  return p ? p.letters.join("") + p.digits : "";
}

/** سؤال درايف باللوحة جوّه الملف، أو null لو المدخل مش لوحة كاملة. المدخل نفسه مابيوصلش للسؤال — المفتاح بس. */
export function insideQuery(input: string): string | null {
  const p = fullPlate(input);
  if (!p) return null;
  const en = p.letters.map((c) => AR_TO_EN[c]);
  const back = [...en].reverse();
  const ar = p.letters.join(" ");
  // «أ» و«هـ» زي ما الشهايد بتكتبهم
  const arCert = p.letters.map((c) => (c === "ا" ? "أ" : c === "ه" ? "هـ" : c)).join(" ");
  const phrases = new Set<string>();
  for (const d of plateDigitForms(p.digits)) {
    for (const l of [back.join(""), en.join(""), back.join(" ")]) phrases.add(`${d} ${l}`);
    phrases.add(`${en.join("")} ${d}`).add(`${back.join("")} ${d}`);
    for (const l of [ar, arCert]) phrases.add(`${l} ${d}`).add(`${d} ${l}`);
  }
  return "(" + [...phrases].map((s) => `fullText contains '"${s}"'`).join(" or ") + ") and mimeType='application/pdf' and trashed=false";
}

export interface InsideDeps<T extends { id: string; name: string }> {
  search(q: string): Promise<T[]>;
  download(fileId: string): Promise<Uint8Array | null>;
  extractText(bytes: Uint8Array): Promise<string>;
}
export interface InsideResult<T> {
  /** اللي لوحتها اتأكدت من جوّه الملف. */
  files: T[];
  /** اللي درايف رشّحها (من غير المتكرر بنفس الاسم). */
  candidates: number;
  /** مانزلتش أو لوحتها ماتقرتش ⇒ مابتطلعش للمندوب. */
  unread: number;
}

export async function findInsideCerts<T extends { id: string; name: string }>(input: string, d: InsideDeps<T>): Promise<InsideResult<T>> {
  const q = insideQuery(input);
  const key = insidePlateKey(input);
  if (!q || !key) return { files: [], candidates: 0, unread: 0 };
  // نفس الشهادة بتترفع كذا مرة بنفس الاسم ⇒ واحدة كفاية
  const byName = new Map<string, T>();
  for (const f of await d.search(q)) if (!byName.has(f.name)) byName.set(f.name, f);
  const all = [...byName.values()];
  const open = all.slice(0, INSIDE_MAX_FILES);
  const ok = new Set<string>();
  let unread = 0;
  let next = 0;
  const worker = async () => {
    while (next < open.length) {
      const f = open[next++];
      let plate = "";
      try {
        const bytes = await d.download(f.id);
        // من غير اسم الملف عمداً — اللوحة لازم تكون من جوّه الشهادة
        if (bytes) plate = parseCertText(await d.extractText(bytes), "").plate;
      } catch { /* ماتقرتش */ }
      if (!plate) unread++;
      else if (insidePlateKey(plate) === key) ok.add(f.id);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, open.length) }, worker));
  return { files: open.filter((f) => ok.has(f.id)), candidates: all.length, unread };
}
