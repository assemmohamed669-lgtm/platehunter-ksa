/**
 * 🩺 سطر `sort-cols` في الصندوق الكامل — **أنهي أعمدة طلعت في نتيجة الفرز ومنين** (٧ ديسمبر ٢٠٢٦).
 *
 * بلاغ المالك: «طه خورشيد لما بييجي يفرز الفرز علي الداتا عندة بيظهر بس مواقع ال جي بي اس مش بتظهر وتحت في المربع اللي
 * بيطلع معاه نتيجه فرز التشييك بتطلع المواقع معاه عادي» ⇒ «عايزك تعمل مراقبه كامله وصندوق اسود عند طه».
 * ملف الداتا بتاعه سليم (GPS في كل الصفوف) — فالسؤال: الأعمدة اتحددت من أنهي مربع؟ «ترتيب مخصّص» شايل GPS؟ الموقع موجود
 * في صف الداتا ومش ظاهر؟ ده اللي السطر بيقوله.
 *
 * مابيكتبش لوحات ولا قيم ولا أسامي ملفات — أسامي الأعمدة وأعداد بس. للي في `DIAG_AGENT_IDS` بس (`diagNote` + مش في الخفيف).
 */
import { looksLikeGps } from "./headerlessColumns";

/** أقصى أعمدة بتتكتب لكل مربع (ملف بمية عمود مايكبّرش السطر) */
export const SORT_COLS_MAX_HEADERS = 30;
const MAX_LABEL = 30;

const clip = (s: unknown): string => {
  const t = String(s ?? "").trim();
  return t.length > MAX_LABEL ? `${t.slice(0, MAX_LABEL)}…` : t;
};

export interface DiagBox {
  /** data · member · team · group-1 · extra-1 · referral · ref-1 · records */
  box: string;
  rows: number;
  headers: readonly string[];
}

export interface DiagCol {
  label: string;
  source: "data" | "referral";
  sourceCols: readonly string[];
}

export interface SortColsSnapshot {
  mode: string;
  boxes: { b: string; n: number; h: string[]; more?: number }[];
  /** «الاسم=d:عمود|عمود» — d من الداتا، r من الإحالة */
  cols: string[];
  shown: string[];
}

export function sortColsSnapshot(a: {
  boxes: readonly DiagBox[];
  cols: readonly DiagCol[];
  shown: readonly string[];
  orderMode: string;
}): SortColsSnapshot {
  return {
    mode: a.orderMode,
    boxes: a.boxes
      .filter((b) => (b.rows ?? 0) > 0 || (b.headers?.length ?? 0) > 0)
      .map((b) => {
        const hs = b.headers ?? [];
        return {
          b: b.box,
          n: b.rows ?? 0,
          h: hs.slice(0, SORT_COLS_MAX_HEADERS).map(clip),
          ...(hs.length > SORT_COLS_MAX_HEADERS ? { more: hs.length - SORT_COLS_MAX_HEADERS } : {}),
        };
      }),
    cols: a.cols.map((c) => `${clip(c.label)}=${c.source === "referral" ? "r" : "d"}:${c.sourceCols.map(clip).join("|")}`),
    shown: a.shown.map(clip),
  };
}

export interface GpsResultStats {
  /** نتايج مطابقة (exact/fuzzy) */
  matched: number;
  /** منهم ليها صف داتا */
  withData: number;
  /** منهم الموقع (لينك/إحداثيات) ظاهر في عمود من الأعمدة المعروضة */
  gpsShown: number;
  /** منهم صف الداتا فيه موقع في أي عمود (ظاهر ولا لأ) */
  linkInData: number;
}

/**
 * الموقع **ظاهر** في النتيجة ولا **موجود في الداتا ومستخبي**؟ `read` = نفس قراية خلية الجدول (`cellValue` في صفحة الفرز)
 * عشان الرقم يبقى اللي المندوب شايفه بالظبط.
 */
export function gpsResultStats<C extends { source: string }>(
  results: readonly { status: string; dataRow?: Record<string, string> }[],
  shown: readonly C[],
  read: (row: Record<string, string> | undefined, col: C) => string,
): GpsResultStats {
  const dataCols = shown.filter((c) => c.source !== "referral");
  let matched = 0, withData = 0, gpsShown = 0, linkInData = 0;
  for (const r of results) {
    if (r.status === "none") continue;
    matched++;
    const row = r.dataRow;
    if (!row) continue;
    withData++;
    if (dataCols.some((c) => looksLikeGps(read(row, c)))) gpsShown++;
    if (Object.values(row).some((v) => looksLikeGps(String(v ?? "")))) linkInData++;
  }
  return { matched, withData, gpsShown, linkInData };
}
