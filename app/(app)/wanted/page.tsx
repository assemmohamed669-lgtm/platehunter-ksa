"use client";

/**
 * صفحة «المطلوب» — زر «فرز» يطابق شيت التشييك (المطلوبين) على شيت الداتا وشيت
 * السجلات (field_check)، ويطلّع ويندوين. أعمدة النتيجة ثابتة (رقم اللوحة/نوع/ماركة/
 * بنك-شركة/شارع/حي/ملاحظات/GPS) — بتتجمّع من الداتا + شيت التشييك (الماركة والبنك
 * منه). النتيجة بترتيب الداتا (مناطق تحت بعضها)، واللوحات المكررة كل واحدة بلون.
 * النتيجة بتتخزّن في الذاكرة فبتفضل ثابتة لو خرجت من الصفحة ورجعت.
 *
 * 📄 «شهايد النهارده» (المالك ٥ أكتوبر ٢٠٢٦ — السوبر أدمن الأول): جملة خضرا بعدد الشهايد اللي
 * نزلت النهارده + زرار بيفرزها على نفس داتا صفحة الفرز والسجلات (`components/DailyCertSort.tsx` —
 * نفس المربع في تبويب «شهايد» لمشتركين الصوت فقط). فرز المطلوب العادي زي ما هو.
 */
import { useEffect, useRef, useState } from "react";
import { Crosshair, Trash2, RefreshCw } from "lucide-react";
import WantedResultsTable, { wantedDataCols, type WantedRow } from "@/components/WantedResultsTable";
import { supabase } from "@/lib/supabaseClient";
import { DAILY_CERTS_FOR_ALL } from "@/lib/certDaily";
import DailyCertSort from "@/components/DailyCertSort";
import { loadColumnOrder, saveColumnOrder, optionalAvailable, toggleColumn, loadOrderMode, saveOrderMode, type OrderMode } from "@/lib/columnOrder";
import { ChevronDown } from "lucide-react";
import ShareSortButton from "@/components/ShareSortButton";
import { getUploadedFile, getAllFieldCheckEntries, type FieldCheckEntry } from "@/lib/idb";
import { recordsLockedNow } from "@/lib/groupLocks";
import { getDataMeta, getSampleRows, iterateRows } from "@/lib/dataStore";
import { diagActive, diagNote } from "@/lib/deviceDiag";
import { collapseDuplicateChecks } from "@/lib/fieldCheck";
import { detectPlateColumn, normalizePlate, bankPlateToArabic } from "@/lib/plateParser";
import { resolveDataPlateCol } from "@/lib/dataSources";
import { gpsCellCoords, gpsCellToLink, toMapsLink } from "@/lib/gps";
import { buildColoredSortExcel } from "@/lib/excel";
import { playSortBeep } from "@/lib/sortBeep";
import { resolveCheckColumns, inferVehicleType } from "@/lib/wantedColumns";
import { recordPlaceOf } from "@/lib/recordPlace";
import { resolveResultColumns } from "@/lib/resultColumns";
import { detectLocationColumn, neighborsInSameLocation } from "@/lib/locationNeighbors";
import LocationNeighborsModal, { type NeighborsView } from "@/components/LocationNeighborsModal";
import CertificateSearch from "@/components/CertificateSearch";
import { shareFileName } from "@/lib/shareNames";
import { buildDisplayRows } from "@/lib/exportColumns";
import { useNearestShareOn, orderByIds } from "@/lib/nearestShare";

// كاش على مستوى الموديول — بيخلّي نتيجة الفرز ثابتة لو المندوب خرج من الصفحة ورجع.
let wantedCache: { dataRows: WantedRow[]; recordRows: WantedRow[]; sorted: boolean } | null = null;
// الداتا المرتّبة الكاملة + عمود الموقع/اللوحة — لميزة «موقعها» (جيران نفس الشارع).
let wantedNeighborData: { orderedData: Record<string, string>[]; locCol: string | null; plateCol: string; detailCols: string[] } | null = null;

/** تاريخ تشييك المندوب بنفس شكل صفحة التشييك (يوم-شهر-سنة ساعة:دقيقة). */
function fmtCheckDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function findGps(row: Record<string, string>): { lat: number; lng: number } | null {
  for (const v of Object.values(row)) {
    const g = gpsCellCoords(String(v ?? ""));
    if (g) return g;
  }
  return null;
}

