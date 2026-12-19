"use client";

/**
 * تبويب «فرز» — للمشترك **صوت VoiceX فقط** بس.
 * =============================================================================
 * المشترك ده مالوش صفحة الفرز الأساسية، فبيحتاج نفس الخدمة مصغّرة جوّه صفحة
 * التشييك: يرفع شيت إحالة، ويفرزه على **سجلاته هو** (اللي سجّلها بصوته)، ويطلع
 * السيارات المطلوبة للسحب بكل بياناتها + يشاركها.
 *
 * ⚠️ محرّك المطابقة **هو هو** بتاع صفحة الفرز الأساسية بالحرف
 * (`buildReferralIndex` + `matchChunkAgainstIndex` من `lib/plateParser`) — عشان
 * النتيجة تطلع مطابقة تماماً، ومنعملش محرّك تاني يفترق عنه مع الوقت.
 * و**تام بس** (`88, false`) زي الأساسية — التقريبي هنا كان بياخد ١٩ ثانية.
 *
 * وضعان زي صفحة الفرز:
 *  • **جديد** = لوحات الإحالة اللي **مش** في ملف التشييك → تتفرز على السجلات.
 *  • **كلي**  = كل لوحات الإحالة → تتفرز على السجلات.
 * + مربع لصق نصّي: لوحات مكتوبة → تتطابق على السجلات.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isLocationHeader } from "@/lib/locationPrivacy";
import { copyMemberData } from "@/lib/memberShareGuard";
import { ListFilter, Loader2, Share2, Trash2, ClipboardPaste, Search, FileSpreadsheet, Image as ImageIcon,
  CheckSquare, Square, Copy, Check, Navigation, ZoomIn, ZoomOut, SlidersHorizontal, ChevronDown, Lock} from "lucide-react";
import { toggleColumn, type OrderMode } from "@/lib/columnOrder";
import { voiceSortTable, voiceSortGroups, recordRowForSort, VS_PLATE_COL, loadVoiceSortOrder, saveVoiceSortOrder, loadVoiceSortMode, saveVoiceSortMode } from "@/lib/voiceSortColumns";
import { matchPastedOnRecords, pasteDupColors, VS_DUP_COLORS } from "@/lib/voicePaste";
import FileUploadBox from "@/components/FileUploadBox";
import CertCell from "@/components/CertCell";
import { useCertsEnabled, useCertStates, retryCertificate } from "@/lib/certificateBatch";
import { detectArabicPlateColumn,
  buildReferralIndex,
  matchChunkAgainstIndex,
  detectPlateColumn,
  normalizePlate,
  bankPlateToArabic,
  tokenizePastedPlates,
  type MatchResult,
} from "@/lib/plateParser";
import { buildExcelBlob, shareExcelBlob, parseExcelFile, type ExcelTable } from "@/lib/excel";
import { renderTableImages } from "@/lib/plateImage";
import { shareImageWithText, shareTextViaChooser } from "@/lib/share";
import { gpsService, extractLatLngFromMapsLink, haversineKm, formatDistanceKm, type GpsCoords } from "@/lib/gps";
import { useNearestShareOn, pickShareIndexes } from "@/lib/nearestShare";
import { syncMyGroupFiles, loadLocalGroupFiles, type LocalGroupFile } from "@/lib/groupDataFiles";
import { iterateRows } from "@/lib/dataStore";
import {
  saveUploadedFile,
  getUploadedFile,
  deleteUploadedFile,
} from "@/lib/idb";
import { recordsToRows, fetchGroupRecordRows, createGroupRowsCache, REC_PLATE_COL, type GroupPlateRow } from "@/lib/voiceOnlyRecords";
import { addColumnOnce } from "@/lib/recordArea";
import { getRecordsEntries, buildRecordsTableFromCollapsed, getRecordsSummary } from "@/lib/recordsSheet";
import { getChassisRecords, matchChassisRecordsAgainstReferrals, type ChassisSortMatch } from "@/lib/chassisRecords";
import ChassisResultsBox from "@/components/ChassisResultsBox";
import { onFieldChecksChanged } from "@/lib/idb";
import RecordsSheetBox from "@/components/RecordsSheetBox";
import { supabase } from "@/lib/supabaseClient";
import { fetchMyGroupsNames } from "@/lib/groupNames";
import { combinedCheckPlates, loadAllCheckSources } from "@/lib/checkSheets";
import {
  fetchTeamDataState, downloadTeamData, uploadTeamData, deleteTeamData,
  needsTeamDataRefresh, TEAM_DATA_SLOT, type TeamDataState,
} from "@/lib/teamData";

/** سلوت الإحالة بتاعة المشترك صوت-فقط — نفس نمط `local:check`. */
const REF_SLOT = "voice-referral";
const AGENT = "local";

/** عمود اللوحة المصطنع في صفوف السجلات (السجل مش جدول إكسيل، فبنلفّه). */
type SortMode = "new" | "full";

export interface VoiceOnlySortProps {
  /** ملف التشييك المحمّل في الصفحة — لازم لوضع «جديد» (الإحالة ناقص التشييك). */
  checkTable: ExcelTable | null;
}

