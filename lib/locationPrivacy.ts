/**
 * 📍🔒 «الموقع للمسئولين بس» (المالك ٢٠ ديسمبر ٢٠٢٦): «يقفل عليهم عمود الموقع بتاع كل سيارة ويظهر فقط للمسئولين بتوع
 * المجموعه» — «يتشال من عند الاعضاء بس يظهرلو فقط السيارة اللي طلعت معاه مطلوبه».
 *
 * «الموقع» = لينك الخريطة / الإحداثيات (GPS) بس. الحي والشارع والعنوان مش داخلين (مش موقع العربية بالظبط).
 * الأدوات دي pure — اللي بيقرر إمتى تتطبّق = \`locationHiddenNow()\` / \`useMemberLocks().location\`.
 */

const NORM = (h: string) => String(h ?? "").normalize("NFKC").replace(/[\u064B-\u065F\u0670]/g, "").replace(/[إأآ]/g, "ا")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLowerCase();

/** أسامي أعمدة الموقع (كلمة كاملة). */
const LOCATION_WORDS = new Set([
  "gps", "location", "maps", "map", "lat", "lng", "lon", "long", "latitude", "longitude", "coordinates", "coords",
  "موقع", "الموقع", "لوكيشن", "اللوكيشن", "خريطة", "الخريطة", "خريطه", "الخريطه", "احداثيات", "الاحداثيات", "جي بي اس",
]);

/** العمود ده عمود موقع؟ («الموقع» / GPS / Location / الإحداثيات / lat …) — «موقف» و«الحي» و«العنوان» لأ. */
export function isLocationHeader(h: string): boolean {
  const n = NORM(h);
  if (!n) return false;
  if (LOCATION_WORDS.has(n)) return true;
  return n.split(" ").some((w) => LOCATION_WORDS.has(w));
}

/** لينك خرائط أو إحداثيات «lat,lng» صريحة. */
const MAPS_URL = /https?:\/\/(?:www\.)?(?:google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|goo\.gl\/maps|maps\.app\.goo\.gl|maps\.apple\.com|waze\.com|osm\.org|www\.openstreetmap\.org)\S*/i;
const LATLNG = /^\s*-?\d{1,2}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}\s*$/;

export function isLocationValue(v: unknown): boolean {
  const s = String(v ?? "");
  return MAPS_URL.test(s) || LATLNG.test(s);
}

/**
 * العمود ده يتشال كله؟ اسمه عمود موقع، أو كل خاناته المليانة لينكات خرائط/إحداثيات (عمود بإسم غريب).
 * عمود عادي فيه لينك في خانة ولا اتنين (ملاحظات) ⇒ مابيتشالش — الخانات دي بس بتتمسح (`isLocationValue`).
 */
export function isLocationColumn(header: string, values: readonly unknown[]): boolean {
  if (isLocationHeader(header)) return true;
  const filled = values.map((v) => String(v ?? "").trim()).filter(Boolean);
  return filled.length > 0 && filled.every((v) => isLocationValue(v));
}

/** بيشيل أعمدة الموقع من جدول، وبيمسح أي لينك خرائط/إحداثيات في باقي الخانات. */
export function stripLocationColumns<R extends Record<string, unknown>>(
  headers: readonly string[], rows: readonly R[],
): { headers: string[]; rows: R[] } {
  const drop = new Set(headers.filter((h) => isLocationColumn(h, rows.map((r) => r[h]))));
  const dirty = drop.size > 0 || rows.some((r) => Object.values(r).some(isLocationValue));
  if (!dirty) return { headers: [...headers], rows: [...rows] };
  return {
    headers: headers.filter((h) => !drop.has(h)),
    rows: rows.map((r) => {
      const o = {} as Record<string, unknown>;
      for (const [k, v] of Object.entries(r)) if (!drop.has(k)) o[k] = isLocationValue(v) ? "" : v;
      return o as R;
    }),
  };
}

/** نفس الكلام لجدول صفوفه مصفوفات (صور الجدول / الإكسيل). */
export function stripLocationAoa(columns: readonly string[], rows: readonly (readonly unknown[])[]): { columns: string[]; rows: string[][]; changed: boolean } {
  const drop = new Set<number>();
  columns.forEach((h, ci) => { if (isLocationColumn(h, rows.map((r) => r[ci]))) drop.add(ci); });
  const dirty = drop.size > 0 || rows.some((r) => r.some(isLocationValue));
  if (!dirty) return { columns: [...columns], rows: rows.map((r) => r.map((v) => String(v ?? ""))), changed: false };
  return {
    columns: columns.filter((_, ci) => !drop.has(ci)),
    rows: rows.map((r) => r.filter((_, ci) => !drop.has(ci)).map((v) => (isLocationValue(v) ? "" : String(v ?? "")))),
    changed: true,
  };
}

/** بيشيل من نص المشاركة أي سطر فيه لينك خرائط أو «📍» أو «الموقع:»/«GPS:» أو إحداثيات. */
export function stripLocationText(text: string): string {
  return String(text ?? "")
    .split("\n")
    .filter((line) => {
      if (MAPS_URL.test(line)) return false;
      if (/📍/.test(line)) return false;
      const label = line.split(/[:：]/)[0] ?? "";
      if (line.includes(":") && isLocationHeader(label)) return false;
      if (LATLNG.test(line)) return false;
      return true;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * 🖥️ إخفاء الموقع من **كل الشاشات** مرة واحدة: علامة على \`<html>\` + قاعدة في \`app/globals.css\` بتخفي أي لينك خرائط
 * (جوجل/أبل/ويز/geo:) والخريطة نفسها (Leaflet) وأي عنصر عليه \`data-loc\`. فأي صفحة أو زرار جديد بيستخبى لوحده —
 * من غير ما كل صفحة تتعدّل. اللي بيحطها: \`app/(app)/layout.tsx\` من أقفال العضو (المسئول عمره ما بيتقفل عليه).
 */
export const HIDE_LOCATION_ATTR = "data-hide-loc";
export function applyLocationHiding(on: boolean, root: HTMLElement | null = typeof document !== "undefined" ? document.documentElement : null): void {
  if (!root) return;
  if (on) root.setAttribute(HIDE_LOCATION_ATTR, "1");
  else root.removeAttribute(HIDE_LOCATION_ATTR);
}