// كل بيانات صف المطلوب بالاسم (للتصدير) — نرتّبها بعد كده بترتيب المندوب.
function wantedFullRow(r: WantedRow): Record<string, string> {
  return {
    "رقم اللوحة": r.plate, "نوع السيارة": r.type, "العنوان": r.address, "الحي": r.district ?? "",
    "الماركة": r.brand, "البنك": r.bank ?? "", "GPS": r.mapsLink, "اللون": r.color,
    "سنة الصنع": r.year, "تاريخ التسجيل": r.date,
  };
}

// صفوف تصدير النافذة بترتيب المندوب — يُستخدم للإكسيل والصورة والمشاركة. رقم
// اللوحة ثابت أول عمود، بعده الثابت (نوع/ماركة) + اللي المندوب اختاره.
function toExportRows(rows: WantedRow[], colOrder: string[], mode: OrderMode): Record<string, unknown>[] {
  const cols = ["رقم اللوحة", ...wantedDataCols(rows, colOrder, mode)];
  return rows.map((r) => {
    const f = wantedFullRow(r);
    const o: Record<string, unknown> = {};
    for (const c of cols) o[c] = f[c] ?? "";
    return o;
  });
}

// لون هيكس لكل لوحة مكررة (>1) بترتيب أول ظهور — نفس بالِتة الفرز، عشان الإكسيل
// الملوّن يطابق تلوين الجدول والصورة (اللوحات المتشابهة كل واحدة بلون).
const DUPE_HEX = ["#FEF9C3", "#DBEAFE", "#DCFCE7", "#F3E8FF", "#FFEDD5", "#FCE7F3", "#CCFBF1", "#FEE2E2"];
function dupeHexColors(rows: WantedRow[]): (string | null)[] {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.norm, (counts.get(r.norm) ?? 0) + 1);
  const colorByNorm = new Map<string, string>();
  let ci = 0;
  for (const r of rows) {
    if ((counts.get(r.norm) ?? 0) > 1 && !colorByNorm.has(r.norm)) {
      colorByNorm.set(r.norm, DUPE_HEX[ci % DUPE_HEX.length]); ci++;
    }
  }
  return rows.map((r) => colorByNorm.get(r.norm) ?? null);
}

// صورة جدول ملوّنة للنافذة (زي الفرز) — بدون عمود GPS (الرابط مالوش لازمة في صورة)،
// وكل لوحة مكررة بلون (rowColors = dupeHexColors).
function toImageTable(rows: WantedRow[], colOrder: string[], mode: OrderMode): { columns: string[]; rows: string[][]; rowColors?: (string | null)[] } {
  // حسب الوضع، وبدون GPS (الرابط مالوش لازمة في الصورة).
  const columns = ["رقم اللوحة", ...wantedDataCols(rows, colOrder, mode)].filter((c) => c !== "GPS");
  const tableRows = rows.map((r) => { const f = wantedFullRow(r); return columns.map((c) => f[c] ?? ""); });
  return { columns, rows: tableRows, rowColors: dupeHexColors(rows) };
}

