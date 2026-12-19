"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { isLocationHeader } from "@/lib/locationPrivacy";
import { copyMemberData } from "@/lib/memberShareGuard";
import {
  ListFilter, CheckCircle2, AlertTriangle, Copy, Check, Share2,
  Navigation, ZoomIn, ZoomOut, FileSpreadsheet,
  ChevronDown, CheckSquare, Square, Trash2, ScanLine, X, Plus, MapPin, History,
  Lock, LockOpen, Pencil, Loader2,
} from "lucide-react";
import FileUploadBox from "@/components/FileUploadBox";
import PlateBadge from "@/components/PlateBadge";
import { parseExcelFile,
  type ExcelTable, buildSpreadsheetBlob, buildSortBlobBestEffort,
  openExcelBlob, shareExcelBlob, buildRowSummaryText, readAllSheetsRaw, readSheetNames,
} from "@/lib/excel";
import {
  detectPlateColumn, detectPlateColumnByContent, detectArabicPlateColumn, pickArabicPlateColumn, bankPlateToArabic, normalizePlate, matchTokensAgainstRows, tokenizePastedPlates, collectReferralEntries, type ReferralSource, type MatchResult, type TokenMatch,
} from "@/lib/plateParser";
import { referralBlocks, type ReferralBlock } from "@/lib/sideBySideTables";
import { groupResultsBySource } from "@/lib/resultWindows";
import { buildExportRows, buildDisplayRows } from "@/lib/exportColumns";
import { useNearestShareOn } from "@/lib/nearestShare";
import { usePasteAnyData, pasteSortReady } from "@/lib/pasteAnyData";
import { combinedDupColorMap, recordRowKey } from "@/lib/dupColors";
import DataEditLink from "@/components/DataEditLink";
import { logAgentEvent, isMapsHref } from "@/lib/agentEvents";
import { playSortBeep } from "@/lib/sortBeep";
import { withLocationLink, buildSelectedShareText, pickMapsLink, pickRowCoords } from "@/lib/shareLocation";
import { matchesPreferred, guessDefaultColumns, isMandatory } from "@/lib/sortingCols";
import { resolveMergedResultColumns, joinDupValues, isHiddenTashyeekCol, defaultDataCols, recordDateOf, hasDateColumn, RECORD_DATE_LABEL, type ResultColumnSource, type MergedResultColumn } from "@/lib/resultColumns";
import { headerKey, rowCell, colsByLabels, isUsedHeader } from "@/lib/resultColumnPick";
import { loadColumnOrder, saveColumnOrder, orderedLabels, toggleColumn, loadOrderMode, saveOrderMode, type OrderMode } from "@/lib/columnOrder";
import { AREA_COLUMN } from "@/lib/fieldCheckView";
import { recordAreaRow, withRecordAreaColumn, addColumnOnce, RECORD_AREA_RESULT_LABEL } from "@/lib/recordArea";
import { awaitRecords } from "@/lib/recordsReady";
import { diagActive, diagNote } from "@/lib/deviceDiag";
import { gpsResultStats, sortColsSnapshot, type DiagBox } from "@/lib/sortColsDiag";
import { GROUP_MATCH_MIN_MS, GROUP_RECORDS_WAIT_MS, pagesUpTo, waitUpTo } from "@/lib/groupRecordsWait";
import { getRecordsSheet, getRecordsSummary, fmtCheckDate } from "@/lib/recordsSheet";
import { onFieldChecksChanged } from "@/lib/idb";
import RecordsSheetBox from "@/components/RecordsSheetBox";
import ChassisResultsBox from "@/components/ChassisResultsBox";
import { getChassisRecords, matchChassisRecordsAgainstReferrals, type ChassisSortMatch } from "@/lib/chassisRecords";
import { haversineKm, gpsCellCoords, gpsCellToLink, extractLatLngFromMapsLink, estimateDriveMinutes, formatDistanceKm, formatDurationMin, gpsService } from "@/lib/gps";
import { shareTextViaChooser, copyForWhatsApp, hasSharePartsSheet, splitShareText, isIosDevice } from "@/lib/share";
import { detectLocationColumn, neighborsInSameLocation, neighborsFromStream, findIndexByPlate, sameDataRow } from "@/lib/locationNeighbors";
import { analyzeWorkbook, totalPlates, defaultSelection, type SheetInfo , visibleSheets } from "@/lib/referralSheets";
import ReferralSheetPicker from "@/components/ReferralSheetPicker";
import { syncTeamCheckToLocal } from "@/lib/teamCheck";
import { orderRunsBySheet } from "@/lib/sheetOrder";
import { pasteColumnsOf } from "@/lib/pasteColumns";
import { shareFileName, referralLabel, referralShareName } from "@/lib/shareNames";
import { recordsLockedNow } from "@/lib/groupLocks";
import { fetchMyGroupsNames } from "@/lib/groupNames";
import { importLargeDataFile, importMultiSheetData, getDataMeta, getSampleRows, clearData as clearBigData, iterateRows, type DataMeta } from "@/lib/dataStore";
import {
  recordAppearances, setPlateStatus, setPlateNote, sheetFingerprint, describeHistory, isClosedStatus,
  newHistoryMap, pruneDetail, type HistoryMap, type PlateStatus,
} from "@/lib/plateHistory";
import { loadHistory, saveHistoryEntries, saveHistoryMap } from "@/lib/plateHistoryStore";
import { backupHistory, restoreHistory, pruneRemoteMonths } from "@/lib/plateHistoryBackup";
import PlateHistoryModal from "@/components/PlateHistoryModal";
import LocationNeighborsModal, { type NeighborsView } from "@/components/LocationNeighborsModal";
import { usePinchZoom, usePinchZoomMulti } from "@/components/usePinchZoom";
import {
  saveUploadedFile, getUploadedFile, deleteUploadedFile, type UploadedFileRecord,
} from "@/lib/idb";
import { groupRecordsByPlate, collapseGroupRecordRepeats } from "@/lib/recordResultDedupe";
import { resolveDataPlateCol } from "@/lib/dataSources";
import { fileIdentity } from "@/lib/fileIdentity";
import { loadExtraDataLocks, saveExtraDataLocks, isLockedAt, toggleLockAt, removeLockAt } from "@/lib/dataLocks";
import { nextStreamSlot, savedExtraDataSlot } from "@/lib/extraDataSlot";
import {
  fetchTeamDataState, uploadTeamData, deleteTeamData, downloadTeamData,
  needsTeamDataRefresh, teamIngestMode, setTeamDataOpen, TEAM_DATA_SLOT, type TeamDataState,
} from "@/lib/teamData";
import { fetchMyMemberData, downloadMyMemberData, MEMBER_DATA_SLOT } from "@/lib/memberData";
import { syncMyGroupFiles, loadLocalGroupFiles, type LocalGroupFile } from "@/lib/groupDataFiles";
import { ingestRemoteData, loadLocalRemoteData, clearRemoteData, type RemoteDataState } from "@/lib/remoteDataSlot";
import { combinedCheckPlates, loadAllCheckSources } from "@/lib/checkSheets";
import { splitReferralByCheck, checkSourcesSignature, isNewCacheFresh, resultBelongsOnScreen } from "@/lib/newSortCheck";
import { newPlatesSheet, newPlatesConfirmText, newPlatesShareName } from "@/lib/newPlatesShare";
import ShareSortButton from "@/components/ShareSortButton";
import CertCell from "@/components/CertCell";
import { useCertsEnabled, useCertStates, retryCertificate } from "@/lib/certificateBatch";
import { supabase } from "@/lib/supabaseClient";
import { isRecordsLinked, recordsTarget, unlinkRecords, RECORDS_LINK_EVENT, type RecordsTarget } from "@/lib/recordsAsData";

const ZOOM_LEVELS = [0.7, 0.8, 0.9, 1.0, 1.1, 1.25, 1.4];
const PAGE_SIZE = 50;
const SORT_RESULTS_KEY = "platehunter:sort-results";
const PASTE_RESULTS_KEY = "platehunter:paste-results";

const DUPE_COLORS = [
  { tw: "bg-yellow-100",  hex: "#FEF9C3" },
  { tw: "bg-blue-100",    hex: "#DBEAFE" },
  { tw: "bg-green-100",   hex: "#DCFCE7" },
  { tw: "bg-purple-100",  hex: "#F3E8FF" },
  { tw: "bg-orange-100",  hex: "#FFEDD5" },
  { tw: "bg-pink-100",    hex: "#FCE7F3" },
  { tw: "bg-teal-100",    hex: "#CCFBF1" },
  { tw: "bg-red-100",     hex: "#FEE2E2" },
] as const;

/** `refPlateNorm` = المفتاح اللي اتطابق بيه وقت الفرز (زي `MatchResult`) — تلوين المكرر بيه (`recordRowKey`). */
type TashyeekResultRow = { tashyeekRow: Record<string, string>; referralRow: Record<string, string>; refPlateNorm?: string };

/**
 * 👥 نتيجة السجلات: **كل مرة** اتسجلت فيها العربية من كل أعضاء المجموعة — نفس العربية تحت بعض والأحدث فوق.
 * المالك (١٣ أكتوبر ٢٠٢٦): «لو كل واحد فيهم مسجل اللوحه دي مرة او اكثر يطلع في نتيجه الفرز ... وحتي لو فيهم حد
 * مسجلها اكتر من مرة بردو تطلع معاهم المكرر». (كانت الأحدث بس من #244 — «رمر6579» كانت بتطلع بسجل علي بس.)
 */
function groupTashyeekByPlate(rows: TashyeekResultRow[] | null): TashyeekResultRow[] | null {
  if (!rows || rows.length < 2) return rows;
  return groupRecordsByPlate(
    rows,
    (r) => String(r.tashyeekRow["رقم اللوحة"] ?? ""),
    (r) => String(r.tashyeekRow["التاريخ"] ?? ""),
  );
}

// كاش على مستوى الموديول — بيعيش طول ما التطبيق مفتوح (عبر التنقّل بين الصفحات)
// حتى لو localStorage فشل (نتايج كبيرة تتعدّى حد المساحة). الاسترجاع بيفضّله على
// localStorage عشان الفرز مايضيعش لمجرد إنك رحت صفحة تانية ورجعت.
// فوق الحجم ده: ملف الداتا يتقرا على دفعات ويتخزّن على الجهاز (بدل الذاكرة) عشان
// مايعملش crash على iOS. تحته: نفس المسار القديم بالظبط (الملفات الصغيرة مش متأثرة).
//
// ⚠️ الحد كان ١٢ ميجا وده كان عالي جداً على الآيفون: ملف xlsx أقل من ١٢ ميجا ممكن
// يفك لمئات الآلاف من الصفوف، وSheetJS بيحمّلهم كلهم في الذاكرة مرة واحدة → الآيفون
// بيقتل الصفحة (رسالة «حدثت مشكلة بشكل متكرر»). نزّلناه لـ٣ ميجا فأي ملف داتا حقيقي
// بيتقرا على دفعات (ذاكرة قليلة) والملفات الصغيرة الحقيقية بس هي اللي تفضل بالمسار
// العادي. مسار الدفعات كامل الوظائف للفرز (بحث/لصق/تام) فمفيش خسارة مميّزات.
const LARGE_DATA_THRESHOLD_BYTES = 3 * 1024 * 1024; // ~3MB (كان 12MB — عالي جداً على iOS)

// sortedAt = اليوم اللي الفرز اتعمل فيه — اسم الملف المشارك بيتسمّى بيه (مش بيوم المشاركة).
// 🆕 newStats = من كام لوحة في المحفظة وكام منها في التشييك؛ checkSig = بصمة ملفات التشييك اللي «الجديد» اتحسب عليها
//    (lib/newSortCheck.ts) — لو الملف اتغيّر النتيجة المحفوظة ماتتعرضش.
type NewStats = { total: number; inCheck: number };
type SortCache = { results: MatchResult[]; tashyeekResults: TashyeekResultRow[] | null; sortMode: "new" | "full"; newPlatesCount: number; sortedAt?: string; checkSig?: string; newStats?: NewStats };
type PasteCache = { results: TokenMatch[]; recordResults: TokenMatch[]; text: string; sortedAt?: string };
// نتايج الفرز محفوظة لكل وضع لوحده (جديد/كلي) — عشان التبديل بين الوضعين
// مايمسحش نتايج الوضع التاني؛ كل وضع بيفضّل نتايجه لحد ما تعمل فرز جديد فيه
// أو تمسحه. sortActiveMode = آخر وضع اشتغلت عليه (للاسترجاع بعد التنقّل/الفتح).
const sortCacheByMode: { new: SortCache | null; full: SortCache | null } = { new: null, full: null };
let sortActiveMode: "new" | "full" = "new";
let pasteResultsCache: PasteCache | null = null;

/**
 * نتيجة تحليل ورقات ملف الإحالة — بتعيش عبر التنقّل.
 * التحليل بيفكّ الملف ويقرا كل ورقة (شغل تقيل على الخيط الرئيسي)، وكان بيتعاد
 * كل مرة الصفحة تفتح على **نفس الملف**. البصمة بتمنع الإعادة دي.
 */
let refSheetsCache: { key: string; infos: SheetInfo[] } | null = null;
// نتيجة فرز أرقام الشاص على الإحالة — كاش يعيش عبر التنقّل (زي باقي نتايج الفرز).
let chassisSortCache: ChassisSortMatch[] | null = null;

// يجيب قيمة عمود من صف الإحالة بالكلمات المفتاحية (لوحة/نوع سيارة...).
function persistSortCache() {
  try {
    localStorage.setItem(SORT_RESULTS_KEY, JSON.stringify({ byMode: sortCacheByMode, activeMode: sortActiveMode }));
  } catch { /* storage full — الكاش في الذاكرة بيغطّي */ }
}

function persistSortResults(
  results: MatchResult[],
  tashyeekResults: TashyeekResultRow[] | null,
  sortMode: "new" | "full",
  newPlatesCount: number,
  sortedAtNow?: string,
  opts: { checkSig?: string; newStats?: NewStats; activate?: boolean } = {},
) {
  // مسح صف/تعديل بعد الفرز مابيغيّرش يوم الفرز — فرز جديد بيبعت وقته صراحةً.
  const prev = sortCacheByMode[sortMode];
  const sortedAt = sortedAtNow ?? prev?.sortedAt ?? new Date().toISOString();
  // مسح صف/تعديل مابيغيّرش ملف التشييك اللي النتيجة اتحسبت عليه — البصمة والإحصائية بيفضلوا.
  const checkSig = opts.checkSig ?? prev?.checkSig;
  const newStats = opts.newStats ?? prev?.newStats;
  sortCacheByMode[sortMode] = { results, tashyeekResults, sortMode, newPlatesCount, sortedAt, checkSig, newStats };
  // activate=false ⇒ النتيجة اتحفظت لتابها بس والمندوب على التاب التاني (مانغيّرش التاب اللي يرجعله).
  if (opts.activate !== false) sortActiveMode = sortMode;
  persistSortCache();
}

// يمسح نتايج وضع واحد (أو الاتنين لو مفيش وضع محدد — زي مسح الملفات).
function wipeSortResults(mode?: "new" | "full") {
  if (mode) sortCacheByMode[mode] = null;
  else { sortCacheByMode.new = null; sortCacheByMode.full = null; }
  persistSortCache();
}

function persistPasteResults(
  results: TokenMatch[],
  recordResults: TokenMatch[],
  text: string,
  sortedAtNow?: string,
) {
  const sortedAt = sortedAtNow ?? pasteResultsCache?.sortedAt ?? new Date().toISOString();
  pasteResultsCache = { results, recordResults, text, sortedAt };
  try {
    localStorage.setItem(PASTE_RESULTS_KEY, JSON.stringify({ results, recordResults, text, sortedAt }));
  } catch { /* storage full — الكاش في الذاكرة بيغطّي */ }
}

function wipePasteResults() {
  pasteResultsCache = null;
  try { localStorage.removeItem(PASTE_RESULTS_KEY); } catch { /* ignore */ }
}

function findGpsColumn(headers: string[]): string | null {
  return headers.find((h) => /GPS|رابط|موقع|خريطة/i.test(h)) ?? null;
}

/**
 * #2 — ترتيب أعمدة العرض والمشاركة في الوضع **الأساسي** بس (بطلب المندوب):
 * بعد رقم اللوحة (اللي بيتعرض منفصل) ييجي: نوع السيارة (المحفظة) › نوع السيارة
 * (الداتا) › الحي › GPS › وبعدهم باقي الأعمدة بترتيبها. الوضع «المخصّص»
 * مايتأثرش خالص — المندوب رتّب أعمدته بإيده. بيتطبّق على العرض والإكسيل
 * والواتساب معاً عشان اللي المندوب بيشوفه = اللي بيشاركه.
 */
function basicLeadOrder(cols: MergedResultColumn[]): MergedResultColumn[] {
  const refType = cols.filter((c) => c.key === "type" && c.source === "referral");
  const dataType = cols.filter((c) => c.key === "type" && c.source === "data");
  const district = cols.filter((c) => c.key === "district");
  const gps = cols.filter((c) => c.key === "gps");
  const lead = [...refType, ...dataType, ...district, ...gps];
  const leadSet = new Set(lead);
  return [...lead, ...cols.filter((c) => !leadSet.has(c))];
}

export default function SortingPage() {
  const [sortMode, setSortMode] = useState<"new" | "full">("new");
  // 🆕 التاب المفتوح دلوقتي — الفرز بيقراه **وقت ما يخلص** عشان نتيجته ماتنزلش في التاب التاني.
  const sortModeRef = useRef<"new" | "full">("new");
  useEffect(() => { sortModeRef.current = sortMode; }, [sortMode]);
  const [hydrated, setHydrated] = useState(false);

  // ── Data file ──
  const [dataTable, setDataTable] = useState<ExcelTable | null>(null);
  const [dataFile, setDataFile] = useState<File | null>(null);
  const [dataColsOpen, setDataColsOpen] = useState(false);
  const [dataBoxOpen, setDataBoxOpen] = useState(true); // collapse/expand the whole "مربع الداتا"
  // قفل الداتا — لما يبقى true بنخفي أزرار «تغيير/مسح» فمحدش يقدر يمسح أو يبدّل الملف.
  // بيتحفظ في localStorage فيفضل مقفول بعد إعادة فتح التطبيق.
  const [dataLocked, setDataLocked] = useState(false);
  // ربط سجلات المندوب كخانة داتا (من صفحة السجلات) — ربط حي بيتحدّث لوحده.
  const [recordsLinked, setRecordsLinked] = useState(false);
  // المجموعة: الفرز بيمشي كمان على سجلات كل الأعضاء — والمطابقة بتحصل **على
  // السيرفر** (٧٠ ألف سجل ماينفعش ينزلوا على الموبايل)، والراجع هو المطابق بس.
  const [hasTeam, setHasTeam] = useState(false);
  /**
   * 🔴 بيانات المجموعة بتوصل من **الشبكة**، والفرز ممكن يبدأ قبلها.
   *
   * `hasTeam` حالة React — لو المندوب دوس «ابدأ الفرز» قبل ما الرد يوصل،
   * سجلات المجموعة كانت **بتتخطّى في صمت** ونتيجته تطلع ناقصة عن زمايله.
   * (حصلت فعلاً: لوحة في سجلات المسئول ظهرت عنده ومظهرتش عند مندوب تاني.)
   *
   * فالفرز بيستنى الوعد ده وبيقرا من الـref — مش من الحالة.
   */
  const teamReadyRef = useRef<Promise<void> | null>(null);
  const hasTeamRef = useRef(false);
  const groupNamesRef = useRef<Record<string, string>>({});
  const myNameRef = useRef<string>("");
  const myIdRef = useRef<string>("");
  const [recordsTgt, setRecordsTgt] = useState<RecordsTarget>("extra");
  const [outputCols, setOutputCols] = useState<Set<string>>(new Set());
  const [dataPlateColOverride, setDataPlateColOverride] = useState<string | null>(null);
  // ملف الداتا الكبير: بيتخزّن على دفعات في IndexedDB على الجهاز (بدل الذاكرة) عشان
  // مايقعش على iOS. dataTable في الوضع ده = عيّنة صغيرة للعرض/كشف الأعمدة بس؛
  // المطابقة الفعلية بتقرا الداتا الكاملة من القاعدة. الملفات الصغيرة زي ماهي.
  const [dataStreamed, setDataStreamed] = useState(false);
  const [dataStreamMeta, setDataStreamMeta] = useState<DataMeta | null>(null);
  // ── ملف داتا متعدد الورقات ("داتا" + "داتا قديمه"...) ──
  // كل ورقة فيها لوحات بتتخزّن على الجهاز موسومة باسمها، والمندوب يعلّم على اللي
  // عايز يفرز عليه (ورقة/أكتر). الاختيار بيتحفظ مربوط باسم الملف.
  const [dataSheetSel, setDataSheetSel] = useState<Set<string>>(new Set());
  const DATA_SHEETS_KEY = "ph:sorting:dataSheetSel";

  // ── Referral file (single, shared between new/full sort) ──
  const [referralTable, setReferralTable] = useState<ExcelTable | null>(null);
  const [referralFile, setReferralFile] = useState<File | null>(null);
  const [referralColsOpen, setReferralColsOpen] = useState(false);
  const [resultColsPickerOpen, setResultColsPickerOpen] = useState(false);
  const [referralBoxOpen, setReferralBoxOpen] = useState(true); // collapse/expand the whole "مربع الإحالة"
  const [referralExtraCols, setReferralExtraCols] = useState<Set<string>>(new Set());
  const [referralPlateColOverride, setReferralPlateColOverride] = useState<string | null>(null);

  // ── ملف إحالة متعدد الورقات ────────────────────────────────────────────────
  // ملفات الشركات بتيجي فيها ورقة بكل الأسطول + ورقات بالمطلوبين فعلاً، وكل ورقة
  // بشكل مختلف (اسم عمود اللوحة مختلف، والهيدر مش في أول صف، وفيه ورقات بلا
  // هيدر). بنحلّلها كلها ونخلّي المندوب يعلّم على اللي عايز يفرز عليه.
  const [refSheets, setRefSheets] = useState<SheetInfo[]>([]);
  const [refSheetSel, setRefSheetSel] = useState<Set<string>>(new Set());

  // ── شيتات إحالة إضافية (زر "+" — إحالة ٢، ٣، ٤...) ──
  // كل شيت إضافي بيتخزّن في slot خاص (referral-2, referral-3, ...) وبيتدمج مع
  // الإحالة الأساسية وقت الفرز. صندوق فاضي (بدون ملف) عادي — بيتخطّى في الفرز.
  type ExtraReferral = { id: string; table: ExcelTable | null; file: File | null };
  const [extraReferrals, setExtraReferrals] = useState<ExtraReferral[]>([]);
  const extraIdRef = useRef(1);                 // عدّاد لمفاتيح React ثابتة
  const extraHighWaterRef = useRef(1);          // أعلى رقم slot اتكتب (للتنظيف)

  // ── ملفات داتا إضافية (زر "+ إضافة ملف داتا") — كل ملف بيشتغل زي الأول، وكل
  // الفرز (جديد/كلي/مطلوب/لصق) بيتم على كل ملفات الداتا مدموجة. تتخزّن في slots
  // data-2, data-3... فتفضل بعد إعادة فتح التطبيق. صندوق فاضي عادي — بيتخطّى.
  // table = عيّنة معاينة (نفس مسار الأساسي streamed). لو streamed: الصفوف الكاملة
  // على الجهاز في dataStore بالـstreamSlot (مايتحملوش في الذاكرة → مفيش crash iOS).
  type ExtraDataFile = {
    id: string; table: ExcelTable | null; file: File | null;
    streamed?: boolean; streamSlot?: string; streamMeta?: DataMeta | null;
  };
  const [extraData, setExtraData] = useState<ExtraDataFile[]>([]);
  const extraDataIdRef = useRef(1);
  const extraDataHighWaterRef = useRef(1);

  // slot فريد وثابت لكل ملف داتا إضافي كبير (streamed) — `nextStreamSlot` في
  // lib/extraDataSlot.ts (نفس العدّاد لنافذة «افتح الملف في»).

  // اختيار أعمدة النتائج لكل مربع إضافي (داتا أو إحالة) — مفهرس بمعرّف المربع.
  // كل مربع إضافي بقى ليه قسم «الأعمدة» بتاعه زي المربعات الأساسية.
  const [extraColsSel, setExtraColsSel] = useState<Record<string, Set<string>>>({});
  // اختيار ورقات كل مربع داتا إضافي متعدد الورقات (id المربع → أسماء الورقات المختارة).
  const [extraSheetSel, setExtraSheetSel] = useState<Record<string, Set<string>>>({});
  const [extraColsOpen, setExtraColsOpen] = useState<Set<string>>(new Set());

  // ── Check file (read from IDB, uploaded in صفحة التشييك) ──
  const [checkTable, setCheckTable] = useState<ExcelTable | null>(null);
  const [checkPlateColOverride, setCheckPlateColOverride] = useState<string | null>(null);

  // ── Tashyeek file (manual entries from registration page) ──
  const [tashyeekTable, setTashyeekTable] = useState<ExcelTable | null>(null);
  /**
   * ⏳ **الفرز بيستنى سجلات المندوب** (`lib/recordsReady.ts`) — المالك (٢٠ أكتوبر ٢٠٢٦): «نتيجة فرز السجلات مش بتظهر
   * معاه علي طول يعني لازم يفرز كذا مرة». الجدول كان بيتبني في آخر التحميل في الخلفية (بعد طلبات نت)، والفرز بيقرا
   * الحالة **لحظة الدوسة** ⇒ لو لسه ماخلصش، الفرز يكمّل من غير السجلات في صمت. دلوقتي:
   *  · `recordsReadyRef`: تحميل السجلات من الجهاز (بيبدأ على طول، من غير ما يستنى النت) — الفرز بيستناه.
   *  · `tashyeekTableRef`: آخر جدول — الفرز بيقرا منه (الحالة اللي في الدالة ممكن تكون قديمة).
   *  · `builtRecordsTableRef`: الجدول اللي البرنامج بناه من السجلات (مش ملف اترفع) — «المندوب» بيتملي فيه بس.
   */
  const recordsReadyRef = useRef<Promise<void> | null>(null);
  const tashyeekTableRef = useRef<ExcelTable | null>(null);
  const builtRecordsTableRef = useRef<ExcelTable | null>(null);
  function applyTashyeekTable(t: ExcelTable | null) { tashyeekTableRef.current = t; setTashyeekTable(t); }
  /** الفرز استنى السجلات ومالحقتش ⇒ رسالة للمندوب بدل الصمت */
  const [recordsLate, setRecordsLate] = useState(false);
  // ⏱️ سجلات المجموعة ماوصلتش في الحد (النت معلّق/وقع) — النتيجة طلعت بالمحلي (`lib/groupRecordsWait.ts`)
  const [groupMissed, setGroupMissed] = useState(false);
  const [pasteGroupMissed, setPasteGroupMissed] = useState(false);
  const [waitingRecords, setWaitingRecords] = useState(false);
  const recordsLoadedRef = useRef(false);
  /**
   * ✅ **«فرز» مابيشتغلش إلا لما كل حاجة تبقى قارية** — المالك (٢١ أكتوبر ٢٠٢٦): «يفرز علي كامل شيت الداتا اللي رافعه
   * وكامل السجلات». السجلات (`lib/recordsSheet.ts`) والداتا/الإحالات الإضافية بتتحمّل من الجهاز في الخلفية، والفرز
   * اللي بيتداس قبلها كان بيطلع من غيرها في صمت ⇒ الزرار بيستناهم (من الجهاز بس — في لحظة).
   */
  const [recordsLoaded, setRecordsLoaded] = useState(false);
  const [boxesLoaded, setBoxesLoaded] = useState(false);
  /** 🔢 المربع بيقول بيفرز على كام: سجل التشييك (زي «الكل» في السجلات) · داتا التسجيلات · أرقام الشاص */
  const [recSummary, setRecSummary] = useState<{ check: number; mj: number; chassis: number } | null>(null);
  const loadRecSummary = useCallback(() => {
    void getRecordsSummary().then((sm) => setRecSummary({ ...sm, chassis: getChassisRecords().length })).catch(() => {});
  }, []);
  useEffect(() => { loadRecSummary(); return onFieldChecksChanged(loadRecSummary); }, [loadRecSummary]);
  // 🔔 السجلات اتغيّرت (تصدير/مسح/مزامنة) ⇒ الشيت (والمربع) يتحدّث لوحده — من الذاكرة في لحظة
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const off = onFieldChecksChanged(() => {
      if (t) clearTimeout(t);
      t = setTimeout(() => {
        const cur = tashyeekTableRef.current;
        if (cur && cur !== builtRecordsTableRef.current) return;   // ملف اترفع بإيده — مايتلمسش
        void getRecordsSheet(myNameRef.current).then(({ table }) => {
          if (tashyeekTableRef.current !== cur) return;
          if (table !== cur) { builtRecordsTableRef.current = table; applyTashyeekTable(table); }
        }).catch(() => {});
      }, 600);
    });
    return () => { off(); if (t) clearTimeout(t); };
  }, []);
  const [tashyeekFile, setTashyeekFile] = useState<File | null>(null);
  const [tashyeekResults, setTashyeekResults] = useState<TashyeekResultRow[] | null>(null);
  const [tashyeekSelected, setTashyeekSelected] = useState<Set<number>>(new Set());
  const [tashyeekCopiedIdx, setTashyeekCopiedIdx] = useState<number | null>(null);
  const [pasteSelected, setPasteSelected] = useState<Set<number>>(new Set());
  const [pasteCopiedIdx, setPasteCopiedIdx] = useState<number | null>(null);
  const [pasteRecordCopiedIdx, setPasteRecordCopiedIdx] = useState<number | null>(null);
  const [tashyeekColsOpen, setTashyeekColsOpen] = useState(false);

  // ── Sort results ──
  const [results, setResults] = useState<MatchResult[] | null>(null);
  // نتيجة فرز أرقام الشاص على الإحالة (نافذة «مطلوب من أرقام الشاص»).
  const [chassisResults, setChassisResults] = useState<ChassisSortMatch[] | null>(null);
  const [sorted, setSorted] = useState(false);
  const [sorting, setSorting] = useState(false);
  const [zoom, setZoom] = useState(3);
  // زوم بإصبعين لنوافذ نتائج الفرز (كلها بتشارك نفس مؤشّر الزوم).
  const resPinchFor = usePinchZoomMulti(zoom, setZoom);   // نافذة لكل ملف داتا
  const tashPinch = usePinchZoom(zoom, setZoom);
  const pastePinch = usePinchZoom(zoom, setZoom);
  const pastePinch2 = usePinchZoom(zoom, setZoom);
  /**
   * لما يتحطّ أكتر من ملف داتا، نتيجة كل ملف بتطلع في **نافذة لوحدها**. الحالات
   * دي بقت لكل نافذة (المفتاح = رقم ملف الداتا): الترقيم، والتحديد.
   * الأرقام اللي جوه الـ Set هي فهارس **عامّة** في `displayResults` — عشان
   * دوال الحذف/المشاركة القديمة تفضل شغالة زي ما هي بالظبط.
   */
  const [visibleByWin, setVisibleByWin] = useState<Record<number, number>>({});
  const [selectedByWin, setSelectedByWin] = useState<Record<number, Set<number>>>({});
  const EMPTY_SEL: Set<number> = useMemo(() => new Set(), []);
  const visibleOf = (k: number) => visibleByWin[k] ?? PAGE_SIZE;
  const selOf = (k: number) => selectedByWin[k] ?? EMPTY_SEL;
  // تغيير التحديد بيلغي أجزاء مشاركة ناقصة — عشان مايبعتش «جزء ٢» من قائمة قديمة.
  useEffect(() => { setShareParts(null); }, [selectedByWin, tashyeekSelected]);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  // تأكيد «تم النسخ» للشريط الجماعي — النسخ هو الطريق الوحيد اللي بيوصّل
  // قائمة كبيرة كاملة (زرار المشاركة بيتقص عند ١٦ كيلوبايت على الآيفون).
  const [bulkCopied, setBulkCopied] = useState<"" | "results" | "tashyeek">("");
  async function copyBulk(text: string, which: "results" | "tashyeek") {
    // 📤 القايمة الطويلة بتتقص في واتساب وهي بتتلزق كمان (٤٠٩٦ بايت) ⇒ أجزاء.
    if ((await copyForWhatsApp(text)) === true) {
      setBulkCopied(which);
      setTimeout(() => setBulkCopied(""), 1500);
    }
  }
  // على الآيفون القائمة الكبيرة بتتقص وهي رايحة لواتساب — فبنبعتها أجزاء، جزء
  // مع كل ضغطة، وكل جزء رسالة كاملة. الأندرويد بياخدها رسالة واحدة زي ما هي.
  const [shareParts, setShareParts] = useState<{ parts: string[]; idx: number; which: "results" | "tashyeek" } | null>(null);
  async function sendSharePart(parts: string[], idx: number, which: "results" | "tashyeek") {
    const out = await shareTextViaChooser(parts[idx]);
    if (out === "cancelled") return;                 // سابها — يفضل على نفس الجزء
    const next = idx + 1;
    setShareParts(next >= parts.length ? null : { parts, idx: next, which });
  }
  /** 🧭 اتشاركت صورة/إكسيل للنتيجة ⇒ للمسئول، بمكان المندوب ساعتها (lib/agentEvents.ts — المالك ١٥ أكتوبر ٢٠٢٦). */
  function onSortShared(kind: "image" | "excel", count: number, title: string) {
    logAgentEvent("share", { kind, count, title }, { withLocation: true });
  }
  /** نص النتيجة على واتساب ⇒ للمسئول. */
  function logTextShare(count?: number) {
    logAgentEvent("share", { kind: "text", ...(count != null ? { count } : {}) }, { withLocation: true });
  }
  /** 🧭 فتح موقع عربية من أي جدول نتيجة ⇒ اللوحة + الوقت + مكان المندوب للمسئول. */
  function onResultsClick(e: React.MouseEvent) {
    const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a || !isMapsHref(a.href)) return;
    const plate = a.closest("[data-plate]")?.getAttribute("data-plate") ?? "";
    logAgentEvent("open_location", { plate, link: a.href.slice(0, 300) }, { withLocation: true });
  }

  async function shareBulk(text: string, which: "results" | "tashyeek") {
    logTextShare();
    // 📤 شاشة الأجزاء مفعّلة ⇒ هي اللي بتقسّم تحت حد رسالة واتساب (٤٠٩٦ بايت) على
    //    كل الأجهزة — المالك (٢ أكتوبر): ٨٨ لوحة على أندرويد وصل منهم ٢٤ مقصوصين.
    if (hasSharePartsSheet()) { await shareTextViaChooser(text); return; }
    const parts = isIosDevice() ? splitShareText(text) : [text];
    if (parts.length <= 1) { await shareTextViaChooser(text); return; }
    await sendSharePart(parts, 0, which);
  }
  const [nearestActive, setNearestActive] = useState(false);
  const [userLoc, setUserLoc] = useState<{ lat: number; lng: number } | null>(null);
  // 📍 المشاركة بنفس ترتيب «الأقرب» اللي على الشاشة (المالك ٦ نوفمبر ٢٠٢٦ — `lib/nearestShare.ts`)
  const nearestShare = useNearestShareOn();
  // 📋 «لصق نصي» على «داتا من المسئول»/أي داتا من غير المربع الأساسي (المالك ٧ ديسمبر ٢٠٢٦ — `lib/pasteAnyData.ts`)
  const pasteAnyData = usePasteAnyData();
  const [locating, setLocating] = useState(false);
  const [newPlatesCount, setNewPlatesCount] = useState(0);
  // 🆕 من كام لوحة في المحفظة وكام منها موجودة في التشييك (آخر «فرز جديد»).
  const [newStats, setNewStats] = useState<NewStats | null>(null);
  // عدد **لوحات** الإحالة اللي الفرز فحصها فعلاً. كان العرض بيستخدم عدد الصفوف
  // ويسمّيه لوحات — وده غلط في أي ملف الصف فيه أكتر من لوحة (جداول جنب بعض).
  const [refPlateCount, setRefPlateCount] = useState(0);
  // التشخيص التقني يظهر للأدمن فقط، ومطوي افتراضياً (سهم لفتحه). المندوب
  // مايشوفهوش خالص.
  const [isAdmin, setIsAdmin] = useState(false);
  const [diagOpen, setDiagOpen] = useState(false);

  // ── Paste ──
  const [pasteText, setPasteText] = useState("");
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  // #6 — لما المندوب يكتب لوحة كاملة (٣ حروف + ٤ أرقام) في آخر سطر، السهم ينزل
  // تحت تلقائي عشان يكتب اللي بعدها. بيشتغل مع العربي والإنجليزي والأرقام العربية.
  const handlePasteInput = (val: string) => {
    const lines = val.split("\n");
    const last = (lines[lines.length - 1] ?? "").replace(/\s+/g, "");
    if (/^[A-Za-zء-ي]{3}[0-9٠-٩]{4}$/.test(last)) {
      setPasteText(val.endsWith("\n") ? val : val + "\n");
    } else {
      setPasteText(val);
    }
  };
  const [pasteResults, setPasteResults] = useState<TokenMatch[]>([]);
  // تطابق نفس اللوحات الملصوقة مع شيت السجلات (tashyeekTable) — لوحات سبق
  // تشييكها صوت/يدوي قبل كدة، منفصلة عن تطابق ملف الداتا لأن أعمدتها مختلفة.
  const [pasteRecordResults, setPasteRecordResults] = useState<TokenMatch[]>([]);
  const [pasteRan, setPasteRan] = useState(false);
  const [pasteBusy, setPasteBusy] = useState(false); // بحث اللصق شغّال (الملف الكبير بياخد ثواني)

  // معاينة تحويل اللوحات الملصوقة للعربي — كل لوحة إنجليزي بتتحوّل زي ما الفرز
  // بيعمل بالظبط (bankPlateToArabic)، فالمندوب يتأكد إن التحويل صح قبل ما يفرز.
  const pastePreview = useMemo(() => {
    if (!pasteText.trim()) return [];
    return tokenizePastedPlates(pasteText).map((raw) => {
      const hasLatin = /[A-Za-z]/.test(raw);
      const ar = bankPlateToArabic(raw);
      // مسافة بين الحروف والأرقام للقراءة (عرض فقط — الفرز بيستخدم الملتصق).
      const arDisplay = ar.replace(/^([^\d]+)(\d.*)$/, "$1 $2");
      return { raw, ar: arDisplay, hasLatin };
    });
  }, [pasteText]);
  const pasteLatinCount = pastePreview.filter((p) => p.hasLatin).length;
  // نص اللوحات المتعرَّبة فقط (بدون الإنجليزي) — لأزرار النسخ/المشاركة تحت المعاينة.
  const pasteArabicText = useMemo(() => pastePreview.map((p) => p.ar).join("\n"), [pastePreview]);
  const [pasteArCopied, setPasteArCopied] = useState(false);
  async function copyPasteArabic() {
    try {
      if (!(await copyMemberData(pasteArabicText))) return;
      setPasteArCopied(true);
      setTimeout(() => setPasteArCopied(false), 1500);
    } catch { alert("تعذّر النسخ."); }
  }

  // ── سجل السيارات (هيستوري) — خاص بكل مندوب على جهازه ──────────────────────
  // بيتحمّل مرة عند فتح الصفحة، وبيتحدّث بعد كل فرز (ظهور جديد) وبعد كل إجراء
  // (سحبها / ملقيتهاش). مايأثرش على منطق الفرز — عمود عرض + تسجيل إجراء فقط.
  const [history, setHistory] = useState<HistoryMap>(() => newHistoryMap());
  const [historyAgentId, setHistoryAgentId] = useState<string | null>(null);
  const [historyPlate, setHistoryPlate] = useState<string | null>(null); // اللوحة المفتوحة في النافذة
  const [hideClosed, setHideClosed] = useState(false);                   // إخفاء المقفولة (اختياري)
  const [pasteZoom, setPasteZoom] = useState(1);

  // ── Bootstrap ──
  useEffect(() => {
    // ⏳ السجلات والملفات الإضافية **مستقلين** عن قراية الملفات الأساسية (اللي تحت) — بيبدأوا على طول ومع بعض، ولو
    //    قراية الأساسي وقعت مايفضلش «فرز» مستني للأبد.
    // 🗂️ شيت السجلات **جاهز** (`lib/recordsSheet.ts`): من النسخة اللي في الذاكرة — اتقرت من الجهاز مرة، وأي تصدير/مسح
    //    بيعدّلها على طول (الجديد بس). نفس الجدول بالحرف اللي كان بيتبني هنا كل فتحة (١٨ ألف سجل عند مندوب).
    const recordsReady = (async () => {
      try {
        const { table } = await getRecordsSheet(myNameRef.current);
        if (table) {
          builtRecordsTableRef.current = table;
          applyTashyeekTable(table);
          setTashyeekFile(null);
        }
      } catch { /* no field sheet yet */ }
    })().finally(() => { recordsLoadedRef.current = true; setRecordsLoaded(true); });
    recordsReadyRef.current = recordsReady;
    // 📎 الإحالات والداتا الإضافية — من الجهاز بس، على طول (كانت قبل طلبات النت في نفس السلسلة). «فرز» بيستناها.
    void (async () => {
    // شيتات الإحالة الإضافية: نبحث في slots متتابعة (referral-2, referral-3, ...)
    // لحد أول slot فاضي — كده تفضل بعد إعادة فتح التطبيق.
    try {
      const extras: ExtraReferral[] = [];
      for (let n = 2; n < 100; n++) {
        const rec = await getUploadedFile("local", `referral-${n}`);
        if (!rec) break;
        extras.push({
          id: `ref-b${n}`,
          table: { headers: rec.headers, rows: rec.rows },
          file: new File([rec.fileBlob ?? new Blob()], rec.fileName, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
        });
        extraHighWaterRef.current = n;
      }
      if (extras.length > 0) {
        setExtraReferrals(extras);
        const sel: Record<string, Set<string>> = {};
        for (const e of extras) if (e.table) sel[e.id] = defaultExtraCols("referral", e.table);
        setExtraColsSel((cs) => ({ ...cs, ...sel }));
      }
    } catch { /* no extra referrals */ }
    // ملفات الداتا الإضافية: slots متتابعة (data-2, data-3, ...).
    try {
      const extras: ExtraDataFile[] = [];
      for (let n = 2; n < 100; n++) {
        const rec = await getUploadedFile("local", `data-${n}`);
        if (!rec) break;
        if (rec.streamed && rec.streamSlot) {
          // ملف إضافي كبير: الصفوف على الجهاز في dataStore — نسترجع الميتا +
          // عيّنة معاينة بس (مايتحملش في الذاكرة). لو قاعدته اختفت نتخطّاه.
          const meta = await getDataMeta(rec.streamSlot);
          if (!meta) continue;
          const sample = await getSampleRows(50, rec.streamSlot);
          extras.push({
            id: `data-b${n}`,
            table: { headers: meta.headers, rows: sample, sheetName: meta.sheetName },
            file: new File([meta.fileBlob ?? new Blob()], rec.fileName, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
            streamed: true, streamSlot: rec.streamSlot, streamMeta: meta,
          });
        } else {
          extras.push({
            id: `data-b${n}`,
            table: { headers: rec.headers, rows: rec.rows },
            file: new File([rec.fileBlob ?? new Blob()], rec.fileName, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
          });
        }
        extraDataHighWaterRef.current = n;
      }
      if (extras.length > 0) {
        setExtraData(extras);
        const sel: Record<string, Set<string>> = {};
        for (const e of extras) if (e.table) sel[e.id] = defaultExtraCols("data", e.table);
        setExtraColsSel((cs) => ({ ...cs, ...sel }));
      }
    } catch { /* no extra data files */ }
    })().finally(() => setBoxesLoaded(true));
    Promise.all([
      getUploadedFile("local", "data"),
      getUploadedFile("local", "referral"),
      getUploadedFile("local", "check"),
    ])
      .then(async ([dataRec, refRec, checkRec]) => {
        if (dataRec) {
          setDataTable({ headers: dataRec.headers, rows: dataRec.rows });
          setDataFile(new File([dataRec.fileBlob ?? new Blob()], dataRec.fileName, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
        } else {
          // مفيش ملف صغير → شوف لو فيه ملف داتا كبير مخزّن على الجهاز (streamed).
          const bigMeta = await getDataMeta("data");
          if (bigMeta) {
            const sample = await getSampleRows(50);
            setDataStreamed(true);
            setDataStreamMeta(bigMeta);
            setDataTable({ headers: bigMeta.headers, rows: sample, sheetName: bigMeta.sheetName });
            setDataFile(new File([bigMeta.fileBlob ?? new Blob()], bigMeta.fileName, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
            setOutputCols(new Set(guessDefaultColumns(bigMeta.headers, bigMeta.plateCol)));
            // ملف متعدد الورقات؟ استرجع اختيار الورقات المحفوظ (أو الافتراضي).
            if (bigMeta.sheets && bigMeta.sheets.length > 1) applyDataSheetSelection(bigMeta, bigMeta.fileName);
          }
        }
        if (refRec) {
          setReferralTable({ headers: refRec.headers, rows: refRec.rows });
          const refFile = new File([refRec.fileBlob ?? new Blob()], refRec.fileName, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
          setReferralFile(refFile);
          // أعد تحليل الورقات (لو الملف متعدد) واسترجع اختيار المندوب المحفوظ.
          if (refRec.fileBlob) void analyzeReferralFile(refFile);
          const p = detectPlateColumn(refRec.headers, refRec.rows);
          setReferralExtraCols(new Set(refRec.headers.filter((h) => h !== p && matchesPreferred(h))));
        }
        if (checkRec) {
          setCheckTable({ headers: checkRec.headers, rows: checkRec.rows });
        }
        // ⏳ سجلات المندوب **أول حاجة** ومن الجهاز بس — الفرز بيستناها (`recordsReadyRef`). كانت في آخر الشغل اللي
        //    تحت (بعد طلبات النت) فالفرز اللي بيتداس بدري كان بيطلع من غير السجلات في صمت (المالك ٢٠ أكتوبر ٢٠٢٦).
        // ── الشغل التقيل بيتعمل في الخلفية، مش قبل ما الصفحة تظهر ──────────
        // ومعاه المربعات الإضافية: كانت بتتقري **واحد ورا التاني** (كل ملف رحلة
        // لوحده للتخزين) قبل ما الصفحة تظهر — والمندوب اللي عنده ٣ أو ٤ ملفات
        // كان بيستنى الرحلات كلها عشان يشوف المربع الأساسي.
        // كان جوّه السلسلة اللي `hydrated` بيستناها، فالصفحة تفضل «جارٍ تحميل
        // الملفات المحفوظة» لحد ما **الشبكة** ترد و**كل** سجلات المندوب تتحوّل
        // لجدول (عشرات الآلاف من الصفوف) — وده بيتعاد كل مرة يرجع للفرز.
        // دلوقتي الصفحة بتظهر بملفاتها المحفوظة على طول، والباقي بيلحق.
        const teamReady = (async () => {
        // مين أنا + مجموعتي (لو فيه) — عشان عمود «المندوب» ومطابقة سجلات المجموعة.
        try {
          const { data: au } = await supabase.auth.getUser();
          if (au.user) {
            const { data: prof } = await supabase.from("profiles")
              .select("username, team").eq("id", au.user.id).single();
            const pr = prof as { username?: string; team?: string | null } | null;
            myNameRef.current = pr?.username ?? "";
            myIdRef.current = au.user.id;
            // 👤 السجلات بقت بتتحمّل قبل الاسم ⇒ «المندوب» بيتملي دلوقتي (الشيت من الذاكرة — في لحظة)
            void recordsReady.then(async () => {
              const t = builtRecordsTableRef.current;
              if (!t || tashyeekTableRef.current !== t) return;
              const { table } = await getRecordsSheet(myNameRef.current);
              if (table && table !== t && tashyeekTableRef.current === t) { builtRecordsTableRef.current = table; applyTashyeekTable(table); }
            });
            if (pr?.team) {
              hasTeamRef.current = true;
              setHasTeam(true);
              // 👥 أسامي أعضاء كل مجموعاتي — الفرز بقى على المجموعتين (lib/groupNames.ts)
              groupNamesRef.current = await fetchMyGroupsNames(supabase);
            }
          }
        } catch { /* أوفلاين — الفرز المحلي شغّال عادي */ }
        })();
        teamReadyRef.current = teamReady;
        try {
          // الكاش في الذاكرة أولاً (بيعيش عبر التنقّل)، وإلا localStorage.
          if (!sortCacheByMode.new && !sortCacheByMode.full) {
            const raw = localStorage.getItem(SORT_RESULTS_KEY);
            if (raw) {
              const parsed = JSON.parse(raw) as { byMode?: typeof sortCacheByMode; activeMode?: "new" | "full" };
              if (parsed.byMode) {
                sortCacheByMode.new = parsed.byMode.new ?? null;
                sortCacheByMode.full = parsed.byMode.full ?? null;
                sortActiveMode = parsed.activeMode ?? "new";
              }
            }
          }
          const active = sortActiveMode;
          const s = sortCacheByMode[active];
          setSortMode(active);
          sortModeRef.current = active;
          if (s && Array.isArray(s.results) && s.results.length > 0) {
            setNewPlatesCount(s.newPlatesCount ?? 0);
            setNewStats(s.newStats ?? null);
            setResults(s.results);
            setSorted(true);
            if (Array.isArray(s.tashyeekResults)) setTashyeekResults(s.tashyeekResults);
          }
          if (chassisSortCache && chassisSortCache.length > 0) setChassisResults(chassisSortCache);
          // 🆕 نتيجة «الجديد» المحفوظة اتحسبت على ملف التشييك الحالي؟ لو لأ ماتتعرضش.
          void dropStaleNewCache();
        } catch { /* corrupt storage */ }
        try {
          let s: PasteCache | null = pasteResultsCache;
          if (!s) {
            const rawPaste = localStorage.getItem(PASTE_RESULTS_KEY);
            if (rawPaste) s = JSON.parse(rawPaste) as PasteCache;
          }
          if (s && Array.isArray(s.results) && s.results.length > 0) {
            setPasteResults(s.results);
            if (Array.isArray(s.recordResults)) setPasteRecordResults(s.recordResults);
            setPasteText(s.text ?? "");
            setPasteRan(true);
          }
        } catch { /* corrupt paste storage */ }
      })
      .catch(() => {})
      .finally(() => setHydrated(true));
  }, []);

  // استرجاع حالة قفل الداتا من الجهاز.
  useEffect(() => {
    try { setDataLocked(localStorage.getItem("ph:sorting:dataLocked") === "1"); } catch { /* ignore */ }
  }, []);
  // أقفال المربعات الإضافية — واحد لكل مربع، بنفس سلوك قفل الداتا الأساسي.
  const [extraLocks, setExtraLocks] = useState<boolean[]>([]);

  // ── داتا المجموعة ────────────────────────────────────────────────────────
  // المسئول بيرفع، والأعضاء **بيفرزوا عليها بس**. الحالة «off» معناها الميزة
  // مقفولة للمجموعة دي ⇒ مافيش أي مربع بيظهر والصفحة زي ما هي بالظبط.
  const [teamData, setTeamData] = useState<TeamDataState>({ role: "off", team: null, file: null, open: false });
  /**
   * دور المندوب في داتا المجموعة — في `ref` كمان عشان دوال الرفع/المسح تقراه
   * وقت التنفيذ مش وقت ما اتعرّفت (نفس فخ التوقيت بتاع سجلات المجموعة).
   */
  const teamDataRef = useRef<TeamDataState>({ role: "off", team: null, file: null, open: false });
  const [teamTable, setTeamTable] = useState<ExcelTable | null>(null);
  // العضو بيشوف داتا المجموعة **زي المسئول بالظبط**: كارت ملف باسمه يفتحه ويعاين
  // ويفرز عليه (بس مايمسحش/مايستبدلش — ده للمسئول). الملف الكبير بيتقري streaming
  // في سلوت مخصّص (TEAM_DATA_SLOT) عشان مايعملش كراش ذاكرة على الآيفون.
  const [teamFile, setTeamFile] = useState<File | null>(null);
  const [teamStreamed, setTeamStreamed] = useState(false);
  const [teamStreamMeta, setTeamStreamMeta] = useState<DataMeta | null>(null);
  const [teamBusy, setTeamBusy] = useState(false);
  const [teamMsg, setTeamMsg] = useState<string | null>(null);
  // رفع الداتا للمجموعة نجح — المسئول لازم يعرف إنها وصلت (بلاغ ٢٩ سبتمبر).
  const [teamOkMsg, setTeamOkMsg] = useState<string | null>(null);
  // 🔑 مفتاح المسئول: مشاركة الداتا مع المجموعة (طلب المالك ١ أكتوبر ٢٠٢٦).
  const [teamOpenBusy, setTeamOpenBusy] = useState(false);
  useEffect(() => { setExtraLocks(loadExtraDataLocks()); }, []);

  // ── 🗂️ داتا مخصوصة من مسئول المجموعة (ملف لكل عضو) ─────────────────────────
  // المسئول بيرفعها للعضو ده بعينه من «إدارة مجموعتي ← داتا الأعضاء». العضو بيفرز عليها **هي بس** بدل داتا
  // المجموعة (قرار المالك ١٥ أكتوبر ٢٠٢٦)، ومايقدرش يفتحها ولا ينزّلها (المربع من غير فتح/تنزيل/مسح).
  const [memberFile, setMemberFile] = useState<File | null>(null);
  const [memberTable, setMemberTable] = useState<ExcelTable | null>(null);
  const [memberStreamed, setMemberStreamed] = useState(false);
  const [memberStreamMeta, setMemberStreamMeta] = useState<DataMeta | null>(null);
  const [memberBusy, setMemberBusy] = useState(false);
  const [memberMsg, setMemberMsg] = useState<string | null>(null);
  const memberDataReady = !!memberFile && ((memberStreamed && !!memberStreamMeta) || !!memberTable);

  /**
   * بينزّل داتا المجموعة لو فيه نسخة أحدث، وبيشيلها لو المسئول مسحها.
   * بيقارن تاريخ التحديث الأول — الملف ممكن يكون عشرات الميجات والمندوب على
   * بيانات الموبايل، فمانحمّلوش كل مرة.
   */
  const syncTeamData = useCallback(async () => {
    const state = await fetchTeamDataState();
    setTeamData(state);
    teamDataRef.current = state;

    // إلغاء كل حالة داتا المجموعة على الجهاز (لو الميزة اتقفلت أو الملف اتمسح).
    const clearTeam = async () => {
      setTeamTable(null); setTeamFile(null); setTeamStreamed(false); setTeamStreamMeta(null);
      await deleteUploadedFile("local", TEAM_DATA_SLOT).catch(() => {});
      await clearBigData(TEAM_DATA_SLOT).catch(() => {});
    };
    if (state.role === "off" || !state.file) { await clearTeam(); return; }
    if (state.role === "leader") {
      // المسئول بيشوف الملف في مربع الداتا العادي بتاعه (هو اللي رفعه) — مفيش
      // كارت/سلوت مجموعة منفصل ليه، وماينفعش يعيد تنزيل ملفه الكبير.
      setTeamTable(null); setTeamFile(null); setTeamStreamed(false); setTeamStreamMeta(null);
      return;
    }

    const local = await getUploadedFile("local", TEAM_DATA_SLOT).catch(() => null);
    // مفيش نسخة أحدث ⇒ نرجّع النسخة المحلية (من غير إعادة تنزيل — ممكن تكون ضخمة).
    if (local && !needsTeamDataRefresh(local.uploadedAt ?? null, state.file.updatedAt)) {
      setTeamFile(new File([local.fileBlob ?? new Blob()], local.fileName, { type: local.fileBlob?.type }));
      const bigMeta = await getDataMeta(TEAM_DATA_SLOT).catch(() => null);
      if (bigMeta) {
        setTeamStreamed(true); setTeamStreamMeta(bigMeta);
        const sample = await getSampleRows(50, TEAM_DATA_SLOT).catch(() => []);
        setTeamTable({ headers: bigMeta.headers, rows: sample, sheetName: bigMeta.sheetName });
      } else {
        setTeamStreamed(false); setTeamStreamMeta(null);
        setTeamTable({ headers: local.headers, rows: local.rows });
      }
      return;
    }

    // فيه نسخة أحدث (أو مافيش نسخة محلية) ⇒ نزّل واقرا.
    setTeamBusy(true);
    try {
      const blob = await downloadTeamData(state.file.path);
      if (!blob) { setTeamMsg("تعذّر تنزيل داتا المجموعة — جرّب تاني."); return; }
      const file = new File([blob], state.file.fileName, { type: blob.type });
      setTeamFile(file);
      if (teamIngestMode(file.size, LARGE_DATA_THRESHOLD_BYTES) === "large") {
        // كبيرة → streaming في سلوت مخصّص (زي الداتا الكبيرة العادية) — بلا كراش ذاكرة.
        const names = await readSheetNames(file).catch(() => [] as string[]);
        const meta = names.length > 1
          ? await importMultiSheetData(file, { slot: TEAM_DATA_SLOT })
          : await importLargeDataFile(file, { slot: TEAM_DATA_SLOT });
        const sample = await getSampleRows(50, TEAM_DATA_SLOT).catch(() => []);
        setTeamStreamed(true); setTeamStreamMeta(meta);
        setTeamTable({ headers: meta.headers, rows: sample, sheetName: meta.sheetName });
        // نحفظ البلوب + الميتا (بلا صفوف) عشان الكارت والفتح بعد إعادة الفتح بلا تنزيل تاني.
        await saveUploadedFile({
          key: `local:${TEAM_DATA_SLOT}`, agentId: "local", slot: TEAM_DATA_SLOT,
          fileName: state.file.fileName, headers: meta.headers, rows: [],
          uploadedAt: state.file.updatedAt, fileBlob: file,
        });
      } else {
        // صغيرة → تفتح عادي في الذاكرة.
        await clearBigData(TEAM_DATA_SLOT).catch(() => {});
        const table = await parseExcelFile(file);
        setTeamStreamed(false); setTeamStreamMeta(null);
        setTeamTable({ headers: table.headers, rows: table.rows });
        await saveUploadedFile({
          key: `local:${TEAM_DATA_SLOT}`, agentId: "local", slot: TEAM_DATA_SLOT,
          fileName: state.file.fileName, headers: table.headers, rows: table.rows,
          uploadedAt: state.file.updatedAt,   // تاريخ **النسخة** مش وقت التنزيل
          fileBlob: file,
        });
      }
      setTeamMsg(null);
    } catch {
      setTeamMsg("تعذّر قراءة داتا المجموعة.");
    } finally { setTeamBusy(false); }
  }, []);

  /**
   * 🔑 يفتح/يقفل مشاركة داتا المجموعة — **المسئول بس**.
   *
   * مقفول = الداتا تفضل عنده هو؛ مفتوح = كل الأعضاء يفرزوا عليها. الملف
   * **مايتمسحش** لما يقفل، فبيرجع يوصلهم بنفس الضغطة. والصلاحية بتتحقّق على
   * السيرفر كمان (`set_team_data_open`) — إخفاء الزرار مش حماية.
   */
  const toggleTeamShare = useCallback(async () => {
    if (teamOpenBusy) return;
    setTeamOpenBusy(true);
    setTeamMsg(null); setTeamOkMsg(null);
    const next = !teamDataRef.current.open;
    const res = await setTeamDataOpen(next);
    if (!res.ok) setTeamMsg(`❌ ${res.error}`);
    else setTeamOkMsg(next ? "✅ الداتا بقت مفتوحة لكل أفراد المجموعة" : "✅ الداتا بقت ظاهرة ليك انت بس");
    await syncTeamData();
    setTeamOpenBusy(false);
  }, [teamOpenBusy, syncTeamData]);

  useEffect(() => { void syncTeamData(); }, [syncTeamData]);

  /**
   * 🗂️ بينزّل الداتا المخصوصة لو فيه نسخة أحدث، وبيشيلها لو المسئول شالها. من غير نت ⇒ النسخة اللي على الموبايل
   * (مانعرفش إنها اتشالت، فماتتمسحش). الملف نفسه مابيتحفظش على الموبايل — الصفوف بس (للفرز).
   */
  const syncMemberData = useCallback(async () => {
    const apply = (st: RemoteDataState | null) => {
      setMemberFile(st ? new File([], st.fileName) : null);
      setMemberTable(st?.table ?? null);
      setMemberStreamed(!!st?.streamed);
      setMemberStreamMeta(st?.streamMeta ?? null);
    };
    const res = await fetchMyMemberData();
    const local = await loadLocalRemoteData(MEMBER_DATA_SLOT).catch(() => null);
    if (res.offline) { apply(local); return; }
    if (!res.file) {
      apply(null);
      if (local) await clearRemoteData(MEMBER_DATA_SLOT);
      return;
    }
    if (local && !needsTeamDataRefresh(local.uploadedAt ?? null, res.file.updatedAt)) { apply(local); return; }
    setMemberBusy(true);
    try {
      const blob = await downloadMyMemberData();
      if (!blob) { apply(local); setMemberMsg("تعذّر تنزيل الداتا من المسئول — جرّب تاني."); return; }
      const file = new File([blob], res.file.fileName, { type: blob.type });
      apply(await ingestRemoteData(MEMBER_DATA_SLOT, file, res.file.updatedAt, LARGE_DATA_THRESHOLD_BYTES));
      setMemberMsg(null);
    } catch {
      apply(await loadLocalRemoteData(MEMBER_DATA_SLOT).catch(() => null));
      setMemberMsg("تعذّر قراءة الداتا من المسئول.");
    } finally { setMemberBusy(false); }
  }, []);
  useEffect(() => { void syncMemberData(); }, [syncMemberData]);

  // ── 📂 ملفات الداتا من مسئول المجموعة (كذا ملف — المالك ٦ نوفمبر ٢٠٢٦ — `lib/groupDataFiles.ts`) ──────────
  // المسئول بيرفعها من «إدارة مجموعتي ← ملفات الداتا» ولكل ملف بيختار: المجموعة كلها أو أعضاء معيّنين. العضو بيفرز على
  // **كل** اللي ليه مع بعض (ومع داتا المجموعة/المخصوصة القديمة)، من غير فتح ولا تنزيل. كل ملف في سلوت لوحده.
  const [groupFiles, setGroupFiles] = useState<LocalGroupFile[]>([]);
  const [groupFilesBusy, setGroupFilesBusy] = useState(false);
  const [groupFilesMsg, setGroupFilesMsg] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const local = await loadLocalGroupFiles().catch(() => [] as LocalGroupFile[]);
      if (!cancelled) setGroupFiles(local);
      setGroupFilesBusy(true);
      const r = await syncMyGroupFiles().catch(() => null);
      if (cancelled) return;
      setGroupFilesBusy(false);
      if (!r) return;
      setGroupFiles(r.files);
      setGroupFilesMsg(r.failed.length ? `تعذّر تنزيل: ${r.failed.join("، ")} — جرّب تاني.` : null);
    })();
    return () => { cancelled = true; };
  }, []);
  const groupFilesReady = groupFiles.length > 0;
  // 👥 شيت تشييك المجموعة كمان — العضو اللي بيفتح على الفرز على طول كان بيفرز
  //    على شيته القديم لحد ما يفتح صفحة التشييك (بلاغ ٢٩ سبتمبر). المزامنة
  //    بتبعت idbFileUpdated لو نزل شيت أحدث، والمستمع تحت بيعيد قراءته.
  useEffect(() => { void syncTeamCheckToLocal(); }, []);

  // المسئول رفع داتا (صغيرة/كبيرة/متعددة الورقات) → ترفعها للمجموعة عشان توصل
  // الأعضاء. للمسئول بس؛ باقي المناديب بيرفعوا لجهازهم عادي.
  const shareDataToTeamIfLeader = useCallback(async (file: File, rowCount: number) => {
    // الحالة ممكن لسه ماوصلتش لو المسئول رفع في أول ثواني — نسأل السيرفر ساعتها.
    const td = teamDataRef.current.role === "off" ? await fetchTeamDataState() : teamDataRef.current;
    if (td.role !== "leader" || !td.team) return;
    setTeamBusy(true); setTeamMsg(null); setTeamOkMsg(null);
    const res = await uploadTeamData(td.team, file, rowCount, 0);
    setTeamBusy(false);
    if (!res.ok) setTeamMsg(`تعذّر رفع الداتا للمجموعة: ${res.error}`);
    else { setTeamOkMsg("✅ الداتا اترفعت للمجموعة — هتوصل لكل الأعضاء"); await syncTeamData(); }
  }, [syncTeamData]);

  const toggleExtraLock = (i: number) => {
    setExtraLocks((prev) => { const next = toggleLockAt(prev, i); saveExtraDataLocks(next); return next; });
  };

  // زر القفل — بيبدّل الحالة ويحفظها.
  const toggleDataLock = () => {
    setDataLocked((v) => {
      const next = !v;
      try { localStorage.setItem("ph:sorting:dataLocked", next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  };

  useEffect(() => {
    const handler = (e: Event) => {
      const { slot } = (e as CustomEvent<{ slot: string }>).detail;
      if (slot === "referral") {
        getUploadedFile("local", "referral").then((rec) => {
          if (!rec) return;
          setReferralTable({ headers: rec.headers, rows: rec.rows });
          const rf = new File([rec.fileBlob ?? new Blob()], rec.fileName, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
          setReferralFile(rf);
          setReferralPlateColOverride(null);
          setResults(null); setSorted(false);
          const p = detectPlateColumn(rec.headers, rec.rows);
          setReferralExtraCols(new Set(rec.headers.filter((h) => h !== p && matchesPreferred(h))));
          // الملف اتغيّر من مكان تاني → أعد تحليل الورقات، وإلا الاختيار يفضل
          // على ورقات الملف القديم أو يختفي.
          if (rec.fileBlob) void analyzeReferralFile(rf);
        });
      } else if (slot === "check") {
        // شيت التشييك اتغيّر من برّه (مزامنة المجموعة) — الفرز الجديد لازم يشوفه.
        getUploadedFile("local", "check").then((rec) => {
          if (!rec) return;
          setCheckTable({ headers: rec.headers, rows: rec.rows });
          setResults(null); setSorted(false);
          void dropStaleNewCache();
        }).catch(() => {});
      } else if (slot === "data") {
        (async () => {
          const rec = await getUploadedFile("local", "data");
          if (rec) {
            // ملف صغير عادي
            setDataStreamed(false); setDataStreamMeta(null); setDataSheetSel(new Set());
            setDataTable({ headers: rec.headers, rows: rec.rows });
            setDataFile(new File([rec.fileBlob ?? new Blob()], rec.fileName, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
            setDataPlateColOverride(null);
            setResults(null); setSorted(false);
            setOutputCols(new Set(defaultDataCols(rec.headers, rec.rows, detectPlateColumn(rec.headers, rec.rows))));
            return;
          }
          // مفيش ملف صغير → داتا متدفّقة (كبيرة/متعددة الورقات) اتخزّنت من «الملف الوارد».
          const bigMeta = await getDataMeta("data");
          if (!bigMeta) return;
          const sample = await getSampleRows(50);
          setDataStreamed(true); setDataStreamMeta(bigMeta);
          setDataTable({ headers: bigMeta.headers, rows: sample, sheetName: bigMeta.sheetName });
          setDataFile(new File([bigMeta.fileBlob ?? new Blob()], bigMeta.fileName, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
          setDataPlateColOverride(null);
          setOutputCols(new Set(guessDefaultColumns(bigMeta.headers, bigMeta.plateCol)));
          setResults(null); setSorted(false);
          if (bigMeta.sheets && bigMeta.sheets.length > 1) applyDataSheetSelection(bigMeta, bigMeta.fileName);
          else setDataSheetSel(new Set());
        })();
      } else if (slot.startsWith("referral-")) {
        // إحالة إضافية اتضافت من مربع «فتح الإكسيل» — أعد قراءة كل الإحالات الإضافية
        // (لو الصفحة مفتوحة أصلاً؛ فتح جديد بيقراهم في الـ bootstrap).
        (async () => {
          const extras: ExtraReferral[] = [];
          for (let n = 2; n < 100; n++) {
            const rec = await getUploadedFile("local", `referral-${n}`);
            if (!rec) break;
            extras.push({
              id: `ref-b${n}`,
              table: { headers: rec.headers, rows: rec.rows },
              file: new File([rec.fileBlob ?? new Blob()], rec.fileName, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
            });
            extraHighWaterRef.current = n;
          }
          setExtraReferrals(extras);
          const sel: Record<string, Set<string>> = {};
          for (const e of extras) if (e.table) sel[e.id] = defaultExtraCols("referral", e.table);
          setExtraColsSel((cs) => ({ ...cs, ...sel }));
          setResults(null); setSorted(false);
        })();
      } else if (slot.startsWith("data-")) {
        // ملف داتا إضافي اتضاف — أعد قراءة كل ملفات الداتا الإضافية.
        (async () => {
          const extras: ExtraDataFile[] = [];
          for (let n = 2; n < 100; n++) {
            const rec = await getUploadedFile("local", `data-${n}`);
            if (!rec) break;
            if (rec.streamed && rec.streamSlot) {
              // ملف إضافي كبير: الصفوف على الجهاز في dataStore — نسترجع الميتا +
              // عيّنة معاينة بس (مايتحملش في الذاكرة). لو قاعدته اختفت نتخطّاه.
              const meta = await getDataMeta(rec.streamSlot);
              if (!meta) continue;
              const sample = await getSampleRows(50, rec.streamSlot);
              extras.push({
                id: `data-b${n}`,
                table: { headers: meta.headers, rows: sample, sheetName: meta.sheetName },
                file: new File([meta.fileBlob ?? new Blob()], rec.fileName, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
                streamed: true, streamSlot: rec.streamSlot, streamMeta: meta,
              });
            } else {
              extras.push({
                id: `data-b${n}`,
                table: { headers: rec.headers, rows: rec.rows },
                file: new File([rec.fileBlob ?? new Blob()], rec.fileName, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
              });
            }
            extraDataHighWaterRef.current = n;
          }
          setExtraData(extras);
          const sel: Record<string, Set<string>> = {};
          for (const e of extras) if (e.table) sel[e.id] = defaultExtraCols("data", e.table);
          setExtraColsSel((cs) => ({ ...cs, ...sel }));
          setResults(null); setSorted(false);
        })();
      }
    };
    window.addEventListener("idbFileUpdated", handler);
    return () => window.removeEventListener("idbFileUpdated", handler);
  }, []);

  // هل المستخدم الحالي أدمن؟ (التشخيص التقني يظهر للأدمن فقط).
  useEffect(() => {
    (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (!data.user) return;
        const { data: prof } = await supabase.from("profiles").select("role").eq("id", data.user.id).single();
        setIsAdmin(prof?.role === "admin");
      } catch { /* غير متاح — يفضل مخفي */ }
    })();
  }, []);

  useEffect(() => {
    if (dataTable) {
      const p = detectPlateColumn(dataTable.headers, dataTable.rows);
      setOutputCols(new Set(defaultDataCols(dataTable.headers, dataTable.rows, p)));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataTable]);

  useEffect(() => {
    if (referralTable) {
      const p = detectPlateColumn(referralTable.headers, referralTable.rows);
      setReferralExtraCols(new Set(referralTable.headers.filter((h) => h !== p && matchesPreferred(h))));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [referralTable]);

  // ── Derived ──
  const dataPlateCol = dataTable ? detectPlateColumn(dataTable.headers, dataTable.rows) : null;
  // نفضّل العمود العربي دايمًا — بالهيدر الأول، وبعدين بالمحتوى (للملفات اللي
  // مالهاش صف عناوين). الإنجليزي/البنكي بس لو مفيش عمود عربي خالص.
  const referralArabicPlateCol = referralTable
    // 🧭 عمود اسمه «لوحة» ومفيهوش لوحات (عناوين مزحلقة — «سحب مباشر» ٢ نوفمبر) ⇒ العمود اللي فيه اللوحات (`pickArabicPlateColumn`)
    ? pickArabicPlateColumn(referralTable.headers, referralTable.rows)
    : null;
  const referralPlateCol = referralArabicPlateCol ?? (referralTable ? detectPlateColumn(referralTable.headers, referralTable.rows) : null);
  // عدد **اللوحات** اللي البرنامج بيقراها من ورقة الإحالة — بيشمل الجداول
  // المتجاورة (ورقة فيها ٣ جداول = صف واحد فيه ٣ لوحات). بيتعرض في المربع جنب
  // عدد الصفوف عشان الفرق يبان قبل الفرز بدل ما يتحسب غلط.
  const referralPlateTotal = useMemo(() => {
    if (!referralTable) return null;
    try {
      const srcs = referralBlocks(referralTable.headers, referralTable.rows)
        .filter((b) => b.plateCol)
        .map((b) => ({ rows: b.rows, plateCol: b.plateCol as string, isArabic: b.isArabic }));
      const seen = new Set<string>();
      for (const e of collectReferralEntries(srcs)) {
        if (/[0-9]/.test(e.norm) && /[^0-9]/.test(e.norm)) seen.add(e.norm);
      }
      return seen.size || null;
    } catch { return null; }
  }, [referralTable]);
  const referralPlateIsArabic = referralArabicPlateCol !== null;
  const checkPlateCol = checkTable ? detectPlateColumn(checkTable.headers, checkTable.rows) : null;
  const gpsCol = dataTable ? findGpsColumn(dataTable.headers) : null;

  const effectiveDataPlateCol = dataPlateColOverride ?? dataPlateCol;
  const effectiveReferralPlateCol = referralPlateColOverride ?? referralPlateCol;
  const effectiveCheckPlateCol = checkPlateColOverride ?? checkPlateCol;
  const tashyeekPlateCol = tashyeekTable ? detectPlateColumn(tashyeekTable.headers, tashyeekTable.rows) : null;

  // أعمدة نتيجة الفرز — **٨ أعمدة ثابتة بترتيب محدد**: رقم اللوحة (أول عمود لوحده)
  // ثم نوع السيارة › الماركة › العنوان › GPS › اللون › سنة الصنع › تاريخ التسجيل.
  // كل عمود بيتكتشف بالاسم أو بالمحتوى (resolveResultColumns) — فيشتغل مهما كان
  // اسم العمود، وحتى لو الشيت بدون أسماء أعمدة. بندمج مصدرين: الداتا (نوع/عنوان/
  // GPS/تاريخ غالباً) + الإحالة (ماركة/لون/سنة غالباً)، والداتا لها الأولوية.
  // ── ورقات الإحالة المختارة (ملف متعدد الورقات) ─────────────────────────────
  // لازم تتعرّف **قبل** resultCols لأنها بتدخل في مصادر الأعمدة.
  const selectedRefSheets = useMemo(
    () => refSheets.filter((s) => s.plateCount > 0 && refSheetSel.has(s.name)),
    [refSheets, refSheetSel]
  );
  const isMultiSheetRef = refSheets.filter((s) => s.plateCount > 0).length > 1;

  // ── ورقات ملف الداتا (متعدد الورقات) ───────────────────────────────────────
  // الميتا بتيجي من dataStreamMeta.sheets (استيراد importMultiSheetData). بنبنيها
  // كـ SheetInfo خفيفة (بلا صفوف — الصفوف على القرص) عشان نعيد استخدام نفس
  // مكوّن الاختيار بتاع الإحالة.
  const dataSheetMetas = useMemo(() => dataStreamMeta?.sheets ?? [], [dataStreamMeta]);
  const isMultiSheetData = dataSheetMetas.length > 1;
  // ملحوظة: للداتا بنعرض **عدد الصفوف** (كل اللي بيتقري ويتفرز فعلاً) بدل اللوحات
  // الفريدة — عشان ملف التفريغ فيه نفس اللوحة متكررة كتير، فاللوحات الفريدة أقل من
  // الصفوف وكانت بتلخبط («مش قاري الكل»). الرقم هنا بيطابق «عدد الصفوف» فوق المربع.
  const dataSheetInfos = useMemo<SheetInfo[]>(
    () => dataSheetMetas.map((s) => ({
      name: s.name, headerRow: 0, plateCol: 0, plateColName: s.plateColName,
      plateCount: s.rowCount, rowCount: s.rowCount, headers: s.headers, rows: [], hidden: false,
    })),
    [dataSheetMetas]
  );
  // الورقات المختارة اللي الفرز يقرا منها (null = مش متعدد → اقرا الكل).
  const selectedDataSheetFilter = useMemo(
    () => (isMultiSheetData ? new Set([...dataSheetSel].filter((n) => dataSheetMetas.some((s) => s.name === n))) : null),
    [isMultiSheetData, dataSheetSel, dataSheetMetas]
  );
  // إجمالي الصفوف اللي هيتفرز عليها (كل صفوف الورقات المختارة) — بيطابق أعلى المربع.
  const selectedDataRowTotal = useMemo(
    () => dataSheetMetas.filter((s) => dataSheetSel.has(s.name)).reduce((a, s) => a + s.rowCount, 0),
    [dataSheetMetas, dataSheetSel]
  );
  // اسم الورقة → مفتاح عمود لوحتها (لأن الورقات ممكن يكون فيها أعمدة لوحة مختلفة).
  const sheetPlateColMap = useMemo(
    () => new Map(dataSheetMetas.map((s) => [s.name, s.plateCol])),
    [dataSheetMetas]
  );
  // كل ورقات الداتا فيها لوحات؟ (جاهزية الفرز في وضع متعدد الورقات = ورقة مختارة).
  const dataSheetsReady = !isMultiSheetData || (selectedDataSheetFilter?.size ?? 0) > 0;

  // يطبّق الاختيار الافتراضي/المحفوظ لورقات الداتا (الافتراضي = أكبر ورقة لوحات،
  // زي سلوك اليوم اللي بيختار ورقة واحدة). مربوط باسم الملف زي الإحالة بالظبط.
  const applyDataSheetSelection = useCallback((meta: DataMeta, fileName: string) => {
    const metas = meta.sheets ?? [];
    if (metas.length <= 1) { setDataSheetSel(new Set(metas.map((s) => s.name))); return; }
    let saved: string[] | null = null;
    try {
      const j = JSON.parse(localStorage.getItem(DATA_SHEETS_KEY) ?? "null");
      if (j && j.file === fileName && Array.isArray(j.sheets)) saved = j.sheets;
    } catch { /* تخزين معطّل */ }
    const valid = new Set(metas.map((s) => s.name));
    const biggest = metas.reduce((a, b) => (b.plateCount > a.plateCount ? b : a), metas[0]);
    const picked = saved ? saved.filter((n) => valid.has(n)) : [biggest.name];
    setDataSheetSel(new Set(picked.length ? picked : metas.map((s) => s.name)));
  }, []);

  // يحفظ اختيار ورقات الداتا (مربوط باسم الملف) + يصفّر النتيجة القديمة.
  const setDataSheetSelection = useCallback((next: Set<string>) => {
    setDataSheetSel(next);
    try {
      localStorage.setItem(DATA_SHEETS_KEY, JSON.stringify({ file: dataFile?.name ?? "", sheets: [...next] }));
    } catch { /* تخزين معطّل */ }
    setResults(null); setSorted(false); wipeSortResults();
  }, [dataFile]);

  // ── مبدّل ورقات المربعات الإضافية (نفس منطق الأساسي) ──────────────────────
  /** ورقات مربع إضافي كـSheetInfo للـpicker (بيعرض عدد الصفوف زي الأساسي). */
  const extraSheetInfos = useCallback((ed: ExtraDataFile): SheetInfo[] =>
    (ed.streamMeta?.sheets ?? []).map((s) => ({
      name: s.name, headerRow: 0, plateCol: 0, plateColName: s.plateColName,
      plateCount: s.rowCount, rowCount: s.rowCount, headers: ed.table?.headers ?? [], rows: [], hidden: false,
    })), []);
  /** الاختيار الافتراضي لورقات مربع إضافي: أكبر ورقة (زي الأساسي). */
  const applyExtraSheetSelection = useCallback((boxId: string, meta: DataMeta) => {
    const metas = meta.sheets ?? [];
    const picked = metas.length <= 1
      ? metas.map((s) => s.name)
      : [metas.reduce((a, b) => (b.rowCount > a.rowCount ? b : a), metas[0]).name];
    setExtraSheetSel((s) => ({ ...s, [boxId]: new Set(picked) }));
  }, []);
  /** تغيير اختيار ورقات مربع إضافي. */
  const setExtraSheetSelection = useCallback((boxId: string, next: Set<string>) => {
    setExtraSheetSel((s) => ({ ...s, [boxId]: next }));
    setResults(null); setSorted(false); wipeSortResults();
  }, []);

  // أعمدة قايمة الاختيار تحت مربع الإحالة — من الورقات المختارة (مش من الورقة
  // اللي parseExcelFile اختارها)، وإلا المندوب يشوف أعمدة ورقة مش بيفرز عليها.
  const refPickerPlateCol = useMemo(
    () => (isMultiSheetRef ? (selectedRefSheets[0]?.plateColName || null) : effectiveReferralPlateCol),
    [isMultiSheetRef, selectedRefSheets, effectiveReferralPlateCol]
  );
  const refPickerCols = useMemo(() => {
    const plate = refPickerPlateCol;
    const src = isMultiSheetRef
      ? selectedRefSheets.flatMap((s) => s.headers)
      : (referralTable?.headers ?? []);
    return [...new Set(src)].filter((h) => h && h !== plate);
  }, [isMultiSheetRef, selectedRefSheets, referralTable, refPickerPlateCol]);

  // لما الورقات المختارة تتغيّر في ملف متعدد الورقات، الأعمدة الافتراضية لازم
  // تتحسب من الورقات دي — مش من الورقة اللي parseExcelFile اختارها وقت الرفع.
  const lastRefSelSig = useRef<string>("");
  useEffect(() => {
    if (!isMultiSheetRef) return;
    const sig = selectedRefSheets.map((s) => s.name).join("");
    if (sig === lastRefSelSig.current) return;
    lastRefSelSig.current = sig;
    const plate = selectedRefSheets[0]?.plateColName ?? "";
    const cols = [...new Set(selectedRefSheets.flatMap((s) => s.headers))]
      .filter((h) => h && h !== plate && matchesPreferred(h));
    setReferralExtraCols(new Set(cols));
  }, [isMultiSheetRef, selectedRefSheets]);

  const resultCols = useMemo(() => {
    const sources: ResultColumnSource[] = [];
    if (dataTable) {
      sources.push({ kind: "data", headers: dataTable.headers, rows: dataTable.rows, plateCol: effectiveDataPlateCol });
    } else if (memberTable) {
      // 🗂️ العضو اللي بيفرز على الداتا المخصوصة بس ⇒ أعمدة الداتا (الحي/الموقع…) من ملفها.
      sources.push({ kind: "data", headers: memberTable.headers, rows: memberTable.rows,
        plateCol: memberStreamMeta?.plateCol || resolveDataPlateCol(memberTable.headers, memberTable.rows, null) });
    } else if (teamData.role === "member" && teamTable) {
      // 👥 العضو اللي بيفرز على داتا المجموعة بس (من غير ملف بتاعه) ⇒ أعمدة الداتا من ملف المجموعة.
      sources.push({ kind: "data", headers: teamTable.headers, rows: teamTable.rows,
        plateCol: teamStreamMeta?.plateCol || resolveDataPlateCol(teamTable.headers, teamTable.rows, null) });
    } else if (groupFiles[0]) {
      // 📂 العضو اللي بيفرز على ملفات المسئول بس ⇒ أعمدة الداتا من أول ملف (الملفات مفترض نفس الأعمدة).
      const t = groupFiles[0].state.table;
      sources.push({ kind: "data", headers: t.headers, rows: t.rows,
        plateCol: groupFiles[0].state.streamMeta?.plateCol || resolveDataPlateCol(t.headers, t.rows, null) });
    }
    // سجلات المندوب كخانة داتا (ربط حي) — أعمدتها لازم تظهر في نتيجة الفرز زي أي داتا.
    if (recordsLinked && tashyeekTable && tashyeekPlateCol) {
      sources.push({ kind: "data", headers: tashyeekTable.headers, rows: tashyeekTable.rows, plateCol: tashyeekPlateCol });
    }
    // **مهم:** لو الملف متعدد الورقات، الأعمدة لازم تتقري من **الورقات المختارة**
    // (نفس اللي المطابقة بتتم عليها في collectRefSources) — مش من الورقة اللي
    // parseExcelFile اختارها لوحدها. من غير كده البرنامج بيطابق على ورقة ويجيب
    // الأعمدة من ورقة تانية (حصل فعلاً: محفظة فيها Sheet1 مخفية بأعمدة إنجليزي،
    // فعمود «نوع المركبة» العربي ماكانش بيظهر في النتيجة خالص).
    if (isMultiSheetRef) {
      for (const s of selectedRefSheets) {
        const blocks = refBlocks({ headers: s.headers, rows: s.rows });
        if (blocks.length > 1) {
          for (const b of blocks) sources.push({ kind: "referral", headers: b.headers, rows: b.rows, plateCol: b.plateCol });
        } else {
          sources.push({ kind: "referral", headers: s.headers, rows: s.rows, plateCol: s.headers[s.plateCol] ?? null });
        }
      }
    } else if (referralTable) {
      // ورقة فيها كذا جدول جنب بعض: كل جدول بأعمدته (بأسمائها الموحّدة) عشان
      // أعمدة النتيجة تطلع مرة واحدة نضيفة بدل «الاسم (2)» و«الاسم (3)».
      const blocks = refBlocks(referralTable);
      if (blocks.length > 1) {
        for (const b of blocks) {
          sources.push({ kind: "referral", headers: b.headers, rows: b.rows, plateCol: b.plateCol });
        }
      } else {
        sources.push({ kind: "referral", headers: referralTable.headers, rows: referralTable.rows, plateCol: effectiveReferralPlateCol });
      }
    }
    // شيتات الإحالة الإضافية (زر +) — أعمدتها (لون/سنة/ماركة) لازم تظهر في النتيجة
    // زي الأساسية بالظبط، وإلا المحفظة المرفوعة كإحالة إضافية تطلع بلا أعمدة.
    for (const er of extraReferrals) {
      if (!er.table) continue;
      for (const b of refBlocks(er.table)) {
        sources.push({ kind: "referral", headers: b.headers, rows: b.rows, plateCol: b.plateCol });
      }
    }
    return resolveMergedResultColumns(sources);
  }, [dataTable, referralTable, effectiveDataPlateCol, effectiveReferralPlateCol, extraReferrals,
      isMultiSheetRef, selectedRefSheets, recordsLinked, tashyeekTable, tashyeekPlateCol, memberTable, memberStreamMeta,
      teamData.role, teamTable, teamStreamMeta, groupFiles]);

  // أعمدة الإحالة الإضافية المختارة — من المربع الأساسي (referralExtraCols) +
  // كل مربع إحالة إضافي (extraColsSel[er.id]). بتتقري من صف الإحالة وبتتلحق
  // بأعمدة النتيجة. بنستبعد اللي ظاهر أصلاً في الأعمدة الثابتة (نفس المصدر).
  const extraReferralResultCols = useMemo<MergedResultColumn[]>(() => {
    const usedRef = new Set(resultCols.filter((c) => c.source === "referral").flatMap((c) => c.sourceCols));
    const picked = new Set<string>();
    for (const h of referralExtraCols) picked.add(h);
    for (const er of extraReferrals) {
      if (!er.table) continue;
      for (const h of extraColsSel[er.id] ?? []) picked.add(h);
    }
    const refKeys = new Set<string>();   // «نوع السيارة » و«نوع السيارة» = عمود واحد (`lib/resultColumnPick.ts`)
    return [...picked].filter((h) => !isUsedHeader(usedRef, h) && !refKeys.has(headerKey(h)) && (refKeys.add(headerKey(h)), true))
      .map((col, i) => ({ id: `xref-${i}`, key: `xref-${col}`, label: col, source: "referral" as const, sourceCol: col, sourceCols: [col] }));
  }, [referralExtraCols, extraReferrals, extraColsSel, resultCols]);

  // أعمدة الداتا الإضافية المختارة — من المربع الأساسي (outputCols/الإجبارية) +
  // كل مربع داتا إضافي (extraColsSel[ed.id]). بنستبعد اللي ظاهر أصلاً في الأعمدة
  // الثابتة (نفس المصدر). كده أي عمود المندوب يعلّم عليه بيظهر في النتيجة.
  const extraDataResultCols = useMemo<MergedResultColumn[]>(() => {
    const usedData = new Set(resultCols.filter((c) => c.source === "data").flatMap((c) => c.sourceCols));
    const picked = new Set<string>();
    if (dataTable) {
      for (const h of dataTable.headers) {
        if (h && h !== effectiveDataPlateCol && (isMandatory(h) || outputCols.has(h))) picked.add(h);
      }
    }
    for (const ed of extraData) {
      if (!ed.table) continue;
      for (const h of ed.table.headers) if (isMandatory(h)) picked.add(h); // إجبارية من الملف الإضافي
      for (const h of extraColsSel[ed.id] ?? []) picked.add(h);
    }
    // سجلات المندوب المربوطة كداتا — كل أعمدة الشيت تظهر في النتيجة (الشيت بالكامل).
    if (recordsLinked && tashyeekTable && tashyeekPlateCol) {
      for (const h of tashyeekTable.headers) if (h && h !== tashyeekPlateCol) picked.add(h);
    }
    // 📝 عمود متستخدم بمسافة زيادة («نوع السيارة ») = نفس «نوع السيارة» في ملف داتا تاني ⇒ مايتضافش عمود تاني يشيله، وملفين
    //    كل واحد بشكل ⇒ عمود واحد (المالك ١٩ ديسمبر ٢٠٢٦ — `lib/resultColumnPick.ts`).
    const dataKeys = new Set<string>();
    return [...picked].filter((h) => !isUsedHeader(usedData, h) && !dataKeys.has(headerKey(h)) && (dataKeys.add(headerKey(h)), true))
      .map((col, i) => ({ id: `xdata-${i}`, key: `xdata-${col}`, label: col, source: "data" as const, sourceCol: col, sourceCols: [col] }));
  }, [dataTable, resultCols, effectiveDataPlateCol, outputCols, extraData, extraColsSel, recordsLinked, tashyeekTable, tashyeekPlateCol]);

  // أعمدة نتيجة **السجلات** — نفس نظام أعمدة نتيجة الداتا بالظبط: الأعمدة
  // الثابتة بالترتيب (نوع السيارة › العنوان › الحي › الماركة › GPS › اللون ›
  // سنة الصنع › تاريخ التسجيل) مدموجة من مصدرين: شيت السجلات + شيتات الإحالة.
  // قبل كده الأعمدة كانت بتتاخد من شيت السجلات **بس**، فبيانات السيارة اللي
  // في المحفظة (النوع/الماركة/اللون/السنة) ماكانش ليها عمود يعرضها أصلاً حتى
  // لو الصف موجود — فكانت النتيجة بتطلع لوحة وتاريخ وموقع وخلاص.
  const tashyeekResultCols = useMemo<MergedResultColumn[]>(() => {
    if (!tashyeekTable) return [];
    // 📍 «الحي-الشارع» (حي المندوب) مابيتحلّش زي أي عمود — بيبقى «العنوان» بنفسه تحت (`withRecordAreaColumn`)
    const sources: ResultColumnSource[] = [
      { kind: "data", headers: tashyeekTable.headers.filter((h) => h !== AREA_COLUMN), rows: tashyeekTable.rows, plateCol: tashyeekPlateCol },
    ];
    if (referralTable) {
      sources.push({ kind: "referral", headers: referralTable.headers, rows: referralTable.rows, plateCol: effectiveReferralPlateCol });
    }
    for (const er of extraReferrals) {
      if (!er.table) continue;
      const erPlate = pickArabicPlateColumn(er.table.headers, er.table.rows) ?? detectPlateColumn(er.table.headers, er.table.rows);
      sources.push({ kind: "referral", headers: er.table.headers, rows: er.table.rows, plateCol: erPlate });
    }
    const fixedRaw = resolveMergedResultColumns(sources);
    /**
     * 📍 **حي المندوب في نتيجة السجلات ومشاركتها** — المالك (٢٠ أكتوبر ٢٠٢٦): «لما بيفرز مش بيطلعو في نتيجه الفرز».
     * «العنوان» بيقرا حي المندوب **الأول** — كان عمود من ملف التشييك (عنوان صاحب العربية عند البنك) بياخد مكانه.
     */
    const recordsHaveArea = tashyeekTable.rows.some((r) => String(r[AREA_COLUMN] ?? "").trim());
    const fixed = recordsHaveArea ? withRecordAreaColumn(fixedRaw) : fixedRaw;
    // أي عمود في شيت السجلات ما اتستخدمش في الأعمدة الثابتة (زي «الحالة») بيتلحق
    // بعدها — عشان ما نفقدش أي بيانات كانت بتظهر قبل كده.
    const used = new Set(fixed.filter((c) => c.source === "data").flatMap((c) => c.sourceCols));
    const leftovers: MergedResultColumn[] = tashyeekTable.headers
      .filter((h) => h && h !== tashyeekPlateCol && !used.has(h))
      .map((col, i) => ({
        id: `xtash-${i}`, key: `xtash-${col}`, label: col,
        source: "data" as const, sourceCol: col, sourceCols: [col],
      }));
    // أعمدة مالهاش لازمة في نتيجة السجلات (بطلب المندوب): الملاحظات/البنك/
    // الشاص/الهيكل، وأعمدة اللوحة المكررة اللي بتتلحق آخر النافذة. «رقم اللوحة»
    // الأساسي مش منها — بيتحط لوحده في أول الصف قبل الأعمدة دي.
    const cols = [...fixed, ...leftovers].filter((c) => !isHiddenTashyeekCol(c.label));
    // 📅 **تاريخ التسجيل مضمون** (بلاغ المالك ٢٧ سبتمبر ٢٠٢٦): نتيجة الداتا كان
    // فيها تاريخ ونتيجة السجلات لأ. السجل جاي من التطبيق ووقت تشييكه متسجّل
    // معاه دايماً، فلو مافيش عمود تاريخ اتحلّ من الشيت بنضيفه إحنا — العمود
    // بيقرا بـ`recordDateOf` فبيشتغل مهما كان اسم عمود التاريخ في الشيت.
    if (!hasDateColumn(cols)) {
      cols.push({
        id: "tash-date", key: "date", label: RECORD_DATE_LABEL,
        source: "data", sourceCol: RECORD_DATE_LABEL, sourceCols: [RECORD_DATE_LABEL],
      });
    }
    return cols;
  }, [tashyeekTable, tashyeekPlateCol, referralTable, effectiveReferralPlateCol, extraReferrals]);

  // كل أعمدة النتيجة = الثابتة + داتا إضافية مختارة + إحالة إضافية مختارة
  // (عرض + تصدير + واتساب).
  // ترتيب أعمدة النتيجة اللي المندوب يختاره — يتحفظ على الجهاز ويطبّق على العرض
  // والإكسيل والصورة وكل أنواع الفرز وصفحة المطلوب. رقم اللوحة دايماً أول عمود،
  // بعده الثابت (نوع السيارة › الماركة)، بعدهم اللي المندوب اختاره بترتيبه. مفيش
  // اختيار = الثابت بس.
  const [colOrder, setColOrder] = useState<string[]>([]);
  // الوضع: «أساسي» (ترتيب البرنامج الافتراضي — الافتراضي لأي مندوب) أو «مخصّص».
  const [orderMode, setOrderModeState] = useState<OrderMode>("basic");
  useEffect(() => { setColOrder(loadColumnOrder()); setOrderModeState(loadOrderMode()); }, []);

  // حالة ربط السجلات كخانة داتا — تُقرأ عند الفتح، وتتحدّث لو المندوب غيّرها من
  // صفحة السجلات (حدث مخصّص) أو رجع للتاب (visibilitychange).
  useEffect(() => {
    const read = () => { setRecordsLinked(isRecordsLinked()); setRecordsTgt(recordsTarget()); };
    read();
    const onVis = () => { if (document.visibilityState === "visible") read(); };
    window.addEventListener(RECORDS_LINK_EVENT, read);
    window.addEventListener("storage", read);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener(RECORDS_LINK_EVENT, read);
      window.removeEventListener("storage", read);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
  function setOrderMode(m: OrderMode) { setOrderModeState(m); saveOrderMode(m); }
  function toggleOrderCol(label: string) {
    setColOrder((prev) => { const next = toggleColumn(prev, label); saveColumnOrder(next); return next; });
  }
  /**
   * 📍 «تخصيص»: «العنوان» (حي المندوب في نتيجة السجلات) بيتضاف لاختياره **مرة واحدة** — كان مش موجود لما رتّب
   * أعمدته فمكانش بيبان ولا بيتشارك (المالك ٢٠ أكتوبر ٢٠٢٦). لو شاله بعدها مايرجعش (`lib/recordArea.ts`).
   */
  const recordsAreaCol = useMemo(() => tashyeekResultCols.some((c) => c.sourceCols.includes(AREA_COLUMN)), [tashyeekResultCols]);
  useEffect(() => {
    if (orderMode !== "custom" || !recordsAreaCol) return;
    const next = addColumnOnce(colOrder, RECORD_AREA_RESULT_LABEL, "ph:sorting:areaColAdded");
    if (next) { setColOrder(next); saveColumnOrder(next); }
  }, [orderMode, recordsAreaCol, colOrder]);

  // كل الأعمدة اللي البرنامج قدر يطلّعها (قبل اختيار/ترتيب المندوب).
  const allResultColsRaw = useMemo(
    () => [...resultCols, ...extraDataResultCols, ...extraReferralResultCols],
    [resultCols, extraDataResultCols, extraReferralResultCols]
  );
  // **كل** أعمدة شيت الداتا/الإحالة الخام اللي مش ضمن الأعمدة المفيدة فوق — عشان
  // المندوب يقدر يختار **أي عمود في ملفه** من قائمة الترتيب (مش المفيدة بس).
  const rawExtraCols = useMemo<MergedResultColumn[]>(() => {
    const have = new Set(allResultColsRaw.map((c) => headerKey(c.label)));
    const out: MergedResultColumn[] = [];
    const addFrom = (headers: string[] | undefined, plateCol: string | null | undefined, source: "data" | "referral") => {
      if (!headers) return;
      for (const h of headers) {
        if (!h || h === plateCol || have.has(headerKey(h))) continue;
        have.add(headerKey(h));
        out.push({ id: `raw-${source}-${h}`, key: `raw-${h}`, label: h, source, sourceCol: h, sourceCols: [h] });
      }
    };
    addFrom(dataTable?.headers, effectiveDataPlateCol, "data");
    addFrom(referralTable?.headers, effectiveReferralPlateCol, "referral");
    return out;
  }, [allResultColsRaw, dataTable, effectiveDataPlateCol, referralTable, effectiveReferralPlateCol]);
  // كل الأعمدة القابلة للاختيار = المفيدة + كل الخام. (للاختيار والعرض عند الاختيار.)
  const pickableColsRaw = useMemo(() => [...allResultColsRaw, ...rawExtraCols], [allResultColsRaw, rawExtraCols]);

  // الأعمدة المعروضة فعلاً: مفيش اختيار → الافتراضي (المفيدة زي الأول)؛ فيه اختيار →
  // الثابت + اللي المندوب اختاره (من أي عمود في ملفه).
  const allResultCols = useMemo(() => {
    // أساسي = ترتيب البرنامج الافتراضي (المفيدة)؛ مخصّص = الثابت + اختيار المندوب.
    const labels = orderMode === "custom"
      ? orderedLabels(pickableColsRaw.map((c) => c.label), colOrder)
      : allResultColsRaw.map((c) => c.label);
    // 📝 عمودين بنفس الاسم (مثلاً «نوع السيارة » في الملف و«نوع السيارة» في ملف داتا تاني) ⇒ عمود واحد: الأساسي يكسب والتاني
    //    بيتقري في نفس الخانة. كان آخر واحد يكسب فعمود الملف بيطلع «—» (المالك ١٩ ديسمبر ٢٠٢٦ — `lib/resultColumnPick.ts`).
    const cols = colsByLabels(pickableColsRaw, labels);
    return orderMode === "custom" ? cols : basicLeadOrder(cols);
  }, [allResultColsRaw, pickableColsRaw, colOrder, orderMode]);
  // نفس الوضع على أعمدة نتيجة السجلات كمان (اتساق عبر كل أنواع الفرز).
  const orderedTashyeekCols = useMemo(() => {
    const labels = orderMode === "custom"
      ? orderedLabels(tashyeekResultCols.map((c) => c.label), colOrder)
      : tashyeekResultCols.map((c) => c.label);
    const byLabel = new Map(tashyeekResultCols.map((c) => [c.label, c] as const));
    const cols = labels.map((l) => byLabel.get(l)).filter((c): c is MergedResultColumn => !!c);
    return orderMode === "custom" ? cols : basicLeadOrder(cols);
  }, [tashyeekResultCols, colOrder, orderMode]);
  // الأعمدة المتاحة للاختيار مقسّمة: أعمدة الداتا/السجلات ثم أعمدة الإحالة (فاصل
  // بينهم في القائمة)، بلا تكرار وناقص رقم اللوحة بس. «نوع السيارة» و«الماركة»
  // بقوا هنا زي أي عمود بعد ما المالك فكّ قفلهم.
  const orderableGroups = useMemo(() => {
    const fixed = new Set(["رقم اللوحة"]);
    const all = [...pickableColsRaw, ...tashyeekResultCols];
    const seen = new Set<string>(fixed);
    const data: string[] = [];
    for (const c of all) if (c.source !== "referral" && !seen.has(c.label)) { seen.add(c.label); data.push(c.label); }
    const ref: string[] = [];
    for (const c of all) if (c.source === "referral" && !seen.has(c.label)) { seen.add(c.label); ref.push(c.label); }
    return { data, ref };
  }, [pickableColsRaw, tashyeekResultCols]);

  const matchedResults = useMemo(() => (results ? results.filter((r) => r.status !== "none") : []), [results]);

  // ── ورقات ملف الإحالة ─────────────────────────────────────────────────────
  const REF_SHEETS_KEY = "ph:sorting:refSheetSel";

  /** يحلّل ورقات ملف الإحالة ويحدّد المختار (يستعيد اختيار سابق لو موجود). */
  const analyzeReferralFile = useCallback(async (file: File) => {
    try {
      // نفس الملف اتحلّل قبل كده؟ نستخدم النتيجة بدل ما نفكّه تاني — ده كان
      // بيحصل كل مرة الصفحة تفتح وبيوقف الواجهة.
      const key = fileIdentity(file);
      const cached = refSheetsCache && refSheetsCache.key === key ? refSheetsCache.infos : null;
      // ⛔ الورقات المخفية بتتشال **من المصدر** — قرار المالك: الفرز على الصفحة
      // الأساسية بس. مش كفاية إنها تطلع غير معلّمة: اختيار محفوظ قديم كان
      // بيرجّعها، وده اللي خلّى المشكلة ترجع بعد ما اتصلّحت.
      const infos = cached ?? analyzeWorkbook(visibleSheets(await readAllSheetsRaw(file)));
      if (!cached) refSheetsCache = { key, infos };
      const withPlates = infos.filter((s) => s.plateCount > 0);
      setRefSheets(infos);
      // اختيار محفوظ لنفس الملف؟ وإلا علّم كل الورقات اللي فيها لوحات.
      let saved: string[] | null = null;
      try {
        const j = JSON.parse(localStorage.getItem(REF_SHEETS_KEY) ?? "null");
        if (j && j.file === file.name && Array.isArray(j.sheets)) saved = j.sheets;
      } catch { /* ignore */ }
      const valid = new Set(withPlates.map((s) => s.name));
      // مفيش اختيار محفوظ → الاختيار الذكي (المطلوبين بس، من غير أسطول الشركة
      // والورقات الخام). المندوب يقدر يغيّره وقتها بيتحفظ.
      setRefSheetSel(
        saved ? new Set(saved.filter((n) => valid.has(n))) : defaultSelection(infos)
      );
    } catch (err) {
      // فشل مؤقت (ملف مقفول/ذاكرة) — نسيب الاختيار القديم زي ما هو بدل ما
      // يختفي قدام المندوب فجأة. المسح الحقيقي بيتم في clearSlot بس.
      console.error("referral sheets analyze failed", err);
    }
  }, []);

  /** يحفظ اختيار الورقات (مربوط باسم الملف). */
  const setRefSheetSelection = useCallback((next: Set<string>) => {
    setRefSheetSel(next);
    try {
      localStorage.setItem(REF_SHEETS_KEY, JSON.stringify({
        file: referralFile?.name ?? "", sheets: [...next],
      }));
    } catch { /* ignore */ }
    setResults(null); setSorted(false); wipeSortResults();
  }, [referralFile]);

  // ── سجل السيارات: تحميل + مساعدات ─────────────────────────────────────────
  const todayStr = () => new Date().toISOString().slice(0, 10);

  // تحميل سجل المندوب الحالي (بحسابه) مرة عند فتح الصفحة.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        const uid = data.user?.id;
        if (!uid || !alive) return;
        setHistoryAgentId(uid);
        const loaded = await loadHistory(uid);
        if (!alive) return;
        if (loaded.size > 0) { setHistory(loaded); return; }
        // مفيش سجل على الجهاز (تليفون جديد / إعادة تثبيت) → جرّب النسخة الاحتياطية.
        try {
          const restored = await restoreHistory(uid, new Date().toISOString().slice(0, 10));
          if (alive && restored.size > 0) {
            setHistory(restored);
            await saveHistoryMap(uid, restored); // خزّنها محلياً عشان تشتغل أوفلاين
          }
        } catch { /* مفيش نسخة أو مفيش نت — سجل جديد */ }
      } catch { /* أوفلاين أو مش مسجّل — السجل يفضل فاضي، الفرز مايتأثرش */ }
    })();
    return () => { alive = false; };
  }, []);

  // اللوحة المطبّعة لصف نتيجة (نفس مفتاح التلوين/التصدير).
  const rowPlateNorm = useCallback((r: MatchResult): string => (
    r.refPlateNorm ?? normalizePlate(bankPlateToArabic(String(r.referralRow[effectiveReferralPlateCol ?? ""] ?? "")))
  ), [effectiveReferralPlateCol]);

  // بعد كل فرز: نسجّل ظهور اللوحات اللي طلعت (بقاعدة بصمة الشيت + فترة السماح)
  // ونحفظ. أي فشل هنا مايأثرش على النتيجة المعروضة.
  const recordSortHistory = useCallback(async (matches: MatchResult[]) => {
    if (!historyAgentId || matches.length === 0) return;
    try {
      const plates = matches.map(rowPlateNorm).filter(Boolean);
      // البصمة من **كل** لوحات الإحالة (الدفعة) — مش نتايج الفرز — عشان تتغيّر
      // لما الدفعة تتغيّر بس، مهما اتكرر الفرز على نفس الشيت.
      const refNorms = collectReferralEntries(collectRefSources()).map((e) => e.norm);
      const fp = sheetFingerprint(refNorms);
      const today = todayStr();
      const { map } = recordAppearances(history, plates, { today, fingerprint: fp });
      const pruned = pruneDetail(map, today);
      setHistory(pruned);
      const touched = new Set(plates);
      await saveHistoryEntries(historyAgentId, [...pruned.values()].filter((e) => touched.has(e.plate)));
      // نسخة احتياطية على Storage (خاصة بالمندوب) — بتفشل بصمت لو مفيش نت.
      try {
        await backupHistory(historyAgentId, pruned, today);
        await pruneRemoteMonths(historyAgentId, today);
      } catch { /* مفيش نت أو الـbucket لسه ماتعملش — السجل المحلي شغّال عادي */ }
    } catch (err) { console.error("history record failed", err); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyAgentId, history, rowPlateNorm]);

  // تسجيل إجراء المندوب على لوحة (بيتحفظ فوراً محلياً — مايستناش نت).
  const applyPlateStatus = useCallback(async (plateNorm: string, status: PlateStatus) => {
    if (!plateNorm) return;
    const today = todayStr();
    const next = setPlateStatus(history, plateNorm, status, today);
    setHistory(next);
    const entry = next.get(plateNorm);
    if (historyAgentId && entry) {
      try { await saveHistoryEntries(historyAgentId, [entry]); }
      catch (err) { console.error("history status save failed", err); }
    }
  }, [history, historyAgentId]);

  // #4 — حفظ ملاحظة المندوب على لوحة (بتتحفظ فوراً محلياً وتفضل دايماً).
  const applyPlateNote = useCallback(async (plateNorm: string, note: string) => {
    if (!plateNorm) return;
    const next = setPlateNote(history, plateNorm, note, todayStr());
    setHistory(next);
    const entry = next.get(plateNorm);
    if (historyAgentId && entry) {
      try { await saveHistoryEntries(historyAgentId, [entry]); }
      catch (err) { console.error("history note save failed", err); }
    }
  }, [history, historyAgentId]);

  // #4 — خلية «الحالة» (سحبتها/ملقيتهاش) لأي جدول نتيجة — بمفتاح اللوحة المطبّع،
  // فنفس السجل بيشتغل في كل الجداول (جديد/كلي/سجلات/لصق).
  const renderStatusCell = (plateKey: string) => {
    const st = history.get(plateKey)?.status ?? "none";
    const stAt = history.get(plateKey)?.statusAt;
    if (st === "none") {
      return (
        <span className="inline-flex gap-1">
          <button onClick={() => void applyPlateStatus(plateKey, "taken")} title="سحبتها"
            className="inline-flex items-center gap-0.5 rounded-lg border border-primary/50 bg-primary/10 px-1.5 py-1 text-[11px] font-bold text-primary transition hover:bg-primary/25">
            <Check size={11} /> سحبتها
          </button>
          <button onClick={() => void applyPlateStatus(plateKey, "notFound")} title="مش في الموقع"
            className="inline-flex items-center gap-0.5 rounded-lg border border-border px-1.5 py-1 text-[11px] text-muted transition hover:border-alert hover:text-alert">
            <X size={11} /> ملقيتهاش
          </button>
        </span>
      );
    }
    const closed = isClosedStatus(st);
    const label = st === "taken" ? "مسحوبة" : st === "otherTook" ? "حد تاني سحبها"
      : st === "paid" ? "العميل سدّد" : st === "excluded" ? "مستبعدة" : "مش في الموقع";
    return (
      <button onClick={() => setHistoryPlate(plateKey)}
        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition ${closed ? "bg-primary/15 text-primary" : "bg-alert/15 text-alert"}`}>
        {closed ? <Check size={11} /> : <X size={11} />}
        {label}{stAt ? ` · ${stAt.slice(8)}/${stAt.slice(5, 7)}` : ""}
      </button>
    );
  };

  // #4 — خلية «السجل» + قلم الملاحظة لأي جدول نتيجة.
  const renderLogCell = (plateKey: string) => {
    const e = history.get(plateKey);
    const note = e?.note;
    return (
      <>
        {(() => {
          if (!e || e.count <= 1) {
            const dd = e ? describeHistory(e, todayStr()) : null;
            if (!dd || dd.tone === "new") {
              return <button onClick={() => setHistoryPlate(plateKey)} className="text-[11px] text-muted underline decoration-dotted transition hover:text-primary">جديدة</button>;
            }
          }
          const dd = describeHistory(e!, todayStr());
          const cls = dd.tone === "danger" ? "bg-danger/15 text-danger" : "bg-alert/15 text-alert";
          return <button onClick={() => setHistoryPlate(plateKey)} className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition ${cls}`}><History size={11} /> {dd.text}</button>;
        })()}
        <button onClick={() => setHistoryPlate(plateKey)} title={note || "اكتب ملاحظة على اللوحة دي"}
          className={`mt-1 flex w-full items-center justify-center gap-0.5 rounded-lg border px-1.5 py-0.5 text-[10px] transition ${note ? "border-alert/40 bg-alert/10 text-alert" : "border-border text-muted hover:text-primary"}`}>
          <Pencil size={10} className="shrink-0" />
          {note ? <span className="max-w-[80px] truncate">{note}</span> : "ملاحظة"}
        </button>
      </>
    );
  };

  /**
   * 🎨 ألوان المكرر على الشاشة — **نتيجة الداتا ونتيجة السجلات مع بعض** (نفس الإكسيل/الصورة: `shareRowColors`).
   * المالك (١٤ أكتوبر ٢٠٢٦): «لما بيطلع سيارات مطلوبه من السجلات وفيها مكرر مش بيتلون … زي ما بيحصل في نتيجه الفرز
   * ل الداتا» ⇒ العربية اللي في الداتا وفي السجلات بنفس اللون في النافذتين. المفاتيح: `refPlateNorm` (محسوبة وقت
   * الفرز، شغّالة عبر ملفات إحالة متعددة) لصف الداتا، و`recordRowKey` لصف السجلات.
   */
  const plateColorMap = useMemo(() => combinedDupColorMap([(results ?? []).map(dataRowKey), (tashyeekResults ?? []).map(tashRowKey)], DUPE_COLORS.length),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [results, tashyeekResults, effectiveReferralPlateCol]);

  // إخفاء المقفولة (سحبتها / حد تاني / سدّد / مستبعدة) — **مطفي افتراضياً**، فلو
  // المندوب ماشغّلهوش تبقى النتيجة زي ما هي بالظبط.
  const openResults = useMemo(() => {
    if (!hideClosed || history.size === 0) return matchedResults;
    return matchedResults.filter((r) => {
      const st = history.get(rowPlateNorm(r))?.status;
      return !st || !isClosedStatus(st);
    });
  }, [matchedResults, hideClosed, history, rowPlateNorm]);

  const closedCount = matchedResults.length - openResults.length;

  /**
   * إحداثيات صف النتيجة. عمود الـGPS المسمّى الأول، وبعدين **أي عمود** فيه
   * إحداثيات (داتا ثم إحالة) — عشان ملف المندوب اللي حاطط الموقع في عمود
   * باسم تاني أو بلا عنوان يشتغل زي غيره. ده اللي كان بيخفي زر «الأقرب».
   */
  const coordsOfRow = useCallback((r: MatchResult) => {
    if (gpsCol) {
      const c = gpsCellCoords(String(r.dataRow?.[gpsCol] ?? ""));
      if (c) return c;
    }
    return pickRowCoords(r.dataRow, dataTable?.headers ?? null)
      ?? pickRowCoords(r.referralRow, referralTable?.headers ?? null);
  }, [gpsCol, dataTable, referralTable]);

  /**
   * نقدر نرتّب بالأقرب؟ = فيه صف واحد على الأقل بإحداثيات تتقرا. بنفحص أول
   * ٥٠٠ صف بس — `some` بتقف عند أول واحد، والسقف بيحمي الملفات الضخمة من
   * مسح كامل لما مافيش مواقع خالص.
   */
  const canSortByNearest = useMemo(
    () => openResults.slice(0, 500).some((r) => coordsOfRow(r) != null),
    [openResults, coordsOfRow],
  );

  const displayResults = useMemo(() => {
    if (!nearestActive || !userLoc) return openResults;
    return [...openResults]
      .map((r) => {
        const coords = coordsOfRow(r);
        const dist = coords ? haversineKm(userLoc.lat, userLoc.lng, coords.lat, coords.lng) : Infinity;
        return { ...r, _dist: dist, _min: estimateDriveMinutes(dist) };
      })
      .sort((a, b) => a._dist - b._dist);
  }, [openResults, nearestActive, userLoc, coordsOfRow]);

  /**
   * نتيجة كل ملف داتا في نافذة لوحدها (بطلب المندوب). المجموعة بتتحدد بـ
   * srcIdx اللي اتخزّن وقت الفرز. لو ملف واحد (أو نتايج قديمة محفوظة قبل
   * الميزة دي وبالتالي بلا srcIdx) بترجع مجموعة واحدة بلا عنوان — يعني نفس
   * شكل النافذة القديمة بالظبط.
   */
  const resultGroups = useMemo(() => groupResultsBySource(displayResults), [displayResults]);

  /**
   * 📄 عمود «شهايد» (المالك ٤ أكتوبر ٢٠٢٦): لوحات كل الجداول (الداتا · السجلات ·
   * لصق داتا · لصق سجلات) بتتسأل **مرة واحدة** عن شهادتها في درايف بعد ما النتيجة
   * تظهر (`lib/certificateBatch.ts`) — الفرز نفسه مابيستناش. السوبر أدمن الأول.
   */
  const certsOn = useCertsEnabled();
  const certPlates = useMemo(() => (certsOn ? [
    ...displayResults.map((r) => plateForRow(r)),
    ...(tashyeekResults ?? []).map((r) => String(r.tashyeekRow[tashyeekPlateCol ?? "رقم اللوحة"] ?? "")),
    ...pasteResults.map((p) => p.converted),
    ...pasteRecordResults.map((p) => p.converted),
  ] : []),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [certsOn, displayResults, tashyeekResults, pasteResults, pasteRecordResults, tashyeekPlateCol, effectiveReferralPlateCol, effectiveDataPlateCol]);
  const certOf = useCertStates(certPlates, certsOn);

  // عمود GPS في شيت التسجيلات — لترتيب «الأقرب» + حساب الوقت.
  const tashyeekGpsCol = useMemo(() => (tashyeekTable ? findGpsColumn(tashyeekTable.headers) : null), [tashyeekTable]);

  // إحداثيات صف السجلات — نفس منطق نتيجة الفرز: العمود المسمّى الأول، وبعدين
  // أي عمود فيه إحداثيات (صف السجلات ثم صف الإحالة).
  const coordsOfTashyeek = useCallback((x: { tashyeekRow?: Record<string, string>; referralRow?: Record<string, string> }) => {
    if (tashyeekGpsCol) {
      const c = gpsCellCoords(String(x.tashyeekRow?.[tashyeekGpsCol] ?? x.referralRow?.[tashyeekGpsCol] ?? ""));
      if (c) return c;
    }
    return pickRowCoords(x.tashyeekRow, tashyeekTable?.headers ?? null)
      ?? pickRowCoords(x.referralRow, null);
  }, [tashyeekGpsCol, tashyeekTable]);

  const canSortTashyeekByNearest = useMemo(
    () => (tashyeekResults ?? []).slice(0, 500).some((r) => coordsOfTashyeek(r) != null),
    [tashyeekResults, coordsOfTashyeek],
  );

  // نافذة التسجيلات مرتّبة بالأقرب (لو مفعّل) مع الاحتفاظ بالفهرس الأصلي للتحديد.
  const displayTashyeek = useMemo(() => {
    const base = (tashyeekResults ?? []).map((r, idx) => ({ r, idx, _dist: Infinity, _min: Infinity }));
    if (!nearestActive || !userLoc) return base;
    return base
      .map((x) => {
        const coords = coordsOfTashyeek(x.r);
        const dist = coords ? haversineKm(userLoc.lat, userLoc.lng, coords.lat, coords.lng) : Infinity;
        return { ...x, _dist: dist, _min: estimateDriveMinutes(dist) };
      })
      .sort((a, b) => a._dist - b._dist);
  }, [tashyeekResults, nearestActive, userLoc, coordsOfTashyeek]);
  // مسافة كل صف سجلات (لما «الأقرب» شغّال) — للمشاركة من الأزرار التحتانية.
  const tashDistByRow = useMemo(
    () => new Map(displayTashyeek.map((x) => [x.r, x._dist] as const)),
    [displayTashyeek],
  );

  // نتائج اللصق مرتّبة بالأقرب (لو مفعّل) — عمود GPS بتاع الداتا الأول، وإلا
  // أي عمود فيه إحداثيات. لو مش مفعّل → نفس الترتيب الأصلي.
  const displayPaste = useMemo(() => {
    if (!nearestActive || !userLoc) return pasteResults;
    return [...pasteResults]
      .map((p) => {
        const direct = gpsCol ? gpsCellCoords(String(p.row?.[gpsCol] ?? "")) : null;
        const coords = direct ?? pickRowCoords(p.row, dataTable?.headers ?? null);
        const dist = coords ? haversineKm(userLoc.lat, userLoc.lng, coords.lat, coords.lng) : Infinity;
        return { ...p, _dist: dist, _min: estimateDriveMinutes(dist) };
      })
      .sort((a, b) => a._dist - b._dist);
  }, [pasteResults, nearestActive, userLoc, gpsCol, dataTable]);

  // نفس العربية بكذا مرة في ويندو سجلات اللصق ⇒ لون واحد (زي ويندو الداتا) + عدد العربيات من غير تكرار
  const pasteRecordColorMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of pasteRecordResults) {
      const k = normalizePlate(bankPlateToArabic(p.converted));
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const map = new Map<string, number>();
    let ci = 0;
    for (const [plate, count] of counts) {
      if (count > 1) { map.set(plate, ci % DUPE_COLORS.length); ci++; }
    }
    return { map, unique: counts.size };
  }, [pasteRecordResults]);

  /** 👥 «كل المرات»: نفس العربية في ويندو نتيجة السجلات بلون واحد — زي ويندو سجلات اللصق. */
  const tashDupColorMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of tashyeekResults ?? []) {
      const k = normalizePlate(bankPlateToArabic(String(r.tashyeekRow["رقم اللوحة"] ?? "")));
      if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const map = new Map<string, number>();
    let ci = 0;
    for (const [plate, count] of counts) {
      if (count > 1) { map.set(plate, ci % DUPE_COLORS.length); ci++; }
    }
    return { map, unique: counts.size };
  }, [tashyeekResults]);

  const pasteColorMap = useMemo(() => {
    if (!pasteResults.length) return new Map<string, number>();
    const counts = new Map<string, number>();
    for (const p of pasteResults) {
      const k = normalizePlate(bankPlateToArabic(p.converted));
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const map = new Map<string, number>();
    let ci = 0;
    for (const [plate, count] of counts) {
      if (count > 1) { map.set(plate, ci % DUPE_COLORS.length); ci++; }
    }
    return map;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pasteResults]);

  // 📋 أعمدة نتيجة اللصق من الصفوف اللي اتطابقت فعلاً (أي مصدر: الأساسي، داتا
  //    المجموعة، مربع إضافي) — مش هيدرز الملف الأساسي بس (بلاغ ٣٠ سبتمبر: اللوحات
  //    كانت بتطلع بأعمدة محفظة فاضية). مفيش نتيجة ⇒ هيدرز الأساسي زي الأول.
  const pasteAllCols = useMemo(
    () => (pasteResults.length
      ? pasteColumnsOf(pasteResults.map((p) => p.row))
      : (dataTable ? dataTable.headers.filter((h) => h !== effectiveDataPlateCol) : [])),
    [pasteResults, dataTable, effectiveDataPlateCol],
  );
  // 📋 اللي ظاهر في نافذة اللصق (ومشاركتها): الأعمدة اللي فيها بيانات بس — البنك
  //    والشاص والهيكل الفاضيين كانوا مكبّرين النتيجة (طلب المالك ١ أكتوبر ٢٠٢٦).
  //    «رقم الهيكل» بيظهر بس لو فيه لوحة ليها رقم هيكل.
  const pasteShownCols = useMemo(
    () => pasteAllCols.filter((c) => pasteResults.some((p) => String(p.row[c] ?? "").trim() !== "")),
    [pasteAllCols, pasteResults],
  );
  const pasteRecordCols = tashyeekTable ? tashyeekTable.headers.filter((h) => h !== tashyeekPlateCol) : [];
  // 📋 ويندو السجلات بتاع اللصق: من غير «الحالة»، والعمود الفاضي في كل الصفوف بيختفي
  //    — زي نافذة الداتا (طلب المالك ١ أكتوبر ٢٠٢٦).
  const pasteRecordShownCols = useMemo(
    () => pasteRecordCols.filter((c) => !/^\s*الحالة\s*$/.test(c)
      && pasteRecordResults.some((p) => String(p.row[c] ?? "").trim() !== "")),
    [pasteRecordCols, pasteRecordResults],
  );

  const selectedRefPlateCount = useMemo(() => totalPlates(selectedRefSheets), [selectedRefSheets]);
  // إجمالي **الصفوف** في الورقات المختارة — للعرض في مربع الإحالة زي مربع الداتا
  // (المندوب بيتلخبط لو شاف لوحات فريدة أقل من عدد الصفوف).
  const selectedRefRowTotal = useMemo(
    () => selectedRefSheets.reduce((sum, s) => sum + (s.rowCount || s.plateCount), 0),
    [selectedRefSheets],
  );

  // في الوضع المتعدد الجاهزية = فيه ورقة مختارة فيها لوحات (مش عمود الورقة الأولى،
  // لأن الورقة الأولى ممكن تكون بشكل غريب أو غير مختارة أصلاً).
  const referralReady = isMultiSheetRef
    ? selectedRefPlateCount > 0
    : !!referralTable && !!effectiveReferralPlateCol;

  // سجلات المندوب مربوطة كداتا وفيها صفوف = مصدر داتا صالح للفرز الكلي حتى من
  // غير ما يرفع ملف داتا (ده الهدف: يفرز على سجلاته من غير تنزيل/رفع).
  const recordsAsDataReady = recordsLinked && !!tashyeekTable && !!tashyeekPlateCol;
  /**
   * سجلات المندوب بقت بتدخل الفرز كمصدر داتا **دايمًا**، فالقسم المنفصل
   * «نتيجة فرز السجلات» بقى تكرار لنفس السيارات — بنوقفه لما السجلات موجودة.
   */
  const recordsInData = recordsLinked && !!tashyeekTable && !!tashyeekPlateCol;
  // العضو بيفرز على **داتا المجموعة** (مش ملف داتا بتاعه) — فوجودها بيكفي لتفعيل
  // الفرز زي ما ملف الداتا العادي بيكفّي. عمود اللوحة بييجي من مصدر المجموعة.
  const teamDataReady = teamData.role === "member" && ((teamStreamed && !!teamStreamMeta) || !!teamTable);
  const canSortFiles = sortMode === "new"
    ? (!!dataTable || teamDataReady || memberDataReady || groupFilesReady) && referralReady && !!checkTable && (!!effectiveDataPlateCol || teamDataReady || memberDataReady || groupFilesReady) && !!effectiveCheckPlateCol && dataSheetsReady
    : referralReady && dataSheetsReady && ((!!dataTable && !!effectiveDataPlateCol) || teamDataReady || memberDataReady || groupFilesReady || recordsAsDataReady);
  // ✅ وكمان السجلات والمربعات الإضافية قارية (من الجهاز — في لحظة) ⇒ الفرز على **كل** الداتا و**كل** السجلات
  const allLoaded = recordsLoaded && boxesLoaded;
  const canSort = canSortFiles && allLoaded;
  // 📋 زرار «فرز» في اللصق النصي: المربع الأساسي زي الأول، أو (للي واخدين الإصلاح) أي داتا تانية — «داتا من المسئول» /
  //    ملفات المسئول / داتا المجموعة / مربع إضافي. المالك ٧ ديسمبر ٢٠٢٦: «كلمه فرز مش مفعله عنده» ⇒ «فعل الزرار».
  const pasteCanRun = pasteSortReady({
    hasMain: !!dataTable && !!effectiveDataPlateCol,
    hasOther: memberDataReady || teamDataReady || groupFilesReady || extraData.some((ed) => !!ed.table),
    anyData: pasteAnyData,
  });

  /**
   * 🩺 الأحجام بس (مفيش لوحات ولا أسامي ملفات) — للي عليهم الصندوق الكامل (`DIAG_AGENT_IDS`): الفرز وقع/هنّج في أنهي
   * خطوة وعلى قد إيه داتا (المالك ٢٩ أكتوبر ٢٠٢٦: «اعرف كل حاجه حصلت وحصلت ليه»). باقي المناديب: ولا سطر.
   */
  const sortSizes = () => ({
    data: dataStreamed ? (dataStreamMeta?.rowCount ?? 0) : (dataTable?.rows.length ?? 0),
    big: dataStreamed,
    extraData: extraData.length,
    extraRows: extraData.reduce((n, d) => n + (d.streamed ? (d.streamMeta?.rowCount ?? 0) : (d.table?.rows.length ?? 0)), 0),
    ref: referralTable?.rows.length ?? 0,
    extraRef: extraReferrals.length,
    check: checkTable?.rows.length ?? 0,
    records: tashyeekTable?.rows.length ?? 0,
  });
  const sortOpenNotedRef = useRef(false);
  useEffect(() => {
    if (!hydrated || !recordsLoaded || !boxesLoaded || sortOpenNotedRef.current) return;
    sortOpenNotedRef.current = true;
    if (diagActive()) diagNote("sort-open", sortSizes());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, recordsLoaded, boxesLoaded]);

  /**
   * 🩺 `sort-cols` — المربعات بأعمدتها (من غير لوحات ولا أسامي ملفات) للصندوق الكامل بس (`lib/sortColsDiag.ts`).
   * المالك ٧ ديسمبر ٢٠٢٦ (طه خورشد): «الفرز علي الداتا … مواقع ال جي بي اس مش بتظهر» ⇒ «مراقبه كامله وصندوق اسود».
   */
  function sortColsBoxes(): DiagBox[] {
    const rowsOf = (t: ExcelTable | null | undefined, streamed?: boolean, meta?: DataMeta | null) =>
      streamed && meta ? meta.rowCount : (t?.rows.length ?? 0);
    const boxes: DiagBox[] = [
      { box: "data", rows: rowsOf(dataTable, dataStreamed, dataStreamMeta), headers: dataTable?.headers ?? dataStreamMeta?.headers ?? [] },
      { box: "member", rows: rowsOf(memberTable, memberStreamed, memberStreamMeta), headers: memberTable?.headers ?? memberStreamMeta?.headers ?? [] },
      { box: "team", rows: rowsOf(teamTable, teamStreamed, teamStreamMeta), headers: teamTable?.headers ?? teamStreamMeta?.headers ?? [] },
    ];
    groupFiles.forEach((g, i) => boxes.push({ box: `group-${i + 1}`, rows: rowsOf(g.state.table, g.state.streamed, g.state.streamMeta), headers: g.state.table.headers }));
    extraData.forEach((ed, i) => boxes.push({ box: `extra-${i + 1}`, rows: rowsOf(ed.table, ed.streamed, ed.streamMeta), headers: ed.table?.headers ?? [] }));
    boxes.push({ box: "referral", rows: referralTable?.rows.length ?? 0, headers: referralTable?.headers ?? [] });
    extraReferrals.forEach((er, i) => boxes.push({ box: `ref-${i + 1}`, rows: er.table?.rows.length ?? 0, headers: er.table?.headers ?? [] }));
    if (recordsLinked) boxes.push({ box: "records", rows: tashyeekTable?.rows.length ?? 0, headers: tashyeekTable?.headers ?? [] });
    return boxes;
  }
  const sortColsNotedRef = useRef<MatchResult[] | null>(null);
  useEffect(() => {
    if (!results || !diagActive() || sortColsNotedRef.current === results) return;
    sortColsNotedRef.current = results;
    try {
      diagNote("sort-cols", {
        ...sortColsSnapshot({ boxes: sortColsBoxes(), cols: allResultColsRaw, shown: allResultCols.map((c) => c.label), orderMode }),
        ...gpsResultStats(results, allResultCols, cellValue),
      });
    } catch { /* التشخيص عمره ما يوقّع الفرز */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results]);

  // ── Persist ──
  const persistAndSet = useCallback(async (slot: "data" | "referral", table: ExcelTable, file: File) => {
    const record: UploadedFileRecord = {
      key: `local:${slot}`, agentId: "local", slot,
      fileName: file.name, headers: table.headers, rows: table.rows,
      uploadedAt: new Date().toISOString(), fileBlob: file,
    };
    await saveUploadedFile(record);
    if (slot === "data") {
      // ملف صغير عادي → نلغي أي وضع «داتا كبيرة» سابق (ونمسح قاعدتها على الجهاز).
      setDataStreamed(false); setDataStreamMeta(null); void clearBigData("data");
      setDataTable(table); setDataFile(file); setDataPlateColOverride(null);
      setOutputCols(new Set(defaultDataCols(table.headers, table.rows, detectPlateColumn(table.headers, table.rows))));
      setDataColsOpen(false); setResults(null); setSorted(false); wipeSortResults();
      // **المسئول**: مربع الداتا بتاعه هو نفسه داتا المجموعة — بيرفع في مكانه
      // الطبيعي والملف بينزل عند مناديبه تلقائي. من غير كده كان بيفرز على ملف
      // زيادة مش عندهم، فنتيجته تطلع أكبر من نتيجتهم من غير ما حد يفهم ليه.
      // الحالة ممكن لسه ماوصلتش لو المسئول رفع في أول ثواني — نسأل السيرفر ساعتها.
      const td = teamDataRef.current.role === "off" ? await fetchTeamDataState() : teamDataRef.current;
      if (td.role === "leader" && td.team) {
        setTeamBusy(true); setTeamMsg(null); setTeamOkMsg(null);
        const col = resolveDataPlateCol(table.headers, table.rows, null);
        const plates = col
          ? new Set(table.rows.map((r) => normalizePlate(bankPlateToArabic(String(r[col] ?? "")))).filter(Boolean)).size
          : 0;
        const res = await uploadTeamData(td.team, file, table.rows.length, plates);
        setTeamBusy(false);
        if (!res.ok) setTeamMsg(`تعذّر رفع الداتا للمجموعة: ${res.error}`);
        else { setTeamOkMsg("✅ الداتا اترفعت للمجموعة — هتوصل لكل الأعضاء"); await syncTeamData(); }
      }
    } else {
      setReferralTable(table); setReferralFile(file); setReferralPlateColOverride(null);
      const p = detectPlateColumn(table.headers, table.rows);
      setReferralExtraCols(new Set(table.headers.filter((h) => h !== p && matchesPreferred(h))));
      setReferralColsOpen(false); setResults(null); setSorted(false); wipeSortResults();
      void analyzeReferralFile(file);   // ملف متعدد الورقات؟ حلّله واعرض الاختيار
    }
  }, [analyzeReferralFile]);

  // ملف داتا **متعدد الورقات**: كل ورقة بتتخزّن على الجهاز موسومة باسمها، والمندوب
  // يعلّم على اللي عايز يفرز عليه. بنخزّن عيّنة كـ dataTable للأعمدة/المعاينة زي
  // مسار الداتا الكبيرة بالظبط (dataStreamed).
  const handleMultiSheetData = useCallback(async (file: File, onProgress?: (rows: number) => void) => {
    const meta = await importMultiSheetData(file, { slot: "data", onProgress });
    const sample = await getSampleRows(50);
    await deleteUploadedFile("local", "data"); // شيل أي ملف صغير قديم في نفس الـslot
    setDataStreamed(true);
    setDataStreamMeta(meta);
    setDataTable({ headers: meta.headers, rows: sample, sheetName: meta.sheetName });
    setDataFile(file);
    setDataPlateColOverride(null);
    setOutputCols(new Set(guessDefaultColumns(meta.headers, meta.plateCol)));
    setDataColsOpen(false); setResults(null); setSorted(false); wipeSortResults();
    applyDataSheetSelection(meta, file.name);
    await shareDataToTeamIfLeader(file, meta.rowCount);
  }, [applyDataSheetSelection, shareDataToTeamIfLeader]);

  // استيراد ملف داتا كبير: يقراه على دفعات ويخزّنه على الجهاز، ويحط عيّنة صغيرة
  // كـ dataTable عشان كشف الأعمدة/المعاينة/الجاهزية يشتغلوا زي ما هم. لو الملف
  // فيه أكتر من ورقة → مسار الورقات المتعددة (المندوب يختار الورقات).
  const handleLargeData = useCallback(async (file: File, onProgress: (rows: number) => void) => {
    const names = await readSheetNames(file);
    if (names.length > 1) { await handleMultiSheetData(file, onProgress); return; }
    const meta = await importLargeDataFile(file, { slot: "data", onProgress });
    const sample = await getSampleRows(50);
    await deleteUploadedFile("local", "data"); // شيل أي ملف صغير قديم في نفس الـslot
    setDataStreamed(true);
    setDataStreamMeta(meta);
    setDataTable({ headers: meta.headers, rows: sample, sheetName: meta.sheetName });
    setDataFile(file);
    setDataPlateColOverride(null);
    setOutputCols(new Set(guessDefaultColumns(meta.headers, meta.plateCol)));
    setDataColsOpen(false); setResults(null); setSorted(false); wipeSortResults();
    setDataSheetSel(new Set()); // ملف بورقة واحدة → مفيش اختيار ورقات
    await shareDataToTeamIfLeader(file, meta.rowCount);
  }, [handleMultiSheetData, shareDataToTeamIfLeader]);

  /**
   * 📂 «فتح» ملف داتا متخزّن دفعات **من غير أصله المحفوظ** (اترفع قبل حفظ الأصل، أو أكبر من ٤٠ ميجا، أو اتعدّل من
   * «تعديل») ⇒ الشيت بيتطلع من الدفعات نفسها بدل ملف فاضي. المالك (١٤ أكتوبر ٢٠٢٦): «بفتحه من هناك مش بيظهر معايا
   * البيانات اللي فيه مع ان البرنامج قاري اللوحات».
   */
  async function openStoredData(store: string) {
    const { exportDataFile } = await import("@/lib/dataEdit");
    const out = await exportDataFile({ kind: "large", slot: store, store });
    await openExcelBlob(new File([out.blob], out.name, { type: out.blob.type }), out.name);
  }

  async function clearSlot(slot: "data" | "referral") {
    const td = teamDataRef.current;
    // المسئول: الملف ده عند مناديبه كمان — المسح بيشيله من عندهم، فبنسأل.
    if (slot === "data" && td.role === "leader" && td.team && td.file) {
      if (!confirm("الملف ده نازل عند مناديب مجموعتك — مسحه هيشيله من عندهم كمان. متأكد؟")) return;
      setTeamBusy(true);
      await deleteTeamData(td.team);
      setTeamBusy(false);
    }
    await deleteUploadedFile("local", slot);
    if (slot === "data") {
      setDataStreamed(false); setDataStreamMeta(null); await clearBigData("data");
      setDataTable(null); setDataFile(null); setDataPlateColOverride(null); setOutputCols(new Set());
      setDataSheetSel(new Set());
      try { localStorage.removeItem(DATA_SHEETS_KEY); } catch { /* ignore */ }
    } else {
      setReferralTable(null); setReferralFile(null); setReferralPlateColOverride(null); setReferralExtraCols(new Set());
      setRefSheets([]); setRefSheetSel(new Set());
      try { localStorage.removeItem(REF_SHEETS_KEY); } catch { /* ignore */ }
    }
    setResults(null); setSorted(false); wipeSortResults();
  }

  // ── شيتات الإحالة الإضافية ──
  // يكتب الشيتات المرفوعة في slots متتابعة (referral-2, referral-3, ...) وبيمسح
  // أي slots زايدة من مصفوفة أكبر قديمة. الصناديق الفاضية (بدون ملف) بتتخطى.
  async function persistExtraSlots(arr: ExtraReferral[]) {
    const filled = arr.filter((e) => e.table && e.file);
    for (let i = 0; i < filled.length; i++) {
      const slot = `referral-${i + 2}`;
      const e = filled[i];
      await saveUploadedFile({
        key: `local:${slot}`, agentId: "local", slot,
        fileName: e.file!.name, headers: e.table!.headers, rows: e.table!.rows,
        uploadedAt: new Date().toISOString(), fileBlob: e.file!,
      });
    }
    const lastWritten = filled.length + 1; // آخر رقم slot اتكتب (٢ = أول إضافي)
    for (let n = lastWritten + 1; n <= extraHighWaterRef.current; n++) {
      await deleteUploadedFile("local", `referral-${n}`);
    }
    extraHighWaterRef.current = Math.max(lastWritten, 1);
  }

  function onExtraReferralParsed(i: number, table: ExcelTable, file: File) {
    const id = extraReferrals[i]?.id;
    setExtraReferrals((prev) => {
      const next = prev.map((e, idx) => (idx === i ? { ...e, table, file } : e));
      void persistExtraSlots(next);
      return next;
    });
    if (id) setExtraColsSel((cs) => ({ ...cs, [id]: defaultExtraCols("referral", table) }));
    setResults(null); setSorted(false); wipeSortResults();
  }

  // مسح الملف بس — المربع يفضل فاضي جاهز لرفع ملف تاني (زر «مسح» جوه الصندوق).
  function clearExtraReferralFile(i: number) {
    setExtraReferrals((prev) => {
      const next = prev.map((e, idx) => (idx === i ? { ...e, table: null, file: null } : e));
      void persistExtraSlots(next);
      return next;
    });
    setResults(null); setSorted(false); wipeSortResults();
  }

  // إلغاء المربع بالكامل — يختفي مكانه (زر «مسح المربع» فوق الصندوق).
  function clearExtraReferral(i: number) {
    setExtraReferrals((prev) => {
      const next = prev.filter((_, idx) => idx !== i);
      void persistExtraSlots(next);
      return next;
    });
    setResults(null); setSorted(false); wipeSortResults();
  }

  function addReferralBox() {
    setExtraReferrals((prev) => [...prev, { id: `ref-a${extraIdRef.current++}`, table: null, file: null }]);
    setReferralBoxOpen(true);
  }

  // ── ملفات الداتا الإضافية (نفس منطق الإحالات الإضافية، بس slots data-2, ...) ──
  async function persistExtraDataSlots(arr: ExtraDataFile[]) {
    const filled = arr.filter((e) => e.table && e.file);
    // slots الداتا الكبيرة اللي لسه حيّة (مؤشّر ليها موجود) — عشان ما نمسحش قاعدتها
    // بالغلط وقت إعادة الترقيم (مؤشّر اتنقل من data-3 لـdata-2 وقاعدته نفسها).
    const liveStreamSlots = new Set(filled.filter((e) => e.streamed && e.streamSlot).map((e) => e.streamSlot!));
    for (let i = 0; i < filled.length; i++) {
      const slot = `data-${i + 2}`;
      const e = filled[i];
      if (e.streamed && e.streamSlot) {
        // ملف كبير: مؤشّر خفيف بس (عيّنة معاينة + streamSlot) — الصفوف الكاملة على
        // الجهاز في dataStore. مافيش fileBlob (الملف كبير، مش هنخزّن بايتاته في الذاكرة).
        await saveUploadedFile({
          key: `local:${slot}`, agentId: "local", slot,
          fileName: e.file!.name, headers: e.table!.headers, rows: e.table!.rows,
          uploadedAt: new Date().toISOString(), streamed: true, streamSlot: e.streamSlot,
        });
      } else {
        await saveUploadedFile({
          key: `local:${slot}`, agentId: "local", slot,
          fileName: e.file!.name, headers: e.table!.headers, rows: e.table!.rows,
          uploadedAt: new Date().toISOString(), fileBlob: e.file!,
        });
      }
    }
    const lastWritten = filled.length + 1;
    for (let n = lastWritten + 1; n <= extraDataHighWaterRef.current; n++) {
      // المؤشّر المحذوف كان بيشاور على داتا كبيرة مش مستخدمة تاني؟ امسح قاعدتها كمان.
      try {
        const rec = await getUploadedFile("local", `data-${n}`);
        if (rec?.streamed && rec.streamSlot && !liveStreamSlots.has(rec.streamSlot)) await clearBigData(rec.streamSlot);
      } catch { /* ignore */ }
      await deleteUploadedFile("local", `data-${n}`);
    }
    extraDataHighWaterRef.current = Math.max(lastWritten, 1);
  }

  function onExtraDataParsed(i: number, table: ExcelTable, file: File) {
    const id = extraData[i]?.id;
    setExtraData((prev) => {
      const old = prev[i];
      // كان فيه ملف كبير قبل كده؟ حرّر قاعدته (بقى ملف صغير في الذاكرة).
      if (old?.streamed && old.streamSlot) void clearBigData(old.streamSlot);
      const next = prev.map((e, idx) => (idx === i ? { ...e, table, file, streamed: false, streamSlot: undefined, streamMeta: null } : e));
      void persistExtraDataSlots(next);
      return next;
    });
    if (id) setExtraColsSel((cs) => ({ ...cs, [id]: defaultExtraCols("data", table) }));
    setResults(null); setSorted(false); wipeSortResults();
  }

  // ملف داتا **إضافي كبير** (> الحد): يتقرا على دفعات ويتخزّن على الجهاز في slot
  // خاص بيه (مايتحملش في الذاكرة → مفيش crash iOS)، ونحط عيّنة صغيرة للمعاينة/
  // الأعمدة. لو متعدد الورقات نمرّ عليه زي الأساسي. نفس أمان مربع الداتا الأساسي.
  async function handleExtraLargeData(i: number, file: File, onProgress: (rows: number) => void) {
    const old = extraData[i];
    if (old?.streamed && old.streamSlot) void clearBigData(old.streamSlot); // حرّر أي قديم
    const streamSlot = nextStreamSlot();
    const id = extraData[i]?.id;
    const names = await readSheetNames(file);
    const meta = names.length > 1
      ? await importMultiSheetData(file, { slot: streamSlot, onProgress })
      : await importLargeDataFile(file, { slot: streamSlot, onProgress });
    const sample = await getSampleRows(50, streamSlot);
    const sampleTable: ExcelTable = { headers: meta.headers, rows: sample, sheetName: meta.sheetName };
    setExtraData((prev) => {
      const next = prev.map((e, idx) => (idx === i ? { ...e, file, table: sampleTable, streamed: true, streamSlot, streamMeta: meta } : e));
      void persistExtraDataSlots(next);
      return next;
    });
    if (id) setExtraColsSel((cs) => ({ ...cs, [id]: defaultExtraCols("data", sampleTable) }));
    if (id && (meta.sheets?.length ?? 0) > 1) applyExtraSheetSelection(id, meta);
    setResults(null); setSorted(false); wipeSortResults();
  }

  function clearExtraDataFile(i: number) {
    setExtraData((prev) => {
      const old = prev[i];
      if (old?.streamed && old.streamSlot) void clearBigData(old.streamSlot); // حرّر قاعدة الداتا الكبيرة
      const next = prev.map((e, idx) => (idx === i ? { ...e, table: null, file: null, streamed: false, streamSlot: undefined, streamMeta: null } : e));
      void persistExtraDataSlots(next);
      return next;
    });
    setResults(null); setSorted(false); wipeSortResults();
  }

  function clearExtraDataBox(i: number) {
    setExtraData((prev) => {
      const old = prev[i];
      if (old?.streamed && old.streamSlot) void clearBigData(old.streamSlot);
      const next = prev.filter((_, idx) => idx !== i);
      void persistExtraDataSlots(next);
      return next;
    });
    // القفل بتاع المربع المتشال لازم يتشال معاه، وإلا الأقفال تتزحلق على
    // المربعات الغلط (الأقفال بالمواقع لأن المربعات بتتشال بالموقع).
    setExtraLocks((prev) => { const next = removeLockAt(prev, i); saveExtraDataLocks(next); return next; });
    setResults(null); setSorted(false); wipeSortResults();
  }

  function addDataBox() {
    setExtraData((prev) => [...prev, { id: `data-a${extraDataIdRef.current++}`, table: null, file: null }]);
    setDataBoxOpen(true);
  }

  const [neighborView, setNeighborView] = useState<NeighborsView | null>(null);
  // ملف الداتا الكبير بيتقرا من الجهاز — مرور كامل بياخد لحظات، فبنوضّح إننا بندوّر
  // بدل ما الزرار يبان ميت.
  const [neighborsLoading, setNeighborsLoading] = useState(false);

  // كل مصادر الداتا (الأساسية + الإضافية) — كل مصدر بعمود لوحته. تُستخدم في كل
  // مسارات الفرز عشان الفرز يتم على كل ملفات الداتا مدموجة.
  // مصدر داتا: إمّا صفوف في الذاكرة (rows) أو ملف كبير على الجهاز (slot + rowCount)
  // بيتقري على دفعات وقت الفرز بدل ما يتحمّل في الذاكرة.
  // isRecords: مصدره سجلات المندوب مش ملف داتا مرفوع — اللصق النصّي بيفصلها
  // في ويندو لوحدها بأعمدتها هي (GPS · الحي · التاريخ).
  type DataSource = { rows: Record<string, string>[]; plateCol: string; slot?: string; rowCount?: number; sheets?: Set<string> | null; isRecords?: boolean };
  /** `rec` = السجلات بعد ما الفرز استناها (`recordsForSort`) — من غيره الحالة الحالية زي الأول. */
  function collectDataSources(rec?: { table: ExcelTable | null; plateCol: string | null }): DataSource[] {
    const recTable = rec ? rec.table : tashyeekTable;
    const recPlate = rec ? rec.plateCol : tashyeekPlateCol;
    const srcs: DataSource[] = [];
    if (dataTable && effectiveDataPlateCol) {
      srcs.push({ rows: dataTable.rows, plateCol: effectiveDataPlateCol });
    }
    // داتا المجموعة — بتتفرز زي أي داتا. الأعضاء مايقدروش يفتحوها ولا
    // يحمّلوها، بس الفرز عليها شغّال (ده كل الهدف منها).
    // المسئول عنده **نفس الملف** في مربع الداتا بتاعه (هو اللي رفعه)، فإضافته
    // تاني هنا كانت هتفرز عليه مرتين وتطلّع كل لوحة مكررة.
    // 🗂️ داتا مخصوصة من المسئول ⇒ بيفرز عليها هي بس **بدل** داتا المجموعة (قرار المالك ١٥ أكتوبر ٢٠٢٦).
    if (memberDataReady) {
      if (memberStreamed && memberStreamMeta) {
        const pc = memberStreamMeta.plateCol
          || (memberTable ? resolveDataPlateCol(memberTable.headers, memberTable.rows, effectiveDataPlateCol) : null);
        if (pc) srcs.push({ rows: [], plateCol: pc, slot: MEMBER_DATA_SLOT, rowCount: memberStreamMeta.rowCount, sheets: null });
      } else if (memberTable) {
        const pc = resolveDataPlateCol(memberTable.headers, memberTable.rows, effectiveDataPlateCol);
        if (pc) srcs.push({ rows: memberTable.rows, plateCol: pc });
      }
    } else if (teamData.role !== "leader") {
      if (teamStreamed && teamStreamMeta) {
        // داتا مجموعة كبيرة → تتقري من الجهاز على دفعات (نفس مسار الداتا الكبيرة).
        const pc = teamStreamMeta.plateCol
          || (teamTable ? resolveDataPlateCol(teamTable.headers, teamTable.rows, effectiveDataPlateCol) : null);
        if (pc) srcs.push({ rows: [], plateCol: pc, slot: TEAM_DATA_SLOT, rowCount: teamStreamMeta.rowCount, sheets: null });
      } else if (teamTable) {
        const pc = resolveDataPlateCol(teamTable.headers, teamTable.rows, effectiveDataPlateCol);
        if (pc) srcs.push({ rows: teamTable.rows, plateCol: pc });
      }
    }
    // 📂 ملفات الداتا من المسئول اللي ليا — **مع** اللي فوق (قرار المالك ٦ نوفمبر ٢٠٢٦: «الاتنين مع بعض»).
    //    الكبير بيتقري من سلوته دفعات (زي الداتا الكبيرة)، والصغير صفوفه في الذاكرة.
    for (const g of groupFiles) {
      const st = g.state;
      const pc = st.streamMeta?.plateCol || resolveDataPlateCol(st.table.headers, st.table.rows, effectiveDataPlateCol);
      if (!pc) continue;
      if (st.streamed && st.streamMeta) srcs.push({ rows: [], plateCol: pc, slot: g.slot, rowCount: st.streamMeta.rowCount, sheets: null });
      else srcs.push({ rows: st.table.rows, plateCol: pc });
    }
    for (const ed of extraData) {
      if (!ed.table) continue;
      // ملف إضافي كبير (streamed): صفوفه على الجهاز — نحط علامة slot بدل الصفوف،
      // والفرز بيقرا من الجهاز على دفعات (بذاكرة دفعة واحدة).
      if (ed.streamed && ed.streamSlot && ed.streamMeta) {
        const pc = ed.streamMeta.plateCol
          || resolveDataPlateCol(ed.table.headers, ed.table.rows, effectiveDataPlateCol);
        if (!pc) continue;
        // متعدد الورقات → نفرز على الورقات المختارة بس (زي المربع الأساسي).
        const multi = (ed.streamMeta.sheets?.length ?? 0) > 1;
        const sheets = multi ? (extraSheetSel[ed.id] ?? null) : null;
        srcs.push({ rows: [], plateCol: pc, slot: ed.streamSlot, rowCount: ed.streamMeta.rowCount, sheets });
        continue;
      }
      // عمود الملف الأساسي احتياطي — من غيره الملف الإضافي اللي الكشف مالقاش
      // فيه دليل كان بيتفرز على **أول عمود** فمايطلّعش ولا نتيجة، في صمت.
      const plateCol = resolveDataPlateCol(ed.table.headers, ed.table.rows, effectiveDataPlateCol);
      if (!plateCol) continue;
      srcs.push({ rows: ed.table.rows, plateCol });
    }
    // سجلات المندوب كخانة داتا — بزر «أضف لخانة الداتا» زي الأول. (دخولها
    // تلقائيًا كان بيقسّم النتيجة ويندوهات كتير ويشتّت المناديب — اترجع.)
    // `isRecords` باقية عشان اللصق النصّي يفصلها في ويندو بأعمدتها هي.
    if (recordsLinked && recTable && recPlate) {
      srcs.push({ rows: recTable.rows, plateCol: recPlate, isRecords: true });
    }
    return srcs;
  }

  // ── نافذة «موقعها» — جيران السيارة في نفس الموقع من ملف الداتا المرتّب ──────
  function pickNeighborDetailCols(headers: string[], plateCol: string, locCol: string | null): string[] {
    // العمودان جنب اللوحة في نافذة «موقعها»: نوع السيارة ثم العنوان (عنوان كل
    // لوحة زي ما هو في الداتا). لو مفيش عمود عنوان صريح، نستخدم عمود الموقع
    // نفسه (اللي بنجمّع بيه) لأنه اللي فيه بيانات الموقع فعلاً.
    const type = headers.find((h) => /نوع|طراز/i.test(h)) ?? headers.find((h) => /ماركة|صانع|vehicle|model|make/i.test(h));
    const address = headers.find((h) => /العنوان|عنوان|الشارع|شارع|address|street/i.test(h)) ?? locCol ?? undefined;
    return [...new Set([type, address].filter((h): h is string => !!h && h !== plateCol))];
  }

  /**
   * مصدر الصف لو كان **على الجهاز** (ملف كبير) بدل الذاكرة — أو null لو في الذاكرة.
   * صفوف الملف الكبير مش محمّلة (الذاكرة فيها عيّنة ٥٠ صف بس)، فلازم نقراها
   * من الجهاز زي ما الفرز بيعمل.
   */
  function streamedNeighborSource(r: MatchResult, sources: DataSource[]):
    { slot: string; plateCol: string; headers: string[]; sheets: Set<string> | null; primary: boolean } | null {
    // الملف الأساسي الكبير: دايماً أول مصدر، فالفهرس العام = الفهرس المحلّي.
    if (dataStreamed && dataStreamMeta && (r.srcIdx == null || r.srcIdx === 0)) {
      return { slot: "data", plateCol: dataStreamMeta.plateCol, headers: dataStreamMeta.headers,
               sheets: selectedDataSheetFilter, primary: true };
    }
    const src = r.srcIdx != null ? sources[r.srcIdx] : undefined;
    if (!src?.slot) return null;
    const ed = extraData.find((e) => e.streamSlot === src.slot);
    // 🔴 كانت `sheets: null` ثابتة — يعني «موقعها» بتقرا **كل** ورقات الملف
    // الإضافي بينما الفرز قرا الورقات المختارة بس. ده بيغيّر فضاء الفهرسة
    // كله (الجيران بيتقروا من ورقات المندوب مااختارهاش). لازم نفس فلتر الفرز.
    return { slot: src.slot, plateCol: src.plateCol,
             headers: ed?.table?.headers ?? Object.keys(r.dataRow ?? {}),
             sheets: src.sheets ?? null, primary: false };
  }

  /** «موقعها» لصف جاي من ملف على الجهاز — مرور على الدفعات بذاكرة دفعة واحدة. */
  async function showNeighborsStreamed(
    r: MatchResult,
    src: { slot: string; plateCol: string; headers: string[]; sheets: Set<string> | null; primary: boolean },
  ) {
    // «موقعها» بقت ١٥ قبل + ١٥ بعد **بالموضع** — مش محتاجة عمود موقع؛ لو موجود
    // بنستخدمه لاسم العنوان بس.
    const locCol = detectLocationColumn(src.headers);
    const iterate = (onBatch: (rows: Record<string, string>[], base: number) => void | Promise<void>) =>
      iterateRows((rows, base) => onBatch(rows, base), { slot: src.slot, sheets: src.sheets });
    const plateOf = (row: Record<string, string> | null) =>
      row ? normalizePlate(bankPlateToArabic(String(row[src.plateCol] ?? ""))) : "";

    setNeighborsLoading(true);
    try {
      // (١) الفهرس المخزّن وقت الفرز — بيشتغل للملف الأساسي (أول مصدر فالفهرس محلّي).
      let res: Awaited<ReturnType<typeof neighborsFromStream>> | null = null;
      // 🔴 **اتشال شرط `src.primary`.** الفرز بيدّي كل صف `dataIdx` خاص بيه في
      // الملفات الإضافية كمان (`pushMatch(dataRow, n, dataBase + gj, …)`)، بس
      // الشرط ده كان بيتخطّى الرقم ده تماماً لأي ملف غير الأساسي ⇒ بيقع على
      // `findIndexByPlate` اللي بترجّع **أول** ظهور للوحة ⇒ اللوحة المكررة في
      // ٣ مواقع بتفتح تلات مرات على نفس الموقع الأول. (بلاغ المالك ٢٤ سبتمبر)
      if (r.dataIdx != null && r.dataIdx >= 0) {
        const byIdx = await neighborsFromStream(iterate, r.dataIdx, locCol);
        // ⚠️ **مانقبلش الصف من غير ما نتأكد إنه هو هو.** الرقم متخزّن وقت الفرز،
        // ولو بقى قديم بيقع على صف تاني — وكان بيتعرض **بلا أي فحص**. ومقارنة
        // اللوحة وحدها ماتنفعش هنا بالذات: نفس اللوحة مسجّلة كذا مرة.
        if (byIdx.target && (!r.dataRow || sameDataRow(byIdx.target, r.dataRow))) res = byIdx;
      }
      // (٢) لو الفهرس مالقاش الصف الصح (نتيجة قديمة، أو مربع إضافي فهرسه عام) —
      //     ندوّر باللوحة نفسها: أدق من أي حسابات إزاحة.
      const want = r.refPlateNorm ?? plateOf(r.dataRow ?? null);
      if ((!res || (want && plateOf(res.target) !== want)) && want) {
        const idx = await findIndexByPlate(iterate, src.plateCol, want);
        // مانرجعش لنتيجة أسوأ: لو البحث باللوحة فشل نسيب اللي لقيناه بالفهرس.
        if (idx >= 0) {
          const byPlate = await neighborsFromStream(iterate, idx, locCol);
          if (byPlate.target) res = byPlate;
        }
      }
      if (!res?.target) { alert("مالقيناش السيارة دي في ملف الداتا. يمكن الملف اتغيّر بعد الفرز — ارفعه تاني واعمل «فرز»."); return; }
      setNeighborView({ ...res.ctx, target: res.target, plateCol: src.plateCol,
                        detailCols: pickNeighborDetailCols(src.headers, src.plateCol, locCol) });
    } finally {
      setNeighborsLoading(false);
    }
  }

  async function showNeighbors(r: MatchResult) {
    if (r.dataIdx == null && !r.dataRow) { alert("مفيش بيانات موقع لهذه السيارة في ملف الداتا (اتطابقت من السجلات مش الداتا)."); return; }
    const sources = collectDataSources();
    // ملف كبير: صفوفه على الجهاز — مسار مختلف تماماً عن الذاكرة.
    const streamed = streamedNeighborSource(r, sources);
    if (streamed) { await showNeighborsStreamed(r, streamed); return; }
    // نبني قائمة مرتّبة واحدة من كل ملفات الداتا (نفس ترتيب التفريغ).
    const orderedRows: Record<string, string>[] = [];
    const bounds: { start: number; plateCol: string }[] = [];
    for (const s of sources) {
      bounds.push({ start: orderedRows.length, plateCol: s.plateCol });
      for (const row of s.rows) orderedRows.push(row);
    }
    // الموضع: dataIdx المخزّن وقت الفرز (بيصمد بعد إعادة الفتح لأن نفس ملف
    // الداتا وترتيبه)، وإلا الـidentity (نفس مرجع الصف في نفس الجلسة).
    let idx = (r.dataIdx != null && r.dataIdx >= 0 && r.dataIdx < orderedRows.length) ? r.dataIdx : -1;
    // ⚠️ **الرقم المتخزّن مايتصدّقش بلا فحص.** لو وقع على صف تاني (الملف اتغيّر ·
    // فلتر اختلف) كان بيتعرض زي ما هو = **عربية غلط** للمندوب يروح لها.
    if (idx >= 0 && r.dataRow && !sameDataRow(orderedRows[idx], r.dataRow)) idx = -1;
    if (idx < 0 && r.dataRow) idx = orderedRows.indexOf(r.dataRow);
    // مطابقة **بالقيم** — بتمسك الصف بعد إعادة الفتح (النتايج بترجع من JSON
    // فالمرجع بيروح و`indexOf` بترجّع -1)، وبتفرّق بين نسخ **نفس اللوحة** في
    // مواقع مختلفة — ودي بالظبط اللي البحث باللوحة وحده بيفشل فيها.
    if (idx < 0 && r.dataRow) idx = orderedRows.findIndex((row) => sameDataRow(row, r.dataRow));
    // احتياطي: نتايج قديمة اتفرزت قبل ميزة «موقعها» (مفيش dataIdx ولا نفس المرجع)
    // — ندوّر على أول صف داتا بنفس اللوحة المطبّعة.
    if (idx < 0) {
      const want = r.refPlateNorm ?? normalizePlate(bankPlateToArabic(String(r.dataRow?.[bounds[0]?.plateCol ?? ""] ?? "")));
      if (want) {
        let gi = 0;
        outer:
        for (const s of sources) {
          for (const row of s.rows) {
            if (normalizePlate(bankPlateToArabic(String(row[s.plateCol] ?? ""))) === want) { idx = gi; break outer; }
            gi++;
          }
        }
      }
    }
    if (idx < 0) { alert("تعذّر تحديد موقع السيارة في ملف الداتا. جرّب تعمل «فرز» من جديد."); return; }
    const headers = dataTable?.headers ?? (r.dataRow ? Object.keys(r.dataRow) : Object.keys(orderedRows[idx] ?? {}));
    // ١٥ قبل + ١٥ بعد بالموضع — عمود الموقع اختياري (للعنوان بس).
    const locCol = detectLocationColumn(headers);
    let plateCol = sources[0]?.plateCol ?? "";
    for (const b of bounds) if (b.start <= idx) plateCol = b.plateCol;
    const ctx = neighborsInSameLocation(orderedRows, idx, locCol);
    setNeighborView({ ...ctx, target: orderedRows[idx], plateCol, detailCols: pickNeighborDetailCols(headers, plateCol, locCol) });
  }

  // الأعمدة المختارة افتراضياً لمربع إضافي (نفس منطق المربع الأساسي): للداتا =
  // guessDefaultColumns، وللإحالة = الأعمدة المفضّلة (matchesPreferred).
  function defaultExtraCols(kind: "data" | "referral", table: ExcelTable): Set<string> {
    const arabicCol = detectArabicPlateColumn(table.headers);
    const plateCol = arabicCol ?? detectPlateColumn(table.headers, table.rows);
    if (kind === "data") return new Set(guessDefaultColumns(table.headers, plateCol));
    return new Set(table.headers.filter((h) => h !== plateCol && matchesPreferred(h)));
  }
  // تعليم/إلغاء عمود في مربع إضافي — بيحدّث العرض فوراً (النتيجة زي ما هي، بس
  // الأعمدة المعروضة بتتغير) زي المربع الأساسي بالظبط.
  function toggleExtraCol(id: string, h: string) {
    setExtraColsSel((prev) => {
      const cur = new Set(prev[id] ?? []);
      if (cur.has(h)) cur.delete(h); else cur.add(h);
      return { ...prev, [id]: cur };
    });
  }
  function toggleExtraColsOpen(id: string) {
    setExtraColsOpen((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  // كل مصادر الإحالة (الأساسية + الإضافية) كـ ReferralSource للفرز الموحّد.
  /**
   * ورقة الإحالة ممكن تكون **كذا جدول جنب بعض** (الخرج | الرياض | الشرقية…).
   * المنطق كله في lib/sideBySideTables عشان كل المسارات تستخدم نفس الحاجة.
   */
  function refBlocks(t: { headers: string[]; rows: Record<string, string>[] } | null): ReferralBlock[] {
    return t ? referralBlocks(t.headers, t.rows) : [];
  }

  function collectRefSources(): ReferralSource[] {
    const srcs: ReferralSource[] = [];
    // ملف متعدد الورقات: كل ورقة مختارة بتبقى مصدر إحالة، والدمج وإزالة التكرار
    // بيتمّوا في collectReferralEntries زي الشيتات الإضافية بالظبط.
    if (isMultiSheetRef) {
      for (const s of selectedRefSheets) {
        // الورقة نفسها ممكن تكون كذا جدول جنب بعض — نقسّمها الأول زي الملف
        // ذي الورقة الواحدة بالظبط. (الملف اللي فيه ورقة تانية فاضية بيمشي
        // على المسار ده، فمن غير التقسيم هنا اللوحات بتفضل ضايعة.)
        const blocks = refBlocks({ headers: s.headers, rows: s.rows });
        if (blocks.length > 1) {
          for (const b of blocks) {
            if (b.plateCol) srcs.push({ rows: b.rows, plateCol: b.plateCol, isArabic: b.isArabic });
          }
          continue;
        }
        // نفضّل العمود العربي (بالهيدر ثم بالمحتوى) — الإنجليزي بس لو مفيش عربي.
        const arabicCol = pickArabicPlateColumn(s.headers, s.rows);
        srcs.push({
          rows: s.rows,
          plateCol: arabicCol ?? s.headers[s.plateCol],
          isArabic: arabicCol !== null,
        });
      }
    } else if (referralTable && effectiveReferralPlateCol) {
      const blocks = refBlocks(referralTable);
      if (blocks.length > 1) {
        for (const b of blocks) {
          if (b.plateCol) srcs.push({ rows: b.rows, plateCol: b.plateCol, isArabic: b.isArabic });
        }
      } else {
        srcs.push({ rows: referralTable.rows, plateCol: effectiveReferralPlateCol, isArabic: referralPlateIsArabic });
      }
    }
    for (const er of extraReferrals) {
      if (!er.table) continue;
      for (const b of refBlocks(er.table)) {
        if (b.plateCol) srcs.push({ rows: b.rows, plateCol: b.plateCol, isArabic: b.isArabic });
      }
    }
    return srcs;
  }

  // إجمالي صفوف الإحالة عبر كل الشيتات (للعداد في نتيجة الفرز الكلي).
  const totalReferralRows =
    // في وضع الورقات المتعددة العدد بيتحسب من الورقات المختارة بس.
    (isMultiSheetRef
      ? selectedRefSheets.reduce((s, x) => s + x.rows.length, 0)
      : (referralTable?.rows.length ?? 0)) +
    extraReferrals.reduce((s, e) => s + (e.table?.rows.length ?? 0), 0);

  const persistAndSetTashyeek = useCallback(async (table: ExcelTable, file: File) => {
    // crash-safe (xlsx → CSV fallback); the stored blob is only for re-download
    const { blob } = buildSpreadsheetBlob(table.rows, "ملف التشييك");
    await saveUploadedFile({
      key: "local:tashyeek", agentId: "local", slot: "tashyeek",
      fileName: file.name, headers: table.headers, rows: table.rows,
      uploadedAt: new Date().toISOString(), fileBlob: blob,
    });
    applyTashyeekTable(table); setTashyeekFile(file); setTashyeekResults(null);
  }, []);

  async function clearTashyeekSlot() {
    await deleteUploadedFile("local", "tashyeek");
    applyTashyeekTable(null); setTashyeekFile(null); setTashyeekResults(null);
  }

  /**
   * 📤 «مشاركة اللوحات الجديدة» (المالك ٢٦ أكتوبر ٢٠٢٦: «لما المندوب يختار فرز جديد يظهر تحت شيت الاحاله علامه مشاركه
   * صغيرة … يشارك الملف اكسيل وفيه لوحات السيارات الجديدة في الشيت بكل بياناتها اللي نازله في المحفظه»).
   * نفس حساب «فرز جديد» بالحرف: كل ملفات التشييك (الأساسي + الإضافية + اللي في الشاشة) وكل شيتات الإحالة ⇒ رسالة ⇒
   * إكسيل بكل أعمدة المحفظة ⇒ مشاركة. مش محتاج ملف داتا.
   */
  const [sharingNew, setSharingNew] = useState(false);
  async function shareNewPlates() {
    if (sharingNew || !referralTable) return;
    setSharingNew(true);
    try {
      const checkSet = combinedCheckPlates(await loadAllCheckSources());
      if (checkTable && effectiveCheckPlateCol) {
        for (const row of checkTable.rows) {
          const n = normalizePlate(bankPlateToArabic(String(row[effectiveCheckPlateCol] ?? "")));
          if (n) checkSet.add(n);
        }
      }
      if (!checkSet.size) { alert("ارفع ملف التشييك الأول — من غيره البرنامج مايعرفش إيه الجديد."); return; }
      const { rows, headers } = newPlatesSheet(collectRefSources(), checkSet);
      if (!rows.length) { alert("مفيش لوحات جديدة — كل لوحات الإحالة موجودة في ملف التشييك."); return; }
      if (!confirm(newPlatesConfirmText(rows.length))) return;
      const { blob, ext } = buildSpreadsheetBlob(rows, "لوحات جديدة", headers);
      await shareExcelBlob(blob, newPlatesShareName(referralFile?.name, ext, new Date()), "لوحات السيارات الجديدة", { keepName: true });
      onSortShared("excel", rows.length, "لوحات جديدة");
    } catch (err: unknown) {
      alert((err as Error)?.message ?? "تعذّرت مشاركة اللوحات الجديدة");
    } finally {
      setSharingNew(false);
    }
  }

  async function shareTashyeekFile() {
    if (!tashyeekTable) return;
    try {
      // buildSpreadsheetBlob (xlsx → CSV fallback) so the build can't crash
      // on the device WebView — that crash, when buildExcelBlob was outside
      // the try, was why these buttons did nothing.
      const { blob, ext } = buildSpreadsheetBlob(tashyeekTable.rows, "ملف التشييك");
      await shareExcelBlob(blob, `ملف-التشييك.${ext}`, "ملف التشييك");
    } catch (err: any) {
      alert(err?.message ?? "تعذّرت مشاركة الملف");
    }
  }

  async function downloadTashyeekFile() {
    if (!tashyeekTable) return;
    try {
      const { blob, ext } = buildSpreadsheetBlob(tashyeekTable.rows, "ملف التشييك");
      await openExcelBlob(blob, `ملف-التشييك.${ext}`);
    } catch (err: any) {
      alert(err?.message ?? "تعذّر فتح الملف");
    }
  }

  function toggleSet(set: Set<string>, key: string, setter: (s: Set<string>) => void) {
    const next = new Set(set);
    if (next.has(key)) next.delete(key); else next.add(key);
    setter(next);
  }

  // ملحوظة: مطابقة سجلات المجموعة في الفرز اتشالت بطلب المالك (٢٠٢٦-٠٩-١٤) —
  // كانت بتزوّد ويندو في النتيجة وتشتّت المناديب. فرز سجلات المجموعة لسه متاح
  // في صفحته المنفصلة «فرز على سجلات المجموعة».

  /**
   * سجلات **باقي المجموعة** اللي طابقت الإحالة — بتتلمّ جوّه **نفس خانة
   * «نتيجة فرز السجلات»** مش خانة جديدة (التقسيم الزيادة شتّت المناديب قبل كده).
   *
   * المطابقة على السيرفر (`match_group_plates`) والراجع هو **المطابق بس** —
   * فـ١٠٠ ألف سجل مابينزلوش على الموبايل. فشل النداء مايوقفش النتيجة المحلية.
   *
   * الصف بيتبني بنفس مفاتيح شيت السجلات بالظبط (النوع · الحي · GPS · التاريخ ·
   * الحالة · المندوب) فبيتعرض في نفس الأعمدة زي سجلات المندوب نفسه.
   */
  async function groupRecordMatches(
    index: Map<string, { row: Record<string, string>; norm: string }>,
  ): Promise<TashyeekResultRow[]> {
    // استنى بيانات المجموعة لو لسه في الطريق — من غير كده الفرز السريع بيطلع
    // من غير سجلات المجموعة **في صمت**. ⏱️ بحد (`lib/groupRecordsWait.ts`): النت المعلّق كان بيوقّف الفرز دقايق
    // («الفرز مهنج مش بيفرز» — المالك ٢٩ أكتوبر ٢٠٢٦) — وبعد الحد النتيجة بتطلع بالمحلي + رسالة.
    const deadline = Date.now() + GROUP_RECORDS_WAIT_MS;
    if (!(await waitUpTo(teamReadyRef.current, GROUP_RECORDS_WAIT_MS))) { setGroupMissed(true); return []; }
    if (!hasTeamRef.current || recordsLockedNow()) return [];   // 🔒 السجلات مقفولة على العضو
    const norms = [...index.keys()];
    if (norms.length === 0) return [];
    type GroupRow = {
      plate: string; method: string | null; maps_link: string | null;
      checked_at: string; agent_id: string; extra?: Record<string, string> | null;
    };
    const RPC_PAGE = 1000;
    const { rows: raw, late } = await pagesUpTo<GroupRow>(
      (from, signal) => supabase
        .rpc("match_group_plates", { p_norms: norms })
        .range(from, from + RPC_PAGE - 1)
        .abortSignal(signal),
      RPC_PAGE, Math.max(GROUP_MATCH_MIN_MS, deadline - Date.now()));
    if (late) setGroupMissed(true);
    // 👥 «كل المرات»: الإرسال المكرر لنفس التشييك (نفس المندوب والدقيقة والمكان) مرة واحدة — زي سجلاتي على الجهاز.
    const clean = collapseGroupRecordRepeats(raw);
    const out: TashyeekResultRow[] = [];
    for (const g of clean) {
      // سجلاتي أنا متطابقة فوق أصلاً من الشيت المحلي — مانكررهاش.
      if (g.agent_id === myIdRef.current) continue;
      const hit = index.get(normalizePlate(bankPlateToArabic(String(g.plate ?? ""))));
      if (!hit) continue;
      out.push({
        referralRow: hit.row,
        refPlateNorm: hit.norm,
        tashyeekRow: {
          ...recordAreaRow({ row: g.extra ?? {} }),
          "رقم اللوحة": String(g.plate ?? ""),
          "GPS": g.maps_link ?? "",
          "التاريخ": g.checked_at ? fmtCheckDate(g.checked_at) : "",
          "المندوب": groupNamesRef.current[g.agent_id] ?? "",
        },
      });
    }
    return out;
  }

  /**
   * ⏳ السجلات للفرز: بيستنى تحميلها (من الجهاز — ثواني) وبيقرا **آخر نسخة** — مش اللي كانت وقت الدوسة.
   * اتأخّرت أكتر من الحد ⇒ الفرز بيكمّل باللي موجود ورسالة بتظهر للمندوب (بدل الصمت).
   */
  async function recordsForSort(): Promise<{ table: ExcelTable | null; plateCol: string | null }> {
    if (!recordsLoadedRef.current) setWaitingRecords(true);
    const { value: loaded, late } = await awaitRecords(recordsReadyRef.current, () => tashyeekTableRef.current);
    let table = loaded;
    // 🗂️ شيت السجلات (مش ملف اترفع) ⇒ **آخر نسخة**: لو اتصدّرت/اتمسحت لوحات بعد ما الصفحة فتحت بتدخل — من الذاكرة في لحظة
    if (!late && (!table || table === builtRecordsTableRef.current)) {
      try {
        const fresh = (await getRecordsSheet(myNameRef.current)).table;
        if (fresh !== table) { builtRecordsTableRef.current = fresh; applyTashyeekTable(fresh); table = fresh; }
      } catch { /* باللي موجود */ }
    }
    setWaitingRecords(false);
    setRecordsLate(late);
    return { table, plateCol: table ? detectPlateColumn(table.headers, table.rows) : null };
  }

  // ── Full sort ──
  // كل شيتات الإحالة (الأساسية + الإضافية) بتتدمج في فهرس واحد ويتطابقوا على
  // ملف الداتا → نتيجة واحدة مجمّعة.
  async function runFullSort() {
    const hasUploadedData = !!dataTable && !!effectiveDataPlateCol;
    const hasRecordsData = recordsLinked && !!tashyeekTable && !!tashyeekPlateCol;
    if (!(hasUploadedData || hasRecordsData || memberDataReady || teamDataReady || groupFilesReady) || !referralTable || !effectiveReferralPlateCol) return;
    setSorting(true); setGroupMissed(false);
    const sortT0 = Date.now();
    await new Promise<void>((r) => setTimeout(r, 10));
    // ⏳ السجلات خلصت تحميل؟ — الفرز بيستناها وبيقرا آخر نسخة (`recordsForSort`)
    const rec = await recordsForSort();
    const recInData = recordsLinked && !!rec.table && !!rec.plateCol;
    try {
      const refIndex = new Map<string, { row: Record<string, string>; norm: string }>();
      const refEntries = collectReferralEntries(collectRefSources());
      // العدّاد: اللوحات بس — الصف اللي مالوش أرقام (زي صف رؤوس مكرّر جوّه
      // الشيت) مش لوحة ومايقدرش يطابق حاجة، فمايتعدّش.
      setRefPlateCount(new Set(
        refEntries.filter((e) => /[0-9]/.test(e.norm) && /[^0-9]/.test(e.norm)).map((e) => e.norm)
      ).size);
      // ⛔ **تطابق تام بس.** جُرّبت المطابقة التقريبية (خانة واحدة مختلفة) وطلّعت
      //    لوحات من الداتا مش موجودة في الإحالة أصلاً كـ«مطلوبة» — المندوب
      //    يتحرك لعربية غلط. الضرر أكبر من النفع، فاتشالت بأمر المالك
      //    (٢٠٢٦-٠٩-١٣). `lib/fuzzyPlateIndex.ts` متسابة لو اتعملت يوم كقسم
      //    منفصل «للمراجعة» مش كنتيجة مطلوبة.
      const pushMatch = (dataRow: Record<string, string>, n: string, dataIdx: number, srcIdx: number, srcLabel?: string, sheet?: string) => {
        const hit = refIndex.get(n);
        if (hit) matches.push({ referralRow: hit.row, dataRow, status: "exact", refPlateNorm: hit.norm, dataIdx, srcIdx, srcLabel, ...(sheet ? { sheet } : {}) });
      };
      // ⛔ **تطابق تام بس.** كان بيتحقن هنا مفتاح إضافي بالحروف معكوسة لكل
      //    إحالة إنجليزية — تخمين تاني بعد التحويل الأساسي. والنتيجة كانت
      //    بتتوسم `status: "exact"` وهي مش تام: عربية مختلفة فعلاً بحروف مرآة
      //    كانت بتطلع «مطلوبة» والمندوب يروح لها. اتشال بقرار المالك.
      //    (تحويل التخطيط اللاتيني الحقيقي لسه شغّال جوّه bankPlateToArabic.)
      for (const e of refEntries) {
        if (!refIndex.has(e.norm)) refIndex.set(e.norm, { row: e.row, norm: e.norm });
      }
      const matches: MatchResult[] = [];
      const CHUNK = 16000;
      // 📑 ترتيب ورقات كل ملف داتا زي ما المندوب رتّبها في المنتقي (الأول فوق).
      const sheetOrderBySrc = new Map<number, string[]>();
      if (dataStreamed && selectedDataSheetFilter && selectedDataSheetFilter.size > 1) {
        sheetOrderBySrc.set(0, [...selectedDataSheetFilter]);
      }
      // نلف على كل ملفات الداتا (الأساسي + الإضافية) — كل واحد بعمود لوحته.
      // dataBase = بداية الفهرس العام للملف الحالي (نفس ترتيب collectDataSources)
      // عشان dataIdx يطابق الترتيب المستخدم في نافذة «موقعها».
      let dataBase = 0;
      // الداتا الكبيرة (streamed): نلفّ عليها من القاعدة على الجهاز على دفعات
      // بدل الذاكرة — نفس منطق المطابقة بالظبط، بس مصدر الصفوف مختلف.
      if (dataStreamed && dataStreamMeta) {
        let gj = 0;
        await iterateRows(async (batch, _base, sheet) => {
          const pc = (sheet && sheetPlateColMap.get(sheet)) || dataStreamMeta.plateCol;
          for (const dataRow of batch) {
            const idx = gj++;
            const n = normalizePlate(bankPlateToArabic(String(dataRow[pc] ?? "")));
            if (!n) continue;
            pushMatch(dataRow, n, idx, 0, undefined, sheet);
          }
          await new Promise<void>((r) => setTimeout(r, 0));
        }, { slot: "data", sheets: selectedDataSheetFilter });
        dataBase = gj;
      }
      // ملفات الداتا في الذاكرة: الأساسي (لو مش streamed) + الإضافية. في وضع streamed
      // نتخطّى الأساسي (لأنه عيّنة فقط) ونطابق الإضافية بس.
      // srcBase: في وضع streamed الملف الأول اتطابق فوق (srcIdx=0) فالباقي يبدأ من ١.
      const srcBase = dataStreamed ? 1 : 0;
      const memSources = dataStreamed ? collectDataSources(rec).slice(1) : collectDataSources(rec);
      for (let si = 0; si < memSources.length; si++) {
        const src = memSources[si];
        const pc = src.plateCol;
        // ملف داتا إضافي كبير (streamed): اقرا من الجهاز على دفعات — نفس المطابقة.
        if (src.slot) {
          let gj = 0;
          if (src.sheets && src.sheets.size > 1) sheetOrderBySrc.set(srcBase + si, [...src.sheets]);
          await iterateRows(async (batch, _b, sheet) => {
            for (const dataRow of batch) {
              const idx = dataBase + gj; gj++;
              const n = normalizePlate(bankPlateToArabic(String(dataRow[pc] ?? "")));
              if (!n) continue;
              pushMatch(dataRow, n, idx, srcBase + si, undefined, sheet);
            }
            await new Promise<void>((r) => setTimeout(r, 0));
          }, { slot: src.slot, sheets: src.sheets ?? undefined });
          dataBase += gj;
          continue;
        }
        const rows = src.rows;
        for (let i = 0; i < rows.length; i += CHUNK) {
          const end = Math.min(i + CHUNK, rows.length);
          for (let j = i; j < end; j++) {
            const dataRow = rows[j];
            const n = normalizePlate(bankPlateToArabic(String(dataRow[pc] ?? "")));
            if (!n) continue;
            pushMatch(dataRow, n, dataBase + j, srcBase + si);
          }
          if (end < rows.length) await new Promise<void>((r) => setTimeout(r, 0));
        }
        dataBase += rows.length;
      }
      {
        const byOrder = orderRunsBySheet(matches, (m) => m.srcIdx ?? 0, (g) => sheetOrderBySrc.get(g));
        for (let k = 0; k < byOrder.length; k++) matches[k] = byOrder[k];
      }
      let finalTashyeek: TashyeekResultRow[] | null = null;
      // لو السجلات مربوطة كخانة داتا، بتظهر في نتيجة الداتا فوق — فمانعملش قسم
      // «فرز السجلات» المنفصل عشان ماتتكررش نفس السيارات مرتين.
      if (!recInData && rec.table && rec.plateCol) {
        const tashyeekMatches: TashyeekResultRow[] = [];
        for (const row of rec.table.rows) {
          const n = normalizePlate(bankPlateToArabic(String(row[rec.plateCol] ?? "")));
          if (!n) continue;
          const hit = refIndex.get(n);
          if (hit) tashyeekMatches.push({ tashyeekRow: row, referralRow: hit.row, refPlateNorm: n });
        }
        finalTashyeek = tashyeekMatches;
      }
      // سجلات باقي المجموعة — في **نفس الخانة**، بعد سجلات المندوب.
      const groupRows = await groupRecordMatches(refIndex);
      if (groupRows.length) finalTashyeek = [...(finalTashyeek ?? []), ...groupRows];
      finalTashyeek = groupTashyeekByPlate(finalTashyeek);
      // 🆕 النتيجة بتتحفظ لتاب «الكلي»، وبتنزل على الشاشة بس لو المندوب لسه عليه (مش في «الجديد»).
      const onScreen = resultBelongsOnScreen("full", sortModeRef.current);
      if (onScreen) {
        setTashyeekResults(finalTashyeek);
        setResults(matches); setSorted(true); setNearestActive(false); setVisibleByWin({}); setSelectedByWin({});
      }
      persistSortResults(matches, finalTashyeek, "full", 0, new Date().toISOString(), { activate: onScreen });
      // 🧭 سجل شغل الأعضاء — المسئول بيشوف إمتى فرز وطلع كام (lib/agentEvents.ts)
      logAgentEvent("sort", { mode: "full", results: matches.length, records: finalTashyeek?.length ?? 0 });
      void recordSortHistory(matches); // سجل السيارات (مايعوّقش عرض النتيجة)
    } catch (err) { console.error(err); }
    finally { setSorting(false); if (diagActive()) diagNote("sort-done", { mode: "full", ms: Date.now() - sortT0 }); }
  }

  // ── New sort ──
  // اللوحات الجديدة = لوحات الإحالة (كل الشيتات) غير الموجودة في ملف التشييك،
  // وبعدين بتتطابق على ملف الداتا وعلى شيت السجلات → الجديد بس في النتيجة.
  async function runNewSort() {
    if ((!dataTable && !memberDataReady && !teamDataReady && !groupFilesReady) || !referralTable || !checkTable || (!effectiveDataPlateCol && !memberDataReady && !teamDataReady && !groupFilesReady) || !effectiveReferralPlateCol || !effectiveCheckPlateCol) return;
    setSorting(true); setGroupMissed(false);
    const sortT0 = Date.now();
    await new Promise<void>((r) => setTimeout(r, 10));
    // ⏳ السجلات خلصت تحميل؟ — الفرز بيستناها وبيقرا آخر نسخة (`recordsForSort`)
    const rec = await recordsForSort();
    const recInData = recordsLinked && !!rec.table && !!rec.plateCol;
    try {
      // ملفات التشييك الإضافية (زر «+» في صفحة التشييك) بتتحسب زي الأساسي —
      // وإلا إحالة المندوب رافعها كملف تشييك إضافي تفضل تطلع «جديدة» كل مرة.
      const checkSources = await loadAllCheckSources();
      const checkSet = combinedCheckPlates(checkSources);
      for (const row of checkTable.rows) {
        const n = normalizePlate(bankPlateToArabic(String(row[effectiveCheckPlateCol] ?? "")));
        if (!n) continue;
        checkSet.add(n);
      }
      // كل شيتات الإحالة مدموجة، ناقص اللي موجود في التشييك = الجديد.
      const split = splitReferralByCheck(collectReferralEntries(collectRefSources()), checkSet);
      const newEntries = split.fresh;
      const stats: NewStats = { total: split.total, inCheck: split.inCheck };
      // Track each data row's original position so results can be ordered the
      // same way as the data file (not the referral file) — cars at the same
      // location sit adjacent in the data file, so this keeps them grouped.
      const matches: (MatchResult & { dataIdx: number })[] = [];
      // (أ) الداتا الكبيرة (streamed): مرور واحد على الدفعات من القرص، وكل صف
      // بنطابقه على خريطة اللوحات الجديدة (في الذاكرة، صغيرة) — بدل ما نبني فهرس
      // ٧٤٠ ألف صف في الذاكرة، وبدل بحث لكل لوحة (بطيء).
      // عدد صفوف الداتا الكبيرة اللي **فعلاً** اتلفّ عليها (الورقات المختارة بس في
      // ملف متعدد الورقات) — يبقى أساس dataIdx لملفات الذاكرة اللي بعدها.
      const srcBase = dataStreamed ? 1 : 0;
      const memSources = dataStreamed ? collectDataSources(rec).slice(1) : collectDataSources(rec);
      // فهرس اللوحات الجديدة (صغير) — نبنيه لو فيه أي مصدر داتا كبير (streamed،
      // أساسي أو إضافي) عشان نطابق كل صف من القرص عليه بدل بناء فهرس ملايين الصفوف.
      const anyStreamed = (dataStreamed && dataStreamMeta) || memSources.some((s) => s.slot);
      const newIndex = new Map<string, { row: Record<string, string>; norm: string }>();
      if (anyStreamed) {
        // تام فقط — بلا مفتاح «حروف معكوسة» (نفس سبب الفرز الكلي).
        for (const e of newEntries) {
          if (!newIndex.has(e.norm)) newIndex.set(e.norm, { row: e.row, norm: e.norm });
        }
      }
      // ⛔ تطابق تام بس — نفس سبب الفرز الكلي فوق.
      const pushNew = (dataRow: Record<string, string>, n: string, dataIdx: number, srcIdx: number, srcLabel?: string, sheet?: string) => {
        const hit = newIndex.get(n);
        if (hit) matches.push({ referralRow: hit.row, dataRow, status: "exact", dataIdx, refPlateNorm: hit.norm, srcIdx, srcLabel, ...(sheet ? { sheet } : {}) });
      };
      // gIdx = فهرس عام متتابع عبر كل مصادر الداتا (أساسي + إضافي) بالترتيب — عشان
      // dataIdx يفضل مطابق لترتيب الملفات بعد الفرز النهائي.
      let gIdx = 0;
      // 📑 ترتيب ورقات كل ملف داتا زي ما المندوب رتّبها في المنتقي (الأول فوق).
      const sheetOrderBySrc = new Map<number, string[]>();
      if (dataStreamed && selectedDataSheetFilter && selectedDataSheetFilter.size > 1) {
        sheetOrderBySrc.set(0, [...selectedDataSheetFilter]);
      }
      // (أ) الداتا الأساسية الكبيرة (streamed): مرور واحد على الدفعات من القرص.
      if (dataStreamed && dataStreamMeta) {
        await iterateRows(async (batch, _base, sheet) => {
          const pc = (sheet && sheetPlateColMap.get(sheet)) || dataStreamMeta.plateCol;
          for (const dataRow of batch) {
            const idx = gIdx++;
            const n = normalizePlate(bankPlateToArabic(String(dataRow[pc] ?? "")));
            if (!n) continue;
            pushNew(dataRow, n, idx, 0, undefined, sheet);
          }
          await new Promise<void>((r) => setTimeout(r, 0));
        }, { slot: "data", sheets: selectedDataSheetFilter });
      }
      // (ب) ملفات الداتا الإضافية بالترتيب: الكبيرة تُقرا من الجهاز على دفعات
      // (وتطابق على فهرس الجديد مباشرة)، والصغيرة عبر فهرس صغير في الذاكرة.
      if (memSources.length) {
        const dataIndex = new Map<string, Array<{ row: Record<string, string>; dataIdx: number; srcIdx: number; srcLabel?: string }>>();
        for (let si = 0; si < memSources.length; si++) {
          const src = memSources[si];
          const pc = src.plateCol;
          if (src.slot) {
            if (src.sheets && src.sheets.size > 1) sheetOrderBySrc.set(srcBase + si, [...src.sheets]);
            await iterateRows(async (batch, _b, sheet) => {
              for (const dataRow of batch) {
                const idx = gIdx++;
                const n = normalizePlate(bankPlateToArabic(String(dataRow[pc] ?? "")));
                if (!n) continue;
                pushNew(dataRow, n, idx, srcBase + si, undefined, sheet);
              }
              await new Promise<void>((r) => setTimeout(r, 0));
            }, { slot: src.slot, sheets: src.sheets ?? undefined });
            continue;
          }
          for (const row of src.rows) {
            const idx = gIdx++;
            const n = normalizePlate(bankPlateToArabic(String(row[pc] ?? "")));
            if (!n) continue;
            const entry = { row, dataIdx: idx, srcIdx: srcBase + si };
            const arr = dataIndex.get(n);
            if (arr) arr.push(entry); else dataIndex.set(n, [entry]);
          }
        }
        for (const e of newEntries) {
          const dataRows = dataIndex.get(e.norm);   // تام فقط

          if (dataRows) {
            for (const { row: dataRow, dataIdx, srcIdx, srcLabel } of dataRows) {
              matches.push({ referralRow: e.row, dataRow, status: "exact", dataIdx, refPlateNorm: e.norm, srcIdx, srcLabel });
            }
          }
        }
      }
      matches.sort((a, b) => a.dataIdx - b.dataIdx);
      {
        const byOrder = orderRunsBySheet(matches, (m) => m.srcIdx ?? 0, (g) => sheetOrderBySrc.get(g));
        for (let k = 0; k < byOrder.length; k++) matches[k] = byOrder[k];
      }
      // شيت السجلات (الميداني): طابق اللوحات الجديدة عليه كمان.
      let finalTashyeek: TashyeekResultRow[] | null = null;
      // مربوطة كداتا → بتظهر فوق في نتيجة الداتا، فمافيش قسم سجلات منفصل (منع التكرار).
      if (!recInData && rec.table && rec.plateCol) {
        const tashyeekRefIndex = new Map<string, Record<string, string>>();
        for (const e of newEntries) {   // تام فقط
          if (!tashyeekRefIndex.has(e.norm)) tashyeekRefIndex.set(e.norm, e.row);
        }
        const tashyeekMatches: TashyeekResultRow[] = [];
        for (const row of rec.table.rows) {
          const n = normalizePlate(bankPlateToArabic(String(row[rec.plateCol] ?? "")));
          if (!n) continue;
          const refRow = tashyeekRefIndex.get(n);
          if (refRow) tashyeekMatches.push({ tashyeekRow: row, referralRow: refRow, refPlateNorm: n });
        }
        finalTashyeek = tashyeekMatches;
      }
      // سجلات باقي المجموعة — نفس الخانة زي الفرز الكلي.
      {
        const gIndex = new Map<string, { row: Record<string, string>; norm: string }>();
        for (const e of newEntries) if (!gIndex.has(e.norm)) gIndex.set(e.norm, { row: e.row, norm: e.norm });
        const groupRows = await groupRecordMatches(gIndex);
        if (groupRows.length) finalTashyeek = [...(finalTashyeek ?? []), ...groupRows];
      }
      finalTashyeek = groupTashyeekByPlate(finalTashyeek);
      // 🆕 النتيجة بتتحفظ لتاب «الجديد» (مع بصمة ملف التشييك اللي اتحسبت عليه)، وبتنزل على الشاشة بس لو المندوب لسه عليه.
      const onScreen = resultBelongsOnScreen("new", sortModeRef.current);
      if (onScreen) {
        setNewPlatesCount(newEntries.length);
        setNewStats(stats);
        setTashyeekResults(finalTashyeek);
        setResults(matches); setSorted(true); setNearestActive(false); setVisibleByWin({}); setSelectedByWin({});
      }
      persistSortResults(matches, finalTashyeek, "new", newEntries.length, new Date().toISOString(),
        { checkSig: checkSourcesSignature(checkSources), newStats: stats, activate: onScreen });
      // ملف التشييك اتغيّر والفرز شغّال (مزامنة المجموعة مثلاً) ⇒ النتيجة دي اتحسبت على القديم فماتفضلش.
      void dropStaleNewCache();
      logAgentEvent("sort", { mode: "new", results: matches.length, records: finalTashyeek?.length ?? 0, newPlates: newEntries.length });
      void recordSortHistory(matches); // سجل السيارات (مايعوّقش عرض النتيجة)
    } catch (err) { console.error(err); }
    finally { setSorting(false); if (diagActive()) diagNote("sort-done", { mode: "new", ms: Date.now() - sortT0 }); }
  }

  function handleSort() {
    if (diagActive()) diagNote("sort-run", { mode: sortMode, ...sortSizes() });
    playSortBeep();   // تأكيد صوتي إن الفرز بدأ (الفرز الكبير بياخد ثواني)
    setResults(null); setSorted(false); setTashyeekResults(null);
    wipeSortResults(sortMode); // امسح كاش الوضع الحالي بس — الوضع التاني يفضل بنتايجه
    // فرز أرقام الشاص المسجّلة (شيت الشاص) على عمود الشاص في الإحالة — نفس الزر
    // (جديد/كلي). النتيجة تظهر في نافذة «مطلوب من أرقام الشاص».
    const refSheets: { headers: string[]; rows: Record<string, string>[] }[] = [];
    if (referralTable) refSheets.push({ headers: referralTable.headers, rows: referralTable.rows });
    for (const er of extraReferrals) if (er.table) refSheets.push({ headers: er.table.headers, rows: er.table.rows });
    const chMatches = matchChassisRecordsAgainstReferrals(getChassisRecords(), refSheets);
    chassisSortCache = chMatches;
    setChassisResults(chMatches);
    loadRecSummary();
    if (sortMode === "new") runNewSort(); else runFullSort();
  }

  // التبديل بين «فرز جديد» و«فرز كلي» — بيحفظ نتايج كل وضع لوحده ويسترجع
  // نتايج الوضع اللي رحتله (لو عملت فيه فرز قبل كده)، بدل ما يمسح.
  function switchMode(target: "new" | "full") {
    // 🆕 وهو بيفرز التبديل مقفول — وإلا نتيجة الفرز الشغّال كانت بتنزل في التاب التاني («الجديد زي الكلي»).
    if (target === sortMode || sorting) return;
    setSortMode(target);
    sortModeRef.current = target;
    sortActiveMode = target;
    persistSortCache();
    const c = sortCacheByMode[target];
    setSelectedByWin({});
    setVisibleByWin({});
    if (c && c.results.length > 0) {
      setResults(c.results);
      setTashyeekResults(c.tashyeekResults);
      setNewPlatesCount(c.newPlatesCount);
      setNewStats(c.newStats ?? null);
      setSorted(true);
    } else {
      setResults(null); setTashyeekResults(null); setSorted(false);
    }
    // 🆕 رجع لـ«الجديد» بعد ما غيّر ملف التشييك ⇒ النتيجة القديمة ماتتعرضش.
    if (target === "new") void dropStaleNewCache();
  }

  /**
   * 🆕 نتيجة «الجديد» المحفوظة اتحسبت على ملف تشييك غير الحالي (المندوب غيّره في «التشييك» أو ضاف ملف إضافي) ⇒ تتشال،
   * ولو المندوب على تاب «الجديد» الشاشة بتفضى لحد ما يفرز تاني. «الكلي» مالوش دعوة بالتشييك فمابيتلمسش.
   */
  async function dropStaleNewCache() {
    const c = sortCacheByMode.new;
    if (!c) return;
    const sig = checkSourcesSignature(await loadAllCheckSources().catch(() => []));
    if (isNewCacheFresh(c.checkSig, sig) || sortCacheByMode.new !== c) return;
    sortCacheByMode.new = null;
    persistSortCache();
    if (sortModeRef.current === "new") {
      setResults(null); setTashyeekResults(null); setSorted(false); setNewStats(null);
    }
  }

  // ── GPS ──
  async function handleNearest() {
    setLocating(true);
    try {
      // 🔴 كان بينده `navigator.geolocation` **مباشرةً** — وده على آيفون بيطلّع
      //    رسالة إذن الموقع **للموقع الإلكتروني** جوّه التطبيق، رغم إن التطبيق
      //    نفسه واخد الإذن. `gpsService` بيستعمل الواجهة الأصلية على الجهاز
      //    وبيرجع للويب في المتصفّح بس.
      const fx = await gpsService.pinCurrentLocation();
      setUserLoc({ lat: fx.lat, lng: fx.lng });
      setNearestActive(true);
    } catch { alert("تعذّر الوصول للموقع. تحقق من إذن الـ GPS."); }
    finally { setLocating(false); }
  }

  // ── Row helpers ──
  // يقرا قيمة عمود نتيجة من الصف — بيجرّب كل الأعمدة المرشّحة (sourceCols عبر كل
  // المحافظ) بالتتابع ويرجّع أول قيمة موجودة. كده اللوحة الجاية من أي محفظة
  // بتطلّع نوعها/ماركتها حتى لو المحافظ بأسماء أعمدة مختلفة.
  function cellValue(
    row: Record<string, string> | undefined,
    col: { sourceCol: string; sourceCols?: string[]; dupCols?: string[] },
  ): string {
    const cols = col.sourceCols && col.sourceCols.length ? col.sourceCols : [col.sourceCol];
    for (const c of cols) {
      // 📝 «نوع السيارة » = «نوع السيارة» (ملفين داتا كل واحد بشكل ⇒ نفس العمود — `rowCell`)
      const v = rowCell(row, c).trim();
      // أعمدة مكررة الاسم في نفس المحفظة («نوع المركبة» و«نوع المركبة_1» =
      // الماركة والطراز) بتتدمج في خانة واحدة: «تويوتا لاندكروزر».
      if (v) return col.dupCols?.length ? joinDupValues(row, { sourceCol: c, dupCols: col.dupCols }) : v;
    }
    // القيمة الأساسية فاضية بس التوأم فيه قيمة
    return col.dupCols?.length ? joinDupValues(row, { sourceCol: col.sourceCol, dupCols: col.dupCols }) : "";
  }

  /**
   * 📅 **خلية صف السجلات** — مصدر واحد للعرض والمشاركة والواتساب والصورة.
   *
   * العمود بيتقرا من مصدره الأساسي وبعدين من التاني. وعمود **التاريخ** له
   * احتياطي زيادة: `recordDateOf` بتلاقي وقت التشييك في الصف مهما كان اسم
   * العمود — لأن شيت السجلات بيحمل أعمدة ملف التشييك الأصلي كمان، فممكن يكون
   * فيه عمود تاريخ تاني **فاضي** ياخد الخانة ويطلّع النتيجة بلا تاريخ.
   */
  function tashCellValue(r: TashyeekResultRow, c: MergedResultColumn): string {
    const v = c.source === "referral"
      ? (cellValue(r.referralRow, c) || cellValue(r.tashyeekRow, c))
      : (cellValue(r.tashyeekRow, c) || cellValue(r.referralRow, c));
    if (v) return v;
    return c.key === "date" ? recordDateOf(r.tashyeekRow) : "";
  }

  function plateForRow(r: MatchResult): string {
    const ref = bankPlateToArabic(String(r.referralRow[effectiveReferralPlateCol ?? ""] ?? ""));
    const data = bankPlateToArabic(String(r.dataRow?.[effectiveDataPlateCol ?? ""] ?? ""));
    return ref || data;
  }

  /** مفتاح اللوحة لصف نتيجة الداتا (زي اللي التلوين بيستخدمه). */
  function dataRowKey(r: MatchResult): string {
    return r.refPlateNorm ?? normalizePlate(bankPlateToArabic(String(r.referralRow[effectiveReferralPlateCol ?? ""] ?? "")));
  }

  /**
   * مفتاح اللوحة لصف نتيجة السجلات — المفتاح اللي اتطابق بيه وقت الفرز (`lib/dupColors.ts` → `recordRowKey`).
   * 🔴 كان من عمود لوحة **ملف الإحالة الأساسي**، فالعربية اللي جاية من ملف إحالة تاني مفتاحها فاضي ومابتتلوّنش
   *    (المالك ١٤ أكتوبر ٢٠٢٦: «مكرر مش بيتلون»).
   */
  function tashRowKey(r: TashyeekResultRow): string {
    return recordRowKey(r);
  }

  /**
   * ألوان صفوف المشاركة — **محسوبة على النافذتين مع بعض**.
   *
   * المشاركة بتحط نتيجة الداتا ونتيجة السجلات في نفس الإكسيل، فاللوحة اللي
   * ظهرت في الاتنين لازم تتلوّن — دي أهم حالة للمندوب وكانت بتفوت بلا لون
   * لأن صفوف السجلات كانت بتاخد null.
   */
  function shareRowColors(src: MatchResult[], tash: TashyeekResultRow[]): (string | null)[] {
    const dataKeys = src.map(dataRowKey);
    const tashKeys = tash.map(tashRowKey);
    const map = combinedDupColorMap([dataKeys, tashKeys], DUPE_COLORS.length);
    const hex = (k: string) => {
      const i = map.get(k);
      return i !== undefined ? DUPE_COLORS[i].hex : null;
    };
    return [...dataKeys.map(hex), ...tashKeys.map(hex)];
  }

  function shareSubtitle(): string {
    const now = new Date();
    const p2 = (n: number) => String(n).padStart(2, "0");
    let hh = now.getHours();
    const ampm = hh < 12 ? "ص" : "م";
    hh = hh % 12 || 12;
    return `تاريخ ووقت الإرسال: ${p2(now.getDate())}/${p2(now.getMonth() + 1)}/${now.getFullYear()} - ${p2(hh)}:${p2(now.getMinutes())} ${ampm}`;
  }

  // ── مصدر واحد لكل المشاركة (صورة + إكسيل) = **نفس أعمدة العرض بالظبط** ─────────
  // buildRowObject/buildTashyeekRowObj بيستخدموا allResultCols/tashyeekResultCols
  // (نفس اللي المندوب شايفه)، فأي عمود قدامه — سنة الصنع، عمود إضافي اختاره — بيطلع
  // في المشاركة. buildColoredSortExcel بياخد أعمدة أول صف بس، فبنبني اتحاد الأعمدة
  // («الحالة» آخراً) ونوحّد كل صف عليه عشان مفيش عمود بيضيع لما نخلط نافذتين.
  function buildDisplayShareObjects(src: MatchResult[], tash: TashyeekResultRow[]): { columns: string[]; rowObjects: Record<string, unknown>[] } {
    const dataObjs = src.map((r) => {
      const o = buildRowObject(r);
      const g = rawGpsOf(r);                 // GPS كرابط خريطة شغّال (مش إحداثيات خام)
      // 🔴 كان `if ("GPS" in o && g)` — يعني الرابط مايتحطّش إلا لو العمود اسمه
      //    **«GPS» بالحرف**. وملف الداتا ممكن يسمّيه «الموقع» أو «جي بي اس»
      //    (`lib/sortingCols.ts` عارفة التلاتة)، وساعتها الشرط بيفشل والإكسيل
      //    بيطلع بلا رابط خريطة. الشرط اتشال — الرابط بيتحط طول ما هو موجود.
      if (g) o["GPS"] = g;
      return o;
    });
    const tashObjs = tash.map((r) => {
      // «المسافة» لصفوف السجلات لما «الأقرب» شغّال — زي مشاركة نافذة السجلات القديمة
      const o = buildTashyeekRowObj(r, nearestActive ? tashDistByRow.get(r) : undefined);
      const g = rawGpsOfTashyeek(r);
      // 🔴 كان `if ("GPS" in o && g)` — يعني الموقع مايتحطّش إلا لو العمود موجود
      //    أصلاً في أعمدة العرض. وشيت التشييك غالباً مافيهوش عمود موقع، فصفوف
      //    السجلات كانت بتطلع في الإكسيل **بلا موقع** بينما صفوف الداتا موقعها
      //    طالع. الشرط اتشال — الرابط بيتحط طول ما هو موجود.
      if (g) o["GPS"] = g;
      return o;
    });
    // **الوضع المخصّص**: المندوب رتّب أعمدته بإيده ⇒ المشاركة تطلع بترتيبه
    // بالظبط زي الشاشة. صفوف المشاركة متبنية أصلاً بترتيب العرض، فبناخده زي ما
    // هو. (قبل كده كانت بتعدّي على الترتيب الثابت، فالمندوب يرتّب على التليفون
    // وياخد إكسيل/صورة بترتيب تاني.)
    //
    // **الوضع الأساسي**: الترتيب الثابت المتّفق عليه — كل معنى في عمود واحد
    // (الطراز/النوع → «نوع السيارة»، العنوان/الحي → «الحي-الشارع»…) والفاضي
    // بيتشال. قبله كانت اتحاد مفاتيح الصفوف فبتطلع «الماركة» و«العنوان» مرتين.
    const all = [...dataObjs, ...tashObjs];
    const { columns, rows: rowObjects } = orderMode === "custom"
      ? buildDisplayRows(all)
      : buildExportRows(all);
    return { columns, rowObjects };
  }

  // صورة الفرز كجدول = نفس أعمدة العرض، **بدون عمود GPS** (الصورة مش بتحمل رابط
  // قابل للنقر — بيبقى URL طويل يبوّظ الجدول). اللوحات المكررة كل مجموعة بلون واحد.
  function buildSortImageTable(src: MatchResult[] = displayResults, tash: TashyeekResultRow[] = []): { columns: string[]; rows: string[][]; subtitle?: string; rowColors?: (string | null)[]; rowGroups?: (string | null)[] } {
    const { columns, rowObjects } = buildDisplayShareObjects(src, tash);
    const imgCols = columns.filter((c) => c !== "GPS");
    const rows = rowObjects.map((o) => imgCols.map((c) => String(o[c] ?? "")));
    const rowColors = shareRowColors(src, tash);
    // 🎨 مجموعة كل صف مكرر — الصورة «grid» بتلوّن منها جوّه كل صورة (٢٠ لون، ماتتكررش في نفس الصورة)
    return { columns: imgCols, rows, subtitle: shareSubtitle(), rowColors, rowGroups: shareRowGroups(src, tash) };
  }

  /** مفتاح مجموعة المكرر لكل صف مشاركة (نفس ترتيب `shareRowColors` ونفس المفاتيح) — null لو مش مكرر. */
  function shareRowGroups(src: MatchResult[], tash: TashyeekResultRow[]): (string | null)[] {
    const keys = [...src.map(dataRowKey), ...tash.map(tashRowKey)];
    const map = combinedDupColorMap([src.map(dataRowKey), tash.map(tashRowKey)], DUPE_COLORS.length);
    return keys.map((k) => (map.has(k) ? k : null));
  }

  function buildRowObject(r: MatchResult): Record<string, unknown> {
    // نفس الـ٨ أعمدة الثابتة اللي في العرض (resultCols) — عشان الإكسيل/واتساب
    // يطلّعوا بنفس الترتيب والمحتوى بالظبط.
    const row: Record<string, unknown> = { "رقم اللوحة": plateForRow(r) };
    for (const rc of allResultCols) {
      row[rc.label] = cellValue(rc.source === "data" ? r.dataRow : r.referralRow, rc);
    }
    // #5 — عمود «المسافة» يظهر في المشاركة كمان لما «الأقرب» مفعّل.
    if (nearestActive && "_dist" in r) {
      const d = (r as { _dist: number })._dist;
      if (Number.isFinite(d)) row["المسافة"] = formatDistanceKm(d);
    }
    // عمود «الحالة» اتشال (بطلب المالك): كان بيتكتب «مطلوبة» في **كل صف** —
    // معلومة صفر بتاخد عرض من الجدول والصورة.
    return row;
  }

  function buildPasteRowObject(p: { converted: string; row: Record<string, string>; _dist?: number }): Record<string, unknown> {
    const obj: Record<string, unknown> = { "رقم اللوحة": p.converted };
    for (const col of pasteShownCols) obj[col] = p.row[col] ?? "";
    if (nearestActive && p._dist != null && Number.isFinite(p._dist)) obj["المسافة"] = formatDistanceKm(p._dist);
    return obj;
  }

  /**
   * 📋 مشاركة نتيجة اللصق (إكسيل/صورة): نفس أعمدة النافذة الظاهرة + «نوع السيارة»
   * و«الملاحظات» دايماً، والعمود الفاضي بيتشال، و**كل لوحة مكررة بلون** زي الفرز
   * الكلي والجديد (طلب المالك ١ أكتوبر ٢٠٢٦ — كانت بتطلع من غير ألوان خالص).
   */
  function pasteShareOf(objs: Record<string, unknown>[], plates: string[]) {
    const { columns, rows } = buildDisplayRows(objs);
    const map = combinedDupColorMap([plates], DUPE_COLORS.length);
    const rowColors = plates.map((k) => {
      const i = map.get(k);
      return i !== undefined ? DUPE_COLORS[i].hex : null;
    });
    return { columns, rows, rowColors };
  }
  function pasteShareImage(sh: ReturnType<typeof pasteShareOf>) {
    // الصورة من غير أعمدة الروابط — زي صورة الفرز (الرابط مالوش لازمة في صورة)
    const imgCols = sh.columns.filter((c) => !sh.rows.some((o) => gpsCellToLink(String(o[c] ?? ""))));
    return {
      columns: imgCols,
      rows: sh.rows.map((o) => imgCols.map((c) => String(o[c] ?? ""))),
      subtitle: shareSubtitle(),
      rowColors: sh.rowColors,
    };
  }
  const pasteKeyOf = (converted: string) => normalizePlate(bankPlateToArabic(converted));
  /**
   * 📤 مشاركة اللصق المجمّعة (الداتا + السجلات): **أعمدة موحّدة بالمعنى** — النوع/الحي
   * والشارع/… كل معنى في عمود واحد، فاللوحات تحت بعض وكل عمود تحته بيانات الاتنين
   * حتى لو اسم العمود مختلف في الداتا والسجلات. والمكرر ملوّن عبر الاتنين.
   */
  function pasteAllShareOf() {
    const dataKeys = displayPaste.map((p) => pasteKeyOf(p.converted));
    const recKeys = pasteRecordResults.map((p) => pasteKeyOf(p.converted));
    const { columns, rows } = buildExportRows([
      ...displayPaste.map((p) => buildPasteRowObject(p)),
      ...pasteRecordResults.map((p) => buildPasteRecordRowObject(p)),
    ]);
    const map = combinedDupColorMap([dataKeys, recKeys], DUPE_COLORS.length);
    const rowColors = [...dataKeys, ...recKeys].map((k) => {
      const i = map.get(k);
      return i !== undefined ? DUPE_COLORS[i].hex : null;
    });
    return { columns, rows, rowColors };
  }

  function buildPasteRecordRowObject(p: { converted: string; row: Record<string, string> }): Record<string, unknown> {
    const obj: Record<string, unknown> = { "رقم اللوحة": p.converted };
    for (const col of pasteRecordShownCols) obj[col] = p.row[col] ?? "";
    return obj;
  }

  // ── نافذة المطلوبين (شيت التشييك) — helpers ──
  function buildTashyeekRowObj(r: TashyeekResultRow, dist?: number): Record<string, unknown> {
    const plate = r.tashyeekRow[tashyeekPlateCol ?? "رقم اللوحة"] ?? "";
    const obj: Record<string, unknown> = { "رقم اللوحة": plate };
    // نفس أعمدة العرض وبنفس الترتيب — عشان الواتساب والإكسيل والصورة يطلعوا
    // زي اللي المندوب شايفه في النافذة بالظبط.
    for (const c of orderedTashyeekCols) obj[c.label] = tashCellValue(r, c);
    // 📅 تاريخ التسجيل بيتحط دايماً لو موجود — حتى لو المندوب مخفي العمود من
    //    الترتيب المخصّص، المشاركة لازم تبان فيها متى اتشيّكت العربية.
    if (!String(obj[RECORD_DATE_LABEL] ?? "").trim()) {
      const d = recordDateOf(r.tashyeekRow);
      if (d) obj[RECORD_DATE_LABEL] = d;
    }
    if (nearestActive && dist != null && Number.isFinite(dist)) obj["المسافة"] = formatDistanceKm(dist);
    return obj;
  }
  /**
   * 📍 صف السجلات **للمشاركة/التصدير** = نفس أعمدة العرض + **عمود GPS**.
   *
   * 🔴 `buildTashyeekRowObj` بيبني الأعمدة من `orderedTashyeekCols` بس — وأعمدة
   * شيت التشييك مافيهاش بالضرورة عمود موقع، فالإكسيل المشترك كان بيطلع
   * **من غير موقع السيارة خالص** لصفوف السجلات (بلاغ المالك ٢٤ سبتمبر ٢٠٢٦)
   * بينما صفوف الداتا موقعها طالع عادي.
   *
   * والحل كان موجود ومستعمل في مشاركة الواتساب بس: `rawGpsOfTashyeek` بتحلّ
   * الرابط من عمود الموقع في شيت التشييك، وإلا من أي عمود خريطة في الصف،
   * وإلا من صف الإحالة.
   *
   * ⚠️ **مابنحطّش المفتاح لو مفيش رابط** — عمود فاضي في الإكسيل أوحش من عمود
   *    مش موجود، وبيزحزح باقي الأعمدة على الموبايل.
   */
  function tashyeekRowForShare(r: TashyeekResultRow, dist?: number): Record<string, unknown> {
    const obj = buildTashyeekRowObj(r, dist);
    const g = rawGpsOfTashyeek(r);
    if (g) obj["GPS"] = g;
    return obj;
  }
  function removeTashyeekRow(i: number) {
    setTashyeekResults((prev) => (prev ? prev.filter((_, idx) => idx !== i) : prev));
    setTashyeekSelected(new Set());
  }
  /** خلية GPS الخام لصف السجلات — عمود الموقع في شيت التشييك. */
  function rawGpsOfTashyeek(r: TashyeekResultRow): string {
    if (tashyeekGpsCol) {
      const direct = gpsCellToLink(String(r.tashyeekRow?.[tashyeekGpsCol] ?? ""));
      if (direct) return direct;
    }
    return pickMapsLink(r.tashyeekRow, tashyeekTable?.headers ?? null)
      || pickMapsLink(r.referralRow, null);
  }
  /** ملخّص صف السجلات + سطر «📍 لينك الموقع». */
  function tashyeekShareText(r: TashyeekResultRow): string {
    return withLocationLink(buildRowSummaryText(buildTashyeekRowObj(r)), rawGpsOfTashyeek(r));
  }
  function shareTashyeekRow(r: TashyeekResultRow) {
    logTextShare(1);
    void shareTextViaChooser(tashyeekShareText(r));
  }
  async function copyTashyeekRow(r: TashyeekResultRow, i: number) {
    if (!(await copyMemberData(tashyeekShareText(r)))) return;
    setTashyeekCopiedIdx(i);
    setTimeout(() => setTashyeekCopiedIdx(null), 1200);
  }
  function toggleTashyeekSel(i: number) {
    setTashyeekSelected((prev) => { const n = new Set(prev); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  }
  function toggleTashyeekAll() {
    setTashyeekSelected((prev) => prev.size === (tashyeekResults?.length ?? 0) ? new Set() : new Set((tashyeekResults ?? []).map((_, i) => i)));
  }
  function deleteTashyeekSelected() {
    setTashyeekResults((prev) => (prev ? prev.filter((_, idx) => !tashyeekSelected.has(idx)) : prev));
    setTashyeekSelected(new Set());
  }
  /** نص المشاركة لصفوف التشييك المحددة — نفس النص للمشاركة وللنسخ. */
  function tashyeekSelectedShareText(): string {
    // 📍 بترتيب الشاشة لو «الأقرب» مفعّل (المالك ٦ نوفمبر ٢٠٢٦ — السوبر أدمن الأول)
    const rows = nearestShare && nearestActive
      ? displayTashyeek.filter((x) => tashyeekSelected.has(x.idx)).map((x) => x.r)
      : (tashyeekResults ?? []).filter((_, idx) => tashyeekSelected.has(idx));
    if (!rows.length) return "";
    return `*سيارات مطلوبة (${rows.length})*\n\n` +
      rows.map((r, i) => `${i + 1}. ${tashyeekShareText(r)}`).join("\n\n──────────\n\n");
  }

  // ── Export ──
  const ts = () => new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "-");

  // Colored xlsx, but falls back to a plain CSV if the xlsx build crashes on
  // the device WebView (loses the row colors, but the data always comes out).
  async function buildSortExcelBlob(src: MatchResult[] = displayResults, tash: TashyeekResultRow[] = []): Promise<{ blob: Blob; ext: "xlsx" | "csv" }> {
    // **المشاركة = العرض بالظبط** — نفس مصدر الصورة (buildDisplayShareObjects) عشان
    // كل عمود قدام المندوب يطلع في الإكسيل بنفس الترتيب.
    const { rowObjects } = buildDisplayShareObjects(src, tash);
    let rowColors: (string | null)[] = [];
    try { rowColors = shareRowColors(src, tash); } catch { /* لو حساب الألوان فشل نكمّل بلا ألوان */ }
    // يطلع Excel دايماً عملياً: ملوّن (ExcelJS) → عادي (SheetJS) → CSV آخر حل بس.
    return buildSortBlobBestEffort(rowObjects, "نتائج الفرز", rowColors);
  }

  // ── مسح نتايج نافذة واحدة (بتأكيد) — كل زر يمسح نتايج نافذته فقط ──
  function clearMainResults() {
    if (!confirm("متأكد تمسح نتايج الفرز؟")) return;
    setResults(null); setSorted(false); setSelectedByWin({}); setVisibleByWin({});
    persistSortResults([], tashyeekResults, sortMode, 0);
  }

  // «مسح الكل» — يمسح كل نتايج الفرز مع بعض: نوافذ الداتا (الأساسية + الإضافية)
  // **ونتيجة فرز السجلات**. (clearMainResults بيسيب السجلات؛ دي بتمسح الاتنين.)
  function clearAllResults() {
    if (!confirm("متأكد تمسح كل نتايج الفرز (الداتا + السجلات)؟")) return;
    setResults(null); setSorted(false); setSelectedByWin({}); setVisibleByWin({});
    setTashyeekResults(null); setTashyeekSelected(new Set());
    persistSortResults([], null, sortMode, 0);
  }
  function clearTashyeekResults() {
    if (!confirm("متأكد تمسح نتايج فرز السجلات؟")) return;
    setTashyeekResults(null); setTashyeekSelected(new Set());
    persistSortResults(results ?? [], null, sortMode, newPlatesCount);
  }
  function clearPasteResults() {
    if (!confirm("متأكد تمسح نتايج اللصق النصي؟")) return;
    setPasteResults([]); setPasteSelected(new Set());
    persistPasteResults([], pasteRecordResults, pasteText);
  }
  // «مسح كل الفرز» في اللصق — داتا اللصق وسجلاته مع بعض.
  function clearAllPasteResults() {
    if (!confirm("متأكد تمسح كل نتايج اللصق (الداتا + السجلات)؟")) return;
    setPasteResults([]); setPasteSelected(new Set());
    setPasteRecordResults([]);
    wipePasteResults();
  }
  function clearPasteRecordResults() {
    if (!confirm("متأكد تمسح لوحات سبق تشييكها؟")) return;
    setPasteRecordResults([]);
    persistPasteResults(pasteResults, [], pasteText);
  }

  // ── Paste sort ──
  async function runPasteSort() {
    if (!pasteCanRun || !pasteText.trim()) return;
    playSortBeep();   // تأكيد صوتي إن الفرز بدأ
    const tokens = tokenizePastedPlates(pasteText);
    // الأساسي الكبير بس لو فيه ملف في المربع الأساسي فعلاً — من غيره (اللصق على «داتا من المسئول» بس) مانلفّش على
    // سلوت «data» ومانشيلش أول مصدر من `collectDataSources` (كان هيبقى داتا المسئول نفسها).
    const mainStreamed = dataStreamed && !!dataStreamMeta && !!dataTable && !!effectiveDataPlateCol;
    // نطابق على كل ملفات الداتا (الأساسي + الإضافية) — كل واحد بعمود لوحته، مع
    // إزاحة dataIdx عشان الترتيب يفضل ملف ورا ملف.
    const matches: TokenMatch[] = [];
    let base = 0;
    const pasteSheetOrder = new Map<number, string[]>();
    setPasteBusy(true);
    // ⏳ السجلات خلصت تحميل؟ — اللصق بيستناها وبيقرا آخر نسخة (`recordsForSort`)
    const rec = await recordsForSort();
    try {
      // الداتا الكبيرة (streamed): لفّ على الدفعات من القرص وطابق كل دفعة — بدل
      // ما نطابق على عيّنة العرض بس (كانت بتخلّي اللصق مايطلّعش نتايج).
      if (mainStreamed && dataStreamMeta) {
        // بنسيب الشاشة تتنفّس **بالوقت** مش بعد كل دفعة. الدفعة ٥٠٠٠ صف بتخلص
        // في أجزاء من الملّي، وكل setTimeout(0) بيكلّف ٤ ملّي على الأقل في
        // متصفّح الموبايل — يعني ٩٧ دفعة كانت بتضيّع وقت من غير أي فايدة.
        let lastYield = Date.now();
        await iterateRows(async (batch, _b, sheet) => {
          const pc = (sheet && sheetPlateColMap.get(sheet)) || dataStreamMeta.plateCol;
          // تام فقط (enableFuzzy=false): الداتا الكبيرة بتتطابق دفعة-بدفعة، والمرور
          // التقريبي كان بيتكرر على كل دفعة عبر الملايين فيبطّئ الفرز جداً.
          for (const m of matchTokensAgainstRows(tokens, batch, pc, 88, false)) {
            matches.push({ ...m, dataIdx: m.dataIdx + base, srcIdx: 0, ...(sheet ? { sheet } : {}) });
          }
          base += batch.length;
          if (Date.now() - lastYield >= 50) {
            await new Promise<void>((r) => setTimeout(r, 0));
            lastYield = Date.now();
          }
        }, { slot: "data", sheets: selectedDataSheetFilter });
      }
      // ملفات الداتا في الذاكرة: الأساسي (لو مش streamed) + الإضافية.
      // السجلات ليها ويندو لوحدها تحت — فمابتدخلش لفّة الداتا هنا.
      const allMem = mainStreamed ? collectDataSources(rec).slice(1) : collectDataSources(rec);
      const memSources = allMem.filter((x) => !x.isRecords);
      // 📑 ترتيب ورقات كل ملف داتا زي ما المندوب رتّبها في المنتقي (الأول فوق).
      if (mainStreamed && selectedDataSheetFilter && selectedDataSheetFilter.size > 1) {
        pasteSheetOrder.set(0, [...selectedDataSheetFilter]);
      }
      for (const [si, src] of memSources.entries()) {
        const srcIdx = si + 1;
        // ملف إضافي كبير (streamed): لفّ على دفعاته من القرص وطابق كل دفعة (تام
        // فقط زي الأساسي — التقريبي على الملايين بطيء)، مع إزاحة dataIdx.
        if (src.slot) {
          let lastYield = Date.now();
          if (src.sheets && src.sheets.size > 1) pasteSheetOrder.set(srcIdx, [...src.sheets]);
          await iterateRows(async (batch, _b, sheet) => {
            for (const m of matchTokensAgainstRows(tokens, batch, src.plateCol, 88, false)) {
              matches.push({ ...m, dataIdx: m.dataIdx + base, srcIdx, ...(sheet ? { sheet } : {}) });
            }
            base += batch.length;
            if (Date.now() - lastYield >= 50) { await new Promise<void>((r) => setTimeout(r, 0)); lastYield = Date.now(); }
          }, { slot: src.slot, sheets: src.sheets ?? undefined });
          continue;
        }
        // تام فقط (enableFuzzy=false) — زي فرعَي الداتا الكبيرة فوق بالظبط.
        // الفرع ده كان بياخد الافتراضي (تقريبي ٨٨٪) فاللصق كان بيطلّع لوحات
        // متشابهة موسومة «مطلوبة» على أي ملف داتا صغير.
        for (const m of matchTokensAgainstRows(tokens, src.rows, src.plateCol, 88, false)) {
          matches.push({ ...m, dataIdx: m.dataIdx + base, srcIdx });
        }
        base += src.rows.length;
      }
    } finally {
      setPasteBusy(false);
    }
    matches.sort((a, b) => a.dataIdx - b.dataIdx);
    {
      const byOrder = orderRunsBySheet(matches, (m) => m.srcIdx ?? 0, (g) => pasteSheetOrder.get(g));
      for (let k = 0; k < byOrder.length; k++) matches[k] = byOrder[k];
    }

    // نفس اللوحات الملصوقة، بس ضد شيت السجلات (تشييك سابق صوت/يدوي) — لو موجود.
    // لو السجلات مربوطة كداتا، بتتطابق فوق مع الداتا فمانعملش قسم منفصل (منع التكرار).
    // السجلات دايمًا في ويندو منفصلة — بأعمدتها هي (GPS · الحي · التاريخ).
    const recordMatches = rec.table && rec.plateCol
      ? matchTokensAgainstRows(tokens, rec.table.rows, rec.plateCol, 88, false)   // تام فقط
      : [];
    recordMatches.sort((a, b) => a.dataIdx - b.dataIdx);

    // المندوب اللي في مجموعة بيفرز اللصق على **سجلات المجموعة كلها** كمان —
    // في نفس ويندو السجلات. المطابقة على السيرفر والراجع هو المطابق بس.
    // (نفس فخ التوقيت بتاع الفرز العادي: نستنى بيانات المجموعة الأول — ⏱️ بحد زيه، `lib/groupRecordsWait.ts`.)
    setPasteGroupMissed(false);
    const deadline = Date.now() + GROUP_RECORDS_WAIT_MS;
    if (!(await waitUpTo(teamReadyRef.current, GROUP_RECORDS_WAIT_MS))) setPasteGroupMissed(true);
    else if (hasTeamRef.current && !recordsLockedNow()) {   // 🔒 السجلات مقفولة على العضو
      const norms = [...new Set(
        tokens.map((t) => normalizePlate(bankPlateToArabic(t))).filter(Boolean)
      )];
      if (norms.length) {
        let idx = recordMatches.length;
        const RPC_PAGE = 1000;
        const { rows: got, late } = await pagesUpTo<{
          plate: string; method: string | null; maps_link: string | null;
          checked_at: string; agent_id: string; extra?: Record<string, string> | null;
        }>(
          (from, signal) => supabase
            .rpc("match_group_plates", { p_norms: norms })
            .range(from, from + RPC_PAGE - 1)
            .abortSignal(signal),
          RPC_PAGE, Math.max(GROUP_MATCH_MIN_MS, deadline - Date.now()));
        if (late) setPasteGroupMissed(true);
        for (const g of got) {
          // سجلاتي اتطابقت فوق من الشيت المحلي — مانكررهاش.
          if (g.agent_id === myIdRef.current) continue;
          recordMatches.push({
            converted: String(g.plate ?? ""),
            status: "exact",
            dataIdx: idx++,
            row: {
              ...(g.extra ?? {}),
              "رقم اللوحة": String(g.plate ?? ""),
              "GPS": g.maps_link ?? "",
              "التاريخ": g.checked_at ? fmtCheckDate(g.checked_at) : "",
              "المندوب": groupNamesRef.current[g.agent_id] ?? "",
            },
          });
        }
      }
    }

    setPasteResults(matches);
    logAgentEvent("sort", { mode: "paste", results: matches.length, plates: tokens.length });
    // كل مرة العربية اتسجلت فيها (المالك ٧ أكتوبر ٢٠٢٦: «ممكن اماكنها تبقي مختلفه ف المندوب يعرف بالظبط
    // يحصلها في اي مكان») — نفس العربية تحت بعض والأحدث فوق. (كان الأحدث بس زي الفرز العادي — #244.)
    const recordRows = groupRecordsByPlate(
      recordMatches,
      (r) => String(r.row?.["رقم اللوحة"] ?? r.converted ?? ""),
      (r) => String(r.row?.["التاريخ"] ?? ""),
    );
    setPasteRecordResults(recordRows);
    setPasteRan(true);
    persistPasteResults(matches, recordRows, pasteText, new Date().toISOString());
    // 🩺 `paste-cols` للصندوق الكامل بس — المالك ٧ ديسمبر ٢٠٢٦: «المشكله في لصق نصي عند طه خورشيد … بيطلع نتيجه الفرز بس
    //    بدون ما يظهر موقع اللوحات». نفس أعمدة النافذة (`pasteShownCols`) محسوبة من نفس الصفوف.
    if (diagActive()) {
      try {
        const cols = pasteColumnsOf(matches.map((m) => m.row));
        const shown = cols.filter((c) => matches.some((m) => String(m.row[c] ?? "").trim() !== ""));
        diagNote("paste-cols", {
          ...sortColsSnapshot({ boxes: sortColsBoxes(), cols: [], shown, orderMode }),
          ...gpsResultStats(
            matches.map((m) => ({ status: m.status, dataRow: m.row })),
            shown.map((c) => ({ source: "data", col: c })),
            (row, c) => String(row?.[c.col] ?? ""),
          ),
          records: recordRows.length,
          plates: tokens.length,
        });
      } catch { /* التشخيص عمره ما يوقّع الفرز */ }
    }
  }

  // ── WhatsApp ──
  /**
   * خلية الـ GPS الخام لصف نتيجة — من الداتا الأول (هي اللي فيها الموقع
   * الميداني)، وإلا من الإحالة. بنقراها **مستقلة عن الأعمدة الظاهرة** عشان
   * لينك الموقع يوصل للمندوب حتى لو مخفي عمود GPS من «أعمدة النتيجة».
   */
  // رابط خرائط جوجل لموقع السيارة **باسم السيارة على الدبوس**: اللوحة · الماركة ·
  // اللون. كده لما المندوب يفتح الموقع في خرائط جوجل يلاقي الدبوس مسمّى ببيانات
  // السيارة بدل إحداثيات مجرّدة. لو مش قادرين نطلّع إحداثيات نسيب اللينك زي ما هو.
  function labeledGpsLink(link: string, rows: Array<Record<string, string> | null | undefined>, plate: string): string {
    const c = extractLatLngFromMapsLink(link) ?? gpsCellCoords(link);
    if (!c) return link;
    const pick = (re: RegExp): string => {
      for (const row of rows) {
        if (!row) continue;
        const k = Object.keys(row).find((h) => re.test(h) && String(row[h] ?? "").trim());
        if (k) return String(row[k]).trim();
      }
      return "";
    };
    const make = pick(/ماركة|صانع|طراز|make|model|vehicle/i);
    // اسم الدبوس في خرائط جوجل = رقم اللوحة + الماركة (اسم قصير ونضيف عشان جوجل
    // يعرضه على الموبايل — الأسماء الطويلة/الرموز أحياناً بيتجاهلها).
    const label = [plate, make].filter(Boolean).join(" ").trim();
    return `https://www.google.com/maps?q=${c.lat},${c.lng}${label ? `(${encodeURIComponent(label)})` : ""}`;
  }

  function rawGpsOf(r: MatchResult): string {
    if (gpsCol) {
      const direct = gpsCellToLink(String(r.dataRow?.[gpsCol] ?? ""));
      if (direct) return direct;
    }
    return pickMapsLink(r.dataRow, dataTable?.headers ?? null)
      || pickMapsLink(r.referralRow, referralTable?.headers ?? null)
      || pickMapsLink(r.referralRow, null);
  }

  /** ملخّص لوحة واحدة + سطر «📍 لينك الموقع» في الآخر. */
  function rowShareText(r: MatchResult): string {
    return withLocationLink(buildRowSummaryText(buildRowObject(r)), rawGpsOf(r));
  }

  function shareResultRow(r: MatchResult) {
    logTextShare(1);
    void shareTextViaChooser(rowShareText(r));
  }
  /** نص المشاركة للصفوف المحددة — نفس النص للمشاركة وللنسخ. */
  function selectedShareText(indices: Set<number>): string {
    const rows = displayResults
      .filter((_, i) => indices.has(i))
      .map((r) => ({ obj: buildRowObject(r), gps: rawGpsOf(r) }));
    return buildSelectedShareText(rows, buildRowSummaryText);
  }

  /** خلية GPS الخام لصف لصق — نفس عمود موقع الداتا. */
  function rawGpsOfPaste(p: { row: Record<string, string> }): string {
    if (gpsCol) {
      const direct = gpsCellToLink(String(p.row?.[gpsCol] ?? ""));
      if (direct) return direct;
    }
    return pickMapsLink(p.row, dataTable?.headers ?? null) || pickMapsLink(p.row, null);
  }
  /** ملخّص صف لصق + سطر «📍 لينك الموقع». */
  function pasteShareText(p: { converted: string; row: Record<string, string> }): string {
    const body = Object.entries(p.row).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n");
    return withLocationLink(`🚗 ${p.converted}\n${body}`, rawGpsOfPaste(p));
  }
  function sharePasteToWhatsApp() {
    const text = `*اللوحات المطلوبة (${pasteResults.length})*\n\n` +
      pasteResults.map((p, i) => `${i + 1}. ${pasteShareText(p)}`).join("\n\n──────────\n\n");
    logTextShare(pasteResults.length);
    void shareTextViaChooser(text);
  }

  // ── Selection ──
  // التحديد بقى **لكل نافذة** (win = رقم ملف الداتا)، والأرقام جواه فهارس عامّة
  // في displayResults — فالمشاركة والحذف مابيتغيّروش.
  function toggleResult(win: number, i: number) {
    setSelectedByWin((p) => {
      const n = new Set(p[win] ?? []);
      if (n.has(i)) n.delete(i); else n.add(i);
      return { ...p, [win]: n };
    });
  }
  function toggleAllResults(win: number, all: number[]) {
    setSelectedByWin((p) => {
      const cur = p[win] ?? new Set<number>();
      return { ...p, [win]: cur.size === all.length ? new Set<number>() : new Set(all) };
    });
  }
  // الحذف بيزحزح الفهارس العامّة، فبنفضّي تحديد كل النوافذ (أأمن من تصحيح جزئي).
  function deleteResult(i: number) { const r = displayResults[i]; setResults((p) => p ? p.filter((x) => x !== r) : null); setSelectedByWin({}); }
  // الحذف/التحديد بيشتغلوا على القائمة المعروضة (displayPaste) — اللي ممكن تكون
  // مرتّبة بالأقرب — بالهوية (اللوحة نفسها) مش بالرقم، عشان الترتيب مايخربطش.
  function deletePasteResult(i: number) {
    const target = displayPaste[i];
    const next = pasteResults.filter((x) => x !== target);
    setPasteResults(next);
    setPasteSelected(new Set());
    if (next.length === 0) wipePasteResults(); else persistPasteResults(next, pasteRecordResults, pasteText);
  }
  function togglePasteSel(i: number) { setPasteSelected((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; }); }
  function togglePasteAll() { setPasteSelected((p) => p.size === displayPaste.length ? new Set() : new Set(displayPaste.map((_, i) => i))); }
  function deletePasteSelected() {
    const toDelete = new Set(Array.from(pasteSelected).map((idx) => displayPaste[idx]));
    const next = pasteResults.filter((x) => !toDelete.has(x));
    setPasteResults(next);
    setPasteSelected(new Set());
    if (next.length === 0) wipePasteResults(); else persistPasteResults(next, pasteRecordResults, pasteText);
  }
  function sharePasteSelected() {
    const rows = displayPaste.filter((_, idx) => pasteSelected.has(idx));
    if (!rows.length) return;
    const text = `*اللوحات المطلوبة (${rows.length})*\n\n` +
      rows.map((p, i) => `${i + 1}. ${pasteShareText(p)}`).join("\n\n──────────\n\n");
    logTextShare(rows.length);
    void shareTextViaChooser(text);
  }
  async function copyPasteRow(p: { converted: string; row: Record<string, string> }, i: number) {
    if (!(await copyMemberData(withLocationLink(buildRowSummaryText(buildPasteRowObject(p)), rawGpsOfPaste(p))))) return;
    setPasteCopiedIdx(i);
    setTimeout(() => setPasteCopiedIdx(null), 1200);
  }

  async function copyPasteRecordRow(p: { converted: string; row: Record<string, string> }, i: number) {
    if (!(await copyMemberData(withLocationLink(buildRowSummaryText(buildPasteRecordRowObject(p)), rawGpsOfPaste(p))))) return;
    setPasteRecordCopiedIdx(i);
    setTimeout(() => setPasteRecordCopiedIdx(null), 1200);
  }

  // قسم «الأعمدة» لأي مربع إضافي (داتا أو إحالة) — نفس شكل ومنطق المربع الأساسي.
  function extraColsPicker(id: string, table: ExcelTable, kind: "data" | "referral") {
    const arabicCol = detectArabicPlateColumn(table.headers);
    const plateCol = arabicCol ?? detectPlateColumn(table.headers, table.rows);
    const sel = extraColsSel[id] ?? new Set<string>();
    const open = extraColsOpen.has(id);
    const label = kind === "data" ? "الأعمدة" : "أعمدة إضافية في النتائج";
    return (
      <div className="rounded-xl border border-border bg-surface">
        <button onClick={() => toggleExtraColsOpen(id)}
          className="flex w-full items-center justify-between px-3 py-2.5 text-sm font-bold text-ink">
          <span>{label} — محدد: {sel.size}</span>
          <ChevronDown size={16} className={`text-muted transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </button>
        {open && (
          <div className="border-t border-border px-3 pb-3 pt-2 space-y-3">
            <p className="text-[11px] text-muted">
              عمود اللوحة (اكتشاف تلقائي): <span className="font-bold text-primary">{plateCol ?? "—"}</span>
            </p>
            <div className="flex flex-wrap gap-2">
              {table.headers.filter((h) => h !== plateCol).map((h) => {
                const mandatory = kind === "data" && isMandatory(h);
                const active = mandatory || sel.has(h);
                return (
                  <button key={h} onClick={() => { if (!mandatory) toggleExtraCol(id, h); }} disabled={mandatory}
                    className={`rounded-full px-3 py-1 text-xs transition ${active ? (mandatory ? "bg-primary text-night font-bold opacity-80 cursor-default" : "bg-primary text-night font-bold") : "border border-border text-muted"}`}>
                    {h}{mandatory ? " 🔒" : ""}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (!hydrated) return <p className="py-10 text-center text-sm text-muted">جارٍ تحميل الملفات المحفوظة...</p>;

  return (
    <div className="rtl-text flex flex-col gap-4 w-full min-w-0" dir="rtl" onClickCapture={onResultsClick}>

      {/* Header */}
      <div>
        <h1 className="text-xl font-black text-ink">الفرز</h1>
        <p className="text-xs text-muted">مركز مطابقة اللوحات</p>
      </div>

      {/* ① DATA FILE */}
      <div className="flex w-full items-center justify-between gap-2">
        <button onClick={() => setDataBoxOpen((v) => !v)}
          className="flex flex-1 items-center justify-between text-sm font-bold text-ink">
          <span>مربع الداتا</span>
          <ChevronDown size={16} className={`text-muted transition-transform duration-200 ${dataBoxOpen ? "rotate-180" : ""}`} />
        </button>
        {/* قفل الداتا — لما يبقى مقفول محدش يقدر يمسح أو يبدّل الملف */}
        <button
          onClick={toggleDataLock}
          className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold transition ${
            dataLocked
              ? "border-danger/50 bg-danger/10 text-danger"
              : "border-border bg-surface-2 text-muted hover:text-primary"
          }`}
          title={dataLocked ? "الداتا مقفولة — دوس عشان تفتح القفل" : "اقفل الداتا فمحدش يقدر يمسحها"}
        >
          {dataLocked ? <Lock size={13} /> : <LockOpen size={13} />}
          {dataLocked ? "مقفول" : "قفل"}
        </button>
      </div>
      {dataBoxOpen && (<>
      <FileUploadBox
        title={extraData.length > 0 ? "ملف الداتا 1" : "ملف الداتا"}
        loadedAccent="data"
        hint={teamData.role === "leader"
          ? "بينزل عند مناديب مجموعتك تلقائي — يفرزوا عليه بس"
          : "بيانات التفريغ الميداني"}
        parsedFile={dataFile}
        parsedRowCount={dataStreamed && dataStreamMeta ? dataStreamMeta.rowCount : (dataTable?.rows.length ?? null)}
        onParsed={(table, file) => ((table.allSheetNames?.length ?? 0) > 1
          ? handleMultiSheetData(file)
          : persistAndSet("data", table, file))}
        onClear={() => clearSlot("data")}
        showReplaceButtons
        locked={dataLocked}
        largeFileThresholdBytes={LARGE_DATA_THRESHOLD_BYTES}
        onLargeFile={handleLargeData}
        onOpen={dataStreamed && !dataFile?.size ? () => openStoredData("data") : undefined}
      />
      {/* ✏️ «تعديل» — بحث عن لوحة في الشيت وتعديل/مسح صفوفها وحفظها (المالك ١٤ أكتوبر ٢٠٢٦ — `lib/dataEdit.ts`) */}
      <DataEditLink slot="data" show={!!dataTable} label="الداتا الأساسية" />
      {/* ملف داتا فيه أكتر من ورقة → المندوب يعلّم على اللي عايز يفرز عليه */}
      <ReferralSheetPicker
        ordered
        sheets={dataSheetInfos}
        selected={dataSheetSel}
        onChange={setDataSheetSelection}
        total={selectedDataRowTotal}
        unit="صف"
      />
      {dataTable && (
        <div className="rounded-xl border border-border bg-surface">
          <button onClick={() => setDataColsOpen((v) => !v)}
            className="flex w-full items-center justify-between px-3 py-2.5 text-sm font-bold text-ink">
            <span>الأعمدة ({dataTable.headers.length - 1}) — محدد: {outputCols.size}</span>
            <ChevronDown size={16} className={`text-muted transition-transform duration-200 ${dataColsOpen ? "rotate-180" : ""}`} />
          </button>
          {dataColsOpen && (
            <div className="border-t border-border px-3 pb-3 pt-2 space-y-3">
              <div>
                <p className="text-[11px] text-muted">
                  عمود اللوحة (اكتشاف تلقائي): <span className="font-bold text-primary">{effectiveDataPlateCol ?? "—"}</span>
                </p>
              </div>
              <div>
                <p className="mb-1.5 text-[11px] text-muted">أعمدة النتائج:</p>
                <div className="flex flex-wrap gap-2">
                  {dataTable.headers.filter((h) => h !== effectiveDataPlateCol).map((h) => {
                    const mandatory = isMandatory(h);
                    const active = mandatory || outputCols.has(h);
                    return (
                      <button key={h} onClick={() => { if (!mandatory) toggleSet(outputCols, h, setOutputCols); }} disabled={mandatory}
                        className={`rounded-full px-3 py-1 text-xs transition ${active ? mandatory ? "bg-primary text-night font-bold opacity-80 cursor-default" : "bg-primary text-night font-bold" : "border border-border text-muted"}`}>
                        {h}{mandatory ? " 🔒" : ""}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── داتا المجموعة ────────────────────────────────────────────────────
          المسئول: مربع رفع عادي. العضو: مربع **مقفول** — اسم الملف وعدد
          اللوحات بس، من غير فتح ولا تحميل ولا تغيير ولا مسح. */}
      {/* حالة رفع داتا المجموعة (للمسئول) — بتظهر تحت مربع الداتا مباشرة. */}
      {teamData.role === "leader" && (teamBusy || teamMsg || teamOkMsg) && (
        <p className={`px-0.5 text-[11px] font-bold ${teamMsg ? "text-danger" : "text-primary"}`}>
          {teamMsg ?? (teamBusy ? "جارٍ رفع الداتا لمجموعتك…" : teamOkMsg)}
        </p>
      )}

      {/* 🔑 مفتاح المسئول — مايظهرش لحد غيره. مقفول افتراضياً بقرار المالك. */}
      {teamData.role === "leader" && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 py-2.5">
          <div className="min-w-0">
            <p className="text-xs font-bold text-ink">مشاركة الداتا مع المجموعة</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
              {teamData.open
                ? "مفتوحة — كل أفراد المجموعة بيفرزوا على الداتا اللي رفعتها"
                : "مقفولة — الداتا ظاهرة ليك انت بس"}
            </p>
          </div>
          <button
            onClick={() => void toggleTeamShare()}
            disabled={teamOpenBusy}
            role="switch"
            aria-checked={teamData.open}
            aria-label="مشاركة الداتا مع المجموعة"
            title={teamData.open ? "اقفل المشاركة" : "افتح المشاركة"}
            className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50 ${
              teamData.open ? "bg-brand" : "border border-border bg-surface-2"
            }`}
          >
            <span
              className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${
                teamData.open ? "right-1" : "right-6"
              }`}
            />
          </button>
        </div>
      )}

      {/* العضو بيشوف داتا المجموعة **زي المسئول بالظبط**: كارت ملف باسمه، يفتحه
          ويعاين ويفرز عليه — بس المسح والاستبدال للمسئول (fixed = فتح/تنزيل بس). */}
      {/* 🗂️ داتا مخصوصة من مسئول المجموعة للعضو ده بعينه — بيفرز عليها بس (بدل داتا المجموعة):
          مافيش فتح ولا تنزيل ولا مسح (fixed noOpen). */}
      {(memberFile || memberBusy || memberMsg) && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-xs font-bold text-muted">داتا من المسئول</span>
            <span className="flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold text-primary">
              <Lock size={11} /> للفرز بس
            </span>
          </div>
          {memberFile ? (
            <FileUploadBox
              title="داتا من المسئول"
              loadedAccent="data"
              hint="مسئول المجموعة خصّصها ليك — الفرز عليها بس (من غير فتح ولا تنزيل)"
              parsedFile={memberFile}
              parsedRowCount={memberStreamed && memberStreamMeta ? memberStreamMeta.rowCount : (memberTable?.rows.length ?? 0)}
              onParsed={() => { /* العضو مايغيّرش */ }}
              onClear={() => { /* المسح للمسئول بس */ }}
              fixed
              noOpen
            />
          ) : memberBusy ? (
            <div className="rounded-xl border border-primary/40 bg-primary/5 px-3 py-2.5 text-[11px] text-muted">جارٍ تنزيل الداتا من المسئول…</div>
          ) : null}
          {memberMsg && <p className="px-0.5 text-[11px] font-bold text-danger">{memberMsg}</p>}
        </div>
      )}

      {/* 📂 ملفات الداتا من المسئول اللي ليا (كذا ملف) — للفرز بس، من غير فتح ولا تنزيل */}
      {(groupFiles.length > 0 || groupFilesMsg) && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-xs font-bold text-muted">ملفات داتا من المسئول ({groupFiles.length})</span>
            <span className="flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold text-primary">
              <Lock size={11} /> للفرز بس
            </span>
          </div>
          {groupFiles.map((g) => (
            <div key={g.id} className="flex items-center gap-2 rounded-xl border border-primary/40 bg-primary/5 px-3 py-2">
              <FileSpreadsheet size={14} className="shrink-0 text-primary" />
              <span className="min-w-0 flex-1 truncate text-xs font-bold text-ink">{g.fileName}</span>
              <span className="shrink-0 text-[11px] text-muted">
                {(g.state.streamed && g.state.streamMeta ? g.state.streamMeta.rowCount : g.state.table.rows.length).toLocaleString("en-US")} صف
              </span>
            </div>
          ))}
          {groupFilesBusy && <p className="flex items-center gap-1 px-0.5 text-[11px] text-muted"><Loader2 size={11} className="animate-spin" /> بيشوف لو المسئول رفع حاجة جديدة…</p>}
          {groupFilesMsg && <p className="px-0.5 text-[11px] font-bold text-danger">{groupFilesMsg}</p>}
        </div>
      )}

      {!memberFile && teamData.role === "member" && teamData.file && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-xs font-bold text-muted">داتا المجموعة</span>
            <span className="flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold text-primary">
              <Lock size={11} /> بيديرها المسئول
            </span>
          </div>
          {teamFile ? (
            <FileUploadBox
              title="داتا المجموعة"
              loadedAccent="data"
              hint="من مسئول المجموعة — افتحها وافرز عليها (المسح والاستبدال للمسئول)"
              parsedFile={teamFile}
              parsedRowCount={teamStreamed && teamStreamMeta ? teamStreamMeta.rowCount : (teamTable?.rows.length ?? teamData.file.rowCount ?? null)}
              plateCount={teamData.file.plateCount}
              onParsed={() => { /* العضو مايغيّرش — عرض بس */ }}
              onClear={() => { /* المسح للمسئول بس */ }}
              fixed
            />
          ) : (
            <div className="rounded-xl border border-primary/40 bg-primary/5 px-3 py-2.5 text-[11px] text-muted">
              {teamData.file.fileName}{teamBusy ? " · جارٍ التنزيل…" : ""}
            </div>
          )}
          {teamMsg && <p className="px-0.5 text-[11px] font-bold text-danger">{teamMsg}</p>}
        </div>
      )}

      {/* ملفات داتا إضافية (داتا ٢، ٣...) — بتتدمج كلها في نفس الفرز (جديد/كلي/
          مطلوب/لصق). كل مربع مُضاف ليه زر «مسح المربع» يلغيه (الأول ثابت). */}
      {extraData.map((ed, i) => (
        <div key={ed.id} className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-xs font-bold text-muted">داتا إضافية {i + 2}</span>
            <div className="flex shrink-0 items-center gap-1.5">
              {/* قفل المربع — نفس سلوك قفل الداتا الأساسي: وهو مقفول مفيش مسح
                  للإكسيل ولا للمربع نفسه (المسح ده كان هيضيّع الملف برضه). */}
              <button
                onClick={() => toggleExtraLock(i)}
                className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold transition ${
                  isLockedAt(extraLocks, i)
                    ? "border-danger/50 bg-danger/10 text-danger"
                    : "border-border bg-surface-2 text-muted hover:text-primary"
                }`}
                title={isLockedAt(extraLocks, i) ? "مقفول — دوس عشان تفتح القفل" : "اقفل المربع فمحدش يقدر يمسح ملفه"}
              >
                {isLockedAt(extraLocks, i) ? <Lock size={13} /> : <LockOpen size={13} />}
                {isLockedAt(extraLocks, i) ? "مقفول" : "قفل"}
              </button>
              <button
                onClick={() => clearExtraDataBox(i)}
                disabled={isLockedAt(extraLocks, i)}
                title={isLockedAt(extraLocks, i) ? "المربع مقفول — افتح القفل الأول" : "مسح هذا المربع"}
                className="flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs text-muted transition hover:border-danger/50 hover:text-danger disabled:opacity-40 disabled:hover:border-border disabled:hover:text-muted">
                <X size={13} /> مسح المربع
              </button>
            </div>
          </div>
          <FileUploadBox
            title={`ملف الداتا ${i + 2}`}
            loadedAccent="data"
            hint="داتا إضافية تُدمج مع الأولى في نفس الفرز"
            parsedFile={ed.file}
            parsedRowCount={ed.streamed && ed.streamMeta ? ed.streamMeta.rowCount : (ed.table?.rows.length ?? null)}
            onParsed={(table, file) => ((table.allSheetNames?.length ?? 0) > 1
              ? handleExtraLargeData(i, file, () => {})   // متعدد الورقات → اقرا كل الورقات
              : onExtraDataParsed(i, table, file))}
            largeFileThresholdBytes={LARGE_DATA_THRESHOLD_BYTES}
            onLargeFile={(file, onProgress) => handleExtraLargeData(i, file, onProgress)}
            onClear={() => clearExtraDataFile(i)}
            showReplaceButtons
            locked={isLockedAt(extraLocks, i)}
            onOpen={ed.streamed && ed.streamSlot && !ed.file?.size ? () => openStoredData(ed.streamSlot!) : undefined}
          />
          {/* الملف المحفوظ للمربع ده بالظبط (مربع فاضي قبله مابياخدش رقم) — من غيره كان بيفتح الداتا الأساسية */}
          <DataEditLink slot={savedExtraDataSlot(extraData, i) ?? ""} show={!!savedExtraDataSlot(extraData, i)} label={`داتا إضافية ${i + 2}`} />
          {/* ملف إضافي فيه أكتر من ورقة → المندوب يعلّم على اللي عايز يفرز عليه (زي الأساسي) */}
          {(ed.streamMeta?.sheets?.length ?? 0) > 1 && (
            <ReferralSheetPicker
              ordered
              sheets={extraSheetInfos(ed)}
              selected={extraSheetSel[ed.id] ?? new Set()}
              onChange={(next) => setExtraSheetSelection(ed.id, next)}
              total={extraSheetInfos(ed).filter((s) => (extraSheetSel[ed.id] ?? new Set()).has(s.name)).reduce((a, s) => a + s.rowCount, 0)}
              unit="صف"
            />
          )}
          {ed.table && extraColsPicker(ed.id, ed.table, "data")}
        </div>
      ))}

      {/* زر إضافة ملف داتا جديد */}
      <button onClick={addDataBox}
        className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-primary/50 bg-primary/5 py-2.5 text-sm font-bold text-primary transition hover:bg-primary/10">
        <Plus size={16} /> إضافة ملف داتا
      </button>

      {/* سجلات المندوب مربوطة كخانة داتا (من صفحة السجلات) — ربط حي بيتحدّث لوحده */}
      {recordsLinked && tashyeekTable && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/10 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-ink">
              📋 سجلاتي {recordsTgt === "main" && !dataTable ? "(مربع الداتا الأساسي)" : "(مربع داتا إضافي)"}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              {tashyeekTable.rows.length} سيارة من صفحة السجلات — بتتحدّث تلقائياً، مش محتاج ترفع ملف.
            </p>
          </div>
          <button onClick={() => { unlinkRecords(); setRecordsLinked(false); }} title="شيل سجلاتي من الفرز"
            className="flex shrink-0 items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs text-muted transition hover:border-danger/50 hover:text-danger">
            <X size={13} /> شيل
          </button>
        </div>
      )}
      </>)}

      {/* ③ SORT MODE TABS */}
      <div className="flex gap-2 rounded-xl border border-border bg-surface p-1">
        <button onClick={() => switchMode("new")} disabled={sorting}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-sm transition disabled:opacity-60 ${sortMode === "new" ? "bg-primary text-night font-bold" : "text-muted"}`}>
          <ScanLine size={15} /> فرز جديد
        </button>
        <button onClick={() => switchMode("full")} disabled={sorting}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-sm transition disabled:opacity-60 ${sortMode === "full" ? "bg-primary text-night font-bold" : "text-muted"}`}>
          <FileSpreadsheet size={15} /> فرز كلي
        </button>
      </div>

      {sortMode === "new" && !checkTable && (
        <div className="flex items-center gap-2 rounded-xl border border-alert/40 bg-alert/5 px-3 py-2.5">
          <AlertTriangle size={15} className="shrink-0 text-alert" />
          <p className="text-xs text-alert">لم يتم رفع ملف التشييك — يرجى رفعه من صفحة التشييك أولاً</p>
        </div>
      )}

      {/* ③ REFERRAL FILE */}
      <button onClick={() => setReferralBoxOpen((v) => !v)}
        className="flex w-full items-center justify-between text-sm font-bold text-ink">
        <span>مربع الإحالة</span>
        <ChevronDown size={16} className={`text-muted transition-transform duration-200 ${referralBoxOpen ? "rotate-180" : ""}`} />
      </button>
      {referralBoxOpen && (<>
      <FileUploadBox
        title={extraReferrals.length > 0 ? "ملف الإحالة 1" : "ملف الإحالة"}
        loadedAccent="referral"
        hint={sortMode === "new" ? "إحالة اليوم الجديدة" : "قائمة البنك بالسيارات المطلوبة"}
        parsedFile={referralFile}
        parsedRowCount={referralTable?.rows.length ?? null}
        plateCount={referralPlateTotal}
        onParsed={(table, file) => persistAndSet("referral", table, file)}
        onClear={() => clearSlot("referral")}
        showReplaceButtons
        /* 📤 مشاركة اللوحات الجديدة — «فرز جديد» بس، زرار صغير جوّه المربع على اليمين (المالك ٢٦ أكتوبر) */
        onShare={sortMode === "new" ? () => void shareNewPlates() : undefined}
        shareLabel="مشاركة اللوحات الجديدة"
        sharing={sharingNew}
      />
      {/* ملف إحالة فيه أكتر من ورقة → المندوب يعلّم على اللي عايز يفرز عليه */}
      <ReferralSheetPicker
        sheets={refSheets}
        selected={refSheetSel}
        onChange={setRefSheetSelection}
        total={selectedRefRowTotal}
        unit="صف"
      />
      {referralTable && (
        <div className="rounded-xl border border-border bg-surface">
          <button onClick={() => setReferralColsOpen((v) => !v)}
            className="flex w-full items-center justify-between px-3 py-2.5 text-sm font-bold text-ink">
            <span>أعمدة الإحالة ({refPickerCols.length}) — محدد: {referralExtraCols.size}</span>
            <ChevronDown size={16} className={`text-muted transition-transform duration-200 ${referralColsOpen ? "rotate-180" : ""}`} />
          </button>
          {referralColsOpen && (
            <div className="border-t border-border px-3 pb-3 pt-2 space-y-3">
              <div>
                <p className="text-[11px] text-muted">
                  عمود اللوحة (اكتشاف تلقائي): <span className="font-bold text-primary">{refPickerPlateCol ?? "—"}</span>
                </p>
              </div>
              <div>
                <p className="mb-1.5 text-[11px] text-muted">أعمدة إضافية في النتائج:</p>
                <div className="flex flex-wrap gap-2">
                  {refPickerCols.map((h) => (
                    <button key={h} onClick={() => toggleSet(referralExtraCols, h, setReferralExtraCols)}
                      className={`rounded-full px-3 py-1 text-xs transition ${referralExtraCols.has(h) ? "bg-primary text-night font-bold" : "border border-border text-muted"}`}>
                      {h}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* شيتات إحالة إضافية (إحالة ٢، ٣، ٤...) — بتتدمج كلها في فرز واحد.
          كل مربع مُضاف ليه زر «مسح المربع» يلغيه بالكامل (الأول ثابت). */}
      {extraReferrals.map((er, i) => (
        <div key={er.id} className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-xs font-bold text-muted">إحالة إضافية {i + 2}</span>
            <button onClick={() => clearExtraReferral(i)} title="مسح هذا المربع"
              className="flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs text-muted transition hover:border-danger/50 hover:text-danger">
              <X size={13} /> مسح المربع
            </button>
          </div>
          <FileUploadBox
            title={`ملف الإحالة ${i + 2}`}
            loadedAccent="referral"
            hint="إحالة إضافية تُدمج مع الأولى في نفس الفرز"
            parsedFile={er.file}
            parsedRowCount={er.table?.rows.length ?? null}
            onParsed={(table, file) => onExtraReferralParsed(i, table, file)}
            onClear={() => clearExtraReferralFile(i)}
            showReplaceButtons
          />
          {er.table && extraColsPicker(er.id, er.table, "referral")}
        </div>
      ))}

      {/* زر إضافة شيت إحالة جديد */}
      <button onClick={addReferralBox}
        className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-primary/50 bg-primary/5 py-2.5 text-sm font-bold text-primary transition hover:bg-primary/10">
        <Plus size={16} /> إضافة ملف إحالة
      </button>
      </>)}

      {/* 🗂️ شيت السجلات — قاري وبيدخل الفرز كله؛ فتح ومشاركة بس (مايتبدّلش) — المالك ٢١ أكتوبر ٢٠٢٦ */}
      <RecordsSheetBox table={tashyeekTable === builtRecordsTableRef.current ? tashyeekTable : null} loading={!recordsLoaded} summary={recSummary} />

      {/* ⑤ SORT BUTTON */}
      <button onClick={handleSort} disabled={sorting || !canSort}
        className="flex items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-night transition hover:bg-primary/90 disabled:opacity-50">
        <ListFilter size={18} />
        {sorting ? (waitingRecords ? "بستنى السجلات تخلص تحميل..." : "جارٍ الفرز...") : (canSortFiles && !allLoaded ? "جارٍ تحميل السجلات والملفات..." : "فرز")}
      </button>

      {/* ⏳ السجلات اتأخّرت أكتر من الحد — النتيجة طلعت من غيرها: المندوب لازم يعرف (كان بيحصل في صمت) */}
      {recordsLate && !sorting && (
        <p className="rounded-xl border border-alert/40 bg-alert/10 px-3 py-2 text-center text-[12px] font-bold text-alert">
          ⚠️ سجلاتك لسه بتتحمّل — نتيجة السجلات ممكن تكون ناقصة. استنى ثواني ودوس «فرز» تاني.
        </p>
      )}
      {/* ⏱️ النت معلّق/وقع — النتيجة طلعت من غير سجلات المجموعة (كان الفرز بيفضل مستني دقايق) */}
      {groupMissed && !sorting && (
        <p className="rounded-xl border border-alert/40 bg-alert/10 px-3 py-2 text-center text-[12px] font-bold text-alert">
          ⚠️ النت ضعيف — النتيجة طلعت من غير سجلات المجموعة. لما النت يرجع دوس «فرز» تاني.
        </p>
      )}

      {/* زر «مسح نتايج الفرز» العام اتشال — بقى فيه زر مسح خاص جوه كل نافذة نتائج */}

      {/* ⑤ SORT RESULTS — مع تطابقات */}
      {sorted && results && matchedResults.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border-2 border-brand bg-brand/5 p-3">
          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded-xl border border-border bg-surface p-3">
              <p className="text-xl font-black text-brand-glow">{matchedResults.length}</p>
              <p className="text-xs text-muted">سيارات مطلوبة</p>
            </div>
            {/* ── عداد اللوحات الجديدة — أوضح في الفرز الجديد ── */}
            {sortMode === "new" ? (
              <div className="rounded-xl border-2 border-primary/40 bg-primary/10 p-3">
                <p className="text-xl font-black text-primary">{newPlatesCount}</p>
                <p className="text-xs font-bold text-primary/80">لوحة جديدة في الإحالة</p>
                <p className="text-[10px] text-muted mt-0.5">غير موجودة في التشييك</p>
                {newStats && (
                  <p className={`mt-0.5 text-[10px] font-bold ${newStats.inCheck === 0 && newStats.total > 0 ? "text-danger" : "text-muted"}`}>
                    {newStats.inCheck} من {newStats.total} موجودة في التشييك
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-border bg-surface p-3">
                <p className="text-xl font-black text-ink">{refPlateCount || totalReferralRows}</p>
                <p className="text-xs text-muted">
                  إجمالي الإحالة{extraReferrals.some((e) => e.table) ? ` (${collectRefSources().length} شيتات)` : ""}
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-brand">
              {sortMode === "new" ? "نتيجة السيارات المطلوبة في فرز جديد" : "نتيجة السيارات المطلوبة في فرز كلي"}
            </h2>
            <div className="flex items-center gap-1.5">
              {/* إخفاء السيارات المقفولة (مسحوبة / سدّد / حد تاني) — اختياري */}
              {(hideClosed || closedCount > 0) && (
                <button onClick={() => setHideClosed((v) => !v)}
                  className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs transition ${hideClosed ? "bg-primary text-night font-bold" : "border border-border text-muted hover:text-primary"}`}>
                  {hideClosed ? `مخفي ${closedCount}` : "إخفاء المقفولة"}
                </button>
              )}
              {canSortByNearest && (
                <button onClick={handleNearest} disabled={locating}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs transition ${nearestActive ? "bg-primary text-night font-bold" : "border border-border text-muted hover:text-primary"}`}>
                  <Navigation size={13} />
                  {locating ? "جارٍ..." : "الأقرب"}
                </button>
              )}
            </div>
          </div>

          {/* ترتيب الأعمدة — رقم اللوحة ثابت في الأول بس، وكل الباقي (بما فيه
              نوع السيارة والماركة) المندوب يدوس عليه بالترتيب اللي عايزه (رقم
              بيبان جنبه). لو ماختارش حاجة → النوع والماركة كافتراضي. الاختيار
              بيتحفظ ويطبّق على النتيجة والإكسيل والصورة وكل أنواع الفرز وصفحة
              المطلوب. */}
          {(orderableGroups.data.length > 0 || orderableGroups.ref.length > 0 || allResultColsRaw.length > 0) && (
            <div className="rounded-xl border border-border bg-surface">
              <button onClick={() => setResultColsPickerOpen((v) => !v)}
                className="flex w-full items-center justify-between px-3 py-2.5 text-sm font-bold text-ink">
                <span>ترتيب الأعمدة {orderMode === "custom" ? `(تخصيص · ${colOrder.length})` : "(أساسي)"}</span>
                <ChevronDown size={16} className={`text-muted transition-transform duration-200 ${resultColsPickerOpen ? "rotate-180" : ""}`} />
              </button>
              {resultColsPickerOpen && (
                <div className="space-y-2.5 border-t border-border px-3 pb-3 pt-2">
                  {/* خيارين تحت بعض: الأساسي (افتراضي) / تخصيص */}
                  <div className="flex flex-col gap-1.5">
                    <button onClick={() => setOrderMode("basic")}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-right text-xs font-bold transition ${orderMode === "basic" ? "border-primary bg-primary/10 text-primary" : "border-border text-muted"}`}>
                      <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${orderMode === "basic" ? "border-primary" : "border-muted"}`}>{orderMode === "basic" && <span className="h-2 w-2 rounded-full bg-primary" />}</span>
                      الترتيب الأساسي للأعمدة (زي البرنامج)
                    </button>
                    <button onClick={() => setOrderMode("custom")}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-right text-xs font-bold transition ${orderMode === "custom" ? "border-primary bg-primary/10 text-primary" : "border-border text-muted"}`}>
                      <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${orderMode === "custom" ? "border-primary" : "border-muted"}`}>{orderMode === "custom" && <span className="h-2 w-2 rounded-full bg-primary" />}</span>
                      تخصيص (رتّب الأعمدة بنفسك)
                    </button>
                  </div>

                  {/* قسم التخصيص — يظهر لما «تخصيص» متحدّد */}
                  {orderMode === "custom" && (
                    <div className="space-y-2.5 border-t border-border pt-2.5">
                      <div>
                        <p className="mb-1 text-[11px] text-muted">📌 ثابت في الأول (مايتغيّرش):</p>
                        <div className="flex flex-wrap gap-1.5">
                          <span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-bold text-muted">📌 رقم اللوحة</span>
                        </div>
                      </div>
                      {(orderableGroups.data.length > 0 || orderableGroups.ref.length > 0) && (() => {
                        const chip = (label: string) => {
                          const idx = colOrder.indexOf(label);
                          const on = idx >= 0;
                          return (
                            <button key={label} onClick={() => toggleOrderCol(label)}
                              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition ${on ? "bg-primary text-night font-bold" : "border border-border text-muted"}`}>
                              {on && <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/25 text-[10px] font-black">{idx + 1}</span>}
                              {label}
                            </button>
                          );
                        };
                        return (
                          <div className="space-y-2.5">
                            <p className="text-[11px] text-muted">دوس بالترتيب اللي عايزه — الرقم بيبان جنبه (دوس تاني يشيله):</p>
                            {orderableGroups.data.length > 0 && (
                              <div>
                                <p className="mb-1 text-[11px] font-bold text-primary">📄 أعمدة الداتا</p>
                                <div className="flex flex-wrap gap-2">{orderableGroups.data.map(chip)}</div>
                              </div>
                            )}
                            {orderableGroups.ref.length > 0 && (
                              <div className="border-t border-dashed border-border pt-2.5">
                                <p className="mb-1 text-[11px] font-bold text-primary">🏦 أعمدة الإحالة</p>
                                <div className="flex flex-wrap gap-2">{orderableGroups.ref.map(chip)}</div>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* نافذة نتيجة لكل ملف داتا. لو ملف واحد → مجموعة واحدة بلا عنوان
              وبلا إطار زيادة، يعني نفس الشكل القديم بالظبط. */}
          {resultGroups.map((g) => {
          const gRows = g.items.map((it) => it.r);
          const gIdxs = g.items.map((it) => it.gi);
          const gSel = selOf(g.key);
          const gVisible = visibleOf(g.key);
          const gSelInWin = gIdxs.filter((gi) => gSel.has(gi)).length;
          return (
          <div key={g.key} className={g.title ? "flex flex-col gap-3 rounded-xl border border-brand/40 bg-surface p-3" : "flex flex-col gap-3"}>
          {g.title && (
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-brand">{g.title}</h3>
              <span className="rounded-full bg-brand/15 px-2.5 py-1 text-[11px] font-bold text-brand">{gRows.length} سيارة</span>
            </div>
          )}

          {/* «تحديد الكل» على اليمين والزوم على الشمال (بطلب المستخدم) */}
          <div className="flex items-center justify-between rounded-xl border border-border bg-surface px-3 py-2">
            <button onClick={() => toggleAllResults(g.key, gIdxs)}
              className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-xs text-muted hover:text-ink transition">
              {gSelInWin === gIdxs.length && gIdxs.length > 0 ? <CheckSquare size={13} className="text-primary" /> : <Square size={13} />}
              {gSelInWin === gIdxs.length && gIdxs.length > 0 ? "إلغاء الكل" : "تحديد الكل"}
            </button>
            <div className="flex items-center gap-2">
              <button onClick={() => setZoom((z) => Math.max(0, z - 1))} disabled={zoom === 0}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface-2 text-muted disabled:opacity-30 hover:text-ink transition">
                <ZoomOut size={14} />
              </button>
              <span className="text-xs text-muted w-10 text-center">{Math.round(ZOOM_LEVELS[zoom] * 100)}%</span>
              <button onClick={() => setZoom((z) => Math.min(ZOOM_LEVELS.length - 1, z + 1))} disabled={zoom === ZOOM_LEVELS.length - 1}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface-2 text-muted disabled:opacity-30 hover:text-ink transition">
                <ZoomIn size={14} />
              </button>
            </div>
          </div>

          <div ref={resPinchFor(g.key)} className="overflow-auto rounded-xl border border-border" style={{ maxHeight: "55vh", touchAction: "pan-x pan-y" }}>
            <div style={{ fontSize: `${ZOOM_LEVELS[zoom] * 12}px`, minWidth: "max-content" }}>
              <table className="border-collapse w-full" style={{ direction: "rtl" }}>
                <thead className="sticky top-0 z-10">
                  <tr className="bg-surface-2 text-muted">
                    {/* التحديد (للمشاركة الجماعية) أول عمود، وبعده الترقيم + نسخ/واتساب/حذف */}
                    <th className="border-b border-l border-border px-2 py-2 text-center font-bold whitespace-nowrap">☐</th>
                    <th className="border-b border-l border-border px-2 py-2 text-center font-bold whitespace-nowrap">إجراءات</th>
                    <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">رقم اللوحة</th>
                    {allResultCols.map((rc) => (
                      <th key={rc.id} data-loc={isLocationHeader(rc.label) ? "" : undefined} className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">{rc.label}</th>
                    ))}
                    {nearestActive && <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">المسافة</th>}
                    {nearestActive && <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">الوقت</th>}
                    {/* آخر الويندو (بعد أعمدة الداتا والتاريخ) بطلب المستخدم */}
                    <th className="border-b border-l border-border px-2 py-2 text-center font-bold whitespace-nowrap">موقعها في الداتا</th>
                    <th className="border-b border-l border-border px-2 py-2 text-center font-bold whitespace-nowrap">الحالة</th>
                    <th className="border-b border-border px-2 py-2 text-center font-bold whitespace-nowrap">السجل</th>
                    {certsOn && <th className="border-b border-r border-border px-3 py-2 text-center font-bold whitespace-nowrap">شهايد</th>}
                  </tr>
                </thead>
                <tbody>
                  {g.items.slice(0, gVisible).map(({ r, gi: i }, rowNo) => {
                    const plate = plateForRow(r);
                    const isSel = gSel.has(i);
                    // refPlateNorm محسوبة وقت الفرز بعمود لوحة الشيت الصح (شامل الإحالات
                    // الإضافية)؛ نستخدمها للتلوين زي ما plateColorMap/التصدير بيعملوا —
                    // إعادة الحساب من effectiveReferralPlateCol بتفشل لصفوف الشيتات الإضافية.
                    const plateKey = r.refPlateNorm ?? normalizePlate(bankPlateToArabic(String(r.referralRow[effectiveReferralPlateCol ?? ""] ?? "")));
                    const colorIdx = plateColorMap.get(plateKey);
                    // المكرر بس بيتلوّن؛ اللي ملهاش شبيه تفضل بيضا (بدون أي لون) بطلب المستخدم.
                    const rowBg = isSel ? "bg-primary/15" : colorIdx !== undefined ? DUPE_COLORS[colorIdx].tw : "hover:bg-brand/10";
                    return (
                      <tr key={i} data-plate={plate} className={`border-b border-border transition ${rowBg}`}>
                        {/* التحديد أول عمود (بيفتح شريط المشاركة الجماعية على واتساب) */}
                        <td className="border-l border-border px-2 py-2 text-center">
                          <button onClick={() => toggleResult(g.key, i)} className="text-muted hover:text-primary transition">
                            {isSel ? <CheckSquare size={14} className="text-primary" /> : <Square size={14} />}
                          </button>
                        </td>
                        {/* ترقيم + نسخ/واتساب/حذف */}
                        <td className="border-l border-border px-2 py-2">
                          <div className="flex items-center gap-2 whitespace-nowrap">
                            {/* الترقيم بيبدأ من ١ في كل نافذة لوحدها */}
                            <span className="text-[11px] font-bold text-muted">{rowNo + 1}</span>
                            {/* النسخ والمشاركة الاتنين بيطلعوا معاهم لينك موقع السيارة */}
                            <button onClick={async () => { if (!(await copyMemberData(rowShareText(r)))) return; setCopiedIdx(i); setTimeout(() => setCopiedIdx(null), 1200); }} className="text-muted hover:text-primary transition" title="نسخ">
                              {copiedIdx === i ? <Check size={13} className="text-primary" /> : <Copy size={13} />}
                            </button>
                            <button onClick={() => shareResultRow(r)} className="text-muted hover:text-primary transition" title="واتساب"><Share2 size={13} /></button>
                            <button onClick={() => deleteResult(i)} className="text-muted hover:text-danger transition" title="حذف"><Trash2 size={13} /></button>
                          </div>
                        </td>
                        <td className="border-l border-border px-3 py-2 font-bold text-ink whitespace-nowrap">
                          {plate}
                          {r.status === "fuzzy" && (
                            <span className="mr-1.5 rounded-full bg-alert/20 px-1.5 py-0.5 text-[0.7em] font-bold text-alert align-middle"
                              title="اللوحة مش مطابقة تماماً — فيها خانة واحدة مختلفة. راجعها قبل ما تتحرك.">
                              تقريبية {r.similarity}%
                            </span>
                          )}
                        </td>
                        {allResultCols.map((rc) => {
                          const val = cellValue(rc.source === "data" ? r.dataRow : r.referralRow, rc);
                          return (
                            <td key={rc.id} data-loc={isLocationHeader(rc.label) ? "" : undefined} className="border-l border-border px-3 py-2 whitespace-nowrap text-ink">
                              {(() => {
                                const v = String(val).trim();
                                const link = gpsCellToLink(v);
                                if (link) return <a href={labeledGpsLink(link, [r.dataRow, r.referralRow], plate)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-primary">📍 خريطة</a>;
                                return <>{v || "—"}</>;
                              })()}
                            </td>
                          );
                        })}
                        {nearestActive && "_dist" in r && (
                          <td className="border-l border-border px-3 py-2 font-bold text-primary whitespace-nowrap">
                            {formatDistanceKm((r as { _dist: number })._dist)}
                          </td>
                        )}
                        {nearestActive && "_min" in r && (
                          <td className="border-l border-border px-3 py-2 font-bold text-brand whitespace-nowrap">
                            {formatDurationMin((r as { _min: number })._min)}
                          </td>
                        )}
                        {/* آخر الويندو: موقعها في الداتا › الحالة › السجل */}
                        <td className="border-l border-border px-2 py-2 text-center">
                          <button onClick={() => void showNeighbors(r)} disabled={neighborsLoading}
                            title="شوف موقعها بين الجيران في نفس الشارع"
                            className="inline-flex items-center gap-0.5 rounded-lg bg-brand/15 px-2 py-1 text-[11px] font-bold text-brand hover:bg-brand/25 transition disabled:opacity-50">
                            <MapPin size={12} /> {neighborsLoading ? "بندوّر…" : "موقعها"}
                          </button>
                        </td>
                        {/* الحالة: زرين تسجيل سريع (ضغطة واحدة تحفظ)، أو الحالة المسجّلة */}
                        <td className="border-l border-border px-2 py-2 text-center whitespace-nowrap">
                          {(() => {
                            const hp = plateKey;
                            const st = history.get(hp)?.status ?? "none";
                            const stAt = history.get(hp)?.statusAt;
                            if (st === "none") {
                              return (
                                <span className="inline-flex gap-1">
                                  <button onClick={() => void applyPlateStatus(hp, "taken")} title="سحبتها"
                                    className="inline-flex items-center gap-0.5 rounded-lg border border-primary/50 bg-primary/10 px-1.5 py-1 text-[11px] font-bold text-primary transition hover:bg-primary/25">
                                    <Check size={11} /> سحبتها
                                  </button>
                                  <button onClick={() => void applyPlateStatus(hp, "notFound")} title="مش في الموقع"
                                    className="inline-flex items-center gap-0.5 rounded-lg border border-border px-1.5 py-1 text-[11px] text-muted transition hover:border-alert hover:text-alert">
                                    <X size={11} /> ملقيتهاش
                                  </button>
                                </span>
                              );
                            }
                            const closed = isClosedStatus(st);
                            const label = st === "taken" ? "مسحوبة" : st === "otherTook" ? "حد تاني سحبها"
                              : st === "paid" ? "العميل سدّد" : st === "excluded" ? "مستبعدة" : "مش في الموقع";
                            return (
                              <button onClick={() => setHistoryPlate(hp)}
                                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition ${closed ? "bg-primary/15 text-primary" : "bg-alert/15 text-alert"}`}>
                                {closed ? <Check size={11} /> : <X size={11} />}
                                {label}{stAt ? ` · ${stAt.slice(8)}/${stAt.slice(5, 7)}` : ""}
                              </button>
                            );
                          })()}
                        </td>
                        {/* السجل: شارة تفتح نافذة تفاصيل السيارة */}
                        <td className="border-l border-border px-2 py-2 text-center whitespace-nowrap">
                          {(() => {
                            const e = history.get(plateKey);
                            if (!e || e.count <= 1) {
                              const d = e ? describeHistory(e, todayStr()) : null;
                              if (!d || d.tone === "new") {
                                return (
                                  <button onClick={() => setHistoryPlate(plateKey)}
                                    className="text-[11px] text-muted underline decoration-dotted transition hover:text-primary">جديدة</button>
                                );
                              }
                            }
                            const d = describeHistory(e!, todayStr());
                            const cls = d.tone === "danger" ? "bg-danger/15 text-danger" : "bg-alert/15 text-alert";
                            return (
                              <button onClick={() => setHistoryPlate(plateKey)}
                                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition ${cls}`}>
                                <History size={11} /> {d.text}
                              </button>
                            );
                          })()}
                          {/* #4 — قلم الملاحظة: بيفتح نافذة السجل على محرر الملاحظة */}
                          {(() => {
                            const note = history.get(plateKey)?.note;
                            return (
                              <button onClick={() => setHistoryPlate(plateKey)}
                                title={note || "اكتب ملاحظة على اللوحة دي"}
                                className={`mt-1 flex w-full items-center justify-center gap-0.5 rounded-lg border px-1.5 py-0.5 text-[10px] transition ${note ? "border-alert/40 bg-alert/10 text-alert" : "border-border text-muted hover:text-primary"}`}>
                                <Pencil size={10} className="shrink-0" />
                                {note ? <span className="max-w-[80px] truncate">{note}</span> : "ملاحظة"}
                              </button>
                            );
                          })()}
                        </td>
                        {certsOn && (
                          <td className="border-r border-border px-3 py-2 text-center whitespace-nowrap">
                            <CertCell state={certOf(plate)} onRetry={() => retryCertificate(plate)} />
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {g.items.length > gVisible && (
            <button onClick={() => setVisibleByWin((p) => ({ ...p, [g.key]: (p[g.key] ?? PAGE_SIZE) + PAGE_SIZE }))}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-border py-2.5 text-sm text-muted hover:text-ink transition">
              <ChevronDown size={15} /> تحميل المزيد ({g.items.length - gVisible} متبقي)
            </button>
          )}

          {gSelInWin > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2">
              <span className="text-xs font-bold text-ink">{gSelInWin} محددة</span>
              <div className="flex gap-2">
                {/* النسخ بيوصّل القائمة كاملة — الحافظة مالهاش حد الـ١٦ كيلوبايت
                    اللي بتقصّ عنده share sheet بتاعة الآيفون في صمت. */}
                <button onClick={() => void copyBulk(selectedShareText(gSel), "results")}
                  className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-ink transition hover:border-primary hover:text-primary">
                  {bulkCopied === "results" ? <Check size={13} className="text-primary" /> : <Copy size={13} />} {bulkCopied === "results" ? "تم النسخ" : "نسخ الكل"}
                </button>
                <button
                  onClick={() => void (shareParts?.which === "results"
                    ? sendSharePart(shareParts.parts, shareParts.idx, "results")
                    : shareBulk(selectedShareText(gSel), "results"))}
                  className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-night">
                  <Share2 size={13} /> {shareParts?.which === "results"
                    ? `الجزء ${shareParts.idx + 1} من ${shareParts.parts.length}`
                    : "واتساب"}
                </button>
              </div>
            </div>
          )}

          </div>
          );
          })}

        </div>
      )}

      {/* ⑤ SORT RESULTS — بدون تطابقات */}
      {sorted && results && matchedResults.length === 0 && (() => {
        // عدد اللوحات اللي اتفحصت: في «فرز جديد» = اللوحات الجديدة، في «فرز
        // كلي» = كل لوحات الإحالة.
        // «كلي»: عدد اللوحات اللي اتفحصت فعلاً (مش عدد صفوف الملف — الصف الواحد
        // ممكن يبقى فيه أكتر من لوحة في الورقات اللي فيها جداول جنب بعض).
        const checkedCount = sortMode === "new"
          ? newPlatesCount
          : (refPlateCount || referralTable?.rows.length || 0);
        return (
        <div className="rounded-2xl border border-danger/40 bg-surface p-4 space-y-3">

          {/* ── رسالة واضحة: عدد اللوحات + لا يوجد تطابق ── */}
          <div className="rounded-xl border-2 border-danger/50 bg-danger/10 p-4 text-center space-y-2">
            <p className="text-2xl font-black text-danger">{checkedCount}</p>
            <p className="text-sm font-bold text-danger">
              {sortMode === "new"
                ? (checkedCount > 0 ? "لوحة جديدة — ولا يوجد أي تطابق في الداتا" : "لا توجد لوحات جديدة في الإحالة")
                : "لوحة في الإحالة — ولا يوجد أي تطابق في الداتا"}
            </p>
            <p className="text-xs text-muted">
              {checkedCount > 0
                ? `تم فحص ${checkedCount} لوحة ولم يتطابق منها أي لوحة مع ملف الداتا`
                : "راجع ملف الإحالة"}
            </p>
          </div>

          {/* تشخيص تقني — للأدمن فقط، ومطوي افتراضياً (يُفتح بالسهم) */}
          {isAdmin && (
            <div className="rounded-lg bg-surface-2 overflow-hidden">
              <button onClick={() => setDiagOpen((v) => !v)}
                className="flex w-full items-center justify-between px-3 py-2 text-[11px] font-semibold text-ink">
                <span>🛠️ تشخيص تقني (أدمن)</span>
                <ChevronDown size={15} className={`text-muted transition-transform duration-200 ${diagOpen ? "rotate-180" : ""}`} />
              </button>
              {diagOpen && (
                <div className="text-xs text-muted space-y-1.5 font-mono px-3 pb-3">
                  <p>📂 عمود لوحة الداتا: <span className="text-ink">{effectiveDataPlateCol ?? "—"}</span></p>
                  <p>📋 عمود لوحة الإحالة: <span className="text-ink">{effectiveReferralPlateCol ?? "—"}</span></p>
                  <p>🧾 جداول في ورقة الإحالة: <span className="text-ink">{refBlocks(referralTable).length}</span>
                    &nbsp;· صفوف: <span className="text-ink">{referralTable?.rows.length ?? 0}</span>
                    &nbsp;· لوحات اتفحصت: <span className="text-ink">{refPlateCount || "—"}</span></p>
                  <p>📊 عينة داتا (أول 3):&nbsp;
                    <span className="text-ink">{
                      dataTable?.rows.slice(0, 8)
                        .map((r) => normalizePlate(bankPlateToArabic(String(r[effectiveDataPlateCol ?? ""] ?? ""))))
                        .filter(Boolean).slice(0, 3).join(" | ") || "لا توجد"
                    }</span>
                  </p>
                  <p>📊 عينة إحالة (أول 3):&nbsp;
                    <span className="text-ink">{
                      referralTable?.rows.slice(0, 8)
                        .map((r) => normalizePlate(bankPlateToArabic(String(r[effectiveReferralPlateCol ?? ""] ?? ""))))
                        .filter(Boolean).slice(0, 3).join(" | ") || "لا توجد"
                    }</span>
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
        );
      })()}

      {/* ⑥ TASHYEEK RESULTS */}
      {sorted && tashyeekResults !== null && (
        tashyeekResults.length > 0 ? (
          <div className="flex flex-col gap-3 rounded-2xl border-2 border-primary/60 bg-primary/5 p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-primary">سيارات مطلوبة من ملف التشييك (السجلات)</h2>
                <p className="text-xs text-muted mt-0.5">{tashDupColorMap.unique < tashyeekResults.length
                  ? `${tashDupColorMap.unique} سيارة (${tashyeekResults.length} مرة)`
                  : `${tashyeekResults.length} سيارة`} من شيت التسجيلات موجودة في قائمة الإحالة</p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {canSortTashyeekByNearest && (
                  <button onClick={handleNearest} disabled={locating}
                    className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs transition ${nearestActive ? "bg-primary text-night font-bold" : "border border-border text-muted hover:text-primary"}`}>
                    <Navigation size={12} /> {locating ? "..." : "الأقرب"}
                  </button>
                )}
                <button onClick={toggleTashyeekAll}
                  className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs text-muted hover:text-ink transition">
                  {tashyeekSelected.size === tashyeekResults.length && tashyeekResults.length > 0
                    ? <CheckSquare size={13} className="text-primary" /> : <Square size={13} />}
                  {tashyeekSelected.size === tashyeekResults.length && tashyeekResults.length > 0 ? "إلغاء الكل" : "تحديد الكل"}
                </button>
              </div>
            </div>
            <div ref={tashPinch} className="overflow-auto rounded-xl border border-border" style={{ maxHeight: "40vh", touchAction: "pan-x pan-y" }}>
              <table className="border-collapse w-full text-xs" style={{ direction: "rtl" }}>
                <thead className="sticky top-0 z-10">
                  <tr className="bg-surface-2 text-muted">
                    <th className="border-b border-l border-border px-2 py-2 text-center font-bold whitespace-nowrap">☐</th>
                    <th className="border-b border-l border-border px-2 py-2 text-center font-bold whitespace-nowrap">إجراءات</th>
                    <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">رقم اللوحة</th>
                    {orderedTashyeekCols.map((c) => (
                      <th key={c.id} data-loc={isLocationHeader(c.label) ? "" : undefined} className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">{c.label}</th>
                    ))}
                    {nearestActive && tashyeekGpsCol && <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">المسافة</th>}
                    {nearestActive && tashyeekGpsCol && <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">الوقت</th>}
                    {/* 📍 موقع السيارة — النافذة دي كانت الوحيدة من غير عمود موقع.
                        الرابط بيتحلّ بـ`rawGpsOfTashyeek` (نفس اللي مشاركة الواتساب
                        شغّالة بيه من زمان): عمود الموقع في شيت التشييك، وإلا أي
                        عمود خريطة في الصف، وإلا صف الإحالة. */}
                    <th className="border-b border-l border-border px-2 py-2 text-center font-bold whitespace-nowrap" data-loc>الموقع</th>
                    <th className="border-b border-l border-border px-2 py-2 text-center font-bold whitespace-nowrap">الحالة</th>
                    <th className="border-b border-border px-2 py-2 text-center font-bold whitespace-nowrap">السجل</th>
                    {certsOn && <th className="border-b border-r border-border px-3 py-2 text-center font-bold whitespace-nowrap">شهايد</th>}
                  </tr>
                </thead>
                <tbody>
                  {displayTashyeek.map(({ r, idx: i, _dist, _min }, n) => {
                    const plate = r.tashyeekRow[tashyeekPlateCol ?? "رقم اللوحة"] ?? "";
                    const sel = tashyeekSelected.has(i);
                    // 👥 «كل المرات» + المكرر مع نتيجة الداتا: نفس العربية بلون واحد في النافذتين (زي الإكسيل).
                    const dupIdx = plateColorMap.get(tashRowKey(r));
                    return (
                      <tr key={i} data-plate={plate} className={`border-b border-border transition ${sel ? "bg-primary/15" : dupIdx !== undefined ? DUPE_COLORS[dupIdx].tw : "bg-primary/5 hover:bg-primary/10"}`}>
                        {/* التحديد أول عمود (بيفتح شريط المشاركة الجماعية على واتساب) */}
                        <td className="border-l border-border px-2 py-2 text-center">
                          <button onClick={() => toggleTashyeekSel(i)} className="text-muted hover:text-primary transition">
                            {sel ? <CheckSquare size={14} className="text-primary" /> : <Square size={14} />}
                          </button>
                        </td>
                        {/* ترقيم + نسخ/واتساب/حذف */}
                        <td className="border-l border-border px-2 py-2">
                          <div className="flex items-center gap-2 whitespace-nowrap">
                            <span className="text-[11px] font-bold text-muted">{n + 1}</span>
                            <button onClick={() => copyTashyeekRow(r, i)} title="نسخ" className="text-muted hover:text-primary transition">
                              {tashyeekCopiedIdx === i ? <Check size={13} className="text-primary" /> : <Copy size={13} />}
                            </button>
                            <button onClick={() => shareTashyeekRow(r)} title="واتساب" className="text-muted hover:text-primary transition"><Share2 size={13} /></button>
                            <button onClick={() => removeTashyeekRow(i)} title="حذف" className="text-muted hover:text-danger transition"><Trash2 size={13} /></button>
                          </div>
                        </td>
                        <td className="border-l border-border px-3 py-2 font-bold text-ink whitespace-nowrap">{plate}</td>
                        {orderedTashyeekCols.map((c) => {
                          // عمود من شيت السجلات → يتقرا من صف السجل؛ من المحفظة →
                          // من صف الإحالة. وبنسيب الاحتياطي على المصدر التاني.
                          const val = tashCellValue(r, c);
                          return (
                            <td key={c.id} data-loc={isLocationHeader(c.label) ? "" : undefined} className="border-l border-border px-3 py-2 whitespace-nowrap text-ink">
                              {(() => {
                                const link = gpsCellToLink(String(val));
                                return link
                                  ? <a href={link} target="_blank" rel="noopener noreferrer" className="text-primary">📍 خريطة</a>
                                  : <>{String(val).trim() || "—"}</>;
                              })()}
                            </td>
                          );
                        })}
                        {nearestActive && tashyeekGpsCol && (
                          <td className="border-l border-border px-3 py-2 font-bold text-primary whitespace-nowrap">{formatDistanceKm(_dist)}</td>
                        )}
                        {nearestActive && tashyeekGpsCol && (
                          <td className="border-l border-border px-3 py-2 font-bold text-brand whitespace-nowrap">{formatDurationMin(_min)}</td>
                        )}
                        {(() => {
                          const pk = normalizePlate(bankPlateToArabic(String(plate)));
                          return (<>
                            <td data-loc className="border-l border-border px-2 py-2 text-center whitespace-nowrap">
                              {(() => {
                                const g = rawGpsOfTashyeek(r);
                                return g ? (
                                  <a href={g} target="_blank" rel="noopener noreferrer"
                                    className="inline-flex items-center gap-0.5 text-primary underline whitespace-nowrap">
                                    <MapPin size={11} /> خريطة
                                  </a>
                                ) : <span className="text-muted">—</span>;
                              })()}
                            </td>
                            <td className="border-l border-border px-2 py-2 text-center whitespace-nowrap">{renderStatusCell(pk)}</td>
                            <td className="px-2 py-2 text-center whitespace-nowrap">{renderLogCell(pk)}</td>
                          </>);
                        })()}
                        {certsOn && (
                          <td className="border-r border-border px-3 py-2 text-center whitespace-nowrap">
                            <CertCell state={certOf(String(plate))} onRetry={() => retryCertificate(String(plate))} />
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* شريط جماعي — يظهر لما يبقى فيه محدّد */}
            {tashyeekSelected.size > 0 && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2">
                <span className="text-xs font-bold text-ink">{tashyeekSelected.size} محددة</span>
                <div className="flex gap-2">
                  <button onClick={() => void copyBulk(tashyeekSelectedShareText(), "tashyeek")}
                    className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-ink transition hover:border-primary hover:text-primary">
                    {bulkCopied === "tashyeek" ? <Check size={13} className="text-primary" /> : <Copy size={13} />} {bulkCopied === "tashyeek" ? "تم النسخ" : "نسخ الكل"}
                  </button>
                  <button
                    onClick={() => void (shareParts?.which === "tashyeek"
                      ? sendSharePart(shareParts.parts, shareParts.idx, "tashyeek")
                      : shareBulk(tashyeekSelectedShareText(), "tashyeek"))}
                    className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-night transition hover:bg-primary/90">
                    <Share2 size={13} /> {shareParts?.which === "tashyeek"
                      ? `الجزء ${shareParts.idx + 1} من ${shareParts.parts.length}`
                      : "واتساب"}
                  </button>
                  <button onClick={deleteTashyeekSelected}
                    className="flex items-center gap-1.5 rounded-lg border border-danger/50 bg-danger/10 px-3 py-1.5 text-xs font-bold text-danger transition hover:bg-danger/20">
                    <Trash2 size={13} /> مسح الكل
                  </button>
                </div>
              </div>
            )}

          </div>
        ) : (
          <div className="rounded-xl border border-primary/30 bg-surface p-3 text-center">
            <p className="text-xs text-muted">لا يوجد تطابق بين ملف التشييك وقائمة الإحالة</p>
          </div>
        )
      )}

      {/* 📤 المشاركة والمسح — ٣ أزرار وتحت كل واحد مسحه (طلب المالك ١ أكتوبر ٢٠٢٦):
          الداتا والسجلات مع بعض · الداتا بس · السجلات بس. المشاركة المجمّعة بأعمدة
          موحّدة بالمعنى (النوع/الحي/…) فاللوحات تحت بعض وكل عمود تحته بيانات الاتنين. */}
      {(displayResults.length > 0 || (tashyeekResults?.length ?? 0) > 0) && (() => {
        const recs = displayTashyeek.map((x) => x.r);
        const hasData = displayResults.length > 0;
        const hasRecs = recs.length > 0;
        const when = sortCacheByMode[sortMode]?.sortedAt;
        // 📁 اسم الإكسيل = نوع الفرز + اسم ملف الإحالة («كلي الراجحي») — للكل (المالك «انشر للكل» ١١ أكتوبر).
        const refLabel = referralLabel([referralFile?.name, ...extraReferrals.map((e) => e.file?.name)]);
        const clearCls = "flex w-full items-center justify-center gap-2 rounded-xl border border-danger/50 bg-danger/5 py-2.5 text-sm font-bold text-danger transition hover:bg-danger/10";
        return (
          <div className="flex flex-col gap-2" dir="rtl">
            {hasData && hasRecs && (
              <>
                <ShareSortButton title="نتائج الفرز" label="مشاركة الداتا والسجلات"
                  fileName={shareFileName(sortMode === "new" ? "newAll" : "fullAll", when)}
                  excelName={referralShareName(sortMode === "new" ? "newAll" : "fullAll", refLabel, when) ?? undefined}
                  shareAllAtOnce
                  rows={() => buildDisplayShareObjects(displayResults, recs).rowObjects}
                  imageTable={() => buildSortImageTable(displayResults, recs)}
                  imageStyle="grid"
                  excelBlob={() => buildSortExcelBlob(displayResults, recs)} onShared={onSortShared} />
                <button onClick={clearAllResults} className={clearCls}>
                  <Trash2 size={15} /> مسح كل الفرز
                </button>
              </>
            )}
            {hasData && (
              <>
                <ShareSortButton title="نتائج الفرز" label="مشاركة نتيجة الداتا"
                  fileName={shareFileName(sortMode === "new" ? "new" : "full", when)}
                  excelName={referralShareName(sortMode === "new" ? "new" : "full", refLabel, when) ?? undefined}
                  shareAllAtOnce
                  rows={() => buildDisplayShareObjects(displayResults, []).rowObjects}
                  imageTable={() => buildSortImageTable(displayResults, [])}
                  imageStyle="grid"
                  excelBlob={() => buildSortExcelBlob(displayResults, [])} onShared={onSortShared} />
                <button onClick={clearMainResults} className={clearCls}>
                  <Trash2 size={15} /> مسح فرز الداتا
                </button>
              </>
            )}
            {hasRecs && (
              <>
                <ShareSortButton title="نتائج فرز السجلات" label="مشاركة نتيجة فرز السجلات"
                  fileName={shareFileName(sortMode === "new" ? "newRecords" : "fullRecords", when)}
                  excelName={referralShareName(sortMode === "new" ? "newRecords" : "fullRecords", refLabel, when) ?? undefined}
                  shareAllAtOnce
                  rows={() => buildDisplayShareObjects([], recs).rowObjects}
                  imageTable={() => buildSortImageTable([], recs)}
                  imageStyle="grid"
                  excelBlob={() => buildSortExcelBlob([], recs)} onShared={onSortShared} />
                <button onClick={clearTashyeekResults} className={clearCls}>
                  <Trash2 size={15} /> مسح فرز السجلات
                </button>
              </>
            )}
          </div>
        );
      })()}

      {/* ⑥.٥ مطلوب من أرقام الشاص — فرز شيت الشاص **برقم الشاص** على عمود الشاص في الإحالة (`ChassisResultsBox`) */}
      <ChassisResultsBox matches={chassisResults ?? []} />

      {/* ══════════════════════════════════════════════ */}
      {/* ⑦ PASTE SECTION — always at bottom */}
      {/* ══════════════════════════════════════════════ */}
      <div className="rounded-2xl border border-border bg-surface p-3 flex flex-col gap-3">
        <div>
          <h2 className="text-sm font-bold text-ink">لصق نصي</h2>
          <p className="text-xs text-muted">فرز لوحات على ملف الداتا</p>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="text-xs text-muted">الصق اللوحات هنا</label>
            {/* 🧹 «مسح الكل» بيمسح **اللوحات ونتيجة الفرز مع بعض** (طلب المالك
                ٢٤ سبتمبر ٢٠٢٦). قبل كده كان بيمسح النص بس، فنتيجة الفرز القديمة
                تفضل معروضة تحت لوحات اتمسحت — والمندوب يفتكرها بتاعة اللي
                هيلصقه بعد كده. */}
            {pasteText && (
              <button onClick={() => {
                setPasteText("");
                setPasteResults([]); setPasteRecordResults([]); setPasteSelected(new Set());
                wipePasteResults();
              }}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted hover:text-danger">
                <Trash2 size={13} /> مسح الكل
              </button>
            )}
          </div>
          {/* دوسة في أي مكان فاضي في المربع بترجّع لوحة المفاتيح (بعد ما المندوب
              يقفلها بزر الرجوع) — بتركّز على مربع الكتابة تاني. */}
          <div onClick={() => pasteRef.current?.focus()}>
            <textarea
              ref={pasteRef}
              value={pasteText}
              onChange={(e) => handlePasteInput(e.target.value)}
              placeholder={"اكتب أو الصق كل لوحة في سطر...\nمثال: أبح1234 أو GUR4560"}
              rows={6}
              dir="rtl"
              className="rtl-text w-full rounded-xl border border-border bg-surface-2 p-3 text-sm text-ink placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
        </div>

        {/* معاينة تحويل اللوحات الإنجليزية للعربي — عشان المندوب يتأكد إن التحويل
            صح قبل الفرز. بتظهر تلقائي أول ما يلصق لوحات فيها حروف إنجليزي. */}
        {pasteLatinCount > 0 && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-2.5">
            <p className="mb-1.5 text-[11px] font-bold text-primary">
              تحويل اللوحات الإنجليزية للعربي ({pasteLatinCount.toLocaleString("en-US")}) — راجعها قبل الفرز
            </p>
            <div className="flex max-h-44 flex-wrap gap-1.5 overflow-auto">
              {pastePreview.map((p, i) => (
                <span key={i} dir="ltr"
                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs ${p.hasLatin ? "border-primary/30 bg-surface" : "border-border bg-surface-2"}`}>
                  <span className="font-mono text-muted">{p.raw}</span>
                  {p.hasLatin && (
                    <>
                      <span className="text-muted">⟵</span>
                      <span dir="rtl" className="font-bold text-ink">{p.ar}</span>
                    </>
                  )}
                </span>
              ))}
            </div>
            {/* نسخ/مشاركة اللوحات المتعرَّبة فقط (بدون الإنجليزي) */}
            <div className="mt-2 flex gap-2 border-t border-primary/20 pt-2">
              <button onClick={() => void copyPasteArabic()}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-surface py-2 text-xs font-bold text-ink transition active:scale-95">
                {pasteArCopied ? <Check size={14} className="text-primary" /> : <Copy size={14} />}
                {pasteArCopied ? "اتنسخت" : "نسخ العربي"}
              </button>
              <button onClick={() => void shareTextViaChooser(pasteArabicText, "مشاركة اللوحات")}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary py-2 text-xs font-bold text-night transition active:scale-95">
                <Share2 size={14} /> مشاركة العربي
              </button>
            </div>
          </div>
        )}

        <button onClick={() => { if (!pasteBusy) void runPasteSort(); }} disabled={!pasteText.trim() || !pasteCanRun || pasteBusy}
          className="flex items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-night disabled:opacity-50">
          <ListFilter size={16} /> {pasteBusy ? "جاري الفرز..." : "فرز"}
        </button>

        {!pasteCanRun && <p className="text-xs text-alert">رفع «ملف الداتا» بالأعلى مطلوب أولاً.</p>}
        {pasteGroupMissed && pasteRan && !pasteBusy && (
          <p className="rounded-xl border border-alert/40 bg-alert/10 px-3 py-2 text-center text-[12px] font-bold text-alert">
            ⚠️ النت ضعيف — النتيجة طلعت من غير سجلات المجموعة. لما النت يرجع دوس «فرز» تاني.
          </p>
        )}

        {/* كل مصدر ليه ويندو لوحده وبعنوانه — الداتا المرفوعة وسجلات المندوب
            أعمدتهم مختلفة (السجلات فيها GPS والحي والتاريخ)، وخلطهم كان بيخلّي
            خانات السجلات تطلع فاضية. */}
        {pasteRan && pasteResults.length === 0 && (
          <p className="rounded-xl border border-border bg-surface-2 py-3 text-center text-sm font-bold text-muted">
            لا يوجد سيارات مطلوبة في الداتا
          </p>
        )}

        {pasteRan && pasteResults.length > 0 && (
          <>
            <h2 className="text-sm font-bold text-brand">نتيجة فرز لصق نصي</h2>
            <div className="rounded-xl border border-brand/40 bg-brand/5 overflow-hidden">
            <div className="flex items-center justify-between border-b border-brand/20 px-3 py-2">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 size={13} className="text-brand" />
                <span className="text-xs font-bold text-brand">ويندو الداتا — {pasteResults.length} لوحة مطلوبة</span>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={handleNearest} disabled={locating} title="ترتيب حسب الأقرب لموقعك"
                  className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] transition ${nearestActive ? "bg-primary text-night font-bold" : "border border-border bg-surface text-muted hover:text-primary"}`}>
                  <Navigation size={11} /> {locating ? "..." : "الأقرب"}
                </button>
                <button onClick={togglePasteAll}
                  className="flex items-center gap-1 rounded border border-border bg-surface px-2 py-1 text-[10px] text-muted hover:text-ink transition">
                  {pasteSelected.size === displayPaste.length && displayPaste.length > 0
                    ? <CheckSquare size={11} className="text-primary" /> : <Square size={11} />}
                  تحديد الكل
                </button>
                <button
                  onClick={() => setPasteZoom((z) => Math.max(z - 1, 0))}
                  disabled={pasteZoom === 0}
                  className="flex h-6 w-6 items-center justify-center rounded border border-border bg-surface text-muted disabled:opacity-30 hover:text-ink transition"
                >
                  <ZoomOut size={11} />
                </button>
                <span className="w-7 text-center text-[10px] text-muted">
                  {Math.round(ZOOM_LEVELS[pasteZoom] * 100)}%
                </span>
                <button
                  onClick={() => setPasteZoom((z) => Math.min(z + 1, ZOOM_LEVELS.length - 1))}
                  disabled={pasteZoom === ZOOM_LEVELS.length - 1}
                  className="flex h-6 w-6 items-center justify-center rounded border border-border bg-surface text-muted disabled:opacity-30 hover:text-ink transition"
                >
                  <ZoomIn size={11} />
                </button>
              </div>
            </div>

            <div ref={pastePinch} className="overflow-auto" style={{ maxHeight: "60vh", direction: "rtl", touchAction: "pan-x pan-y" }}>
              <div style={{ fontSize: `${ZOOM_LEVELS[pasteZoom] * 12}px`, minWidth: "max-content", width: "100%" }}>
                <table className="border-collapse w-full">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-surface-2 text-muted">
                      <th className="border-b border-l border-border px-2 py-1.5 text-center font-bold whitespace-nowrap">☐</th>
                      <th className="border-b border-l border-border px-2 py-1.5 text-center font-bold whitespace-nowrap">إجراءات</th>
                      <th className="border-b border-l border-border px-3 py-1.5 text-right font-bold whitespace-nowrap">رقم اللوحة</th>
                      {nearestActive && <th className="border-b border-l border-border px-3 py-1.5 text-right font-bold whitespace-nowrap">المسافة</th>}
                      {pasteShownCols.map((col) => (
                        <th key={col} data-loc={isLocationHeader(col) ? "" : undefined} className="border-b border-l border-border px-3 py-1.5 text-right font-bold whitespace-nowrap">
                          {col}
                        </th>
                      ))}
                      <th className="border-b border-l border-border px-2 py-1.5 text-center font-bold whitespace-nowrap">موقعها في الداتا</th>
                      <th className="border-b border-border px-2 py-1.5 text-center font-bold whitespace-nowrap">السجل</th>
                      {certsOn && <th className="border-b border-r border-border px-3 py-1.5 text-center font-bold whitespace-nowrap">شهايد</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {displayPaste.map((p, i) => {
                      const pasteKey = normalizePlate(bankPlateToArabic(p.converted));
                      const pasteColorIdx = pasteColorMap.get(pasteKey);
                      const pasteBg = pasteColorIdx !== undefined
                        ? DUPE_COLORS[pasteColorIdx].tw
                        : i % 2 === 0 ? "bg-surface" : "bg-surface-2/40";
                      const pasteDist = (p as { _dist?: number })._dist;
                      return (
                      <tr
                        key={i}
                        data-plate={p.converted}
                        className={`border-b border-border ${pasteSelected.has(i) ? "bg-primary/15" : pasteBg}`}
                      >
                        {/* التحديد أول عمود (بيفتح شريط المشاركة الجماعية على واتساب) */}
                        <td className="border-l border-border px-2 py-1.5 text-center">
                          <button onClick={() => togglePasteSel(i)} className="text-muted hover:text-primary transition">
                            {pasteSelected.has(i) ? <CheckSquare size={13} className="text-primary" /> : <Square size={13} />}
                          </button>
                        </td>
                        {/* ترقيم + نسخ/واتساب/حذف */}
                        <td className="border-l border-border px-2 py-1.5">
                          <div className="flex items-center gap-2 whitespace-nowrap">
                            <span className="text-[11px] font-bold text-muted">{i + 1}</span>
                            <button onClick={() => copyPasteRow(p, i)} title="نسخ" className="text-muted hover:text-primary transition">
                              {pasteCopiedIdx === i ? <Check size={12} className="text-primary" /> : <Copy size={12} />}
                            </button>
                            <button onClick={() => void shareTextViaChooser(pasteShareText(p))} title="واتساب" className="text-muted hover:text-primary transition">
                              <Share2 size={12} />
                            </button>
                            <button onClick={() => deletePasteResult(i)} title="حذف" className="text-muted hover:text-danger transition">
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                        <td className="border-l border-border px-3 py-1.5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-ink">{p.converted}</span>
                            {p.status === "fuzzy" && (
                              <span className="rounded-full bg-alert/20 px-1 py-0.5 font-bold text-alert leading-none" style={{ fontSize: "0.75em" }} title="تطابق تقريبي — راجع اللوحة">
                                تقريبية {p.similarity}%
                              </span>
                            )}
                          </div>
                        </td>
                        {nearestActive && (
                          <td className="border-l border-border px-3 py-1.5 font-bold text-primary whitespace-nowrap">
                            {pasteDist != null && pasteDist !== Infinity ? formatDistanceKm(pasteDist) : "—"}
                          </td>
                        )}
                        {pasteShownCols.map((col) => {
                          const v = String(p.row[col] ?? "");
                          const link = gpsCellToLink(v);
                          return (
                            <td key={col} data-loc={isLocationHeader(col) ? "" : undefined} className="border-l border-border px-3 py-1.5 whitespace-nowrap">
                              {link ? (
                                <a href={labeledGpsLink(link, [p.row], p.converted)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-primary underline">📍 خريطة</a>
                              ) : v.trim() ? (
                                <span className="text-ink">{v}</span>
                              ) : (
                                <span className="text-muted">—</span>
                              )}
                            </td>
                          );
                        })}
                        {/* موقعها في الداتا (لوحات اللصق بتطابق ملف الداتا فليها موضع) */}
                        <td className="border-l border-border px-2 py-1.5 text-center">
                          <button onClick={() => void showNeighbors({ dataRow: p.row, refPlateNorm: pasteKey, dataIdx: p.dataIdx } as unknown as MatchResult)} disabled={neighborsLoading}
                            title="شوف موقعها بين الجيران في الداتا"
                            className="inline-flex items-center gap-0.5 rounded-lg bg-brand/15 px-2 py-1 text-[11px] font-bold text-brand hover:bg-brand/25 transition disabled:opacity-50">
                            <MapPin size={12} /> {neighborsLoading ? "..." : "موقعها"}
                          </button>
                        </td>
                        <td className="px-2 py-1.5 text-center whitespace-nowrap">{renderLogCell(pasteKey)}</td>
                        {certsOn && (
                          <td className="border-r border-border px-3 py-1.5 text-center whitespace-nowrap">
                            <CertCell state={certOf(p.converted)} onRetry={() => retryCertificate(p.converted)} />
                          </td>
                        )}
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

            </div>
            </div>

            {/* شريط جماعي — يظهر لما يبقى فيه محدّد */}
            {pasteSelected.size > 0 && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2">
                <span className="text-xs font-bold text-ink">{pasteSelected.size} محددة</span>
                <div className="flex gap-2">
                  <button onClick={sharePasteSelected}
                    className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-night transition hover:bg-primary/90">
                    <Share2 size={13} /> واتساب
                  </button>
                  <button onClick={deletePasteSelected}
                    className="flex items-center gap-1.5 rounded-lg border border-danger/50 bg-danger/10 px-3 py-1.5 text-xs font-bold text-danger transition hover:bg-danger/20">
                    <Trash2 size={13} /> مسح الكل
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {/* لوحات ملصوقة سبق تشييكها — تطابق ضد شيت السجلات (صوت/يدوي)، منفصلة
            عن جدول ملف الداتا (أعمدة مختلفة) وعن شرط pasteResults.length > 0
            عشان تظهر حتى لو اللوحة مش موجودة في ملف الداتا أصلاً. */}
        {pasteRan && pasteRecordResults.length === 0 && tashyeekTable && (
          <p className="rounded-xl border border-border bg-surface-2 py-3 text-center text-sm font-bold text-muted">
            لا يوجد سيارات مطلوبة في السجلات
          </p>
        )}

        {pasteRan && pasteRecordResults.length > 0 && (
              <div className="rounded-xl border border-brand/40 bg-brand/5 overflow-hidden">
                <div className="flex items-center justify-between border-b border-brand/20 bg-brand/10 px-3 py-2">
                  <span className="text-xs font-bold text-brand">
                    {pasteRecordColorMap.unique < pasteRecordResults.length
                      ? `ويندو السجلات — ${pasteRecordColorMap.unique} لوحة سبق تشييكها (${pasteRecordResults.length} مرة)`
                      : `ويندو السجلات — ${pasteRecordResults.length} لوحة سبق تشييكها`}
                  </span>
                </div>
                <div ref={pastePinch2} className="overflow-auto" style={{ maxHeight: "50vh", direction: "rtl", touchAction: "pan-x pan-y" }}>
                  <table className="border-collapse w-full text-xs">
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-surface-2 text-muted">
                        <th className="border-b border-l border-border px-2 py-1.5 text-center font-bold whitespace-nowrap">إجراءات</th>
                        <th className="border-b border-l border-border px-3 py-1.5 text-right font-bold whitespace-nowrap">رقم اللوحة</th>
                        {pasteRecordShownCols.map((col) => (
                          <th key={col} data-loc={isLocationHeader(col) ? "" : undefined} className="border-b border-l border-border px-3 py-1.5 text-right font-bold whitespace-nowrap">
                            {col}
                          </th>
                        ))}
                        {certsOn && <th className="border-b border-r border-border px-3 py-1.5 text-center font-bold whitespace-nowrap">شهايد</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {pasteRecordResults.map((p, i) => {
                        const recColor = pasteRecordColorMap.map.get(normalizePlate(bankPlateToArabic(p.converted)));
                        return (
                        <tr key={i} data-plate={p.converted} className={`border-b border-border ${recColor !== undefined ? DUPE_COLORS[recColor].tw : i % 2 === 0 ? "bg-surface" : "bg-surface-2/40"}`}>
                          {/* ترقيم + نسخ/واتساب — أول عمود */}
                          <td className="border-l border-border px-2 py-1.5">
                            <div className="flex items-center gap-2 whitespace-nowrap">
                              <span className="text-[11px] font-bold text-muted">{i + 1}</span>
                              <button onClick={() => copyPasteRecordRow(p, i)} title="نسخ" className="text-muted hover:text-primary transition">
                                {pasteRecordCopiedIdx === i ? <Check size={12} className="text-primary" /> : <Copy size={12} />}
                              </button>
                              <button onClick={() => void shareTextViaChooser(withLocationLink(buildRowSummaryText(buildPasteRecordRowObject(p)), rawGpsOfPaste(p)))} title="واتساب" className="text-muted hover:text-primary transition">
                                <Share2 size={12} />
                              </button>
                            </div>
                          </td>
                          <td className="border-l border-border px-3 py-1.5 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-ink">{p.converted}</span>
                              {p.status === "fuzzy" && (
                                <span className="rounded-full bg-alert/20 px-1 py-0.5 font-bold text-alert leading-none" style={{ fontSize: "0.75em" }} title="تطابق تقريبي — راجع اللوحة">
                                  تقريبية {p.similarity}%
                                </span>
                              )}
                            </div>
                          </td>
                          {pasteRecordShownCols.map((col) => {
                            const v = String(p.row[col] ?? "");
                            const link = gpsCellToLink(v); // ينظّف روابط الاتجاهات/&amp; ويحوّل الإحداثيات
                            return (
                              <td key={col} data-loc={isLocationHeader(col) ? "" : undefined} className="border-l border-border px-3 py-1.5 whitespace-nowrap">
                                {link ? (
                                  <a href={link} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-primary underline">📍 خريطة</a>
                                ) : v ? (
                                  <span className="text-ink">{v}</span>
                                ) : (
                                  <span className="text-muted">—</span>
                                )}
                              </td>
                            );
                          })}
                          {certsOn && (
                            <td className="border-r border-border px-3 py-1.5 text-center whitespace-nowrap">
                              <CertCell state={certOf(p.converted)} onRetry={() => retryCertificate(p.converted)} />
                            </td>
                          )}
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

        {/* 📤 مشاركة ومسح اللصق — ٣ أزرار وتحت كل واحد مسحه، زي نتيجة «فرز» بالظبط
            (المالك ١ أكتوبر ٢٠٢٦ — المندوب اللي بيفرز باللصق كان لسه شايف الزرارين القدام). */}
        {pasteRan && (pasteResults.length > 0 || pasteRecordResults.length > 0) && (() => {
          const hasData = pasteResults.length > 0;
          const hasRecs = pasteRecordResults.length > 0;
          const when = pasteResultsCache?.sortedAt;
          // 📁 «لصق نصي الراجحي» — اسم ملف الإحالة اللي في الصفحة (للكل).
          const refLabel = referralLabel([referralFile?.name, ...extraReferrals.map((e) => e.file?.name)]);
          const dataShare = () => pasteShareOf(displayPaste.map((p) => buildPasteRowObject(p)), displayPaste.map((p) => pasteKeyOf(p.converted)));
          const recShare = () => pasteShareOf(pasteRecordResults.map((p) => buildPasteRecordRowObject(p)), pasteRecordResults.map((p) => pasteKeyOf(p.converted)));
          const clearCls = "flex w-full items-center justify-center gap-2 rounded-xl border border-danger/50 bg-danger/5 py-2.5 text-sm font-bold text-danger transition hover:bg-danger/10";
          return (
            <div className="flex flex-col gap-2">
              {hasData && hasRecs && (
                <>
                  <ShareSortButton title="نتائج اللصق" label="مشاركة لصق نصي للكل"
                    fileName={shareFileName("pasteAll", when)}
                    excelName={referralShareName("pasteAll", refLabel, when) ?? undefined}
                    shareAllAtOnce
                    rows={() => pasteAllShareOf().rows}
                    excelBlob={() => { const sh = pasteAllShareOf(); return buildSortBlobBestEffort(sh.rows, "نتائج اللصق", sh.rowColors); }}
                    imageTable={() => pasteShareImage(pasteAllShareOf())} onShared={onSortShared} />
                  <button onClick={clearAllPasteResults} className={clearCls}>
                    <Trash2 size={15} /> مسح كل الفرز
                  </button>
                </>
              )}
              {hasData && (
                <>
                  <ShareSortButton title="نتائج اللصق" label="مشاركة لصق نصي داتا"
                    fileName={shareFileName("paste", when)}
                    excelName={referralShareName("paste", refLabel, when) ?? undefined}
                    shareAllAtOnce
                    rows={() => dataShare().rows}
                    excelBlob={() => { const sh = dataShare(); return buildSortBlobBestEffort(sh.rows, "نتائج اللصق", sh.rowColors); }}
                    imageTable={() => pasteShareImage(dataShare())} onShared={onSortShared} />
                  <button onClick={clearPasteResults} className={clearCls}>
                    <Trash2 size={15} /> مسح فرز الداتا
                  </button>
                </>
              )}
              {hasRecs && (
                <>
                  <ShareSortButton title="لوحات سبق تشييكها" label="مشاركة لصق نصي سجلات"
                    fileName={shareFileName("pasteRecords", when)}
                    excelName={referralShareName("pasteRecords", refLabel, when) ?? undefined}
                    shareAllAtOnce
                    rows={() => recShare().rows}
                    excelBlob={() => { const sh = recShare(); return buildSortBlobBestEffort(sh.rows, "لوحات سبق تشييكها", sh.rowColors); }}
                    imageTable={() => pasteShareImage(recShare())} onShared={onSortShared} />
                  <button onClick={clearPasteRecordResults} className={clearCls}>
                    <Trash2 size={15} /> مسح فرز السجلات
                  </button>
                </>
              )}
            </div>
          );
        })()}

        <LocationNeighborsModal view={neighborView} onClose={() => setNeighborView(null)} />

        {/* نافذة سجل السيارة — تواريخ الظهور + الإجراءات + تسجيل نتيجة */}
        {historyPlate && (() => {
          const row = matchedResults.find((r) => rowPlateNorm(r) === historyPlate);
          const dataRow = row?.dataRow;
          const locCol = dataTable ? detectLocationColumn(dataTable.headers) : null;
          const addrCol = dataTable?.headers.find((h) => /العنوان|عنوان|الشارع|شارع|address|street/i.test(h)) ?? null;
          const loc = [locCol ? dataRow?.[locCol] : "", addrCol ? dataRow?.[addrCol] : ""]
            .map((v) => String(v ?? "").trim()).filter(Boolean).join(" — ");
          // سطر وصف مختصر: أول ٣ أعمدة نتيجة فيها قيمة (بدون GPS/الروابط).
          const sub = row
            ? allResultCols
                .filter((rc) => !/gps|خريطة|موقع/i.test(rc.label))
                .map((rc) => String(cellValue(rc.source === "data" ? row.dataRow : row.referralRow, rc)).trim())
                .filter((v) => v && !gpsCellToLink(v))
                .slice(0, 3)
                .join(" · ")
            : undefined;
          // هل ظهرت في سجلات تشييكه (شافها بعينه)؟ من شيت السجلات لو محمّل.
          let seen: string | null = null;
          if (tashyeekTable && tashyeekPlateCol) {
            const hit = tashyeekTable.rows.find((tr) => normalizePlate(bankPlateToArabic(String(tr[tashyeekPlateCol] ?? ""))) === historyPlate);
            if (hit) {
              const dCol = tashyeekTable.headers.find((h) => /تاريخ|date/i.test(h));
              const raw = dCol ? String(hit[dCol] ?? "").trim() : "";
              seen = /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : (raw || todayStr());
            }
          }
          return (
            <PlateHistoryModal
              plate={historyPlate}
              entry={history.get(historyPlate) ?? null}
              today={todayStr()}
              subtitle={sub}
              location={loc || undefined}
              seenInChecks={seen}
              onSetStatus={(st) => { void applyPlateStatus(historyPlate, st); setHistoryPlate(null); }}
              onSaveNote={(note) => { void applyPlateNote(historyPlate, note); }}
              onClose={() => setHistoryPlate(null)}
            />
          );
        })()}
      </div>
    </div>
  );
}