export default function VoiceOnlySort({ checkTable }: VoiceOnlySortProps) {
  const [refTable, setRefTable] = useState<ExcelTable | null>(null);
  const [refFile, setRefFile] = useState<File | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>("new");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<MatchResult[]>([]);
  const [scanned, setScanned] = useState<number | null>(null); // كام لوحة اتفرزت (جديد/كلي)
  const [ran, setRan] = useState(false);                       // اتعمل فرز خلاص؟
  const [pasteText, setPasteText] = useState("");
  const [pasteResults, setPasteResults] = useState<MatchResult[]>([]);
  const [pasteRan, setPasteRan] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);

  // ── تحميل شيت الإحالة المحفوظ (بيفضل بعد إعادة فتح التطبيق) ────────────────
  // وبيتعاد لو المندوب فتح ملف إكسيل من واتساب واختار «أضف لخانة الإحالة» —
  // من غير كده الخانة تفضل فاضية لحد ما يطلع من الصفحة ويرجع.
  useEffect(() => {
    const load = () => {
      getUploadedFile(AGENT, REF_SLOT)
        .then((rec) => {
          if (!rec) return;
          setRefTable({ headers: rec.headers, rows: rec.rows });
          setRefFile(new File([rec.fileBlob ?? new Blob()], rec.fileName, {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          }));
        })
        .catch(() => {});
    };
    load();
    const onUpdate = (e: Event) => {
      const slot = (e as CustomEvent<{ slot?: string }>).detail?.slot;
      if (!slot || slot === REF_SLOT) load();
    };
    window.addEventListener("idbFileUpdated", onUpdate);
    return () => window.removeEventListener("idbFileUpdated", onUpdate);
  }, []);

  const refPlateCol = useMemo(
    () => (refTable ? detectPlateColumn(refTable.headers, refTable.rows) : null),
    [refTable],
  );

  /**
   * عدد اللوحات **الفعلية** في شيت الإحالة (مش عدد الصفوف). بيتعرض في المربع
   * عشان المندوب يكتشف فوراً لو رفع ورقة غلط — نفس الإشارة اللي كشفت مشكلة
   * ملف فيه ورقة «تشييك» فاضية والداتا في ورقة تانية.
   */
  const refPlateCount = useMemo(() => {
    if (!refTable || !refPlateCol) return null;
    let n = 0;
    for (const row of refTable.rows) {
      if (normalizePlate(bankPlateToArabic(String(row[refPlateCol] ?? "")))) n++;
    }
    return n;
  }, [refTable, refPlateCol]);

  /** لوحات ملف التشييك مطبّعة — لطرحها في وضع «جديد». */
  // لوحات التشييك = الملف الأساسي + كل الملفات الإضافية (زر «+»)، عشان «جديد»
  // مايعتبرش إحالة المندوب رافعها كملف تشييك إضافي «جديدة» كل مرة.
  const [checkSet, setCheckSet] = useState<Set<string>>(new Set());

  /**
   * داتا المجموعة — المشترك صوت-فقط صفحة الفرز مقفولة عنده، فبتوصله هنا.
   * بيفرز عليها زي أي داتا، ومايقدرش يفتحها ولا يحمّلها ولا يمسحها (مافيش أي
   * زرار أصلاً). «off» = الميزة مقفولة للمجموعة ⇒ التبويب زي ما هو بالظبط.
   */
  const [teamRows, setTeamRows] = useState<Record<string, string>[] | null>(null);
  const [teamPlateCol, setTeamPlateCol] = useState<string | null>(null);
  const [teamPlateCount, setTeamPlateCount] = useState<number | null>(null);
  const [teamState, setTeamState] = useState<TeamDataState>({ role: "off", team: null, file: null, open: false });
  const [teamBusy, setTeamBusy] = useState(false);
  const [teamMsg, setTeamMsg] = useState<string | null>(null);
  const [teamTick, setTeamTick] = useState(0);
  /**
   * 📂 ملفات الداتا من مسئول المجموعة اللي ليا (المالك ٦ نوفمبر ٢٠٢٦ — `lib/groupDataFiles.ts`): بتتفرز مع سجلاتي وداتا
   * المجموعة. الكبير صفوفه على الجهاز وبيتقري دفعات وقت الفرز (مابيتحمّلش كله في الذاكرة).
   */
  const [groupFiles, setGroupFiles] = useState<LocalGroupFile[]>([]);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const local = await loadLocalGroupFiles().catch(() => [] as LocalGroupFile[]);
      if (!cancelled) setGroupFiles(local);
      const r = await syncMyGroupFiles().catch(() => null);
      if (!cancelled && r) setGroupFiles(r.files);
    })();
    return () => { cancelled = true; };
  }, [teamTick]);
  /** صفوف ملفات المسئول دفعة دفعة — بعمود اللوحة بتاع كل ملف في `REC_PLATE_COL` (نفس شكل صفوف داتا المجموعة). */
  const eachGroupFileChunk = useCallback(async (fn: (rows: Record<string, string>[]) => void) => {
    for (const g of groupFiles) {
      const st = g.state;
      const pc = st.streamMeta?.plateCol || detectArabicPlateColumn(st.table.headers) || detectPlateColumn(st.table.headers, st.table.rows);
      if (!pc) continue;
      const tag = (rs: Record<string, string>[]) => rs.map((r) => ({ ...r, [REC_PLATE_COL]: String(r[pc] ?? "") }));
      if (st.streamed) {
        await iterateRows(async (batch) => { fn(tag(batch)); await new Promise<void>((res) => setTimeout(res, 0)); }, { slot: g.slot }).catch(() => {});
      } else fn(tag(st.table.rows));
    }
  }, [groupFiles]);
  // 👥 أنا مين ومجموعتي مين — عشان الفرز يدخّل سجلات زمايلي (طلب المالك ١ أكتوبر ٢٠٢٦).
  const [me, setMe] = useState<{ id: string; name: string; names: Record<string, string>; inTeam: boolean }>(
    { id: "", name: "", names: {}, inTeam: false });
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data: au } = await supabase.auth.getUser();
        const uid = au.user?.id;
        if (!uid) return;
        const { data: prof } = await supabase.from("profiles").select("username, team").eq("id", uid).single();
        const pr = prof as { username?: string; team?: string | null } | null;
        if (!pr?.team) { if (!cancelled) setMe({ id: uid, name: pr?.username ?? "", names: {}, inTeam: false }); return; }
        // 👥 أسامي أعضاء كل مجموعاتي — الفرز بقى على المجموعتين (lib/groupNames.ts)
        const names = await fetchMyGroupsNames(supabase);
        if (!cancelled) setMe({ id: uid, name: pr.username ?? "", names, inTeam: true });
      } catch { /* أوفلاين — الفرز على سجلاتي بيكمّل عادي */ }
    })();
    return () => { cancelled = true; };
  }, []);

  /**
   * 👥 سجلات زمايل المجموعة المطابقة للوحات دي — من السيرفر (match_group_plates،
   * مربوطة بزرار «مشاركة السجلات») زي صفحة الفرز العادية. مش في مجموعة ⇒ ولا حاجة.
   */
  const groupRowsFor = useCallback(async (norms: string[]): Promise<Record<string, string>[]> => {
    if (!me.inTeam || !me.id || norms.length === 0) return [];
    const uniq = [...new Set(norms)];
    return fetchGroupRecordRows(
      (from, to) => supabase.rpc("match_group_plates", { p_norms: uniq }).range(from, to) as unknown as
        PromiseLike<{ data: GroupPlateRow[] | null; error: unknown }>,
      me.id, me.names,
    );
  }, [me]);
  // ⚡ كاش سجلات المجموعة — التحميل المسبق بيخلّي الفرز مايستناش السيرفر.
  const groupCache = useMemo(() => createGroupRowsCache(groupRowsFor), [groupRowsFor]);
  const [groupPending, setGroupPending] = useState(false);
  // رقم آخر فرز/لصق — نتيجة سجلات المجموعة لفرز قديم ماتتحطّش على نتيجة أحدث.
  const sortRunRef = useRef(0);
  const pasteRunRef = useRef(0);
  // الصفوف اللي المندوب حذفها قبل ما سجلات المجموعة توصل — ماترجعش لما تتضاف.
  const sortRemovedRef = useRef<Set<object>>(new Set());
  const pasteRemovedRef = useRef<Set<object>>(new Set());

  /**
   * 🗂️ مربع «شيت السجلات» (`components/RecordsSheetBox.tsx`) — المالك (٢١ أكتوبر ٢٠٢٦): «المستخدم يشوف ان فيه شيت
   * سجلات قدامه وبيفرز عليه وعدد اللوحات … يقدر يفتحو او يشاركه عادي بس ميستبدلوش». نفس السجلات اللي الفرز بيقراها،
   * وبيتحدّث لوحده مع أي تصدير/مسح (`onFieldChecksChanged`).
   */
  const [recEntries, setRecEntries] = useState<Awaited<ReturnType<typeof getRecordsEntries>> | null>(null);
  useEffect(() => {
    let alive = true;
    let t: ReturnType<typeof setTimeout> | null = null;
    const load = () => {
      void getRecordsEntries().then((e) => { if (alive) setRecEntries(e); }).catch(() => { if (alive) setRecEntries([]); });
      void getRecordsSummary().then((sm) => { if (alive) setRecSummary({ ...sm, chassis: getChassisRecords().length }); }).catch(() => {});
    };
    load();
    const off = onFieldChecksChanged(() => { if (t) clearTimeout(t); t = setTimeout(load, 600); });
    return () => { alive = false; off(); if (t) clearTimeout(t); };
  }, []);
  const recSheet = useMemo(() => (recEntries ? buildRecordsTableFromCollapsed(recEntries, me.name) : null), [recEntries, me.name]);
  const [recSummary, setRecSummary] = useState<{ check: number; mj: number; chassis: number } | null>(null);
  /**
   * 🔩 **الشاص برقم الشاص** — المالك (٢١ أكتوبر ٢٠٢٦): «يفرز علي كل السجلات صوتي ويدوي وشاص والشاص يفرز برقم الشاص
   * والصوتي واليدوي يفرز برقم اللوحه». نفس صفحة الفرز: شيت الشاص على عمود الشاص في الإحالة (`ChassisResultsBox`).
   */
  const [chassisMatches, setChassisMatches] = useState<ChassisSortMatch[]>([]);

  /** سجلاتي — وعليها اسمي لو أنا في مجموعة (عشان تتفرّق عن سجلات زمايلي في النتيجة). */
  const myRows = useCallback((entries: Parameters<typeof recordsToRows>[0]) => {
    const rows = recordsToRows(entries);
    return me.inTeam ? rows.map((r) => ({ ...r, "المندوب": me.name })) : rows;
  }, [me]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const state = await fetchTeamDataState();
      if (cancelled) return;
      setTeamState(state);
      if (state.role === "off") { setTeamRows(null); return; }
      const local = await getUploadedFile("local", TEAM_DATA_SLOT).catch(() => null);
      if (!state.file) {
        if (local) await deleteUploadedFile("local", TEAM_DATA_SLOT).catch(() => {});
        setTeamRows(null);
        return;
      }
      let table = local ? { headers: local.headers, rows: local.rows } : null;
      if (needsTeamDataRefresh(local?.uploadedAt ?? null, state.file.updatedAt)) {
        const blob = await downloadTeamData(state.file.path);
        if (blob) {
          const file = new File([blob], state.file.fileName, { type: blob.type });
          const parsed = await parseExcelFile(file).catch(() => null);
          if (parsed) {
            table = { headers: parsed.headers, rows: parsed.rows };
            await saveUploadedFile({
              key: `local:${TEAM_DATA_SLOT}`, agentId: "local", slot: TEAM_DATA_SLOT,
              fileName: state.file.fileName, headers: parsed.headers, rows: parsed.rows,
              uploadedAt: state.file.updatedAt, fileBlob: file,
            });
          }
        }
      }
      if (cancelled || !table) return;
      const col = detectArabicPlateColumn(table.headers) ?? detectPlateColumn(table.headers, table.rows);
      setTeamRows(table.rows);
      setTeamPlateCol(col);
      setTeamPlateCount(state.file.plateCount ?? null);
    })();
    return () => { cancelled = true; };
  }, [teamTick]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const set = combinedCheckPlates(await loadAllCheckSources());
      if (!cancelled) setCheckSet(set);
    })();
    return () => { cancelled = true; };
  }, [checkTable]);

  async function handleParsed(table: ExcelTable, file: File) {
    setRefTable(table);
    setRefFile(file);
    setResults([]); setRan(false); setScanned(null); setChassisMatches([]);
    try {
      await saveUploadedFile({
        key: `${AGENT}:${REF_SLOT}`, agentId: AGENT, slot: REF_SLOT,
        fileName: file.name, headers: table.headers, rows: table.rows,
        uploadedAt: new Date().toISOString(), fileBlob: file,
      });
    } catch { /* التخزين اتقفل — الفرز لسه شغّال على النسخة اللي في الذاكرة */ }
  }

  async function handleClearFile() {
    setRefTable(null); setRefFile(null);
    setResults([]); setRan(false); setScanned(null); setChassisMatches([]);
    try { await deleteUploadedFile(AGENT, REF_SLOT); } catch { /* ignore */ }
  }

  // ── الفرز ─────────────────────────────────────────────────────────────────
  // ⚡ أول ما الإحالة تجهز: نبدأ نجيب سجلات المجموعة لكل لوحاتها في الخلفية
  //    («جديد» جزء منها) — فلما المندوب يدوس «ابدأ الفرز» تكون غالباً وصلت.
  useEffect(() => {
    if (!me.inTeam || !refTable || !refPlateCol) return;
    groupCache.prefetch(refTable.rows.map((row) => normalizePlate(bankPlateToArabic(String(row[refPlateCol] ?? "")))));
  }, [me.inTeam, refTable, refPlateCol, groupCache]);

  const runSort = useCallback(async () => {
    if (!refTable || !refPlateCol || busy) return;
    setBusy(true);
    const run = ++sortRunRef.current;
    sortRemovedRef.current = new Set();
    try {
      // نفس اللوحة في نفس الدقيقة = تشييك واحد ⇒ نتيجة واحدة مش ٨. (⚡ من السجلات الجاهزة في الذاكرة — `lib/recordsSheet.ts`)
      const entries = await getRecordsEntries();
      setRecEntries(entries);

      // وضع «جديد»: نشيل من الإحالة أي لوحة موجودة أصلاً في ملف التشييك.
      const pool = sortMode === "new"
        ? refTable.rows.filter((row) => {
            const n = normalizePlate(bankPlateToArabic(String(row[refPlateCol] ?? "")));
            return n ? !checkSet.has(n) : false;
          })
        : refTable.rows;
      setScanned(pool.length);
      const index = buildReferralIndex(pool, refPlateCol);

      // الفرز على **سجلاته + سجلات زمايل المجموعة + داتا المجموعة** (لو المسئول
      // رافع). كله بيتحوّل لنفس شكل الصفوف عشان يعدّي على نفس محرّك المطابقة.
      const mine = myRows(entries);
      const teamDataRows = teamRows && teamPlateCol
        ? teamRows.map((r) => ({ ...r, [REC_PLATE_COL]: String(r[teamPlateCol] ?? "") }))
        : [];
      // ⚡ نتيجة سجلاتي (وداتا المجموعة) **على طول** — من غير ما نستنى السيرفر.
      //    **تام بس** (88, false) زي صفحة الفرز الأساسية — التقريبي كان ١٩ ثانية.
      // 📂 + ملفات الداتا من المسئول اللي ليا — دفعة دفعة (الكبير مابيتحمّلش كله في الذاكرة)
      const gfMatches: MatchResult[] = [];
      await eachGroupFileChunk((rows) => { for (const m of matchChunkAgainstIndex(rows, REC_PLATE_COL, index, 88, false)) gfMatches.push(m); });
      if (run !== sortRunRef.current) return;
      setResults([...matchChunkAgainstIndex([...mine, ...teamDataRows], REC_PLATE_COL, index, 88, false), ...gfMatches]);
      // 🔩 الشاص برقم الشاص — على الإحالة كلها (زي صفحة الفرز في «جديد» و«كلي»)
      setChassisMatches(matchChassisRecordsAgainstReferrals(getChassisRecords(), [{ headers: refTable.headers, rows: refTable.rows }]));
      setRecSummary((sm) => (sm ? { ...sm, chassis: getChassisRecords().length } : sm));
      setRan(true);
      setBusy(false);
      if (!me.inTeam) return;

      // 👥 سجلات زمايلي تتضاف أول ما توصل — غالباً جاهزة من التحميل المسبق.
      setGroupPending(true);
      const groupRows = await groupCache.get(
        pool.map((row) => normalizePlate(bankPlateToArabic(String(row[refPlateCol] ?? "")))));
      if (run !== sortRunRef.current) return;   // فرز أحدث بدأ أو النتيجة اتمسحت
      if (groupRows.length) {
        const removed = sortRemovedRef.current;
        // القايمة اتغيّرت (زادت سجلات الزمايل) — تحديد اتعمل قبلها كان بيبعت جزء منها بس.
        setSel(new Set());
        setResults([...matchChunkAgainstIndex([...mine, ...groupRows, ...teamDataRows], REC_PLATE_COL, index, 88, false), ...gfMatches]
          .filter((m) => !(m.dataRow && removed.has(m.dataRow))));
      }
    } finally {
      if (run === sortRunRef.current) { setBusy(false); setGroupPending(false); }
    }
  }, [refTable, refPlateCol, sortMode, checkSet, busy, groupCache, myRows, teamRows, teamPlateCol, me.inTeam, eachGroupFileChunk]);

  // ── اللصق النصّي: لوحات مكتوبة → تتطابق على السجلات ────────────────────────
  const runPaste = useCallback(async () => {
    const tokens = tokenizePastedPlates(pasteText);
    if (tokens.length === 0) { setPasteResults([]); setPasteRan(true); return; }
    setBusy(true);
    const run = ++pasteRunRef.current;
    pasteRemovedRef.current = new Set();
    try {
      // نفس اللوحة في نفس الدقيقة = تشييك واحد ⇒ نتيجة واحدة مش ٨. (⚡ من السجلات الجاهزة في الذاكرة — `lib/recordsSheet.ts`)
      const entries = await getRecordsEntries();
      setRecEntries(entries);
      const mine = myRows(entries);
      const teamDataRows = teamRows && teamPlateCol
        ? teamRows.map((r) => ({ ...r, [REC_PLATE_COL]: String(r[teamPlateCol] ?? "") }))
        : [];
      // 🎨 **كل** مرة اللوحة اتسجلت فيها (المالك ١١ أكتوبر ٢٠٢٦: «لو حبك1234 مكررة 3 مرات تطلع ال 3 مرات») —
      // الفهرس القديم كان بيحتفظ بصف واحد لكل لوحة. النتيجة ببيانات السجل الكاملة.
      // ⚡ نتيجة سجلاتي على طول — من غير ما نستنى السيرفر.
      // 📂 + صفوف ملفات المسئول اللي فيها اللوحات الملصوقة بس (الملف الكبير مابيتحمّلش كله في الذاكرة)
      const want = new Set(tokens.map((t) => normalizePlate(bankPlateToArabic(t))).filter(Boolean));
      const gfRows: Record<string, string>[] = [];
      await eachGroupFileChunk((rows) => {
        for (const r of rows) if (want.has(normalizePlate(bankPlateToArabic(String(r[REC_PLATE_COL] ?? ""))))) gfRows.push(r);
      });
      if (run !== pasteRunRef.current) return;
      setPasteResults(matchPastedOnRecords(tokens, [...mine, ...teamDataRows, ...gfRows]));
      setPasteRan(true);
      setBusy(false);
      if (!me.inTeam) return;

      // 👥 + سجلات زمايل المجموعة اللي طابقت اللوحات الملصوقة — أول ما توصل.
      setGroupPending(true);
      const groupRows = await groupCache.get(tokens.map((t) => normalizePlate(bankPlateToArabic(t))));
      if (run !== pasteRunRef.current) return;
      if (groupRows.length) {
        const removed = pasteRemovedRef.current;
        setSel(new Set());   // نفس السبب — التحديد القديم بيشاور على قايمة اتغيّرت
        setPasteResults(matchPastedOnRecords(tokens, [...mine, ...groupRows, ...teamDataRows, ...gfRows])
          .filter((m) => !removed.has(m.referralRow)));
      }
    } finally {
      if (run === pasteRunRef.current) { setBusy(false); setGroupPending(false); }
    }
  }, [pasteText, groupCache, myRows, teamRows, teamPlateCol, me.inTeam, eachGroupFileChunk]);

  // ── المشاركة ──────────────────────────────────────────────────────────────
  /** يدمج صف الإحالة + صف السجل في صف واحد للعرض/التصدير (كل البيانات). */
  // ── أدوات النتيجة: تحديد · الأقرب · أعمدة · تكبير ─────────────────────────
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [zoom, setZoom] = useState(1);
  const [nearest, setNearest] = useState(false);
  const [userLoc, setUserLoc] = useState<GpsCoords | null>(null);
  // 📍 المشاركة بنفس ترتيب «الأقرب أولاً» اللي على الشاشة (المالك ٦ نوفمبر ٢٠٢٦ — `lib/nearestShare.ts`)
  const nearestShare = useNearestShareOn();
  /**
   * 🎛️ ترتيب الأعمدة **زي صفحة الفرز** — «الترتيب الأساسي (زي البرنامج)» أو «تخصيص». المالك (٩ أكتوبر ٢٠٢٦):
   * «تتحفظ حتي لو خرج من البرنامج او اتنقل للصفحات متتغيرش غير لو هو غيرها ب ايدو» ⇒ على الجهاز بحفظ خاص
   * بـ«صوت فقط» (`lib/voiceSortColumns.ts`). كان هنا «الأعمدة» (إخفاء/فوق-تحت) في الذاكرة بس فبيضيع مع الخروج.
   */
  const [orderOpen, setOrderOpen] = useState(false);
  const [orderMode, setOrderModeState] = useState<OrderMode>("basic");
  const [colOrder, setColOrder] = useState<string[]>([]);
  useEffect(() => { setColOrder(loadVoiceSortOrder()); setOrderModeState(loadVoiceSortMode()); }, []);
  function setOrderMode(m: OrderMode) { setOrderModeState(m); saveVoiceSortMode(m); }
  function toggleOrderCol(label: string) {
    setColOrder((prev) => { const next = toggleColumn(prev, label); saveVoiceSortOrder(next); return next; });
  }
  /**
   * 📍 «تخصيص»: حي المندوب («الحي-الشارع») بيتضاف لاختياره **مرة واحدة** أول ما يظهر في النتيجة — كان مش موجود
   * لما رتّب أعمدته فمكانش بيبان ولا بيتشارك (المالك ٢٠ أكتوبر ٢٠٢٦). لو شاله بعدها مايرجعش (`lib/recordArea.ts`).
   */
  const resultsHaveArea = useMemo(
    () => [...results, ...pasteResults].some((m) => !!String(m.dataRow?.["الحي-الشارع"] ?? m.referralRow?.["الحي-الشارع"] ?? "").trim()),
    [results, pasteResults],
  );
  useEffect(() => {
    if (orderMode !== "custom" || !resultsHaveArea) return;
    const next = addColumnOnce(colOrder, "الحي-الشارع", "ph:voiceSort:areaColAdded");
    if (next) { setColOrder(next); saveVoiceSortOrder(next); }
  }, [orderMode, resultsHaveArea, colOrder]);
  const [rowCopied, setRowCopied] = useState<number | null>(null);

  // 📄 عمود «شهايد» (المالك ٤ أكتوبر ٢٠٢٦) — لوحات النتيجتين بتتسأل مرة واحدة في درايف
  // بعد ما تظهر (`lib/certificateBatch.ts`). السوبر أدمن الأول.
  const certsOn = useCertsEnabled();
  const certPlates = useMemo(
    () => (certsOn ? [...results, ...pasteResults].map((m) => plateOf(m)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [certsOn, results, pasteResults],
  );
  const certOf = useCertStates(certPlates, certsOn);

  // موقع المندوب — بيتشغّل بس لما يطلب «الأقرب أولاً» (مايستهلكش بطارية بلا داعي).
  useEffect(() => {
    if (!nearest) return;
    const un = gpsService.subscribe((c) => setUserLoc(c));
    return () => { un?.(); };
  }, [nearest]);

  /** إحداثيات الصف من أول خانة فيها رابط خريطة. */
  function coordsOf(m: MatchResult): { lat: number; lng: number } | null {
    for (const v of Object.values(mergedRow(m))) {
      const t = String(v ?? "").trim();
      if (!t) continue;
      const c = extractLatLngFromMapsLink(t);
      if (c) return c;
      const pair = t.match(/^(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)$/);
      if (pair) return { lat: Number(pair[1]), lng: Number(pair[2]) };
    }
    return null;
  }

  function mergedRow(m: MatchResult): Record<string, string> {
    return { ...(m.dataRow ?? {}), ...m.referralRow };
  }

  function plateOf(m: MatchResult): string {
    const fromData = String(m.dataRow?.[REC_PLATE_COL] ?? "").trim();
    if (fromData) return fromData;
    for (const v of Object.values(m.referralRow)) {
      const n = normalizePlate(bankPlateToArabic(String(v ?? "")));
      if (n && n.length >= 5) return String(v);
    }
    return "";
  }

  /** جدول المشاركة = **نفس أعمدة الشاشة بترتيبها** (`voiceSortTable`) — زي صفحة الفرز. */
  type ShareTable = { columns: string[]; rows: Record<string, unknown>[] };

  async function shareExcel(t: ShareTable) {
    if (t.rows.length === 0 || shareBusy) return;
    setShareBusy(true);
    try {
      const blob = buildExcelBlob(t.rows.map((r) => Object.fromEntries(t.columns.map((c) => [c, r[c] ?? ""]))), "المطلوب للسحب");
      await shareExcelBlob(blob, `المطلوب-للسحب-${Date.now()}.xlsx`, "المطلوب للسحب");
    } catch { /* المستخدم لغى المشاركة */ }
    finally { setShareBusy(false); }
  }

  async function shareImage(t: ShareTable) {
    if (t.rows.length === 0 || shareBusy) return;
    setShareBusy(true);
    try {
      // أول ٨ أعمدة بس — الصورة تفضل مقروءة على الموبايل (بنفس ترتيب الشاشة).
      const columns = t.columns.slice(0, 8);
      const images = renderTableImages({
        title: "🚗 المطلوب للسحب",
        subtitle: new Date().toLocaleString("ar-EG"),
        columns,
        rows: t.rows.map((r) => columns.map((h) => String(r[h] ?? ""))),
      });
      // renderTableImages بيرجّع صور متعددة لو الصفوف كتير — نبعتهم واحدة واحدة.
      for (let i = 0; i < images.length; i++) {
        await shareImageWithText(
          images[i],
          images.length > 1 ? `المطلوب للسحب (${i + 1}/${images.length})` : `المطلوب للسحب (${t.rows.length})`,
          `المطلوب-للسحب-${i + 1}.png`,
          "المطلوب للسحب",
        );
      }
    } catch { /* المستخدم لغى */ }
    finally { setShareBusy(false); }
  }

  /** نص صف من جدول المشاركة — نفس أعمدة الشاشة بترتيبها. */
  function tableRowText(t: ShareTable, r: Record<string, unknown>): string {
    const details = t.columns
      .filter((c) => c !== VS_PLATE_COL && String(r[c] ?? "").trim())
      .map((c) => `${c}: ${r[c]}`)
      .join("\n");
    return `🚗 ${String(r[VS_PLATE_COL] ?? "")}\n${details}`;
  }

  async function shareAsText(t: ShareTable) {
    if (t.rows.length === 0 || shareBusy) return;
    setShareBusy(true);
    try {
      const lines = t.rows.map((r, i) => `${i + 1}. ${tableRowText(t, r)}`);
      await shareTextViaChooser(
        `*المطلوب للسحب (${t.rows.length})*\n\n${lines.join("\n\n──────────\n\n")}`,
        "المطلوب للسحب",
      );
    } catch { /* المستخدم لغى */ }
    finally { setShareBusy(false); }
  }

  // ── العرض ─────────────────────────────────────────────────────────────────
  const canSort = !!refTable && !!refPlateCol && !busy;

  function ResultsBlock({ rows, onClear, emptyHint, onRemoveRow, colorDups = false }: {
    rows: MatchResult[]; onClear: () => void; emptyHint: string;
    onRemoveRow: (i: number) => void;
    /** 🎨 اللصق: نفس اللوحة بكل مراتها بلون واحد (زي جدول اللصق في صفحة الفرز). */
    colorDups?: boolean;
  }) {
    if (rows.length === 0) {
      return <p className="rounded-2xl bg-surface-2 px-3 py-4 text-center text-xs text-muted">{emptyHint}</p>;
    }
    // 🎛️ أعمدة الجدول **زي صفحة الفرز**: «أساسي» = ترتيب البرنامج، «تخصيص» = اختيار المندوب بترتيبه.
    // الجدول ده نفسه هو اللي بيتشارك (إكسيل/صورة/نص) — نفس الأعمدة بنفس الترتيب.
    // صف السجل بأسماء البرنامج (تاريخ المندوب ⇐ «تاريخ التسجيل»، موقعه ⇐ «GPS») — في الفرز السجل هو dataRow
    // وفي اللصق هو referralRow؛ `recordRowForSort` بيعرف السجل بنفسه وبيسيب صف الإحالة زي ما هو.
    const normalized = rows.map((m) => ({
      dataRow: m.dataRow ? recordRowForSort(m.dataRow) : undefined,
      referralRow: recordRowForSort(m.referralRow),
    }));
    const table = voiceSortTable(normalized.map((n, i) => {
      const o: Record<string, unknown> = { [VS_PLATE_COL]: plateOf(rows[i]) };
      for (const [k, v] of Object.entries({ ...(n.dataRow ?? {}), ...n.referralRow })) if (k !== REC_PLATE_COL) o[k] = v;
      return o;
    }), orderMode, colOrder);
    const cols = table.columns.filter((c) => c !== VS_PLATE_COL);
    const groups = voiceSortGroups(normalized);
    const dupColor = colorDups ? pasteDupColors(rows.map((m) => plateOf(m))) : [];

    // «الأقرب أولاً» — ترتيب بالمسافة من موقع المندوب. الصفوف اللي مالهاش موقع
    // بتروح آخر القايمة بدل ما تختفي.
    const view = rows.map((m, i) => ({ m, i }));
    if (nearest && userLoc) {
      for (const it of view) {
        const c = coordsOf(it.m);
        (it as { _d?: number })._d = c ? haversineKm(userLoc.lat, userLoc.lng, c.lat, c.lng) : Infinity;
      }
      view.sort((a, b) => ((a as { _d?: number })._d ?? Infinity) - ((b as { _d?: number })._d ?? Infinity));
    }

    const pickedTable: ShareTable = {
      columns: table.columns,
      // 📍 بترتيب «الأقرب أولاً» لو مفعّل (نفس ترتيب الشاشة) — وإلا نفس الترتيب اللي طلع (السوبر أدمن الأول)
      rows: pickShareIndexes(table.rows.length, nearestShare && nearest && userLoc ? view.map((x) => x.i) : null, sel).map((i) => table.rows[i]),
    };
    const allSelected = sel.size === rows.length && rows.length > 0;

    return (
      <div className="flex flex-col gap-2">
        {/* شريط الأدوات: الأقرب · الأعمدة · التكبير */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button onClick={() => setNearest((v) => !v)}
            className={`flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
              nearest ? "border-primary bg-primary/15 text-primary" : "border-border bg-surface-2 text-muted"
            }`}>
            <Navigation size={13} /> {nearest ? (userLoc ? "الأقرب أولاً ✓" : "جارٍ تحديد موقعك…") : "الأقرب أولاً"}
          </button>
          <button onClick={() => setOrderOpen((v) => !v)}
            className="flex items-center gap-1 rounded-xl border border-border bg-surface-2 px-2.5 py-1.5 text-[11px] font-bold text-muted">
            <SlidersHorizontal size={13} /> ترتيب الأعمدة {orderMode === "custom" ? `(تخصيص · ${colOrder.length})` : "(أساسي)"}
            <ChevronDown size={12} className={`transition-transform ${orderOpen ? "rotate-180" : ""}`} />
          </button>
          <div className="flex items-center gap-1.5 rounded-xl border border-border bg-surface px-2.5 py-1.5">
            <button onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.15).toFixed(2)))} className="text-muted"><ZoomOut size={13} /></button>
            <span className="text-[10px] font-bold text-muted">{Math.round(zoom * 100)}%</span>
            <button onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.15).toFixed(2)))} className="text-muted"><ZoomIn size={13} /></button>
          </div>
        </div>

        {/* 🎛️ نفس «ترتيب الأعمدة» بتاع صفحة الفرز — خيارين تحت بعض + اختيار بالترتيب في «تخصيص» */}
        {orderOpen && (
          <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface-2 p-2">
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
            {orderMode === "custom" && (() => {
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
                <div className="space-y-2 border-t border-border pt-2">
                  <span className="inline-block rounded-full bg-surface px-2.5 py-1 text-xs font-bold text-muted">📌 رقم اللوحة (ثابت في الأول)</span>
                  <p className="text-[11px] text-muted">دوس بالترتيب اللي عايزه — الرقم بيبان جنبه (دوس تاني يشيله):</p>
                  {groups.records.length > 0 && (
                    <div>
                      <p className="mb-1 text-[11px] font-bold text-primary">📄 أعمدة السجلات</p>
                      <div className="flex flex-wrap gap-2">{groups.records.map(chip)}</div>
                    </div>
                  )}
                  {groups.referral.length > 0 && (
                    <div className="border-t border-dashed border-border pt-2">
                      <p className="mb-1 text-[11px] font-bold text-primary">🏦 أعمدة الإحالة</p>
                      <div className="flex flex-wrap gap-2">{groups.referral.map(chip)}</div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {sel.size > 0 && (
          <p className="rounded-lg bg-primary/10 px-2.5 py-1.5 text-[11px] font-bold text-primary">
            محدَّد {sel.size} — المشاركة هتبعت المحدَّد بس
          </p>
        )}

        <div className="overflow-auto rounded-xl border border-border" style={{ maxHeight: "55vh" }}>
          <div style={{ fontSize: `${zoom * 12}px`, minWidth: "max-content" }}>
            <table className="w-full border-collapse" style={{ direction: "rtl" }}>
              <thead className="sticky top-0 z-10">
                <tr className="bg-surface-2 text-muted">
                  <th className="border-b border-l border-border px-2 py-2 text-center font-bold">
                    <button onClick={() => setSel(allSelected ? new Set() : new Set(rows.map((_, i) => i)))} className="text-muted">
                      {allSelected ? <CheckSquare size={13} className="text-primary" /> : <Square size={13} />}
                    </button>
                  </th>
                  <th className="whitespace-nowrap border-b border-l border-border px-2 py-2 text-center font-bold">إجراءات</th>
                  <th className="whitespace-nowrap border-b border-l border-border px-3 py-2 text-right font-bold">رقم اللوحة</th>
                  {nearest && <th className="whitespace-nowrap border-b border-l border-border px-3 py-2 text-right font-bold">المسافة</th>}
                  {cols.map((c) => (
                    <th key={c} data-loc={isLocationHeader(c) ? "" : undefined} className="whitespace-nowrap border-b border-l border-border px-3 py-2 text-right font-bold">{c}</th>
                  ))}
                  {certsOn && <th className="whitespace-nowrap border-b border-r border-border px-3 py-2 text-center font-bold">شهايد</th>}
                </tr>
              </thead>
              <tbody>
                {view.map(({ m, i }, n) => {
                  const isSel = sel.has(i);
                  const d = (view[n] as { _d?: number })._d;
                  const dup = dupColor[i];
                  return (
                    <tr key={i} className={`border-b border-border ${isSel ? "bg-primary/10" : dup !== undefined ? VS_DUP_COLORS[dup] : n % 2 === 0 ? "bg-surface" : "bg-surface-2/40"}`}>
                      <td className="border-l border-border px-2 py-2 text-center">
                        <button onClick={() => setSel((sset) => { const x = new Set(sset); if (x.has(i)) x.delete(i); else x.add(i); return x; })}
                          className="text-muted">
                          {isSel ? <CheckSquare size={13} className="text-primary" /> : <Square size={13} />}
                        </button>
                      </td>
                      <td className="border-l border-border px-2 py-2">
                        <div className="flex items-center gap-2 whitespace-nowrap">
                          <span className="text-[0.85em] font-bold text-muted">{n + 1}</span>
                          <button title="نسخ" className="text-muted"
                            onClick={async () => { if (!(await copyMemberData(tableRowText(table, table.rows[i])))) return; setRowCopied(i); setTimeout(() => setRowCopied(null), 1200); }}>
                            {rowCopied === i ? <Check size={13} className="text-primary" /> : <Copy size={13} />}
                          </button>
                          <button title="واتساب" className="text-muted"
                            onClick={() => void shareTextViaChooser(tableRowText(table, table.rows[i]), "مطلوبة للسحب").catch(() => {})}>
                            <Share2 size={13} />
                          </button>
                          <button title="حذف الصف من النتيجة" className="text-muted hover:text-danger"
                            onClick={() => { onRemoveRow(i); setSel(new Set()); }}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                      <td className="whitespace-nowrap border-l border-border px-3 py-2 font-bold text-brand">
                        <span className="inline-flex items-center gap-1.5">
                          {plateOf(m)}
                          {m.status === "fuzzy" && (
                            <span className="rounded-full bg-alert/20 px-1.5 py-0.5 text-[0.75em] font-bold text-alert"
                              title="تطابق تقريبي — راجع اللوحة قبل ما تتحرك">
                              مشتبه {m.similarity != null ? `${Math.round(m.similarity)}%` : ""}
                            </span>
                          )}
                        </span>
                      </td>
                      {nearest && (
                        <td className="whitespace-nowrap border-l border-border px-3 py-2 font-bold text-primary">
                          {d != null && Number.isFinite(d) ? formatDistanceKm(d) : "—"}
                        </td>
                      )}
                      {cols.map((c) => {
                        const v = String(table.rows[i]?.[c] ?? "").trim();
                        const gps = /^https?:\/\//i.test(v);
                        return (
                          <td key={c} data-loc={isLocationHeader(c) ? "" : undefined} className="whitespace-nowrap border-l border-border px-3 py-2 text-ink">
                            {gps
                              ? <a href={v} target="_blank" rel="noopener noreferrer" className="text-primary underline">خريطة</a>
                              : (v || "—")}
                          </td>
                        );
                      })}
                      {certsOn && (
                        <td className="whitespace-nowrap border-r border-border px-3 py-2 text-center">
                          <CertCell state={certOf(plateOf(m))} onRetry={() => retryCertificate(plateOf(m))} />
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* أزرار المشاركة + المسح — نفس خدمات صفحة الفرز */}
        <div className="grid grid-cols-3 gap-1.5">
          <button onClick={() => void shareExcel(pickedTable)} disabled={shareBusy}
            className="flex items-center justify-center gap-1 rounded-xl bg-emerald-600/15 py-2.5 text-[11px] font-bold text-emerald-600 disabled:opacity-50">
            <FileSpreadsheet size={14} /> إكسيل
          </button>
          <button onClick={() => void shareImage(pickedTable)} disabled={shareBusy}
            className="flex items-center justify-center gap-1 rounded-xl bg-primary/15 py-2.5 text-[11px] font-bold text-primary disabled:opacity-50">
            <ImageIcon size={14} /> صورة
          </button>
          <button onClick={() => void shareAsText(pickedTable)} disabled={shareBusy}
            className="flex items-center justify-center gap-1 rounded-xl bg-brand/15 py-2.5 text-[11px] font-bold text-brand disabled:opacity-50">
            <Share2 size={14} /> نص
          </button>
        </div>
        <button onClick={onClear}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-danger/30 py-2.5 text-xs font-bold text-danger">
          <Trash2 size={14} /> مسح النتيجة
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* المسئول لو مشترك صوت-فقط: صفحة الفرز مقفولة عنده، فمربع الرفع لازم
          يبقى هنا كمان — وإلا مايقدرش يرفع داتا المجموعة أصلاً. */}
      {teamState.role === "leader" && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-xs font-bold text-primary">داتا المجموعة (إنت المسئول)</span>
            {teamState.file && (
              <button
                onClick={async () => {
                  if (!teamState.team || !confirm("متأكد تمسح داتا المجموعة؟ هتتشال من عند كل المناديب.")) return;
                  setTeamBusy(true);
                  const ok = await deleteTeamData(teamState.team);
                  setTeamBusy(false);
                  if (!ok) { alert("تعذّر المسح — جرّب تاني."); return; }
                  setTeamTick((t) => t + 1);
                }}
                disabled={teamBusy}
                className="flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs text-muted transition hover:border-danger/50 hover:text-danger disabled:opacity-40">
                <Trash2 size={12} /> مسح
              </button>
            )}
          </div>
          <FileUploadBox
            title="داتا المجموعة"
            hint="بتنزل عند مناديب مجموعتك للفرز بس — مايقدروش يفتحوها ولا يمسحوها"
            parsedFile={teamState.file ? new File([new Blob()], teamState.file.fileName) : null}
            parsedRowCount={teamState.file?.rowCount ?? null}
            plateCount={teamState.file?.plateCount ?? null}
            onParsed={async (table, file) => {
              if (!teamState.team) return;
              setTeamBusy(true); setTeamMsg(null);
              const col = detectArabicPlateColumn(table.headers) ?? detectPlateColumn(table.headers, table.rows);
              const plates = col
                ? new Set(table.rows.map((r) => normalizePlate(bankPlateToArabic(String(r[col] ?? "")))).filter(Boolean)).size
                : 0;
              const res = await uploadTeamData(teamState.team, file, table.rows.length, plates);
              setTeamBusy(false);
              if (!res.ok) { setTeamMsg(`تعذّر الرفع: ${res.error}`); return; }
              setTeamTick((t) => t + 1);
            }}
            onClear={() => { /* المسح من الزر اللي فوق — بيشيلها من عند الكل */ }}
            showReplaceButtons
          />
          {teamBusy && <p className="px-0.5 text-[11px] font-bold text-primary">جارٍ…</p>}
          {teamMsg && <p className="px-0.5 text-[11px] font-bold text-danger">{teamMsg}</p>}
        </div>
      )}

      {/* داتا المجموعة — مقفولة: اسم وعدد بس، مافيش فتح ولا تحميل ولا مسح. */}
      {teamState.role === "member" && teamRows && (
        <div className="rounded-2xl border border-primary/40 bg-primary/5 px-3 py-2.5">
          <div className="flex items-center gap-2">
            <Lock size={15} className="shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-ink">داتا المجموعة · للفرز فقط</p>
              <p className="text-[11px] text-muted">
                {(teamPlateCount ?? teamRows.length).toLocaleString("en-US")} لوحة — بتتفرز مع سجلاتك
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 📂 ملفات الداتا من المسئول اللي ليا — للفرز بس */}
      {groupFiles.length > 0 && (
        <div className="rounded-2xl border border-primary/40 bg-primary/5 px-3 py-2.5">
          <div className="flex items-start gap-2">
            <Lock size={15} className="mt-0.5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-ink">ملفات داتا من المسئول ({groupFiles.length}) · للفرز فقط</p>
              <p className="truncate text-[11px] text-muted">{groupFiles.map((g) => g.fileName).join(" · ")}</p>
              <p className="text-[11px] text-muted">بتتفرز مع سجلاتك</p>
            </div>
          </div>
        </div>
      )}

      {/* ملف الإحالة */}
      <FileUploadBox
        title="مربع الإحالة"
        hint="ارفع أي إحالة جديدة تنزل"
        parsedFile={refFile}
        parsedRowCount={refTable?.rows.length ?? null}
        plateCount={refPlateCount}
        onParsed={(t, f) => void handleParsed(t, f)}
        onClear={() => void handleClearFile()}
        showReplaceButtons
        loadedAccent="referral"
      />

      {/* 🗂️ شيت السجلات — قاري وبيدخل الفرز؛ فتح ومشاركة بس (مايتبدّلش) */}
      <RecordsSheetBox table={recSheet} loading={recEntries === null} summary={recSummary} />

      {refTable && !refPlateCol && (
        <p className="rounded-2xl border border-danger/40 bg-danger/10 px-3 py-2 text-xs font-bold text-danger">
          ⚠️ معرفناش عمود اللوحة في الشيت ده — اتأكد إنك رفعت الورقة الصح.
        </p>
      )}

      {/* وضع الفرز + زر الفرز */}
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-surface-2 p-1.5">
          {([["new", "فرز جديد"], ["full", "فرز كلي"]] as const).map(([key, label]) => (
            <button key={key} onClick={() => { setSortMode(key); setResults([]); setRan(false); setScanned(null); setChassisMatches([]); }}
              className={`rounded-xl py-2.5 text-xs font-bold transition ${
                sortMode === key ? "bg-primary text-night shadow" : "text-muted"
              }`}>
              {label}
            </button>
          ))}
        </div>
        <p className="px-1 text-[11px] leading-relaxed text-muted">
          {sortMode === "new"
            ? "«جديد»: اللوحات اللي في الإحالة ومش في ملف التشييك — تتفرز على سجلاتك."
            : "«كلي»: كل لوحات الإحالة تتفرز على سجلاتك."}
        </p>
        <button onClick={() => void runSort()} disabled={!canSort}
          className="flex items-center justify-center gap-2 rounded-2xl bg-brand py-3.5 text-sm font-black text-night transition active:scale-95 disabled:opacity-40">
          {busy ? <Loader2 size={18} className="animate-spin" /> : <ListFilter size={18} />}
          {busy ? "جاري الفرز…" : "ابدأ الفرز"}
        </button>
      </div>

      {/* رسالة النتيجة + النتائج */}
      {ran && (
        <div className="flex flex-col gap-3">
          <div className={`rounded-2xl px-3 py-3 text-center text-sm font-bold ${
            results.length > 0 ? "bg-danger/10 text-danger" : "bg-surface-2 text-muted"
          }`}>
            {results.length > 0
              ? `يوجد ${scanned ?? 0} ${sortMode === "new" ? "سيارة جديدة" : "سيارة في الإحالة"} · تم العثور على ${results.length} مطلوبة`
              : `يوجد ${scanned ?? 0} ${sortMode === "new" ? "سيارة جديدة" : "سيارة في الإحالة"} · لا يوجد تطابق بينها وبين السجلات`}
          </div>
          {groupPending && (
            <p className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-muted">
              <Loader2 size={12} className="animate-spin" /> بيضيف سجلات المجموعة…
            </p>
          )}
          <ResultsBlock
            rows={results}
            onClear={() => { sortRunRef.current++; setGroupPending(false); setResults([]); setRan(false); setScanned(null); setChassisMatches([]); }}
            onRemoveRow={(i) => setResults((rs) => {
              const gone = rs[i];
              if (gone?.dataRow) sortRemovedRef.current.add(gone.dataRow);
              return rs.filter((_, j) => j !== i);
            })}
            emptyHint="مفيش سيارات مطابقة."
          />
        </div>
      )}

      {/* 🔩 مطلوب من أرقام الشاص — الشاص بيتفرز برقم الشاص (نفس جدول صفحة الفرز) */}
      <ChassisResultsBox matches={chassisMatches} />

      {/* ── مربع اللصق النصّي ─────────────────────────────────────────────── */}
      <div className="flex flex-col gap-2 rounded-2xl border border-border bg-surface-2 p-3">
        <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
          <ClipboardPaste size={15} /> لصق لوحات مكتوبة
          {/* مسح اللي اتلصق — على الموبايل تحديد النص كله ومسحه وجع، والمندوب
              بيلصق دفعة ورا دفعة. بيظهر بس لما يكون فيه حاجة تتمسح. */}
          {(pasteText.trim() || pasteRan) && (
            <button onClick={() => { setPasteText(""); setPasteResults([]); setPasteRan(false); }}
              title="امسح اللوحات المكتوبة"
              className="mr-auto flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-bold text-muted transition hover:border-danger/40 hover:text-danger">
              <Trash2 size={12} /> مسح
            </button>
          )}
        </div>
        <textarea
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          rows={4}
          dir="rtl"
          placeholder="الصق اللوحات هنا (سطر لكل لوحة أو مفصولة بفاصلة)…"
          className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-primary"
        />
        <button onClick={() => void runPaste()} disabled={busy || !pasteText.trim()}
          className="flex items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-xs font-bold text-night disabled:opacity-40">
          <Search size={15} /> فرز اللصق على السجلات
        </button>
        {pasteRan && (
          <ResultsBlock
            rows={pasteResults}
            colorDups
            onClear={() => { pasteRunRef.current++; setGroupPending(false); setPasteResults([]); setPasteRan(false); }}
            onRemoveRow={(i) => setPasteResults((rs) => {
              const gone = rs[i];
              if (gone) pasteRemovedRef.current.add(gone.referralRow);
              return rs.filter((_, j) => j !== i);
            })}
            emptyHint="مفيش لوحة من اللي لصقتها موجودة في سجلاتك."
          />
        )}
      </div>
    </div>
  );
}