export default function WantedPage() {
  const [sorting, setSorting] = useState(false);
  const [sorted, setSorted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dataRows, setDataRows] = useState<WantedRow[]>([]);
  const [recordRows, setRecordRows] = useState<WantedRow[]>([]);
  const [neighborView, setNeighborView] = useState<NeighborsView | null>(null);
  // ترتيب الأعمدة (نفس المحفوظ من الفرز) — يطبّق على جدول المطلوب والإكسيل والصورة.
  const [colOrder, setColOrder] = useState<string[]>([]);
  const [orderMode, setOrderModeState] = useState<OrderMode>("basic");
  const [colPickerOpen, setColPickerOpen] = useState(false);
  useEffect(() => { setColOrder(loadColumnOrder()); setOrderModeState(loadOrderMode()); }, []);

  // 📄 «شهايد النهارده» — للكل من «انشر للكل» (`DAILY_CERTS_FOR_ALL` — false يرجّعها للسوبر أدمن بس)
  const [isSuper, setIsSuper] = useState(false);
  const certsAllowed = DAILY_CERTS_FOR_ALL || isSuper;
  // 📍 المشاركة بنفس ترتيب «الأقرب» (`lib/nearestShare.ts`) — كل نافذة بترتيبها (بالعنوان)
  const nearestShare = useNearestShareOn();
  const nearOrderRef = useRef<Record<string, string[] | null>>({});
  useEffect(() => {
    (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (!data.user) return;
        const { data: prof } = await supabase.from("profiles").select("is_super").eq("id", data.user.id).single();
        setIsSuper((prof as { is_super?: boolean } | null)?.is_super === true);
      } catch { /* مش عارفين — من غير الميزة */ }
    })();
  }, []);
  function setOrderMode(m: OrderMode) { setOrderModeState(m); saveOrderMode(m); }
  function toggleOrderCol(label: string) { setColOrder((prev) => { const next = toggleColumn(prev, label); saveColumnOrder(next); return next; }); }
  const ALL_OPTIONAL = ["العنوان", "الحي", "البنك", "GPS", "اللون", "سنة الصنع", "تاريخ التسجيل"];
  const orderableCols = optionalAvailable(wantedDataCols([...dataRows, ...recordRows], ALL_OPTIONAL));

  // نافذة «موقعها» — ١٥ سيارة قبلها و١٥ بعدها بالموضع من ملف الداتا المرتّب.
  function showNeighbors(r: WantedRow) {
    const nd = wantedNeighborData;
    if (!nd) { alert("اعمل «فرز» الأول عشان نحدّد موقع السيارة."); return; }
    // عمود الموقع اختياري — النافذة بقت ١٥+١٥ بالموضع.
    let idx = (r.dataIdx != null && r.dataIdx >= 0 && r.dataIdx < nd.orderedData.length) ? r.dataIdx : -1;
    // احتياطي: نتايج قديمة (مفيش dataIdx) — ندوّر على أول صف داتا بنفس اللوحة.
    if (idx < 0 && r.norm) idx = nd.orderedData.findIndex((row) => normalizePlate(bankPlateToArabic(String(row[nd.plateCol] ?? ""))) === r.norm);
    if (idx < 0) { alert("تعذّر تحديد موقع السيارة في ملف الداتا. جرّب تعمل «فرز» من جديد."); return; }
    const ctx = neighborsInSameLocation(nd.orderedData, idx, nd.locCol);
    setNeighborView({ ...ctx, target: nd.orderedData[idx], plateCol: nd.plateCol, detailCols: nd.detailCols });
  }

  // استرجاع النتيجة المخزّنة عند العودة للصفحة.
  useEffect(() => {
    if (wantedCache) {
      setDataRows(wantedCache.dataRows);
      setRecordRows(wantedCache.recordRows);
      setSorted(wantedCache.sorted);
    }
  }, []);

  function persist(dRows: WantedRow[], rRows: WantedRow[], isSorted: boolean) {
    wantedCache = { dataRows: dRows, recordRows: rRows, sorted: isSorted };
  }

  async function runSort() {
    if (sorting) return;
    playSortBeep();   // تأكيد صوتي إن الفرز بدأ
    setSorting(true); setError(null);
    /**
     * 🩺 الصندوق الأسود (حساب واحد — «المطلوب كانت بتقفل البرنامج» على آيفون ٢٣ أكتوبر ٢٠٢٦): كل خطوة وأرقامها بتتحفظ
     * على الموبايل لحظتها — لو البرنامج اتقفل، آخر خطوة اتكتبت هي اللي وقع عندها. باقي المناديب: ولا حاجة.
     */
    const dn = (step: string, d: Record<string, unknown> = {}) => { if (diagActive()) diagNote("wanted-sort", { step, ...d }); };
    const t0 = Date.now();
    dn("start");
    try {
      const [checkRec, dataRec, fieldEntries] = await Promise.all([
        getUploadedFile("local", "check"),
        getUploadedFile("local", "data"),
        // 🔒 عضو مجموعة مقفول عليه السجلات (`lib/groupLocks.ts`) ⇒ ويندو السجلات فاضي.
        recordsLockedNow() ? Promise.resolve([] as FieldCheckEntry[])
          : getAllFieldCheckEntries().catch(() => [] as FieldCheckEntry[]).then(collapseDuplicateChecks),
      ]);
      dn("loaded", {
        ms: Date.now() - t0, checkRows: checkRec?.rows.length ?? 0, checkCols: checkRec?.headers.length ?? 0,
        dataRows: dataRec?.rows.length ?? 0, dataStreamed: !!dataRec?.streamed, records: fieldEntries.length,
      });
      // ملفات الداتا الإضافية (data-2, data-3...) — بتتدمج مع الأساسي في الفرز.
      const extraDataRecs: NonNullable<typeof dataRec>[] = [];
      for (let n = 2; n < 100; n++) {
        const rec = await getUploadedFile("local", `data-${n}`);
        if (!rec) break;
        extraDataRecs.push(rec);
      }
      dn("extras", { ms: Date.now() - t0, extras: extraDataRecs.map((r) => ({ rows: r.rows.length, streamed: !!r.streamed })) });

      if (!checkRec) { setError("مفيش ملف تشييك (المطلوبين). ارفعه من صفحة التشييك الأول."); setSorting(false); return; }
      const checkCol = detectPlateColumn(checkRec.headers, checkRec.rows);
      if (!checkCol) { setError("مش لاقي عمود اللوحة في ملف التشييك."); setSorting(false); return; }

      // أعمدة الماركة / نوع السيارة / البنك من شيت التشييك.
      // ملاحظة: الموديل (النترا/بيكانتو...) بيتحسب «ماركة» حتى لو مكتوب في عمود «النوع»؛
      // و«نوع السيارة» بيتاخد من عمود نوع مستقل بس، وإلا بيتّستنتج من نص الماركة.
      const { brandCol, typeCol: checkTypeCol, bankCol } = resolveCheckColumns(checkRec.headers);
      // اللون/سنة الصنع من شيت التشييك (بالاسم أو بالمحتوى — resolveResultColumns).
      const checkResolved = resolveResultColumns(checkRec.headers, checkRec.rows, checkCol);
      const checkSrc = (key: string) => checkResolved.find((c) => c.key === key)?.sourceCol ?? null;
      const colorCheckCol = checkSrc("color");
      const yearCheckCol = checkSrc("year");

      // قائمة المطلوبين المطبّعة + صف كل لوحة (لجلب الماركة/البنك).
      const wanted = new Set<string>();
      const checkRowByNorm = new Map<string, Record<string, string>>();
      for (const r of checkRec.rows) {
        const norm = normalizePlate(bankPlateToArabic(String(r[checkCol] ?? "")));
        if (!norm) continue;
        wanted.add(norm);
        if (!checkRowByNorm.has(norm)) checkRowByNorm.set(norm, r);
      }
      const brandOf = (norm: string) => (brandCol ? String(checkRowByNorm.get(norm)?.[brandCol] ?? "").trim() : "");
      const bankOf = (norm: string) => (bankCol ? String(checkRowByNorm.get(norm)?.[bankCol] ?? "").trim() : "");
      const typeOfCheck = (norm: string) => (checkTypeCol ? String(checkRowByNorm.get(norm)?.[checkTypeCol] ?? "").trim() : "");
      const colorOf = (norm: string) => (colorCheckCol ? String(checkRowByNorm.get(norm)?.[colorCheckCol] ?? "").trim() : "");
      const yearOf = (norm: string) => (yearCheckCol ? String(checkRowByNorm.get(norm)?.[yearCheckCol] ?? "").trim() : "");
      dn("index", { ms: Date.now() - t0, wanted: wanted.size });

      // (١) مطابقة على كل ملفات الداتا (الأساسي + الإضافية) — بترتيب الملفات ثم
      // الداتا (مناطق تحت بعضها). الملف الأساسي الكبير (>3MB) بيكون متخزّن في
      // dataStore (streaming) مش في getUploadedFile — فبنقراه متدفّق زي صفحة الفرز
      // عشان الآيفون مايكرّشش ومايطلّعش صفر.
      const dRows: WantedRow[] = [];
      let di = 0;
      // قائمة الداتا المرتّبة كاملة (كل الصفوف) — لميزة «موقعها» (جيران نفس الشارع).
      // بتتبني للملفات الصغيرة (الذاكرة) بس؛ الملف الكبير المتدفّق بنسيبها فاضية
      // (المطابقات بتظهر عادي، وميزة «موقعها» بتتحسب وقت الطلب زي الفرز).
      const orderedData: Record<string, string>[] = [];
      let neighborLocCol: string | null = null;
      let neighborPlateCol = "";
      let neighborDetailCols: string[] = [];
      // عمود أول ملف داتا بيبقى الاحتياطي لباقي الملفات — من غيره الملف اللي
      // الكشف مالقاش فيه دليل بيتفرز على **أول عمود** فمايطلّعش ولا سيارة.
      let baseDataCol: string | null = null;

      function setupNeighbors(headers: string[], dataCol: string) {
        if (neighborPlateCol) return;
        neighborPlateCol = dataCol;
        neighborLocCol = detectLocationColumn(headers);
        const t = headers.find((h) => /نوع|طراز/i.test(h)) ?? headers.find((h) => /ماركة|صانع|vehicle|model|make/i.test(h));
        const addr = headers.find((h) => /العنوان|عنوان|الشارع|شارع|address|street/i.test(h)) ?? neighborLocCol ?? undefined;
        neighborDetailCols = [...new Set([t, addr].filter((h): h is string => !!h && h !== dataCol))];
      }
      type Srcs = { typeSrc: string | null; brandSrc: string | null; addrSrc: string | null; distSrc: string | null; gpsSrc: string | null; colorSrc: string | null; yearSrc: string | null; dateSrc: string | null };
      function srcsOf(headers: string[], sample: Record<string, string>[], dataCol: string): Srcs {
        const resolved = resolveResultColumns(headers, sample, dataCol);
        const s = (key: string) => resolved.find((c) => c.key === key)?.sourceCol ?? null;
        return { typeSrc: s("type"), brandSrc: s("brand"), addrSrc: s("address"), distSrc: s("district"), gpsSrc: s("gps"), colorSrc: s("color"), yearSrc: s("year"), dateSrc: s("date") };
      }
      // بيرجّع صف نتيجة من صف داتا لو اللوحة مطلوبة (وإلا null). مشترك بين المسار
      // العادي (ذاكرة) والمسار المتدفّق (dataStore).
      function buildFromRow(row: Record<string, string>, dataCol: string, srcs: Srcs, gIdx?: number): WantedRow | null {
        const norm = normalizePlate(bankPlateToArabic(String(row[dataCol] ?? "")));
        if (!norm || !wanted.has(norm)) return null;
        const val = (s: string | null) => (s ? String(row[s] ?? "").trim() : "");
        const rawGps = val(srcs.gpsSrc);
        let mapsLink = gpsCellToLink(rawGps);
        let coords = gpsCellCoords(rawGps);
        if (!mapsLink) {
          const g = findGps(row);
          if (g) { coords = g; mapsLink = toMapsLink(g.lat, g.lng); }
        }
        const brand = brandOf(norm) || val(srcs.brandSrc);
        return {
          id: `d${di++}`,
          plate: bankPlateToArabic(String(row[dataCol] ?? "")).trim() || norm,
          norm,
          type: val(srcs.typeSrc) || typeOfCheck(norm) || inferVehicleType(brand),
          brand,
          bank: bankOf(norm),
          address: val(srcs.addrSrc),
          district: val(srcs.distSrc),
          color: colorOf(norm) || val(srcs.colorSrc),
          year: yearOf(norm) || val(srcs.yearSrc),
          date: val(srcs.dateSrc),
          mapsLink,
          lat: coords?.lat,
          lng: coords?.lng,
          dataIdx: gIdx,
        };
      }

      // (١-أ) الملف الأساسي الكبير في dataStore — متدفّق (مايتحملش في الذاكرة).
      const bigMeta = await getDataMeta("data");
      if (bigMeta) {
        const sample = await getSampleRows(50);
        const dataCol = resolveDataPlateCol(bigMeta.headers, sample, baseDataCol) || bigMeta.plateCol;
        if (dataCol) {
          baseDataCol ??= dataCol;
          setupNeighbors(bigMeta.headers, dataCol);
          const srcs = srcsOf(bigMeta.headers, sample, dataCol);
          let gj = 0;
          dn("data-stream", { ms: Date.now() - t0, rows: bigMeta.rowCount });
          let nextMark = 100_000;
          await iterateRows(async (batch) => {
            for (const row of batch) {
              const wr = buildFromRow(row, dataCol, srcs, gj++);
              if (wr) dRows.push(wr);
            }
            if (gj >= nextMark) { nextMark += 100_000; dn("data-progress", { ms: Date.now() - t0, scanned: gj, matches: dRows.length }); }
            await new Promise<void>((r) => setTimeout(r, 0)); // yield — مايجمّدش الواجهة
          }, { slot: "data" });
        }
      } else if (dataRec) {
        // (١-ب) ملف أساسي صغير في الذاكرة — بنبني orderedData كمان لميزة «موقعها».
        const dataCol = resolveDataPlateCol(dataRec.headers, dataRec.rows, baseDataCol);
        if (dataCol) {
          baseDataCol ??= dataCol;
          setupNeighbors(dataRec.headers, dataCol);
          const srcs = srcsOf(dataRec.headers, dataRec.rows, dataCol);
          dn("data-mem", { ms: Date.now() - t0, rows: dataRec.rows.length });
          for (const row of dataRec.rows) {
            const gIdx = orderedData.length;
            orderedData.push(row);
            const wr = buildFromRow(row, dataCol, srcs, gIdx);
            if (wr) dRows.push(wr);
          }
        }
      }

      // (١-ج) ملفات الداتا الإضافية (data-2, data-3...). الكبير/متعدد الورقات سجله فيه عيّنة ٥٠ صف
      // بس والصفوف كلها على الجهاز (streamSlot) — كان بيتفرز على العيّنة فكأنه مش موجود (المالك ٥
      // أكتوبر ٢٠٢٦: «لما بضيف داتا اضافيه مش بيرفرز عليها»). بيتقري من الجهاز زي الأساسي الكبير.
      for (const rec of extraDataRecs) {
        if (rec.streamed && rec.streamSlot) {
          const slot = rec.streamSlot;
          const meta = await getDataMeta(slot).catch(() => null);
          if (!meta) continue;   // قاعدته اتمسحت — نتخطّاه زي صفحة الفرز
          const sample = await getSampleRows(50, slot).catch(() => rec.rows);
          const dataCol = resolveDataPlateCol(meta.headers, sample, baseDataCol) || meta.plateCol;
          if (!dataCol) continue;
          baseDataCol ??= dataCol;
          setupNeighbors(meta.headers, dataCol);
          const srcs = srcsOf(meta.headers, sample, dataCol);
          await iterateRows(async (batch) => {
            // من غير موضع: الصفوف دي مش في orderedData («موقعها» هنا للذاكرة بس)
            for (const row of batch) {
              const wr = buildFromRow(row, dataCol, srcs);
              if (wr) dRows.push(wr);
            }
            await new Promise<void>((r) => setTimeout(r, 0)); // yield — مايجمّدش الواجهة
          }, { slot });
          continue;
        }
        const dataCol = resolveDataPlateCol(rec.headers, rec.rows, baseDataCol);
        if (!dataCol) continue;
        baseDataCol ??= dataCol;
        setupNeighbors(rec.headers, dataCol);
        const srcs = srcsOf(rec.headers, rec.rows, dataCol);
        for (const row of rec.rows) {
          const gIdx = orderedData.length;
          orderedData.push(row);
          const wr = buildFromRow(row, dataCol, srcs, gIdx);
          if (wr) dRows.push(wr);
        }
      }
      wantedNeighborData = { orderedData, locCol: neighborLocCol, plateCol: neighborPlateCol, detailCols: neighborDetailCols };
      dn("data-done", { ms: Date.now() - t0, matches: dRows.length, ordered: orderedData.length });

      // (٢) مطابقة على شيت السجلات (field_check).
      const rRows: WantedRow[] = [];
      let j = 0;
      for (const e of fieldEntries) {
        const norm = normalizePlate(bankPlateToArabic(e.plate));
        if (!norm || !wanted.has(norm)) continue;
        const brand = brandOf(norm);
        const recType = (e.row?.["النوع"] || e.row?.["نوع السيارة"] || "").trim();
        // العنوان والحي عمودين منفصلين — زي نافذة الداتا بالظبط. حي المندوب بأي اسم (التشييك/Voice PRO/المجمّع/التسجيل)،
        // كان بيقرا «الشارع»/«العنوان» بس فيطلع فاضي (المالك ١٨ ديسمبر ٢٠٢٦ — `lib/recordPlace.ts`).
        const { address, district } = recordPlaceOf(e);
        rRows.push({
          id: `r${j++}`,
          plate: bankPlateToArabic(e.plate).trim() || e.plate,
          norm,
          type: recType || typeOfCheck(norm) || inferVehicleType(brand),
          brand,
          bank: bankOf(norm),
          address,
          district,
          color: colorOf(norm),
          year: yearOf(norm),
          // تاريخ **تشييك المندوب** للّوحة (checkedAt) — هو التاريخ اللي يهمه هنا،
          // وموجود لكل سجل مهما كان مصدره (يدوي/صوت/كاميرا/شاصي). بنرجع لأعمدة
          // الشيت بس لو السجل قديم ومفيهوش وقت تشييك.
          date: e.checkedAt
            ? fmtCheckDate(e.checkedAt)
            : (e.row?.["التاريخ"] || e.row?.["تاريخ التسجيل"] || "").trim(),
          mapsLink: e.mapsLink || "",
          lat: e.lat,
          lng: e.lng,
        });
      }

      dn("records-done", { ms: Date.now() - t0, matches: rRows.length });
      setDataRows(dRows); setRecordRows(rRows); setSorted(true);
      persist(dRows, rRows, true);
      dn("done", { ms: Date.now() - t0, dataResults: dRows.length, recordResults: rRows.length });
      // الجدول اترسم؟ (لو البرنامج اتقفل وهو بيرسم النتيجة، الخطوة دي مش هتتكتب)
      if (diagActive()) setTimeout(() => dn("rendered", { ms: Date.now() - t0 }), 1500);
    } catch (err) {
      dn("error", { ms: Date.now() - t0, msg: err instanceof Error ? err.message.slice(0, 160) : String(err).slice(0, 160) });
      setError(`تعذّر الفرز: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSorting(false);
    }
  }

  function deleteFromData(ids: string[]) {
    const s = new Set(ids);
    setDataRows((prev) => { const next = prev.filter((r) => !s.has(r.id)); persist(next, recordRows, true); return next; });
  }
  function deleteFromRecords(ids: string[]) {
    const s = new Set(ids);
    setRecordRows((prev) => { const next = prev.filter((r) => !s.has(r.id)); persist(dataRows, next, true); return next; });
  }

  function windowBlock(title: string, rows: WantedRow[], onDelete: (ids: string[]) => void, clearAll: () => void, onLocate?: (r: WantedRow) => void) {
    // 📍 المشاركة بترتيب الشاشة لو المندوب داس «الأقرب» (المالك ٦ نوفمبر ٢٠٢٦ — السوبر أدمن الأول)
    const shareRows = () => (nearestShare ? orderByIds(rows, nearOrderRef.current[title]) : rows);
    // صفوف التصدير من غير الأعمدة الفاضية (buildDisplayRows) — بترتيب المندوب
    const exportRows = () => buildDisplayRows(toExportRows(shareRows(), colOrder, orderMode)).rows;
    return (
      <div className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-3" dir="rtl">
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-ink">{title}</span>
          <span className="rounded-full bg-brand/15 px-2 py-0.5 text-xs font-bold text-brand">{rows.length} لوحة</span>
        </div>
        <WantedResultsTable rows={rows} onDelete={onDelete} onLocate={onLocate} colOrder={colOrder} orderMode={orderMode}
          onOrderChange={(ids) => { nearOrderRef.current[title] = ids; }} />
        {rows.length > 0 && (
          <div className="flex flex-col gap-2 pt-1">
            {/* زرّين تحت بعض: مشاركة النتيجة (قائمة: فتح إكسيل / واتساب / صورة) + مسح.
                الإكسيل ملوّن باللوحات المكررة (dupeHexColors) و RTL بمحاذاة يمين (buildColoredSortExcel). */}
            <ShareSortButton
              title={title}
              fileName={shareFileName("wanted")}
              label="مشاركة النتيجة"
              rows={exportRows}
              excelBlob={async () => ({ blob: await buildColoredSortExcel(exportRows(), title, dupeHexColors(shareRows())), ext: "xlsx" })}
              imageTable={() => toImageTable(shareRows(), colOrder, orderMode)}
              shareAllAtOnce
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-night transition hover:bg-primary/90 disabled:opacity-60"
            />
            <button onClick={clearAll} className="flex w-full items-center justify-center gap-2 rounded-xl border border-danger/50 bg-danger/10 py-3 text-sm font-bold text-danger transition hover:bg-danger/20"><Trash2 size={15} /> مسح نتايج الفرز</button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Crosshair size={20} className="text-danger" />
        <div>
          <h1 className="text-xl font-black text-ink">المطلوب</h1>
          <p className="text-xs text-muted">فرز المطلوبين على الداتا والسجلات.</p>
        </div>
      </div>

      <button onClick={runSort} disabled={sorting}
        className="flex items-center justify-center gap-2 rounded-2xl bg-brand py-3 text-sm font-bold text-night transition hover:bg-brand/90 disabled:opacity-50 active:scale-[0.99]">
        {sorting ? <RefreshCw size={16} className="animate-spin" /> : <Crosshair size={16} />}
        {sorting ? "جاري الفرز..." : "فرز المطلوبين"}
      </button>

      {error && <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-center text-sm text-danger" dir="rtl">{error}</p>}

      {/* 📄 «شهايد النهارده» — جملة خضرا بالعدد (بتتحدّث كل دقيقة) + زرار الفرز + نافذتين */}
      {certsAllowed && <DailyCertSort variant="sorting" isSuper={isSuper} />}

      {/* بحث عن شهادة السحب — برقم اللوحة أو الهيكل، من Google Drive */}
      <CertificateSearch />

      {/* ترتيب الأعمدة — نفس المحفوظ من الفرز؛ يطبّق على الجدول والإكسيل والصورة. */}
      {sorted && orderableCols.length > 0 && (
        <div className="rounded-xl border border-border bg-surface" dir="rtl">
          <button onClick={() => setColPickerOpen((v) => !v)} className="flex w-full items-center justify-between px-3 py-2.5 text-sm font-bold text-ink">
            <span>ترتيب الأعمدة {orderMode === "custom" ? `(تخصيص · ${colOrder.length})` : "(أساسي)"}</span>
            <ChevronDown size={16} className={`text-muted transition-transform duration-200 ${colPickerOpen ? "rotate-180" : ""}`} />
          </button>
          {colPickerOpen && (
            <div className="space-y-2.5 border-t border-border px-3 pb-3 pt-2">
              <div className="flex flex-col gap-1.5">
                <button onClick={() => setOrderMode("basic")}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold transition ${orderMode === "basic" ? "border-primary bg-primary/10 text-primary" : "border-border text-muted"}`}>
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${orderMode === "basic" ? "border-primary" : "border-muted"}`}>{orderMode === "basic" && <span className="h-2 w-2 rounded-full bg-primary" />}</span>
                  الترتيب الأساسي للأعمدة (زي البرنامج)
                </button>
                <button onClick={() => setOrderMode("custom")}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold transition ${orderMode === "custom" ? "border-primary bg-primary/10 text-primary" : "border-border text-muted"}`}>
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${orderMode === "custom" ? "border-primary" : "border-muted"}`}>{orderMode === "custom" && <span className="h-2 w-2 rounded-full bg-primary" />}</span>
                  تخصيص (رتّب الأعمدة بنفسك)
                </button>
              </div>
              {orderMode === "custom" && (
                <div className="space-y-2.5 border-t border-border pt-2.5">
                  <div>
                    <p className="mb-1 text-[11px] text-muted">📌 ثابت في الأول (مايتغيّرش):</p>
                    <div className="flex flex-wrap gap-1.5">
                      <span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-bold text-muted">📌 رقم اللوحة</span>
                    </div>
                  </div>
                  <div>
                    <p className="mb-1 text-[11px] text-muted">دوس بالترتيب اللي عايزه — الرقم بيبان جنبه (دوس تاني يشيله):</p>
                    <div className="flex flex-wrap gap-2">
                      {orderableCols.map((label) => {
                        const idx = colOrder.indexOf(label);
                        const on = idx >= 0;
                        return (
                          <button key={label} onClick={() => toggleOrderCol(label)}
                            className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition ${on ? "bg-primary text-night font-bold" : "border border-border text-muted"}`}>
                            {on && <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/25 text-[10px] font-black">{idx + 1}</span>}
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {sorted && (
        <>
          {windowBlock("مطلوبين في الداتا", dataRows, deleteFromData, () => {
            if (!window.confirm(`متأكد إنك عايز تمسح كل الـ ${dataRows.length} لوحة من النافذة دي؟`)) return;
            setDataRows([]); persist([], recordRows, true);
          }, showNeighbors)}
          {windowBlock("مطلوبين في السجلات", recordRows, deleteFromRecords, () => {
            if (!window.confirm(`متأكد إنك عايز تمسح كل الـ ${recordRows.length} لوحة من النافذة دي؟`)) return;
            setRecordRows([]); persist(dataRows, [], true);
          })}
        </>
      )}

      <LocationNeighborsModal view={neighborView} onClose={() => setNeighborView(null)} />
    </div>
  );
}
