/**
 * 📝 أعمدة نتيجة الفرز بالاسم — من غير ما مسافة زيادة في اسم العمود تفرق، ومن غير ما عمودين بنفس الاسم يشيلوا بعض.
 *
 * المالك (١٩ ديسمبر ٢٠٢٦): المندوب بيكتب حالة العربية («متثبته»/«سحبت») في عمود النوع من «تعديل»، يحفظ ويفرز، ومابتطلعش.
 * ملفه (داتا عفيفي): عمود النوع اسمه «نوع السيارة » بمسافة في الآخر. عمود تاني اسمه «نوع السيارة» بالظبط (ملف داتا تاني /
 * السجلات المربوطة) كان بياخد مكانه في الجدول (آخر واحد يكسب) ويدوّر على الاسم من غير المسافة ⇒ «—» في كل اللوحات.
 * والمالك: «لو عنده ملفين داتا … نوع السيارة بمسافة أو من غير مسافة … يتعاملوا إنه عمود واحد … الاتنين يظهروا في نفس العمود».
 *
 *  · `headerKey` / `rowCell`: «نوع السيارة » = «نوع السيارة» (الاسم بالحرف يكسب لو موجود).
 *  · `colsByLabels`: أول عمود بالاسم يكسب (الأساسي)، وعمود تاني من **نفس المصدر** بنفس الاسم بيتقري بعده في نفس الخانة.
 *  · `isUsedHeader`: العمود الإضافي اللي هو نفس عمود متستخدم (غير المسافات) مايتضافش عمود تاني.
 */

/** اسم العمود من غير مسافات زيادة (في الأول/الآخر/المكررة جوّه). */
export function headerKey(h: string): string {
  return String(h ?? "").replace(/\s+/g, " ").trim();
}

/** قيمة خانة بالاسم — بالحرف الأول، وإلا أي عمود في الصف بنفس الاسم غير المسافات. */
export function rowCell(row: Record<string, unknown> | null | undefined, col: string): string {
  if (!row) return "";
  const exact = row[col];
  if (exact !== undefined && exact !== null) return String(exact);
  const k = headerKey(col);
  for (const key of Object.keys(row)) {
    if (key !== col && headerKey(key) === k) return String(row[key] ?? "");
  }
  return "";
}

/** العمود ده متستخدم أصلاً (نفس الاسم غير المسافات)؟ */
export function isUsedHeader(used: Iterable<string>, h: string): boolean {
  const k = headerKey(h);
  for (const u of used) if (headerKey(u) === k) return true;
  return false;
}

interface PickCol { label: string; source: string; sourceCol: string; sourceCols: string[] }

/**
 * الأعمدة بترتيب الأسامي — كل اسم مرة واحدة. أول عمود بالاسم يكسب؛ عمود تاني من نفس المصدر بنفس الاسم بيتلحق
 * بمصادره (`sourceCols` — الخانة بتاخد أول قيمة موجودة). مابيغيّرش الأعمدة الأصلية.
 */
export function colsByLabels<T extends PickCol>(cols: readonly T[], labels: readonly string[]): T[] {
  const by = new Map<string, T>();
  for (const c of cols) {
    const win = by.get(c.label);
    if (!win) { by.set(c.label, c); continue; }
    if (win.source !== c.source) continue;
    const add = c.sourceCols.filter((s) => !win.sourceCols.includes(s));
    if (add.length) by.set(c.label, { ...win, sourceCols: [...win.sourceCols, ...add] });
  }
  const seen = new Set<string>();
  const out: T[] = [];
  for (const l of labels) {
    if (seen.has(l)) continue;
    seen.add(l);
    const c = by.get(l);
    if (c) out.push(c);
  }
  return out;
}
