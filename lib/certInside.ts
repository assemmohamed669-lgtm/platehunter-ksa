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
export const INSIDE_MAX_FILES = 12;
const PARALLEL = 5;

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

/** ملف شهادة: `issued` = تاريخ إصدارها «يوم/شهر/سنة» لو معروف. */
export interface InsideItem { id: string; name: string; issued?: string }
export interface InsideDeps<T extends InsideItem> {
  download(f: T): Promise<Uint8Array | null>;
  extractText(bytes: Uint8Array): Promise<string>;
}
export interface InsideResult<T extends InsideItem> {
  /** كل لوحة ⇐ شهاداتها، الأحدث إصداراً الأول. */
  byKey: Map<string, T[]>;
  /** اللي درايف رشّحها (من غير المتكرر). */
  candidates: number;
  /** كام مرشّحة ماتقرتش (مانزلتش / لوحتها مش مقروءة / الوقت خلص) ⇒ مابتطلعش للمندوب. */
  unread: number;
  /** اللي ماعرفناش نفتحها أصلاً ⇒ الإجابة «تعذّر» مش «مفيش شهادة». */
  missed: T[];
}

/** رقم الشهادة («REPO-290-00284592») من اسم الملف، وإلا من جوّه — نفس الشهادة بتترفع كذا مرة («… (1).pdf»). */
export function certRef(name: string, text = ""): string {
  const re = /REPO-\d+-\d+/i;
  return (re.exec(name) ?? re.exec(text))?.[0].toUpperCase() ?? "";
}

/** «26/10/2026» ⇒ «20261026» — "" لو مش تاريخ أو لسه ماجاش (تاريخ غلط أحسن مايبانش). */
function dayKey(d: string | undefined): string {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(d ?? "");
  if (!m) return "";
  const k = m[3] + m[2].padStart(2, "0") + m[1].padStart(2, "0");
  const t = new Date(Date.now() + 86_400_000);
  const max = `${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, "0")}${String(t.getDate()).padStart(2, "0")}`;
  return k > max ? "" : k;
}

/** الأحدث إصداراً الأول، واللي من غير تاريخ في الآخر بترتيبهم. */
export function newestFirst<T extends { issued?: string }>(list: readonly T[]): T[] {
  return list.map((f, i) => ({ f, i, k: dayKey(f.issued) }))
    .sort((a, b) => (a.k === b.k ? a.i - b.i : a.k < b.k ? 1 : -1)).map((x) => x.f);
}

/**
 * يفتح الشهايد المرشّحة ويوزّعها على لوحاتها (تطابق تام بس)، ويقرا تاريخ إصدار اللي البحث العادي لقاها.
 * @param wanted كل لوحة (`insidePlateKey`) ⇐ الشهايد اللي معروفة ليها أصلاً — بتفضل حتى لو ماتقرتش.
 */
export async function readInside<T extends InsideItem>(
  wanted: ReadonlyMap<string, readonly T[]>, candidates: readonly T[], d: InsideDeps<T>, o: { maxFiles?: number; until?: number } = {},
): Promise<InsideResult<T>> {
  const known = [...wanted.values()].flat();
  const ids = new Set(known.map((f) => f.id));
  const refs = new Set(known.map((f) => certRef(f.name)).filter(Boolean));
  const fresh: T[] = [];
  for (const f of candidates) {
    const ref = certRef(f.name);
    if (ids.has(f.id) || (ref && refs.has(ref))) continue;
    ids.add(f.id);
    if (ref) refs.add(ref);
    fresh.push(f);
  }
  // المرشّحة الأول — هي اللي ممكن نقول عليها «مفيش شهادة» غلط؛ التاريخ بييجي بعدها
  const jobs = [...fresh, ...known.filter((f) => !f.issued)];
  const read = new Map<string, { plate: string; issued: string; ref: string }>();
  const max = o.maxFiles ?? INSIDE_MAX_FILES;
  let next = 0;
  const worker = async () => {
    while (next < Math.min(jobs.length, max) && Date.now() < (o.until ?? Infinity)) {
      const f = jobs[next++];
      try {
        const bytes = await d.download(f);
        if (!bytes) continue;
        const text = await d.extractText(bytes);
        // من غير اسم الملف عمداً — اللوحة لازم تكون من جوّه الشهادة
        const c = parseCertText(text, "");
        read.set(f.id, { plate: insidePlateKey(c.plate), issued: dayKey(c.certDate) ? c.certDate : "", ref: certRef(f.name, text) });
      } catch { /* ماتقرتش */ }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, jobs.length) }, worker));

  const byKey = new Map<string, T[]>();
  for (const [key, list] of wanted) {
    const seen = new Set<string>();
    const out: T[] = [];
    for (const f of [...list, ...fresh.filter((x) => read.get(x.id)?.plate === key)]) {
      const r = read.get(f.id);
      const ref = r?.ref || certRef(f.name);
      if (ref && seen.has(ref)) continue;
      if (ref) seen.add(ref);
      out.push(!f.issued && r?.issued ? { ...f, issued: r.issued } : f);
    }
    byKey.set(key, newestFirst(out));
  }
  return { byKey, candidates: fresh.length, unread: fresh.filter((f) => !read.get(f.id)?.plate).length, missed: fresh.filter((f) => !read.has(f.id)) };
}
