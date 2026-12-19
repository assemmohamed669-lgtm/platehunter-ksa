"use client";

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { isLocationHeader } from "@/lib/locationPrivacy";
import { copyMemberData, blockSheetShare } from "@/lib/memberShareGuard";
import { Camera, Images, Type, Mic, ChevronDown, X, CheckCircle2, XCircle, Loader2, Trash2, MapPin, AlertTriangle, Download, Share2, Copy, Check, ZoomIn, ZoomOut, CheckSquare, Square, ClipboardCheck, Search, History, Pencil, Navigation, RefreshCw, Wifi, WifiOff, Pause, Play, Barcode, ListFilter, FileText, MapPinOff, Plus, Zap, ZapOff, CalendarDays, FileSpreadsheet } from "lucide-react";
import VoiceOnlySort from "@/components/VoiceOnlySort";
import { twinGuardDecision, areTwins } from "@/lib/twinGuard";
import { summarizeSkips } from "@/lib/skipLabels";
import FileUploadBox from "@/components/FileUploadBox";
import { notifyCheckSheetChanged } from "@/lib/checkSheetSync";
import { syncTeamCheckToLocal, shareCheckToTeamIfLeader, teamCheckShareMessage } from "@/lib/teamCheck";
import { onUserCheckChanged } from "@/lib/appCheck";
import AppCheckBadge from "@/components/AppCheckBadge";
import AppCheckReportCard from "@/components/AppCheckReportCard";
import { saveUploadedFile, getUploadedFile, deleteUploadedFile, type UploadedFileRecord, type FieldCheckEntry, saveFieldCheckEntry, getAllFieldCheckEntries, deleteFieldCheckEntry, deleteFieldCheckEntries } from "@/lib/idb";
import { type ExcelTable, buildExcelBlob, buildSortBlobBestEffort, openExcelBlob, shareExcelBlob, readAllSheets } from "@/lib/excel";
import { detectPlateColumn, normalizePlate, bankPlateToArabic, parsePlateFromTranscript, pickBestHypothesis, similarityPercent, isStandardPlate, EN_TO_AR, mapEgyptianSpeech, extractVehicleType, deserializeLetterConfusions, deserializeWordBlend, plateNeedsReview, isValidManualPlate, type LetterConfusionMap, type WordBlendMap } from "@/lib/plateParser";
import { matchesPreferred } from "@/lib/sortingCols";
import { detectChassisColumn, buildChassisIndex, matchChassis, normalizeChassis, searchChassisBySuffix, type ChassisMatch } from "@/lib/chassis";
import { ocrFailureHint } from "@/lib/ocrHint";
import { getChassisRecords, addChassisRecord, deleteChassisRecord, updateChassisRecord, replaceChassisRecords, chassisSheetRows, chassisShareName, CHASSIS_EXCEL_FOR_ALL, type ChassisRecord } from "@/lib/chassisRecords";
import { toMapsLink, gpsService, haversineKm, gpsAccuracyLevel, gpsCellCoords, type GpsCoords } from "@/lib/gps";
import { isRecordsLinked, linkRecords, unlinkRecords, type RecordsTarget } from "@/lib/recordsAsData";
import CertificateBadge from "@/components/CertificateBadge";
import CertificateSearch from "@/components/CertificateSearch";
import DailyCertSort from "@/components/DailyCertSort";
import { DAILY_CERTS_FOR_ALL } from "@/lib/certDaily";
import { setCheckTab, onCheckTabChange } from "@/lib/checkTab";
import { lockedCheckTabs } from "@/lib/groupLocks";
import { useMemberLocks } from "@/lib/groupLocksClient";
import { sawtiHiddenFor, sawtiTabVisible } from "@/lib/sawtiHidden";
import { loadGpsOff, saveGpsOff } from "@/lib/gpsCapture";
import { buildCombinedCheckIndex, renumberCheckSlots } from "@/lib/checkSheets";
import { reverseGeocode } from "@/lib/geocoding";
import { pushBackHandler } from "@/lib/backStack";
import { parseSessionChunk, newSessionState, type SessionState } from "@/lib/sessionParser";
import { getActiveDeepgramKey, getDeepgramKey, PLATE_LETTER_KEYTERMS } from "@/lib/deepgramKey";
import { getVoiceEngine, getSpeechmaticsKey } from "@/lib/voiceKeys";
import { startSpeechmatics, type SpeechmaticsHandle } from "@/lib/speechmaticsRT";
import { createSpeechGate, type SpeechGate } from "@/lib/audioGate";
import PlateImagesButton from "@/components/PlateImagesButton";
import VoiceLevelMeter from "@/components/VoiceLevelMeter";
import ZoomControl, { zoomFontPx } from "@/components/ZoomControl";
import { usePinchZoom } from "@/components/usePinchZoom";
import { objToPlateRow, type PlateImageRow } from "@/lib/plateImage";
import { findDuplicateEntry, filterFieldEntries, plateKey, looksLikePlateQuery, collapseDuplicateChecks, duplicateCheckIds } from "@/lib/fieldCheck";
import { areaOf, fieldCategoryCounts, fieldCategoryList, fieldCategoryOnly, type FieldFilter } from "@/lib/fieldCheckView";
import { dayKeyOf, recordDays, dayLabel, entriesOfDay, toggleSel, toggleAll, withoutSelected, editorDeleteIds } from "@/lib/recordsSelection";
import { buildScopedDupeColorMap } from "@/lib/dupeColors";
import { authHeader } from "@/lib/authHeader";
import { pushPendingFieldChecks, pushFieldCheckDeletes, restoreFieldChecks, restoreMissingFieldChecks, scheduleFieldChecksUpload, pullEditedFieldChecks } from "@/lib/syncFieldCheck";
import AreaFillPanel from "@/components/AreaFillPanel";
import { AREA_FILL_FOR_ALL, needsAreaFill } from "@/lib/areaBackfill";
import { syncFailureMessage } from "@/lib/syncStatus";
import { pushOneChassis, pushChassisRecords, restoreChassisRecords } from "@/lib/syncChassis";
import { supabase } from "@/lib/supabaseClient";
import { diagEnabledFor, diagNote } from "@/lib/deviceDiag";
import { localRecordStats, pickAreaProbeIds, areaProbeRow } from "@/lib/recordsSyncDiag";
import { isMujammaaRecord, MJ_AREA_EDIT_COLUMNS, mjAreaEditOn, mjAreaEditValue, mujammaaDistrictOf } from "@/lib/mujammaaRecords";
import { ownRecordColumns, recordDistrictOf } from "@/lib/recordsShareColumns";
/** 🧾 عمود «اسم المسجّل» في سجلات المجمّع (`lib/mujammaaRecords.ts`) */
const RECORDER_KEY = "اسم المسجّل";
import { MJ_FLAG_COL, canUseMujammaa, selectWithOptional } from "@/lib/mujammaaAccess";
import { shareImageWithText, buildPlateShareText, shareTextViaChooser, copyForWhatsApp } from "@/lib/share";
import { fireWantedAlert } from "@/lib/wantedAlert";
import { readDeepgramWords, type DgWord, type DgFinal } from "@/lib/deepgramWords";
import { fetchLearningEnabled } from "@/lib/learningSettings";
import { isPilotOwner, fetchPlateJudgeEnabled, readJudgeEndpoint, saveJudgeEndpoint, clearJudgeEndpoint, type JudgeEndpoint } from "@/lib/plateJudgeGate";
import type { FusionSource } from "@/lib/plateFusion";
// أنواع بس (بتتشال وقت البناء) — الدوال نفسها بتتقرا من `judgeModsRef` عشان
// chunk المالك يفضل كسول ومايتحمّلش على أجهزة باقي المناديب.
import type { JudgeSessionCounts } from "@/lib/plateJudgeLog";
import type { JudgeTranscribeProbeResult } from "@/lib/plateJudgeClient";
import { classifyForCollection, type CollectAction } from "@/lib/trainingCollector";
import { saveTrainingSample, saveTrainingSession, countTrainingToday } from "@/lib/trainingStore";
import { syncTrainingData } from "@/lib/trainingSync";
import OpenDownloadButton from "@/components/OpenDownloadButton";
import PlateBadge from "@/components/PlateBadge";
import GroupRecordsView from "@/components/GroupRecordsView";
import { browserScreenWake } from "@/lib/screenWake";
import { engineLabel } from "@/lib/engineLabel";
import { voiceTabVisible, loadCachedVoiceAccess, saveCachedVoiceAccess } from "@/lib/voiceAccess";
import { serviceActive } from "@/lib/subscription";
import { STREET_KEY, withStreetName, loadStreetName, saveStreetName } from "@/lib/streetName";
import VehicleTypeSelect from "@/components/VehicleTypeSelect";
import { typeToCode, vehicleTypeLabel } from "@/lib/vehicleType";
import { applyEntryEdit, entryType, entryNotes, notesKeyOf, NOTES_KEY, TYPE_KEY, type EntryEdit } from "@/lib/fieldCheckEdit";
import { setMicBusy } from "@/lib/micBusy";
import { clampManualPlate, manualStatus, manualHint } from "@/lib/manualPlateInput";
import { plateKeyboardMode, readSmartKeyboard, writeSmartKeyboard } from "@/lib/keyboardMode";
import { PAGE_STEP, pageSlice, hasMore, growShown, focusWindow } from "@/lib/pagedRows";
import {
  loadAutoExport, saveAutoExport, readyForAutoExport, waitingForLocation,
  exportedMessage, nothingExportedMessage, AUTO_EXPORT_INTERVAL_MS,
} from "@/lib/autoExport";
import { loadDraft, saveDraft, unexportedDeleteWarning } from "@/lib/checkDrafts";
import { safeDraftsOn, rememberSafeDrafts, mergeById, mergeIds, createDraftSink } from "@/lib/safeDrafts";
import { firstFailureReason, saveFailureMessage } from "@/lib/saveFailure";
import { withoutLocation } from "@/lib/exportColumns";

const INVALID_AR_LETTERS_SET = new Set(["ت","ث","ج","خ","ذ","ز","ش","ض","ظ","غ","ف"]);
const HIT_ZOOM_LEVELS = [0.7, 0.8, 0.9, 1.0, 1.1, 1.25, 1.4];
// Distinct row tints for duplicated plates in the recordings sheet — each
// repeated plate group gets its own colour so it stands out at a glance.
const FIELD_DUPE_COLORS = [
  "bg-amber-500/20", "bg-purple-500/20", "bg-pink-500/20", "bg-cyan-500/20",
  "bg-orange-500/20", "bg-lime-500/20", "bg-rose-500/20", "bg-indigo-500/20",
];

// Shared with the registration page so a correction on EITHER screen teaches
// the other — same device, same voice, same mishearings.
const LS_LETTER_CONFUSIONS = "ph:registration:letterConfusions";
const LS_WORD_BLENDS = "ph:registration:wordBlends";
// لو المندوب بيتكلم ومفيش أي نص من المحرك المدة دي → القناة اتعطّلت، نعيد التشغيل.
const DG_SILENT_MS = 20000;
// ── طيّار «الرأي التاني» (موديلنا المدرَّب جنب Deepgram) — للمالك وحده ──
// **المقيس على جلسة المالك (٣٠ لوحة):** ٥ لوحات اتسكتت `busy` بالسقف ١ — هو
// بيقول لوحة كل ٢٫٩٨ث (وسيط) وتأخّر وصول النتيجة النهائية بيتلخبط ٠٫٣–٢٫٢ث،
// فنتيجتين بيوصلوا ورا بعض بجزء من الثانية والتانية كانت **بتتضيّع**.
// السقف ٢ + طابور ٢ (`planJudgeAdmission`): التانية تمشي فوراً، والتالتة/الرابعة
// **تستنى** بدل ما تتضيّع (استنى ≈ زمن خدمة واحد؛ المهلة بتبدأ عند الإرسال مش عند
// الحجز)، والخامسة بتتسجّل `queue_full` — سبب مميّز، مش سكوت مجهول.
// ليه ٢ ومش أكتر؟ الخدمة بتسمح ٤ مع بعض (`--max-inflight`) فسيبنا سلوتين
// (للفحص/جهاز تاني) ومابنخلّيهاش ترمي ٥٠٣؛ والبادئة المرفوعة بتكبر مع الجلسة
// (المقيس: ٥١ كيلو أول لوحة → **١٫٤٥ ميجا** آخر لوحة، ~١٤٫٣ كيلو/ث) والبث الحي
// عايش على نفس الرفع — فطلبين سقف، مش أربعة.
const JUDGE_MAX_INFLIGHT = 2;
const JUDGE_MAX_QUEUE = 2;
// كل جزء من MediaRecorder = ٢٥٠ms (rec.start(250)) — الأساس اللي بنحوّل بيه
// زمن الميديا لفهرس جزء وقت تقطيع بادئة الجلسة.
const JUDGE_CHUNK_MS = 250;
// كام نتيجة نهائية نفضل شايلين كلماتها للنافذة **المقسومة** (لوحة اتقالت «حروف …
// سكتة … أرقام» فـDeepgram نهّى نصّها).
//   • **٢ يكفّوا لكل حالة مقيسة**: كل اللوحات المقسومة في جلسة المالك حروفها في
//     النتيجة اللي قبل والأرقام في الحالية (٩ لوحات من ٣٠، الوقفة ١٢٠–٩٣٠ms).
//   • التالت لنتيجة **مكرّرة** بينهم — Deepgram بيبعت نفس النتيجة النهائية مرتين
//     (نفس السبب اللي عشانه فيه حارس تكرار ٢ث في `addOnePttRow`)، وساعتها نصّ
//     اللوحة يبقى نتيجتين لورا.
//   • أكتر من كده مالوش فايدة: **السقف الزمني** (`JUDGE_MAX_SPLIT_SPAN_MS` =
//     ٤٢٧٠ms) هو اللي بيحدّ النافذة، مش عدد النتايج — فنتايج أقدم من كده مستحيل
//     تدخل نافذة صالحة، وبتزوّد شغل متزامن على الثريد الرئيسي ببلاش.
const JUDGE_FINALS_HISTORY = 3;

/**
 * مكوّنات نافذة الرأي التاني **الخام** — بلا أي حساب في الصفحة. الحساب كله في
 * `planPlateWindow` (دالة نقية مغطّاة باختبار على أرقام القياس الحقيقية).
 * ⚠️ ده **مش** توقيت التدريب: `curTimingRef` (نافذة واسعة بحشوة ٣ث) سايب زي ما
 * هو بالحرف لجمع الداتا — الواسعة صح للتدريب، وقاتلة للاستنتاج.
 */
type JudgeTiming = {
  /** بداية/نهاية كلام النبضة من كلمات Deepgram — **زمن التيار = زمن الميديا**. */
  wordStartMs: number | null;
  wordEndMs: number | null;
  /** لحظة وصول النتيجة النهائية بساعة الحقيقة نسبةً لبداية المسجّل. */
  arrivalMs: number | null;
  /** زمن الميديا المتجمّع — لكشف ساعة كلمات مش من التيار ده. */
  mediaElapsedMs: number | null;
  /** الرسالة من نفس جيل المسجّل/السوكيت الحالي؟ */
  streamFresh: boolean;
  /** أجزاء صوت فشل إرسالها للمحرك على التيار ده (تزحّف ساعة Deepgram). */
  audioDrops: number;
  /**
   * كلمات النتيجة النهائية بتوقيتها زي ما جت. `planPlateWindow` بيبني عليها نطق
   * **آخر لوحة** ويتحقّق إنه لوحة الصف — بدل min(starts)…max(ends) اللي كان
   * بيسرّب اللوحة السابقة (مقيس ٤٥٠–٥٤٠ms في ٤ نوافذ من ٢٥).
   */
  words: DgWord[];
  /**
   * نهاية آخر كلمة في النتيجة النهائية **اللي قبل دي** على نفس التيار (ms).
   * حدّ سفلي للنافذة: Deepgram نفسه قال إن كلام النبضة السابقة خلص هناك.
   */
  prevWordEndMs: number | null;
  /**
   * صورة من تاريخ آخر `JUDGE_FINALS_HISTORY` نتيجة نهائية على نفس التيار (آخر
   * عنصر = النتيجة الحالية). لازمة للوحة اللي المالك قالها «حروف … سكتة …
   * أرقام»: Deepgram بينهّي نصّها، والمحلّل بيلمّها carry-over، فكلمات النتيجة
   * الأخيرة لوحدها مافيهاش لوحة الصف ⇒ كانت سكوت. المخطِّط بيبني عليها المدى
   * بنفس التحقّق بالحرف (`provePlateSpanAcrossFinals`).
   */
  finals: DgFinal[];
};

/** الوحدات الكسولة للطيّار — بتتحمّل جوّه فرع المالك بس (chunks منفصلة). */
type JudgeMods = {
  client: typeof import("@/lib/plateJudgeClient");
  fusion: typeof import("@/lib/plateFusion");
  log: typeof import("@/lib/plateJudgeLog");
};

function formatDate(iso: string) {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2,"0")}-${String(d.getMonth()+1).padStart(2,"0")}-${d.getFullYear()} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
}

/** فرق حرف واحد بالظبط بنفس الطول (Hamming == 1) — لكشف ترفرف الحرف (رعق↔حعق). */

interface CheckHit {
  id: string;
  plate: string;
  row: Record<string, string>;
  found?: boolean;                 // مطلوبة (في ملف التشييك) أو لأ
  matchType?: "exact" | "fuzzy";
  similarity?: number;
  lat?: number;
  lng?: number;
  mapsLink?: string;
  gpsError?: boolean;
  checkedAt: string;
}

// "sort" = تبويب الفرز — يظهر **للمشترك صوت VoiceX فقط** (بديل صفحة الفرز
// الأساسية اللي مالوش وصول ليها).
type CheckMode = "manual" | "camera" | "ptt" | "sheet" | "chassis" | "sort" | "cert";

interface PlateResult {
  plate: string;
  normalized: string;
  found: boolean;
  matchType?: "exact" | "fuzzy";
  similarity?: number;
  row?: Record<string, string>;
}

// One spoken plate in the voice (PTT) results window — compact row with its
// details, the manually-typed location name, and its captured GPS.
interface PttRow {
  id: string;
  plate: string;                 // displayed plate (after any learned correction / manual edit)
  originalPlate: string;         // what the parser produced before correction — diffed on edit to teach
  found: boolean;
  matchType?: "exact" | "fuzzy";
  similarity?: number;
  row?: Record<string, string>;
  vehicleType?: string;          // نوع السيارة spoken after the plate (ونيت/فان/…)
  notes?: string;                // ملاحظة المندوب اليدوية (بتتكتب بالقلم، وتتدفّق للتصدير/الفرز/المشاركة)
  needsReview?: boolean;         // الشكل مكسور (أرقام بس/حرف غريب) → محتاجة مراجعة
  /** (مهجور) اسم موقع كان بيتكتب بإيد المندوب — اتشال، «الحي-الشارع» بيغني عنه. */
  locationName?: string;
  lat?: number;
  lng?: number;
  mapsLink?: string;
  gpsError?: boolean;
  checkedAt: string;
  // توقيت اللوحة في صوت الجلسة (من كلمات Deepgram) + ثقة الكلمات — لجمع التدريب فقط.
  sessionId?: string;
  startMs?: number;
  endMs?: number;
  wordConfidenceOk?: boolean;
  /**
   * الرأي التاني من موديلنا المدرَّب — **طيّار المالك وحده**. الحقل ده مش موجود
   * خالص على صفوف أي حد تاني، فالواجهة والتصدير والتدريب كلهم زي النهاردة.
   */
  judge?: {
    oursPlate: string;        // نص موديلنا الخام
    dgPlate: string;          // لوحة Deepgram المطبّعة (اللي الصف طلع بيها أصلاً)
    fusedPlate: string;       // قرار fusePlate
    source: FusionSource;
    reason: string;
    agreed: boolean;          // ٩٩٫٠٪ صح عند الاتفاق (٩٨/١٢٠ مقطع مقيس)
    needsReview: boolean;
    accepted: boolean;        // قرار بوابة الثقة على مخرَج موديلنا
    refuseReason?: string | null;
    serverMs?: number | null;
  };
}

// Blob → base64 (بدون بادئة data:) — لحفظ صوت الجلسة في مخزن التدريب.
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onloadend = () => resolve(String(fr.result).split(",")[1] ?? "");
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
}

function extractPlateFromOcrText(rawText: string): string | null {
  const text = rawText.replace(/\s+/g, '');
  if (!text) return null;
  const ar1 = text.match(/[؀-ۿ]{2,3}[0-9٠-٩]{3,4}/)?.[0];
  const ar2 = text.match(/[0-9٠-٩]{3,4}[؀-ۿ]{2,3}/)?.[0];
  const en1 = text.match(/[A-Za-z]{2,3}[0-9]{3,4}/)?.[0];
  const en2 = text.match(/[0-9]{3,4}[A-Za-z]{2,3}/)?.[0];
  return ar1 ?? ar2 ?? en1 ?? en2 ?? null;
}

// ── Speech recognition types ─────────────────────────────────────────────────
interface SpeechRecognitionEvent {
  results: SpeechRecognitionResultList;
  resultIndex: number;
}
interface SpeechRecognitionResultList {
  readonly length: number;
  [index: number]: SpeechRecognitionResult;
}
interface SpeechRecognitionResult {
  readonly length: number;
  [index: number]: SpeechRecognitionAlternative;
  readonly isFinal: boolean;
}
interface SpeechRecognitionAlternative {
  readonly transcript: string;
  readonly confidence: number;
}
interface SpeechRecognitionInstance extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}

function createSpeechRecognition(): SpeechRecognitionInstance | null {
  const W = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  const SR = W.SpeechRecognition ?? W.webkitSpeechRecognition;
  if (!SR) return null;
  return new SR();
}

function buildGpsLink(value: string): string | null {
  const v = String(value).trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  const m = v.match(/^(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)$/);
  if (m) return toMapsLink(parseFloat(m[1]), parseFloat(m[2]));
  return null;
}

// ── Result card ───────────────────────────────────────────────────────────────
// صف بيانات قابل للتعديل بالقلم — لعرض/تعديل خانات نتيجة الشاصي (نوع السيارة/ملاحظات/المنطقة).
function EditableField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-2.5">
      <span className="shrink-0 text-[11px] font-medium text-muted">{label}</span>
      {editing ? (
        <input
          dir="rtl"
          autoFocus
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => setEditing(false)}
          onKeyDown={(e) => { if (e.key === "Enter") setEditing(false); }}
          placeholder={placeholder}
          className="min-w-0 flex-1 rounded-lg border border-brand bg-surface-2 px-2 py-1 text-sm text-ink outline-none"
        />
      ) : (
        <button onClick={() => setEditing(true)} className="flex min-w-0 flex-1 items-center justify-end gap-2 text-sm active:opacity-70">
          <span className={`truncate ${value ? "text-ink" : "text-muted"}`}>{value || placeholder || "اضغط للتعديل"}</span>
          <Pencil size={13} className="shrink-0 text-primary" />
        </button>
      )}
    </div>
  );
}

// خانة جدول قابلة للتعديل — لتعديل بيانات سجل شاصي محفوظ (نوع/ملاحظات/منطقة) من جدول السجلات.
function EditableCell({ value, onSave, placeholder }: { value: string; onSave: (v: string) => void; placeholder?: string }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  return editing ? (
    <input
      dir="rtl"
      autoFocus
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => { setEditing(false); if (draft !== value) onSave(draft.trim()); }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      className="w-full min-w-[70px] rounded border border-brand bg-surface-2 px-1 py-0.5 text-xs text-ink outline-none"
    />
  ) : (
    <button onClick={() => setEditing(true)} className="flex w-full items-center justify-between gap-1 text-right active:opacity-70">
      <span className={value ? "text-ink" : "text-muted"}>{value || placeholder || "—"}</span>
      <Pencil size={11} className="shrink-0 text-primary/60" />
    </button>
  );
}

function ResultCard({ result, plateCol, selectedCols, onExport, onShare, priorCheck }: { result: PlateResult; plateCol: string | null; selectedCols?: Set<string>; onExport?: (result: PlateResult) => void | Promise<void>; onShare?: (result: PlateResult) => void | Promise<void>; priorCheck?: FieldCheckEntry }) {
  const [exportState, setExportState] = useState<"idle" | "saving" | "done">("idle");
  const [shareState, setShareState] = useState<"idle" | "sharing">("idle");

  async function handleExport() {
    if (!onExport || exportState !== "idle") return;
    setExportState("saving");
    try {
      await onExport(result);
      setExportState("done");
    } catch {
      setExportState("idle");
    }
  }

  async function handleShare() {
    if (!onShare || shareState !== "idle") return;
    setShareState("sharing");
    try {
      await onShare(result);
    } catch {
      /* ignore — share fell back or was cancelled */
    } finally {
      setShareState("idle");
    }
  }

  if (!result.found) {
    return (
      <div className="rounded-xl border-2 border-danger/40 bg-danger/10 p-4">
        <div className="flex items-center justify-center gap-2 mb-3">
          <XCircle size={16} className="text-danger shrink-0" />
          <span className="text-xs font-bold text-danger">غير موجود في ملف التشييك</span>
        </div>
        <div className="flex justify-center">
          <PlateBadge value={result.plate} size="md" />
        </div>
      </div>
    );
  }

  const isFuzzy = result.matchType === "fuzzy";
  const extras = result.row
    ? Object.entries(result.row).filter(([k, v]) => {
        if (k === plateCol || !String(v).trim()) return false;
        if (selectedCols && selectedCols.size > 0 && !selectedCols.has(k)) return false;
        return true;
      })
    : [];

  return (
    <div className={`rounded-xl border-2 p-4 ${isFuzzy ? "border-alert/60 bg-alert/10" : "border-brand/60 bg-brand/10"}`}>
      {/* Header */}
      <div className="flex items-center justify-center gap-2 mb-3">
        {isFuzzy
          ? <AlertTriangle size={16} className="text-alert shrink-0" />
          : <CheckCircle2 size={16} className="text-brand shrink-0" />}
        <span className={`text-xs font-bold ${isFuzzy ? "text-alert" : "text-brand"}`}>
          {isFuzzy ? `مشتبه به ${result.similarity}%` : "موجود!"}
        </span>
      </div>
      {/* Already-checked notice */}
      {priorCheck && (
        <div className="mb-3 flex items-center justify-center gap-1.5 rounded-lg bg-amber-500/15 px-3 py-1.5 text-[11px] font-bold text-amber-500">
          <History size={13} className="shrink-0" />
          <span>اتشيّكت قبل كده — {formatDate(priorCheck.checkedAt)}</span>
        </div>
      )}
      {/* Plate badge */}
      <div className="flex justify-center mb-3">
        <PlateBadge value={result.plate} size="md" />
      </div>
      {/* شهادة السحب — بحث تلقائي في Drive؛ لو لقاها تظهر «شهادة» للتحميل/المشاركة */}
      <div className="mb-3 flex justify-center">
        <CertificateBadge plate={result.plate} />
      </div>
      {/* Extra details */}
      {extras.length > 0 && (
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-white/10 pt-3 mt-1">
          {extras.map(([k, v]) => {
            const gpsLink = buildGpsLink(String(v));
            return (
              <div key={k} className="flex flex-col min-w-0">
                <span className="text-[10px] text-muted leading-tight">{k}</span>
                {gpsLink ? (
                  <a href={gpsLink} target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-1 text-xs text-primary">
                    <MapPin size={11} className="shrink-0" />خريطة
                  </a>
                ) : (
                  <span className="text-xs text-ink truncate">{String(v)}</span>
                )}
              </div>
            );
          })}
        </div>
      )}
      {/* Actions: export to the protected sheet + share (with photo) to WhatsApp */}
      {(onExport || onShare) && (
        <div className="mt-3 flex gap-2">
          {onExport && (
            <button
              onClick={handleExport}
              disabled={exportState !== "idle"}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-bold transition active:scale-95 disabled:active:scale-100 ${
                exportState === "done" ? "bg-brand/20 text-brand" : "bg-brand text-night"
              }`}
            >
              {exportState === "saving" ? (
                <><Loader2 size={15} className="animate-spin" /> جارٍ...</>
              ) : exportState === "done" ? (
                <><Check size={15} /> أُضيفت</>
              ) : (
                <><ClipboardCheck size={15} /> تصدير للتشييك</>
              )}
            </button>
          )}
          {onShare && (
            <button
              onClick={handleShare}
              disabled={shareState !== "idle"}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary py-2.5 text-sm font-bold text-night transition active:scale-95 disabled:opacity-60"
            >
              {shareState === "sharing" ? (
                <><Loader2 size={15} className="animate-spin" /> جارٍ...</>
              ) : (
                <><Share2 size={15} /> نشر واتساب</>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * مفتاح لوحة صف الشاص لأغراض التلوين — بيكتشف عمود اللوحة من **أعمدة الصف نفسه**
 * (الصف ممكن ييجي من ورقة تانية بأعمدة مختلفة عن ملف التشييك)، وبيتحقّق من شكل
 * اللوحة (٣ حروف + ٤ أرقام) — لأن detectPlateColumn بيرجّع أول عمود لو مالقاش،
 * فبدون التحقّق ممكن قيمة عشوائية (بنك/رقم) تتلوّن كأنها لوحة مكررة.
 */
function plateKeyFromRow(row: Record<string, string>): string {
  const col = detectPlateColumn(Object.keys(row), [row]);
  const k = plateKey(String(col ? row[col] ?? "" : ""));
  const letters = k.replace(/[0-9]/g, "");
  const digits = k.replace(/[^0-9]/g, "");
  return letters.length === 3 && digits.length === 4 ? k : "";
}

// كاش على مستوى الموديول — بيخلّي قوائم التشييك (يدوي/كاميرا/صوتي) تعيش عبر
// التنقّل بين الصفحات وفتح/قفل التطبيق (طول ما الجلسة شغّالة)، مايتأثرش بحد
// مساحة localStorage. القوائم تتمسح بس لما المندوب يمسحها بنفسه.
let icHitsCache: CheckHit[] | null = null;
let icPttCache: PttRow[] | null = null;
let icManualDraftCache: FieldCheckEntry[] | null = null;
// أي صفوف (كاميرا/صوت) اتصدّرت للسجلات — لازم تفضل محفوظة زي القوائم نفسها،
// وإلا بعد إعادة فتح التطبيق نفس التشييك يتحسب مرتين (القائمة + السجلات) فيظهر
// «مكرر» وهو مرة واحدة، وكمان زر التصدير يعيد تصدير اللي اتصدّر.
let icHitsExportedCache: string[] | null = null;
let icPttExportedCache: string[] | null = null;

/**
 * 🛡️ لوحات الصوت اللي بتوصل **بعد** الخروج من الصفحة (المحرّك بيطلّع آخر اللوحات بعد الإيقاف بثواني) —
 * للصفحة المفتوحة دلوقتي، وإلا بتتحفظ على الموبايل على طول. شوف `lib/safeDrafts.ts`. السوبر أدمن الأول.
 */
const pttSink = createDraftSink<PttRow>({
  read: () => icPttCache,
  load: () => loadDraft<PttRow>("ptt", "ic-ptt-results"),
  write: (next) => { icPttCache = next; void saveDraft("ptt", "ic-ptt-results", next); },
});

// ── Main page ─────────────────────────────────────────────────────────────────
/** مرجع ثابت لقايمة فاضية — عشان الـmemo مايرجّعش مصفوفة جديدة كل رندر. */
const EMPTY_ENTRIES: FieldCheckEntry[] = [];

export default function InstantCheckPage() {
  const [checkTable, setCheckTable] = useState<ExcelTable | null>(null);
  /**
   * ملفات تشييك إضافية (زر «+»). بتشتغل مع الأساسي كأنهم **شيت واحد** في كل
   * حاجة: يدوي · صوتي · كاميرا · شاص. بتتخزّن في سلوتات `check-2`, `check-3`…
   * فتفضل بعد قفل التطبيق، زي شيتات الإحالة الإضافية في صفحة الفرز بالظبط.
   */
  const [extraChecks, setExtraChecks] = useState<{ id: number; table: ExcelTable | null; file: File | null }[]>([]);
  const [checkFile, setCheckFile] = useState<File | null>(null);
  /**
   * المشترك **صوت VoiceX فقط** (`rest_pages_enabled = false`): مالوش صفحة الفرز
   * الأساسية، فبيشوف تبويبات أقل (صوتي · السجلات · فرز) وتبويب «فرز» بيظهر **له
   * هو بس**. `null` = لسه بنجيب البروفايل (نعرض الوضع العادي لحد ما يوصل).
   */
  const [voiceOnly, setVoiceOnly] = useState<boolean | null>(null);
  // تبويب «السجلات»: سجلاتي ولا سجلات المجموعة كلها. اللي مش في مجموعة
  // مايشوفش الزرّين أصلاً.
  const [recordsScope, setRecordsScope] = useState<"mine" | "group">("mine");
  /**
   * 📋 تابين في «السجلات» (١٨ أكتوبر ٢٠٢٦) — المالك: «تاب جديد في صفحه السجلات هنسميه داتا
   * التسجيلات … والتاب التاني الخاص بالتشييك الفوري اللي بيتصدر من فويس برو دة هتسميه سجل التشييك
   * … كل واحد يظهر في التاب بتاعه». «داتا التسجيلات» = اللي اتصدّر من المجمّع (`fc-mj-`).
   * التابين بيظهروا بس لو فيه لوحات من المجمّع أو المندوب يقدر يستخدمه — غير كده الشكل القديم بالحرف.
   */
  const [recordsTab, setRecordsTabState] = useState<"check" | "mjdata">("check");
  useEffect(() => {
    try {
      if (localStorage.getItem("ph:records:tab") === "mjdata") setRecordsTabState("mjdata");
    } catch { /* تخزين مقفول — الافتراضي */ }
  }, []);
  const setRecordsTab = (t: "check" | "mjdata") => {
    setRecordsTabState(t);
    try { localStorage.setItem("ph:records:tab", t); } catch { /* ignore */ }
  };
  /** يقدر يستخدم المجمّع (كل الخدمات / سوبر أدمن) ⇒ تاب «داتا التسجيلات» ظاهر حتى لو فاضي */
  const [mjAllowed, setMjAllowed] = useState(false);
  const [hasTeam, setHasTeam] = useState(false);
  // تبويب «صوتي» بيظهر للمفعّل عنده الصوت بس. `null` = لسه بنقرا.
  const [voiceAllowed, setVoiceAllowed] = useState<boolean | null>(null);
  // اسم الشارع اللي المندوب بيكتبه بإيده — بيتختم على كل لوحة **من لحظة
  // كتابته**، فتغييره بيمشي للأمام بس. بيتحفظ على الجهاز عشان مايضيعش
  // لما يخرج من الصفحة ويرجع وهو لسه في نفس الشارع.
  const [streetName, setStreetName] = useState("");
  const streetRef = useRef("");
  useEffect(() => {
    (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (!data.user) return;
        // العلمين في استعلام واحد — رحلة شبكة واحدة بدل اتنين على شبكة الموبايل.
        // 🔘 `mujammaa_enabled` (زرار الأدمن ⇒ تاب «داتا التسجيلات») — لو الـSQL لسه ماتشغّلش بنقرا من غيره
        const uid = data.user.id;
        const { data: prof } = await selectWithOptional<Record<string, unknown>>(
          (cols) => supabase.from("profiles").select(cols).eq("id", uid).single(),
          "rest_pages_enabled, voicex_enabled, is_super, voicex_until, rest_until, team",
          MJ_FLAG_COL,
        );
        const row = prof as { rest_pages_enabled?: boolean; voicex_enabled?: boolean; is_super?: boolean; voicex_until?: string | null; rest_until?: string | null; team?: string | null; mujammaa_enabled?: boolean | null } | null;
        setHasTeam(!!row?.team);
        // «صوت فقط» = باقي البرنامج مش متاح (مقفول يدويًا أو أيامه خلصت). السوبر
        // أدمن مالوش انتهاء. voiceTabVisible بياخد في حسابه انتهاء أيام الصوت.
        const restAvailable = row?.is_super === true || (!!row && row.rest_pages_enabled !== false && serviceActive(row.rest_until));
        setVoiceOnly(row ? !restAvailable : false);
        const allowed = voiceTabVisible(row, loadCachedVoiceAccess());
        setVoiceAllowed(allowed);
        setMjAllowed(canUseMujammaa(row));
        if (row) saveCachedVoiceAccess(allowed);   // مرجع الأوفلاين المرة الجاية
      } catch {
        setVoiceOnly(false);
        // فشل القراءة (أوفلاين) → آخر قيمة معروفة على الجهاز.
        setVoiceAllowed(voiceTabVisible(null, loadCachedVoiceAccess()));
      }
    })();
  }, []);
  // حالة الـ GPS (منقولة من صفحة التسجيل) — تظهر فوق مربع ملف التشييك عشان
  // المندوب يتأكد إن الموقع شغّال بدقّة قبل التشييك (الموقع مهم لكل صف).
  const [gps, setGps] = useState<GpsCoords | null>(null);
  const [gpsAddress, setGpsAddress] = useState<string>("جارٍ تحديد الموقع...");
  const [gpsBoxOpen, setGpsBoxOpen] = useState(true);
  const [gpsRefreshing, setGpsRefreshing] = useState(false);
  // رسالة سبب فشل «تحديث» — بتتعرض للمندوب. كانت `catch {}` صامتة، فالزرار
  // كان يبان بايظ (شكوى مندوب ٢٠٢٦/٠٨/٠٢). السبب مهم: يخرج برّه؟ يفتح الأذونات؟
  const [gpsMsg, setGpsMsg] = useState<string | null>(null);
  const [mode, setMode] = useState<CheckMode>(() => {
    if (typeof window === "undefined") return "manual";
    const saved = window.localStorage.getItem("ph:check:mode");
    return saved === "camera" || saved === "ptt" || saved === "sheet" ? saved : "manual";
  });
  // تذكّر التبويب النشط — يرجّع المندوب لنفس التبويب لما يرجع لصفحة تشييك.
  useEffect(() => {
    try { window.localStorage.setItem("ph:check:mode", mode); } catch { /* ignore */ }
  }, [mode]);
  // 📄🔔 الدوسة على إشعار «شهايد جديدة» (مشترك الصوت فقط) بتفتح الصفحة على تبويب «شهايد».
  useEffect(() => {
    try { if (new URLSearchParams(window.location.search).get("tab") === "cert") setMode("cert"); } catch { /* ignore */ }
  }, []);

  // الشريط التحتي (للمشترك صوت-فقط) بيبدّل التبويب من مخزن checkTab. بنطبّق أي
  // تبديل منه على mode، ونبلّغ المخزن بالتبويب الحالي عشان الشريط يعلّم الزر
  // النشط صح. مابنفرضش تبويب عند الدخول — التذكّر (localStorage) يفضل شغّال.
  useEffect(() => onCheckTabChange((t) => setMode(t)), []);
  useEffect(() => { setCheckTab(mode); }, [mode]);
  /**
   * 🔒 صلاحيات أعضاء المجموعة (المالك ١١ أكتوبر ٢٠٢٦ — `lib/groupLocks.ts`): العضو المقفول عليه السجلات مايشوفش
   * تبويب «السجلات»، والمقفول عليه الفرز (أو السجلات) مايشوفش «فرز» — بيشيّك ويصدّر بس. التعديل والتحميل جوّه
   * «السجلات» بيستخبوا لوحدهم. المسئول ومن غير مجموعة: ولا حاجة بتتغيّر.
   */
  const memberLocks = useMemberLocks();
  const lockedTabs = lockedCheckTabs(memberLocks);
  useEffect(() => {
    if ((mode === "sheet" || mode === "sort") && lockedCheckTabs(memberLocks).has(mode)) setMode("manual");
  }, [memberLocks, mode]);
  /**
   * حارس تبويبات المشترك صوت-فقط: تبويبه المحفوظ ممكن يكون واحد من المخفيين
   * (يدوي/كاميرا/شاص) من قبل ما يتقفل عنه — من غير ده الصفحة تفضل فاضية لأن
   * التبويب مش موجود في الشريط. برضه لو حد غير صوت-فقط عنده «فرز» محفوظ.
   */
  useEffect(() => {
    if (voiceOnly === null) return;
    // الصوت مقفول والمندوب واقف على تبويب «صوتي» (محفوظ من قبل القفل) → نطلّعه.
    // للمشترك صوت-فقط مافيش يدوي، فبيروح للسجلات.
    if (voiceAllowed === false && mode === "ptt") { setMode(voiceOnly ? "sheet" : "manual"); return; }
    // المشترك صوت-فقط بقى معاه «يدوي» و«شاص» كمان — الممنوع عنه بس «كاميرا».
    if (voiceOnly && mode === "camera") {
      setMode(voiceAllowed === false ? "sheet" : "ptt");
    }
    // «فرز» و«شهايد» تبويبات للمشترك صوت-فقط بس — غيره لو واقف عليهم يرجع «يدوي».
    if (!voiceOnly && (mode === "sort" || mode === "cert")) setMode("manual");
  }, [voiceOnly, voiceAllowed, mode]);

  // Manual
  const [manualInput, setManualInput] = useState("");
  // ── الكيبورد الذكي (اختياري) — يقلب أرقام تلقائي بعد ٣ حروف في التشييك اليدوي.
  //    الافتراضي مقفول = السلوك الحالي (حروف دايماً). التفضيل يتحفظ على الجهاز.
  const [smartKb, setSmartKb] = useState(false);
  const manualInputRef = useRef<HTMLInputElement>(null);
  const prevKbModeRef = useRef<"text" | "numeric">("text");
  const manualKbMode = plateKeyboardMode(manualInput, smartKb);
  useEffect(() => { setSmartKb(readSmartKeyboard()); }, []);
  // عند **لحظة التحوّل بس** (text↔numeric): خروج ودخول سريع للخانة عشان الكيبورد
  // المفتوح يعيد الرسم — تغيير inputMode لوحده مايقلبش كيبورد مفتوح (النظام بيقراه
  // عند التركيز بس). لو الخانة مش مركّز عليها مانعملش حاجة.
  useEffect(() => {
    if (prevKbModeRef.current === manualKbMode) return;
    prevKbModeRef.current = manualKbMode;
    const el = manualInputRef.current;
    if (!el || document.activeElement !== el) return;
    el.blur();
    requestAnimationFrame(() => el.focus());
  }, [manualKbMode]);
  /** قفل ضد الدوس المتكرر على «تشييك»/إنتر (كان بيكرّر اللوحة). */
  const manualBusyRef = useRef(false);
  /** مؤقّت التشييك التلقائي لما اللوحة تكمل. */
  const autoCheckRef = useRef<number | null>(null);
  const [manualError, setManualError] = useState<string | null>(null);
  const [manualResult, setManualResult] = useState<PlateResult | null>(null);
  // Manual working-list (draft) — plates typed here stay local until the
  // delegate presses «تصدير للسجلات», mirroring the voice (PTT) flow.
  const [manualDraft, setManualDraft] = useState<FieldCheckEntry[]>([]);
  const [draftEdit, setDraftEdit] = useState<{ id: string; field: string } | null>(null);
  const [draftEditValue, setDraftEditValue] = useState("");
  const [manualSel, setManualSel] = useState<Set<string>>(new Set());
  const [manualExporting, setManualExporting] = useState(false);
  /**
   * قفل تصدير **واحد** لكل مسارات التصدير (زرار الصوت · زرار الكاميرا ·
   * التصدير التلقائي · تأثير قفل التسجيل).
   *
   * المندوب ضغط «تصدير» كذا مرة والتطبيق هنج، فاشتغلت كذا عملية حفظ على نفس
   * اللوحات. المعرّف الثابت بيمنع التكرار في القاعدة، والقفل ده بيمنع الشغل
   * المتوازي من أصله (وبيخلّي الزرار يبان «جاري التصدير...» فالمندوب يعرف
   * إن اللي دوسه ماشي).
   */
  const exportBusyRef = useRef(false);
  const [exportBusy, setExportBusy] = useState(false);

  // ── التصدير التلقائي ──────────────────────────────────────────────────────
  // مقفول = زي ما البرنامج شغّال بالظبط (المندوب بيدوس «تصدير للسجلات»).
  // مفتوح = اللوحات بتروح لشيت السجلات لوحدها. الإعداد بيتقرا بعد التحميل
  // (مش في القيمة الابتدائية) عشان مايحصلش اختلاف بين رسم السيرفر والمتصفح.
  const [autoExport, setAutoExport] = useState(false);
  const autoBusyRef = useRef(false);                            // مانشتغلش مرتين في نفس الوقت
  const [manualZoom, setManualZoom] = useState(3);
  const manualPinchRef = usePinchZoom(manualZoom, setManualZoom);
  // زوم نافذة نتيجة التشييك الصوتي (+ زوم بإصبعين).
  const [pttZoom, setPttZoom] = useState(3);
  const pttPinchRef = usePinchZoom(pttZoom, setPttZoom);

  // Camera
  const [cameraImage, setCameraImage] = useState<string | null>(null);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraResult, setCameraResult] = useState<PlateResult | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraRawText, setCameraRawText] = useState<string | null>(null);
  const [cameraInputPlate, setCameraInputPlate] = useState("");
  // GPS captured at the moment the photo was taken — reused by export + share
  const [cameraGps, setCameraGps] = useState<{ lat: number; lng: number } | null>(null);
  // نتيجة تشييك الشاصي (VIN) — مود «شاص».
  const [cameraChassisResult, setCameraChassisResult] = useState<{ vin: string; match: ChassisMatch } | null>(null);
  // لوحة تسجيل الشاصي: خانات يكتبها المندوب + GPS/تاريخ تلقائي.
  const [chVehicleType, setChVehicleType] = useState("");
  const [chNotes, setChNotes] = useState("");
  const [chRegion, setChRegion] = useState("");
  const [chDate, setChDate] = useState<string>("");
  const [chSaved, setChSaved] = useState(false);
  const [chLastSavedId, setChLastSavedId] = useState<string | null>(null);
  const [chLocEditing, setChLocEditing] = useState(false);
  const [chLocInput, setChLocInput] = useState("");
  // رابط موقع مخصّص (لو المندوب لصق رابط خرائط مختصر مفهوش إحداثيات) — يفوت على cameraGps.
  const [chLocLink, setChLocLink] = useState<string | null>(null);
  const [chassisRecords, setChassisRecords] = useState<ChassisRecord[]>([]);
  useEffect(() => { setChassisRecords(getChassisRecords()); }, []);
  // مربع الشاص: يعرض ٢ بس افتراضياً، والباقي يفتح بزر. والتعديل بوضع «تعديل»
  // على نسخة draft — التغيير/الحذف مايتحفظش إلا لما يدوس «حفظ» ويأكّد.
  const [chassisExpanded, setChassisExpanded] = useState(false);
  const [chassisEditMode, setChassisEditMode] = useState(false);
  const [chassisDraft, setChassisDraft] = useState<ChassisRecord[]>([]);
  function enterChassisEdit() {
    setChassisDraft(chassisRecords.map((r) => ({ ...r })));
    setChassisEditMode(true);
    setChassisExpanded(true);   // نعرض الكل وقت التعديل
  }
  function cancelChassisEdit() { setChassisEditMode(false); setChassisDraft([]); }
  function saveChassisEdit() {
    if (!window.confirm("هل تريد حفظ البيانات؟")) return;
    setChassisRecords(replaceChassisRecords(chassisDraft));
    setChassisEditMode(false);
    setChassisDraft([]);
  }
  // مشاركة شيت التسجيلات: زر واحد يفتح خيار (واتساب / صورة).
  const [showFieldShareChooser, setShowFieldShareChooser] = useState(false);
  // 📍 «بدون مواقع» في مشاركة شيت التسجيلات (طلب المالك ٢٨ سبتمبر ٢٠٢٦).
  //    مش محفوظ عن قصد: كل مشاركة بتبدأ بالمواقع زي الأول، فمحدّش يبعت شيت
  //    من غير مواقع وهو ناسي إن العلامة متعلّمة من مرة فاتت.
  const [shareNoLocation, setShareNoLocation] = useState(false);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const chassisCamInputRef = useRef<HTMLInputElement>(null);
  const chassisGalInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  // تثبيت صورة الكاميرا: تفضل بعد الخروج من التطبيق، وتتمسح فقط لما المندوب
  // يدوس «مسح» (resetCamera). نخزّنها في localStorage ونرجّعها عند التحميل.
  useEffect(() => {
    try {
      const img = window.localStorage.getItem("ph:check:camImage");
      if (!img) return;
      setCameraImage(img);
      setCameraInputPlate(window.localStorage.getItem("ph:check:camPlate") ?? "");
      const r = window.localStorage.getItem("ph:check:camResult");
      if (r) setCameraResult(JSON.parse(r) as PlateResult);
    } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    try {
      if (cameraImage) {
        window.localStorage.setItem("ph:check:camImage", cameraImage);
        window.localStorage.setItem("ph:check:camPlate", cameraInputPlate);
        window.localStorage.setItem("ph:check:camResult", cameraResult ? JSON.stringify(cameraResult) : "");
      } else {
        window.localStorage.removeItem("ph:check:camImage");
        window.localStorage.removeItem("ph:check:camPlate");
        window.localStorage.removeItem("ph:check:camResult");
      }
    } catch { /* quota / unavailable */ }
  }, [cameraImage, cameraInputPlate, cameraResult]);

  // Live camera viewfinder
  const [liveStream, setLiveStream] = useState<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  // PTT
  const [pttListening, setPttListening] = useState(false);
  const [pttLiveText, setPttLiveText] = useState("");
  // أي محرك تفريغ شغّال دلوقتي (عشان المستخدم يعرف مش بيخمّن) + هل بيسمع فعلاً (VAD).
  const [pttEngine, setPttEngine] = useState<null | "deepgram" | "speechmatics" | "whisper" | "local" | "voicex">(null);
  const [pttMicActive, setPttMicActive] = useState(false);
  const [pttLevel, setPttLevel] = useState(0);   // مستوى الصوت اللحظي ٠..١ (مؤشّر VoiceX المتحرك)
  const pttLevelAtRef = useRef(0);
  /**
   * 🔴 خنق مؤشّر الصوت — **ده سبب «الصفحة بتهنج» و«٥ لوحات مرة واحدة».**
   *
   * `onLevel` بيتنده من `requestAnimationFrame` (`micEngine.ts:157-165`) يعني
   * **٦٠-١٢٠ مرة في الثانية**، وكل نداء كان `setPttLevel` = إعادة رسم كاملة
   * لمكوّن طوله ~٢٠٠٠ سطر وجوّاه جدولين بيلفّوا على **كل** صفوف التشييك
   * بـ`sortNear()` (map+sort+map على كل رندر). النتيجة خيط رئيسي مزنوق.
   *
   * وde مش بطء عرض بس: `setInterval` **مابيكوّمش** النداءات الفايتة، فأي
   * تجميد بيخلّي تيكة تصريف واحدة تطلّع **كل** اللوحات المستحقة مرة واحدة
   * (= الرشقة)، وتجميد أطول من ~٣.٥ث بيخلّي صوت **مايتبعتش للموديل خالص**
   * (= لوحات مش بتتكتب).
   *
   * ٨٠ms = ١٢.٥ إطار/ث — المؤشّر لسه بيتحرّك بسلاسة للعين.
   *
   * ⚠️ **الصفر بيعدّي دايماً بلا خنق**: `stop()` بينده `onLevel(0)`
   *    (`voicexEngine.ts:428`)، ولو اتخنق المؤشّر بيتجمّد مضوّي بعد ما
   *    المندوب يقفل التسجيل.
   */
  function throttledPttLevel(lvl: number) {
    const now = Date.now();
    if (lvl !== 0 && now - pttLevelAtRef.current < 80) return;
    pttLevelAtRef.current = now;
    setPttLevel(lvl);
  }
  // عرض «الصالة»: بطاقة لكل لوحة برقمها بخط كبير، وباقي البيانات ورا سحبة
  // لليسار. الجدول القديم لسه موجود بضغطة زرار (مافيش حاجة اتشالت).
  const [pttCardView, setPttCardView] = useState(true);
  // التشخيص التقني (اسم المحرك + النص الخام) يظهر **للسوبر أدمن فقط** — لا
  // المناديب ولا الأدمنز العاديين.
  const [isSuper, setIsSuper] = useState(false);
  // شكل «الصالة» (البطاقات + الستايل الفخم + المؤشّر الجديد) — **للكل**
  // دلوقتي بعد ما المالك عاينه. زرار «جدول» بيرجّع الشكل القديم بالكامل
  // (جدول + مؤشّر قديم + بلا الغلاف الفخم) لأي مندوب مش مرتاح ليه.
  const luxeVoice = pttCardView;
  // آخر نصوص خام سمعها المحرك (قبل التحليل) — لوحة ديبج للسوبر أدمن لتشخيص الدقة.
  const [pttRawLog, setPttRawLog] = useState<string[]>([]);
  const pttRawLogRef = useRef<string[]>([]);
  const [pttResults, setPttResults] = useState<PttRow[]>([]);
  /**
   * 🛡️ **كل تغيير في لوحات الصوت بيعدّي من هنا.** الصفحة مفتوحة ⇒ زي الأول بالحرف. اتقفلت (والسوبر أدمن —
   * `safeDraftsOn`) ⇒ اللوحة اللي وصلت متأخر بتروح للصفحة المفتوحة أو بتتحفظ على الموبايل بدل ما تضيع.
   */
  const mountedRef = useRef(true);
  const detachPttSinkRef = useRef<(() => void) | null>(null);
  /** أحدث «إيقاف» (`stopPtt`) — بيتنده من الخروج من الصفحة. */
  const stopPttRef = useRef<() => Promise<void>>(async () => {});
  const setPttRows = useCallback((next: PttRow[] | ((prev: PttRow[]) => PttRow[])) => {
    const fn = typeof next === "function" ? next : () => next;
    if (mountedRef.current || !safeDraftsOn()) setPttResults(fn);
    else void pttSink.apply(fn);
  }, []);
  useEffect(() => {
    mountedRef.current = true;
    detachPttSinkRef.current = pttSink.attach((fn) => setPttResults(fn));
    return () => {
      mountedRef.current = false;
      detachPttSinkRef.current?.();
      detachPttSinkRef.current = null;
    };
  }, []);
  /**
   * 🙈 تاب «صوتي» ظاهر؟ — المالك: «ابدأ اخفي صفحة صوتي» (Voice PRO بديلها). 🔒 السوبر
   * أدمن الأول. ولو لسه فيها لوحات ماتصدّرتش، بيفضل ظاهر لحد ما تخلص (`lib/sawtiHidden.ts`).
   */
  const sawtiShown = sawtiTabVisible({ hidden: sawtiHiddenFor(isSuper), leftover: pttResults.length });
  // 🙈 «صوتي» اتخبّت ومفيش لوحات فيها ⇒ نطلّع المندوب منها — نفس سلوك قفل الصوت
  useEffect(() => {
    if (!sawtiShown && mode === "ptt") setMode(voiceOnly ? "sheet" : "manual");
  }, [sawtiShown, mode, voiceOnly]);
  // «الأقرب» — ترتيب قوائم اللوحات (يدوي/صوتي/سجل) حسب أقرب سيارة لموقع المندوب.
  // مشترك بين القوائم التلاتة: زر في أي قائمة يفعّل الترتيب في كلها.
  const [icNearest, setIcNearest] = useState(false);
  const [icUserLoc, setIcUserLoc] = useState<{ lat: number; lng: number } | null>(null);

  // زرار «تسجيل الموقع»: مقفول = السيارة تتشيّك وتتسجّل من غير موقع (يدوي/صوت).
  // بيتخزّن على الجهاز فيفضل بعد قفل التطبيق. الدوال اللي بتختم الموقع غير
  // متزامنة، فبتقرا من الـref مش من الحالة (عشان ماتقراش قيمة قديمة).
  const [gpsOff, setGpsOffState] = useState(false);
  const gpsOffRef = useRef(false);
  useEffect(() => { const v = loadGpsOff(); gpsOffRef.current = v; setGpsOffState(v); }, []);
  function toggleGpsOff() {
    const next = !gpsOffRef.current;
    gpsOffRef.current = next;
    setGpsOffState(next);
    saveGpsOff(next);
  }
  const [icLocating, setIcLocating] = useState(false);
  const [pttError, setPttError] = useState<string | null>(null);
  /**
   * 🔇 **نوافذ اتخطّت** — عشان الرمي مايفضلش صامت.
   *
   * قبل كده المحرك كان بيرمي النطق لما الموديل يبقى مشغول **بلا أي أثر**:
   * المندوب بيقول والشاشة فاضية ومافيش سطر يقول ليه (بلاغ المالك ٢٢
   * سبتمبر: «بيشتغل شوي وبعدين ميطلعش لوحات»). الرمي اتصلّح، والعدّاد ده
   * بيخلّي أي تخطٍّ **يبان** بدل ما نرجع نخمّن تاني.
   */
  const [pttSkips, setPttSkips] = useState<Record<string, number>>({});
  /**
   * 🎚️ معدّل العيّنات الحقيقي للميك. بيتعرض جنب عدّاد التخطّي لما يبقى **مش**
   * ١٦kHz — لأن ساعتها الجهاز بيرفع ٣ أضعاف البايتات وده لوحده بيفسّر «تقيل
   * عندي» من غير أي عيب في السيرفر. شوف `onReady` في `lib/voicexEngine.ts`.
   */
  const [pttSampleRate, setPttSampleRate] = useState<number | null>(null);
  const [pttSel, setPttSel] = useState<Set<string>>(new Set());
  // The most recent MATCHED (wanted) plate — shown as a big prominent alert.
  const [pttAlert, setPttAlert] = useState<PttRow | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const isListeningRef = useRef(false);
  // Elapsed listening time (seconds) shown under the mic button while recording.
  const [pttSeconds, setPttSeconds] = useState(0);
  const pttTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // إيقاف مؤقت للتسجيل — المندوب يوقف عشان يعدّل لوحة غلط من غير ما يكبر وقت
  // التسجيل، وبعدين يكمّل. الـref للقراءة الفورية جوه معالِجات التفريغ (البوابة).
  const [pttPaused, setPttPaused] = useState(false);
  const pttPausedRef = useRef(false);
  // ── مسار Whisper السحابي المتواصل (لو فيه مفتاح Groq) ──
  const pttChunkTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pttChunkBusyRef = useRef(false);            // جزء بيتبدّل/بيترفع دلوقتي؟
  const pttSessionStateRef = useRef<SessionState>(newSessionState()); // carry-over للمحلّل
  const pttRowIdxRef = useRef(0);                    // ترقيم فريد لصفوف نفس الملّي ثانية
  // ── Deepgram streaming (لو فيه مفتاح Deepgram — أدق تفريغ بالمصري) ──
  const dgSocketRef = useRef<WebSocket | null>(null);
  const dgRecorderRef = useRef<MediaRecorder | null>(null);
  const dgRecStartRef = useRef<number | null>(null); // لحظة بدء التسجيل (ساعة حقيقية) — لتوقيت التدريب المحكم
  const dgStreamRef = useRef<MediaStream | null>(null);
  const dgGateRef = useRef<SpeechGate | null>(null);   // بوابة الكلام (VAD)
  const dgKeepAliveRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const dgMicPollRef = useRef<ReturnType<typeof setInterval> | null>(null); // تحديث مؤشّر "بيسمع"
  // شبكة أمان: آخر لحظة وصل فيها نص من المحرك + مؤقّت الحارس. لو المندوب بيتكلم
  // ومفيش أي نص بقاله فترة طويلة، يبقى القناة اتعطّلت (مايك/بوابة/سوكيت) —
  // نعيد تشغيل البث تلقائياً بدل ما المندوب يفضل يتكلم والكلام رايح في الهوا.
  const dgLastTextAtRef = useRef<number>(0);
  const dgWatchdogRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const dgAutoRestartsRef = useRef(0);
  const dgReconnectsRef = useRef(0); // عدّاد إعادة اتصال Deepgram (محدود عشان مايعملش لوب)
  // جيل التيار: بيزيد مع كل `startDeepgramPtt`. إعادة الاتصال بتعمل سوكيت **ومسجّل**
  // جديدين، فساعة Deepgram و`dgRecStartRef` و`judgeStreamBaseRef` يتصفّروا مع بعض.
  // نتيجة نهائية متأخّرة من السوكيت القديم صوتها **قبل** البادئة الحالية = مافيش
  // مرساة سليمة ⇒ الرأي التاني بيسكت `stale_stream` بدل ما يقصّ صوت لوحة تانية.
  const dgStreamSeqRef = useRef(0);
  // أجزاء صوت فشل إرسالها لـDeepgram على التيار ده. أي جزء ضايع = المحرك سمع صوت
  // أقصر مننا ⇒ ساعة كلماته زحفت بمقدار مش معروف ⇒ نرجع لساعة الحقيقة المحكمة.
  const dgAudioDropRef = useRef(0);
  const smHandleRef = useRef<SpeechmaticsHandle | null>(null); // جلسة Speechmatics
  const voicexEngineRef = useRef<import("@/lib/voicexEngine").VoicexEngineController | null>(null); // محرك VoiceX المستقل
  // شفاء ذاتي: لو النفق وقع ورجعنا لديبجرام، نجسّ VoiceX دورياً ونرجّعله أول ما يرجع
  // (النفق المجاني بيقع لحظياً — من غير ده الجلسة بتعلق على ديبجرام لحد ما توقف وتشغّل).
  const voicexRetryRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const voicexSwitchingRef = useRef(false);
  // حارس تكرار الصوت: آخر لوحة اتفرّغت + وقتها — عشان لو نفس النطق اتفرّغ مرتين
  // (Deepgram بيبعت النتيجة النهائية مرتين: نهاية المقطع + نقطة الصمت) مايتكتبش مرتين.
  // خريطة اللوحات اللي ظهرت + آخر لحظة (منقولة من seenRef بتاع المعمل): إعادة نطق
  // نفس اللوحة خلال ٦ث = نفس السيارة اتأكدت تاني → نرقّي صفها لـ«مؤكّد» (نشيل «راجع»)
  // بدل ما نكرّرها صف تاني. تأكيدان مستقلان = دليل إنها حقيقية (زي المعمل بالظبط).
  const seenPttRef = useRef<Map<string, { id: string; at: number; mult?: number; digits?: string; letters?: string; conf?: number; tMs?: number }>>(new Map());

  // Self-learning maps (shared with the registration page). A voice-check edit
  // teaches the same models the recording page uses, and vice versa.
  const letterConfusionsRef = useRef<LetterConfusionMap>(new Map());
  const wordBlendRef = useRef<WordBlendMap>(new Map());
  // Inline plate editing in the voice results table
  const [editingPttId, setEditingPttId] = useState<string | null>(null);
  const [editPttValue, setEditPttValue] = useState("");
  // Rows already pushed to the field-check sheet (shows a "تم" tick)
  const [pttExportedIds, setPttExportedIds] = useState<Set<string>>(new Set());

  // ── جمع داتا التدريب (مربوط بمفتاح السوبر أدمن، افتراضي مقفول = آمن) ──
  // كل ده معزول: لو المفتاح مقفول مافيش أي التقاط بيحصل خالص.
  const learningGateRef = useRef(false);              // حالة المفتاح (تُقرأ عند التحميل)
  const pttSessionIdRef = useRef<string>("");         // معرّف جلسة الصوت الحالية
  const pttAudioChunksRef = useRef<Blob[]>([]);       // أجزاء صوت الجلسة (للحفظ مرة واحدة)
  const pttAudioMimeRef = useRef<string>("audio/webm"); // صيغة صوت الجلسة
  const curTimingRef = useRef<{ startMs: number; endMs: number; confOk: boolean } | null>(null); // توقيت آخر نتيجة نهائية
  const pttEditedIdsRef = useRef<Set<string>>(new Set()); // صفوف عدّلها المندوب يدوياً (ليبل ذهبي)
  const trainingSessionSavedRef = useRef<string>(""); // آخر جلسة اتحفظ صوتها (منعاً للتكرار)
  const [trainingToday, setTrainingToday] = useState(0); // عدّاد المتجمّع النهاردة (يظهر لو المفتاح شغّال)
  const [learningOn, setLearningOn] = useState(false);   // نسخة تفاعلية من المفتاح (لإظهار العدّاد)

  // ── طيّار «الرأي التاني»: موديلنا المدرَّب (٩٥٫٨٪) يحكم جنب Deepgram (٨١٫٧٪) ──
  // **المالك وحده**، والافتراضي **مقفول** حتى له (مفتاح مركزي + إعداد جهاز).
  // لو مش مسلَّح: مافيش fetch، مافيش مؤقّت، مافيش مستمع، ولا حتى تحميل الكود.
  const judgeArmedRef = useRef(false);                   // الهوية + المفتاح المركزي عدّوا
  const judgeOwnerIdRef = useRef<string | null>(null);   // معرّف المالك المتحقَّق منه (وسم السجل)
  const judgeModsRef = useRef<JudgeMods | null>(null);   // الوحدات الكسولة (chunk المالك)
  // مصدر الطيّار: "owner" (المالك، عنوان من localStorage للتجربة) أو "voicex"
  // (مشترك مفعّل عليه VoiceX، عنوان من مؤشّر Supabase). VoiceX له الأولوية = مسار
  // الإنتاج، والمسار القديم (owner) بيفضل بالحرف للتجربة.
  const judgeSourceRef = useRef<"owner" | "voicex" | null>(null);
  const voicexEndpointRef = useRef<JudgeEndpoint | null>(null);  // عنوان VoiceX الحالي (من المؤشّر + realtime)
  const judgeInflightRef = useRef(0);                    // طلبات جوّه (سقف JUDGE_MAX_INFLIGHT)
  // مكوّنات نافذة آخر نتيجة نهائية للرأي التاني — **منفصل تماماً** عن
  // `curTimingRef` بتاع التدريب (اللي نافذته الواسعة صح للتدريب وقاتلة للاستنتاج).
  const judgeTimingRef = useRef<JudgeTiming | null>(null);
  // طابور قصير (FIFO) بدل ما اللوحة تتضيّع لو المالك بيتكلم أسرع من الخدمة.
  // كل عنصر شايل **صفّه** وجيل تياره وجلسته، فالرد المتأخّر بيرقّع الصف الصح
  // (الترقيع بيمشي على `r.id`) والعنصر اللي جلسته/تياره اتغيّروا بيسكت `stale_stream`.
  const judgeQueueRef = useRef<Array<{
    row: PttRow; timing: JudgeTiming | null; pausedMs: number;
    streamSeq: number; sessionId: string;
    seq: number; emit: { index: number; count: number; fromCarry: boolean };
  }>>([]);
  const judgeStreamBaseRef = useRef(0);                  // فهرس أول جزء للتيار الحالي (ترويسة webm)
  // نهاية آخر كلمة في آخر نتيجة نهائية على التيار ده — حدّ سفلي لنافذة النبضة
  // اللي بعدها. بيتصفّر مع التيار (سوكيت/مسجّل جديد ⇒ ساعة Deepgram من الصفر).
  const judgePrevWordEndRef = useRef<number | null>(null);
  // تاريخ آخر نتايج نهائية (كلماتها + حدّ الجار بتاع كل واحدة) — للنافذة
  // **المقسومة**. زمن ميديا لتيار **واحد**، فبيتصفّر مع التيار بالظبط زي
  // `judgePrevWordEndRef` فوق: كلمات من ساعة قديمة + كلمات من ساعة جديدة في
  // مصفوفة واحدة = نافذة على صوت غلط.
  const judgeFinalsRef = useRef<DgFinal[]>([]);
  // ترتيب الصفوف في الجلسة — عدّاد تصاعدي. الكارت بيتكتب لـ**الأحدث** بس، فرد
  // متأخّر لصف قديم مايمسحش كارت أحدث (`canJudgeWriteAlert`). الـ`id` فيه
  // `Date.now()` فمش صالح للمقارنة (ساعة الجهاز تقدر ترجع لورا).
  const pttSeqRef = useRef(0);
  const pttRowSeqRef = useRef<Map<string, number>>(new Map());
  // أيدي الصفوف **الموجودة فعلاً** — قراءة حيّة بلا انتظار إعادة رسم. لازمة لأن
  // رد الطيّار بيوصل بعد ٤١٠–٢٣٠٢ms (المقيس)، وفي الوقت ده المالك يقدر يمسح الصف؛
  // ورد لصف ممسوح كان بيلفّ صفّارة ويفتح كارت «مطلوبة» لصف مش في القائمة.
  const pttRowIdsRef = useRef<Set<string>>(new Set());
  /**
   * نسخة **طازجة دايماً** من `pttExportedIds` لحارس التوأم.
   *
   * 🔴 `addOnePttRow` بيتنده من كولباك المحرّك اللي اتسجّل مرة واحدة عند بداية
   * التسجيل، فأي `useState` جوّاه ممكن يبقى **لقطة قديمة**. وهنا الفرق مش
   * تجميلي: الحارس بيقرّر يمسح صف أو لأ، ولو قرا قايمة مصدَّرة قديمة بيمسح صف
   * اتصدّر فعلاً — وساعتها `fc-ptt-<id>` بيفضل في شيت السجلات بلا صف يقابله.
   */
  const pttExportedIdsRef = useRef<Set<string>>(new Set());
  const judgePausedMsRef = useRef(0);                    // مجموع الإيقاف المؤقت (ساعة الحقيقة ≠ زمن الميديا)
  const judgePauseAtRef = useRef<number | null>(null);
  const [judgeVisible, setJudgeVisible] = useState(false);   // مربّع الإعداد + علامات الصفوف
  const [judgeCfgOk, setJudgeCfgOk] = useState(false);       // النفق + التوكن محفوظين وسليمين
  const [judgeUrlInput, setJudgeUrlInput] = useState("");
  const [judgeTokenInput, setJudgeTokenInput] = useState("");
  const [judgeOpenId, setJudgeOpenId] = useState<string | null>(null); // الصف المفتوح تفاصيله
  // عدّاد الجلسة (عرض بس) — بيعدّ **المسكوت زي المجاوب**. العدّاد القديم كان
  // بيعدّ المجاوب لوحده ومايظهرش غير لو > ٠، فجلسة صفر طلب كان شكلها زي الطيّار
  // مقفول: مافيش أي سطر. الصفر لازم يبان صفر.
  const [judgeCounts, setJudgeCounts] = useState<JudgeSessionCounts>(
    { answered: 0, agree: 0, skipped: 0, reasons: {} });
  // كود نتيجة **آخر نبضة** (answered أو سبب السكوت). «متوصّل» بتوصف التخزين بس،
  // فبلا ده الطيّار يقدر يموت بصمت والمربّع لسه بيقول «متوصّل» — وده اللي حصل.
  const [judgeLast, setJudgeLast] = useState<string | null>(null);
  // نتيجة «جرّب الاتصال» — رحلة حقيقية للخدمة. `null` = لسه ماتجرّبتش، وده
  // **مختلف** عن «الإعداد محفوظ»: الإعداد بيوصف التخزين، ودي بتوصف الطريق.
  const [judgeProbe, setJudgeProbe] = useState<JudgeTranscribeProbeResult | null>(null);
  const [judgeProbing, setJudgeProbing] = useState(false);
  // صور الكاميرا اللي اتصدّرت خلاص — عشان «تصدير الكل» يبعت الجديد بس (مايكررش).
  const [hitsExportedIds, setHitsExportedIds] = useState<Set<string>>(new Set());
  // معرّف آخر صف كاميرا اتسجّل — عشان تصدير كارت النتيجة يعلّمه «اتصدّر» فمايتحسبش
  // مرتين (مرة في قائمة الكاميرا ومرة في السجلات) ويظهر «مكرر» وهو مرة واحدة.
  const lastHitIdRef = useRef<string | null>(null);

  // Load the learned-correction maps once on mount.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_LETTER_CONFUSIONS);
      if (raw) letterConfusionsRef.current = deserializeLetterConfusions(JSON.parse(raw));
    } catch { /* corrupt/missing — start fresh */ }
    try {
      const raw = localStorage.getItem(LS_WORD_BLENDS);
      if (raw) wordBlendRef.current = deserializeWordBlend(JSON.parse(raw));
    } catch { /* corrupt/missing — start fresh */ }
  }, []);

  // اقرأ حالة مفتاح جمع التدريب مرة عند التحميل (سوبر أدمن هو اللي بيتحكم فيه من
  // صفحة الأدمن). مقفول افتراضياً = مافيش أي التقاط. آمن للفشل (أوفلاين → يفضل مقفول).
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const on = await fetchLearningEnabled();
        if (alive) { learningGateRef.current = on; setLearningOn(on); }
        if (on) {
          try { if (alive) setTrainingToday(await countTrainingToday()); } catch { /* لسه فاضي */ }
          // فلَّش أي داتا متجمّعة محلياً لسه ماترفعتش (مثلاً فشلت وقت التصدير لأن
          // SQL ماكانش اتشغّل بعد) — تحاول ترفع تاني كل ما الصفحة تفتح.
          void syncTrainingData();
        }
      } catch { /* افتراضي مقفول */ }
    })();
    return () => { alive = false; };
  }, []);

  // تسليح طيّار «الرأي التاني» مرّة عند التحميل. تلات بوابات بالترتيب، وأي واحدة
  // تفشل = خروج صامت والسلوك يفضل **زي النهاردة بالحرف** (Deepgram لوحده):
  //   ١. الهوية: المالك وحده (`isPilotOwner` — فحص شكل UUID على الطرفين، فأي
  //      هوية ماتحلّتش/فاضية/أوفلاين تفشل **مغلقة**؛ لاحظ إن الهوية بتفضل null
  //      عند التحميل لكل مستخدم، والجلسة كلها لو أوفلاين).
  //   ٢. المفتاح المركزي: افتراضي مقفول، وأي خطأ RPC = مقفول.
  //   ٣. الإعداد على الجهاز (نفق + توكن) — نص إعداد = مقفول.
  // الكود نفسه بيتحمّل **كسول** جوّه الفرع ده بس، فـwebpack بيطلّعه chunks
  // منفصلة مانديب تانية عمرها ما تحمّلها.
  //
  // ⚠️ الهوية بتتقرا بـ`getSession()` **مش** `getUser()`، وده فرق سلوك حقيقي على
  //    كل المستخدمين: في supabase-js 2.108.2 `getUser()` بيعمل
  //    `GET /auth/v1/user` على الشبكة **كل مرة** بلا أي مسار محلي
  //    (auth-js/GoTrueClient.js:2611-2635)، وده كان معناه طلب مصادقة تالت زيادة
  //    عند تحميل أكتر صفحة مستخدَمة في التطبيق — تأخير وبطارية وطلب زيادة تحت
  //    حدّ المعدّل، لكل مندوب، عشان بوابة بتقفل عند الجميع أصلاً.
  //    `getSession()` بيقرا الجلسة المحفوظة من التخزين بلا شبكة
  //    (GoTrueClient.js:2333 → `__loadSession` :2431-2484)، وبيرجّع
  //    `session.user.id` — نفس المعرّف اللي البوابة محتاجاه (مافيش `userStorage`
  //    مضبوط في lib/supabaseClient.ts، فـ`session.user` هو الكائن الحقيقي).
  //    وبيفشل **مغلق** في كل الحالات المهمة: مافيش جلسة ⇒ `session: null`؛
  //    الجلسة منتهية والتحديث فشل (أوفلاين مثلاً) ⇒ `session: null` + خطأ
  //    (:2486-2507) ⇒ `uid = null` ⇒ `isPilotOwner(null) === false` ⇒ الطيّار
  //    مقفول والسلوك زي النهاردة بالحرف.
  useEffect(() => {
    let alive = true;
    let unsubPointer = () => {};
    let cancelVoicexRetry = () => {};
    (async () => {
      try {
        let uid: string | null = null;
        try { uid = (await supabase.auth.getSession()).data.session?.user?.id ?? null; } catch { /* أوفلاين */ }
        if (!uid) return;

        // مسار الإنتاج: هل VoiceX مفتوح للمشترك ده؟ العلم على صفّه (RLS بيسمح له
        // يقرا صفّه). **السوبر أدمن (المالك) مفتوح له تلقائياً** — أي حد تاني (حتى
        // الأدمنز) لازم المالك يفتحه له بإيده عبر العلم. أي خطأ/أوفلاين = false
        // ⇒ السلوك القديم بالحرف (ديبجرام).
        let voicexEnabled = false;
        try {
          const { data: prof } = await supabase.from("profiles").select("voicex_enabled, is_super, voicex_until").eq("id", uid).single();
          const p = prof as { voicex_enabled?: boolean; is_super?: boolean; voicex_until?: string | null } | null;
          // السوبر أدمن مفتوح دايمًا؛ غيره: الصوت مفتوح يدويًا **و** أيامه لسه سارية.
          voicexEnabled = p?.is_super === true || (p?.voicex_enabled === true && serviceActive(p?.voicex_until));
        } catch { /* أوفلاين — يفضل ديبجرام */ }

        if (voicexEnabled) {
          // VoiceX مفتوح: نفس سبّاكة الطيّار بالحرف، بس العنوان من مؤشّر Supabase
          // (مش localStorage) + realtime عشان تدوير نفق اللابتوب يوصل لحظياً. أي
          // فشل جلب عنوان = voicexEndpointRef يفضل null ⇒ رجوع صامت لديبجرام (نفس
          // عقد الطيّار: النافذة بتتحسب، والطلب بيتسكت not_configured، فيمشي ديبجرام).
          const [client, fusion, log, ptr] = await Promise.all([
            import("@/lib/plateJudgeClient"),
            import("@/lib/plateFusion"),
            import("@/lib/plateJudgeLog"),
            import("@/lib/voicexPointer"),
          ]);
          if (!alive) return;
          voicexEndpointRef.current = await ptr.resolveVoicexEndpoint();
          if (!alive) return;
          // فشل الجلب (Supabase متعثّرة) = رجوع صامت لديبجرام — وكان بيفضل كده
          // لحد ما المندوب يقفل البرنامج ويفتحه، حتى بعد رجوع الداتابيز بساعات.
          // دلوقتي بنعيد المحاولة في الخلفية فيرجع للموديل لوحده. مفيش أي أثر
          // لو الجلب نجح من أول مرة — وهي الحالة العادية.
          if (!voicexEndpointRef.current) {
            cancelVoicexRetry = ptr.retryVoicexEndpoint(
              () => ptr.resolveVoicexEndpoint(),
              (ep) => { if (alive) voicexEndpointRef.current = ep; },
            );
          }
          judgeModsRef.current = { client, fusion, log };
          judgeOwnerIdRef.current = uid;              // وسم السجل = معرّف المشترك نفسه
          judgeSourceRef.current = "voicex";
          judgeArmedRef.current = true;
          // تدوير النفق: اللابتوب بيكتب اللينك الجديد في المؤشّر ⇒ نعيد حسم العنوان.
          unsubPointer = ptr.subscribeVoicexPointer(async () => {
            try { voicexEndpointRef.current = await ptr.resolveVoicexEndpoint(); }
            catch { voicexEndpointRef.current = null; }
          });
          return;
        }

        // مسار المالك القديم (localStorage للتجربة) — بيفضل بالحرف. مقفول افتراضياً
        // حتى له (isPilotOwner + المفتاح المركزي + إعداد الجهاز).
        if (!isPilotOwner(uid)) return;                          // ← الباب الأول
        if (!(await fetchPlateJudgeEnabled())) return;            // ← الباب التاني
        if (!alive) return;
        const [client, fusion, log] = await Promise.all([
          import("@/lib/plateJudgeClient"),
          import("@/lib/plateFusion"),
          import("@/lib/plateJudgeLog"),
        ]);
        if (!alive) return;
        judgeModsRef.current = { client, fusion, log };
        judgeOwnerIdRef.current = uid;
        judgeSourceRef.current = "owner";
        judgeArmedRef.current = true;
        setJudgeVisible(true);
        const cfg = readJudgeEndpoint();                          // ← الباب التالت
        setJudgeCfgOk(!!cfg);
        if (cfg) { setJudgeUrlInput(cfg.base); setJudgeTokenInput(cfg.token); }
      } catch { /* أي فشل = مقفول */ }
    })();
    return () => { alive = false; unsubPointer(); cancelVoicexRetry(); };
  }, []);

  // Keep a live GPS watch running the whole time the page is open, so stamping
  // a plate reads an already-fresh coordinate instantly (see getCurrentGps).
  // Also feed the GPS-status box (coords + reverse-geocoded address).
  const lastGeocodedRef = useRef<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    gpsService.startTracking().catch(() => {});
    const unsub = gpsService.subscribe((coords) => {
      setGps(coords);
      if (coords) {
        // خنق العكس الجغرافي: ننادي Nominatim بس لو اتحرّكنا فعلاً (>~١٥م). المراقب
        // بيحدّث كل جزء ثانية، والنداء على كل تحديث كان بيخاطر بـ rate-limit فتقع
        // الخانة على «غير متاح». نفس الحي مش محتاج عكس جغرافي جديد كل لحظة.
        const last = lastGeocodedRef.current;
        if (!last || haversineKm(last.lat, last.lng, coords.lat, coords.lng) > 0.015) {
          lastGeocodedRef.current = { lat: coords.lat, lng: coords.lng };
          reverseGeocode(coords.lat, coords.lng)
            .then((addr) => setGpsAddress(`${addr.street} • ${addr.district}`))
            .catch(() => {});
        }
      }
    });
    return () => { unsub(); gpsService.stopTracking(); };
  }, []);

  // زر «تحديث» في خانة الـ GPS.
  //
  // كان `catch {}` صامت تماماً: لو الفيكس فشل، `pinCurrentLocation` بترجّع
  // الفيكس القديم والواجهة تحدّث نفسها بنفس الإحداثيات ⇒ المندوب يشوف **صفر
  // تغيير** ويفتكر الزرار بايظ. (شكوى مندوب ٢٠٢٦/٠٨/٠٢: «بدوس تحديث ومفيش أي
  // استجابة».) دلوقتي الخدمة بتعلّم الفيكس القديم بـ`stale`، والغلط بيوصل
  // للمندوب بسببه — لأن السبب بيغيّر اللي هو هيعمله (يخرج برّه؟ يفتح الأذونات؟).
  async function refreshGps() {
    setGpsRefreshing(true);
    setGpsMsg(null);
    try {
      const coords = await gpsService.pinCurrentLocation();
      setGps(coords);
      if (coords.stale) {
        setGpsMsg("مافيش إشارة GPS جديدة — المعروض آخر موقع قديم. اطلع في مكان مفتوح وجرّب تاني.");
      } else {
        const addr = await reverseGeocode(coords.lat, coords.lng);
        setGpsAddress(`${addr.street} • ${addr.district}`);
      }
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      setGpsMsg(
        /denied|permission/i.test(m) ? "إذن الموقع مرفوض — افتحه من إعدادات التطبيق."
        : /unsupported|not supported/i.test(m) ? "الجهاز مش بيدعم تحديد الموقع."
        : "مش قادر يجيب الموقع — اطلع في مكان مفتوح وجرّب تاني.",
      );
    }
    finally { setGpsRefreshing(false); }
  }

  // هل المستخدم الحالي **سوبر أدمن**؟ (التشخيص التقني — اسم المحرك + النص الخام —
  // للسوبر أدمن فقط: لا المناديب ولا الأدمنز العاديين يشوفوه).
  useEffect(() => {
    (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (!data.user) return;
        const { data: prof } = await supabase.from("profiles").select("is_super").eq("id", data.user.id).single();
        setIsSuper(!!prof?.is_super);
        if (prof) rememberSafeDrafts(!!prof.is_super);   // 🛡️ الحماية الجديدة للوحات (السوبر أدمن الأول) — غلط النت مايشيلهاش
      } catch { /* غير متاح — يفضل مخفي */ }
    })();
  }, []);

  // المؤقّت بتاع التشييك التلقائي: بيتلغي لو المندوب خرج من الوضع اليدوي أو
  // من الصفحة — من غير كده كان ممكن يتشيّك وهو في الكاميرا أو الصوت.
  useEffect(() => {
    if (mode !== "manual") clearAutoCheck();
    return () => clearAutoCheck();
  }, [mode]);

  // نبلّغ باقي التطبيق إن الميك مفتوح — صفّارة «الرسالة العاجلة» بتتأجّل طول
  // ما التسجيل شغّال عشان ماتدخلش في الصوت وتلخبط التفريغ.
  useEffect(() => {
    setMicBusy(pttListening);
    return () => setMicBusy(false);
  }, [pttListening]);

  /**
   * قفل الشاشة طول التسجيل — الشاشة ماتنامش لوحدها.
   *
   * من غيره: مهلة الشاشة العادية بتطفيها وهو بيسجّل، وأندرويد بيعتبر إطفاء
   * الشاشة إخفاءً للصفحة، فالحارس اللي تحت (فصل المايك عند الخلفية) بيوقف
   * التسجيل. المندوب بيشوفها «التسجيل بيقف لوحده».
   *
   * القفل اختياري: لو الويب-ڤيو مش داعم أو النظام رفض، التسجيل بيكمّل عادي.
   */
  useEffect(() => {
    if (!pttListening) return;
    const wake = browserScreenWake();
    void wake.acquire();
    // النظام بيسحب القفل لما الصفحة تتخفي؛ لو المندوب رجع والتسجيل لسه شغّال
    // (مثلاً الحارس ماوقفوش)، نمسكه تاني.
    const onVis = () => { if (document.visibilityState === "visible") void wake.acquire(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      void wake.release();
    };
  }, [pttListening]);

  // أول ما التطبيق يروح للخلفية (مكالمة جاية والمندوب فتحها، أو بدّل تطبيق) نفصل
  // مايك التسجيل فورًا عشان المكالمة تقدر تستخدم الميك — من غير ما المندوب يضطر
  // يقفل البرنامج كله. لما يرجع، الزر بيبقى أخضر «ابدأ التسجيل» فيبدأ من جديد.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && isListeningRef.current) {
        void stopPtt();   // بيقفل الميك (VoiceX/ديبجرام) ويفلّش أي لوحة مقطوعة
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // يسجّل النص الخام (اللي المحرك سمعه قبل التحليل) في لوحة ديبج الأدمن — آخر ١٥.
  function logRawTranscript(text: string) {
    const t = text.trim();
    if (!t) return;
    const next = [...pttRawLogRef.current, t].slice(-40);
    pttRawLogRef.current = next;
    setPttRawLog(next);
  }

  // Check hits history (session-only)
  const [manualHits, setManualHits] = useState<CheckHit[]>([]);
  const [copiedHitId, setCopiedHitId] = useState<string | null>(null);
  const [hitsZoom, setHitsZoom] = useState(3);
  const [hitsSelected, setHitsSelected] = useState<Set<string>>(new Set());

  // Recordings sheet (شيت التسجيلات) — persisted in IDB, fixed log the agent
  // can only download or share (no delete / no edit).
  const [fieldEntries, setFieldEntries] = useState<FieldCheckEntry[]>([]);
  // ربط السجلات كخانة داتا في صفحة الفرز — حالة الزر + نافذة اختيار الوجهة.
  const [recordsLinkedUi, setRecordsLinkedUi] = useState(false);
  const [showRecordsChooser, setShowRecordsChooser] = useState(false);
  useEffect(() => { setRecordsLinkedUi(isRecordsLinked()); }, []);
  function chooseRecordsTarget(target: RecordsTarget) {
    linkRecords(target);
    setRecordsLinkedUi(true);
    setShowRecordsChooser(false);
  }
  // أي مشاركة/تصدير شغّالة دلوقتي (لعرض «جاري التجهيز» ومنع الضغط المتكرر).
  const [shareBusy, setShareBusy] = useState<string | null>(null);
  const [fieldZoom, setFieldZoom] = useState(3);
  const [fieldSearch, setFieldSearch] = useState("");
  // فلتر عدادات شيت السجلات: الكل / صوتي / يدوي / مطلوب.
  const [fieldFilter, setFieldFilter] = useState<"all" | "voice" | "manual" | "wanted">("all");
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [editFieldValue, setEditFieldValue] = useState("");
  // «إظهار اللوحات»: نافذة تعديل/حذف على نسخة draft — التغييرات ماتتحفظش في
  // IDB إلا لما المندوب يدوس «حفظ التعديلات». «إلغاء» بترمي الـ draft.
  const [platesEditorOpen, setPlatesEditorOpen] = useState(false);
  const [draftFieldEntries, setDraftFieldEntries] = useState<FieldCheckEntry[]>([]);
  const [peSearch, setPeSearch] = useState("");            // بحث برقم اللوحة داخل المحرّر
  // 🗑️ تحديد كذا لوحة أو يوم كامل للمسح مرة واحدة — `lib/recordsSelection.ts` (للكل: المالك «انشر للكل» ٨ أكتوبر ٢٠٢٦)
  const [peSel, setPeSel] = useState<Set<string>>(() => new Set());
  const [peDay, setPeDay] = useState("");                  // "" = كل الأيام (زي الأول بالحرف)
  /** 🛡️ معرّفات السجلات وقت فتح المحرّر — اللي يوصل بعدها مايتحسبش «اتمسح». `editorDeleteIds`. */
  const peBaseIdsRef = useRef<Set<string>>(new Set());
  // ── ترقيم الرسم ──────────────────────────────────────────────────────────
  // بنرسم دفعة وبنزوّد مع التمرير. من غير كده مندوب عنده ٦٠٠٠ سجل بيرسم عشرات
  // الآلاف من العناصر مرة واحدة وسفاري على الأيفون بيقتل الصفحة. العدّادات
  // والبحث والتصدير والمشاركة بتفضل على **كل** الصفوف — الحد على الرسم بس.
  const [fieldShown, setFieldShown] = useState(PAGE_STEP);   // جدول السجلات
  const [peShown, setPeShown] = useState(PAGE_STEP);         // نافذة تعديل اللوحات
  const [restoringChecks, setRestoringChecks] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState<{ done: number; total: number } | null>(null);
  const fieldMoreRef = useRef<HTMLDivElement | null>(null);
  const peMoreRef = useRef<HTMLDivElement | null>(null);
  // أول لوحة مطابقة — بنتنطّ عليها عشان تبان في وسط الشاشة مع اللي حواليها.
  const peFirstHitRef = useRef<HTMLTableRowElement | null>(null);

  // مراقب التمرير: أول ما آخر الجدول يبان، نزوّد دفعة. كده المندوب بيوصل لكل
  // سجلاته بالتمرير العادي من غير ما نرسمهم كلهم من الأول.
  useEffect(() => {
    const el = fieldMoreRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) setFieldShown((s) => s + PAGE_STEP);
    }, { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
    // mode لازم يكون في القايمة — المستشعر موجود في تبويب «السجلات» بس، ومن
    // غيره المراقب مايتركّبش لما المندوب يفتح التبويب.
  }, [fieldShown, fieldEntries.length, fieldFilter, fieldSearch, mode]);

  useEffect(() => {
    const el = peMoreRef.current;
    if (!el || !platesEditorOpen || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) setPeShown((s) => s + PAGE_STEP);
    }, { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [peShown, platesEditorOpen, peSearch, draftFieldEntries.length, peDay]);

  // بحث أو فلتر جديد → نرجع لأول دفعة عشان النتيجة تبان من فوق
  useEffect(() => { setFieldShown(PAGE_STEP); }, [fieldSearch, fieldFilter]);
  useEffect(() => { setPeShown(PAGE_STEP); }, [peSearch, fieldFilter]);

  useEffect(() => {
    if (!peSearch.trim()) return;
    const t = setTimeout(() => {
      peFirstHitRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 120);   // بعد ما الجدول يترسم
    return () => clearTimeout(t);
  }, [peSearch]);
  const [peCols, setPeCols] = useState<Set<string>>(new Set()); // الأعمدة المعروضة في المحرّر
  // زر الرجوع (الهاتف) يقفل نافذة «إظهار وتعديل اللوحات» بدل ما يتنقّل بعيد.
  useEffect(() => { if (platesEditorOpen) return pushBackHandler(() => setPlatesEditorOpen(false)); }, [platesEditorOpen]);


  // Owner of new field-check rows — so a shared device doesn't mix two agents.
  const agentIdRef = useRef<string | null>(null);
  const [syncingRecords, setSyncingRecords] = useState(false);
  /**
   * آخر فشل مزامنة — بيتعرض فوق شيت السجلات.
   * مندوب فضل شهر وعنده ٥٨٨ سجل محلي و١ على السيرفر، لأن الفشل كان بيتبلع
   * في صمت (`.catch(() => {})`). التحذير ده هو اللي بيمنع تكرارها.
   */
  const [syncWarning, setSyncWarning] = useState<string | null>(null);
  /**
   * ☁️ **أي حاجة تتصدّر بتترفع للسيرفر على طول** — المالك (١٣ أكتوبر ٢٠٢٦): «اة ترفع للسيرفر علي طول اي حاجه
   * تتصدر وارفع للكل». كان التصدير بيحفظ على الموبايل بس والرفع بيستنى فتحة الصفحة الجاية. دلوقتي كل حفظ سجل
   * (تصدير صوت/يدوي/كاميرا، تعديل) بيعدّي على `saveRecord` ⇒ رفعة على دفعات بعد ثانية ونص (`scheduleFieldChecksUpload`)،
   * وأول ما النت يرجع. لو الرفع فشل بيبان فوق السجلات زي الأول.
   */
  const uploadSoon = useCallback(() => {
    scheduleFieldChecksUpload(agentIdRef.current, (r) => setSyncWarning(syncFailureMessage(r)));
  }, []);
  const saveRecord = useCallback(async (entry: FieldCheckEntry) => {
    await saveFieldCheckEntry(entry);
    uploadSoon();
  }, [uploadSoon]);
  useEffect(() => {
    const onOnline = () => uploadSoon();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [uploadSoon]);

  // «مزامنة» — يرفع سجلات التشييك (شيت السجلات) للسيرفر تدريجياً: أول ضغطة كله،
  // وبعدين الجديد فقط (سريع). بيعرض نتيجة قصيرة.
  async function handleSyncRecords() {
    const uid = agentIdRef.current;
    if (!uid) { alert("مفيش جلسة مسجّلة — سجّل دخول الأول."); return; }
    setSyncingRecords(true);
    try {
      const res = await pushPendingFieldChecks(uid);
      setSyncWarning(syncFailureMessage(res));
      if (res.error) alert(`❌ فشل المزامنة:\n${res.error}`);
      else if (res.pending === 0) alert("مفيش سجلات جديدة — الكل متزامن ✅");
      else alert(`✅ اترفع ${res.synced} من ${res.pending} سجل للسيرفر.`);
    } catch (err) {
      alert(`❌ خطأ: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSyncingRecords(false);
    }
  }

  // Load the field-check sheet from IDB on mount (scoped to this agent), then
  // sync with the server: restore what the agent saved elsewhere, push local up.
  useEffect(() => {
    (async () => {
      let uid: string | undefined;
      // getSession() = قراءة محلية بلا شبكة. getUser() كان بيعمل نداء بيفشل على
      // شبكة الموبايل فالاسترجاع مايحصلش والمندوب يلاقي سجلاته فاضية.
      try { uid = (await supabase.auth.getSession()).data.session?.user?.id; } catch { /* offline */ }
      agentIdRef.current = uid ?? null;
      const initialEntries = await getAllFieldCheckEntries(uid).catch(() => [] as FieldCheckEntry[]);
      setFieldEntries(initialEntries);
      if (!uid) return;
      // 🩺 الصندوق الأسود (حساب واحد — «الحي مانزلش على الموبايل»): أرقام قبل ونتيجة التنزيل (`lib/recordsSyncDiag.ts`)
      const diagOn = diagEnabledFor(uid);
      const sinceKey = `ph:recordsEditsSince:${uid}`;
      const readSince = () => { try { return localStorage.getItem(sinceKey); } catch { return null; } };
      const diagSinceBefore = diagOn ? readSince() : null;
      const diagT0 = Date.now();
      let diagRes: Record<string, unknown> | null = null;
      try {
        setRestoringChecks(true);
        // **قبل** الاسترجاع: نفّذ أي مسح لسه ماوصلش السيرفر. لو اتأخّر عن
        // الاسترجاع، الصف الممسوح بيتسحب تاني ويرجع قدام المندوب.
        await pushFieldCheckDeletes(uid).catch(() => {});
        // تقدّم حقيقي («٢٠٠٠ من ٦١١٠») + عرض أول دفعة فور وصولها بدل ما المندوب
        // يفضل قدام شاشة فاضية لحد ما الكل يخلص.
        // 📥 السوبر أدمن الأول: **الناقص بس** وسجلات الموبايل مايتكتبش فوقها (`restoreMissingFieldChecks`) —
        //    كانت كل فتحة بتنزّل كل السجلات من الأول. المناديب زي الأول لحد «انشر للكل».
        const restoreRes = await (safeDraftsOn() ? restoreMissingFieldChecks : restoreFieldChecks)(uid, (done, total) => {
          setRestoreProgress({ done, total });
          if (done > 0) void getAllFieldCheckEntries(uid).then(setFieldEntries).catch(() => {});
        });
        if (diagOn) diagRes = { ...restoreRes, ms: Date.now() - diagT0 };
        // تدريجي — يعلّم المرفوع عشان الزر يبقى سريع. ولو فشل، **يبان** مش يتبلع.
        void pushPendingFieldChecks(uid)
          .then((r) => setSyncWarning(syncFailureMessage(r)))
          .catch(() => {});
        const afterEntries = await getAllFieldCheckEntries(uid);
        setFieldEntries(afterEntries);
        if (diagOn) {
          // 🩺 أرقام بس + كام لوحة ناقصة حي مقارنة بنسختها على السيرفر — من غير لوحات ولا أماكن
          void (async () => {
            try {
              const sinceAfter = readSince();
              diagNote("records-sync", {
                before: localRecordStats(initialEntries), after: localRecordStats(afterEntries),
                res: diagRes, sinceBefore: diagSinceBefore, sinceAfter,
              });
              const ids = pickAreaProbeIds(afterEntries, 6);
              if (!ids.length) return;
              const { data, error } = await supabase.from("field_checks")
                .select("local_id, updated_at, extra").eq("agent_id", uid).in("local_id", ids);
              if (error) { diagNote("records-probe", { error: error.message }); return; }
              const byId = new Map(((data ?? []) as { local_id: string; updated_at: string | null; extra: unknown }[]).map((r) => [r.local_id, r]));
              const local = new Map(afterEntries.map((e) => [e.id, e]));
              diagNote("records-probe", {
                rows: ids.map((id) => areaProbeRow({ id, synced: local.get(id)?.synced }, byId.get(id), sinceAfter)),
              });
            } catch (e) { diagNote("records-probe", { error: e instanceof Error ? e.message : String(e) }); }
          })();
        }
        // سجلات الشاص: استرجاع من السيرفر + رفع المحلي (نفس فكرة اللوحات).
        await restoreChassisRecords(uid);
        pushChassisRecords(uid).catch(() => {});
        setChassisRecords(getChassisRecords());
      } catch (e) {
        /* offline / no session */
        if (diagOn) diagNote("records-sync", { failed: e instanceof Error ? e.message : String(e), res: diagRes, ms: Date.now() - diagT0 });
      }
      finally { setRestoringChecks(false); }
    })();
  }, []);

  // hydrated: يبقى true بعد ما الاسترجاع يخلّص — عشان تأثيرات الحفظ ماتكتبش
  // القيمة الابتدائية الفاضية فوق المحفوظ (clobber) وقت التحميل.
  const listsHydrated = useRef(false);

  // استرجاع القوائم عند التحميل: الكاش في الذاكرة أولاً (بيعيش عبر التنقّل)،
  // وإلا localStorage. القوائم متتمسحش إلا لما المندوب يمسحها بنفسه.
  useEffect(() => {
    // التخزين الأساسي IndexedDB (localStorage بتتمسح من الـWebView أحياناً)،
    // والقراءة من localStorage بتحصل مرة واحدة للترحيل — جوّه loadDraft.
    void (async () => {
      // ⚠️ الاسترجاع بقى **غير متزامن** (IndexedDB). حاجتين لازم يتحافظ عليهم:
      //  • `listsHydrated` مايتعلّمش إلا بعد ما الاسترجاع يخلّص فعلاً — وإلا
      //    تأثيرات الحفظ تشتغل والقوايم لسه فاضية وتدوس على المحفوظ.
      //  • أي لوحة اتسجّلت **وإحنا لسه بنقرا** مايتدوسش عليها — عشان كده
      //    التحديث بالدالة: اللي في الشاشة يكسب لو فيه حاجة.
      // 🛡️ السوبر أدمن الأول: المحفوظ **بيتضاف** على اللي في الشاشة (`mergeById`) — لوحة اتسجّلت أو وصلت
      //    متأخر من جلسة قبل الخروج كانت بتاخد مكان المحفوظ كله. المناديب زي الأول بالحرف.
      const safeOn = safeDraftsOn();
      const keep = <T,>(prev: T[], loaded: T[]) => (safeOn ? mergeById(prev as unknown as { id: string }[], loaded as unknown as { id: string }[]) as unknown as T[] : (prev.length ? prev : loaded));
      const keepIds = (prev: Set<string>, loaded: string[]) => (safeOn ? mergeIds(prev, loaded) : (prev.size ? prev : new Set(loaded)));
      try {
        if (icHitsCache) { const c = icHitsCache; setManualHits((p) => keep(p, c)); }
        else { const v = await loadDraft<CheckHit>("hits", "ic-hits"); if (v.length) { icHitsCache = v; setManualHits((p) => keep(p, v)); } }

        if (icPttCache) { const c = icPttCache; setPttResults((p) => keep(p, c)); }
        else { const v = await loadDraft<PttRow>("ptt", "ic-ptt-results"); if (v.length) { icPttCache = v; setPttResults((p) => keep(p, v)); } }

        if (icManualDraftCache) { const c = icManualDraftCache; setManualDraft((p) => keep(p, c)); }
        else { const v = await loadDraft<FieldCheckEntry>("manual", "ic-manual-draft"); if (v.length) { icManualDraftCache = v; setManualDraft((p) => keep(p, v)); } }

        if (icHitsExportedCache) { const c = icHitsExportedCache; setHitsExportedIds((p) => keepIds(p, c)); }
        else { const v = await loadDraft<string>("hits-exported", "ic-hits-exported"); if (v.length) { icHitsExportedCache = v; setHitsExportedIds((p) => keepIds(p, v)); } }

        if (icPttExportedCache) { const c = icPttExportedCache; setPttExportedIds((p) => keepIds(p, c)); }
        else { const v = await loadDraft<string>("ptt-exported", "ic-ptt-exported"); if (v.length) { icPttExportedCache = v; setPttExportedIds((p) => keepIds(p, v)); } }
      } finally {
        listsHydrated.current = true;   // **بعد** الاسترجاع، مش قبله
        // 🛡️ لوحة وصلت وإحنا بنقرا والمحفوظ كان فاضي ⇒ مفيش تغيير بعدها يحفظها — نحفظها دلوقتي.
        if (safeOn) setPttRows((p) => (p.length ? [...p] : p));
      }
    })();
    try {
      const st = loadStreetName();
      if (st) { setStreetName(st); streetRef.current = st; }
    } catch {}
    try {
      const v = localStorage.getItem("ic-ptt-cardview");
      if (v === "0") setPttCardView(false);
    } catch {}
  }, []);

  // حفظ كل قائمة (كاش الذاكرة + localStorage) عند أي تغيير — بس بعد الاسترجاع.
  useEffect(() => {
    if (!listsHydrated.current) return;
    icHitsCache = manualHits;
    void saveDraft("hits", "ic-hits", manualHits);
  }, [manualHits]);

  useEffect(() => {
    if (!listsHydrated.current) return;
    icPttCache = pttResults;
    void saveDraft("ptt", "ic-ptt-results", pttResults);
  }, [pttResults]);

  // مرآة أيدي الصفوف — **مصدر الحقيقة** لسؤال «الصف لسه موجود؟» بلا ما نقرا حالة
  // React جوّه دالة تحديث (ممنوع: الـupdater لازم يفضل نقي، وStrictMode بينادّيه
  // مرتين). بتغطّي كل مسارات الشيل (مسح صف · مسح المحدَّد · مسح الكل · استرجاع من
  // التخزين)، والمسح الفردي بيشيل من الريف فوراً كمان فمافيش ولا ms سباق.
  useEffect(() => {
    pttRowIdsRef.current = new Set(pttResults.map((r) => r.id));
  }, [pttResults]);

  useEffect(() => {
    if (!listsHydrated.current) return;
    icManualDraftCache = manualDraft;
    void saveDraft("manual", "ic-manual-draft", manualDraft);
  }, [manualDraft]);

  useEffect(() => {
    if (!listsHydrated.current) return;
    const arr = [...hitsExportedIds];
    icHitsExportedCache = arr;
    void saveDraft("hits-exported", "ic-hits-exported", arr);
  }, [hitsExportedIds]);

  useEffect(() => {
    pttExportedIdsRef.current = pttExportedIds;   // للحارس — لازم تفضل طازجة
    if (!listsHydrated.current) return;
    const arr = [...pttExportedIds];
    icPttExportedCache = arr;
    void saveDraft("ptt-exported", "ic-ptt-exported", arr);
  }, [pttExportedIds]);


  // Attach live camera stream to video element whenever stream changes
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !liveStream) return;
    video.srcObject = liveStream;
    video.play().catch(() => {});
    return () => { liveStream.getTracks().forEach((t) => t.stop()); };
  }, [liveStream]);

  // أول ما المندوب يدخل وضع «كاميرا» تفتح الكاميرا الخلفية على طول (من غير شاشة
  // اختيار كاميرا/معرض). لو قفلها بيرجع لشاشة الاختيار عادي.
  useEffect(() => {
    if (mode === "camera" && !liveStream && !cameraImage) openLiveCamera();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Load check file from IDB on mount — AND whenever it changes underneath us.
  useEffect(() => {
    const loadCheck = () => {
      getUploadedFile("local", "check")
        .then((rec) => {
          if (rec) {
            setCheckTable({ headers: rec.headers, rows: rec.rows });
            setCheckFile(new File([rec.fileBlob ?? new Blob()], rec.fileName, {
              type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            }));
            const plate = detectPlateColumn(rec.headers);
            setSelectedCheckCols(new Set(rec.headers.filter((h) => h !== plate))); // كل الأعمدة تلقائياً
          } else {
            // 📢 اتشال من تحت الصفحة (تشييك البرنامج اتمسح أو المندوب رجع لبتاعه) ⇒ مايفضلش القديم في الشاشة
            setCheckTable(null);
            setCheckFile(null);
          }
        })
        .catch(() => {});
    };
    loadCheck();
    // الملفات الإضافية (`check-2`, `check-3`…) — بتتقري بالتتابع لحد أول سلوت فاضي.
    // 📢 بتتعاد كمان لما «تشييك البرنامج» ينزل أو يتشال (`idbFileUpdated` بـ`all`).
    const loadExtraChecks = async () => {
      const loaded: { id: number; table: ExcelTable | null; file: File | null }[] = [];
      for (let n = 2; n < 100; n++) {
        const rec = await getUploadedFile("local", `check-${n}`).catch(() => null);
        if (!rec) break;
        loaded.push({
          id: n,
          table: { headers: rec.headers, rows: rec.rows },
          file: new File([rec.fileBlob ?? new Blob()], rec.fileName, {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          }),
        });
      }
      setExtraChecks(loaded);
      if (loaded.length) {
        // أعمدة الملفات الإضافية لازم تدخل أعمدة العرض، وإلا تفاصيل الصف
        // المطابق من ملف إضافي مابتظهرش للمندوب.
        setSelectedCheckCols((prev) => {
          const next = new Set(prev);
          for (const e of loaded) {
            const plate = e.table ? detectPlateColumn(e.table.headers) : null;
            for (const h of e.table?.headers ?? []) if (h !== plate) next.add(h);
          }
          return next;
        });
      }
    };
    void loadExtraChecks();
    // لو ملف التشييك اتضاف من نافذة «الإكسيل الوارد من واتساب» والصفحة مفتوحة
    // بالفعل (router.push لنفس الصفحة مابيعملش remount)، نعيد قراءته فور ما
    // الحدث ييجي — بدل ما المندوب يضطر يطلع من الصفحة ويرجع عشان الملف يبان.
    const onIdbUpdate = (e: Event) => {
      const detail = (e as CustomEvent<{ slot?: string; all?: boolean }>).detail;
      const slot = detail?.slot;
      if (!slot || slot === "check") loadCheck();
      if (detail?.all) void loadExtraChecks();
    };
    window.addEventListener("idbFileUpdated", onIdbUpdate);
    return () => window.removeEventListener("idbFileUpdated", onIdbUpdate);
  }, []);

  // تشييك المجموعة: العضو بيستقبل شيت المسئول تلقائي (بيستبدل شيته المحلي، وسجلاته
  // اللي شيّكها **مابتتمسّش**). والمسئول بنعرف دوره هنا عشان لما يرفع شيت في
  // handleParsed نرفعه للمجموعة. مقفولة افتراضياً ⇒ off ⇒ مافيش أي أثر.
  // رسالة رفع الشيت للمجموعة (للمسئول) — كان بيفشل في صمت (بلاغ ٢٩ سبتمبر).
  const [teamCheckMsg, setTeamCheckMsg] = useState<string | null>(null);
  useEffect(() => {
    void syncTeamCheckToLocal();   // عضو: ينزّل شيت المجموعة لو أحدث ويبعت idbFileUpdated
  }, []);

  // Pass the rows so detection works by CONTENT (robust to unusual column
  // names) — name-only detection would fall back to the first column and
  // silently break matching.
  const checkPlateCol = checkTable ? detectPlateColumn(checkTable.headers, checkTable.rows) : null;
  const [selectedCheckCols, setSelectedCheckCols] = useState<Set<string>>(new Set());

  // ── تلوين اللوحات المكررة — موحّد على كل نوافذ التشييك ────────────────────────
  // أي لوحة اتشيّكت أكتر من مرة (بأي طريقة: يدوي/صوت/كاميرا/شاص أو في السجلات)
  // بتتلوّن — وكل لوحة مكررة بلون خاص بيها، **نفس اللون في كل النوافذ** — فالمندوب
  // يعرف فوراً إن السيارة دي ليها أكتر من موقع أو سبق تشييكها.
  //
  // مهم: الصفوف اللي اتصدّرت للسجلات بالفعل (hitsExportedIds/pttExportedIds)
  // مابتتحسبش تاني — عشان نفس التشييك مايظهرش «مكرر» وهو مرة واحدة.
  /** مفتاح لوحة سجل الشاصي (من أعمدة الصف المطابق نفسه) — "" لو مفيش لوحة. */
  const chassisPlateKeyOf = useCallback((r: ChassisRecord): string => (r.row ? plateKeyFromRow(r.row) : ""), []);

  const dupeColorMap = useMemo(() => {
    // نطاق «الشغل الحالي» (اللي لسه في القوائم): يدوي + كاميرا + صوت مع بعض —
    // فلوحة اتشيّكت بطريقتين قبل التصدير تبان مكررة.
    const live: string[] = [];
    for (const e of manualDraft) live.push(plateKey(e.plate));
    for (const h of manualHits) if (!hitsExportedIds.has(h.id)) live.push(plateKey(h.plate));
    for (const r of pttResults) if (!pttExportedIds.has(r.id)) live.push(plateKey(r.plate));
    // نطاق السجلات (الشيت الدائم) ونطاق الشاص — كل واحد لوحده.
    const sheet = fieldEntries.map((e) => plateKey(e.plate));
    const chass = chassisRecords.map((r) => chassisPlateKeyOf(r));
    return buildScopedDupeColorMap([live, sheet, chass], FIELD_DUPE_COLORS.length);
  }, [fieldEntries, manualDraft, manualHits, pttResults, chassisRecords, hitsExportedIds, pttExportedIds, chassisPlateKeyOf]);

  /** كلاس لون اللوحة المكررة (أو "" لو مش مكررة) — يُستخدم في كل الجداول. */
  function dupeBgByKey(key: string): string {
    const i = dupeColorMap.get(key);
    return i === undefined ? "" : FIELD_DUPE_COLORS[i];
  }
  function dupeBg(plate: string): string { return dupeBgByKey(plateKey(plate)); }
  const DUPE_TITLE = "لوحة مكررة — اتشيّكت أكتر من مرة (ممكن يكون ليها أكتر من موقع)";

  // فهرس واحد من **كل** ملفات التشييك (الأساسي + الإضافية) — التشييك بكل طرقه
  // بيدوّر فيه، فأي تطابق في أي ملف = «مطلوبة» + سرينة. الأساسي بيكسب لو نفس
  // اللوحة في أكتر من ملف.
  const checkIndex = useMemo(() => {
    const sources = [
      ...(checkTable ? [checkTable] : []),
      ...extraChecks.map((e) => e.table).filter((t): t is ExcelTable => !!t),
    ];
    return buildCombinedCheckIndex(sources);
  }, [checkTable, extraChecks]);

  // فهرس الشاصي (VIN مطبّع → صف) مبني من *كل ورقات* ملف التشييك — لمود «شاص».
  // بيدوّر على عمود الشاصي في كل ورقة (بالاسم أو بالمحتوى) ويجمّعهم في فهرس واحد.
  const [chassisIndex, setChassisIndex] = useState<Map<string, Record<string, string>>>(new Map());
  const [chassisSheetFound, setChassisSheetFound] = useState(false);
  const [chassisColByRow, setChassisColByRow] = useState<Map<Record<string, string>, string>>(new Map());
  // فهرس الشاص بيتبنى مرة واحدة لكل ملف، وأول ما المندوب يفتح تبويب «شاص» بس
  const chassisBuiltForRef = useRef<unknown>(null);
  const [chassisBuilding, setChassisBuilding] = useState(false);

  useEffect(() => {
    // **مهم — سبب تجميد الصفحة عند الدخول:** بناء فهرس الشاص بيعمل تحليل كامل
    // تاني لملف الإكسل (readAllSheets = XLSX.read على الـ main thread) وبيولّد
    // نسخة تانية من كل صفوف الملف. مع ملف ٥٣ ألف صف ده ثواني شلل + طفرة ذاكرة
    // كانت بتخلّي سفاري يقتل الصفحة — وكان بيحصل حتى لو المندوب عمره ما فتح
    // «شاص». دلوقتي مابيتبنيش إلا لما يفتح التبويب فعلاً، ومرة واحدة لكل ملف.
    if (mode !== "chassis") return;
    const token = checkFile ?? checkTable;
    // مفتاح البناء = هوية الملف الأساسي + بصمة الملفات الإضافية. من غير الجزء
    // التاني، إضافة ملف إضافي وإحنا في «شاص» مكانتش تعيد بناء الفهرس.
    const extraKey = extraChecks.map((e) => `${e.id}:${e.table?.rows.length ?? 0}`).join(",");
    if (!token) return;
    const built = chassisBuiltForRef.current as { token: unknown; extraKey: string } | null;
    if (built && built.token === token && built.extraKey === extraKey) return;

    let cancelled = false;
    setChassisBuilding(true);
    (async () => {
      const combined = new Map<string, Record<string, string>>();
      const colMap = new Map<Record<string, string>, string>();
      let found = false;
      const addSheet = (headers: string[], rows: Record<string, string>[]) => {
        const col = detectChassisColumn(headers, rows);
        if (!col) return;
        found = true;
        for (const [k, row] of buildChassisIndex(rows, col)) { combined.set(k, row); colMap.set(row, col); }
      };
      // 1) الورقة المحمّلة نفسها — ضمان لو الـ blob مش متاح (ملفات قديمة/مشفّرة).
      if (checkTable) addSheet(checkTable.headers, checkTable.rows);
      // 2) كل ورقات الملف من الـ blob (بيمسك عمود الشاص لو في الورقة التانية).
      if (checkFile) {
        try {
          for (const s of await readAllSheets(checkFile)) addSheet(s.headers, s.rows);
        } catch { /* blob غير قابل للقراءة — نكتفي بالورقة المحمّلة */ }
      }
      // 3) ملفات التشييك الإضافية — نفس المعاملة بالظبط (ورقة محمّلة + كل ورقات الملف).
      for (const ex of extraChecks) {
        if (ex.table) addSheet(ex.table.headers, ex.table.rows);
        if (ex.file) {
          try {
            for (const s of await readAllSheets(ex.file)) addSheet(s.headers, s.rows);
          } catch { /* blob غير قابل للقراءة */ }
        }
      }
      if (!cancelled) {
        setChassisIndex(combined);
        setChassisSheetFound(found);
        setChassisColByRow(colMap);
        chassisBuiltForRef.current = { token, extraKey };   // اتبنى للمجموعة دي — مايتعادش
      }
      if (!cancelled) setChassisBuilding(false);
    })();
    return () => { cancelled = true; setChassisBuilding(false); };
  }, [checkFile, checkTable, extraChecks, mode]);

  // اللوحة المرتبطة برقم الشاص (من الصف المطابق) — عشان تظهر بارزة قدّام الشاص.
  function chassisPlate(row: Record<string, string>): string | null {
    const col = detectPlateColumn(Object.keys(row), [row]);
    const v = col ? String(row[col] ?? "").trim() : "";
    return v || null;
  }

  // كل بيانات السيارة من الصف المطابق (كل الأعمدة غير الفاضية) — ماعدا عمود الشاصي.
  // + لو فيه لوحة في الصف وموجودة في شيت التشييك بأعمدة زيادة (بنك/ماركة...)، نجمّعها
  //   (join باللوحة) عشان كل البيانات تظهر حتى لو متوزّعة على الورقتين.
  function chassisRowToInfo(row: Record<string, string>): [string, string][] {
    const vinCol = chassisColByRow.get(row);
    const merged: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) if (k !== vinCol && String(v ?? "").trim()) merged[k] = String(v);
    const plate = chassisPlate(row);
    if (plate) {
      const prow = checkIndex.get(normalizePlate(bankPlateToArabic(plate)));
      if (prow && prow !== row) {
        for (const [k, v] of Object.entries(prow)) if (String(v ?? "").trim() && !(k in merged)) merged[k] = String(v);
      }
    }
    return Object.entries(merged);
  }

  // تفاصيل السيارة من صف التشييك (بالأعمدة المختارة) — تظهر في تنبيه المطلوبة الموحّد.
  function rowToAlertInfo(row: Record<string, string>): [string, string][] {
    return Object.entries(row)
      .filter(([k, v]) =>
        k !== checkPlateCol &&
        String(v ?? "").trim() &&
        (selectedCheckCols.size === 0 || selectedCheckCols.has(k))
      )
      .map(([k, v]) => [k, String(v)] as [string, string]);
  }

  /**
   * بحث اللوحة في ملف التشييك.
   *
   * ⚠️ `opts.silent` (الافتراضي **false** = سلوك النهاردة بالحرف لكل المنادين
   * الحاليين): الدالة دي بتنادي `fireWantedAlert` جوّاها، واللي بيطلّع صفّارة
   * **بتلفّ** لحد ما المندوب يدوس «تم» (WantedAlertOverlay). فممنوع تتنادى
   * مرتين لنفس النبضة — تاني نداء = صفّارة تانية لنفس العربية.
   * `silent: true` بيستخدمه **الرأي التاني بس** لما لوحته تختلف عن اللي الصف
   * طلع بيها: العربية دي **اتنبّه عليها خلاص** وقت النطق، فاللي إحنا محتاجينه
   * هنا تصحيح حالة المطابقة على الصف، مش إنذار جديد.
   */
  function searchInCheck(rawPlate: string, opts?: { silent?: boolean }): PlateResult | null {
    if (!checkPlateCol || checkIndex.size === 0) return null;
    const normalized = normalizePlate(bankPlateToArabic(rawPlate));
    if (!normalized) return null;
    const silent = opts?.silent === true;

    // O(1) exact lookup
    const exactRow = checkIndex.get(normalized);
    if (exactRow) {
      if (!silent) fireWantedAlert({ plate: rawPlate, matchType: "exact", info: rowToAlertInfo(exactRow) });
      return { plate: rawPlate, normalized, found: true, matchType: "exact", row: exactRow };
    }

    // ⛔ **تطابق تام بس — مافيش مطابقة تقريبية خالص** (قرار المالك ٢٠٢٦-٠٩-٢١:
    //    «يظهر فقط المطلوب بتطابق تام، ميظهرش لوحات متشابهة أبداً»).
    //
    //    كان هنا فرع تقريبي بعتبة ٨٨٪. اتشال. وللعلم هو ماكانش بيشتغل أصلاً:
    //    الفرع كان بيشترط إن الطرفين لوحة قياسية (٣ حروف + ٤ أرقام)، وأقصى
    //    تشابه بين لوحتين قياسيتين **مختلفتين** هو ٨٦٪ (فرق خانة من ٧)، يعني
    //    تحت العتبة دايماً. اتشال عشان مايرجعش يشتغل لو العتبة أو الشرط اتغيّر
    //    يوم، ومايفضلش في الشاشة وعد بحاجة البرنامج مش بيعملها.

    return { plate: rawPlate, normalized, found: false };
  }

  // ── Manual ────────────────────────────────────────────────────────────────
  function handleManualChange(val: string) {
    const converted = val.toUpperCase().split("").map((ch) => EN_TO_AR[ch] ?? ch).join("");
    // الزيادة عن ٣ حروف و٤ أرقام **مابتتكتبش أصلاً** في المربع
    const { text, blocked } = clampManualPlate(converted);
    setManualInput(text);
    setManualResult(null);
    clearAutoCheck();   // بيكتب لسه — نلغي أي تشييك تلقائي معلّق

    const invalid: string[] = [];
    for (const ch of text) {
      if (INVALID_AR_LETTERS_SET.has(ch) && !invalid.includes(ch)) invalid.push(ch);
    }
    if (invalid.length > 0) {
      setManualError(`حروف غير موجودة في اللوحات السعودية: ${invalid.join(" ")}`);
      return;
    }

    // الرسالة الحمرا بتروح لوحدها أول ما اللوحة تبقى سليمة
    setManualError(blocked ? manualHint(text, true) : null);

    // اللوحة كملت → نشيّكها لوحدها بعد لحظة قصيرة (لو كمّل كتابة بيتلغي ويتأجّل).
    // اللحظة دي مهمة: لوحة الموتوسيكل (حرفين) بتبقى «كاملة» وهو لسه ممكن
    // يكتب الحرف التالت للسيارة — فمانشيّكش بدري.
    if (!blocked && manualStatus(text) === "ok") {
      autoCheckRef.current = window.setTimeout(() => { void handleManualSearch(text); }, 450);
    }
  }

  /** يلغي التشييك التلقائي المعلّق (المندوب لسه بيكتب أو دوس بنفسه). */
  function clearAutoCheck() {
    if (autoCheckRef.current != null) {
      clearTimeout(autoCheckRef.current);
      autoCheckRef.current = null;
    }
  }

  function dismissManualError() {
    clearAutoCheck();
    setManualError(null);
    setManualInput("");
    setManualResult(null);
  }

  function saveHitWithGps(result: PlateResult) {
    const hitId = `${Date.now()}-${Math.floor(performance.now() * 1000) % 100000}`;
    lastHitIdRef.current = hitId; // الكارت المعروض بيعبّر عن الصف ده — لو اتصدّر نعلّمه
    const hit: CheckHit = {
      id: hitId, plate: result.plate, row: result.row ?? {},
      found: result.found, matchType: result.matchType, similarity: result.similarity,
      checkedAt: new Date().toISOString(),
    };
    setManualHits((prev) => [hit, ...prev]);
    void fetchGpsForHit(hitId);
  }

  // موقع اللوحة عند التشييك: بياخد **أدق فيكس دلوقتي** عبر gpsService.getFreshFix —
  // لو الفيكس المخزّن من المراقب حديث ودقيق يرجّعه فوراً (التشييك يفضل لحظي)، وإلا
  // يطلب قراءة عالية الدقة جديدة عشان كل لوحة تاخد موقعها الحالي مش نسخة قديمة
  // متكرّرة (المندوب ممكن يشيّك كذا لوحة في ثواني). الختم أصلاً غير متزامن — نتيجة
  // التشييك بتظهر فوراً والدبوس بيتحدّث لما الفيكس يجهز.
  async function getCurrentGps(): Promise<{ lat: number; lng: number } | null> {
    const fix = await gpsService.getFreshFix();
    return fix ? { lat: fix.lat, lng: fix.lng } : null;
  }

  /**
   * 📍 موقع **لكل لوحة على حدة** — مش المخزّن.
   *
   * 🔴 `getCurrentGps` فوق بتستعمل `getFreshFix`، وهي بتصميمها بترجّع الفيكس
   * المخزّن لو عمره أقل من **٤ ثواني**. وإيقاع نطق اللوحات المقيس ~٣ ثواني
   * ⇒ **كل اللوحات المتتالية كانت بتاخد نفس النقطة بالحرف**.
   *
   * ده بالظبط بلاغ المندوب اللي اتصلّح في Voice PRO يوم ٢٦ سبتمبر
   * (`ca0f3b9`) — بس الإصلاح اتحط هناك بس، وصفحة التشييك فضلت على القديم.
   * فلما مندوب آيفون اشتكى ٢٧ سبتمبر كانت نفس الشكوى **في صفحة تانية**.
   *
   * `getFreshReading` بترجّع القراءة الجديدة نفسها (مش المدموجة)، وبتلمّ
   * الطلبات اللي في نفس الـ٩٠٠ مللي بس — فاللوحات في نفس الثانية موقعها فعلاً
   * واحد، واللي بعدها بتاخد مكانها هي.
   */
  async function getPlateGps(): Promise<{ lat: number; lng: number } | null> {
    const fix = await gpsService.getFreshReading({ timeoutMs: 8000 });
    return fix ? { lat: fix.lat, lng: fix.lng } : null;
  }

  // «الأقرب»: يجيب موقع المندوب الحالي ويفعّل ترتيب القوائم بالمسافة. لو مفعّل
  // بالفعل، الضغطة بتطفّيه (toggle) فترجع القوائم لترتيبها الأصلي.
  async function handleNearestIC() {
    if (icNearest) { setIcNearest(false); return; }
    setIcLocating(true);
    try {
      const gps = await getCurrentGps();
      if (!gps) { alert("تعذّر الوصول للموقع. تأكد من إذن الـ GPS."); return; }
      setIcUserLoc(gps);
      setIcNearest(true);
    } finally { setIcLocating(false); }
  }

  // ترتيب أي قائمة لوحات (فيها lat/lng) حسب الأقرب لموقع المندوب. لو الترتيب
  // مش مفعّل بيرجّع القائمة زي ما هي. التحديد في القوائم دي بالـ id مش بالرقم،
  // فإعادة الترتيب مابتخربطش أي لوحة متحدّدة.
  /**
   * ترتيب بالأقرب. المسافة بتتحسب **مرة واحدة لكل صف** قبل الترتيب.
   *
   * ⚠️ قبل كده كانت بتتحسب جوّه دالة المقارنة نفسها — يعني O(n log n) نداء
   * بدل O(n). على مندوب عنده ١٦ ألف سجل ده ~٢٢٧ ألف عملية في الرندر الواحد،
   * وبيتعاد مع **كل حرف** في البحث ⇒ iOS يقتل التطبيق بلا رسالة.
   */
  function sortNear<T extends { lat?: number; lng?: number }>(list: T[]): T[] {
    if (!icNearest || !icUserLoc) return list;
    const { lat: ulat, lng: ulng } = icUserLoc;
    return list
      .map((x) => ({
        x,
        d: x.lat != null && x.lng != null ? haversineKm(ulat, ulng, x.lat, x.lng) : Infinity,
      }))
      .sort((a, b) => a.d - b.d)
      .map((p) => p.x);
  }

  // اسم «الحي-الشارع» من إحداثيات — بنفس صيغة خانة حالة الـGPS (شارع - حي).
  // بيتخزّن جوّه row["الحي-الشارع"] فبيظهر في كل نافذة تسجيل وبيتزامن تلقائياً
  // (بيركب في عمود extra مع باقي بيانات الصف — من غير أي تعديل على السيرفر).
  async function regionTextFor(lat: number, lng: number): Promise<string> {
    try {
      const a = await reverseGeocode(lat, lng);
      // نشيل «غير معروف» و«غير متاح» — لو العكس الجغرافي فشل تفضل الخانة **فاضية**
      // بدل ما نكتب «غير متاح - غير متاح» فوق حي كان ممكن يتحدّث بعدين.
      return [a.street, a.district].filter((s) => s && s !== "غير معروف" && s !== "غير متاح").join(" - ");
    } catch { return ""; }
  }

  // يختم موقع صف (يدوي/صوت) **لحظي ثم أدق**: يحط الموقع الحالي من المراقب فوراً
  // (الدبوس يظهر على طول = لحظي)، وبعدها بلحظة يجيب **أدق قراءة GPS ممكنة** في
  // الخلفية ويحدّثه لو اتحسّن — من غير ما يعطّل ظهور نتيجة التشييك. الحي بيتحسب
  // مرة واحدة على أدق إحداثيات (تقليل نداءات العنوان).
  async function stampGpsFreshest(
    apply: (lat: number, lng: number, region: string) => void,
    onFail: () => void,
  ) {
    // المندوب قافل تسجيل الموقع — بنخرج بهدوء (مش onFail) عشان مايظهرش خطأ GPS
    // ولا زرار إعادة محاولة على حاجة هو اللي قافلها بنفسه.
    if (gpsOffRef.current) return;
    const warm = gpsService.getLastCoords();
    if (warm) apply(warm.lat, warm.lng, "");            // لحظي (الحي يتملّي بعد التحسين)
    /**
     * 🔴 **دي اللي بتختم صفوف الصوت والكاميرا — وكانت لسه على المسار القديم.**
     *
     * كانت `getFreshFix({ maxAgeMs: 1500, maxAccuracyM: 15 })` — وهي بترجّع
     * `pickBetterFix` **المدموجة**، اللي بتمسك الفيكس الدقيق القديم لحد ما
     * يبقى بايت (١٠ث). وبإيقاع النطق المقيس ٢.٩٨ث ⇒ **٣ لوحات متتالية بتاخد
     * نفس الإحداثيات بالحرف** (مقيس بتشغيل فعلي: قفلة ٦م + مندوب ماشي ⇒
     * `new Set(out).size === 1`).
     *
     * يعني بلاغ المالك «الصوت بياخد نفس الموقع لكل اللوحات» كان **لسه حي**
     * هنا بعد ما اتصلّح في المسار اليدوي — لأن `getPlateGps` اتوصّلت في
     * `attachGpsToDraft` و`exportToFieldCheck` بس، ودي مسارات تانية.
     *
     * `getFreshReading` بترجّع القراءة نفسها مش المدموجة ⇒ كل لوحة مكانها هي.
     */
    const fresh = await gpsService.getFreshReading({ timeoutMs: 8000 });
    const best: GpsCoords | null =
      fresh && (!warm || fresh.accuracy <= warm.accuracy || fresh.timestamp > warm.timestamp) ? fresh : warm;
    if (best) {
      const region = await regionTextFor(best.lat, best.lng);
      apply(best.lat, best.lng, region);                // أدق + الحي
    } else {
      onFail();
    }
  }

  // Fetch GPS for a hit and stamp it (لحظي ثم أدق) — or mark gpsError on failure
  async function fetchGpsForHit(hitId: string) {
    await stampGpsFreshest(
      (lat, lng, region) => setManualHits((prev) => prev.map((h) => h.id === hitId
        ? { ...h, lat, lng, mapsLink: toMapsLink(lat, lng), gpsError: false, row: region ? { ...h.row, "الحي-الشارع": region } : h.row }
        : h)),
      () => setManualHits((prev) => prev.map((h) => h.id === hitId ? { ...h, gpsError: true } : h)),
    );
  }

  // Retry GPS for a specific hit (user taps 📍 button)
  async function retryGpsForHit(hitId: string) {
    setManualHits((prev) => prev.map((h) => h.id === hitId ? { ...h, gpsError: false } : h));
    await fetchGpsForHit(hitId);
  }

  // GPS for a voice (PTT) row — لحظي ثم أدق، أو gpsError عند الفشل.
  async function fetchGpsForPttRow(id: string) {
    await stampGpsFreshest(
      (lat, lng, region) => setPttRows((prev) => prev.map((r) => r.id === id
        ? { ...r, lat, lng, mapsLink: toMapsLink(lat, lng), gpsError: false, row: region ? { ...(r.row ?? {}), "الحي-الشارع": region } : r.row }
        : r)),
      () => setPttRows((prev) => prev.map((r) => r.id === id ? { ...r, gpsError: true } : r)),
    );
  }

  async function retryGpsForPttRow(id: string) {
    setPttRows((prev) => prev.map((r) => r.id === id ? { ...r, gpsError: false } : r));
    await fetchGpsForPttRow(id);
  }

  // Manual entry = check against the wanted list AND record it in شيت التسجيلات
  // (with type / location / notes / GPS), just like the registration manual entry.
  /**
   * `plateOverride` بيتبعت من التشييك التلقائي. **مهم:** الدالة دي بتتنده من
   * جوّه setTimeout، والـclosure بيمسك قيمة `manualInput` بتاعة الرندر اللي
   * عمل المؤقّت — يعني **قبل آخر حرف**. من غير التمرير الصريح ده كانت اللوحة
   * الصح تطلّع رسالة «تأكد من اللوحة» لأنها كانت لسه ناقصة في اللحظة دي.
   */
  async function handleManualSearch(plateOverride?: string) {
    clearAutoCheck();
    // قفل ضد الدوس المتكرر: المندوب بيدوس إنتر كذا مرة لما الشاشة تتأخر —
    // من غير القفل ده كانت اللوحة بتتسجّل مرتين وتلاتة.
    if (manualBusyRef.current) return;

    const raw = (plateOverride ?? manualInput).trim();
    // فحص الحروف الممنوعة بيتعمل على النص نفسه (مش من الحالة القديمة)
    if (!raw) return;
    if (plateOverride === undefined && manualError) return;
    // صيغة اللوحة لازم تكون 3 حروف + 4 أرقام (سيارة) أو حرفين + 4 أرقام (موتوسيكل)
    if (!isValidManualPlate(raw)) {
      setManualError(manualHint(raw));
      return;
    }
    manualBusyRef.current = true;
    // **بنفضّي المربع دلوقتي حالاً** — قبل أي انتظار للموقع. قبل كده كان
    // بيتفضّى بعد ما الـGPS يرجع، فالمندوب يدوس تاني واللوحة تتكرر.
    setManualInput("");
    setManualError(null);

    const result = searchInCheck(raw); // beeps + returns match (or {found:false})
    setManualResult(result);

    const row: Record<string, string> = {};
    if (result?.found && result.row) {
      for (const [k, v] of Object.entries(result.row)) {
        if (k !== checkPlateCol && String(v).trim()) row[k] = v;
      }
    }
    const id = `man-${Date.now()}-${Math.floor(performance.now() * 1000) % 100000}`;
    const base: FieldCheckEntry = {
      id,
      agentId: agentIdRef.current ?? undefined,
      plate: result?.plate ?? raw,
      row: withStreetName(row, streetRef.current),
      method: "متشيكة يدوي",
      checkedAt: new Date().toISOString(),
    };
    // Add to the local working list only — NOT the field sheet yet.
    setManualDraft((prev) => [base, ...prev]);

    // **القفل بيتفكّ هنا** — قبل انتظار الموقع. اللوحة اتسجّلت وظهرت تحت خلاص،
    // فالمندوب يقدر يكتب اللي بعدها على طول من غير ما يستنى الـGPS.
    manualBusyRef.current = false;

    // الموقع بيتلحق بالصف بعدين (بالمعرّف) — بإعادة محاولة، مانسيبش سيارة
    // من غير موقعها.
    void attachGpsToDraft(id, base);
  }

  /**
   * بيجيب موقع السيارة ويلحقه بصف المسودة. **بيعيد المحاولة** لو الموقع مارجعش
   * — المندوب واقف جنب السيارة، فالمحاولة التانية بعد ثانية غالباً بتنجح.
   * أي سيارة لسه من غير موقع بتفضل مكتوب قدامها «جاري...» في القايمة، ولو
   * فضلت كده بيتنبّه وقت التصدير.
   */
  async function attachGpsToDraft(id: string, base: FieldCheckEntry) {
    if (gpsOffRef.current) return;   // الموقع مقفول — مافيش داعي لخمس محاولات
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        // 📍 قراءة **خاصة باللوحة دي** — `getCurrentGps` بترجّع المخزّن لو
        //    عمره < ٤ث، وإيقاع اللوحات ~٣ث ⇒ كلهم بياخدوا نفس النقطة.
        const gps = await getPlateGps();
        if (gps) {
          const region = await regionTextFor(gps.lat, gps.lng);
          const withGps: FieldCheckEntry = {
            ...base, lat: gps.lat, lng: gps.lng, mapsLink: toMapsLink(gps.lat, gps.lng),
            row: region ? { ...base.row, "الحي-الشارع": region } : base.row,
          };
          // بنحدّث الصف لو لسه موجود (المندوب ممكن يكون مسحه)
          setManualDraft((prev) => prev.map((e) => (e.id === id ? { ...e, ...withGps, row: { ...e.row, ...withGps.row } } : e)));
          return;
        }
      } catch { /* محاولة فشلت — نجرّب تاني */ }
      await new Promise<void>((r) => setTimeout(r, 1200 * (attempt + 1)));
    }
  }

  // ── Manual draft (working list) helpers ──────────────────────────────────
  function startDraftEdit(id: string, field: string, current: string) {
    setDraftEdit({ id, field });
    setDraftEditValue(current);
  }

  function applyDraftEdit() {
    if (!draftEdit) return;
    const { id, field } = draftEdit;
    const value = draftEditValue.trim();
    setManualDraft((prev) =>
      prev.map((e) => {
        if (e.id !== id) return e;
        if (field === "plate") return { ...e, plate: value || e.plate };
        const row = { ...e.row };
        if (value) row[field] = value; else delete row[field];
        return { ...e, row };
      })
    );
    setDraftEdit(null);
    setDraftEditValue("");
  }

  function deleteDraftEntry(id: string) {
    setManualDraft((prev) => prev.filter((e) => e.id !== id));
  }

  // اختيار نوع السيارة (حرف مختصر) لصف كاميرا — بيتخزّن في row["النوع"].
  function setHitType(id: string, code: string) {
    setManualHits((prev) => prev.map((h) => {
      if (h.id !== id) return h;
      const row = { ...h.row };
      if (code) row[TYPE_KEY] = code; else delete row[TYPE_KEY];
      return { ...h, row };
    }));
    void editExportedEntry(id, { type: code });   // لو الصف اتصدّر خلاص، عدّل السجل كمان
  }

  // اختيار نوع السيارة (حرف مختصر) لصف يدوي — بيتخزّن في row["النوع"].
  function setManualDraftType(id: string, code: string) {
    setManualDraft((prev) => prev.map((e) => {
      if (e.id !== id) return e;
      const row = { ...e.row };
      if (code) row["النوع"] = code; else delete row["النوع"];
      return { ...e, row };
    }));
    // بعد اختيار النوع رجّع التركيز لخانة اللوحة (الكيبورد يظهر) عشان المندوب
    // يكتب اللوحة اللي بعدها على طول من غير ما يطلع فوق ويدوس على الخانة.
    // الاستدعاء جوّه لمسة المندوب (اختيار النوع) فالكيبورد بيفتح على الموبايل.
    if (code) manualInputRef.current?.focus();
  }

  function draftRowText(e: FieldCheckEntry): string {
    const lines = [`🚗 اللوحة: ${e.plate}`];
    for (const [k, v] of Object.entries(e.row)) {
      if (String(v).trim()) lines.push(`${k}: ${v}`);
    }
    if (e.mapsLink) lines.push(`📍 الموقع: ${e.mapsLink}`);
    return lines.join("\n");
  }

  // هل لوحة القائمة مطلوبة؟ (للتعليم الأخضر)
  function isDraftMatched(e: FieldCheckEntry): boolean {
    return checkIndex.has(normalizePlate(bankPlateToArabic(e.plate)));
  }

  // عدّادات السجلات (صوتي/يدوي/مطلوب) + القائمة المفلترة — محفوظة في useMemo عشان
  // ماتتحسبش من جديد في كل رندر. من غير الحفظ، أي ضغطة (تعديل/مشاركة تفتح نافذة)
  // كانت بتعيد حساب O(n) على كل السجلات فبيهنّج على iOS مع السجلات الكتير.
  // العدّادات والقوايم من **مصدر واحد** (lib/fieldCheckView) — لما كانوا
  // منفصلين، العدّاد كان بيعد الخام والقائمة بتعرض المدموج، فالمندوب شاف
  // «مطلوب ٥» ولقى ٤ لوحات. و«المطلوب» بيعرض المكرّر بقرار المالك: دي
  // القائمة الحرجة والأمان فيها إن المندوب يشوف أكتر مش أقل.
  const isWantedEntry = useCallback(
    (e: FieldCheckEntry) => checkIndex.has(normalizePlate(bankPlateToArabic(e.plate))),
    [checkIndex],
  );
  /** 📋 عدد لوحات المجمّع في السجلات — التابين بيظهروا لو فيه */
  const mjRecordsCount = useMemo(
    () => fieldEntries.reduce((n, e) => n + (isMujammaaRecord(e) ? 1 : 0), 0),
    [fieldEntries],
  );
  const showRecordsTabs = mjRecordsCount > 0 || mjAllowed;
  const recTab: "check" | "mjdata" = showRecordsTabs ? recordsTab : "check";
  /**
   * سجلات التاب المفتوح — الشيت والعدّادات والمحرّر والتصدير/المشاركة على التاب ده بس.
   * من غير تابات ⇒ نفس القايمة (نفس المرجع) — مافيش ولا نسخة زيادة في الذاكرة (iOS · ١٦ ألف سجل).
   */
  const tabEntries = useMemo(
    () => (showRecordsTabs ? fieldEntries.filter((e) => isMujammaaRecord(e) === (recTab === "mjdata")) : fieldEntries),
    [fieldEntries, showRecordsTabs, recTab],
  );
  /**
   * 🧾 «اسم المسجّل» في «داتا التسجيلات» بس، ولو فيه سجل ليه اسم مسجّل (المالك ١٨ أكتوبر: «يظهر العمود دة فقط لما
   * المربع دة يتكتب فيه»). «سجل التشييك» زي ما هو.
   */
  const showRecorderCol = recTab === "mjdata" && tabEntries.some((e) => !!String(e.row?.[RECORDER_KEY] ?? "").trim());
  /**
   * 🏘️🛣️ «اسم الحي» و«اسم الشارع» يظهروا ويتعدّلوا جوّه البرنامج في «داتا التسجيلات» (المالك ١٣ ديسمبر ٢٠٢٦) —
   * المحرّر كان بيعرض «الحي-الشارع» بتاع التشييك (فاضي لسجلات المجمّع) ومن غير شارع. للكل من ١٣ ديسمبر (`MJ_AREA_EDIT_FOR_ALL` في `lib/mujammaaRecords.ts`).
   */
  const mjAreaEdit = mjAreaEditOn(recTab, isSuper);
  /** «سجلاتي» — وفي «داتا التسجيلات» دايماً سجلاتي (المجموعة في «سجل التشييك») */
  const scopeMine = recTab === "mjdata" || recordsScope === "mine";
  /** 📍 لوحاتي اللي ليها موقع ومن غير حي (لزرار «املأ الحي والشارع») — بس لما الزرار ظاهر */
  const missingAreaCount = useMemo(
    () => (AREA_FILL_FOR_ALL || isSuper)
      ? fieldEntries.reduce((n, e) => n + (needsAreaFill({ local_id: e.id, lat: e.lat ?? null, lng: e.lng ?? null, extra: e.row }) ? 1 : 0), 0)
      : 0,
    [fieldEntries, isSuper],
  );
  const fieldCounts = useMemo(
    () => fieldCategoryCounts(tabEntries, isWantedEntry),
    [tabEntries, isWantedEntry],
  );
  // ⚠️ الشريحة بتتحسب من غير الكلام المكتوب — عن قصد.
  // دمج المكرر بيبني قائمة الـ١٦ ألف سجل من الأول، ومالوش أي علاقة بالبحث. لما
  // كان جوّه نفس الـmemo بتاع البحث، كان بيتعاد مع **كل حرف**: مندوب عنده ١٦ ألف
  // سجل كان بيبقى في ذاكرته نسختين من القائمة في نفس اللحظة، فiOS يقتل التطبيق
  // بلا أي رسالة — بيرجع لأول صفحة (وفي سفاري بيعيد التحميل فالجلسة تضيع).
  // كان بيحصل من تاني حرف، ومع أي كلام، ومع المندوب ده لوحده (اللي سجلاته أقل
  // ماكانش بيحصل معاه). فصل الحسبتين بيخلّي الكتابة فلترة رخيصة على قائمة جاهزة.
  const fieldCategory = useMemo(
    () => fieldCategoryList(tabEntries, fieldFilter as FieldFilter, isWantedEntry),
    [tabEntries, fieldFilter, isWantedEntry],
  );
  const fieldVisible = useMemo(
    () => filterFieldEntries(fieldCategory, fieldSearch),
    [fieldCategory, fieldSearch],
  );

  /** مسح صف من السجلات لازم يشيل إخواته المخفيين، وإلا يطلع أخوه مكانه. */
  const fieldDupGroups = useMemo(() => duplicateCheckIds(tabEntries), [tabEntries]);

  // ── مشتقّات نافذة «إظهار وتعديل اللوحات» ──
  // محفوظة في useMemo: كانت بتتحسب جوّه الـJSX فبتتعاد على **كل** رندر للصفحة
  // (كل حرف في أي مربع بحث)، و`fieldCategoryOnly` بيلف على السجلات كلها.
  /** 🗓️ أيام الشريحة الحالية بعدد لوحات كل يوم — للاختيار في «مسح بالتاريخ». */
  const peDays = useMemo(
    () => (platesEditorOpen ? recordDays(fieldCategoryOnly(draftFieldEntries, fieldFilter as FieldFilter, isWantedEntry)) : []),
    [platesEditorOpen, draftFieldEntries, fieldFilter, isWantedEntry],
  );
  // اليوم اللي اتمسحت كل لوحاته (بالسلة) ⇒ نرجع لكل الأيام بدل قايمة فاضية مافيهاش رجوع
  const peDayEff = peDay && peDays.some((d) => d.key === peDay) ? peDay : "";
  const peEntries = useMemo(() => {
    if (!platesEditorOpen) return EMPTY_ENTRIES;
    const cat = fieldCategoryOnly(draftFieldEntries, fieldFilter as FieldFilter, isWantedEntry);
    // 🗓️ يوم واحد بس لو اختاره — "" = كل الأيام
    return peDayEff ? entriesOfDay(cat, peDayEff) : cat;
  }, [platesEditorOpen, draftFieldEntries, fieldFilter, isWantedEntry, peDayEff]);
  const peAllSelected = useMemo(
    () => peEntries.length > 0 && peEntries.every((e) => peSel.has(e.id)),
    [peEntries, peSel],
  );
  const peMatch = useMemo(() => {
    const q = normalizePlate(bankPlateToArabic(peSearch.trim()));
    if (!q) return { ids: new Set<string>(), firstIdx: -1, firstId: undefined as string | undefined };
    const ids = new Set<string>();
    let firstIdx = -1;
    for (let i = 0; i < peEntries.length; i++) {
      if (normalizePlate(bankPlateToArabic(peEntries[i].plate)).includes(q)) {
        ids.add(peEntries[i].id);
        if (firstIdx < 0) firstIdx = i;
      }
    }
    return { ids, firstIdx, firstId: firstIdx >= 0 ? peEntries[firstIdx].id : undefined };
  }, [peEntries, peSearch]);
  function withHiddenDuplicates(ids: string[]): string[] {
    const out = new Set(ids);
    for (const id of ids) for (const sib of fieldDupGroups.get(id) ?? []) out.add(sib);
    return [...out];
  }

  function toggleManualSel(id: string) {
    setManualSel((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }
  function toggleManualSelAll() {
    setManualSel((prev) => (prev.size === manualDraft.length ? new Set() : new Set(manualDraft.map((e) => e.id))));
  }
  function shareManualSelected() {
    const rows = manualDraft.filter((e) => manualSel.has(e.id));
    if (!rows.length) return;
    const text = `*لوحات متشيّكة (${rows.length})*\n\n` + rows.map((e, i) => `${i + 1}. ${draftRowText(e)}`).join("\n\n──────────\n\n");
    void shareTextViaChooser(text);
  }
  /**
   * تحذير قبل مسح لوحات لسه ما اتصدّرتش للسجلات (طلب المالك).
   * بيرجّع `true` لو نكمّل المسح. «إلغاء» بترجّعه للصفحة يصدّرها من الزرار.
   */
  function confirmDeleteUnexported(unexportedCount: number): boolean {
    const warn = unexportedDeleteWarning(unexportedCount);
    return warn ? window.confirm(warn) : true;
  }

  function deleteManualSelected() {
    if (!confirmDeleteUnexported(manualSel.size)) return;
    setManualDraft((prev) => prev.filter((e) => !manualSel.has(e.id)));
    setManualSel(new Set());
  }
  function clearAllManualDraft() {
    if (manualDraft.length === 0) return;
    // كل اللي في القائمة دي لسه ما اتصدّرش (الصف بيسيبها وقت التصدير)،
    // فالتحذير هو تحذير «هتضيع» مش مجرد تأكيد.
    if (!confirmDeleteUnexported(manualDraft.length)) return;
    setManualDraft([]);
    setManualSel(new Set());
  }

  /**
   * بيرحّل القائمة لشيت التسجيلات (field_check) وبيمسحها من هنا.
   *
   * `only` = صفوف بعينها (التصدير التلقائي بيبعت الجاهز بس)، و`silent` = من
   * غير أسئلة ولا رسالة نجاح — مايصحّش نوقف المندوب برسالة وهو ماطلبش حاجة.
   */
  async function exportManualDraft(opts: { silent?: boolean; only?: FieldCheckEntry[] } = {}) {
    const rows = opts.only ?? manualDraft;
    if (rows.length === 0) return;
    // مانسيبش سيارة من غير موقعها — لو فيه صفوف لسه بلا موقع نسأل المندوب.
    // (التلقائي بيفلتر الجاهز قبل ما ينده، فمافيش سؤال أصلاً.)
    if (!opts.silent) {
      const noGps = rows.filter((e) => !e.mapsLink && e.lat == null).length;
      if (noGps > 0) {
        const msg = `فيه ${noGps} لوحة لسه من غير موقع (الموقع لسه بيتجاب).\n\n«موافق» = صدّرها كده   |   «إلغاء» = استنى شوية وصدّر بعدين`;
        if (!window.confirm(msg)) return;
      }
    }
    setManualExporting(true);
    try {
      const toSave = [...rows].reverse(); // keep chronological order in the sheet
      // #19 — تصدير سريع: حفظ بالتوازي.
      // **allSettled مش all**: اللوحة بتتمسح من التشييك **بس** لو حفظها نجح.
      // لو واحدة فشلت بتفضل مكانها وتتعاد المحاولة — «المندوب يخسر شغله دي
      // مفيهاش تسامح». Promise.all كانت بترمي فالناجح مايتشالش والفاشل يتعاد،
      // فبيتكرّر الصف في السجلات.
      const res = await Promise.allSettled(toSave.map((e) => saveRecord(e)));
      const saved = toSave.filter((_, i) => res[i].status === "fulfilled");
      const failed = toSave.length - saved.length;
      if (saved.length === 0) throw new Error(saveFailureMessage(firstFailureReason(res)));
      setFieldEntries((prev) => [...saved, ...prev]);
      const gone = new Set(saved.map((e) => e.id));
      setManualDraft((prev) => prev.filter((e) => !gone.has(e.id)));
      setManualSel((prev) => { const n = new Set(prev); gone.forEach((id) => n.delete(id)); return n; });
      if (!opts.silent) {
        alert(failed === 0
          ? `تم تصدير ${saved.length} لوحة لشيت السجلات ومسحها من هنا.`
          : `تم تصدير ${saved.length} لوحة. فيه ${failed} ما اتحفظتش وفضلت مكانها — جرّب تاني.`);
      }
    } finally {
      setManualExporting(false);
    }
  }

  async function deleteFieldEntry(id: string) {
    await deleteFieldCheckEntries(withHiddenDuplicates([id]));
    setFieldEntries((prev) => prev.filter((e) => e.id !== id));
    // المسح يوصل السيرفر فوراً — من غير كده الاسترجاع بيرجّعه تاني.
    const uid = agentIdRef.current;
    if (uid) void pushFieldCheckDeletes(uid).catch(() => {});
  }

  // ── Hit helpers ────────────────────────────────────────────────────────────
  function formatHitText(hit: CheckHit): string {
    const lines = [`🚗 لوحة مطلوبة: ${hit.plate}`];
    for (const [k, v] of Object.entries(hit.row)) {
      if (k === checkPlateCol || !String(v).trim()) continue;
      if (selectedCheckCols.size > 0 && !selectedCheckCols.has(k)) continue;
      lines.push(`${k}: ${v}`);
    }
    if (hit.mapsLink) lines.push(`📍 الموقع: ${hit.mapsLink}`);
    lines.push(`التاريخ: ${formatDate(hit.checkedAt)}`);
    return lines.join("\n");
  }

  function shareHitWhatsApp(hit: CheckHit) {
    void shareTextViaChooser(formatHitText(hit));
  }

  async function copyHit(hit: CheckHit) {
    if (!(await copyMemberData(formatHitText(hit)))) return;   // 🔒 مسئول المجموعة
    setCopiedHitId(hit.id);
    setTimeout(() => setCopiedHitId(null), 1200);
  }

  function deleteHit(id: string) {
    if (!confirmDeleteUnexported(hitsExportedIds.has(id) ? 0 : 1)) return;
    setManualHits((prev) => prev.filter((h) => h.id !== id));
    setHitsSelected((prev) => { const n = new Set(prev); n.delete(id); return n; });
  }

  function toggleHitSelect(id: string) {
    setHitsSelected((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }

  function toggleHitsAll() {
    setHitsSelected(hitsSelected.size === manualHits.length && manualHits.length > 0
      ? new Set()
      : new Set(manualHits.map((h) => h.id))
    );
  }

  function shareSelectedHits() {
    const hits = manualHits.filter((h) => hitsSelected.has(h.id));
    const text = hits.map((h, i) => `${i + 1}. ${formatHitText(h)}`).join("\n\n──────────\n\n");
    void shareTextViaChooser(`*لوحات مطلوبة (${hits.length})*\n\n${text}`);
  }

  // يصدّر صور الكاميرا لشيت التسجيلات — الجديد بس (اللي ما اتصدّرش قبل كده).
  // التكرار مسموح (لوحة تتصوّر مرتين = صفّين)، لكن إعادة الضغط مابتعيدش تصدير
  // اللي اتصدّر خلاص — بيبعت الجديد اللي اتضاف بعد آخر تصدير فقط.
  async function exportAllHitsToField(opts: { silent?: boolean; only?: typeof manualHits } = {}) {
    const fresh = (opts.only ?? manualHits).filter((h) => !hitsExportedIds.has(h.id));
    if (fresh.length === 0) {
      if (!opts.silent) alert("كل اللوحات اتصدّرت خلاص — مفيش لوحات جديدة.");
      return;
    }
    const toSave: FieldCheckEntry[] = fresh.map((h) => ({
      // معرّف مشتق من الصورة نفسها — نفس سبب مسار الصوت فوق (تصدير idempotent).
      id: `fc-cam-${h.id}`,
      agentId: agentIdRef.current ?? undefined,
      plate: h.plate,
      row: h.row,
      srcId: h.id,
      method: "متشيكة بالكاميرا",
      lat: h.lat,
      lng: h.lng,
      mapsLink: h.mapsLink,
      checkedAt: h.checkedAt,
    }));
    try {
      // #19 — تصدير سريع (بالتوازي). **allSettled**: اللوحة بتتشال من التشييك
      // بس لو حفظها نجح — اللي فشل بيفضل مكانه بدل ما يضيع.
      const res = await Promise.allSettled(toSave.map((e) => saveRecord(e)));
      const saved = toSave.filter((_, i) => res[i].status === "fulfilled");
      const failed = toSave.length - saved.length;
      if (saved.length === 0) throw new Error(saveFailureMessage(firstFailureReason(res)));
      setFieldEntries((prev) => [...saved, ...prev]);
      const freshIds = new Set(saved.map((e) => e.srcId).filter(Boolean) as string[]);
      setManualHits((prev) => prev.filter((h) => !freshIds.has(h.id)));
      setHitsSelected((prev) => { const n = new Set(prev); freshIds.forEach((id) => n.delete(id)); return n; });
      if (!opts.silent) {
        alert(failed === 0
          ? `تم تصدير ${saved.length} لوحة لشيت السجلات ومسحها من هنا.`
          : `تم تصدير ${saved.length} لوحة. فيه ${failed} ما اتحفظتش وفضلت مكانها — جرّب تاني.`);
      }
    } catch (err: any) {
      if (!opts.silent) alert(err?.message ?? "تعذّر تصدير اللوحات.");
      else throw err;                       // التلقائي بيمسكه ويعيد المحاولة بعدين
    }
  }

  // ── Field-check sheet (protected) ───────────────────────────────────────────
  const methodLabel: Record<CheckMode, string> = {
    camera: "متشيكة بالكاميرا",
    ptt: "متشيكة بالصوت",
    manual: "متشيكة يدوي",
    chassis: "متشيكة بالشاصي",
    sheet: "متشيكة يدوي", // unused (the sheet tab never exports)
    sort: "متشيكة يدوي",  // unused (تبويب الفرز مابيصدّرش سجلات)
    cert: "متشيكة يدوي",  // unused (تبويب الشهايد بحث بس، مابيصدّرش سجلات)
  };

  // Collect the extra (selected) detail columns for a matched row.
  function resultDetails(result: PlateResult): [string, string][] {
    if (!result.row) return [];
    return Object.entries(result.row).filter(([k, v]) =>
      k !== checkPlateCol && String(v).trim() && (selectedCheckCols.size === 0 || selectedCheckCols.has(k))
    );
  }

  // Push a confirmed car onto the field-check sheet, stamping GPS. Duplicates
  // are ALLOWED on purpose — the same plate checked again (another day/area) is
  // a new row; the sheet colour-codes repeated plates so they're easy to spot.
  async function exportToFieldCheck(result: PlateResult, mode: CheckMode, prefetchedGps?: { lat: number; lng: number } | null) {
    if (!result.found) return;
    // الموقع مقفول ⇒ الصف بيتحفظ من غير lat/lng/رابط خريطة خالص.
    const gpsPromise = gpsOffRef.current
      ? Promise.resolve(null)
      : (prefetchedGps ? Promise.resolve(prefetchedGps) : getPlateGps());

    const id = `${Date.now()}-${Math.floor(performance.now() * 1000) % 100000}`;
    const base: FieldCheckEntry = {
      id,
      agentId: agentIdRef.current ?? undefined,
      plate: result.plate,
      row: result.row ?? {},
      method: methodLabel[mode],
      checkedAt: new Date().toISOString(),
    };
    // Optimistic add + persist locally
    setFieldEntries((prev) => [base, ...prev]);
    await saveRecord(base);
    // Stamp GPS (best-effort) and persist the update — the image itself is
    // intentionally NOT stored on the sheet.
    const gps = await gpsPromise;
    if (gps) {
      const region = await regionTextFor(gps.lat, gps.lng);
      const withGps: FieldCheckEntry = { ...base, lat: gps.lat, lng: gps.lng, mapsLink: toMapsLink(gps.lat, gps.lng), row: region ? { ...base.row, "الحي-الشارع": region } : base.row };
      setFieldEntries((prev) => prev.map((e) => (e.id === id ? withGps : e)));
      await saveRecord(withGps);
    }
  }

  // كل تفاصيل اللوحة (كل أعمدة الصف) — للمشاركة عشان متروحش أي معلومة.
  function allResultDetails(result: PlateResult): [string, string][] {
    if (!result.row) return [];
    return Object.entries(result.row)
      .filter(([k, v]) => k !== checkPlateCol && String(v).trim())
      .map(([k, v]) => [k, String(v)] as [string, string]);
  }

  // Share the camera finding (كل التفاصيل + GPS + الصورة) to WhatsApp.
  async function shareCameraResult(result: PlateResult) {
    if (!cameraImage) return;
    const gps = cameraGps ?? (await getCurrentGps());
    const text = buildPlateShareText({
      plate: result.plate,
      status: result.found ? "متشيكة بالكاميرا — مطلوبة" : "متشيكة بالكاميرا",
      details: allResultDetails(result),
      mapsLink: gps ? toMapsLink(gps.lat, gps.lng) : undefined,
      dateText: formatDate(new Date().toISOString()),
    });
    await shareImageWithText(cameraImage, text, `لوحة-${result.plate}.jpg`, "لوحة السيارة");
  }

  // Correct a wrong (mis-transcribed) plate in the sheet — and teach the
  // learners so the same mistake auto-corrects next time. The sheet stays
  // un-deletable; only the plate value can be fixed.
  async function applyFieldEdit(id: string) {
    const entry = fieldEntries.find((e) => e.id === id);
    const trimmed = editFieldValue.trim();
    setEditingFieldId(null);
    if (!entry || !trimmed || trimmed === entry.plate) return;

    // التعلّم التلقائي الحي متوقّف — التعديل مابيغذّيش خرايط التصحيح المحلية تاني.
    await editFieldEntry(id, { plate: trimmed });
  }

  /**
   * أي تعديل على سجل تشييك (لوحة / نوع / ملاحظات) بيتحفظ **على طول** في قاعدة
   * الجهاز — مش في الذاكرة بس. كده التعديل بيفضل قدام السيارة في التصدير
   * والمشاركة، وبيطلع في نتيجة الفرز بعد كده (الفرز بيبني شيت السجلات من
   * السجلات المحفوظة وبينشر `row` كله).
   */
  async function editFieldEntry(id: string, edit: EntryEdit) {
    const entry = fieldEntries.find((e) => e.id === id);
    if (!entry) return;
    const updated = applyEntryEdit(entry, edit);
    if (updated === entry) return;
    setFieldEntries((prev) => prev.map((e) => (e.id === id ? updated : e)));
    await saveRecord(updated);
  }

  /**
   * تعديل اتعمل على صف لسه ظاهر في قائمة الصوت/الكاميرا **بعد** ما اتصدّر —
   * لازم يوصل للسجل المحفوظ كمان، وإلا التعديل يفضل في الذاكرة ويضيع.
   * (قبل التصدير مافيش سجل محفوظ، والتصدير بياخد آخر حالة للصف أصلاً.)
   */
  async function editExportedEntry(srcId: string, edit: EntryEdit) {
    const entry = fieldEntries.find((e) => e.srcId === srcId);
    if (entry) await editFieldEntry(entry.id, edit);
  }

  // ── «إظهار اللوحات»: نافذة تعديل/حذف بتأكيد حفظ ──────────────────────────
  function openPlatesEditor() {
    // نسخة عميقة من الصفوف (نسخ row كمان) عشان التعديل يفضل معزول لحد الحفظ.
    setDraftFieldEntries(tabEntries.map((e) => ({ ...e, row: { ...e.row } })));
    setPeShown(PAGE_STEP);   // نبدأ من أول دفعة كل مرة تتفتح النافذة
    // كل الأعمدة المتاحة تظهر افتراضياً، والبحث يبدأ فاضي.
    const dyn = checkTable?.headers.filter((h) => h !== checkPlateCol && selectedCheckCols.has(h)) ?? [];
    setPeCols(new Set(dyn));
    setPeSearch("");
    setPeSel(new Set());
    setPeDay("");
    peBaseIdsRef.current = new Set(tabEntries.map((e) => e.id));
    setPlatesEditorOpen(true);
  }
  function peUpdatePlate(id: string, value: string) {
    const norm = value.toUpperCase().split("").map((c) => EN_TO_AR[c] ?? c).join("");
    setDraftFieldEntries((prev) => prev.map((e) => (e.id === id ? { ...e, plate: norm } : e)));
  }
  function peUpdateField(id: string, col: string, value: string) {
    setDraftFieldEntries((prev) => prev.map((e) => (e.id === id ? { ...e, row: { ...e.row, [col]: value } } : e)));
  }
  function peDeleteEntry(id: string) {
    setDraftFieldEntries((prev) => prev.filter((e) => e.id !== id));
    setPeSel((s) => (s.has(id) ? toggleSel(s, id) : s));
  }
  /**
   * 🗓️ اختار يوم ⇒ لوحاته بس قدامه و**كلها متحددة** (يشيل العلامة من اللي مش عايز يمسحه).
   * «كل الأيام» ⇒ القايمة كلها ومن غير تحديد.
   */
  function peChooseDay(key: string) {
    setPeDay(key);
    setPeShown(PAGE_STEP);
    const cat = fieldCategoryOnly(draftFieldEntries, fieldFilter as FieldFilter, isWantedEntry);
    setPeSel(key ? new Set(entriesOfDay(cat, key).map((e) => e.id)) : new Set());
  }
  /** 🗑️ المتحدد يتشال من **المسوّدة** — المسح الفعلي مع «احفظ التعديلات» بالتأكيد زي اللوحة الواحدة. */
  function peDeleteSelected() {
    if (peSel.size === 0) return;
    const dayEmptied = !!peDayEff && peEntries.every((e) => peSel.has(e.id));
    setDraftFieldEntries((prev) => withoutSelected(prev, peSel));
    setPeSel(new Set());
    if (dayEmptied) setPeDay("");   // اليوم اتمسح كله ⇒ نرجع لكل الأيام بدل قايمة فاضية
  }
  // في تغييرات لسه ماتحفظتش؟ (حذف صف، أو تعديل لوحة/خانة)
  const platesEditorDirty = useMemo(() => {
    if (!platesEditorOpen) return false;   // مقفولة ⇒ مفيش مقارنة لكل السجلات مع كل لوحة جديدة (مراجعة ٨ أكتوبر)
    // 🛡️ المقارنة مع اللقطة اللي اتفتح عليها المحرّر — اللي وصل بعدها (تصدير تلقائي/استرجاع) مش «تعديل»
    const base = fieldEntries.filter((e) => peBaseIdsRef.current.has(e.id));
    if (draftFieldEntries.length !== base.length) return true;
    const byId = new Map(base.map((e) => [e.id, e]));
    for (const d of draftFieldEntries) {
      const o = byId.get(d.id);
      if (!o) return true;
      if (d.plate !== o.plate) return true;
      const keys = new Set([...Object.keys(d.row), ...Object.keys(o.row)]);
      for (const k of keys) if ((d.row[k] ?? "") !== (o.row[k] ?? "")) return true;
    }
    return false;
  }, [platesEditorOpen, draftFieldEntries, fieldEntries]);
  /** 🛡️ كام لوحة الحفظ هيمسحها — نفس حساب `savePlatesEditor` بالظبط. */
  const peRemovedN = useMemo(
    () => (platesEditorOpen ? editorDeleteIds(fieldEntries, draftFieldEntries, peBaseIdsRef.current).length : 0),
    [platesEditorOpen, fieldEntries, draftFieldEntries],
  );

  async function savePlatesEditor() {
    /**
     * 🛡️ اللي اتشال من المسوّدة بس — مش اللي وصل والنافذة مفتوحة، ومن غير توسيع لنسخة مكررة المندوب سابها
     * (المحرّر بيعرض كل نسخة لوحدها) — `editorDeleteIds`. للكل من ٨ أكتوبر ٢٠٢٦.
     */
    const removedIds = editorDeleteIds(fieldEntries, draftFieldEntries, peBaseIdsRef.current);
    // تأكيد قبل تطبيق التعديل على شيت السجلات (بما فيه الحذف).
    const delMsg = removedIds.length > 0 ? ` (هيتمسح ${removedIds.length} لوحة)` : "";
    if (!window.confirm(`هيتم تطبيق التعديلات على شيت السجلات${delMsg}. موافق؟`)) return;
    await deleteFieldCheckEntries(removedIds);
    const byId = new Map(fieldEntries.map((e) => [e.id, e]));
    for (const d of draftFieldEntries) {
      const o = byId.get(d.id);
      const changed = !o || d.plate !== o.plate || JSON.stringify(d.row) !== JSON.stringify(o.row);
      // synced=false على المعدّل عشان المزامنة التدريجية ترفعه تاني.
      if (changed && d.plate.trim()) await saveRecord({ ...d, synced: false });
    }
    setFieldEntries(await getAllFieldCheckEntries(agentIdRef.current ?? undefined).catch(() => []));
    // المسح **والتعديل** الاتنين لازم يوصلوا السيرفر. التعديل كان بيتحفظ محلياً
    // بس (synced=false) ويستنى زر المزامنة — فلو المندوب قفل البرنامج، الاسترجاع
    // بعدين كان بيلاقي القيمة القديمة على السيرفر. (الاسترجاع بقى بيحمي المعلّق
    // كمان، فده بيخلّي السيرفر متطابق على طول مش بس محمي.)
    const uid = agentIdRef.current;
    if (uid) {
      if (removedIds.length > 0) void pushFieldCheckDeletes(uid).catch(() => {});
      uploadSoon();   // ☁️ نفس الرفع على دفعات (كان طلب لكل سجل)
    }
    setPlatesEditorOpen(false);
  }

  function buildFieldRows() {
    // النوع والملاحظات ليهم أعمدة خاصة تحت — نستبعدهم عشان مايتكرروش
    const dynCols = checkTable?.headers.filter((h) => h !== checkPlateCol && selectedCheckCols.has(h) && h !== TYPE_KEY && !/ملاح/.test(h)) ?? [];
    /**
     * 📤 (المالك ٢٤ نوفمبر ٢٠٢٦: «لما يشارك داتا السجلات الشيت مش بيبقي فيه اسم الشارع … عايز يبقي فيه كل البيانات») —
     * «اسم الشارع» · «اسم المسجّل» · بيانات العربية من Voice PRO · مطلوبة · دقة الموقع: اللي ليه قيمة في سجل واحد على الأقل
     * (`lib/recordsShareColumns.ts`). مشاركة · فتح الشيت · التصدير — التلاتة من هنا.
     */
    const ownCols = ownRecordColumns(tabEntries, dynCols);
    return tabEntries.map((e) => {
      const obj: Record<string, unknown> = { "رقم اللوحة": e.plate };
      obj["النوع"] = typeToCode(entryType(e)) || entryType(e);
      // ملاحظات المندوب — لازم تطلع في التصدير والمشاركة زي ما هي قدام السيارة
      obj[NOTES_KEY] = entryNotes(e);
      if (recTab === "mjdata") obj["اسم الحي"] = mujammaaDistrictOf(e.row);
      // الحي لكل سجل من مصدره — من غير تابات «الكل» فيه سجلات المجمّع كمان (حيّها في «اسم الحي»)
      else obj["الحي-الشارع"] = recordDistrictOf(e);
      for (const k of ownCols) obj[k] = String(e.row?.[k] ?? "");
      for (const h of dynCols) obj[h] = e.row[h] ?? "";
      obj["الحالة"] = e.method;
      obj["GPS"] = e.mapsLink ?? "";
      obj["التاريخ"] = formatDate(e.checkedAt);
      return obj;
    });
  }

  /**
   * 📋 شيت السجلات **منسّق** (المالك ٢٤ نوفمبر ٢٠٢٦: «اتأكد ان الشيت اللي بيتشارك مرتب والخط فيه بولد وظاهر والشيت بيفتح
   * والاعمدة بتظهر من اليمين لليسار») — نفس شيت نتيجة الفرز: بولد، حدود، العناوين ثابتة فوق، عرض على قد الكلام، من اليمين
   * لليسار. الموبايل ماقدرش ⇒ إكسيل عادي ⇒ CSV (`buildSortBlobBestEffort`). مشاركة · فتح الشيت · تصدير.
   */
  async function buildFieldSheet(rows: Record<string, unknown>[]): Promise<{ blob: Blob; ext: "xlsx" | "csv" }> {
    return buildSortBlobBestEffort(rows, "التشييك الميداني", rows.map(() => null));
  }

  async function exportFieldExcel() {
    const { blob, ext } = await buildFieldSheet(buildFieldRows());
    try {
      await openExcelBlob(blob, `التشييك-الميداني-${Date.now()}.${ext}`);
    } catch (err: any) {
      alert(err?.message ?? "تعذّر فتح الملف");
    }
  }

  // بناء الشيت + المشاركة شغل تقيل. من غير مؤشّر، المندوب بيفتكر البرنامج
  // متجمّد ويدوس تاني. runShare بيعلّم الزر «جاري التجهيز» **ويسيب الواجهة
  // ترسمه** قبل ما الشغل التقيل يبدأ، ويمنع الضغط المتكرر.
  async function runShare(key: string, fn: () => Promise<void>) {
    if (shareBusy) return;
    setShareBusy(key);
    await new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    try { await fn(); }
    catch (err) { alert((err as { message?: string })?.message ?? "تعذّرت المشاركة"); }
    finally { setShareBusy(null); }
  }

  async function shareFieldExcel() {
    await runShare("field", async () => {
      const { blob, ext } = await buildFieldSheet(shareNoLocation ? withoutLocation(buildFieldRows()) : buildFieldRows());
      await shareExcelBlob(blob, `التشييك-الميداني.${ext}`, "التشييك الميداني");
    });
  }

  // ── Camera ────────────────────────────────────────────────────────────────
  function resizeImageForOCR(dataUrl: string): Promise<string> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const MAX = 1280;
        let { width, height } = img;
        if (width > MAX || height > MAX) {
          if (width > height) { height = Math.round((height * MAX) / width); width = MAX; }
          else { width = Math.round((width * MAX) / height); height = MAX; }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d")!.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  // Open live camera viewfinder; fall back to file input if getUserMedia unavailable.
  // نفرض الكاميرا الخلفية: {exact:"environment"} بيلزم الجهاز يفتح الخلفية (بعض
  // الأجهزة بتتجاهل النص العادي "environment" وبتفتح الأمامية). لو الجهاز مافيهوش
  // كاميرا خلفية (زي الديسكتوب) بنرجّع للتفضيل العادي ثم لمُدخل الملف.
  async function openLiveCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraInputRef.current?.click();
      return;
    }
    const dims = { width: { ideal: 1280 }, height: { ideal: 720 } };
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { exact: "environment" }, ...dims },
      });
      setLiveStream(stream);
    } catch {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", ...dims },
        });
        setLiveStream(stream);
      } catch {
        cameraInputRef.current?.click();
      }
    }
  }

  function closeLiveCamera() {
    liveStream?.getTracks().forEach((t) => t.stop());
    setLiveStream(null);
  }

  // Capture the frame cropped to the plate zone (center 90% × 42%) and run OCR
  async function captureFromLive() {
    const video = videoRef.current;
    if (!video || !liveStream) return;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const sx = Math.round(0.05 * vw);
    const sy = Math.round(0.29 * vh);
    const sw = Math.round(0.90 * vw);
    const sh = Math.round(0.42 * vh);
    const canvas = document.createElement("canvas");
    canvas.width = sw; canvas.height = sh;
    canvas.getContext("2d")!.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    closeLiveCamera();
    await runOCR(dataUrl);
  }

  // File-input fallback: read file and run OCR directly (no crop step)
  function handleCameraCapture(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => runOCR(reader.result as string);
    reader.readAsDataURL(file);
  }

  function handleChassisCapture(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => runOCR(reader.result as string, "chassis");
    reader.readAsDataURL(file);
  }

  // كل ما نتيجة شاصي تظهر (كاميرا/رفع/يدوي): صفّر خانات اللوحة، خُد GPS + تاريخ
  // تلقائي، واملأ اسم المنطقة من العنوان، وصفّر الإنذار لو مطلوب.
  function onChassisResult(vin: string, match: ChassisMatch) {
    setCameraChassisResult({ vin, match });
    setChVehicleType("");
    setChNotes("");
    setChRegion("");
    setChSaved(false);
    setChLastSavedId(null);
    setChLocEditing(false);
    setChLocInput("");
    setChLocLink(null);
    setChDate(new Date().toISOString());
    void getCurrentGps().then((g) => {
      setCameraGps(g);
      if (g) regionTextFor(g.lat, g.lng).then((t) => { if (t) setChRegion(t); }).catch(() => {});
    });
    if (match.found) {
      fireWantedAlert({ plate: vin, matchType: match.matchType === "exact" ? "exact" : "fuzzy", similarity: match.similarity, info: match.row ? chassisRowToInfo(match.row) : [] });
    }
  }

  // تطبيق تعديل الموقع (زر «حفظ» أو Enter): يحوّل lat,lng لإحداثيات، أو يخزّن
  // الرابط المختصر زي ما هو كموقع للسيارة، ويقفل وضع التعديل.
  function applyChassisLocation() {
    const v = chLocInput.trim();
    const c = gpsCellCoords(v);
    if (c) { setCameraGps({ lat: c.lat, lng: c.lng }); setChLocLink(null); }
    else if (/^https?:\/\//i.test(v)) { setChLocLink(v); }
    setChLocEditing(false);
  }

  // حفظ سجل الشاصي في شيت رقم الشاص المنفصل (localStorage).
  async function saveChassisRecord() {
    const cr = cameraChassisResult;
    if (!cr) return;
    const gps = cameraGps ?? (await getCurrentGps());
    const rec: ChassisRecord = {
      id: `ch-${Date.now()}-${Math.floor(performance.now() * 1000) % 100000}`,
      chassis: cr.vin,
      vehicleType: chVehicleType.trim() || undefined,
      notes: chNotes.trim() || undefined,
      region: chRegion.trim() || undefined,
      row: cr.match.row,
      found: cr.match.found,
      lat: chLocLink ? undefined : gps?.lat,
      lng: chLocLink ? undefined : gps?.lng,
      mapsLink: chLocLink || (gps ? toMapsLink(gps.lat, gps.lng) : undefined),
      checkedAt: chDate || new Date().toISOString(),
    };
    setChassisRecords(addChassisRecord(rec));
    setChSaved(true);
    setChLastSavedId(rec.id);
    void pushOneChassis(agentIdRef.current, rec); // رفع الجديد للسيرفر على طول
  }

  // مشاركة شيت رقم الشاص كنص على واتساب.
  function shareChassisWhatsApp() {
    const recs = getChassisRecords();
    if (!recs.length) { alert("مفيش سجلات شاصي بعد."); return; }
    const text = `*شيت رقم الشاص (${recs.length})*\n\n` + recs.map((r, i) => {
      const lines = [`${i + 1}. الشاص: ${r.chassis}`, `الحالة: ${r.found ? "مطلوب" : "غير مطلوب"}`];
      if (r.vehicleType) lines.push(`النوع: ${r.vehicleType}`);
      if (r.notes) lines.push(`ملاحظات: ${r.notes}`);
      if (r.region) lines.push(`المنطقة: ${r.region}`);
      if (r.mapsLink) lines.push(`📍 الموقع: ${r.mapsLink}`);
      return lines.join("\n");
    }).join("\n\n──────────\n\n");
    void shareTextViaChooser(text);
  }

  // 📊 مشاركة شيت رقم الشاص إكسيل — الشاص أول عمود (مكان «رقم اللوحة») وبعده النوع/الحي/ملاحظات/GPS/التاريخ.
  // من غير الأعمدة الفاضية، والخط البولد الكبير + كل شاص متكرر بلون (نفس إكسيل الفرز)، والاسم بوقت المشاركة.
  async function shareChassisExcel() {
    const recs = getChassisRecords();
    if (!recs.length) { alert("مفيش سجلات شاصي بعد."); return; }
    await runShare("chassis", async () => {
      const { rows, rowColors } = chassisSheetRows(recs, formatDate);
      const { blob, ext } = await buildSortBlobBestEffort(rows, "شيت رقم الشاص", rowColors);
      await shareExcelBlob(blob, chassisShareName(new Date(), ext), "ملف الشاص", { keepName: true });
    });
  }

  // Read the VIN/chassis from a (resized) image and check it against the
  // chassis column of the loaded check file — the شاص counterpart of the plate OCR.
  async function processChassis(resized: string) {
    let vin: string | null = null;
    let debugLine = "";
    try {
      const base64 = resized.split(",")[1];
      let groqKey = "";
      try { groqKey = localStorage.getItem("ph:registration:groqApiKey") || ""; } catch { /* storage off */ }
      const apiRes = await fetch("/api/read-plate", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({ image: base64, mediaType: "image/jpeg", apiKey: groqKey.trim(), mode: "chassis" }),
      });
      const json = await apiRes.json().catch(() => null);
      if (apiRes.ok && json?.chassis) { vin = String(json.chassis); debugLine = `[VIN] ${vin}`; }
      else { debugLine = ocrFailureHint(json, apiRes.status); }
    } catch (err) {
      debugLine = `شبكة: ${err instanceof Error ? err.message : String(err)}`.slice(0, 100);
    }
    setCameraRawText(debugLine || null);
    setCameraInputPlate(vin ?? "");
    if (vin) {
      onChassisResult(vin, matchChassis(vin, chassisIndex));
    } else {
      setCameraError("لم يُتعرَّف على رقم الشاصي — صحّح أدناه يدوياً");
    }
  }

  // Run OCR on a dataUrl (plate by default, or VIN when kind==="chassis")
  async function runOCR(dataUrl: string, kind: "plate" | "chassis" = "plate") {
    setCameraImage(dataUrl);
    setCameraLoading(true);
    setCameraError(null);
    setCameraResult(null);
    setCameraChassisResult(null);
    setCameraRawText(null);
    setCameraGps(null);
    try {
      const resized = await resizeImageForOCR(dataUrl);
      if (kind === "chassis") { await processChassis(resized); return; }
      let plate: string | null = null;
      let debugLine = "";

      // ── Try 1: Groq API ────────────────────────────────────────────────────
      try {
        const base64 = resized.split(",")[1];
        // Agent's own Groq key (same one entered on the registration page,
        // shared via localStorage) so camera usage bills to their account,
        // not a shared one. Empty → server falls back / on-device TextDetector.
        let groqKey = "";
        try { groqKey = localStorage.getItem("ph:registration:groqApiKey") || ""; } catch { /* storage off */ }
        const apiRes = await fetch("/api/read-plate", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(await authHeader()) },
          body: JSON.stringify({ image: base64, mediaType: "image/jpeg", apiKey: groqKey.trim() }),
        });
        const json = await apiRes.json().catch(() => null);
        if (apiRes.ok && json?.plate) {
          plate = json.plate as string;
          debugLine = `[Claude] ${plate}`;
        } else {
          debugLine = ocrFailureHint(json, apiRes.status);
          console.warn("OCR error:", debugLine);
        }
      } catch (err) {
        debugLine = `شبكة: ${err instanceof Error ? err.message : String(err)}`.slice(0, 100);
      }

      // ── Try 2: native TextDetector (Chrome/Android ML Kit) ────────────────
      if (!plate && typeof window !== "undefined" && "TextDetector" in window) {
        try {
          const imgEl = document.createElement("img");
          await new Promise<void>((res, rej) => { imgEl.onload = () => res(); imgEl.onerror = () => rej(new Error("img")); imgEl.src = resized; });
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const detector = new (window as any).TextDetector();
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const blocks: Array<{ rawValue: string }> = await detector.detect(imgEl);
          if (blocks.length > 0) {
            const combined = blocks.map((b) => b.rawValue).join(" ").trim();
            for (const b of blocks) {
              plate = extractPlateFromOcrText(b.rawValue);
              if (plate) break;
            }
            if (!plate) plate = extractPlateFromOcrText(combined);
            if (plate) debugLine = `[ML Kit] ${plate}`;
          }
        } catch { /* TextDetector not available */ }
      }

      setCameraRawText(debugLine || null);
      const displayPlate = plate ? (bankPlateToArabic(plate) || plate) : null;
      setCameraInputPlate(displayPlate ?? "");
      if (displayPlate) {
        const result = searchInCheck(displayPlate);
        setCameraResult(result);
        // تُسجّل كل صورة اتصوّرت في قائمة الكاميرا تحت — مطلوبة أو مش مطلوبة —
        // مع موقعها، وتتصدّر بعدين لشيت السجلات. (searchInCheck بيطلّع التنبيه
        // لوحده لو مطلوبة.)
        if (result) {
          saveHitWithGps(result);
          void getCurrentGps().then(setCameraGps); // GPS of where the photo was taken
        }
      } else {
        setCameraError("لم يُتعرَّف على نمط لوحة — صحّح أدناه يدوياً");
      }
    } catch {
      setCameraError("خطأ في قراءة الصورة — جرّب مرة أخرى");
    } finally {
      setCameraLoading(false);
      // تصفير قيمة الخانات عشان اختيار نفس الصورة تاني (بعد المسح) يشتغل.
      if (cameraInputRef.current) cameraInputRef.current.value = "";
      if (galleryInputRef.current) galleryInputRef.current.value = "";
      if (chassisCamInputRef.current) chassisCamInputRef.current.value = "";
      if (chassisGalInputRef.current) chassisGalInputRef.current.value = "";
    }
  }

  function resetCamera() {
    closeLiveCamera();
    if (cameraInputRef.current) cameraInputRef.current.value = "";
    if (galleryInputRef.current) galleryInputRef.current.value = "";
    if (chassisCamInputRef.current) chassisCamInputRef.current.value = "";
    if (chassisGalInputRef.current) chassisGalInputRef.current.value = "";
    setCameraImage(null);
    setCameraResult(null);
    setCameraChassisResult(null);
    setChSaved(false);
    setChLastSavedId(null);
    setChLocEditing(false);
    setChLocInput("");
    setChLocLink(null);
    setCameraError(null);
    setCameraRawText(null);
    setCameraInputPlate("");
    setCameraGps(null);
  }

  // ── PTT ───────────────────────────────────────────────────────────────────
  // addResult: parse one utterance and append to results list
  function addPttResult(utterance: string) {
    if (pttPausedRef.current) return; // إيقاف مؤقت — نتجاهل أي كلام لحد ما يكمّل
    logRawTranscript(utterance); // ديبج الأدمن — النص الخام قبل أي تحليل
    // Pull the vehicle type (ونيت/فان/مصدومة/…) out FIRST so it lands in its
    // own column and isn't misread as plate letters.
    const { vehicleType, rest } = extractVehicleType(utterance);

    // أول محاولة: ترجمة حرف حرف بالنطق المصري ("دال حه ره واحد اتنين...")
    const egyptianMapped = mapEgyptianSpeech(rest);
    const egyptianNorm   = normalizePlate(bankPlateToArabic(egyptianMapped));
    const letterPart     = egyptianNorm.replace(/[0-9]/g, "");
    const hasDigits      = /[0-9]/.test(egyptianNorm);
    // لوحة سعودية صحيحة: 1-3 حروف + أرقام — لو أكثر من 3 حروف يعني كلمات ما اتحولتش
    const isPlausiblePlate = hasDigits && letterPart.length >= 1 && letterPart.length <= 3;

    const rawPlate = isPlausiblePlate
      ? egyptianMapped
      : (parsePlateFromTranscript(rest).plate || "");

    if (!rawPlate) return;
    addOnePttRow(rawPlate, vehicleType);
  }

  // يضيف صف لوحة واحدة للقائمة: تصحيح متعلَّم → تشييك ضد الملف → صفّ + تنبيه لو
  // مطلوبة. مشترك بين المحرك المحلي (لوحة لكل نتيجة) ومسار Whisper (كل لوحة
  // بيطلّعها sessionParser من المقطع). idx بيميّز الـ id لو أكتر من لوحة اتضافت
  // في نفس الملّي ثانية.
  function addOnePttRow(
    rawPlate: string, vehicleType?: string, idx = 0, uncertain?: boolean,
    // من أنهي سجل في أنهي رسالة. الافتراضي = سجل وحيد بلا ترحيل، وده بالظبط
    // حالة المحرك المحلي (لوحة واحدة لكل نتيجة) ⇒ سلوكه بالحرف زي ما هو.
    emit: { index: number; count: number; fromCarry: boolean } = { index: 0, count: 1, fromCarry: false },
    // عدد النوافذ المتّفقة من الإجماع (VoiceX فقط): ≥٢ = مؤكّدة، ١ = مفردة. undefined
    // لكل المصادر التانية (يدوي/كاميرا/Whisper/ديبجرام) ⇒ حارس التوأم يتخطّاها تماماً.
    mult?: number,
    // ثقة القراءة (٠..١) و**زمن النطق** (مركز نافذة الصوت) — VoiceX فقط.
    // الاتنين بيستخدمهم حارس التوأم في حالة «الاتنين مفردين» بس (شوف تحت).
    conf?: number,
    tMs?: number,
  ) {
    if (pttPausedRef.current) return; // إيقاف مؤقت — نتجاهل أي لوحة لحد ما يكمّل
    // التعلّم التلقائي الحي (blend/confusions) **متوقّف** — كان بيلوّث النتايج
    // بتصحيحات غير مُدقّقة (أخطاء غريبة زي «الا5121»). التفريغ دلوقتي = Deepgram +
    // الكلمات المفتاحية بس؛ التحسين الحقيقي هيبقى من الموديل المدرّب على داتا موثوقة.
    const norm = normalizePlate(bankPlateToArabic(rawPlate));
    const corrected = norm;

    // فلتر صارم — لوحات بس (٣ حروف + ٤ أرقام). أي كلام بعيد عن شكل اللوحة يتسمع
    // ويتجاهل (ما يتفرّغش). شبكة أمان: القريب جداً من اللوحة (٢-٣ حروف + ٣-٤ أرقام)
    // بيظهر بعلامة «راجع» عشان لوحة حقيقية اتسمعت ناقصة ما تفوتش.
    const cLetters = corrected.replace(/[0-9٠-٩]/g, "");
    const cDigits = corrected.replace(/[^0-9٠-٩]/g, "");
    if (cLetters.length < 2 || cLetters.length > 3 || cDigits.length < 3 || cDigits.length > 4) return;
    // حارس التكرار + ترقية التأكيد (زي المعمل seenRef + DEDUPE_MS):
    //   • < ٢ث   = نفس النطق اتفرّغ مرتين (ديبجرام بيبعت النهائي مرتين) → تجاهل بلا ترقية.
    //   • ٢ث–٦ث  = إعادة نطق فعلية لنفس اللوحة → **نرقّي الصف الموجود لـ«مؤكّد»** (نشيل
    //             «راجع») بدل ما نكرّر صف. اللوحات فريدة لكل سيارة، فنفس اللوحة تاني =
    //             نفس السيارة اتأكدت. ده اللي بيخلّي المندوب لما يكرّر اللوحة تتحوّل خضرا.
    const nowMs = Date.now();
    const seen = seenPttRef.current;
    const already = seen.get(norm);
    if (already && nowMs - already.at < 6000) {
      const dt = nowMs - already.at;
      already.at = nowMs;
      if (dt >= 2000) {
        setPttRows((prev) => prev.map((r) =>
          r.id === already.id && r.needsReview ? { ...r, needsReview: false } : r));
      }
      return;
    }
    // ── حارس التوأم — VoiceX فقط (mult معرَّف) ────────────────────────────────────
    // كل قواعد القرار في `lib/twinGuard.ts` (نقية + مغطّاة باختبارات). الصفحة
    // بتلفّ على اللوحات الأخيرة وتنفّذ القرار بس — مافيش منطق قرار هنا.
    // ⚠️ **اللوحة المطلوبة بتطابق تام مابتتبلعش أبداً.**
    // الحارس ده بيشتغل *قبل* ما نبص في ملف التشييك، فكان ممكن يرمي قراءة
    // لعربية **مطلوبة فعلاً** لمجرد إنها بترقم واحد من لوحة قريبة اتقالت
    // قبلها بثواني (أبج١٢٣٤ ثم أبج١٢٣٥ — أسطول واقف جنب بعض). النتيجة: لا
    // صفّارة ولا صف، والمندوب يعدّي على العربية وهو مش عارف. فبنسأل الفهرس
    // الأول (O(1))، ولو اللوحة في ملف التشييك بتطابق تام بنعدّي الحارس.
    const wantedExact = checkIndex.has(normalizePlate(bankPlateToArabic(corrected)));
    if (mult !== undefined && !wantedExact) {
      for (const [k, v] of seen) {
        if (v.mult === undefined || nowMs - v.at > 6000) continue;
        // 🔴 **صف لوحة مطلوبة عمره ما يتمسح.**
        // الإعفاء فوق (`wantedExact`) بيحمي اللوحة **الواردة** بس — والتوأم
        // **الموجود** مكانش بيتشيّك على الفهرس خالص. يعني صف مطلوبة بتطابق
        // تام (صفّارته ضربت · `group_finds` اتكتب · الإشعار راح لكل الفريق)
        // كان ممكن يتمسح بقراءة ترفرف **غير مطلوبة** ثقتها أعلى — فالفريق
        // كله اتبلّغ والمندوب مايلاقيش صف يصدّره، **بلا أي مسار تراجع**.
        // المفتاح `k` هو نفس تطبيع `searchInCheck` فالمقارنة مباشرة.
        if (checkIndex.has(k)) continue;
        // 🔴 وصف **اتصدّر** خلاص عمره ما يتمسح: الصف بيروح من الصفحة بينما
        // `fc-ptt-<id>` بيفضل في شيت السجلات للأبد بلا صف يقابله.
        if (pttExportedIdsRef.current.has(v.id)) continue;
        if (!areTwins(
          { letters: cLetters, digits: cDigits },
          { letters: v.letters ?? "", digits: v.digits ?? "" },
        )) continue;
        const decision = twinGuardDecision(
          { letters: cLetters, digits: cDigits, mult, conf, tMs },
          { letters: v.letters ?? "", digits: v.digits ?? "", mult: v.mult, conf: v.conf, tMs: v.tMs },
        );
        if (decision === "none") break;
        if (decision === "drop-incoming") return;
        // "drop-twin" — امسح صف التوأم الموجود (والحالات المعلّقة عليه) وكمّل.
        pttRowIdsRef.current.delete(v.id);
        seen.delete(k);
        setPttRows((prev) => prev.filter((r) => r.id !== v.id));
        setPttExportedIds((s) => { if (!s.has(v.id)) return s; const n = new Set(s); n.delete(v.id); return n; });
        setPttAlert((a) => (a?.id === v.id ? null : a));
        setPttSel((s) => { if (!s.has(v.id)) return s; const n = new Set(s); n.delete(v.id); return n; });
        break;
      }
    }
    const isComplete = cLetters.length === 3 && cDigits.length === 4 && !plateNeedsReview(corrected);

    const result = searchInCheck(corrected);
    if (!result) return; // no check file loaded

    // Every spoken plate becomes a compact row (found or not), tagged with the
    // current location name; `originalPlate` keeps the pre-correction value so
    // a later edit can teach the learners. GPS is captured in the background.
    const id = `${Date.now()}-${Math.floor(performance.now() * 1000) % 100000}-${idx}`;
    const row: PttRow = {
      id,
      plate: result.plate,
      originalPlate: norm,
      found: result.found,
      matchType: result.matchType,
      similarity: result.similarity,
      // ختم اسم الشارع وقت الإنشاء (مش وقت العرض) — اللوحات القديمة تفضل
      // بالاسم القديم لما المندوب يغيّره وهو ماشي لشارع تاني.
      row: withStreetName(result.row ?? {}, streetRef.current),
      vehicleType,
      needsReview: !isComplete || !!uncertain, // مش كاملة (٣+٤) أو المحلّل شكّك (رقم ناقص اتحشى صفر) → «راجع»
      checkedAt: new Date().toISOString(),
      // توقيت + ثقة من آخر نتيجة نهائية (Deepgram) — لجمع التدريب فقط (لو المفتاح شغّال).
      sessionId: pttSessionIdRef.current || undefined,
      startMs: curTimingRef.current?.startMs,
      endMs: curTimingRef.current?.endMs,
      wordConfidenceOk: curTimingRef.current?.confOk ?? false,
    };
    // ترتيب الصف في الجلسة — الكارت بيتكتب للأحدث بس (`canJudgeWriteAlert`).
    const seq = ++pttSeqRef.current;
    pttRowSeqRef.current.set(id, seq);
    // الصف بقى «موجود» من دلوقتي — قبل أي إعادة رسم، فرد سريع مايتحسبش لصف ممسوح.
    pttRowIdsRef.current.add(id);
    // سجّل اللوحة عشان أي إعادة نطق ليها خلال ٦ث ترقّي الصف ده بدل ما تكرّره.
    seen.set(norm, { id, at: nowMs, mult, digits: cDigits, letters: cLetters, conf, tMs });
    for (const [k, v] of seen) if (nowMs - v.at > 24000) seen.delete(k); // تنضيف قيود قديمة
    setPttRows((prev) => [row, ...prev]);
    // A matched (wanted) plate — exact OR suspected — pops the big alert.
    if (result.found) setPttAlert(row);
    void fetchGpsForPttRow(id);

    // ── الرأي التاني (طيّار المالك) — **آخر حاجة**، بعد ما الصف اترسم وإنذاره
    //    طلع. الاستدعاء `void` بلا انتظار، فمافيش أي ملي ثانية تأخير على الواجهة.
    //    التوقيت بيتصوّر **دلوقتي** لأن أول نتيجة نهائية جديدة بتكتب فوق
    //    judgeTimingRef قبل ما الرد يوصل.
    // الطيّار (رأي تانٍ مبني على توقيت ديبجرام) — للمالك-localStorage بس. مستخدم
    // VoiceX بياخد محرك مستقل (startVoicexPtt) فمش محتاج الطيّار — وإلا هيبعت مرتين.
    if (judgeArmedRef.current && judgeSourceRef.current !== "voicex") {
      const t = judgeTimingRef.current;
      void requestSecondOpinion(row, t ? { ...t } : null, judgePausedMsRef.current, seq, emit);
    }
  }

  /**
   * يطلب رأي موديلنا المدرَّب على نفس النبضة، ويدمجه بـ`fusePlate`، ويحدّث الصف
   * **في مكانه**. الدالة كلها اختيارية: أي خروج بدري = الصف يفضل زي ما هو
   * (Deepgram لوحده) + سطر في سجل القياس يقول ليه سكتنا.
   *
   * ─── قرار التقطيع: بادئة الجلسة + القصّ على السيرفر ──────────────────────────
   *  المشكلة: `pttAudioChunksRef` فيه أجزاء ٢٥٠ms من تيار webm/opus **واحد
   *  متصل**. الترويسة (EBML + Segment + Tracks) في **الجزء الأول بس**، فأي
   *  `new Blob(chunks.slice(i, j))` من الوسط **مش ملف يتفك** أصلاً.
   *  المشحون: نبعت `chunks[base .. آخر جزء فيه اللوحة]` (بادئة من ترويسة التيار
   *  الحالي) + `start`/`end` والخدمة هي اللي تقصّ بـffmpeg. **متحقَّق منه**:
   *  بادئة webm حي مقطوعة (بلا ذيل ولا Cues) بتتفك rc=0، والقصّ بيرجّع النافذة
   *  بالظبط (٣٫٥٠٠ث = ٥٦٠٠٠ عيّنة)، وتكلفة البحث **ثابتة** (٢٢٥ms عند -ss 0
   *  و٢٢٥ms عند -ss 580 على بادئة ٢٫٩٨ ميجا / ١٠ دقايق) لأن `-ss` **قبل** `-i`
   *  بيعدّي الحزم بلا فك ترميز.
   *  البدايل اللي اترفضت:
   *   • لزق الجزء صفر + أجزاء الوسط: صغير بس **غير متحقَّق منه** — الأجزاء مش
   *     مضمونة إنها متراصّة على حدود Cluster، والطوابع الزمنية مطلقة فالملف
   *     الناتج بيبقى فيه سكوت أول بطول startMs، والسكوت بيحرّك `mean_db` اللي
   *     بوابة الثقة بتقرا منه ⇒ ممكن يقلب قرار البوابة. مرفوض بلا قياس.
   *   • مسجّل تاني على نفس الـMediaStream: كان بيدّي ملفات مستقلة، بس بيضاعف
   *     ترميز opus على تليفون بيبث لايف، وحدود النبضة بنعرفها **بعد** is_final
   *     فالتقطيع بيقصّ لوحات. أي ضغط زيادة على المسار الحي مرفوض — هو الأساس.
   *   • APK جديد (تسجيل خام PCM من الأصل): مش محتاجينه — كل ده JS بيتنزّل من
   *     Vercel فوراً، والشرط كان «بلا إعادة بناء APK».
   *  السقف: لو البادئة > `JUDGE_MAX_PREFIX_BYTES` (٢ ميجا ≈ ٧ دقايق جلسة على
   *  المقيس ~٥ كيلو/ث) بنسكت ونسجّل `prefix_too_large` — أحسن من إننا نزنق نفس
   *  الرفع اللي بث Deepgram (الأساس) عايش عليه.
   *
   * ─── النافذة: نطق **آخر لوحة** متحقَّق منه، مش حدود الرسالة ──────────────────
   *  الدالة دي **مابتحسبش** النافذة: بتمرّر المكوّنات الخام (الكلمات + لوحة الصف +
   *  نهاية النبضة السابقة + لحظة الوصول + جيل التيار) لـ`planPlateWindow` جوّه
   *  `planJudgeSlice`. تطوّر القاعدة، وكله مقيس على صوت المالك:
   *   ١. لحظة الوصول → نافذة ٥٫٩ث فيها **لوحتين** في ٢٣ من ٢٥ (الوصول متأخّر ١ث).
   *   ٢. min(starts)…max(ends) + سقف ٣٤٠٠ مربوط على النهاية → ٦ من ٢٥ لسه فيها
   *      كلام الجار (١٠–٥٤٠ms)، والسقف كان بياكل من قدّام النطق كمان (لغاية
   *      ١٨٦٠ms، منها ٢١٠ms كلام حقيقي) لأنه مايعرفش يفرّق بين «لزق نبضتين»
   *      و«لوحة بوقفة جوّانية».
   *   ٣. نطق آخر لوحة من ذرّات `plateAtoms`، ومتحقَّق إنه يطبّع لنفس لوحة الصف
   *      بالظبط ⇒ ٠ من ٢٥ فيها كلام الجار، وولا ms من صوت الصف مقصوص. فشل
   *      التحقّق = سكوت `window_unproven`، مش نافذة على تخمين.
   *   ٤. **الحالي**: نفس (٣)، وإن فشل بنعيد **نفس** البناء والتحقّق على كلمات آخر
   *      `JUDGE_FINALS_HISTORY` نتيجة **موصولة** — عشان اللوحة اللي المالك قالها
   *      «حروف … سكتة … أرقام» (٩ من ٣٠ مقيسة، الوقفة توصل ٩٣٠ms) بيبقى نصّها في
   *      نتيجة والباقي في اللي بعدها. الحدود ساعتها بكلمات الجار نفسها + سقف
   *      ٤٢٧٠ms، وفوقه سكوت (`split_too_long`) — **مش** قصّ، لأن القصّ هنا بيرمي
   *      حروف اللوحة.
   *  واللي فضل من بوابة الإصدار: الصف اللي مش السجل الوحيد لرسالته أو نصّه اتلمّ
   *  من رسالتين **ممنوع** ياخد نافذة رسالة (احتياطي min/max أو ساعة الحقيقة) —
   *  نافذة مثبَتة أو سكوت. البوابة القديمة كانت بتسكّته أصلاً، والمقيس إنها كانت
   *  بتسكّت لوحات الموديل جابها **صح** (كهط٥٢٥١ · بدك١٥٨٨).
   */
  async function requestSecondOpinion(
    baseRow: PttRow,
    timing: JudgeTiming | null,
    pausedMs: number,
    /** ترتيب الصف في الجلسة — للحرس على كارت الإنذار. */
    seq: number,
    /** من أنهي سجل في أنهي رسالة طلع الصف — بيحدّد هل النافذة لازم تبقى مثبَتة. */
    emit: { index: number; count: number; fromCarry: boolean },
  ) {
    const rowId = baseRow.id;
    // اللوحة اللي الصف طلع بيها = `corrected` بالحرف (`row.plate = result.plate`،
    // و`result.plate` هو نفس النص اللي اندَه بيه `searchInCheck`).
    const dgPlateNorm = baseRow.plate;
    // هل الصفّارة اتشغّلت وقت النطق؟ `searchInCheck` غير الصامت بينادي
    // `fireWantedAlert` جوّاه لو لقى، و`row.found = result.found` — فدي بالظبط
    // «صفّارة واحدة اتشغّلت خلاص».
    const wasFound = baseRow.found;
    const mods = judgeModsRef.current;
    const owner = judgeOwnerIdRef.current;
    if (!judgeArmedRef.current || !mods || !owner) return;
    const t0 = Date.now();
    const sessionId = pttSessionIdRef.current;
    /** سطر «سكتنا وده السبب» — القياس لازم يبان فيه المسكوت زي المجاوب. */
    const logSkip = (why: string, extra: Record<string, unknown> = {}) => {
      setJudgeLast(why);                 // يبان فوراً في مربّع المالك
      // والعدّاد كمان: المسكوت بيتعدّ زي المجاوب، فجلسة صفر بتبان صفر.
      setJudgeCounts((c) => mods.log.bumpJudgeCounts(c, why, false));
      void mods.log.appendJudgeLog(mods.log.newJudgeLogRecord({
        id: rowId, agentId: owner, sessionId,
        dgPlate: dgPlateNorm, fusedPlate: dgPlateNorm,
        source: "skipped", reason: why, skipped: why,
        // حدود كلام النبضة زي ما Deepgram قالها (زمن ميديا) — للتحليل بعدين.
        startMs: timing?.wordStartMs ?? null, endMs: timing?.wordEndMs ?? null,
        ...extra,
      }));
    };
    // الطابور: لو السقف ملآن وفيه مكان، النبضة **تستنى** بدل ما تتضيّع. القرار
    // من نفس الدالة النقية اللي `planJudgeSlice` بينادّيها (فمستحيل يختلفوا)،
    // والدرين بيحصل أول ما سلوت يفضى (في `finally` تحت).
    if (mods.client.planJudgeAdmission({
      inflight: judgeInflightRef.current, queued: judgeQueueRef.current.length,
      maxInflight: JUDGE_MAX_INFLIGHT, maxQueue: JUDGE_MAX_QUEUE,
    }) === "queue") {
      judgeQueueRef.current.push({
        row: baseRow, timing, pausedMs, seq, emit,
        streamSeq: dgStreamSeqRef.current, sessionId,
      });
      return;
    }
    try {
      // الإعداد بيتقرا كل نبضة. VoiceX: العنوان من المؤشّر (بيتحدّث بـrealtime وقت
      // تدوير النفق). المالك: localStorage (لزق النفق/التوكن وسط الجلسة يشتغل فوراً).
      const cfg = judgeSourceRef.current === "voicex" ? voicexEndpointRef.current : readJudgeEndpoint();
      const all = pttAudioChunksRef.current;
      // كل قرارات السكوت + حساب النافذة في **دالة نقية واحدة** مغطّاة باختبار
      // (`planJudgeSlice`): نفس الأرقام بالحرف، بس كل سبب بقى قابل للوصول
      // والإثبات، والنافذة مضمون إنها محدودة (مافيش قصّة بلا ترويسة تيار، ولا
      // نافذة NaN بتتسجّل بسبب غلط، ولا بادئة أكبر من السقف).
      const plan = mods.client.planJudgeSlice({
        hasConfig: !!cfg,
        // مافيش نافذة جاهزة — المكوّنات الخام بس، والمخطِّط هو اللي يحسب.
        timing: null,
        // الكلمات + لوحة الصف = المسار المثبَت: نطق **آخر لوحة** متحقَّق إنه
        // لوحة الصف دي بالظبط. فشل التحقّق = سكوت `window_unproven`.
        words: timing?.words ?? null,
        // وتاريخ آخر نتايج نهائية: لو لوحة الصف مش في كلمات النتيجة الأخيرة
        // (اتقالت «حروف … سكتة … أرقام») المخطِّط يعيد نفس البناء والتحقّق على
        // الكلمات موصولة. فشل التحقّق = سكوت زي النهاردة بالحرف.
        finals: timing?.finals ?? null,
        expectPlateNorm: dgPlateNorm,
        prevWordEndMs: timing?.prevWordEndMs ?? null,
        // ومين أصدر الصف — رسالة بلوحتين أو لوحة اتلمّت من رسالتين = سكوت.
        emit,
        wordStartMs: timing?.wordStartMs ?? null,
        wordEndMs: timing?.wordEndMs ?? null,
        arrivalMs: timing?.arrivalMs ?? null,
        mediaElapsedMs: timing?.mediaElapsedMs ?? null,
        // `undefined` لما مافيش توقيت خالص — عشان السبب يطلع `no_timing` (السبب
        // الحقيقي) مش `stale_stream`. الأخير لـ**رسالة موجودة** من تيار قديم بس.
        streamFresh: timing?.streamFresh,
        audioDrops: timing?.audioDrops ?? 0,
        inflight: judgeInflightRef.current,
        queued: judgeQueueRef.current.length,
        chunkSizes: all.map((p) => p.size),
        base: judgeStreamBaseRef.current,
        pausedMs,
        maxInflight: JUDGE_MAX_INFLIGHT,
        maxQueue: JUDGE_MAX_QUEUE,
        chunkMs: JUDGE_CHUNK_MS,
      });
      if (plan.skip !== null || !cfg) {
        logSkip(plan.skip ?? "not_configured", plan.bytes == null ? {} : { bytes: plan.bytes });
        return;
      }
      const { base, endIdx, startMs, endMs, bytes } = plan;
      const parts = all.slice(base, endIdx);

      const mime = pttAudioMimeRef.current;
      const blob = new Blob(parts, { type: mime });
      let errCode: string | null = null;
      judgeInflightRef.current += 1;
      let resp: Awaited<ReturnType<JudgeMods["client"]["postAudioForPlate"]>> = null;
      try {
        resp = await mods.client.postAudioForPlate(blob, {
          transcribeUrl: cfg.transcribeUrl, token: cfg.token, mimeType: mime,
          startMs, endMs, debug: true,
          onError: (c) => { errCode = c; },
        });
      } finally {
        judgeInflightRef.current -= 1;
        drainJudgeQueue();          // سلوت فضي ⇒ اللي مستني يمشي
      }
      const clientMs = Date.now() - t0;
      if (!resp) { logSkip(errCode ?? "no_answer", { clientMs, bytes }); return; }

      // الدمج — دالة نقية مغطّاة بـ٤٠ اختبار. الاتفاق = الحالة الوحيدة بلا مراجعة.
      const fused = mods.fusion.fusePlate({
        deepgramPlate: dgPlateNorm,
        ours: {
          plate: resp.plate, accepted: resp.accepted, reason: resp.refuseReason ?? "ok",
          meanLogprob: resp.meanLogprob, minLogprob: resp.minLogprob, noSpeechProb: resp.noSpeechProb,
        },
        // الشيت هو الدليل الخارجي الوحيد وقت التنفيذ. قراءة Map بس — بلا إنذار.
        onCheckSheet: (p) => checkIndex.has(p),
      });

      // لوحة مختلفة ⇒ نعيد البحث **صامت**. الصفّارة اتشغّلت للنبضة دي خلاص،
      // وتاني نداء عادي كان هيلفّ صفّارة تانية لنفس العربية.
      const changed = !!fused.plate && fused.plate !== dgPlateNorm;
      const re = changed ? searchInCheck(fused.plate, { silent: true }) : null;

      // هل الترقيع هيتطبّق فعلاً؟ محسوبة **بره** الـupdater عشان قرار الإنذار تحت
      // يبقى مبنيّ على نفس الشرط بالظبط (الـupdater دالة نقية — ممنوع أي أثر
      // جانبي جوّاها، وReact في StrictMode بينادّيها مرتين).
      // `pttEditedIdsRef` ريف فالقراءة دايماً حيّة. وفحص `r.plate !== dgPlateNorm`
      // اللي جوّه الـupdater مايقدرش يختلف عنها: `applyPttEdit` هو **الكاتب
      // الوحيد** للوحة صف موجود (page.tsx:2277-2279) وبيسجّل الـid في الريف قبلها
      // (page.tsx:2274)، وباقي الكُتّاب بيلمسوا vehicleType/GPS بس.
      const userEdited = pttEditedIdsRef.current.has(rowId);
      // والصف لسه موجود؟ `deletePttRow` بيشيل الصف ويقفل الكارت بس **مابيلغيش**
      // الطلب اللي في الطريق. بلا الفحص ده كان `patched` بتفضل `true` لصف ممسوح
      // ⇒ `fire` ⇒ صفّارة + كارت «مطلوبة» لصف مش في القائمة (وحرس الترتيب تحت
      // بيسمح بالكتابة لأن الكارت مقفول). الريف قراءة حيّة، فمافيش سباق.
      const rowAlive = pttRowIdsRef.current.has(rowId);
      const patched = changed && !userEdited && !!re && rowAlive;

      setPttRows((prev) => prev.map((r) => {
        if (r.id !== rowId) return r;
        // المندوب عدّل الصف بإيده وسط ما الرد في الطريق؟ عينه أعلى من الاتنين.
        const patch = (patched && r.plate === dgPlateNorm && re)
          ? { plate: fused.plate, found: re.found, matchType: re.matchType, similarity: re.similarity, row: re.row }
          : {};
        return {
          ...r,
          ...patch,
          // اتجاه واحد: بنزوّد علامة المراجعة، وعمرنا ما نشيل واحدة موجودة.
          needsReview: r.needsReview || fused.needsReview,
          judge: {
            oursPlate: resp!.plate, dgPlate: dgPlateNorm, fusedPlate: fused.plate,
            source: fused.source, reason: fused.reason, agreed: fused.agreed,
            needsReview: fused.needsReview, accepted: resp!.accepted,
            refuseReason: resp!.refuseReason, serverMs: resp!.serverMs,
          },
        };
      }));

      // ── مزامنة الإنذار مع الحالة الجديدة — **صفّارة واحدة بالظبط لكل نبضة** ──
      // إعادة البحث فوق كانت صامتة عن قصد، فلولا البلوك ده كان الصف يقدر يقلب
      // «مطلوبة» بلا صفّارة وبلا كارت (F→T)، أو يقلب «غير مطلوبة» والكارت فاضل
      // واقف على اللوحة القديمة «مطلوبة» بعد ما الصفّارة اتشغّلت (T→F، وبيحصل
      // فعلاً من مسار fuzzy ≥٨٨٪ لأن `found=true` بينما `checkIndex.has()=false`).
      // القرار في دالة نقية مغطّاة بـ٣٢ حالة: lib/plateFusion.decideJudgeAlertAction.
      const alertAction = mods.fusion.decideJudgeAlertAction({
        patched, prevPlate: dgPlateNorm, nextPlate: fused.plate,
        wasFound, nowFound: re?.found === true,
        // حزام تانٍ مستقل: صف اتمسح = مافيش أي فعل، حتى لو `patched` اتحسبت غلط.
        rowAlive,
      });
      if (alertAction === "fire" && re) {
        // `wasFound=false` ⇒ نداء النطق مافجّرش إنذار، وإعادة البحث كانت صامتة
        // ⇒ دي أول وآخر صفّارة للنبضة دي.
        fireWantedAlert({
          plate: fused.plate,
          matchType: re.matchType,
          similarity: re.similarity,
          info: re.row ? rowToAlertInfo(re.row) : undefined,
        });
        // نفس سلوك النطق: أحدث لوحة مطلوبة هي اللي تكسب الكارت — بس **الترتيب
        // لازم يتحسب**. الكتابة كانت غير مشروطة، وبسقف ٢ + طابور ٢ بقى فيه
        // ردّين في الهوا، فرد **متأخّر** لصف قديم كان يقدر يمسح كارت أحدث
        // (٥ من ٢٤ زوج صفوف متتابعة في جلسة المالك بينهم ١٫٥٦–٢٫٣٩ث فقط).
        // القرار في دالة نقية (`canJudgeWriteAlert`) وجوّه updater عشان يتاخد
        // على الحالة **الحيّة** — نفس مصطلح فرعي `clear`/`repoint` تحت.
        // ⚠️ الصفّارة فوق **بره** الحرس عن قصد: نبضة قلبت «مطلوبة» لازم تسمع
        //    مرة واحدة بالظبط أياً كان الكارت المعروض. الحرس على العرض بس.
        // الكارت بيقرا id/plate/found/matchType/similarity/row بس، وكلهم دقيقين
        // هنا؛ الباقي من صورة الصف وقت إنشائه.
        setPttAlert((a) => (mods.fusion.canJudgeWriteAlert(
          a ? { rowId: a.id, seq: pttRowSeqRef.current.get(a.id) ?? 0 } : null,
          { rowId, seq },
        )
          ? { ...baseRow, plate: fused.plate, found: true, matchType: re.matchType, similarity: re.similarity, row: re.row }
          : a));
      } else if (alertAction === "clear") {
        // نفس مصطلح deletePttRow (page.tsx:2340) — بيقفل بس لو الكارت على الصف ده.
        setPttAlert((a) => (a?.id === rowId ? null : a));
      } else if (alertAction === "repoint" && re) {
        // الصفّارة اتشغّلت خلاص ⇒ الكارت يلحق اللوحة الجديدة بلا صفّارة تانية.
        setPttAlert((a) => (a?.id === rowId
          ? { ...a, plate: fused.plate, found: true, matchType: re.matchType, similarity: re.similarity, row: re.row }
          : a));
      }

      setJudgeLast("answered");
      setJudgeCounts((c) => mods.log.bumpJudgeCounts(c, "answered", fused.agreed));

      void mods.log.appendJudgeLog(mods.log.newJudgeLogRecord({
        id: rowId, agentId: owner, sessionId,
        dgPlate: dgPlateNorm, oursPlate: resp.plate, fusedPlate: fused.plate,
        source: fused.source, reason: fused.reason, agreed: fused.agreed,
        needsReview: fused.needsReview, accepted: resp.accepted, refuseReason: resp.refuseReason,
        meanLogprob: resp.meanLogprob, minLogprob: resp.minLogprob, noSpeechProb: resp.noSpeechProb,
        serverMs: resp.serverMs, clientMs, bytes, startMs, endMs,
        windowSource: plan.windowSource,
      }));
    } catch { /* الرأي التاني عمره ما يكسر مسار الصوت */ }
  }

  /**
   * يفضّي الطابور: كل ما سلوت يفضى، اللي مستني يمشي بالترتيب (FIFO).
   *
   * ليه ده آمن مع رد متأخّر؟ نافذة كل عنصر **زمن ميديا مطلق**، فهي صح مهما
   * استنى. والترقيع بيمشي على `r.id` (`setPttResults … r.id !== rowId`) فالرد
   * بيروح لصفّه هو؛ ولو المالك عدّل الصف وسط الاستنى، `pttEditedIdsRef` بتخلّي
   * `patched=false` فالرد بيضيف علامة الطيّار بس ومايكتبش فوق اللوحة؛ ولو الصف
   * اتمسح فـ`map` مالقاهوش = مافيش حاجة بتحصل.
   * ولو الجلسة أو التيار اتغيّروا وهو مستني، الصوت اللي النافذة بتشاور عليه بقى
   * مش موجود ⇒ `streamFresh=false` ⇒ سكوت `stale_stream`، مش قصّة على صوت غلط.
   */
  function drainJudgeQueue() {
    const mods = judgeModsRef.current;
    if (!judgeArmedRef.current || !mods) { judgeQueueRef.current = []; return; }
    while (judgeQueueRef.current.length > 0 && mods.client.planJudgeAdmission({
      inflight: judgeInflightRef.current, queued: 0,
      maxInflight: JUDGE_MAX_INFLIGHT, maxQueue: JUDGE_MAX_QUEUE,
    }) === "run") {
      const item = judgeQueueRef.current.shift();
      if (!item) break;
      const fresh = item.streamSeq === dgStreamSeqRef.current
        && item.sessionId === pttSessionIdRef.current;
      const timing = item.timing
        ? { ...item.timing, streamFresh: item.timing.streamFresh && fresh }
        : null;
      void requestSecondOpinion(item.row, timing, item.pausedMs, item.seq, item.emit);
    }
  }

  /** يعلّم صفوف الطيّار «اتصدّرت» — للقياس بس، وللمالك بس. */
  function markJudgeExportedIfArmed(ids: string[]) {
    const mods = judgeModsRef.current;
    if (!judgeArmedRef.current || !mods || ids.length === 0) return;
    void mods.log.markJudgeExported(ids);
  }

  // Save a manual edit of a voice row: teach the learners (same logic as the
  // registration page), then re-check the corrected plate against the file.
  function applyPttEdit(rowId: string) {
    const row = pttResults.find((r) => r.id === rowId);
    const trimmed = editPttValue.trim();
    setEditingPttId(null);
    if (!row || !trimmed || trimmed === row.plate) return;

    // التعلّم التلقائي الحي **متوقّف** — التعديل مابيغذّيش خرايط التصحيح المحلية تاني
    // (كانت بتلوّث النتايج). التعديل بيتحفظ كليبل ذهبي في داتا التدريب فقط.

    // المندوب عدّلها يدوياً → ليبل ذهبي مؤكّد وقت جمع التدريب.
    pttEditedIdsRef.current.add(rowId);

    const res = searchInCheck(trimmed);
    const finalPlate = res?.plate ?? trimmed;
    setPttRows((prev) => prev.map((r) => r.id === rowId
      ? { ...r, plate: finalPlate, found: res?.found ?? false, matchType: res?.matchType, similarity: res?.similarity, row: res?.row }
      : r));
    void editExportedEntry(rowId, { plate: finalPlate });   // لو الصف اتصدّر خلاص، عدّل السجل كمان
  }

  // ── Voice-list Excel export ─────────────────────────────────────────────
  function buildPttRows() {
    const dynCols = checkTable?.headers.filter((h) => h !== checkPlateCol && selectedCheckCols.has(h)) ?? [];
    return pttResults.map((r) => {
      const obj: Record<string, unknown> = {
        "الحالة": r.found ? (r.matchType === "fuzzy" ? `مطلوبة؟ ${r.similarity}%` : "مطلوبة") : "غير مطلوبة",
        "رقم اللوحة": r.plate,
        "الحي-الشارع": areaOf(r.row),
        "النوع": typeToCode(r.vehicleType ?? "") || (r.vehicleType ?? ""),
        "مراجعة": r.needsReview ? "راجع" : "",
      };
      for (const h of dynCols) obj[h] = r.row?.[h] ?? "";
      obj["GPS"] = r.mapsLink ?? "";
      obj["التاريخ"] = formatDate(r.checkedAt);
      return obj;
    });
  }

  // ── صفوف الصورة (بند 2) — تحويل قوائم اللوحات لـ PlateImageRow ──────────────
  function fieldEntryImgRows(list: FieldCheckEntry[], noLocation = false): PlateImageRow[] {
    const dynCols = checkTable?.headers.filter((h) => h !== checkPlateCol && selectedCheckCols.has(h)) ?? [];
    const objs = list.map((e) => {
      const obj: Record<string, unknown> = { "رقم اللوحة": e.plate };
      for (const h of dynCols) obj[h] = e.row[h] ?? "";
      obj["الحالة"] = e.method;
      obj["التاريخ"] = formatDate(e.checkedAt);   // التاريخ يفضل مع اللوحة في الصورة كمان
      return obj;
    });
    // الصورة مافيهاش عمود GPS أصلاً — بس شيت التشييك ممكن يكون فيه عمود موقع.
    return (noLocation ? withoutLocation(objs) : objs).map((o) => objToPlateRow(o));
  }
  function pttImgRows(list: PttRow[]): PlateImageRow[] {
    const dynCols = checkTable?.headers.filter((h) => h !== checkPlateCol && selectedCheckCols.has(h)) ?? [];
    return list.map((r) => {
      const obj: Record<string, unknown> = {
        "رقم اللوحة": r.plate,
        "الحالة": r.found ? (r.matchType === "fuzzy" ? `مطلوبة؟ ${r.similarity}%` : "مطلوبة") : "غير مطلوبة",
        "النوع": r.vehicleType ?? "",
      };
      for (const h of dynCols) obj[h] = r.row?.[h] ?? "";
      // ملاحظة المندوب (لو كتبها) تكسب، وإلا ملاحظة شيت المطلوبين — تطلع في الصورة/الإكسيل.
      obj[NOTES_KEY] = r.notes ?? r.row?.[NOTES_KEY] ?? "";
      obj["التاريخ"] = formatDate(r.checkedAt);   // التاريخ يفضل مع اللوحة في الصورة كمان
      return objToPlateRow(obj);
    });
  }

  // Push one voice row onto the protected field-check sheet (only matched ones).
  async function exportPttRowToField(r: PttRow) {
    const mergedRow = { ...(r.row ?? {}) };
    if (r.vehicleType) mergedRow["النوع"] = r.vehicleType;
    if (r.notes) mergedRow[NOTES_KEY] = r.notes;   // ملاحظة المندوب تكسب على ملاحظة شيت المطلوبين
    const result: PlateResult = { plate: r.plate, normalized: "", found: r.found, matchType: r.matchType, similarity: r.similarity, row: mergedRow };
    const gps = (r.lat != null && r.lng != null) ? { lat: r.lat, lng: r.lng } : undefined;
    await exportToFieldCheck(result, "ptt", gps);
  }

  // اختيار نوع السيارة (حرف مختصر) لصف صوتي — بيتخزّن في vehicleType.
  function setPttType(id: string, code: string) {
    setPttRows((prev) => prev.map((r) => (r.id === id ? { ...r, vehicleType: code || undefined } : r)));
    void editExportedEntry(id, { type: code });   // لو الصف اتصدّر خلاص، عدّل السجل كمان
  }

  // ملاحظة المندوب لصف صوتي (بالقلم) — بتتخزّن في الصف وتتدفّق للتصدير/الفرز/المشاركة.
  function setPttNote(id: string, note: string) {
    setPttRows((prev) => prev.map((r) => (r.id === id ? { ...r, notes: note || undefined } : r)));
    void editExportedEntry(id, { notes: note });  // لو الصف اتصدّر خلاص، عدّل السجل كمان
  }

  // Remove a single voice row.
  function deletePttRow(id: string) {
    // فوراً، قبل إعادة الرسم: أي رد طيّار في الطريق للصف ده يبقى بلا أي فعل
    // (لا ترقيع ولا صفّارة ولا كارت) — `deletePttRow` مابيلغيش الطلب نفسه.
    pttRowIdsRef.current.delete(id);
    setPttRows((prev) => prev.filter((r) => r.id !== id));
    setPttExportedIds((s) => { const n = new Set(s); n.delete(id); return n; });
    setPttAlert((a) => (a?.id === id ? null : a));
    setPttSel((s) => { const n = new Set(s); n.delete(id); return n; });
  }

  // نص صف الصوت — للنسخ والمشاركة.
  function pttRowText(r: PttRow): string {
    const lines = [`🚗 اللوحة: ${r.plate}`];
    lines.push(r.found ? (r.matchType === "fuzzy" ? `الحالة: مطلوبة؟ ${r.similarity}%` : "الحالة: مطلوبة") : "الحالة: غير مطلوبة");
    if (r.vehicleType) lines.push(`النوع: ${r.vehicleType}`);
    // نطبع كل أعمدة صف المطابقة ما عدا الملاحظات — الملاحظة بتتحط مرة واحدة تحت
    // (ملاحظة المندوب تكسب على ملاحظة شيت المطلوبين) عشان ماتتكررش.
    for (const [k, v] of Object.entries(r.row ?? {})) { if (k !== NOTES_KEY && String(v).trim()) lines.push(`${k}: ${v}`); }
    const note = r.notes ?? r.row?.[NOTES_KEY];
    if (note && String(note).trim()) lines.push(`${NOTES_KEY}: ${note}`);
    if (r.mapsLink) lines.push(`📍 الموقع: ${r.mapsLink}`);
    return lines.join("\n");
  }
  function togglePttSel(id: string) {
    setPttSel((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }
  function togglePttSelAll() {
    setPttSel((prev) => (prev.size === pttResults.length ? new Set() : new Set(pttResults.map((r) => r.id))));
  }
  // نص مشاركة **مختصر** — سطر لكل لوحة (رقم + علامة مطلوبة بس). النص المفصّل
  // (كل الأعمدة + الموقع) كان بيملا حد الـ١٦ كيلوبايت بتاع الآيفون بسرعة فمكانش
  // بيطلع غير ~٢٠ لوحة. المختصر بيوصّل ١٠٠+ لوحة في رسالة واحدة. التفاصيل الكاملة
  // في زر «مشاركة إكسيل» أو نسخ صف واحد.
  function pttShareText(rows: PttRow[]): string {
    const line = (r: PttRow, i: number) =>
      `${i + 1}. ${r.plate}${r.found ? (r.matchType === "fuzzy" ? ` 🔴 مطلوبة؟ ${r.similarity}%` : " 🔴 مطلوبة") : ""}`;
    return `*لوحات متشيّكة بالصوت (${rows.length})*\n\n` + rows.map(line).join("\n");
  }
  function sharePttSelected() {
    const rows = pttResults.filter((r) => pttSel.has(r.id));
    if (!rows.length) return;
    void shareTextViaChooser(pttShareText(rows));
  }
  // نسخ **كل** المحدّد **بالتفاصيل الكاملة** (كل الأعمدة + الموقع) للحافظة —
  // الحافظة مالهاش حد الـ١٦ كيلوبايت اللي على مشاركة الآيفون، فبتوصّل أي عدد لوحات
  // بكل تفاصيلها في رسالة واحدة. المندوب ينسخ ويلزق في واتساب.
  async function copyPttSelected() {
    const rows = pttResults.filter((r) => pttSel.has(r.id));
    if (!rows.length) return;
    const text = `*لوحات متشيّكة بالصوت (${rows.length})*\n\n` +
      rows.map((r, i) => `${i + 1}. ${pttRowText(r)}`).join("\n\n──────────\n\n");
    // 📤 القايمة الطويلة بتتقص في واتساب وهي بتتلزق (٤٠٩٦ بايت) ⇒ شاشة الأجزاء بتكمّل.
    if (blockSheetShare()) return;   // 🔒 (رسالة واحدة بس — مش «المتصفح رفض النسخ» كمان)
    const ok = await copyForWhatsApp(text);
    if (ok === "parts") return;
    alert(ok ? `✅ اتنسخت ${rows.length} لوحة بالتفاصيل الكاملة — الزقها في واتساب.` : "المتصفح رفض النسخ — جرّب المشاركة.");
  }
  /** نفس المسح بس بتحذير الأول لو الصف لسه ما اتصدّرش (زرار السلة في الجدول). */
  function askDeletePttRow(id: string) {
    if (!confirmDeleteUnexported(pttExportedIds.has(id) ? 0 : 1)) return;
    deletePttRow(id);
  }

  function deletePttSelected() {
    const ids = pttSel;
    if (!confirmDeleteUnexported([...ids].filter((i) => !pttExportedIds.has(i)).length)) return;
    ids.forEach((i) => pttRowIdsRef.current.delete(i));   // نفس سبب `deletePttRow`
    setPttRows((prev) => prev.filter((r) => !ids.has(r.id)));
    setPttExportedIds((s) => { const n = new Set(s); ids.forEach((i) => n.delete(i)); return n; });
    setPttSel(new Set());
  }
  async function sharePttDraftFile() {
    await runShare("ptt", async () => {
      const blob = buildExcelBlob(buildPttRows(), "تشييك صوتي");
      await shareExcelBlob(blob, `تشييك-صوتي-${Date.now()}.xlsx`, "تشييك صوتي");
    });
  }

  // يصدّر لوحات الصوت لشيت التسجيلات — الجديد بس (اللي ما اتصدّرش قبل كده).
  // التكرار مسموح، لكن إعادة الضغط بتبعت اللوحات اللي اتضافت بعد آخر تصدير فقط
  // مش كل القائمة تاني.
  useEffect(() => { setAutoExport(loadAutoExport()); }, []);

  function toggleAutoExport() {
    setAutoExport((v) => { saveAutoExport(!v); return !v; });
  }

  // كام لوحة لسه مستنية موقعها — بتتعرض جنب المفتاح. من غير الرقم ده التلقائي
  // بيبان «واقف» وهو بيستنى الـGPS، والمندوب يفتكره بايظ.
  const autoWaiting =
    waitingForLocation(manualDraft) +
    waitingForLocation(manualHits.filter((h) => !hitsExportedIds.has(h.id))) +
    waitingForLocation(pttResults.filter((r) => !pttExportedIds.has(r.id)));

  /**
   * أحدث نسخة من القوايم ودوال التصدير — محرّك التصدير التلقائي بيقرا منها.
   *
   * ليه ref مش deps: المحرّك مؤقّت دوري، ولو اتعاد تركيبه مع كل لوحة جديدة
   * كان هيتصفّر باستمرار ويفضل مايشتغلش طول ما المندوب بيسجّل.
   */
  const autoLatestRef = useRef({
    manualDraft, manualHits, pttResults, hitsExportedIds, pttExportedIds,
    exportManualDraft, exportAllHitsToField, exportAllPttToField,
  });
  useEffect(() => {
    autoLatestRef.current = {
      manualDraft, manualHits, pttResults, hitsExportedIds, pttExportedIds,
      exportManualDraft, exportAllHitsToField, exportAllPttToField,
    };
  });

  /**
   * دورة التصدير التلقائي **لليدوي والكاميرا**: بتبعت **اللي معاه موقع بس**
   * لشيت السجلات. (الصوت مختلف — بيتصدّر أول ما التسجيل يقفل، تحت.)
   *
   * اللوحة اللي لسه مستنية الـGPS بتفضل في التشييك مهما طال — اللوحة بلا
   * مكانها مالهاش لازمة عند المندوب (قرار المالك). ولو الـGPS مقفول خالص
   * بيصدّرها بإيده من الزرار، وهو بيسأله الأول.
   */
  const runAutoExportOnce = useCallback(async () => {
    if (autoBusyRef.current || exportBusyRef.current) return;
    const L = autoLatestRef.current;
    const draftReady = readyForAutoExport(L.manualDraft);
    const hitsReady = readyForAutoExport(L.manualHits.filter((h) => !L.hitsExportedIds.has(h.id)));
    if (draftReady.length === 0 && hitsReady.length === 0) return;

    autoBusyRef.current = true;
    try {
      // فشل واحدة مايمنعش التانية — والصفوف بتفضل مكانها فالدورة الجاية
      // بتعيد المحاولة لوحدها.
      if (draftReady.length) await L.exportManualDraft({ silent: true, only: draftReady }).catch(() => {});
      if (hitsReady.length) await L.exportAllHitsToField({ silent: true, only: hitsReady }).catch(() => {});
    } finally {
      autoBusyRef.current = false;
    }
  }, []);

  // اليدوي والكاميرا: كل ٥ دقايق طول ما المفتاح مفتوح (طلب المالك). الدورة
  // رخيصة وبتخرج فوراً لو مافيش صف جاهز.
  useEffect(() => {
    if (!autoExport) return;
    const id = setInterval(() => { void runAutoExportOnce(); }, AUTO_EXPORT_INTERVAL_MS);
    return () => clearInterval(id);
  }, [autoExport, runAutoExportOnce]);

  /**
   * **الصوت: التصدير أول ما التسجيل يقفل** — مش وهو بيسجّل.
   *
   * ليه: اللوحات بتختفي من قدام المندوب وهو شغّال، وأخطر من كده إن تنبيه
   * «مطلوبة» كان ممكن يتمسح مع التصدير قبل ما يقراه. فبنستنى لحد ما يقفل،
   * وبعدين نصدّر اللي معاه موقع ونقوله كام لوحة راحت.
   */
  const wasListeningRef = useRef(false);
  useEffect(() => {
    const stopped = wasListeningRef.current && !pttListening;
    wasListeningRef.current = pttListening;
    if (!stopped || !autoExport) return;
    void (async () => {
      const L = autoLatestRef.current;
      const pending = L.pttResults.filter((r) => !L.pttExportedIds.has(r.id));
      const ready = readyForAutoExport(pending);
      const waiting = pending.length - ready.length;
      if (ready.length === 0) {
        const msg = nothingExportedMessage(waiting);
        if (msg) alert(msg);
        return;
      }
      try {
        const res = await withExportLock(() => L.exportAllPttToField({ silent: true, only: ready }));
        if (!res) return;                       // تصدير تاني شغّال — اللوحات فضلت مكانها
        const { saved, failed } = res;
        // العدد اللي بيتقال للمندوب = اللي اتحفظ فعلاً، مش اللي حاولنا نحفظه.
        alert(exportedMessage(saved, waiting + failed));
      } catch {
        alert("تعذّر تصدير اللوحات — فضلت مكانها، جرّب زر التصدير.");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pttListening, autoExport]);

  /** بيمنع أي تصدير تاني يشتغل وواحد شغّال. بيرجّع false لو كان فيه واحد شغّال. */
  async function withExportLock<T>(run: () => Promise<T>): Promise<T | null> {
    if (exportBusyRef.current) return null;
    exportBusyRef.current = true; setExportBusy(true);
    try { return await run(); }
    finally { exportBusyRef.current = false; setExportBusy(false); }
  }

  async function exportAllPttToField(opts: { silent?: boolean; only?: typeof pttResults } = {}): Promise<{ saved: number; failed: number }> {
    const freshRows = (opts.only ?? pttResults).filter((r) => !pttExportedIds.has(r.id));
    if (freshRows.length === 0) {
      if (!opts.silent) alert("كل اللوحات اتصدّرت خلاص — مفيش لوحات جديدة.");
      return { saved: 0, failed: 0 };
    }
    const toSave: FieldCheckEntry[] = freshRows.map((r) => {
      const mergedRow: Record<string, string> = { ...(r.row ?? {}) };
      if (r.vehicleType) mergedRow["النوع"] = typeToCode(r.vehicleType) || r.vehicleType;
      mergedRow["الحالة"] = r.found ? "مطلوبة" : "غير مطلوبة";
      return {
        // **معرّف مشتق من صف المصدر، مش من الوقت.** كان `${Date.now()}-${i}`،
        // يعني كل ضغطة على «تصدير» بتولّد معرّف جديد لنفس اللوحة و
        // `saveRecord` (put بالمعرّف) بيضيف صف جديد بدل ما يكتب فوق
        // القديم. المندوب اللي ضغط كذا مرة والتطبيق هنج خرج بنُسخ مكررة.
        // بالمعرّف الثابت التصدير بقى idempotent: مية ضغطة = صف واحد.
        id: `fc-ptt-${r.id}`,
        agentId: agentIdRef.current ?? undefined,
        plate: r.plate,
        row: mergedRow,
        srcId: r.id,
        method: "متشيكة بالصوت",
        lat: r.lat,
        lng: r.lng,
        mapsLink: r.mapsLink,
        // وقت **التشييك** مش وقت التصدير — بوقت التصدير كان دمج المكرر
        // (نفس اللوحة/المكان في ٥ دقايق) بيفشل فالنسخ المكررة تبان.
        checkedAt: r.checkedAt ?? new Date().toISOString(),
      };
    });
    try {
      // #19 — تصدير سريع: نحفظ الكل بالتوازي بدل واحد ورا التاني.
      // **allSettled**: الصف بيتشال من التشييك بس لو حفظه نجح.
      const res = await Promise.allSettled(toSave.map((e) => saveRecord(e)));
      const saved = toSave.filter((_, i) => res[i].status === "fulfilled");
      const failedCount = toSave.length - saved.length;
      if (saved.length === 0) throw new Error(saveFailureMessage(firstFailureReason(res)));
      setFieldEntries(await getAllFieldCheckEntries(agentIdRef.current ?? undefined));
      const savedSrcIds = saved.map((e) => e.srcId).filter(Boolean) as string[];
      markJudgeExportedIfArmed(savedSrcIds); // قياس الطيّار: الصف اتصدّر فعلاً
      // #19 — بعد ما اتحفظت في السجلات، تتمسح من صفحة التشييك (مش بس تتعلّم «تم»).
      const freshIds = new Set(savedSrcIds);
      freshIds.forEach((id) => pttRowIdsRef.current.delete(id));
      setPttRows((prev) => prev.filter((r) => !freshIds.has(r.id)));
      setPttSel((s) => { const n = new Set(s); freshIds.forEach((id) => n.delete(id)); return n; });
      setPttAlert((a) => (a && freshIds.has(a.id) ? null : a));
      if (!opts.silent) {
        alert(failedCount === 0
          ? `تم تصدير ${saved.length} لوحة لشيت السجلات ومسحها من هنا.`
          : `تم تصدير ${saved.length} لوحة. فيه ${failedCount} ما اتحفظتش وفضلت مكانها — جرّب تاني.`);
      }
      // جمع داتا التدريب (خلفية، مربوط بالمفتاح) — بعد التصدير الناجح، مايعطّلش المندوب.
      void collectTrainingFrom(freshRows.filter((r) => freshIds.has(r.id)));
      return { saved: saved.length, failed: failedCount };
    } catch (err: any) {
      if (!opts.silent) { alert(err?.message ?? "تعذّر تصدير اللوحات."); return { saved: 0, failed: freshRows.length }; }
      throw err;                            // التلقائي بيمسكه ويعيد المحاولة بعدين
    }
  }

  // يجمع عيّنات تدريب من اللوحات المُصدَّرة — **بس لو مفتاح السوبر أدمن شغّال**.
  // القرار عبر classifyForCollection (ذهبي=معدّلة، موثوق=مُصدَّرة بثقة). بيحفظ صوت
  // الجلسة مرة واحدة + عيّنة لكل لوحة موثوقة، وبعدين يزامن للخلفية. أي فشل مايأثرش
  // على التصدير نفسه (اتعمل خلاص). معزول تماماً: مقفول = مايتنفّذش أصلاً.
  async function collectTrainingFrom(rows: PttRow[]) {
    if (!learningGateRef.current) return;
    // نجمّع كل صف صالح الشكل — **بلا تقييد بالجلسة الحالية** (اللوحات بترجع من
    // التخزين بعد إعادة الفتح لكن معرّف الجلسة في الذاكرة بيتصفّر، فالتقييد القديم
    // كان بيلغي الجمع كله). كل صف بيتحفظ بمعرّف جلسته هو (المحفوظ معاه).
    const decided = rows
      .map((r) => {
        const norm = normalizePlate(bankPlateToArabic(r.plate));
        const validShape = norm.replace(/[0-9]/g, "").length === 3 && norm.replace(/[^0-9]/g, "").length === 4;
        const action: CollectAction = pttEditedIdsRef.current.has(r.id) ? "edited" : "exported";
        const dec = classifyForCollection({
          action,
          uncertain: !!r.needsReview,
          validShape,
          listMatch: !!r.found && r.matchType === "exact",
          wordConfidenceOk: !!r.wordConfidenceOk,
        });
        return { r, norm, dec };
      })
      .filter((x) => x.dec.collect);
    if (decided.length === 0) return;
    try {
      // احفظ صوت الجلسة الحالية لو لسه في الذاكرة (حالة التصدير في نفس الجلسة).
      // حالة إعادة الفتح متغطّية بحفظ الصوت وقت الإيقاف (persistPttAudio في stopPtt).
      const curSid = pttSessionIdRef.current;
      if (curSid && trainingSessionSavedRef.current !== curSid && pttAudioChunksRef.current.length > 0) {
        const blob = new Blob(pttAudioChunksRef.current, { type: pttAudioMimeRef.current });
        const audioBase64 = await blobToBase64(blob);
        await saveTrainingSession({
          sessionId: curSid, audioBase64, mimeType: pttAudioMimeRef.current,
          agentId: agentIdRef.current ?? "", createdAt: new Date().toISOString(), synced: false,
        });
        trainingSessionSavedRef.current = curSid;
      }
      for (const { r, norm, dec } of decided) {
        const sid = r.sessionId || curSid || "no-session";
        await saveTrainingSample({
          id: `${sid}-${r.id}`, sessionId: sid, plate: norm,
          tier: dec.tier as "gold" | "trusted", reason: dec.reason,
          startMs: r.startMs ?? 0, endMs: r.endMs ?? 0,
          agentId: agentIdRef.current ?? "", createdAt: new Date().toISOString(), synced: false,
        });
      }
      try { setTrainingToday(await countTrainingToday()); } catch { /* ignore */ }
      void syncTrainingData(); // خلفية — يرفع لـ Supabase ويعلّم المتزامن
    } catch { /* فشل الجمع مايوقفش الشغل */ }
  }

  // تشخيص جمع التعلّم — يظهر على جهاز أي مستخدم (اضغط شارة «تعلّم»). بيبيّن نسخة
  // الكود + المفتاح + المعرّف + المحلي + نتيجة الرفع (بالخطأ) — عشان نعرف فين
  // المشكلة على جهاز المندوب من غير ما يكون سوبر أدمن.
  async function pttLearnDiag() {
    const lines: string[] = ["نسخة الكود: collect-v4 ✓"];
    try { lines.push("المفتاح: " + ((await fetchLearningEnabled()) ? "شغّال ✓" : "متوقّف ✗")); }
    catch (e) { lines.push("المفتاح: خطأ — " + ((e as Error)?.message ?? "")); }
    lines.push("معرّفي (agent): " + (agentIdRef.current || "مفيش ✗ (سجّل دخول)"));
    try {
      const s = await import("@/lib/trainingStore");
      const [all, sess, un] = await Promise.all([s.getAllTrainingSamples(), s.getAllTrainingSessions(), s.getUnsyncedSamples()]);
      lines.push(`محلي على الجهاز: ${all.length} لوحة، ${sess.length} مقطع صوت، ${un.length} لسه ما اترفعتش`);
      // إعادة رفع كاملة: نتجاهل العلامة المحلية ونرفع كل الصوت واللوحات تاني (إصلاح
      // حالات اتعلّمت مرفوعة غلط بنسخة قديمة).
      await s.forceResyncAll();
    } catch (e) { lines.push("محلي: خطأ — " + ((e as Error)?.message ?? "")); }
    try {
      const r = await syncTrainingData();
      lines.push(`الرفع لـ Supabase: ${r.uploaded} لوحة + ${r.audioUploaded ?? 0} صوت${r.error ? ` — خطأ: ${r.error}` : " ✓"}`);
    } catch (e) { lines.push("الرفع: خطأ — " + ((e as Error)?.message ?? "")); }
    try { setTrainingToday(await countTrainingToday()); } catch { /* ignore */ }
    alert(lines.join("\n"));
  }

  // يحفظ صوت جلسة الصوت الحالية في مخزن التدريب فوراً (وقت الإيقاف) — عشان لو
  // المندوب خرج/قفل التطبيق قبل التصدير، الصوت مايضيعش (الذاكرة بتتصفّر لكن
  // IndexedDB بيفضل). العيّنات نفسها بتتجمّع وقت التصدير وبتربط بنفس معرّف الجلسة.
  async function persistPttAudio() {
    try {
      const sid = pttSessionIdRef.current;
      if (!learningGateRef.current || !sid) return;
      if (trainingSessionSavedRef.current === sid || pttAudioChunksRef.current.length === 0) return;
      const blob = new Blob(pttAudioChunksRef.current, { type: pttAudioMimeRef.current });
      const audioBase64 = await blobToBase64(blob);
      await saveTrainingSession({
        sessionId: sid, audioBase64, mimeType: pttAudioMimeRef.current,
        agentId: agentIdRef.current ?? "", createdAt: new Date().toISOString(), synced: false,
      });
      trainingSessionSavedRef.current = sid;
    } catch { /* مايأثرش على الإيقاف */ }
  }

  function startPttTimer() {
    if (pttTimerRef.current) clearInterval(pttTimerRef.current);
    setPttSeconds(0);
    pttTimerRef.current = setInterval(() => setPttSeconds((s) => s + 1), 1000);
  }
  function stopPttTimer() {
    if (pttTimerRef.current) { clearInterval(pttTimerRef.current); pttTimerRef.current = null; }
  }
  // يكمّل العدّاد من نفس النقطة (بعكس startPttTimer اللي بيصفّره) — للاستئناف.
  function resumePttTimer() {
    if (pttTimerRef.current) clearInterval(pttTimerRef.current);
    pttTimerRef.current = setInterval(() => setPttSeconds((s) => s + 1), 1000);
  }
  // إيقاف مؤقت/استئناف التسجيل الصوتي. الإيقاف: يوقف العدّاد + يوقف المايك مؤقتاً +
  // يتجاهل أي لوحة جاية (البوابة في addOnePttRow/addPttResult) عشان المندوب يعدّل
  // بأمان. الاستئناف: يكمّل العدّاد والمايك من نفس النقطة، والصفوف تفضل زي ما هي.
  function togglePttPause() {
    const next = !pttPausedRef.current;
    pttPausedRef.current = next;
    setPttPaused(next);
    if (next) {
      // الطيّار: زمن الميديا بيتجمّد مع pause() والساعة ماشية — نجمّع الفرق عشان
      // القصّ مايزحفش. (بيتنفّذ للمالك المسلَّح بس؛ لغيره فحص بوليان واحد.)
      if (judgeArmedRef.current) judgePauseAtRef.current = performance.now();
      stopPttTimer();
      try { if (dgRecorderRef.current?.state === "recording") dgRecorderRef.current.pause(); } catch {}
    } else {
      if (judgeArmedRef.current && judgePauseAtRef.current != null) {
        judgePausedMsRef.current += performance.now() - judgePauseAtRef.current;
        judgePauseAtRef.current = null;
      }
      resumePttTimer();
      try { if (dgRecorderRef.current?.state === "paused") dgRecorderRef.current.resume(); } catch {}
    }
  }
  // Clear the timer if the component unmounts mid-listen.
  useEffect(() => () => {
    /**
     * 🛡️ **الخروج من الصفحة والتسجيل شغّال** (السوبر أدمن الأول). كان: VoiceX مابيتقفلش خالص (الميك يفضل مفتوح
     * واللوحات تتكتب في صفحة مقفولة)، وديبجرام بيتقفل من غير ما يفلّش آخر لوحة. دلوقتي: نفس «إيقاف» بالظبط
     * (`stopPtt` — بيستنى آخر اللوحات ويقفل الميك)، والصفحة بتفك نفسها **الأول** فكل لوحة توصل بعد كده
     * تروح للحفظ الآمن (`setPttRows` ⇒ `pttSink`) بدل ما تضيع.
     */
    if (safeDraftsOn()) {
      mountedRef.current = false;
      detachPttSinkRef.current?.();
      detachPttSinkRef.current = null;
      if (pttTimerRef.current) clearInterval(pttTimerRef.current);
      if (dgWatchdogRef.current) { clearInterval(dgWatchdogRef.current); dgWatchdogRef.current = null; }
      if (isListeningRef.current || voicexEngineRef.current || smHandleRef.current || dgSocketRef.current
        || dgRecorderRef.current || dgStreamRef.current || pttChunkTimerRef.current) {
        void stopPttRef.current();
      }
      return;
    }
    // مهم: علّم إن الاستماع خلص **قبل** ما نقفل السوكيت، عشان منطق إعادة الاتصال
    // في onclose مايرجعش يفتح المايك في الخلفية بعد ما المندوب خرج من الصفحة
    // (ده كان بيسيب علامة المايك شغّالة رغم إن التسجيل «مقفول»).
    isListeningRef.current = false;
    if (pttTimerRef.current) clearInterval(pttTimerRef.current);
    if (pttChunkTimerRef.current) clearInterval(pttChunkTimerRef.current);
    if (dgKeepAliveRef.current) { clearInterval(dgKeepAliveRef.current); dgKeepAliveRef.current = null; }
    if (dgMicPollRef.current) { clearInterval(dgMicPollRef.current); dgMicPollRef.current = null; }
    if (dgWatchdogRef.current) { clearInterval(dgWatchdogRef.current); dgWatchdogRef.current = null; }
    // نظّف بث Deepgram لو الصفحة اتقفلت والمايك شغّال.
    try { dgGateRef.current?.close(); } catch {}
    dgGateRef.current = null;
    try { dgRecorderRef.current?.stop(); } catch {}
    try { dgSocketRef.current?.close(); } catch {}
    try { dgStreamRef.current?.getTracks().forEach((t) => t.stop()); } catch {}
  }, []);

  // مفتاح Groq المحفوظ (نفس بتاع التسجيل/الكاميرا) — لو موجود بنستخدم Whisper.
  function getGroqKey(): string {
    try { return (localStorage.getItem("ph:registration:groqApiKey") || "").trim(); } catch { return ""; }
  }

  // يرفع مقطع صوت لـ Whisper (عبر /api/transcribe) ويرجّع النص المفرَّغ.
  async function transcribeChunk(recordDataBase64: string, mimeType: string, apiKey: string): Promise<string> {
    try {
      const res = await fetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({ audio: recordDataBase64, mimeType, apiKey }),
      });
      const data = await res.json().catch(() => null);
      return typeof data?.text === "string" ? data.text.trim() : "";
    } catch { return ""; }
  }

  // يعالج نص مقطع مفرَّغ: parseSessionChunk (نفس محلّل التسجيل — carry-over
  // ومتعدد اللوحات) ثم يضيف صف لكل لوحة مكتملة + تشييك + تنبيه لو مطلوبة.
  function processWhisperText(text: string, final: boolean) {
    if (text.trim()) { setPttLiveText(text.trim()); logRawTranscript(text); }
    const res = parseSessionChunk(text, pttSessionStateRef.current, { final });
    pttSessionStateRef.current = res.state;
    // ⚠️ `index`/`count`/`fromCarry` **لازم** يوصلوا: كل السجلات في الرسالة دي
    // بتقرا **نفس** `judgeTimingRef` (كائن واحد لكل نتيجة نهائية)، فالصف اللي مش
    // وحيد في رسالته — أو نصّه اتلمّ من رسالتين — ممنوع ياخد نافذة **رسالة**
    // (اللي كانت بتتشارك بين صفّين). النافذة المثبَتة بترتكز على لوحة الصف نفسه
    // وبتتحقّق منها، فسجلّين في رسالة واحدة بياخدوا نافذتين مختلفتين.
    res.records.forEach((r, i) => addOnePttRow(
      r.plate, r.vehicleType, pttRowIdxRef.current++, r.uncertain,
      { index: i, count: res.records.length, fromCarry: r.fromCarry === true },
    ));
  }

  // مسار Deepgram: بث صوت مباشر (WebSocket) لـ Deepgram nova-3 بلهجة مصرية
  // (ar-EG) مع تعزيز حروف اللوحة (keyterm) — تفريغ لحظي مستمر بدون تقطيع/فجوات.
  // النتائج النهائية بتتغذّى على نفس محلّل الجلسة (متعدد اللوحات + carry-over).
  async function startDeepgramPtt(apiKey: string): Promise<boolean> {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      return false;
    }
    // اختار صيغة تسجيل مدعومة (WebView أندرويد يدعم webm/opus).
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]
      .find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } });
    if (!mime) return false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      dgStreamRef.current = stream;
      // بوابة الكلام: نبعت الصوت وقت الكلام بس (الصمت مايتبعتش فمايتحسّبش). لو
      // فشلت التهيئة بنسيبها null → بنبعت كل حاجة زي الأول (مايضيّعش لوحات).
      try { dgGateRef.current = createSpeechGate(stream); } catch { dgGateRef.current = null; }
      pttSessionStateRef.current = newSessionState();
      pttRowIdxRef.current = 0;

      const params = new URLSearchParams({
        model: "nova-3",
        language: "ar",          // عربي عام — بيغطّي المصري والسعودي والعامية
        interim_results: "true", // نتائج حيّة أثناء الكلام
        smart_format: "false",
        punctuate: "false",
        numerals: "true",        // يرجّع الأرقام رقمياً (1234) بدل كلمات — أدق وأنضف للّوحات
        // endpointing أقصر (100ms بدل 300): لما المندوب يقول اللوحات بسرعة ورا بعض،
        // Deepgram بيقفل كل لوحة في مقطع أقصر لوحدها بدل ما يلزقهم في مقطع طويل
        // واحد (اللزق ده كان بيخلّيه يرمي/يخلط أرقام). لو لوحة اتقطعت نصّين
        // (حروف / أرقام) الـ carry-over في sessionParser بيلحمها تاني — متأكّدين
        // بالاختبار ( end-to-end: ["قلم","2470"] → قلم2470).
        endpointing: "100",
        // إشارة «نهاية النطق»: Deepgram يبعت UtteranceEnd بعد ١ث سكوت فعلي بعد
        // الكلام. بنستخدمها نفرّغ أي لوحة متعلّقة في الـ carry-over فوراً (تطلع
        // كاملة + إنذارها في وقته) بدل ما تستنى الكلام اللي بعدها. بيحل «مفيش
        // نتيجة» و«لوحة مقصوصة».
        utterance_end_ms: "1000",
      });
      for (const t of PLATE_LETTER_KEYTERMS) params.append("keyterm", t);
      const url = `wss://api.deepgram.com/v1/listen?${params.toString()}`;
      // المتصفح مايقدرش يبعت هيدر Authorization على WebSocket — Deepgram بيدعم
      // تمرير المفتاح عبر الـ subprotocol: ["token", KEY].
      const ws = new WebSocket(url, ["token", apiKey]);
      dgSocketRef.current = ws;

      // ابدأ التسجيل فوراً (قبل ما الاتصال يفتح) عشان مانفقدش أول حرف أثناء فتح
      // الاتصال (كان بيبدأ في onopen فيضيع أول ~نص ثانية). الأجزاء اللي تتسجّل
      // قبل الفتح تتخزّن وتتبعت بالترتيب أول ما يفتح. إرسال متصل — تيار WebM
      // مترابط فمنعش نرمي أجزاء.
      const rec = new MediaRecorder(stream, { mimeType: mime });
      dgRecorderRef.current = rec;
      pttAudioMimeRef.current = mime;
      const pending: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size === 0) return;
        // جمّع صوت الجلسة دايماً أثناء التسجيل — مش معتمد على توقيت تحميل المفتاح
        // (كان لو المفتاح لسه ماتحمّلش وقت بداية التسجيل، الصوت يضيع). الحفظ نفسه
        // مربوط بالمفتاح (persistPttAudio/collectTrainingFrom)، فمقفول = مايتحفظش.
        pttAudioChunksRef.current.push(e.data);
        if (ws.readyState === WebSocket.OPEN) {
          // أي جزء مابيوصلش للمحرك = ساعة كلماته بتزحف عن زمن الميديا بمقداره،
          // فنعدّه: الرأي التاني بيرجع لساعة الحقيقة لما يشوف العدّاد > ٠.
          while (pending.length) { try { ws.send(pending.shift()!); } catch { dgAudioDropRef.current += 1; } }
          try { ws.send(e.data); } catch { dgAudioDropRef.current += 1; }
        } else {
          pending.push(e.data); // الاتصال لسه بيفتح — خزّن بالترتيب
        }
      };
      dgRecStartRef.current = performance.now(); // مرجع الساعة الحقيقية لتوقيت التدريب
      // الطيّار: التيار الجديد ترويسته في الجزء ده — مهم بعد **إعادة الاتصال**
      // (pttAudioChunksRef مابيتصفّرش، فمسجّل جديد = ترويسة جديدة وسط المصفوفة،
      // وdgRecStartRef بيتصفّر معاه فعدّاد الإيقاف المؤقت لازم يتصفّر برضه).
      judgeStreamBaseRef.current = pttAudioChunksRef.current.length;
      judgePausedMsRef.current = 0;
      judgePauseAtRef.current = null;
      // ساعة Deepgram رجعت للصفر مع التيار ده، فحدّ «نهاية النبضة السابقة»
      // (بساعته) بقى بلا معنى — لازم يتصفّر معاهم، وإلا أول نبضة في التيار
      // الجديد تتقصّ بحدّ من التيار القديم. ونفس الكلام على تاريخ النتايج:
      // كلمات بساعة قديمة جوّه نافذة جديدة = نافذة على صوت غلط.
      judgePrevWordEndRef.current = null;
      judgeFinalsRef.current = [];
      // بصمة التيار ده: `dgRecStartRef` + `judgeStreamBaseRef` + ساعة Deepgram
      // كلهم اتصفّروا **مع بعض** فوق. أي نتيجة نهائية جاية من سوكيت أقدم بصمتها
      // أقدم ⇒ توقيتها مش قابل للمطابقة على البادئة الحالية (شوف `stale_stream`).
      dgStreamSeqRef.current += 1;
      dgAudioDropRef.current = 0;
      const streamSeq = dgStreamSeqRef.current;
      rec.start(250); // يبعت جزء صوت كل 250ms

      ws.onopen = () => {
        if (!isListeningRef.current) { try { ws.close(); } catch {} try { rec.stop(); } catch {} return; }
        dgReconnectsRef.current = 0; // اتصال ناجح → صفّر عدّاد إعادة الاتصال
        // فضّي أي أجزاء اتسجّلت قبل ما الاتصال يفتح.
        while (pending.length && ws.readyState === WebSocket.OPEN) { try { ws.send(pending.shift()!); } catch { dgAudioDropRef.current += 1; } }
        // KeepAlive عشان Deepgram مايقفلش الاتصال في فترات الصمت.
        dgKeepAliveRef.current = setInterval(() => {
          const s = dgSocketRef.current;
          const speaking = dgGateRef.current ? dgGateRef.current.isSpeaking() : true;
          if (s && s.readyState === WebSocket.OPEN && !speaking) {
            try { s.send(JSON.stringify({ type: "KeepAlive" })); } catch {}
          }
        }, 7000);
        // مؤشّر "بيسمع" — بيعكس حالة بوابة الكلام (VAD) للعرض للمستخدم.
        dgMicPollRef.current = setInterval(() => {
          setPttMicActive(dgGateRef.current ? dgGateRef.current.isSpeaking() : true);
        }, 150);
        // الحارس: لو عدّى DG_SILENT_MS وإحنا «بنبعت» (المندوب بيتكلم) ومفيش أي نص
        // وصل، نعيد تشغيل البث (محدود بـ3 مرات عشان مايعملش لوب).
        dgLastTextAtRef.current = performance.now();
        dgWatchdogRef.current = setInterval(() => {
          if (!isListeningRef.current || pttPausedRef.current) return;
          const speaking = dgGateRef.current ? dgGateRef.current.isSpeaking() : true;
          const silentFor = performance.now() - dgLastTextAtRef.current;
          if (!speaking || silentFor < DG_SILENT_MS) return;
          if (dgAutoRestartsRef.current >= 3) {
            setPttError("التفريغ مش راجع — أوقف المايك وشغّله تاني.");
            return;
          }
          dgAutoRestartsRef.current += 1;
          dgLastTextAtRef.current = performance.now();
          try { dgSocketRef.current?.close(); } catch {}  // onclose بيعيد الاتصال
        }, 5000);
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          // نهاية النطق (سكتة المندوب): فرّغ أي لوحة متعلّقة في الـ carry-over فوراً
          // → تطلع كاملة + searchInCheck + الإنذار في وقته (من غير ما يعيد اللوحة).
          if (msg.type === "UtteranceEnd") { processWhisperText("", true); return; }
          const text: string = msg?.channel?.alternatives?.[0]?.transcript?.trim() ?? "";
          if (!text) return;
          dgLastTextAtRef.current = performance.now(); // القناة سليمة — صفّر الحارس
          dgAutoRestartsRef.current = 0;
          setPttLiveText(text);
          // بس النتيجة النهائية للجملة بتتفرّغ للوحات (interim للعرض فقط).
          if (msg.is_final) {
            // اقرأ توقيت + ثقة الكلمات (لجمع التدريب) قبل التفريغ — addOnePttRow بيقراها.
            // ⚠️ البوابة اتوسّعت بـOR **ومااتشالتش**: الطيّار محتاج نفس التوقيت
            // عشان يقصّ نبضة اللوحة. لو شلناها كنّا بدأنا نكتب
            // startMs/endMs/wordConfidenceOk في **كل** صف لكل مستخدم والتعلّم
            // مقفول — والصفوف دي بتتخزّن في localStorage وبتغذّي
            // collectTrainingFrom، يعني تغيير سلوك عابر للمستخدمين.
            // قياس التدريب/الطيّار **مايمنعش التفريغ أبداً**: أي خطأ هنا (بيشتغل
            // للمالك وحده) كان بيتصاد في الـcatch الخارجي فيتخطّى processWhisperText
            // وتختفي اللوحات — بينما المناديب (البلوك متخطّي عندهم) شغّالين.
            try {
            if (learningGateRef.current || judgeArmedRef.current) {
              const words: DgWord[] = readDeepgramWords(msg);
              if (words.length > 0) {
                const starts = words.map((w) => w.start).filter((n): n is number => typeof n === "number");
                const ends = words.map((w) => w.end).filter((n): n is number => typeof n === "number");
                const confs = words.map((w) => w.confidence).filter((n): n is number => typeof n === "number");
                const confOk = confs.length > 0 && confs.every((c) => c >= 0.6);
                // توقيت التدريب: بالساعة الحقيقية بالنسبة لبداية التسجيل — محكم ضد إعادة
                // اتصال Deepgram (اللي بترجّع ساعته للصفر) وضد فرق بداية الـ stream.
                // نافذة واسعة تضمن إن المقطع يحتوي اللوحة (التدريب مايحتاجش قصّة مضبوطة).
                // ملاحظة: ده لجمع التدريب فقط — مالوش أي أثر على التفريغ/المطابقة/العرض.
                if (dgRecStartRef.current != null && starts.length && ends.length) {
                  const nowMs = performance.now() - dgRecStartRef.current;
                  const durMs = (Math.max(...ends) - Math.min(...starts)) * 1000; // مدة النطق النسبية (محكمة)
                  curTimingRef.current = {
                    startMs: Math.max(0, nowMs - durMs - 3000),
                    endMs: nowMs + 500,
                    confOk,
                  };
                } else {
                  // fallback للسلوك القديم (توقيت Deepgram) لو مرجع التسجيل مش متاح.
                  curTimingRef.current = {
                    startMs: starts.length ? Math.min(...starts) * 1000 : 0,
                    endMs: ends.length ? Math.max(...ends) * 1000 : 0,
                    confOk,
                  };
                }
                // ── الرأي التاني: **مكوّنات خام، ومرجع تانية خالص** ──────────────
                // النافذة الواسعة فوق (حشوة ٣ث) صح للتدريب — التدريب مايحتاجش قصّة
                // مضبوطة — و**قاتلة** للاستنتاج: الموديل مدرَّب على لوحة واحدة في
                // المقطع، والمقيس على صوت المالك إنها كانت بتطلّع ٥٫٩ث فيها لوحتين.
                // فالطيّار له ريف مستقل بمكوّنات خام، و`planPlateWindow` هو اللي
                // يحسب. مسار التدريب فوق **مالمسوش**.
                if (judgeArmedRef.current) {
                  const epoch = dgRecStartRef.current;
                  const nowRel = epoch == null ? null : performance.now() - epoch;
                  const wordEndMs = ends.length ? Math.max(...ends) * 1000 : null;
                  // التاريخ: كل نتيجة بكلماتها **وحدّ الجار بتاعها** (نهاية اللي
                  // قبلها) — لأن النطق المقسوم يقدر يبدأ عند أول كلمة في أقدم
                  // نتيجة، وساعتها الحدّ السفلي بيجي من هناك.
                  const hist = judgeFinalsRef.current;
                  // ⚠️ بصمة التيار **لازم** تتحفظ مع النتيجة. نتيجة نهائية متأخّرة
                  //    من سوكيت قديم بتوصل بعد ما التاريخ اتصفّر (التصفير مع كل
                  //    مسجّل جديد تحت)، فبتدخل تاريخ التيار الجديد وتوقيتها بساعة
                  //    تانية خالص ⇒ مدى مثبَت على صوت **مش** صوت اللوحة.
                  //    `provePlateSpanAcrossFinals` بيقطع التاريخ عند آخر نتيجة
                  //    موسومة `false` فمابيعبرهاش (شوف `DgFinal.streamFresh`).
                  hist.push({
                    words,
                    prevWordEndMs: judgePrevWordEndRef.current,
                    streamFresh: dgStreamSeqRef.current === streamSeq,
                  });
                  if (hist.length > JUDGE_FINALS_HISTORY) {
                    hist.splice(0, hist.length - JUDGE_FINALS_HISTORY);
                  }
                  judgeTimingRef.current = {
                    wordStartMs: starts.length ? Math.min(...starts) * 1000 : null,
                    wordEndMs,
                    arrivalMs: nowRel,
                    mediaElapsedMs: nowRel == null ? null : nowRel - judgePausedMsRef.current,
                    streamFresh: dgStreamSeqRef.current === streamSeq,
                    audioDrops: dgAudioDropRef.current,
                    // الكلمات نفسها — أساس نافذة «آخر لوحة».
                    words,
                    // نهاية كلام النبضة **السابقة**، تُقرا قبل ما نكتب فوقها.
                    prevWordEndMs: judgePrevWordEndRef.current,
                    // صورة (مش الريف نفسه) عشان النتايج الجديدة مايغيّروش نافذة
                    // نبضة لسه ردّها في الطريق.
                    finals: hist.slice(),
                  };
                  if (wordEndMs != null) judgePrevWordEndRef.current = wordEndMs;
                }
              } else {
                curTimingRef.current = null;
                // مافيش كلمات خالص: الطيّار لسه عنده مرساة ساعة الحقيقة ⇒ نافذة
                // احتياطية محكمة (٢٫٩ث)، مش سكوت ومش نافذة ٦ث.
                if (judgeArmedRef.current) {
                  const epoch = dgRecStartRef.current;
                  const nowRel = epoch == null ? null : performance.now() - epoch;
                  judgeTimingRef.current = {
                    wordStartMs: null, wordEndMs: null,
                    arrivalMs: nowRel,
                    mediaElapsedMs: nowRel == null ? null : nowRel - judgePausedMsRef.current,
                    streamFresh: dgStreamSeqRef.current === streamSeq,
                    audioDrops: dgAudioDropRef.current,
                    // مافيش كلمات خالص ⇒ مافيش مسار مثبَت، والاحتياطي المحكم
                    // (ساعة الحقيقة، ٢٫٩ث) هو اللي يمشي — زي ما هو بالحرف.
                    // والتاريخ فاضي عن قصد: المسار المقسوم بيبدأ من كلمات
                    // النتيجة الحالية، ومافيش كلمات هنا.
                    words: [], prevWordEndMs: judgePrevWordEndRef.current, finals: [],
                  };
                }
              }
            }
            } catch { /* قياس التدريب/الطيّار فشل — مايمنعش التفريغ */ }
            processWhisperText(text, false);
          }
        } catch { /* رسالة مش JSON — تجاهل */ }
      };
      ws.onerror = () => setPttError("خطأ في الاتصال بـ Deepgram — راجع المفتاح والإنترنت.");
      // لو الاتصال قفل فجأة والمندوب لسه فاتح المايك → أعِد الاتصال تلقائياً (المفروض
      // ميفصلش). محدود بـ 5 محاولات عشان مايعملش لوب لانهائي لو المفتاح غلط أو النت
      // مقطوع؛ العدّاد بيتصفّر مع كل اتصال ناجح (في onopen).
      ws.onclose = () => {
        if (dgKeepAliveRef.current) { clearInterval(dgKeepAliveRef.current); dgKeepAliveRef.current = null; }
        if (dgMicPollRef.current) { clearInterval(dgMicPollRef.current); dgMicPollRef.current = null; }
        if (dgWatchdogRef.current) { clearInterval(dgWatchdogRef.current); dgWatchdogRef.current = null; }
        if (!isListeningRef.current) return; // المندوب أوقف بنفسه — مفيش إعادة اتصال
        // نضّف تيار/مسجّل/بوابة القديمة قبل ما نبدأ واحدة جديدة (منعاً للتسريب).
        try { rec.stop(); } catch {}
        try { stream.getTracks().forEach((t) => t.stop()); } catch {}
        try { dgGateRef.current?.close(); } catch {}
        dgGateRef.current = null;
        if (dgReconnectsRef.current < 5) {
          dgReconnectsRef.current += 1;
          setTimeout(() => { if (isListeningRef.current) void startDeepgramPtt(apiKey); }, 1200);
        } else {
          setPttError("انقطع الاتصال بـ Deepgram كذا مرة — أوقف المايك وشغّله تاني.");
        }
      };
      return true;
    } catch (err) {
      setPttError(`تعذّر بدء التفريغ اللحظي: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }

  // مسار Whisper المتواصل: تسجيل متواصل، وكل ~7 ثواني نوقف المقطع الحالي ونشغّل
  // واحد جديد ونفرّغ القديم في الخلفية — فمفيش صوت بيضيع (غير فجوة التبديل
  // الصغيرة اللي بيصلّحها لزق نص المقاطع في المحلّل). بيرجّع true لو بدأ بنجاح.
  async function startWhisperPtt(apiKey: string): Promise<boolean> {
    try {
      const { VoiceRecorder } = await import("@independo/capacitor-voice-recorder");
      const perm = await VoiceRecorder.requestAudioRecordingPermission();
      if (!perm.value) { setPttError("محتاج صلاحية الميكروفون عشان التفريغ السحابي يشتغل."); return false; }
      await VoiceRecorder.startRecording();
      pttSessionStateRef.current = newSessionState();
      pttChunkBusyRef.current = false;
      pttRowIdxRef.current = 0;
      pttChunkTimerRef.current = setInterval(async () => {
        if (!isListeningRef.current || pttChunkBusyRef.current) return;
        pttChunkBusyRef.current = true;
        try {
          const { VoiceRecorder: VR } = await import("@independo/capacitor-voice-recorder");
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          let chunk: any = null;
          try { chunk = await VR.stopRecording(); } catch { /* EMPTY_RECORDING بين اللوحات — عادي */ }
          try { if (isListeningRef.current) await VR.startRecording(); } catch { /* هنحاول تاني الدورة الجاية */ }
          if (chunk?.value?.recordDataBase64) {
            const text = await transcribeChunk(chunk.value.recordDataBase64, chunk.value.mimeType, apiKey);
            if (text) processWhisperText(text, false);
          }
        } finally {
          pttChunkBusyRef.current = false;
        }
      }, 7000);
      return true;
    } catch (err) {
      setPttError(`تعذّر بدء التفريغ السحابي: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }

  // محرك VoiceX المستقل — بياخد الصوت ويبعت نوافذ ٥ث متداخلة لـVoiceX (بلا
  // ديبجرام)، يجمّع بالإجماع، ويحط اللوحة المؤكّدة في addOnePttRow (نفس مسار
  // العرض/المقارنة بالشيت/المطلوبة/التصدير). لو النفق فصل وسط الجلسة بيرجّع
  // لديبجرام تلقائياً. كل المنطق في lib/voicexEngine (يتحمّل كسول).
  // يجسّ صحة VoiceX عبر النفق (CORS آمن على /health). true = رجع شغّال.
  async function probeVoicexHealth(): Promise<boolean> {
    const cfg = voicexEndpointRef.current;
    if (!cfg) return false;
    const base = cfg.transcribeUrl.replace(/\/transcribe$/, "");
    try {
      const ac = new AbortController();
      const t = setTimeout(() => { try { ac.abort(); } catch { /* ignore */ } }, 5000);
      const res = await fetch(`${base}/health`, { cache: "no-store", signal: ac.signal });
      clearTimeout(t);
      if (!res.ok) return false;
      const j = await res.json().catch(() => null);
      return j?.ok === true;
    } catch { return false; }
  }
  function stopVoicexRetry() {
    if (voicexRetryRef.current) { clearInterval(voicexRetryRef.current); voicexRetryRef.current = null; }
  }
  // يشتغل بعد الرجوع لديبجرام (لمستخدم voicex): كل ٢٠ث يجسّ VoiceX، وأول ما يرجع
  // يعمل stop+start (مسار مختبَر بيحافظ على اللوحات) فيرجّع VoiceX تلقائياً بدل
  // ما يعلق على ديبجرام. النفق المجاني بيقع لحظياً فالشفاء الذاتي ده مؤقت لحد السيرفر.
  function startVoicexRetry() {
    if (voicexRetryRef.current) return;
    voicexRetryRef.current = setInterval(async () => {
      if (!isListeningRef.current || judgeSourceRef.current !== "voicex" || voicexEngineRef.current) {
        stopVoicexRetry(); return;
      }
      if (voicexSwitchingRef.current) return;
      if (!(await probeVoicexHealth())) return;   // لسه واقع — نكمّل نحاول
      voicexSwitchingRef.current = true;
      stopVoicexRetry();
      try { await stopPtt(); await startPtt(); } catch { /* ignore */ }
      voicexSwitchingRef.current = false;
    }, 20000);
  }

  async function startVoicexPtt(): Promise<boolean> {
    const cfg = voicexEndpointRef.current;
    if (!cfg) return false;
    try {
      const { startVoicexEngine } = await import("@/lib/voicexEngine");
      const ctrl = await startVoicexEngine({
        transcribeUrl: cfg.transcribeUrl,
        token: cfg.token,
        /**
         * 🔴 **الإصلاحات الثلاثة اتفتحت للمناديب** (٢٢ سبتمبر ٢٠٢٦).
         *
         * كانت مقفولة على صفحة التجربة بأمر المالك («خليها في صفحة الموديل
         * الجديد بس لحد ما أجرب») — وجرّبها: **٤٣ من ٤٣ · صفر فقد · «ولا
         * نافذة اتخطّت ✓»** على جهاز حقيقي، بنفس المحرك وبنفس العلم.
         *
         * اللي بتفتحه:
         *   ① النطق **يستنى دوره** بدل ما يترمى لما الموديل يبقى مشغول.
         *      ده سبب الوقفة: أول الجلسة `inflight=0` فبيعدّي، وأول ما
         *      الرحلة تتقل بيثبت على السقف و**كل** نطق بعدها بيترمى بلا
         *      رجعة. (`__tests__/voicexStallRecovery.test.ts`)
         *   ② حاجز الاختراع بيتطبّق على **القراءة المفردة** بس بدل ما
         *      يرمي النافذة كلها — الاتفاق في نافذتين دليل.
         *   ③ ساعة التصريف الصح فالإجماع **بيتجمّع** فعلاً.
         *
         * ⚠️ الطلبات على السيرفر هتزيد (كانت بتترمى قبل ما تتبعت). كوريا
         *    شغّالة `max-inflight=40` والصندوق مقيس ٩-١١ مندوب.
         */
        fixes: true,
        onSkip: (why) => setPttSkips((p) => ({ ...p, [why]: (p[why] ?? 0) + 1 })),
        agentId: agentIdRef.current ?? undefined,   // وسم كل نافذة حصاد باسم المندوب
        onPlate: (plate, meta) => addOnePttRow(plate, undefined, 0, meta.tier === "yellow", undefined, meta.mult, meta.conf, meta.tMs),
        onStatus: (s) => { if (s === "listening") setPttMicActive(false); },
        onSpeech: (active) => setPttMicActive(active),
        onLevel: (lvl) => throttledPttLevel(lvl),
        onReady: ({ sampleRate }) => setPttSampleRate(sampleRate),
        onFatal: () => {
          // النفق فصل وسط الجلسة → وقّف VoiceX وارجع لديبجرام لو فيه مفتاح.
          try { voicexEngineRef.current?.stop(); } catch { /* ignore */ }
          voicexEngineRef.current = null;
          if (!isListeningRef.current) return;
          const dgKey = getDeepgramKey() || getActiveDeepgramKey();
          if (dgKey) void startDeepgramPtt(dgKey).then((ok) => { if (ok) { setPttEngine("deepgram"); startVoicexRetry(); } });
          else setPttError("VoiceX مش واصل ومفيش محرك احتياطي — جرّب تاني.");
        },
      });
      if (!ctrl) return false;   // الميك اترفض (onFatal اتنده جوّه)
      voicexEngineRef.current = ctrl;
      return true;
    } catch {
      return false;
    }
  }

  async function startPtt() {
    setPttError(null);
    setPttSkips({});          // عدّاد نظيف لكل جلسة — زي سجل الديبج تحته
    setPttLiveText("");
    pttRawLogRef.current = []; setPttRawLog([]); // ابدأ ديبج نظيف لكل جلسة
    // جلسة تدريب جديدة: معرّف + بَفر صوت نظيف (بيتجمّع بس لو المفتاح شغّال).
    pttSessionIdRef.current = `s-${Date.now()}-${Math.floor(performance.now())}`;
    pttAudioChunksRef.current = [];
    trainingSessionSavedRef.current = "";
    curTimingRef.current = null;
    // عدّاد الطيّار بيتصفّر مع كل جلسة — «الجلسة» لازم تعني الجلسة دي، وإلا أرقام
    // جلسة قديمة ناجحة بتغطّي على جلسة جديدة صفر. (للمالك بس؛ حالة عرض بحتة.)
    if (judgeArmedRef.current) {
      setJudgeCounts({ answered: 0, agree: 0, skipped: 0, reasons: {} });
      setJudgeLast(null);
      // جلسة جديدة = بَفر صوت جديد (`pttAudioChunksRef` اتصفّر فوق)، فأي عنصر
      // مستني في الطابور نافذته بتشاور على صوت **مش موجود** ⇒ يتشال دلوقتي.
      judgeQueueRef.current = [];
      judgeTimingRef.current = null;
      judgePrevWordEndRef.current = null;
      judgeFinalsRef.current = [];
    }
    // ⚠️ `pttSeqRef`/`pttRowSeqRef` **مابيتصفّروش** مع الجلسة عن قصد: `pttResults`
    //    (والكارت المفتوح) بيعيشوا عبر الجلسات، فلو العدّاد رجع للصفر كان كارت
    //    قديم (تسلسل ٥) يقدر يمنع صف جديد (تسلسل ١) من فتح كارته. تصاعدي لعمر
    //    الصفحة = «الأحدث» تعني الأحدث فعلاً. وصف مستعاد من localStorage مالوش
    //    تسلسل ⇒ `?? 0` ⇒ أي صف جديد يكسبه، وده الصح.
    isListeningRef.current = true;
    pttPausedRef.current = false; setPttPaused(false); // جلسة جديدة — مش متوقّفة
    setPttListening(true);
    startPttTimer();

    // (٠) VoiceX المستقل — لو مفتوح للمشترك (voicex_enabled أو سوبر أدمن) والنفق
    // واصل، هو المحرك **وحده** (بلا ديبجرام). لو الميك اترفض أو النفق مش واصل،
    // بنكمّل للمسارات التحتية (ديبجرام) = الرجوع التلقائي.
    if (judgeSourceRef.current === "voicex" && voicexEndpointRef.current) {
      const dgKey0 = getDeepgramKey() || getActiveDeepgramKey();
      // جسّ النفق أول الجلسة (لمن معه احتياطي ديبجرام بس): لو واقع ننزل ديبجرام فوراً
      // بدل ١٢-٣٦ث نوافذ فاشلة صامتة (كان المندوب يفتكرها بايظة ويوقف/يفتح كذا مرة).
      // voicex-only يتخطّى الجسّ (سلبي كاذب هيقفل محركه الوحيد) ويلتزم بـVoiceX + الشفاء الذاتي.
      if (dgKey0 && !(await probeVoicexHealth())) {
        const okDg = await startDeepgramPtt(dgKey0);
        if (okDg) { setPttEngine("deepgram"); startVoicexRetry(); return; }
      }
      const ok = await startVoicexPtt();
      if (ok) { setPttEngine("voicex"); return; }
    }

    // (٠) Speechmatics لو هو المحرك المختار وفيه مفتاح — نفس مسار المحلّل.
    if (getVoiceEngine() === "speechmatics" && getSpeechmaticsKey()) {
      pttSessionStateRef.current = newSessionState();
      pttRowIdxRef.current = 0;
      const h = await startSpeechmatics(getSpeechmaticsKey(), {
        onPartial: (t) => setPttLiveText(t),
        onFinal: (t) => processWhisperText(t, false),
        onError: (m) => setPttError(m),
      });
      if (h) { smHandleRef.current = h; setPttEngine("speechmatics"); return; }
      // فشل البدء → نكمّل بالمسارات التانية.
    }

    // (١) الأولوية لـ Deepgram طول ما فيه مفتاح — أدق تفريغ لحظي (streaming) وأسرع
    // ظهور. صفحة التشييك «لايف» بطبيعتها، فبتفضّل Deepgram *بغضّ النظر عن المحرك
    // العام* (اللي بيخدم التسجيل — مثلاً Groq batch للدقة). ده يمنع رجوعها لمسار
    // Whisper اللي بيقطّع كل ٧ث فتتأخّر اللوحة. (نيّة #23: Deepgram → التشييك لحظي.)
    const dgKey = getDeepgramKey() || getActiveDeepgramKey();
    if (dgKey) {
      const ok = await startDeepgramPtt(dgKey);
      if (ok) { setPttEngine("deepgram"); return; }
      // فشل البدء → نكمّل بالمسارات التانية.
    }

    // Native (Capacitor)
    try {
      const { Capacitor } = await import("@capacitor/core");
      if (Capacitor.isNativePlatform()) {
        // لو المندوب مفعّل مفتاح Groq → تفريغ سحابي بـ Whisper (أدق بكتير من
        // المحرك المحلي). لو البدء فشل بنكمّل بالمحرك المحلي.
        const groqKey = getGroqKey();
        if (groqKey) {
          const ok = await startWhisperPtt(groqKey);
          if (ok) { setPttEngine("whisper"); return; }
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { SpeechRecognition } = (await import("@capacitor-community/speech-recognition")) as any;
        const perm = await SpeechRecognition.requestPermissions();
        // requestPermissions() resolves with a status — it does NOT throw when
        // denied. Ignoring that (as before) let the mic show "listening" forever
        // with zero result: start() below fails every time on denied permission,
        // and the loop's "never give up" retry swallows every failure silently.
        if (perm?.speechRecognition && perm.speechRecognition !== "granted") {
          setPttError("لازم تسمح للتطبيق باستخدام الميكروفون — من إعدادات الهاتف ← التطبيقات ← قناص اللوحات ← الأذونات.");
          stopPttTimer();
          setPttListening(false);
          isListeningRef.current = false;
          return;
        }
        // Continuous listening = a loop of one-shot recognitions. Android's
        // SpeechRecognizer needs a beat to reset between sessions; starting
        // again too fast throws ERROR_RECOGNIZER_BUSY. Every transient error
        // (busy / no-speech / silence) must NOT end the session — the mic only
        // stops when the USER presses stop (isListeningRef flips false). So we
        // never give up on transient errors — we just back off and keep looping.
        // But a run of NOTHING-but-errors isn't transient anymore (broken plugin,
        // unsupported locale, permission revoked mid-session) — that must surface
        // an error instead of spinning the mic forever with no feedback.
        setPttEngine("local");
        let consecutiveFailures = 0;
        const MAX_CONSECUTIVE_FAILURES = 10;
        while (isListeningRef.current) {
          try {
            const result = await SpeechRecognition.start({
              language: "ar-SA",
              maxResults: 5,          // get several hypotheses, keep the most plate-like
              partialResults: false,
              popup: false,
            });
            consecutiveFailures = 0;
            const text: string = pickBestHypothesis(result?.matches ?? []);
            if (text) {
              setPttLiveText(text);
              addPttResult(text);
            }
            // Let the recognizer fully reset before the next plate.
            await new Promise((r) => setTimeout(r, 250));
          } catch {
            // User pressed stop mid-session → exit cleanly.
            if (!isListeningRef.current) break;
            consecutiveFailures++;
            if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
              setPttError("التعرف الصوتي مش بيستجيب على جهازك — جرّب تحديث التطبيق من القائمة (☰) أو أعد تشغيل الميكروفون.");
              break;
            }
            // Transient error between plates → back off briefly and retry.
            await new Promise((r) => setTimeout(r, 350));
          }
        }
        stopPttTimer();
        setPttListening(false);
        isListeningRef.current = false;
        return;
      }
    } catch {}

    // Web fallback
    const recognition = createSpeechRecognition();
    if (!recognition) {
      setPttError("المتصفح لا يدعم التعرف الصوتي — استخدم Chrome أو Edge");
      setPttListening(false);
      isListeningRef.current = false;
      stopPttTimer();
      return;
    }

    recognition.lang = "ar-SA";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 5;   // get several hypotheses, keep the most plate-like
    recognitionRef.current = recognition;
    setPttEngine("local");

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interim = "";
      let finalText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          // Pick the plate-likeliest alternative, not just the first —
          // recognizer confidence breaks near-ties between plate-shaped ones.
          const alts: string[] = [];
          const confs: number[] = [];
          for (let a = 0; a < result.length; a++) {
            alts.push(result[a].transcript);
            confs.push(result[a].confidence);
          }
          finalText += pickBestHypothesis(alts, confs);
        } else {
          interim += result[0].transcript;
        }
      }
      setPttLiveText((finalText || interim).trim());
      if (finalText.trim()) addPttResult(finalText.trim());
    };

    recognition.onerror = (event: { error: string }) => {
      if (event.error !== "aborted" && event.error !== "no-speech") {
        setPttError(`خطأ: ${event.error}`);
      }
    };

    recognition.onend = () => {
      if (isListeningRef.current) {
        // Restart on a short delay — calling start() synchronously inside onend
        // can throw "already started" mid-teardown, which would silently end
        // the session after one plate. The delay lets it fully reset.
        setTimeout(() => {
          if (!isListeningRef.current) return;
          try { recognition.start(); } catch { setTimeout(() => { if (isListeningRef.current) { try { recognition.start(); } catch {} } }, 400); }
        }, 250);
      } else {
        setPttListening(false);
      }
    };

    recognition.start();
  }

  // 🛡️ أحدث نسخة من «إيقاف» — الخروج من الصفحة بيندهها (الغلاف القديم كان هيشوف أول رسمة بس).
  stopPttRef.current = stopPtt;
  async function stopPtt() {
    isListeningRef.current = false;
    stopVoicexRetry();                                 // إيقاف يدوي يلغي محاولات رجوع VoiceX
    pttPausedRef.current = false; setPttPaused(false); // إيقاف كامل — صفّر الإيقاف المؤقت
    setPttListening(false);
    setPttLiveText("");
    setPttEngine(null);
    setPttMicActive(false);
    stopPttTimer();

    // مسار VoiceX المستقل شغّال؟ وقّف المحرك (بيفلّش الإجماع + يقفل الميك).
    if (voicexEngineRef.current) {
      try { voicexEngineRef.current.stop(); } catch { /* ignore */ }
      voicexEngineRef.current = null;
      return;
    }

    // مسار Speechmatics شغّال؟ وقّفه وفلّش المحلّل.
    if (smHandleRef.current) {
      const h = smHandleRef.current;
      smHandleRef.current = null;
      try { await h!.stop(); } catch {}
      processWhisperText("", true);
      return;
    }

    // مسار Deepgram شغّال؟ وقّف المسجّل، اقفل السوكيت، وفلّش المحلّل.
    if (dgSocketRef.current || dgRecorderRef.current || dgStreamRef.current) {
      // احفظ صوت الجلسة للتدريب دلوقتي (قبل ما ننضّف) — عشان يفضل موجود حتى لو
      // المندوب خرج/قفل التطبيق قبل التصدير (المفتاح لو شغّال بس).
      void persistPttAudio();
      if (dgKeepAliveRef.current) { clearInterval(dgKeepAliveRef.current); dgKeepAliveRef.current = null; }
      if (dgMicPollRef.current) { clearInterval(dgMicPollRef.current); dgMicPollRef.current = null; }
      try { dgGateRef.current?.close(); } catch {}
      dgGateRef.current = null;
      try { dgRecorderRef.current?.stop(); } catch {}
      try { dgSocketRef.current?.send(JSON.stringify({ type: "CloseStream" })); } catch {}
      try { dgSocketRef.current?.close(); } catch {}
      try { dgStreamRef.current?.getTracks().forEach((t) => t.stop()); } catch {}
      dgRecorderRef.current = null; dgSocketRef.current = null; dgStreamRef.current = null;
      processWhisperText("", true); // flush أي لوحة مقطوعة في المحلّل
      return;
    }

    // مسار Whisper المتواصل شغّال؟ وقّف المؤقّت والمسجّل وفرّغ آخر مقطع (final).
    if (pttChunkTimerRef.current) {
      clearInterval(pttChunkTimerRef.current);
      pttChunkTimerRef.current = null;
      try {
        const { VoiceRecorder } = await import("@independo/capacitor-voice-recorder");
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let last: any = null;
        try { last = await VoiceRecorder.stopRecording(); } catch { /* مفيش مقطع أخير */ }
        if (last?.value?.recordDataBase64) {
          const text = await transcribeChunk(last.value.recordDataBase64, last.value.mimeType, getGroqKey());
          if (text) processWhisperText(text, true);
        } else {
          processWhisperText("", true); // flush أي بقايا في المحلّل
        }
      } catch { /* ignore */ }
      return;
    }

    try {
      const { Capacitor } = await import("@capacitor/core");
      if (Capacitor.isNativePlatform()) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { SpeechRecognition } = (await import("@capacitor-community/speech-recognition")) as any;
        try { await SpeechRecognition.stop(); } catch {}
        return;
      }
    } catch {}

    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
      recognitionRef.current = null;
    }
  }

  // ── IDB handlers ─────────────────────────────────────────────────────────
  async function handleParsed(table: ExcelTable, file: File) {
    const record: UploadedFileRecord = {
      key: "local:check",
      agentId: "local",
      slot: "check",
      fileName: file.name,
      headers: table.headers,
      rows: table.rows,
      uploadedAt: new Date().toISOString(),
      fileBlob: file,
    };
    await saveUploadedFile(record);
    // 📣 «الشيت اتغيّر» — صفحة «الجديد» بتقراها تلقائي. شوف lib/checkSheetSync.ts
    notifyCheckSheetChanged();
    // 📢 تشييك البرنامج: الأدمن ⇒ بيتبعت لكل المناديب · المندوب ⇒ بيشتغل على بتاعه (`lib/appCheck.ts`)
    void onUserCheckChanged();
    // المسئول: شيت التشييك ده لازم يوصل باقي المجموعة (لو خدمة «تشييك المجموعة»
    // مفتوحة). العضو مايرفعش من هنا للمجموعة — بيستقبل بس.
    // الدور بيتسأل وقت الرفع، والنتيجة بتبان للمسئول (نجح/فشل).
    setTeamCheckMsg(null);
    void shareCheckToTeamIfLeader(file, table.rows.length, () => {
      const pcol = detectPlateColumn(table.headers, table.rows);
      return pcol
        ? new Set(table.rows.map((r) => normalizePlate(bankPlateToArabic(String(r[pcol] ?? "")))).filter(Boolean)).size
        : 0;
    }).then((r) => setTeamCheckMsg(teamCheckShareMessage(r))).catch(() => {});
    setCheckTable(table);
    setCheckFile(file);
    const plate = detectPlateColumn(table.headers);
    setSelectedCheckCols(new Set(table.headers.filter((h) => h !== plate))); // كل الأعمدة تلقائياً
    clearAutoCheck();
    setManualInput("");
    setManualError(null);
    setManualResult(null);
    setCameraResult(null);
    // ⛔ **مابنمسحش لوحات المندوب هنا.** كان `setPttResults([])` — يعني رفع ملف
    // تشييك جديد كان بيضيّع كل اللوحات اللي سجّلها ولسه ما صدّرهاش، في صمت.
    // حالة «مطلوبة/غير مطلوبة» ممكن تبقى قديمة بعد تغيير الملف، لكن اللوحة
    // والموقع والوقت — شغل المندوب — مايتلمسوش.
  }

  /** رفع/تغيير ملف تشييك إضافي — بيتخزّن في سلوت `check-N` فيفضل بعد القفل. */
  async function handleExtraParsed(id: number, table: ExcelTable, file: File) {
    await saveUploadedFile({
      key: `local:check-${id}`, agentId: "local", slot: `check-${id}`,
      fileName: file.name, headers: table.headers, rows: table.rows,
      uploadedAt: new Date().toISOString(), fileBlob: file,
    });
    notifyCheckSheetChanged();
    void onUserCheckChanged();
    setExtraChecks((prev) => prev.map((e) => (e.id === id ? { ...e, table, file } : e)));
    const plate = detectPlateColumn(table.headers);
    setSelectedCheckCols((prev) => {
      const next = new Set(prev);
      for (const h of table.headers) if (h !== plate) next.add(h);
      return next;
    });
    clearAutoCheck();
  }

  /** مسح ملف إضافي — بيشيل المربع كمان (مش بيسيبه فاضي). */
  async function handleExtraClear(id: number) {
    // 📢 أصل كل ملف (من البرنامج ولا بتاعه) ووقت رفعه بيفضلوا مع إعادة الترقيم — وإلا ملف الأدمن كان هيتحسب «بتاعه»
    const origRecs = new Map<number, UploadedFileRecord | null>();
    for (const e of extraChecks) origRecs.set(e.id, await getUploadedFile("local", `check-${e.id}`).catch(() => null));
    const kept = extraChecks.filter((e) => e.id !== id);
    await deleteUploadedFile("local", `check-${id}`).catch(() => {});
    // السلوتات لازم تفضل متتابعة (`check-2`, `check-3`…) عشان قراءتها وقت
    // الفتح بتقف عند أول سلوت فاضي — فبنعيد كتابة اللي بعده بأرقام جديدة.
    for (const e of extraChecks) await deleteUploadedFile("local", `check-${e.id}`).catch(() => {});
    const renumbered = renumberCheckSlots(extraChecks, id);
    for (let i = 0; i < renumbered.length; i++) {
      const e = renumbered[i];
      if (!e.table || !e.file) continue;
      const orig = origRecs.get(kept[i]?.id ?? -1) ?? null;
      await saveUploadedFile({
        ...(orig ?? {}),
        key: `local:check-${e.id}`, agentId: "local", slot: `check-${e.id}`,
        fileName: e.file.name, headers: e.table.headers, rows: e.table.rows,
        uploadedAt: orig?.uploadedAt ?? new Date().toISOString(), fileBlob: e.file,
      });
    }
    setExtraChecks(renumbered);
    notifyCheckSheetChanged();
    void onUserCheckChanged();
    clearAutoCheck();
  }

  async function handleClear() {
    await deleteUploadedFile("local", "check");
    notifyCheckSheetChanged();
    // 📢 المندوب مسح بتاعه ⇒ تشييك البرنامج بيرجع لوحده · الأدمن ⇒ بيتمسح عند الكل
    void onUserCheckChanged();
    setCheckTable(null);
    setCheckFile(null);
    setSelectedCheckCols(new Set());
    clearAutoCheck();
    setManualInput("");
    setManualError(null);
    setManualResult(null);
    setCameraResult(null);
    // ⛔ نفس السبب: مسح **ملف التشييك** مايمسحش **لوحات المندوب**.
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-4">
      {/* ── شريط التبويبات — أول حاجة فوق في الصفحة (فوق مربع رفع الشيت) ── */}
      {/* المشترك صوت-فقط بقى بيتنقّل من الشريط التحتي (BottomNav) زي قناص، فبنخفي
          الشريط اللي فوق عنه. العادي زي ما هو. voiceOnly=null (تحميل) → نسيبه ظاهر. */}
      {checkTable && voiceOnly !== true && (() => {
        // العادي: يدوي/كاميرا/صوتي/شاص/السجلات. تبويب الصوت بيتشال لو الصوت مقفول
        // عن المشترك، وعدد الأعمدة بيتحسب من عدد التبويبات الظاهرة فعلاً.
        const tabs = (voiceOnly
          ? ([
              { key: "manual", Icon: Type, label: "يدوي" },
              { key: "chassis", Icon: Barcode, label: "شاص" },
              { key: "cert", Icon: FileText, label: "شهايد" },
              { key: "ptt", Icon: Mic, label: "صوتي" },
              { key: "sheet", Icon: ClipboardCheck, label: "السجلات" },
              { key: "sort", Icon: ListFilter, label: "فرز" },
            ] as const)
          : ([
              { key: "manual", Icon: Type, label: "يدوي" },
              { key: "camera", Icon: Camera, label: "كاميرا" },
              { key: "ptt", Icon: Mic, label: "صوتي" },
              { key: "chassis", Icon: Barcode, label: "شاص" },
              { key: "sheet", Icon: ClipboardCheck, label: "السجلات" },
            ] as const)
        ).filter((t) => t.key !== "ptt" || (voiceAllowed !== false && sawtiShown))
          .filter((t) => !lockedTabs.has(t.key as "sheet" | "sort"));
        const cols = tabs.length >= 6 ? "grid-cols-6"
          : tabs.length === 5 ? "grid-cols-5"
          : tabs.length === 4 ? "grid-cols-4"
          : tabs.length === 3 ? "grid-cols-3" : "grid-cols-2";
        return (
        <div className={`grid gap-1.5 rounded-2xl border border-border bg-surface-2 p-2 shadow-lg ${cols}`}>
          {tabs.map(({ key, Icon, label }) => (
            <button
              key={key}
              onClick={() => setMode(key)}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl py-3.5 text-xs font-bold transition ${
                mode === key ? "bg-primary text-night shadow-md" : "text-muted"
              }`}
            >
              <Icon size={17} />
              {label}
            </button>
          ))}
        </div>
        );
      })()}

      {/* ── ملف التشييك (سماوي بحواف مظلّلة — بيبان اسم الشيت وعدد اللوحات) ── */}
      <FileUploadBox
        title="ملف التشييك"
        hint="القائمة المرجعية للبحث"
        parsedFile={checkFile}
        parsedRowCount={checkTable?.rows.length ?? null}
        plateCount={checkIndex.size}
        onParsed={handleParsed}
        onClear={handleClear}
        showReplaceButtons
        sky
      />
      {/* 📢 «شغّال على تشييك البرنامج» / «على تشييكك» — للي الميزة شغّالة عندهم بس */}
      <AppCheckBadge />
      {teamCheckMsg && (
        <p className={`px-0.5 text-[11px] font-bold ${teamCheckMsg.startsWith("✅") ? "text-primary" : "text-danger"}`}>
          {teamCheckMsg}
        </p>
      )}

      {/* ── ملفات تشييك إضافية ───────────────────────────────────────────────
          بتشتغل مع الأساسي **كأنهم شيت واحد**: يدوي · صوتي · كاميرا · شاص.
          لازمتها إن إحالة جديدة تنزل ومش موجودة في ملف التشييك المرفوع. */}
      {extraChecks.map((ex, i) => (
        <div key={ex.id} className="flex flex-col gap-1">
          {/* شيل المربع نفسه — لازم يشتغل حتى والمربع **فاضي**، وإلا المندوب
              يفتح مربع بالغلط ومايقدرش يقفله. */}
          <button
            onClick={() => {
              if (ex.file && !confirm(`متأكد تشيل «ملف تشييك ${i + 2}»؟`)) return;
              void handleExtraClear(ex.id);
            }}
            className="flex items-center gap-1 self-start rounded-lg px-2 py-1 text-[11px] font-bold text-muted transition hover:text-danger"
            title="شيل المربع ده">
            <X size={12} /> شيل المربع
          </button>
          <FileUploadBox
            title={`ملف تشييك ${i + 2}`}
            hint="بيشتغل مع ملف التشييك الأساسي"
            parsedFile={ex.file}
            parsedRowCount={ex.table?.rows.length ?? null}
            onParsed={(t, f) => void handleExtraParsed(ex.id, t, f)}
            onClear={() => void handleExtraClear(ex.id)}
            showReplaceButtons
            sky
          />
        </div>
      ))}

      {checkTable && (
        <button
          onClick={() => setExtraChecks((prev) => [...prev, { id: prev.length + 2, table: null, file: null }])}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-primary/50 py-2.5 text-xs font-bold text-primary transition hover:bg-primary/5 active:scale-[0.99]">
          <Plus size={15} /> إضافة ملف تشييك
        </button>
      )}

      {/* 📢 الأدمن: كام مندوب قاري تشييك البرنامج وكام مش شغّال بيه */}
      <AppCheckReportCard />

      {/* ── حالة الـ GPS — ثابتة فوق (sticky) واللوحات بتعدّي تحتها. بتظهر في كل
             التبويبات ما عدا «السجلات» و«فرز». المربع كله ملوّن حسب قوة الإشارة
             (ممتازة=أخضر · متوسطة=برتقالي · ضعيفة=أحمر) والدوسة في أي مكان فيه
             بتعمل تحديث. #7/#10/#11/#12/#14 ── */}
      {mode !== "sheet" && mode !== "sort" && mode !== "cert" && (() => {
        const lvl = gps ? gpsAccuracyLevel(gps.accuracy) : null;
        // ألوان المربع كله حسب القوة (بطلب المندوب): ممتازة أخضر، متوسطة برتقالي، ضعيفة/مفيش أحمر.
        const boxTone = !gps
          ? "border-red-500/60 bg-red-500/15 text-red-500"
          : lvl === "good" ? "border-green-500/60 bg-green-500/15 text-green-500"
          : lvl === "ok" ? "border-orange-500/60 bg-orange-500/15 text-orange-500"
          : "border-red-500/60 bg-red-500/15 text-red-500";
        return (
        <div className="sticky top-20 z-20 -mx-4 flex flex-col gap-1.5 bg-night px-4 pb-1.5 pt-1">
          <button onClick={() => setGpsBoxOpen((v) => !v)} className="flex items-center gap-2 self-start text-xs font-bold text-ink">
            حالة الـ GPS
            <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${gps ? "bg-primary/15 text-primary" : "bg-danger/15 text-danger"}`}>
              {gps ? <><Wifi size={11} /> متصل</> : <><WifiOff size={11} /> غير متصل</>}
            </span>
            <ChevronDown size={14} className={`text-muted transition-transform duration-200 ${gpsBoxOpen ? "rotate-180" : ""}`} />
          </button>

          {/* زرار «تسجيل الموقع» — شغّال مع اليدوي والصوتي (والكاميرا). مقفول =
              السيارة تتشيّك وتتسجّل من غير موقع. بيفضل محفوظ بعد قفل التطبيق،
              وظاهر برّه المربع المطوي عشان المندوب يشوف حالته من غير ما يفتحه. */}
          <button onClick={toggleGpsOff}
            title={gpsOff ? "الموقع مقفول — دوس عشان يرجع" : "الموقع شغّال — دوس عشان تقفله"}
            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-right transition active:scale-[0.99] ${
              gpsOff ? "border-danger/50 bg-danger/10 text-danger" : "border-border bg-surface-2 text-muted"
            }`}>
            <span className="flex items-center gap-1.5 text-[12px] font-bold">
              {gpsOff ? <MapPinOff size={14} /> : <MapPin size={14} />}
              {gpsOff ? "تسجيل الموقع مقفول — السيارات هتتسجّل بدون موقع" : "تسجيل الموقع شغّال"}
            </span>
            {/* مفتاح شكله واضح من نظرة */}
            <span className={`relative h-5 w-9 shrink-0 rounded-full transition ${gpsOff ? "bg-danger/40" : "bg-primary/40"}`}>
              <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${gpsOff ? "right-0.5" : "left-0.5"}`} />
            </span>
          </button>
          {gpsBoxOpen && (
            <>
            {/* المربع كله زرّ تحديث — دوسة في أي مكان بتحدّث الموقع */}
            <button onClick={refreshGps} disabled={gpsRefreshing} title="دوس في أي مكان لتحديث الموقع"
              className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-right transition active:scale-[0.99] disabled:opacity-70 ${boxTone}`}>
              <MapPin size={15} className="shrink-0" />
              <div className="flex-1 min-w-0">
                <p className={`truncate text-xs font-bold ${gps ? "text-ink" : ""}`}>
                  {gps ? gpsAddress : "الموقع مش متقري — دوس تحديث"}
                </p>
                {gps && (() => {
                  const hint = lvl === "good" ? "دقة ممتازة"
                    : lvl === "ok" ? "دقة متوسطة — لو الموقع غلط دوس تحديث"
                    : "دقة ضعيفة — استنى ثانية أو دوس تحديث";
                  return (
                    <p className="text-[11px]">
                      {gps.lat.toFixed(5)}°N, {gps.lng.toFixed(5)}°E • <span className="font-bold">±{Math.round(gps.accuracy)}م</span>
                      <span className="block font-bold">{hint}</span>
                    </p>
                  );
                })()}
              </div>
              <RefreshCw size={16} className={`shrink-0 ${gpsRefreshing ? "animate-spin" : ""}`} />
            </button>
            {/* سبب فشل «تحديث» — لازم يبان، وإلا الزرار يبان كأنه مايعملش حاجة. */}
            {gpsMsg && (
              <p className="rounded-xl border border-warning/50 bg-warning/10 px-3 py-2 text-[12px] font-bold leading-relaxed text-warning" dir="rtl">
                {gpsMsg}
              </p>
            )}
            </>
          )}
        </div>
        );
      })()}

      {/* ── No file notice ── */}
      {!checkTable && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-400">
          ارفع ملف التشييك أولاً لتفعيل البحث
        </div>
      )}

      {/* ── تبويب «فرز» — للمشترك صوت-فقط بس (بديل صفحة الفرز الأساسية) ──
          مابقاش مشروط بملف التشييك: داتا المجموعة ومربع رفعها (لو هو المسئول)
          لازم يوصلوه حتى لو لسه مارفعش ملف تشييك. */}
      {voiceOnly && mode === "sort" && !lockedTabs.has("sort") && (
        <VoiceOnlySort checkTable={checkTable} />
      )}

      {/* ── تبويب «شهايد» لمشتركين الصوت فقط: «شهايد النهارده» فوق البحث (المالك ٥ أكتوبر ٢٠٢٦: «نضيف
          كمان الميزة دي ل مشتركين الصوت فقط في الصفحه اللي فيها بحث علي الشهايد») — على داتا المجموعة
          وسجلاتهم. مش مشروط بملف التشييك (عمود «الحالة» بس اللي بيحتاجه). مع «انشر للكل». ── */}
      {voiceOnly && mode === "cert" && DAILY_CERTS_FOR_ALL && (
        <DailyCertSort variant="team" isSuper={isSuper} />
      )}

      {/* ── تبويب «شهايد» — نفس البحث عن الشهادة اللي في صفحة المطلوب ── */}
      {checkTable && mode === "cert" && (
        <CertificateSearch />
      )}

      {/* ── محتوى التبويب (الشريط نفسه اتنقل فوق الصفحة) ── */}
      {checkTable && mode !== "sort" && mode !== "cert" && (
        <>
          {/* «مزامنة» + «أضف لخانة الداتا» — يظهروا في تبويب السجلات فقط */}
          {mode === "sheet" && scopeMine && (
            <div className="flex flex-wrap justify-end gap-2">
              {(memberLocks.sort || memberLocks.download) ? null : recordsLinkedUi ? (
                <button onClick={() => { unlinkRecords(); setRecordsLinkedUi(false); }}
                  className="flex items-center gap-1.5 rounded-lg border border-green-600/40 bg-green-600/10 px-3 py-1.5 text-xs font-bold text-green-700 transition hover:bg-green-600/20"
                  title="سجلاتك مربوطة بخانة الداتا في الفرز — اضغط للفصل">
                  <Check size={13} /> مربوطة بالفرز — فصل
                </button>
              ) : (
                <button onClick={() => setShowRecordsChooser(true)} disabled={fieldEntries.length === 0}
                  className="flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary/20 disabled:opacity-50"
                  title="ضيف شيت السجلات لخانة الداتا في صفحة الفرز عشان تفرز عليه من غير تنزيل ورفع">
                  <Download size={13} /> أضف لخانة الداتا
                </button>
              )}
              <button onClick={handleSyncRecords} disabled={syncingRecords}
                className="flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary/20 disabled:opacity-50">
                <RefreshCw size={13} className={syncingRecords ? "animate-spin" : ""} />
                {syncingRecords ? "جارٍ..." : "مزامنة"}
              </button>
            </div>
          )}

          {/* نافذة اختيار وجهة السجلات في خانة الداتا (تحمي داتا المندوب المثبّتة) */}
          {showRecordsChooser && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowRecordsChooser(false)}>
              <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-4 text-right shadow-xl" onClick={(e) => e.stopPropagation()}>
                <h3 className="mb-1 text-sm font-bold text-ink">أضف سجلاتك لخانة الداتا</h3>
                <p className="mb-3 text-[11px] leading-relaxed text-muted">
                  هتظهر سجلاتك في صفحة الفرز كخانة داتا وتقدر تفرز عليها أي إحالة، وبتتحدّث
                  تلقائياً. اختار مكانها:
                </p>
                <div className="flex flex-col gap-2">
                  <button onClick={() => chooseRecordsTarget("extra")}
                    className="rounded-xl border border-primary/40 bg-primary/5 px-3 py-2.5 text-right transition hover:bg-primary/10">
                    <span className="block text-xs font-bold text-ink">مربع داتا إضافي</span>
                    <span className="block text-[11px] text-muted">يتضاف جنب داتاك المثبّتة من غير ما يلغيها (الأأمن).</span>
                  </button>
                  <button onClick={() => chooseRecordsTarget("main")}
                    className="rounded-xl border border-border px-3 py-2.5 text-right transition hover:border-primary/40">
                    <span className="block text-xs font-bold text-ink">مربع الداتا الأساسي</span>
                    <span className="block text-[11px] text-muted">لو مفيش عندك داتا مرفوعة. لو عندك، سجلاتك تتضاف من غير ما تلغيها.</span>
                  </button>
                </div>
                <button onClick={() => setShowRecordsChooser(false)}
                  className="mt-3 w-full rounded-lg border border-border py-2 text-xs font-bold text-muted transition hover:text-ink">
                  إلغاء
                </button>
              </div>
            </div>
          )}

          {/* ── Manual ── */}
          {mode === "manual" && (
            <div className="flex flex-col gap-3">
              {/* مربع «اسم الشارع» — المندوب بيكتبه بإيده، ويتختم على كل لوحة
                  من لحظة كتابته. فاضي = مايتكتبش حاجة. */}
              <div className="w-full" dir="rtl">
                <label className="mb-1 block text-xs font-bold text-muted">اسم الشارع</label>
                <input
                  value={streetName}
                  onChange={(e) => { const v = e.target.value; setStreetName(v); streetRef.current = v; saveStreetName(v); }}
                  placeholder="اكتب اسم الشارع (اختياري) — هيتحط على اللوحات الجاية"
                  className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div className="flex gap-2">
                <input
                  ref={manualInputRef}
                  type="text"
                  inputMode={manualKbMode}
                  placeholder="مثال: ق ن ص 1 2 3 4"
                  value={manualInput}
                  onChange={(e) => handleManualChange(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void handleManualSearch(); } }}
                  maxLength={7}
                  className={`flex-1 rounded-xl border bg-surface-2 px-3 py-2.5 text-base text-ink placeholder:text-muted focus:outline-none ${
                    manualError ? "border-danger focus:border-danger" : "border-border focus:border-primary"
                  }`}
                  dir="rtl"
                  autoComplete="off"
                />
                <button
                  onClick={() => void handleManualSearch()}
                  disabled={!manualInput.trim() || !!manualError}
                  className="rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-night transition disabled:opacity-40 active:scale-95"
                >
                  تشييك
                </button>
              </div>

              {/* زر تشغيل/إيقاف: الكيبورد يقلب أرقام تلقائي بعد الحروف — بينوّر لما يشتغل */}
              <button
                type="button"
                onClick={() => { const v = !smartKb; setSmartKb(v); writeSmartKeyboard(v); }}
                className={`flex select-none items-center gap-2 self-start rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                  smartKb ? "border-brand bg-brand/15 text-brand" : "border-border bg-surface-2 text-muted"
                }`}
              >
                <span className={`h-2.5 w-2.5 rounded-full transition ${smartKb ? "bg-brand shadow-[0_0_6px] shadow-brand" : "bg-muted/40"}`} />
                قلب الأرقام تلقائي {smartKb ? "(مشغّل)" : "(متوقف)"}
              </button>

              {/* Error with dismiss button */}
              {manualError && (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-danger/10 px-3 py-2">
                  <p className="text-xs text-danger">{manualError}</p>
                  <button onClick={dismissManualError} className="shrink-0 text-danger hover:text-danger/70 transition">
                    <X size={14} />
                  </button>
                </div>
              )}


              {manualResult?.found && (
                <ResultCard result={manualResult} plateCol={checkPlateCol} selectedCols={selectedCheckCols} priorCheck={findDuplicateEntry(fieldEntries, manualResult.plate)} />
              )}

              {/* قائمة الشغل اليدوية (محلية — تتصدّر للسجلات بالزر تحت) */}
              {manualDraft.length > 0 && (() => {
                const draftCell = (e: FieldCheckEntry, field: string) => {
                  const cur = field === "plate" ? e.plate : (e.row[field] || "");
                  if (draftEdit?.id === e.id && draftEdit.field === field) {
                    return (
                      <span className="inline-flex items-center gap-1">
                        <input dir="rtl" value={draftEditValue}
                          onChange={(ev) => setDraftEditValue(
                            field === "plate"
                              ? ev.target.value.toUpperCase().split("").map((c) => EN_TO_AR[c] ?? c).join("")
                              : ev.target.value
                          )}
                          onKeyDown={(ev) => { if (ev.key === "Enter") applyDraftEdit(); if (ev.key === "Escape") setDraftEdit(null); }}
                          autoFocus className="w-24 rounded border border-primary bg-surface-2 px-2 py-1 text-ink outline-none" />
                        <button onClick={applyDraftEdit} className="text-brand"><Check size={14} /></button>
                        <button onClick={() => setDraftEdit(null)} className="text-muted"><X size={14} /></button>
                      </span>
                    );
                  }
                  return (
                    <span className="inline-flex items-center gap-1.5">
                      {field === "plate" ? e.plate : (cur || "—")}
                      <button onClick={() => startDraftEdit(e.id, field, cur)} className="text-muted hover:text-primary transition" title="تعديل"><Pencil size={12} /></button>
                    </span>
                  );
                };
                const allSel = manualSel.size === manualDraft.length && manualDraft.length > 0;
                return (
                  <div className="flex flex-col gap-2 pt-2 border-t border-border">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted">{manualDraft.length} لوحة في القائمة</span>
                      {/* «تحديد الكل» على اليمين والزوم على الشمال (بطلب المستخدم) */}
                      <div className="flex items-center gap-1.5">
                        <button onClick={toggleManualSelAll} className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-xs text-muted hover:text-ink transition">
                          {allSel ? <CheckSquare size={13} className="text-primary" /> : <Square size={13} />}
                          {allSel ? "إلغاء الكل" : "تحديد الكل"}
                        </button>
                        <ZoomControl zoom={manualZoom} setZoom={setManualZoom} />
                      </div>
                    </div>
                    <div ref={manualPinchRef} className="overflow-auto rounded-xl border border-border" style={{ maxHeight: "45vh", touchAction: "pan-x pan-y" }}>
                      <table className="border-collapse w-full" style={{ direction: "rtl", fontSize: `${zoomFontPx(manualZoom)}px` }}>
                        <thead className="sticky top-0 z-10">
                          <tr className="bg-surface-2 text-muted">
                            <th className="border-b border-l border-border px-2 py-2 text-center font-bold whitespace-nowrap">☐</th>
                            <th className="border-b border-l border-border px-2 py-2 text-center font-bold whitespace-nowrap">إجراءات</th>
                            <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">رقم اللوحة</th>
                            <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">النوع</th>
                            <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">اسم الشارع</th>
                            <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">الحي-الشارع</th>
                            <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">ملاحظات</th>
                            <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap" data-loc>GPS</th>
                            <th className="border-b border-border px-3 py-2 text-right font-bold whitespace-nowrap">التاريخ</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sortNear(manualDraft).map((e, i) => {
                            const matched = isDraftMatched(e);
                            const sel = manualSel.has(e.id);
                            const dup = dupeBg(e.plate);
                            const rowBg = sel ? "bg-primary/15" : dup || (matched ? "bg-brand/10" : i % 2 === 0 ? "bg-surface" : "bg-surface-2/40");
                            return (
                            <tr key={e.id} title={dup ? DUPE_TITLE : undefined} className={`border-b border-border ${rowBg}`}>
                              <td className="border-l border-border px-2 py-2 text-center">
                                <button onClick={() => toggleManualSel(e.id)} className="text-muted hover:text-primary transition">
                                  {sel ? <CheckSquare size={14} className="text-primary" /> : <Square size={14} />}
                                </button>
                              </td>
                              {/* #8 — مسح بس (اتشال النسخ والمشاركة بطلب المندوب) */}
                              <td className="border-l border-border px-2 py-2">
                                <div className="flex items-center gap-2 whitespace-nowrap">
                                  <span className="text-[11px] font-bold text-muted">{i + 1}</span>
                                  <button onClick={() => deleteDraftEntry(e.id)} className="text-muted hover:text-danger transition" title="مسح"><Trash2 size={13} /></button>
                                </div>
                              </td>
                              {/* #9 — خط اللوحة أكبر ٣ مرات لسهولة القراءة في الميدان */}
                              <td className={`border-l border-border px-3 py-2 whitespace-nowrap font-bold ${matched ? "text-brand" : "text-ink"}`} style={{ fontSize: "3em" }}>
                                {draftCell(e, "plate")}
                              </td>
                              <td className="border-l border-border px-3 py-2 whitespace-nowrap text-ink"><VehicleTypeSelect value={e.row["النوع"] ?? ""} onChange={(code) => setManualDraftType(e.id, code)} /></td>
                              <td className="border-l border-border px-3 py-2 whitespace-nowrap text-ink">{e.row[STREET_KEY] ?? ""}</td>
                              <td className="border-l border-border px-3 py-2 whitespace-nowrap text-muted">{areaOf(e.row)}</td>
                              <td className="border-l border-border px-3 py-2 whitespace-nowrap text-ink">{draftCell(e, "ملاحظات")}</td>
                              <td data-loc className="border-l border-border px-3 py-2">
                                {e.mapsLink ? (
                                  <a href={e.mapsLink} target="_blank" rel="noopener noreferrer" className="flex items-center gap-0.5 text-primary underline whitespace-nowrap"><MapPin size={10} /> خريطة</a>
                                ) : <span className="text-muted text-[10px] animate-pulse">جاري...</span>}
                              </td>
                              <td className="border-l border-border px-3 py-2 whitespace-nowrap text-muted">{formatDate(e.checkedAt)}</td>
                            </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* شريط جماعي — يظهر لما يبقى فيه محدّد */}
                    {manualSel.size > 0 && (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2">
                        <span className="text-xs font-bold text-ink">{manualSel.size} محددة</span>
                        <div className="flex gap-2">
                          <button onClick={shareManualSelected} className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-night transition hover:bg-primary/90"><Share2 size={13} /> واتساب</button>
                          <button onClick={deleteManualSelected} className="flex items-center gap-1.5 rounded-lg border border-danger/50 bg-danger/10 px-3 py-1.5 text-xs font-bold text-danger transition hover:bg-danger/20"><Trash2 size={13} /> مسح</button>
                        </div>
                      </div>
                    )}

                    <AutoExportToggle on={autoExport} onToggle={toggleAutoExport} waiting={autoWaiting} />

                    {/* تصدير للسجلات — الشيت الموحّد الوحيد لكل طرق التشييك */}
                    <button
                      onClick={() => void withExportLock(() => exportManualDraft())}
                      disabled={manualExporting || exportBusy}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-primary bg-primary/10 py-2.5 text-sm font-bold text-primary transition disabled:opacity-40 active:scale-95"
                    >
                      <Download size={16} /> {manualExporting ? "جاري التصدير..." : `تصدير ${manualDraft.length} لوحة للسجلات`}
                    </button>
                    <button
                      onClick={clearAllManualDraft}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-danger/50 bg-danger/10 py-2.5 text-sm font-bold text-danger transition active:scale-95"
                    >
                      <Trash2 size={16} /> مسح الكل
                    </button>
                  </div>
                );
              })()}

            </div>
          )}

          {/* ── Camera ── */}
          {mode === "camera" && (
            <div className="flex flex-col gap-3">
              {/* Hidden inputs */}
              <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleCameraCapture} />
              <input ref={galleryInputRef} type="file" accept="image/*" className="hidden" onChange={handleCameraCapture} />

              {/* ── Live viewfinder ── */}
              {liveStream && !cameraImage && (
                <div className="relative overflow-hidden rounded-xl bg-black" style={{ aspectRatio: "4/3" }}>
                  <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />

                  {/* Dark mask outside the plate zone (29% top/bottom, 5% sides) */}
                  <div className="absolute pointer-events-none bg-black/55" style={{ top: 0, left: 0, right: 0, height: "29%" }} />
                  <div className="absolute pointer-events-none bg-black/55" style={{ bottom: 0, left: 0, right: 0, top: "71%" }} />
                  <div className="absolute pointer-events-none bg-black/55" style={{ top: "29%", bottom: "29%", left: 0, width: "5%" }} />
                  <div className="absolute pointer-events-none bg-black/55" style={{ top: "29%", bottom: "29%", right: 0, width: "5%" }} />

                  {/* Plate zone border */}
                  <div className="absolute pointer-events-none border-2 border-white" style={{ top: "29%", left: "5%", right: "5%", bottom: "29%" }} />

                  {/* Corner accents */}
                  {[["top-[29%] left-[5%]","border-t-2 border-l-2"],["top-[29%] right-[5%]","border-t-2 border-r-2"],["bottom-[29%] left-[5%]","border-b-2 border-l-2"],["bottom-[29%] right-[5%]","border-b-2 border-r-2"]].map(([pos,border],i) => (
                    <div key={i} className={`absolute pointer-events-none w-5 h-5 border-brand ${pos} ${border}`} />
                  ))}

                  {/* Guide label */}
                  <p className="absolute pointer-events-none text-white/80 text-[11px] font-bold w-full text-center" style={{ top: "22%" }}>
                    وجّه اللوحة داخل الإطار
                  </p>

                  {/* Capture button */}
                  <button onClick={captureFromLive}
                    className="absolute bottom-4 left-1/2 -translate-x-1/2 flex h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-white/25 active:scale-95 transition">
                    <Camera size={26} className="text-white" />
                  </button>

                  {/* Close */}
                  <button onClick={closeLiveCamera} className="absolute right-2 top-2 rounded-full bg-black/60 p-1.5">
                    <X size={14} className="text-white" />
                  </button>
                </div>
              )}

              {/* ── No stream, no image: two entry points ── */}
              {!liveStream && !cameraImage && (
                <div className="flex gap-2">
                  <button
                    onClick={openLiveCamera}
                    disabled={cameraLoading}
                    className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-surface-2 py-8 text-muted transition active:scale-95"
                  >
                    <Camera size={26} />
                    <span className="text-xs font-medium">كاميرا</span>
                  </button>
                  <button
                    onClick={() => galleryInputRef.current?.click()}
                    disabled={cameraLoading}
                    className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-surface-2 py-8 text-muted transition active:scale-95"
                  >
                    <Images size={26} />
                    <span className="text-xs font-medium">المعرض</span>
                  </button>
                </div>
              )}

              {/* ── Captured image (after OCR) ── */}
              {cameraImage && (
                <div className="relative overflow-hidden rounded-xl border border-border">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={cameraImage} alt="لوحة" className="w-full object-cover max-h-48" />
                  {cameraLoading && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60">
                      <Loader2 size={28} className="animate-spin text-white" />
                      <span className="text-sm text-white">جاري قراءة اللوحة...</span>
                    </div>
                  )}
                  {!cameraLoading && (
                    <button onClick={resetCamera} className="absolute right-2 top-2 rounded-full bg-black/60 p-1.5">
                      <X size={14} className="text-white" />
                    </button>
                  )}
                </div>
              )}

              {!cameraLoading && cameraImage && (
                <div className="flex gap-2">
                  <button onClick={openLiveCamera}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-2 py-2.5 text-sm text-muted">
                    <Camera size={14} /> كاميرا
                  </button>
                  <button onClick={() => galleryInputRef.current?.click()}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-2 py-2.5 text-sm text-muted">
                    <Images size={14} /> المعرض
                  </button>
                  <button onClick={resetCamera}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-danger/40 bg-danger/10 py-2.5 text-sm font-bold text-danger active:scale-95 transition">
                    <Trash2 size={14} /> مسح
                  </button>
                </div>
              )}

              {cameraError && <p className="text-center text-xs text-danger">{cameraError}</p>}

              {/* Editable plate + search */}
              {!cameraLoading && cameraImage && (
                <div className="flex gap-2 items-center">
                  <input dir="rtl" value={cameraInputPlate}
                    onChange={(e) => { const v = e.target.value.toUpperCase().split("").map((c) => EN_TO_AR[c] ?? c).join(""); setCameraInputPlate(v); }}
                    placeholder="اكتب أو صحّح رقم اللوحة..."
                    className="flex-1 rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-sm text-center focus:border-brand outline-none"
                  />
                  <button
                    onClick={() => { const v = cameraInputPlate.trim(); if (!v) return; setCameraError(null); const result = searchInCheck(v); setCameraResult(result); if (result) { saveHitWithGps(result); void getCurrentGps().then(setCameraGps); } }}
                    className="rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-white active:scale-95 transition shrink-0"
                  >
                    بحث
                  </button>
                </div>
              )}

              {!cameraLoading && cameraRawText && (
                <p className="text-center text-[10px] text-muted" dir="ltr">
                  <span className="font-mono">{cameraRawText.slice(0, 120)}</span>
                </p>
              )}

              {cameraResult && <ResultCard result={cameraResult} plateCol={checkPlateCol} selectedCols={selectedCheckCols} onExport={async (r) => { await exportToFieldCheck(r, "camera", cameraGps); const id = lastHitIdRef.current ?? manualHits.find((h) => plateKey(h.plate) === plateKey(r.plate) && !hitsExportedIds.has(h.id))?.id; if (id) setHitsExportedIds((s) => new Set(s).add(id)); }} onShare={shareCameraResult} priorCheck={cameraResult.found ? findDuplicateEntry(fieldEntries, cameraResult.plate) : undefined} />}
            </div>
          )}

          {/* ── Chassis (شاص) ── */}
          {mode === "chassis" && (
            <div className="flex flex-col gap-3">
              <input ref={chassisCamInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleChassisCapture} />
              <input ref={chassisGalInputRef} type="file" accept="image/*" className="hidden" onChange={handleChassisCapture} />

              <p className="text-center text-xs text-muted">صوّر رقم الشاصي (VIN) أو ارفع صورة أو اكتبه — ويتشيّك على عمود الهيكل في كل ورقات ملف التشييك.</p>
              {chassisBuilding && (
                <p className="text-center text-xs font-bold text-primary animate-pulse">جاري تجهيز فهرس الشاص من ملف التشييك…</p>
              )}
              {checkTable && !chassisBuilding && !chassisSheetFound && (
                <p className="text-center text-xs text-alert">⚠️ مفيش عمود شاصي/هيكل في ملف التشييك — هيقرا الرقم بس من غير تشييك.</p>
              )}

              {!cameraImage && (
                <div className="flex gap-2">
                  <button onClick={() => chassisCamInputRef.current?.click()} disabled={cameraLoading}
                    className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-surface-2 py-8 text-muted transition active:scale-95">
                    <Camera size={26} />
                    <span className="text-xs font-medium">صوّر الشاصي</span>
                  </button>
                  <button onClick={() => chassisGalInputRef.current?.click()} disabled={cameraLoading}
                    className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-surface-2 py-8 text-muted transition active:scale-95">
                    <Images size={26} />
                    <span className="text-xs font-medium">ارفع صورة</span>
                  </button>
                </div>
              )}

              {cameraImage && (
                <div className="relative overflow-hidden rounded-xl border border-border">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={cameraImage} alt="شاصي" className="w-full object-cover max-h-48" />
                  {cameraLoading && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60">
                      <Loader2 size={28} className="animate-spin text-white" />
                      <span className="text-sm text-white">جاري قراءة الشاصي...</span>
                    </div>
                  )}
                  {!cameraLoading && (
                    <button onClick={resetCamera} className="absolute right-2 top-2 rounded-full bg-black/60 p-1.5">
                      <X size={14} className="text-white" />
                    </button>
                  )}
                </div>
              )}

              {!cameraLoading && cameraImage && (
                <div className="flex gap-2">
                  <button onClick={() => chassisCamInputRef.current?.click()} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-2 py-2.5 text-sm text-muted"><Camera size={14} /> كاميرا</button>
                  <button onClick={() => chassisGalInputRef.current?.click()} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-2 py-2.5 text-sm text-muted"><Images size={14} /> المعرض</button>
                  <button onClick={resetCamera} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-danger/40 bg-danger/10 py-2.5 text-sm font-bold text-danger active:scale-95 transition"><Trash2 size={14} /> مسح</button>
                </div>
              )}

              {cameraError && <p className="text-center text-xs text-danger">{cameraError}</p>}

              <div className="flex gap-2 items-center">
                <input dir="ltr" value={cameraInputPlate}
                  onChange={(e) => setCameraInputPlate(e.target.value.toUpperCase())}
                  placeholder="اكتب الشاصي كامل أو آخر حرف + آخر أرقامه..."
                  className="flex-1 rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-sm text-center font-mono focus:border-brand outline-none"
                />
                <button
                  onClick={() => {
                    const v = cameraInputPlate.trim();
                    if (!v) return;
                    setCameraError(null);
                    // #22 — تطابق تام الأول؛ لو مالقاش، بحث بآخر الشاص (آخر حرف + آخر أرقام).
                    const exact = matchChassis(v, chassisIndex);
                    if (exact.found) { onChassisResult(v, exact); return; }
                    const suf = searchChassisBySuffix(v, chassisIndex);
                    if (suf.length === 1) {
                      onChassisResult(v, { found: true, matchType: "partial", normalized: normalizeChassis(v), row: suf[0] });
                    } else if (suf.length > 1) {
                      setCameraError(`فيه ${suf.length} أرقام هيكل بتنتهي بنفس اللي كتبته — اكتب حروف/أرقام أكتر`);
                      onChassisResult(v, exact);
                    } else {
                      onChassisResult(v, exact);
                    }
                  }}
                  className="rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-white active:scale-95 transition shrink-0"
                >بحث</button>
              </div>

              {!cameraLoading && cameraRawText && (
                <p className="text-center text-[10px] text-muted" dir="ltr"><span className="font-mono">{cameraRawText.slice(0, 120)}</span></p>
              )}

              {cameraChassisResult && (
                <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
                  {/* رأس: رقم الشاص + الحالة */}
                  <div className={`flex items-center justify-between gap-2 px-4 py-3 ${cameraChassisResult.match.found ? "bg-danger/10" : "bg-brand/10"}`}>
                    <span className="font-mono text-sm font-bold break-all" dir="ltr">{cameraChassisResult.vin}</span>
                    <span className={`flex shrink-0 items-center gap-1 text-sm font-bold ${cameraChassisResult.match.found ? "text-danger" : "text-brand"}`}>
                      {cameraChassisResult.match.found ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
                      {cameraChassisResult.match.found
                        ? (cameraChassisResult.match.matchType === "fuzzy" ? `مطلوب ${cameraChassisResult.match.similarity}%`
                          : cameraChassisResult.match.matchType === "partial" ? "مطلوب (آخر الأرقام)"
                          : "مطلوب")
                        : "غير مطلوب"}
                    </span>
                  </div>

                  {/* اللوحة المرتبطة بالشاصي — بارزة قدّام رقم الشاص */}
                  {cameraChassisResult.match.found && cameraChassisResult.match.row && chassisPlate(cameraChassisResult.match.row) && (
                    <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-2 px-4 py-2.5">
                      <span className="shrink-0 text-[11px] font-medium text-muted">اللوحة</span>
                      <span className="rounded-lg bg-danger/15 px-3 py-1 text-sm font-bold text-danger" dir="rtl">{chassisPlate(cameraChassisResult.match.row)}</span>
                    </div>
                  )}

                  {/* الخانات — بيانات السيارة (عرض) + خانات قابلة للتعديل بالقلم + الموقع/التاريخ */}
                  <div className="flex flex-col divide-y divide-border">
                    {cameraChassisResult.match.found && cameraChassisResult.match.row &&
                      chassisRowToInfo(cameraChassisResult.match.row).map(([k, v]) => (
                        <div key={k} className="flex items-center justify-between gap-3 px-4 py-2.5">
                          <span className="shrink-0 text-[11px] font-medium text-muted">{k}</span>
                          <span className="min-w-0 flex-1 truncate text-left text-sm text-ink">{v}</span>
                        </div>
                      ))}

                    {/* نوع السيارة بقائمة الحروف المختصرة — نفس اللي في جداول اللوحات */}
                    <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <span className="shrink-0 text-[11px] font-medium text-muted">نوع السيارة</span>
                      <VehicleTypeSelect value={chVehicleType} onChange={setChVehicleType} className="rounded-lg border border-border bg-surface-2 px-2 py-1 text-sm text-ink outline-none focus:border-primary" />
                    </div>
                    <EditableField label="ملاحظات" value={chNotes} onChange={setChNotes} placeholder="ملاحظات" />
                    <EditableField label="اسم المنطقة" value={chRegion} onChange={setChRegion} placeholder="اسم المنطقة" />

                    <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <span className="shrink-0 text-[11px] font-medium text-muted">الموقع</span>
                      {chLocEditing ? (
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          <input
                            dir="ltr"
                            autoFocus
                            value={chLocInput}
                            onChange={(e) => setChLocInput(e.target.value)}
                            onKeyDown={(e) => { if (e.key === "Enter") applyChassisLocation(); }}
                            placeholder="الصق رابط خرائط أو lat,lng"
                            className="min-w-0 flex-1 rounded-lg border border-brand bg-surface-2 px-2 py-1 text-xs text-ink outline-none"
                          />
                          <button onClick={applyChassisLocation} className="shrink-0 rounded-lg bg-primary px-3 py-1 text-xs font-bold text-night active:scale-95 transition">حفظ</button>
                        </div>
                      ) : (
                        <div className="flex min-w-0 items-center justify-end gap-2">
                          {(chLocLink || cameraGps) ? (
                            <a href={chLocLink || toMapsLink(cameraGps!.lat, cameraGps!.lng)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-sm font-bold text-primary">
                              <MapPin size={14} /> فتح الدبوس {chLocLink ? "(موقع السيارة)" : ""}
                            </a>
                          ) : (
                            <span className="text-sm text-muted">جاري تحديد الموقع...</span>
                          )}
                          <button onClick={() => { setChLocInput(chLocLink || (cameraGps ? `${cameraGps.lat},${cameraGps.lng}` : "")); setChLocEditing(true); }} className="shrink-0" aria-label="تعديل الموقع لموقع السيارة الأصلي">
                            <Pencil size={13} className="text-primary" />
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <span className="shrink-0 text-[11px] font-medium text-muted">التاريخ</span>
                      <span className="text-sm text-ink">{chDate ? new Date(chDate).toLocaleString("ar-EG") : ""}</span>
                    </div>
                  </div>

                  {/* زرين: تسجيل + حذف */}
                  <div className="flex gap-2 border-t border-border p-3">
                    <button onClick={saveChassisRecord} disabled={chSaved}
                      className={`flex-1 rounded-lg py-2.5 text-sm font-bold transition active:scale-95 ${chSaved ? "bg-surface-2 text-muted" : "bg-primary text-night"}`}>
                      {chSaved ? "✓ اتصدّر لشيت الشاص" : "تصدير لشيت الشاص"}
                    </button>
                    <button
                      onClick={() => {
                        if (!window.confirm("متأكد إنك عايز تحذف نتيجة الشاصي دي؟")) return;
                        if (chLastSavedId) setChassisRecords(deleteChassisRecord(chLastSavedId));
                        resetCamera();
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-danger/40 bg-danger/10 px-4 py-2.5 text-sm font-bold text-danger active:scale-95 transition">
                      <Trash2 size={15} /> حذف
                    </button>
                  </div>
                </div>
              )}

            </div>
          )}

          {/* ── PTT ── */}
          {mode === "ptt" && (
            <div className={`${luxeVoice ? "luxe " : ""}flex flex-col items-center gap-4`}>
              {/* مربع «اسم الموقع» اتشال — عمود «الحي-الشارع» (تلقائي من الـGPS) بيغني عنه. */}
              {/* #15 — منظّم الإيقاع اتشال بطلب المندوب. */}

              {/* ── الرأي التاني (موديلنا المدرَّب) — **المالك وحده**، والمفتاح المركزي شغّال ──
                  المربّع ده مايظهرش لأي حد تاني: judgeVisible بيتحوّل true بس بعد
                  isPilotOwner + المفتاح. النفق والتوكن بيتحفظوا على الجهاز
                  (ph:plateJudge:url / ph:plateJudge:token) — مافيش سر في الريبو. */}
              {judgeVisible && (
                <div className="w-full max-w-xs rounded-xl border border-dashed border-primary/50 bg-surface-2 p-2" dir="rtl">
                  {/* ── الحالة: **إعداد محفوظ ≠ واصل** ─────────────────────────
                      الكلمة «متوصّل» هي اللي غشّت المالك جلسة كاملة: كانت بتتكتب
                      من `readJudgeEndpoint()` بس، يعني «فيه نفق وتوكن مخزّنين
                      وشكلهم سليم» — ولا بايت اتحرّك على الشبكة. دلوقتي «محفوظ»
                      بتوصف التخزين، و«واصل ✓» مابتتكتبش غير بعد **رحلة حقيقية**
                      (زر «جرّب الاتصال» أو نبضة جاوبت فعلاً). */}
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[10px] font-bold text-primary">🧪 الرأي التاني (طيّار)</span>
                    {(() => {
                      const verified = judgeProbe?.ok === true || judgeLast === "answered";
                      const label = !judgeCfgOk ? "محتاج إعداد"
                        : verified ? "واصل ✓"
                        : (judgeProbe && !judgeProbe.ok) ? "مش واصل ✗"
                        : "محفوظ (مش متجرَّب)";
                      const tone = !judgeCfgOk ? "text-muted"
                        : verified ? "text-brand"
                        : (judgeProbe && !judgeProbe.ok) ? "text-alert"
                        : "text-amber-500";
                      return <span className={`text-[10px] font-bold ${tone}`}>{label}</span>;
                    })()}
                  </div>
                  <div className="flex flex-col gap-1">
                    <input
                      dir="ltr" inputMode="url" autoComplete="off" spellCheck={false}
                      value={judgeUrlInput} onChange={(e) => setJudgeUrlInput(e.target.value)}
                      placeholder="https://xxx.trycloudflare.com"
                      className="w-full rounded-lg border border-border bg-surface px-2 py-1 text-[11px] text-ink outline-none focus:border-primary"
                    />
                    <input
                      dir="ltr" type="password" autoComplete="off" spellCheck={false}
                      value={judgeTokenInput} onChange={(e) => setJudgeTokenInput(e.target.value)}
                      placeholder="التوكن المشترك"
                      className="w-full rounded-lg border border-border bg-surface px-2 py-1 text-[11px] text-ink outline-none focus:border-primary"
                    />
                    <div className="flex items-center gap-1">
                      <button type="button"
                        onClick={() => {
                          const ok = saveJudgeEndpoint(judgeUrlInput, judgeTokenInput);
                          setJudgeCfgOk(ok);
                          // إعداد جديد ⇒ أي «واصل ✓» قديم بقى بلا معنى.
                          setJudgeProbe(null);
                          if (!ok) alert("العنوان لازم https (أو localhost) بلا استعلام، والتوكن ١٢ محرف على الأقل بلا مسافات.");
                          else { const cfg = readJudgeEndpoint(); if (cfg) setJudgeUrlInput(cfg.base); }
                        }}
                        className="flex-1 rounded-lg bg-primary px-2 py-1 text-[11px] font-bold text-night">حفظ</button>
                      <button type="button"
                        onClick={() => { clearJudgeEndpoint(); setJudgeCfgOk(false); setJudgeProbe(null); setJudgeUrlInput(""); setJudgeTokenInput(""); }}
                        className="rounded-lg border border-border px-2 py-1 text-[11px] text-muted">مسح</button>
                      <button type="button"
                        onClick={async () => {
                          const mods = judgeModsRef.current;
                          if (!mods) return;
                          try {
                            const jsonl = await mods.log.judgeLogJsonl();
                            const s = mods.log.summarizeJudgeLog(await mods.log.getJudgeLog());
                            if (jsonl) await navigator.clipboard.writeText(jsonl);
                            alert(`سجل الطيّار: ${s.total} نبضة · مجاوبة ${s.answered} · اتفاق ${s.agreed} (${s.agreeRate}٪) · مسكوتة ${s.skipped} · مُصدَّرة ${s.exported} · متوسط الخدمة ${s.avgServerMs ?? "—"}ms\n${jsonl ? "اتنسخ JSONL للحافظة ✓" : "لسه فاضي"}`);
                          } catch { alert("تعذّر نسخ السجل."); }
                        }}
                        className="rounded-lg border border-border px-2 py-1 text-[11px] text-muted">السجل</button>
                    </div>
                    {/* ── «جرّب الاتصال»: رحلة **حقيقية** كاملة قبل أي كلام ──────
                        بيبعت مقطع WAV صناعي ٤٠٠ms على نفس `POST /transcribe` اللي
                        النبضة بتمشي عليه — نفس الترويسة، نفس الـpreflight، نفس
                        النفق، نفس ffmpeg، نفس الموديل، نفس فحص الرد. فالنتيجة
                        بتسمّي المشكلة بالحرف (لوحة وزمن، أو ٤٠١/٤٠٤/مخرجش) قبل ما
                        المالك يقرا جلسة كاملة في الهوا. */}
                    <button type="button" disabled={judgeProbing || !judgeCfgOk}
                      onClick={async () => {
                        const mods = judgeModsRef.current;
                        const cfg = readJudgeEndpoint();
                        if (!mods || !cfg) { setJudgeProbe(null); return; }
                        setJudgeProbing(true);
                        try {
                          setJudgeProbe(await mods.client.probeJudgeTranscribe({
                            transcribeUrl: cfg.transcribeUrl, token: cfg.token,
                          }));
                        } finally { setJudgeProbing(false); }
                      }}
                      className="rounded-lg border border-primary/60 px-2 py-1 text-[11px] font-bold text-primary disabled:opacity-40">
                      {judgeProbing ? "بيجرّب…" : "جرّب الاتصال"}
                    </button>
                    {judgeProbe && (
                      <span className={`text-[10px] ${judgeProbe.ok ? "text-brand" : "text-alert"}`}>
                        {judgeProbe.ok
                          ? `الفحص: وصل ✓ «${judgeProbe.plate || "—"}» · ${judgeProbe.serverMs ?? "?"}ms خدمة · ${judgeProbe.clientMs}ms إجمالي · ${judgeProbe.model ?? "—"}`
                          : `الفحص فشل: ${judgeModsRef.current?.log.describeJudgeOutcome(judgeProbe.code) ?? judgeProbe.code}`}
                      </span>
                    )}
                    {/* آخر نبضة — «محفوظ» بتوصف التخزين بس، ودي بتوصف الواقع.
                        بلا السطر ده الطيّار يقدر يموت بصمت (٤٠٤/٤٠١ كانوا بيرجعوا
                        من الخدمة قبل أي تسجيل) والمربّع يفضل مطمّن. للمالك بس. */}
                    {judgeLast && (
                      <span className={`text-[10px] ${judgeLast === "answered" ? "text-brand" : "text-alert"}`}>
                        آخر نبضة: {judgeModsRef.current?.log.describeJudgeOutcome(judgeLast) ?? judgeLast}
                      </span>
                    )}
                    {/* عدّاد الجلسة — **دايماً** ظاهر، بالمسكوت وأعلى سببه. قبل كده
                        كان بيظهر بس لو فيه نبضة مجاوبة، فجلسة صفر طلب كان شكلها
                        بالحرف زي الطيّار مقفول: مافيش سطر خالص. الصفر لازم يبان. */}
                    <span className="text-[10px] text-muted">
                      {judgeModsRef.current?.log.formatJudgeSessionLine(judgeCounts) ?? ""}
                    </span>
                  </div>
                </div>
              )}


              {/* مربع «اسم الشارع» — المندوب بيكتبه بإيده، ويتختم على كل لوحة
                  من لحظة كتابته. فاضي = مايتكتبش حاجة. */}
              <div className="w-full" dir="rtl">
                <label className="mb-1 block text-xs font-bold text-muted">اسم الشارع</label>
                <input
                  value={streetName}
                  onChange={(e) => { const v = e.target.value; setStreetName(v); streetRef.current = v; saveStreetName(v); }}
                  placeholder="اكتب اسم الشارع (اختياري) — هيتحط على اللوحات الجاية"
                  className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              {/* #16 — زر تسجيل مستطيل كبير: أخضر «ابدأ التسجيل» / أحمر «إيقاف التشغيل» */}
              <div className="flex w-full max-w-sm items-stretch justify-center gap-3">
                <button
                  onClick={pttListening ? stopPtt : startPtt}
                  className={`flex flex-1 items-center justify-center gap-2 rounded-2xl border-4 py-4 text-lg font-black text-white transition active:scale-95 ${
                    pttListening
                      ? `border-red-600 bg-red-500 shadow-[0_0_22px_rgba(239,68,68,0.55)] ${pttPaused ? "" : "animate-pulse"}`
                      : "border-emerald-600 bg-emerald-500 shadow-[0_0_18px_rgba(16,185,129,0.45)]"
                  }`}
                >
                  <Mic size={26} />
                  {pttListening ? "إيقاف التشغيل" : "ابدأ التسجيل"}
                </button>

                {/* إيقاف مؤقت/استئناف — أصغر، جنب زر التسجيل. يوقف العدّاد والمايك
                    عشان المندوب يعدّل لوحة غلط من غير ما يكبر وقت التسجيل، وبعدين يكمّل. */}
                {pttListening && (
                  <button
                    type="button"
                    onClick={togglePttPause}
                    title={pttPaused ? "استئناف التسجيل" : "إيقاف مؤقت (للتعديل)"}
                    aria-label={pttPaused ? "استئناف التسجيل" : "إيقاف مؤقت"}
                    className={`flex h-16 w-16 flex-col items-center justify-center gap-0.5 rounded-full border-4 transition active:scale-95 ${
                      pttPaused
                        ? "border-emerald-600 bg-emerald-500 text-white shadow-[0_0_16px_rgba(16,185,129,0.5)]"
                        : "border-amber-500 bg-amber-400 text-night shadow-[0_0_14px_rgba(245,158,11,0.5)]"
                    }`}
                  >
                    {pttPaused ? <Play size={20} /> : <Pause size={20} />}
                    <span className="text-[9px] font-bold leading-none">{pttPaused ? "كمّل" : "إيقاف مؤقت"}</span>
                  </button>
                )}
              </div>

              {/* مؤقّت مدة التسجيل — يظهر تحت الزر أثناء الاستماع (بيتجمّد وقت الإيقاف المؤقت) */}
              {pttListening && (
                <div
                  dir="ltr"
                  className={`flex items-center gap-1.5 font-mono text-lg font-black tabular-nums ${pttPaused ? "text-amber-500" : "text-red-500"}`}
                >
                  <span className={`h-2.5 w-2.5 rounded-full ${pttPaused ? "bg-amber-500" : "animate-pulse bg-red-500"}`} />
                  {String(Math.floor(pttSeconds / 60)).padStart(2, "0")}:
                  {String(pttSeconds % 60).padStart(2, "0")}
                  {pttPaused && <span dir="rtl" className="mr-1 text-[11px] font-bold text-amber-500">⏸ متوقّف مؤقتاً — عدّل وكمّل</span>}
                </div>
              )}

              {/* مؤشّر السماع (VAD) — لـ Deepgram و VoiceX (الاتنين فيهم بوابة كلام) */}
              {pttListening && (pttEngine === "deepgram" || pttEngine === "voicex") && (
                <span className={`flex items-center gap-1 text-[11px] font-bold ${pttMicActive ? "text-brand" : "text-muted"}`}>
                  <span className={`h-2 w-2 rounded-full ${pttMicActive ? "animate-pulse bg-brand" : "bg-muted"}`} />
                  {pttMicActive ? "بيسمع صوتك" : "هدوء"}
                </span>
              )}

              {/* مؤشّر الصوت — ١٦ عمود بامتلاء جزئي + علامة ذروة (VoiceX بيوفّر المستوى) */}
              {pttListening && pttEngine === "voicex" && (
                luxeVoice ? (
                  <VoiceLevelMeter level={pttLevel} active={pttMicActive} />
                ) : (
                  /* المؤشّر القديم — بيرجع مع زرار «جدول» */
                  <span className="flex items-center gap-0.5" aria-hidden dir="ltr" title="مستوى الصوت">
                    {[0.12, 0.3, 0.5, 0.72, 0.9].map((thresh, i) => {
                      const on = pttLevel >= thresh;
                      const h = 6 + i * 3;
                      return (
                        <span
                          key={i}
                          className={`w-1 rounded-full transition-all duration-100 ${on ? "bg-brand" : "bg-surface-2"}`}
                          style={{ height: `${h}px`, opacity: on ? 1 : 0.4 }}
                        />
                      );
                    })}
                  </span>
                )
              )}

              {/* اسم المحرك النشط — **ظاهر لكل مندوب** أثناء التسجيل.
                  لما VoiceX يفصل، البرنامج بيرجع لديبجرام بصمت وعربيه أضعف،
                  فالمندوب كان بيشوف «البرنامج بقى بيغلط» وهو مش عارف إن المحرك
                  اتبدّل. الشارة بتخلّيه يقول «كان مكتوب ديبجرام». */}
              {pttListening && (() => {
                const eng = engineLabel(pttEngine);
                return (
                  <span
                    className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${eng.ours ? "bg-brand/15 text-brand" : "bg-alert/15 text-alert"}`}
                    dir="rtl"
                    title={eng.ours ? "شغّال بالموديل بتاعنا" : "الموديل بتاعنا مش متاح دلوقتي — شغّال بمحرك احتياطي"}
                  >
                    <Mic size={11} />
                    {eng.text}
                    {!eng.ours && <span className="font-normal">(احتياطي)</span>}
                  </span>
                );
              })()}

              {/* تشخيص إضافي للسوبر أدمن — تفاصيل المحرك زي ما كانت */}
              {pttListening && isSuper && pttEngine === "whisper" && (
                <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[10px] font-bold text-primary" dir="ltr">
                  تقطيع ٧ث
                </span>
              )}

              {pttListening && (
                <p className="text-center text-xs text-muted">
                  {pttLiveText ? `"${pttLiveText}"` : "جاري الاستماع..."}
                </p>
              )}

              {pttError && (
                <p className="text-center text-xs text-danger">{pttError}</p>
              )}

              {/* 🔇 نوافذ اتخطّت — ماينفعش يفضل صامت زي الأول.
                  الأسماء واللمّ في `lib/skipLabels.ts` (٦ اختبارات): من غيره
                  المفاتيح اللي ليها ذيل رقمي بتتحوّل لحيطة نص على التليفون. */}
              {summarizeSkips(pttSkips).length > 0 && (
                <p className="text-center text-[10px] text-muted">
                  نوافذ اتخطّت: {summarizeSkips(pttSkips).map((s) => s.label + " ×" + s.n).join(" · ")}
                </p>
              )}

              {/* 🎚️ تحذير معدّل العيّنات — بيظهر **بس** لما الجهاز مايكونش على
                  ١٦kHz، وساعتها بيرفع ٣ أضعاف البايتات لنفس الثانية صوت. ده
                  لوحده بيفسّر «تقيل عندي» من غير أي عيب في السيرفر. */}
              {pttSampleRate !== null && pttSampleRate !== 16000 && (
                <p className="text-center text-[10px] text-warn">
                  ⚠️ جهازك بيسجّل على {(pttSampleRate / 1000).toFixed(0)} كيلو بدل ١٦ — بيرفع{" "}
                  {(pttSampleRate / 16000).toFixed(1)}× بيانات، فالصوت بيوصل أبطأ. ابعت الرسالة دي للإدارة.
                </p>
              )}

              {/* لوحة ديبج النص الخام — للسوبر أدمن فقط (اللي المحرك سمعه قبل التحليل) */}
              {isSuper && pttRawLog.length > 0 && (
                <div className="w-full max-w-xs rounded-xl border border-dashed border-primary/40 bg-surface-2 p-2" dir="rtl">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[10px] font-bold text-primary">🐞 النص الخام (سوبر أدمن)</span>
                    <button type="button" onClick={() => { pttRawLogRef.current = []; setPttRawLog([]); }}
                      className="text-[10px] text-muted underline">مسح</button>
                  </div>
                  <div className="flex max-h-32 flex-col gap-0.5 overflow-y-auto">
                    {[...pttRawLog].reverse().map((t, i) => (
                      <span key={i} className="text-[11px] text-ink" dir="auto">• {t}</span>
                    ))}
                  </div>
                </div>
              )}

              {/* ── تنبيه كبير: يظهر فقط لما اللوحة تطلع مطلوبة (تطابق تام أو مشتبه) ── */}
              {pttAlert && (
                <div className="w-full relative">
                  <div className="mb-1 flex items-center justify-center gap-1.5 text-danger">
                    <AlertTriangle size={16} className="animate-pulse" />
                    <span className="text-sm font-black">🚨 لوحة مطلوبة!</span>
                  </div>
                  <button
                    onClick={() => setPttAlert(null)}
                    className="absolute left-2 top-7 z-10 rounded-full bg-black/50 p-1.5"
                    title="إخفاء"
                  >
                    <X size={14} className="text-white" />
                  </button>
                  <ResultCard
                    result={{ plate: pttAlert.plate, normalized: "", found: pttAlert.found, matchType: pttAlert.matchType, similarity: pttAlert.similarity, row: pttAlert.row }}
                    plateCol={checkPlateCol}
                    selectedCols={selectedCheckCols}
                    /* 📍 الموقع اللي المندوب شايفه على الكارت هو اللي يتصدّر.
                       من غير تمريره كان بيتجاب موقع **جديد** وقت الضغط —
                       يعني نقطة غير اللي اللوحة اتاخدت فيها. (مقيس: الكارت
                       ٢٤.٠ والمصدَّر ٢٥.٥٥٥.) نفس اللي `exportPttRowToField`
                       عاملاه. */
                    onExport={async (r) => {
                      const seen = pttAlert.lat != null && pttAlert.lng != null
                        ? { lat: pttAlert.lat, lng: pttAlert.lng } : undefined;
                      await exportToFieldCheck(r, "ptt", seen);
                      setPttExportedIds((s) => new Set(s).add(pttAlert.id));
                      markJudgeExportedIfArmed([pttAlert.id]);
                    }}
                    priorCheck={findDuplicateEntry(fieldEntries, pttAlert.plate)}
                  />
                </div>
              )}

              {/* نافذة النتائج — كل لوحة تتقال كصف مضغوط بتفاصيلها وموقعها */}
              {pttResults.length > 0 && (() => {
                const dynCols = checkTable?.headers.filter((h) => h !== checkPlateCol && selectedCheckCols.has(h)) ?? [];
                return (
                  <div className="w-full flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted flex items-center gap-2">
                        {pttResults.length} لوحة
                        {learningOn && (
                          <button type="button" onClick={pttLearnDiag} className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary" title="اضغط لتشخيص جمع التعلّم">
                            تعلّم: {trainingToday}
                          </button>
                        )}
                      </span>
                      {/* «تحديد الكل» على اليمين والزوم على الشمال (بطلب المستخدم) */}
                      <div className="flex items-center gap-1.5">
                        <button onClick={togglePttSelAll}
                          className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-xs text-muted hover:text-ink transition">
                          {pttSel.size === pttResults.length && pttResults.length > 0 ? <CheckSquare size={13} className="text-primary" /> : <Square size={13} />}
                          {pttSel.size === pttResults.length && pttResults.length > 0 ? "إلغاء الكل" : "تحديد الكل"}
                        </button>
                        <button onClick={handleNearestIC} disabled={icLocating} title="ترتيب حسب الأقرب لموقعك"
                          className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs transition ${icNearest ? "bg-primary text-night font-bold" : "border border-border bg-surface-2 text-muted hover:text-primary"}`}>
                          <Navigation size={13} /> {icLocating ? "..." : "الأقرب"}
                        </button>
                        <PlateImagesButton title="لوحات التشييك (صوتي)"
                          build={() => pttImgRows(sortNear(pttResults))}
                          className="flex items-center gap-1 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-xs text-muted hover:text-primary transition" />
                        <button
                          type="button"
                          onClick={() => { const v = !pttCardView; setPttCardView(v); try { localStorage.setItem("ic-ptt-cardview", v ? "1" : "0"); } catch {} }}
                          title={pttCardView ? "عرض الجدول الكامل" : "عرض البطاقات"}
                          className="flex items-center gap-1 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-xs text-muted transition hover:text-primary">
                          {pttCardView ? "جدول" : "بطاقات"}
                        </button>
                        <ZoomControl zoom={pttZoom} setZoom={setPttZoom} />{/* #21 — تكبير/تصغير للبطاقات والجدول */}
                      </div>
                    </div>
                    {/* #20 — «بطاقات» بقت جدول أفقي مضغوط: الظاهر مسح · رقم اللوحة · النوع،
                        والسحب لليسار بيوري باقي البيانات (بعناوين أعمدة). #21 — تكبير/تصغير + بإصبعين. */}
                    {luxeVoice && (
                      <div ref={pttPinchRef} className="w-full overflow-auto rounded-xl border border-border" style={{ maxHeight: "28rem", touchAction: "pan-x pan-y" }}>
                        <table className="border-collapse" style={{ direction: "rtl", fontSize: `${zoomFontPx(pttZoom)}px`, minWidth: "max-content" }}>
                          <thead className="sticky top-0 z-10">
                            <tr className="bg-surface-2 text-muted">
                              <th className="border-b border-l border-border px-1.5 py-2 text-center font-bold whitespace-nowrap">مسح</th>
                              <th className="border-b border-l border-border px-1.5 py-2 text-center font-bold whitespace-nowrap">☐</th>
                              <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">رقم اللوحة</th>
                              <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">النوع</th>
                              <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">اسم الشارع</th>
                              <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">الحي-الشارع</th>
                              <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">ملاحظات</th>
                              {dynCols.map((h) => (
                                <th key={h} data-loc={isLocationHeader(h) ? "" : undefined} className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">{h}</th>
                              ))}
                              <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap" data-loc>GPS</th>
                              <th className="border-b border-border px-3 py-2 text-right font-bold whitespace-nowrap">التاريخ</th>
                            </tr>
                          </thead>
                          <tbody>
                            {sortNear(pttResults).map((r) => (
                              <tr key={r.id} title={dupeBg(r.plate) ? DUPE_TITLE : undefined} className={`border-b border-border ${pttSel.has(r.id) ? "bg-primary/15" : dupeBg(r.plate) || (r.found ? (r.matchType === "fuzzy" ? "bg-alert/10" : "bg-brand/10") : "bg-surface")}`}>
                                {/* مسح */}
                                <td className="border-l border-border px-1.5 py-2 text-center">
                                  <button onClick={() => askDeletePttRow(r.id)} className="text-muted hover:text-danger transition" title="مسح اللوحة"><Trash2 size={14} /></button>
                                </td>
                                {/* مربع اختيار للسيارات المطلوبة — لما يتعلّم تظهر مشاركة واتساب */}
                                <td className="border-l border-border px-1.5 py-2 text-center whitespace-nowrap">
                                  {r.found && (
                                    <span className="inline-flex items-center gap-1">
                                      <button onClick={() => togglePttSel(r.id)} className="text-muted hover:text-primary transition" title="تحديد">
                                        {pttSel.has(r.id) ? <CheckSquare size={14} className="text-primary" /> : <Square size={14} />}
                                      </button>
                                      {pttSel.has(r.id) && (
                                        <button onClick={() => void shareTextViaChooser(pttRowText(r))} className="text-brand" title="مشاركة واتساب"><Share2 size={14} /></button>
                                      )}
                                    </span>
                                  )}
                                </td>
                                {/* رقم اللوحة + قلم — بخط كبير */}
                                <td className="border-l border-border px-3 py-2 whitespace-nowrap font-bold text-ink" style={editingPttId === r.id ? undefined : { fontSize: "2.4em" }}>
                                  {editingPttId === r.id ? (
                                    <span className="inline-flex items-center gap-1">
                                      <input dir="rtl" value={editPttValue}
                                        onChange={(e) => setEditPttValue(e.target.value.toUpperCase().split("").map((c) => EN_TO_AR[c] ?? c).join(""))}
                                        onKeyDown={(e) => { if (e.key === "Enter") applyPttEdit(r.id); if (e.key === "Escape") setEditingPttId(null); }}
                                        autoFocus className="w-28 rounded border border-primary bg-surface-2 px-2 py-1 text-center text-base text-ink outline-none" />
                                      <button onClick={() => applyPttEdit(r.id)} className="text-brand" title="حفظ"><Check size={16} /></button>
                                      <button onClick={() => setEditingPttId(null)} className="text-muted" title="إلغاء"><X size={16} /></button>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-2">
                                      <span dir="rtl">{r.plate}</span>
                                      <button onClick={() => { setEditingPttId(r.id); setEditPttValue(r.plate); }} className="shrink-0 text-muted hover:text-primary transition" title="تعديل اللوحة"><Pencil size={14} /></button>
                                    </span>
                                  )}
                                </td>
                                {/* النوع — قائمة منسدلة بنفس ستايل اللوحة */}
                                <td className="border-l border-border px-3 py-2 whitespace-nowrap font-bold text-ink" style={{ fontSize: "2.4em" }}>
                                  <VehicleTypeSelect value={r.vehicleType ?? ""} onChange={(code) => setPttType(r.id, code)} />
                                </td>
                                <td className="border-l border-border px-3 py-2 whitespace-nowrap text-ink">{r.row?.[STREET_KEY] || "—"}</td>
                                <td className="border-l border-border px-3 py-2 whitespace-nowrap text-muted">{areaOf(r.row) || "—"}</td>
                                <td className="border-l border-border px-3 py-2 whitespace-nowrap text-ink"><EditableCell value={r.notes ?? r.row?.["ملاحظات"] ?? ""} placeholder="ملاحظة…" onSave={(v) => setPttNote(r.id, v)} /></td>
                                {dynCols.map((h) => (
                                  <td key={h} data-loc={isLocationHeader(h) ? "" : undefined} className="border-l border-border px-3 py-2 whitespace-nowrap text-ink">{r.row?.[h] || "—"}</td>
                                ))}
                                <td data-loc className="border-l border-border px-3 py-2 whitespace-nowrap">
                                  {r.mapsLink ? (
                                    <a href={r.mapsLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-primary underline"><MapPin size={11} /> خريطة</a>
                                  ) : r.gpsError ? (
                                    <button onClick={() => retryGpsForPttRow(r.id)} className="inline-flex items-center gap-0.5 text-muted" title="إعادة المحاولة"><MapPin size={11} /> إعادة</button>
                                  ) : (
                                    <span className="animate-pulse text-muted text-[10px]">جاري...</span>
                                  )}
                                </td>
                                <td className="border-b border-border px-3 py-2 whitespace-nowrap text-muted">{formatDate(r.checkedAt)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {!luxeVoice && (
                    <div ref={pttPinchRef} className="overflow-auto rounded-xl border border-border" style={{ maxHeight: "55vh", touchAction: "pan-x pan-y" }}>
                      <table className="border-collapse w-full" style={{ direction: "rtl", fontSize: `${zoomFontPx(pttZoom)}px` }}>
                        <thead className="sticky top-0 z-10">
                          <tr className="bg-surface-2 text-muted">
                            <th className="border-b border-l border-border px-1.5 py-2 text-center font-bold whitespace-nowrap">☐</th>
                            {/* #18 — عمود مسح مضغوط (علامة المسح بس)، الاسم «مسح» */}
                            <th className="border-b border-l border-border px-1.5 py-2 text-center font-bold whitespace-nowrap">مسح</th>
                            <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">رقم اللوحة</th>
                            <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">النوع</th>
                            <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">اسم الشارع</th>
                            <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">الحي-الشارع</th>
                            <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">ملاحظات</th>
                            {dynCols.map((h) => (
                              <th key={h} data-loc={isLocationHeader(h) ? "" : undefined} className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">{h}</th>
                            ))}
                            <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap" data-loc>GPS</th>
                            <th className="border-b border-border px-3 py-2 text-right font-bold whitespace-nowrap">التاريخ</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sortNear(pttResults).map((r, i) => (
                            <tr key={r.id} title={dupeBg(r.plate) ? DUPE_TITLE : undefined} className={`border-b border-border ${pttSel.has(r.id) ? "bg-primary/15" : dupeBg(r.plate) || (r.found ? (r.matchType === "fuzzy" ? "bg-alert/10" : "bg-brand/10") : "bg-surface")}`}>
                              <td className="border-l border-border px-1.5 py-2 text-center">
                                <button onClick={() => togglePttSel(r.id)} className="text-muted hover:text-primary transition">
                                  {pttSel.has(r.id) ? <CheckSquare size={14} className="text-primary" /> : <Square size={14} />}
                                </button>
                              </td>
                              {/* #18 — علامة المسح بس (التصدير من زر «تصدير الكل» تحت) */}
                              <td className="border-l border-border px-1.5 py-2 text-center">
                                <button onClick={() => askDeletePttRow(r.id)} className="text-muted hover:text-danger transition" title="مسح اللوحة">
                                  <Trash2 size={14} />
                                </button>
                              </td>
                              {/* #17 — خط اللوحة أكبر ٤ أضعاف في خيار الجدول */}
                              <td className="border-l border-border px-3 py-2 whitespace-nowrap font-bold text-ink" style={editingPttId === r.id ? undefined : { fontSize: "4em" }}>
                                {editingPttId === r.id ? (
                                  <span className="inline-flex items-center gap-1">
                                    <input
                                      dir="rtl"
                                      value={editPttValue}
                                      onChange={(e) => setEditPttValue(e.target.value.toUpperCase().split("").map((c) => EN_TO_AR[c] ?? c).join(""))}
                                      onKeyDown={(e) => { if (e.key === "Enter") applyPttEdit(r.id); if (e.key === "Escape") setEditingPttId(null); }}
                                      autoFocus
                                      className="w-24 rounded border border-primary bg-surface-2 px-2 py-1 text-center text-ink outline-none"
                                    />
                                    <button onClick={() => applyPttEdit(r.id)} className="text-brand" title="حفظ"><Check size={14} /></button>
                                    <button onClick={() => setEditingPttId(null)} className="text-muted" title="إلغاء"><X size={14} /></button>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5">
                                    {r.plate}
                                    <button onClick={() => { setEditingPttId(r.id); setEditPttValue(r.plate); }} className="text-muted hover:text-primary transition" title="تعديل اللوحة">
                                      <Pencil size={12} />
                                    </button>
                                    {r.needsReview && (
                                      <span className="inline-flex items-center gap-0.5 rounded-full bg-alert/15 px-1.5 py-0.5 text-[10px] font-bold text-alert"
                                        title={r.judge && !r.judge.agreed ? "المحرّكان اختلفوا — راجع اللوحة" : "الشكل مكسور — راجع اللوحة وعدّلها"}>
                                        <AlertTriangle size={10} /> راجع
                                      </span>
                                    )}
                                    {/* علامة الرأي التاني — نقطة صغيرة (كهرماني = اختلاف، أخضر =
                                        اتفاق ⇒ ٩٩٫٠٪ صح). للمالك بس؛ الصفوف التانية مافيهاش judge. */}
                                    {judgeVisible && r.judge && (
                                      <button type="button"
                                        onClick={() => setJudgeOpenId((v) => (v === r.id ? null : r.id))}
                                        title={r.judge.agreed ? "المحرّكان اتفقوا — اضغط للتفاصيل" : "المحرّكان اختلفوا — اضغط تشوف المرشّحين"}
                                        className="inline-flex items-center">
                                        <span className={`h-2 w-2 rounded-full ${r.judge.agreed ? "bg-brand" : "bg-amber-500"}`} />
                                      </button>
                                    )}
                                  </span>
                                )}
                                {judgeVisible && r.judge && judgeOpenId === r.id && (
                                  <span className="mt-1 block whitespace-normal rounded-lg border border-border bg-surface-2 px-2 py-1 text-[10px] font-normal leading-4 text-muted" dir="rtl">
                                    <span className="block">موديلنا: <b className="text-ink">{r.judge.oursPlate || "—"}</b>{!r.judge.accepted && ` (مرفوض: ${r.judge.refuseReason ?? "—"})`}</span>
                                    <span className="block">Deepgram: <b className="text-ink">{r.judge.dgPlate || "—"}</b></span>
                                    <span className="block">القرار: {r.judge.fusedPlate || "—"} · {r.judge.reason} · {r.judge.serverMs ?? "?"}ms</span>
                                  </span>
                                )}
                              </td>
                              <td className="border-l border-border px-3 py-2 whitespace-nowrap text-ink"><VehicleTypeSelect value={r.vehicleType ?? ""} onChange={(code) => setPttType(r.id, code)} /></td>
                              <td className="border-l border-border px-3 py-2 whitespace-nowrap text-ink">{r.row?.[STREET_KEY] || "—"}</td>
                              <td className="border-l border-border px-3 py-2 whitespace-nowrap text-muted">{areaOf(r.row) || "—"}</td>
                              <td className="min-w-[90px] border-l border-border px-3 py-2 whitespace-nowrap text-ink"><EditableCell value={r.notes ?? r.row?.["ملاحظات"] ?? ""} placeholder="ملاحظة…" onSave={(v) => setPttNote(r.id, v)} /></td>
                              {dynCols.map((h) => (
                                <td key={h} data-loc={isLocationHeader(h) ? "" : undefined} className="border-l border-border px-3 py-2 whitespace-nowrap text-ink">{r.row?.[h] || "—"}</td>
                              ))}
                              <td data-loc className="border-l border-border px-3 py-2">
                                {r.mapsLink ? (
                                  <a href={r.mapsLink} target="_blank" rel="noopener noreferrer" className="flex items-center gap-0.5 text-primary underline whitespace-nowrap">
                                    <MapPin size={10} /> خريطة
                                  </a>
                                ) : r.gpsError ? (
                                  <button onClick={() => retryGpsForPttRow(r.id)} className="flex items-center gap-0.5 text-muted text-[10px]" title="إعادة المحاولة">
                                    <MapPin size={10} /> إعادة
                                  </button>
                                ) : (
                                  <span className="text-muted text-[10px] animate-pulse">جاري...</span>
                                )}
                              </td>
                              <td className="border-l border-border px-3 py-2 whitespace-nowrap text-muted">{formatDate(r.checkedAt)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    )}

                    {/* شريط جماعي — يظهر لما يبقى فيه محدّد */}
                    {pttSel.size > 0 && (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2">
                        <span className="text-xs font-bold text-ink">{pttSel.size} محددة</span>
                        <div className="flex gap-2">
                          <button onClick={sharePttSelected} className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-night transition hover:bg-primary/90"><Share2 size={13} /> واتساب</button>
                          <button onClick={copyPttSelected} className="flex items-center gap-1.5 rounded-lg border border-primary/50 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary/15"><Copy size={13} /> نسخ الكل</button>
                          <button onClick={deletePttSelected} className="flex items-center gap-1.5 rounded-lg border border-danger/50 bg-danger/10 px-3 py-1.5 text-xs font-bold text-danger transition hover:bg-danger/20"><Trash2 size={13} /> مسح</button>
                        </div>
                      </div>
                    )}

                    <AutoExportToggle on={autoExport} onToggle={toggleAutoExport} waiting={autoWaiting} />

                    {/* تصدير كل لوحات الصوت لشيت التسجيلات — الشيت الموحّد الوحيد */}
                    <button onClick={() => void withExportLock(() => exportAllPttToField())} disabled={exportBusy}
                      className="flex items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-sm font-bold text-night transition active:scale-95 disabled:opacity-50">
                      <ClipboardCheck size={15} /> {exportBusy ? "جاري التصدير..." : "تصدير كل اللوحات لشيت التسجيلات"}
                    </button>

                    {/* مشاركة كل لوحات الصوت كملف إكسيل — عبر اختيار التطبيق (واتساب/إيميل/حفظ) */}
                    <button onClick={() => void sharePttDraftFile()} disabled={shareBusy === "ptt"}
                      className="flex items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/10 py-2.5 text-sm font-bold text-primary transition active:scale-95 disabled:opacity-60">
                      {shareBusy === "ptt" ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
                      {shareBusy === "ptt" ? "جاري التجهيز..." : "مشاركة إكسيل"}
                    </button>

                    {/* مسح النتائج — أحمر، بتأكيد */}
                    <button
                      onClick={() => {
                        if (!confirmDeleteUnexported(pttResults.filter((r) => !pttExportedIds.has(r.id)).length)) return;
                        setPttRows([]); setPttAlert(null); setPttSel(new Set());
                      }}
                      className="flex items-center justify-center gap-2 rounded-xl border border-danger bg-danger/10 py-2.5 text-sm font-bold text-danger transition active:scale-95 hover:bg-danger/20">
                      <Trash2 size={15} /> مسح النتائج
                    </button>
                  </div>
                );
              })()}
            </div>
          )}

          {/* ── قائمة الكاميرا (اللوحات المتصوّرة) — تظهر في وضع الكاميرا فقط ── */}
          {/* manualHits بتتملّى من saveHitWithGps (مسارات الكاميرا بس)، فماينفعش
              تظهر في اليدوي/الصوتي — كل وضع ليه قائمته. */}
          {mode === "camera" && manualHits.length > 0 && (() => {
            const scale = HIT_ZOOM_LEVELS[hitsZoom];
            const dynCols = checkTable?.headers.filter((h) => h !== checkPlateCol && selectedCheckCols.has(h)) ?? [];
            const allSel = hitsSelected.size === manualHits.length;
            const someSel = hitsSelected.size > 0;
            return (
              <div className="flex flex-col gap-2 pt-2 border-t border-border mt-2">
                {/* Stats */}
                <div className="rounded-xl border border-border bg-surface p-2 text-center">
                  <p className="text-lg font-black text-brand">{manualHits.length}</p>
                  <p className="text-[11px] text-muted">إجمالي</p>
                </div>

                {/* «تحديد الكل» على اليمين والزوم على الشمال (بطلب المستخدم) */}
                <div className="flex items-center justify-between rounded-xl border border-border bg-surface px-3 py-2">
                  <button onClick={toggleHitsAll}
                    className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-xs text-muted hover:text-ink transition">
                    {allSel ? <CheckSquare size={13} className="text-primary" /> : <Square size={13} />}
                    {allSel ? "إلغاء الكل" : "تحديد الكل"}
                  </button>
                  <div className="flex items-center gap-2">
                    <button onClick={() => setHitsZoom((z) => Math.max(z - 1, 0))} disabled={hitsZoom === 0}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface-2 text-muted disabled:opacity-30 transition">
                      <ZoomOut size={14} />
                    </button>
                    <span className="text-xs text-muted w-10 text-center">{Math.round(scale * 100)}%</span>
                    <button onClick={() => setHitsZoom((z) => Math.min(z + 1, HIT_ZOOM_LEVELS.length - 1))} disabled={hitsZoom === HIT_ZOOM_LEVELS.length - 1}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface-2 text-muted disabled:opacity-30 transition">
                      <ZoomIn size={14} />
                    </button>
                  </div>
                </div>

                {/* Table */}
                <div className="overflow-auto rounded-xl border border-border" style={{ maxHeight: "50vh" }}>
                  <div style={{ fontSize: `${scale * 12}px`, minWidth: "max-content" }}>
                    <table className="border-collapse w-full" style={{ direction: "rtl" }}>
                      <thead className="sticky top-0 z-10">
                        <tr className="bg-surface-2 text-muted">
                          <th className="border-b border-l border-border px-2 py-2 font-bold whitespace-nowrap">☐</th>
                          <th className="border-b border-l border-border px-2 py-2 text-center font-bold whitespace-nowrap">إجراءات</th>
                          <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">رقم اللوحة</th>
                          <th className="border-b border-l border-border px-3 py-2 text-center font-bold whitespace-nowrap">الحالة</th>
                          <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">النوع</th>
                          <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">الحي-الشارع</th>
                          <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">ملاحظات</th>
                          {dynCols.map((h) => (
                            <th key={h} data-loc={isLocationHeader(h) ? "" : undefined} className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">{h}</th>
                          ))}
                          <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap" data-loc>GPS</th>
                          <th className="border-b border-border px-3 py-2 text-right font-bold whitespace-nowrap">التاريخ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {manualHits.map((hit, i) => (
                          <tr key={hit.id}
                            title={dupeBg(hit.plate) ? DUPE_TITLE : undefined}
                            className={`border-b border-border transition ${hitsSelected.has(hit.id) ? "bg-primary/15" : dupeBg(hit.plate) || (i % 2 === 0 ? "bg-surface" : "bg-surface-2/40")}`}>
                            <td className="border-l border-border px-2 py-2 text-center">
                              <button onClick={() => toggleHitSelect(hit.id)} className="text-muted hover:text-primary transition">
                                {hitsSelected.has(hit.id) ? <CheckSquare size={14} className="text-primary" /> : <Square size={14} />}
                              </button>
                            </td>
                            {/* ترقيم + نسخ/واتساب/حذف — تاني عمود بعد التحديد */}
                            <td className="border-l border-border px-2 py-2">
                              <div className="flex items-center gap-2 whitespace-nowrap">
                                <span className="text-[11px] font-bold text-muted">{i + 1}</span>
                                <button onClick={() => copyHit(hit)} title="نسخ" className="text-muted hover:text-primary transition">
                                  {copiedHitId === hit.id ? <Check size={13} className="text-primary" /> : <Copy size={13} />}
                                </button>
                                <button onClick={() => shareHitWhatsApp(hit)} title="واتساب" className="text-muted hover:text-primary transition">
                                  <Share2 size={13} />
                                </button>
                                <button onClick={() => deleteHit(hit.id)} title="حذف" className="text-muted hover:text-danger transition">
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </td>
                            <td className="border-l border-border px-3 py-2 whitespace-nowrap font-bold text-brand">
                              {hit.plate}
                            </td>
                            <td className="border-l border-border px-3 py-2 whitespace-nowrap text-center">
                              {hit.found && (
                                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${hit.matchType === "fuzzy" ? "bg-alert/15 text-alert" : "bg-brand/15 text-brand"}`}>
                                  {hit.matchType === "fuzzy" ? `مطلوبة؟ ${hit.similarity ?? ""}%` : "مطلوبة"}
                                </span>
                              )}
                            </td>
                            <td className="border-l border-border px-3 py-2 whitespace-nowrap text-ink"><VehicleTypeSelect value={hit.row["النوع"] ?? ""} onChange={(code) => setHitType(hit.id, code)} /></td>
                            <td className="border-l border-border px-3 py-2 whitespace-nowrap text-muted">{areaOf(hit.row) || "—"}</td>
                            <td className="border-l border-border px-3 py-2 whitespace-nowrap text-ink">{hit.row["ملاحظات"] || "—"}</td>
                            {dynCols.map((h) => (
                              <td key={h} data-loc={isLocationHeader(h) ? "" : undefined} className="border-l border-border px-3 py-2 whitespace-nowrap text-ink">
                                {hit.row[h] || "—"}
                              </td>
                            ))}
                            <td data-loc className="border-l border-border px-3 py-2">
                              {hit.mapsLink ? (
                                <a href={hit.mapsLink} target="_blank" rel="noopener noreferrer"
                                  className="flex items-center gap-0.5 text-primary underline whitespace-nowrap">
                                  <MapPin size={10} /> خريطة
                                </a>
                              ) : hit.gpsError ? (
                                <button onClick={() => retryGpsForHit(hit.id)}
                                  className="flex items-center gap-0.5 text-muted text-[10px] hover:text-primary transition"
                                  title="اضغط لإعادة المحاولة">
                                  <MapPin size={10} /> إعادة
                                </button>
                              ) : (
                                <span className="text-muted text-[10px] animate-pulse">جاري...</span>
                              )}
                            </td>
                            <td className="border-l border-border px-3 py-2 whitespace-nowrap text-muted">
                              {formatDate(hit.checkedAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Bulk action bar */}
                {someSel && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2 shadow-lg">
                    <span className="text-xs font-bold text-ink">{hitsSelected.size} محددة</span>
                    <div className="flex gap-2">
                      <button onClick={shareSelectedHits}
                        className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-night transition">
                        <Share2 size={13} /> واتساب
                      </button>
                      <button onClick={() => {
                          const ids = Array.from(hitsSelected);
                          if (!confirmDeleteUnexported(ids.filter((i) => !hitsExportedIds.has(i)).length)) return;
                          setManualHits((prev) => prev.filter((h) => !ids.includes(h.id))); setHitsSelected(new Set());
                        }}
                        className="flex items-center gap-1.5 rounded-lg border border-danger/50 bg-danger/10 px-3 py-1.5 text-xs font-bold text-danger transition">
                        <Trash2 size={13} /> مسح
                      </button>
                    </div>
                  </div>
                )}

                <AutoExportToggle on={autoExport} onToggle={toggleAutoExport} waiting={autoWaiting} />

                {/* تصدير الكل لشيت التسجيلات — الشيت الموحّد الوحيد */}
                <button onClick={() => void withExportLock(() => exportAllHitsToField())} disabled={exportBusy}
                  className="flex items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-sm font-bold text-night transition active:scale-95 disabled:opacity-50">
                  <ClipboardCheck size={15} /> {exportBusy ? "جاري التصدير..." : "تصدير كل اللوحات لشيت التسجيلات"}
                </button>
              </div>
            );
          })()}
        </>
      )}

      {/* سجلاتي / سجلات المجموعة — نفس المكان اللي المندوب بيفتحه كل يوم، عشان
          السجلات المشتركة ماتفضلش مخبّية في القايمة. */}
      {/* آخر مزامنة فشلت — لازم يبان، وإلا المندوب يفضل شغّال وسجلاته مش
          واصلة لمسئول مجموعته (حصلت فعلاً: ٥٨٨ محلي مقابل ١ على السيرفر). */}
      {mode === "sheet" && syncWarning && (
        <div className="mb-3 rounded-xl border border-danger/50 bg-danger/10 px-3 py-2.5 text-[12px] font-bold leading-relaxed text-danger" dir="rtl">
          {syncWarning}
        </div>
      )}

      {mode === "sheet" && showRecordsTabs && (
        <div className="mb-3 flex gap-1.5" data-testid="records-tabs">
          {([["check", "سجل التشييك"], ["mjdata", "داتا التسجيلات"]] as Array<["check" | "mjdata", string]>).map(([k, label]) => (
            <button key={k} onClick={() => setRecordsTab(k)}
              className={`flex-1 rounded-xl border px-3 py-2 text-sm font-bold transition ${
                recTab === k ? "border-brand bg-brand/15 text-brand" : "border-border text-muted"
              }`}>
              {label}
              {k === "mjdata" && mjRecordsCount > 0 && (
                <span className="mr-1.5 rounded-full bg-brand/20 px-1.5 text-[11px]">{mjRecordsCount}</span>
              )}
            </button>
          ))}
        </div>
      )}

      {mode === "sheet" && hasTeam && recTab === "check" && (
        <div className="mb-3 flex gap-1.5">
          {([["mine", "سجلاتي"], ["group", "سجلات المجموعة"]] as Array<["mine" | "group", string]>).map(([k, label]) => (
            <button key={k} onClick={() => setRecordsScope(k)}
              className={`flex-1 rounded-full border px-3 py-2 text-xs transition ${
                recordsScope === k ? "border-primary bg-primary/15 font-bold text-primary" : "border-border text-muted"
              }`}>
              {label}
            </button>
          ))}
        </div>
      )}

      {mode === "sheet" && recTab === "check" && recordsScope === "group" && (
        <div className="mb-3"><GroupRecordsView embedded excludeMujammaa={showRecordsTabs} /></div>
      )}

      {/* شيت رقم الشاص المنفصل — يظهر في السجلات مستقل عن اللوحات (قابل للتعديل + مشاركة/تصدير) */}
      {mode === "sheet" && recTab === "check" && recordsScope === "mine" && chassisRecords.length > 0 && (
        <div className="mb-3 rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center gap-2">
            <Barcode size={16} className="text-brand shrink-0" />
            <span className="text-sm font-bold text-ink">شيت رقم الشاص</span>
            <span className="rounded-full bg-brand/20 px-2 py-0.5 text-[11px] font-bold text-brand">{chassisRecords.length}</span>
          </div>
          <p className="mt-1 text-[11px] text-muted">
            {chassisEditMode ? "عدّل الخانات أو احذف، وبعدين دوس «حفظ»." : "بيعرض ٢ — دوس «تعديل» عشان تعدّل أو تحذف، و«إظهار الباقي» عشان تشوف الكل."}
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse text-xs" dir="rtl">
              <thead>
                <tr className="text-muted">
                  <th className="whitespace-nowrap px-2 py-1.5 text-right font-bold">رقم الشاص</th>
                  <th className="whitespace-nowrap px-2 py-1.5 text-center font-bold">الحالة</th>
                  <th className="whitespace-nowrap px-2 py-1.5 text-right font-bold">نوع السيارة</th>
                  <th className="whitespace-nowrap px-2 py-1.5 text-right font-bold">الحي-الشارع</th>
                  <th className="whitespace-nowrap px-2 py-1.5 text-right font-bold">ملاحظات</th>
                  <th className="whitespace-nowrap px-2 py-1.5 text-center font-bold" data-loc>GPS</th>
                  <th className="whitespace-nowrap px-2 py-1.5 text-center font-bold">التاريخ</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {(chassisEditMode ? chassisDraft : chassisRecords).slice(0, chassisExpanded ? 200 : 2).map((r) => (
                  <tr key={r.id} title={dupeBgByKey(chassisPlateKeyOf(r)) ? DUPE_TITLE : undefined} className={`border-t border-border ${dupeBgByKey(chassisPlateKeyOf(r)) || (r.found ? "bg-danger/10" : "")}`}>
                    <td className="whitespace-nowrap px-2 py-1.5 font-mono" dir="ltr">{r.chassis}</td>
                    <td className={`whitespace-nowrap px-2 py-1.5 text-center font-bold ${r.found ? "text-danger" : ""}`}>{r.found ? "مطلوب" : ""}</td>
                    <td className="min-w-[80px] px-2 py-1.5">
                      {chassisEditMode
                        ? <VehicleTypeSelect value={r.vehicleType || ""} onChange={(code) => setChassisDraft((d) => d.map((x) => (x.id === r.id ? { ...x, vehicleType: code } : x)))} />
                        : <span className="text-ink">{r.vehicleType ? vehicleTypeLabel(r.vehicleType) : "—"}</span>}
                    </td>
                    <td className="min-w-[80px] px-2 py-1.5">
                      {chassisEditMode
                        ? <EditableCell value={r.region || ""} onSave={(v) => setChassisDraft((d) => d.map((x) => (x.id === r.id ? { ...x, region: v } : x)))} />
                        : <span className="text-ink">{r.region || "—"}</span>}
                    </td>
                    <td className="min-w-[80px] px-2 py-1.5">
                      {chassisEditMode
                        ? <EditableCell value={r.notes || ""} onSave={(v) => setChassisDraft((d) => d.map((x) => (x.id === r.id ? { ...x, notes: v } : x)))} />
                        : <span className="text-ink">{r.notes || "—"}</span>}
                    </td>
                    <td data-loc className="px-2 py-1.5 text-center">
                      {(r.mapsLink || (r.lat != null && r.lng != null)) ? (
                        <a href={r.mapsLink || toMapsLink(r.lat as number, r.lng as number)} target="_blank" rel="noopener noreferrer" className="inline-flex text-primary" aria-label="الموقع"><MapPin size={15} /></a>
                      ) : "—"}
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-center text-muted">{formatDate(r.checkedAt)}</td>
                    <td className="px-2 py-1.5 text-center">
                      {chassisEditMode && (
                        <button onClick={() => setChassisDraft((d) => d.filter((x) => x.id !== r.id))} className="text-muted hover:text-danger transition" aria-label="حذف"><Trash2 size={13} /></button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* إظهار الباقي / إخفاء — يظهر بس لو فيه أكتر من ٢ ومش في وضع تعديل */}
          {!chassisEditMode && chassisRecords.length > 2 && (
            <button onClick={() => setChassisExpanded((v) => !v)}
              className="mt-2 w-full rounded-lg border border-border bg-surface-2 py-1.5 text-xs font-bold text-primary transition hover:bg-surface">
              {chassisExpanded ? "إخفاء" : `إظهار الباقي (${chassisRecords.length - 2})`}
            </button>
          )}
          {/* خيارات تحت الشيت: مشاركة واتساب + تعديل (أو حفظ/إلغاء وقت التعديل) */}
          <div className="mt-3 flex gap-2">
            {chassisEditMode ? (
              <>
                <button onClick={saveChassisEdit} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary py-2 text-xs font-bold text-night active:scale-95 transition"><Check size={14} /> حفظ</button>
                <button onClick={cancelChassisEdit} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-surface-2 py-2 text-xs font-bold text-ink active:scale-95 transition"><X size={14} /> إلغاء</button>
              </>
            ) : (
              <>
                {!memberLocks.download && <button onClick={shareChassisWhatsApp} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary py-2 text-xs font-bold text-night active:scale-95 transition"><Share2 size={14} /> مشاركة واتساب</button>}
                {!memberLocks.download && (CHASSIS_EXCEL_FOR_ALL || isSuper) && <button onClick={shareChassisExcel} disabled={shareBusy === "chassis"} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-primary/40 bg-surface-2 py-2 text-xs font-bold text-primary active:scale-95 transition disabled:opacity-60"><FileSpreadsheet size={14} /> {shareBusy === "chassis" ? "جاري التجهيز..." : "مشاركة إكسيل"}</button>}
                {!memberLocks.edit && <button onClick={enterChassisEdit} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-surface-2 py-2 text-xs font-bold text-ink active:scale-95 transition"><Pencil size={14} /> تعديل</button>}
              </>
            )}
          </div>
        </div>
      )}

      {/* ── تبويب «السجلات»: شيت التسجيلات (صوتي+يدوي) ── */}
      {/* لسه بنسترجع من السيرفر → مانقولش «مفيش تسجيلات» (المندوب كان بيفتكرها
          ضاعت وهي لسه بتحمّل من حسابه). */}
      {mode === "sheet" && scopeMine && restoringChecks && tabEntries.length === 0 && (recTab === "mjdata" || chassisRecords.length === 0) && (
        <div className="rounded-xl border border-primary/40 bg-primary/5 px-4 py-8 text-center text-sm font-bold text-primary">
          <span className="animate-pulse">
            جاري استرجاع سجلاتك…
            {restoreProgress && restoreProgress.total > 0 && ` ${restoreProgress.done} من ${restoreProgress.total}`}
          </span>
          <p className="mt-1 text-[11px] font-normal text-muted">سجلاتك محفوظة على حسابك وبترجع على أي جهاز تدخل منه</p>
        </div>
      )}
      {mode === "sheet" && scopeMine && !restoringChecks && tabEntries.length === 0 && (recTab === "mjdata" || chassisRecords.length === 0) && (
        <div className="rounded-xl border border-border bg-surface px-4 py-8 text-center text-sm text-muted">
          {recTab === "mjdata"
            ? "لسه مفيش لوحات هنا — سجّل من «التسجيل» وبعد التفريغ دوس «تصدير للسجلات» وهتظهر هنا."
            : "لسه مفيش تسجيلات — صدّر لوحات من التشييك (يدوي/كاميرا/صوت) وهتظهر هنا."}
        </div>
      )}
      {mode === "sheet" && scopeMine && tabEntries.length > 0 && (() => {
        const scale = HIT_ZOOM_LEVELS[fieldZoom];
        // النوع والملاحظات ليهم أعمدة تعديل خاصة فوق — نستبعدهم من الأعمدة العادية
        const dynCols = checkTable?.headers.filter((h) => h !== checkPlateCol && selectedCheckCols.has(h) && h !== TYPE_KEY && !/ملاح/.test(h)) ?? [];
        // عدادات الفئات + القائمة المفلترة — محفوظة (useMemo) فمابتتحسبش كل رندر.
        const cVoice = fieldCounts.voice;
        const cManual = fieldCounts.manual;
        const cWanted = fieldCounts.wanted;
        const visible = fieldVisible;
        const catName = fieldFilter === "voice" ? "المسجّل صوتياً" : fieldFilter === "manual" ? "المسجّل يدوياً" : fieldFilter === "wanted" ? "المطلوب" : "كل السجلات";
        return (
          <div className="flex flex-col gap-2 pt-3 mt-2 border-t-2 border-brand/30">
            <div className="flex items-center gap-1.5 min-w-0">
              <ClipboardCheck size={15} className="text-brand shrink-0" />
              <h2 className="text-sm font-bold text-ink truncate">{showRecordsTabs ? (recTab === "mjdata" ? "داتا التسجيلات" : "سجل التشييك") : "شيت التسجيلات (صوتي+يدوي)"}</h2>
              <span className="rounded-full bg-brand/20 px-2 py-0.5 text-[11px] font-bold text-brand shrink-0">{tabEntries.length}</span>
            </div>

            {/* 📍 «املأ الحي والشارع» من موقع كل لوحة — للوحات اللي اتصدّرت والتلقائي مقفول (السوبر أدمن الأول — `lib/areaBackfill.ts`) */}
            {scopeMine && (AREA_FILL_FOR_ALL || isSuper) && (
              <AreaFillPanel mode="self" agentId={agentIdRef.current} missingCount={missingAreaCount}
                beforeRun={async () => { const uid = agentIdRef.current; if (uid) await pushPendingFieldChecks(uid); }}
                afterRun={async () => {
                  const uid = agentIdRef.current;
                  if (!uid) return;
                  await pullEditedFieldChecks(uid);
                  setFieldEntries(await getAllFieldCheckEntries(uid).catch(() => []));
                }} />
            )}

            {/* عدادات قابلة للضغط — الكل / صوتي / يدوي / مطلوب. الضغط يفلتر العرض للفئة. */}
            <div className="flex flex-wrap gap-2" dir="rtl">
              {([
                { key: "all", label: "الكل", n: tabEntries.length },
                { key: "voice", label: "صوتي", n: cVoice },
                { key: "manual", label: "يدوي", n: cManual },
                { key: "wanted", label: "مطلوب", n: cWanted },
              ] as const).map(({ key, label, n }) => (
                <button key={key} onClick={() => setFieldFilter(key)}
                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    fieldFilter === key ? "border-primary bg-primary text-night" : "border-border bg-surface-2 text-muted hover:text-primary"
                  }`}>
                  {label} <span className={`rounded-full px-1.5 ${fieldFilter === key ? "bg-night/20 text-night" : "bg-border/60 text-ink"}`}>{n}</span>
                </button>
              ))}
            </div>
            {fieldFilter !== "all" && (
              <p className="text-[11px] font-bold text-primary" dir="rtl">عرض: {catName} ({visible.length})</p>
            )}

            {/* Search */}
            <div className="relative">
              <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                dir="rtl"
                value={fieldSearch}
                onChange={(e) => setFieldSearch(e.target.value)}
                placeholder="بحث برقم اللوحة أو الحي..."
                className="w-full rounded-xl border border-border bg-surface-2 py-2 pr-9 pl-8 text-sm text-ink placeholder:text-muted focus:border-primary focus:outline-none"
              />
              {fieldSearch && (
                <button onClick={() => setFieldSearch("")} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink">
                  <X size={14} />
                </button>
              )}
            </div>
            {fieldSearch.trim() && (
              looksLikePlateQuery(fieldSearch) ? (
                // بحث بلوحة: المهم عنده «اتشيّكت كام مرة»، مش «كام من كام».
                <p className="text-[12px] font-bold text-primary" dir="rtl">
                  {visible.length === 0
                    ? "اللوحة دي مش في سجلاتك"
                    : visible.length === 1
                      ? "اللوحة دي اتشيّكت مرة واحدة"
                      : `اللوحة دي اتشيّكت ${visible.length} مرات`}
                </p>
              ) : (
                <p className="text-[11px] text-muted">{visible.length} من {tabEntries.length}</p>
              )
            )}

            {/* Zoom */}
            <div className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 w-fit">
              <button onClick={() => setFieldZoom((z) => Math.max(z - 1, 0))} disabled={fieldZoom === 0}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface-2 text-muted disabled:opacity-30 transition">
                <ZoomOut size={14} />
              </button>
              <span className="text-xs text-muted w-10 text-center">{Math.round(scale * 100)}%</span>
              <button onClick={() => setFieldZoom((z) => Math.min(z + 1, HIT_ZOOM_LEVELS.length - 1))} disabled={fieldZoom === HIT_ZOOM_LEVELS.length - 1}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface-2 text-muted disabled:opacity-30 transition">
                <ZoomIn size={14} />
              </button>
            </div>

            {/* Table */}
            <div className="overflow-auto rounded-xl border border-border" style={{ maxHeight: "50vh" }}>
              <div style={{ fontSize: `${scale * 12}px`, minWidth: "max-content" }}>
                <table className="border-collapse w-full" style={{ direction: "rtl" }}>
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-surface-2 text-muted">
                      <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">رقم اللوحة</th>
                      {/* النوع والملاحظات بيتعدّلوا من هنا وبيتحفظوا على طول */}
                      <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">النوع</th>
                      <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">ملاحظات</th>
                      <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">{recTab === "mjdata" ? "اسم الحي" : "الحي-الشارع"}</th>
                      {mjAreaEdit && <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">اسم الشارع</th>}
                      {showRecorderCol && <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">اسم المسجّل</th>}
                      {dynCols.map((h) => (
                        <th key={h} data-loc={isLocationHeader(h) ? "" : undefined} className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">{h}</th>
                      ))}
                      <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">الحالة</th>
                      <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap" data-loc>GPS</th>
                      <th className="border-b border-border px-3 py-2 text-right font-bold whitespace-nowrap">التاريخ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* عرض مصغّر — ٤ سيارات بس؛ الكل + التعديل من «إظهار وتعديل اللوحات» */}
                    {/* الترتيب على الـ٤ المعروضين بس — ترتيب ١٦ ألف عشان نرمي ٩٩.٩٪ منهم كان بيقتل الآيفون */}
                    {sortNear(visible.slice(0, 4)).map((e, i) => {
                      const dup = dupeBg(e.plate);
                      const rowBg = dup || (i % 2 === 0 ? "bg-surface" : "bg-surface-2/40");
                      return (
                      <tr key={e.id} title={dup ? DUPE_TITLE : undefined} className={`border-b border-border ${rowBg}`}>
                        <td className="border-l border-border px-3 py-2 whitespace-nowrap font-bold text-brand">
                          {editingFieldId === e.id ? (
                            <span className="inline-flex items-center gap-1">
                              <input
                                dir="rtl"
                                value={editFieldValue}
                                onChange={(ev) => setEditFieldValue(ev.target.value.toUpperCase().split("").map((c) => EN_TO_AR[c] ?? c).join(""))}
                                onKeyDown={(ev) => { if (ev.key === "Enter") applyFieldEdit(e.id); if (ev.key === "Escape") setEditingFieldId(null); }}
                                autoFocus
                                className="w-24 rounded border border-primary bg-surface-2 px-2 py-1 text-center text-ink outline-none"
                              />
                              <button onClick={() => applyFieldEdit(e.id)} className="text-brand" title="حفظ"><Check size={14} /></button>
                              <button onClick={() => setEditingFieldId(null)} className="text-muted" title="إلغاء"><X size={14} /></button>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5">
                              {e.plate}
                              {!memberLocks.edit && (
                              <button onClick={() => { setEditingFieldId(e.id); setEditFieldValue(e.plate); }} className="text-muted hover:text-primary transition" title="تعديل اللوحة">
                                <Pencil size={12} />
                              </button>
                              )}
                            </span>
                          )}
                        </td>
                        <td className="border-l border-border px-3 py-2 whitespace-nowrap text-ink">
                          {memberLocks.edit
                            ? <span>{entryType(e) || "—"}</span>
                            : <VehicleTypeSelect value={entryType(e)} onChange={(code) => void editFieldEntry(e.id, { type: code })} />}
                        </td>
                        <td className="border-l border-border px-3 py-2 min-w-[120px] text-ink">
                          {memberLocks.edit
                            ? <span>{entryNotes(e) || "—"}</span>
                            : <EditableCell value={entryNotes(e)} placeholder="ملاحظة…" onSave={(v) => void editFieldEntry(e.id, { notes: v })} />}
                        </td>
                        <td className="border-l border-border px-3 py-2 whitespace-nowrap text-muted">{(recTab === "mjdata" ? mujammaaDistrictOf(e.row) : areaOf(e.row)) || "—"}</td>
                        {mjAreaEdit && <td className="border-l border-border px-3 py-2 whitespace-nowrap text-ink">{String(e.row?.[STREET_KEY] ?? "") || "—"}</td>}
                        {showRecorderCol && <td className="border-l border-border px-3 py-2 whitespace-nowrap text-ink">{String(e.row?.[RECORDER_KEY] ?? "") || "—"}</td>}
                        {dynCols.map((h) => (
                          <td key={h} data-loc={isLocationHeader(h) ? "" : undefined} className="border-l border-border px-3 py-2 whitespace-nowrap text-ink">{e.row[h] || "—"}</td>
                        ))}
                        <td className="border-l border-border px-3 py-2 whitespace-nowrap">
                          <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[11px] font-bold text-brand">{e.method}</span>
                        </td>
                        <td data-loc className="border-l border-border px-3 py-2">
                          {e.mapsLink ? (
                            <a href={e.mapsLink} target="_blank" rel="noopener noreferrer"
                              className="flex items-center gap-0.5 text-primary underline whitespace-nowrap">
                              <MapPin size={10} /> خريطة
                            </a>
                          ) : (
                            <span className="text-muted text-[10px] animate-pulse">جاري...</span>
                          )}
                        </td>
                        <td className="border-border px-3 py-2 whitespace-nowrap text-muted">{formatDate(e.checkedAt)}</td>
                      </tr>
                    );})}
                  </tbody>
                </table>
                {/* عرض مصغّر — لو فيه أكتر من ٤، الكل من زر «إظهار وتعديل اللوحات» */}
                {visible.length > 4 && (
                  <div className="py-2 text-center text-[11px] text-muted">
                    معروض ٤ من {visible.length} — للكل دوس «إظهار وتعديل اللوحات»
                  </div>
                )}
              </div>
            </div>

            {/* إظهار وتعديل اللوحات — نافذة تعديل/حذف بتأكيد حفظ */}
            <button onClick={openPlatesEditor}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/5 py-2.5 text-sm font-bold text-primary transition hover:bg-primary/10">
              <Pencil size={15} /> {memberLocks.edit ? "إظهار اللوحات" : "إظهار وتعديل اللوحات"}
            </button>

            {/* Export / Share Excel — 🔒 مستخبي عن عضو المجموعة المقفول عليه التحميل */}
            <div className={`flex gap-2 ${memberLocks.download ? "hidden" : ""}`}>
              <OpenDownloadButton
                build={async () => { const { blob, ext } = await buildFieldSheet(buildFieldRows()); return { blob, name: `التشييك-الميداني-${Date.now()}.${ext}` }; }}
                label="فتح الشيت"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 py-2.5 text-sm text-muted hover:text-ink transition disabled:opacity-60"
              />
              <button onClick={() => setShowFieldShareChooser(true)} disabled={shareBusy !== null}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-bold text-night transition disabled:opacity-60">
                <Share2 size={14} /> {shareBusy === "field" ? "جاري التجهيز..." : "مشاركة"}
              </button>
            </div>

            {/* خيار المشاركة: واتساب أو صورة */}
            {showFieldShareChooser && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowFieldShareChooser(false)}>
                <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-4 text-right shadow-xl" onClick={(e) => e.stopPropagation()}>
                  <h3 className="mb-3 text-sm font-bold text-ink">مشاركة شيت التسجيلات</h3>
                  {/* 📍 للكل — المالك جرّبه وقال «انشر للكل» (٢٨ سبتمبر ٢٠٢٦). */}
                  <label className="mb-3 flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-sm font-bold text-ink">
                    <input type="checkbox" checked={shareNoLocation}
                      onChange={(e) => setShareNoLocation(e.target.checked)}
                      className="h-4 w-4 accent-primary" />
                    بدون مواقع (من غير لينكات GPS)
                  </label>
                  <div className="flex flex-col gap-2">
                    <button onClick={() => { setShowFieldShareChooser(false); void shareFieldExcel(); }}
                      className="flex items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-bold text-night transition">
                      <Share2 size={15} /> واتساب (إكسيل)
                    </button>
                    <PlateImagesButton title="شيت التسجيلات"
                      build={() => fieldEntryImgRows(sortNear(visible), shareNoLocation)}
                      label="صورة"
                      className="flex items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/5 py-2.5 text-sm font-bold text-primary transition hover:bg-primary/10" />
                  </div>
                  <button onClick={() => setShowFieldShareChooser(false)}
                    className="mt-3 w-full rounded-lg border border-border py-2 text-xs font-bold text-muted transition hover:text-ink">
                    إلغاء
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* ── نافذة «إظهار وتعديل اللوحات» — تعديل/حذف بتأكيد حفظ ── */}
      {platesEditorOpen && (() => {
        // 🔴 نفس استبعاد العرض المصغّر بالحرف: النوع والملاحظات ليهم أعمدة خاصة
        //    تحت، فلو سابناهم هنا كمان هيتكرّروا مرتين في نفس الجدول.
        const allCols = checkTable?.headers.filter((h) => h !== checkPlateCol && selectedCheckCols.has(h) && h !== TYPE_KEY && !/ملاح/.test(h)) ?? [];
        const shownCols = allCols.filter((h) => peCols.has(h));
        // بحث برقم اللوحة — نطبّع الاتنين عشان المطابقة تشتغل مع/بدون فراغات وحروف EN.
        // المحرّر بيفتح على **نفس الشريحة** اللي المندوب واقف عليها: واقف على
        // «مطلوب ٥» ⇒ يشوف الـ٥، مش الـ١٦ ألف. (النسخة الكاملة draftFieldEntries
        // بتفضل زي ما هي عشان الحفظ والمقارنة يشتغلوا صح.) وبلا دمج مكرر —
        // ده محرّر، وخبط صف مكرّر معناه إن المندوب يعدّل واحد ويسيب أخوه.
        // البحث **مايخفيش** الباقي: القايمة بتفضل كاملة واللوحة المطابقة بتتعلّم
        // وبيتنطّ عليها — عشان المندوب يشوف اللي قبلها واللي بعدها في السياق.
        const { ids: matchIds, firstIdx: firstMatchIdx, firstId: firstMatchId } = peMatch;
        const q = peSearch.trim();
        // بنرسم **نافذة حوالين المطابق**، مش من أول القايمة لحد عنده.
        // التوسيع القديم (`slice(0, idx + 1)`) كان معناه إن اللوحة رقم ١٢ ألف
        // ترسم ١٢ ألف صف بخانات إدخال في لحظة — وده سبب تقل البحث، وبالأخص عند
        // آخر رقم (اللوحة بتكمل فيفضل مطابق واحد ممكن يكون في آخر القايمة).
        const win = focusWindow(peEntries.length, peShown, firstMatchIdx);
        const rows = peEntries.slice(win.start, win.end);
        const effShown = win.end;
        return (
          <div className="fixed inset-0 z-50 flex items-end pb-[env(safe-area-inset-bottom)] justify-center bg-black/60 sm:items-center">
            <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-2xl border-t border-border bg-surface sm:rounded-2xl" style={{ direction: "rtl" }}>
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <h3 className="text-sm font-bold text-ink">تعديل اللوحات ({peEntries.length})</h3>
                <button onClick={() => setPlatesEditorOpen(false)} className="text-muted hover:text-ink"><X size={18} /></button>
              </div>

              {/* بحث برقم اللوحة */}
              <div className="border-b border-border px-3 py-2">
                <div className="relative">
                  <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
                  <input dir="rtl" value={peSearch} onChange={(e) => setPeSearch(e.target.value)}
                    placeholder="ابحث برقم اللوحة..."
                    className="w-full rounded-xl border border-border bg-surface-2 py-2 pr-9 pl-8 text-sm text-ink placeholder:text-muted focus:border-primary focus:outline-none" />
                  {peSearch && (
                    <button onClick={() => setPeSearch("")} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink"><X size={14} /></button>
                  )}
                </div>
                {q && (
                  <p className="mt-1 text-[11px] text-muted">
                    {matchIds.size > 0
                      ? `${matchIds.size} نتيجة — متعلّمة في مكانها وسط باقي اللوحات`
                      : "مفيش لوحة مطابقة"}
                  </p>
                )}
                {/* تحديد الأعمدة المعروضة */}
                {allCols.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {allCols.map((h) => {
                      const on = peCols.has(h);
                      return (
                        <button key={h}
                          onClick={() => setPeCols((prev) => { const n = new Set(prev); n.has(h) ? n.delete(h) : n.add(h); return n; })}
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${on ? "border-primary bg-primary/15 text-primary font-bold" : "border-border text-muted"}`}>
                          {on ? "✓ " : ""}{h}
                        </button>
                      );
                    })}
                  </div>
                )}
                {/* 🗑️ مسح كذا لوحة مع بعض أو يوم كامل — `lib/recordsSelection.ts` (للكل من ٨ أكتوبر ٢٠٢٦) */}
                <div data-records-bulk className={`mt-2 flex flex-col gap-1.5 rounded-xl border border-danger/30 bg-danger/5 p-2 ${memberLocks.edit ? "hidden" : ""}`}>
                  <label className="flex items-center gap-2 text-[11px] font-bold text-ink">
                    <CalendarDays size={14} className="shrink-0 text-danger" />
                    <span className="shrink-0">مسح بالتاريخ:</span>
                    <select value={peDayEff} onChange={(ev) => peChooseDay(ev.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-border bg-surface-2 px-2 py-1.5 text-[12px] text-ink focus:border-primary focus:outline-none">
                      <option value="">كل الأيام</option>
                      {peDays.map((d) => (
                        <option key={d.key} value={d.key}>{dayLabel(d.key, dayKeyOf(new Date().toISOString()))} — {d.count} لوحة</option>
                      ))}
                    </select>
                  </label>
                  <div className="flex gap-1.5">
                    <button onClick={() => setPeSel((sel) => toggleAll(sel, peEntries.map((e) => e.id)))} disabled={peEntries.length === 0}
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-border bg-surface-2 py-1.5 text-[11px] font-bold text-ink transition active:scale-95 disabled:opacity-40">
                      {peAllSelected ? <Square size={13} /> : <CheckSquare size={13} />}
                      {peAllSelected ? "شيل التحديد" : "حدد الكل"} ({peEntries.length})
                    </button>
                    <button onClick={peDeleteSelected} disabled={peSel.size === 0}
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-danger py-1.5 text-[11px] font-bold text-white transition active:scale-95 disabled:opacity-40">
                      <Trash2 size={13} /> امسح المحدد ({peSel.size})
                    </button>
                  </div>
                  <p className="text-[10px] leading-relaxed text-muted">
                    اختار يوم ⇐ كل لوحاته بتتحدد. شيل العلامة من اللي مش عايز تمسحه، ودوس «امسح المحدد» وبعدين «احفظ التعديلات».
                  </p>
                </div>
              </div>

              {/* جدول زي الإكسيل — كل خانة قابلة للتعديل، وكل صف فيه زر حذف */}
              <div className="flex-1 overflow-auto p-2">
                {rows.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted">{q ? "مفيش لوحة بالرقم ده." : "مفيش لوحات في الشيت."}</p>
                ) : (
                  <table className="border-collapse w-full text-xs" style={{ direction: "rtl" }}>
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-surface-2 text-muted">
                        <th className="border-b border-l border-border px-2 py-2 text-center font-bold whitespace-nowrap">تحديد</th>
                        <th className="border-b border-l border-border px-2 py-2 text-right font-bold whitespace-nowrap">رقم اللوحة</th>
                        {/* 📋 نفس أعمدة العرض المصغّر بالظبط — المحرّر كان بيعرض
                            أعمدة **ملف التشييك** بس، فالمندوب يفتح «إظهار وتعديل»
                            ويلاقي بيانات العربية (النوع · الحي-الشارع · الموقع ·
                            التاريخ) مختفية رغم إنها ظاهرة في الـ٤ اللي فوق. */}
                        <th className="border-b border-l border-border px-2 py-2 text-right font-bold whitespace-nowrap">النوع</th>
                        <th className="border-b border-l border-border px-2 py-2 text-right font-bold whitespace-nowrap">ملاحظات</th>
                        {/* 🏘️🛣️ «داتا التسجيلات»: الحي والشارع عمودين بيتعدّلوا (`mjAreaEdit`) — «سجل التشييك» زي ما هو */}
                        {mjAreaEdit
                          ? MJ_AREA_EDIT_COLUMNS.map((k) => (
                            <th key={k} data-loc={isLocationHeader(k) ? "" : undefined} className="border-b border-l border-border px-2 py-2 text-right font-bold whitespace-nowrap">{k}</th>
                          ))
                          : <th className="border-b border-l border-border px-2 py-2 text-right font-bold whitespace-nowrap">الحي-الشارع</th>}
                        {shownCols.map((h) => (
                          <th key={h} data-loc={isLocationHeader(h) ? "" : undefined} className="border-b border-l border-border px-2 py-2 text-right font-bold whitespace-nowrap">{h}</th>
                        ))}
                        <th className="border-b border-l border-border px-2 py-2 text-right font-bold whitespace-nowrap">الحالة</th>
                        <th className="border-b border-l border-border px-2 py-2 text-right font-bold whitespace-nowrap" data-loc>GPS</th>
                        <th className="border-b border-l border-border px-2 py-2 text-right font-bold whitespace-nowrap">التاريخ</th>
                        <th className="border-b border-border px-2 py-2 text-center font-bold whitespace-nowrap">حذف</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((e) => {
                        const hit = matchIds.has(e.id);
                        return (
                        <tr key={e.id}
                          ref={e.id === firstMatchId ? peFirstHitRef : undefined}
                          className={`border-b border-border ${hit ? "bg-primary/15" : peSel.has(e.id) ? "bg-danger/10" : ""}`}>
                          <td className="border-l border-border p-1 text-center">
                            <input type="checkbox" checked={peSel.has(e.id)} disabled={memberLocks.edit} onChange={() => setPeSel((sel) => toggleSel(sel, e.id))}
                              aria-label="حدد اللوحة" className="h-4 w-4 accent-danger" />
                          </td>
                          <td className="border-l border-border p-1 whitespace-nowrap">
                            <input dir="rtl" value={e.plate} readOnly={memberLocks.edit} onChange={(ev) => peUpdatePlate(e.id, ev.target.value)}
                              className={`w-28 rounded border border-transparent bg-transparent px-2 py-1 text-ink hover:border-border focus:border-primary focus:bg-surface-2 focus:outline-none ${hit ? "font-black text-primary" : "font-bold"}`} />
                          </td>
                          {/* النوع والملاحظات — بيتعدّلوا في **المسوّدة** زي باقي
                              الخانات (بيتحفظوا مع «احفظ التعديلات»)، مش فوراً زي
                              العرض المصغّر. الاتنين بيتخزّنوا جوّه `row`. */}
                          <td className="border-l border-border p-1 whitespace-nowrap">
                            <input dir="rtl" value={e.row[TYPE_KEY] ?? ""} readOnly={memberLocks.edit} onChange={(ev) => peUpdateField(e.id, TYPE_KEY, ev.target.value)}
                              placeholder="النوع…"
                              className="w-24 rounded border border-transparent bg-transparent px-2 py-1 text-ink placeholder:text-muted hover:border-border focus:border-primary focus:bg-surface-2 focus:outline-none" />
                          </td>
                          <td className="border-l border-border p-1 whitespace-nowrap">
                            <input dir="rtl" value={entryNotes(e)} readOnly={memberLocks.edit} onChange={(ev) => peUpdateField(e.id, notesKeyOf(e.row ?? {}), ev.target.value)}
                              placeholder="ملاحظة…"
                              className="w-28 rounded border border-transparent bg-transparent px-2 py-1 text-ink placeholder:text-muted hover:border-border focus:border-primary focus:bg-surface-2 focus:outline-none" />
                          </td>
                          {/* الحي والشارع بيتعدّلوا في **المسوّدة** زي النوع والملاحظات (بيتحفظوا مع «احفظ التعديلات») */}
                          {mjAreaEdit
                            ? MJ_AREA_EDIT_COLUMNS.map((k) => (
                              <td key={k} data-loc={isLocationHeader(k) ? "" : undefined} className="border-l border-border p-1 whitespace-nowrap">
                                <input dir="rtl" value={mjAreaEditValue(e.row, k)} readOnly={memberLocks.edit} onChange={(ev) => peUpdateField(e.id, k, ev.target.value)}
                                  placeholder={k === STREET_KEY ? "الشارع…" : "الحي…"}
                                  className="w-28 rounded border border-transparent bg-transparent px-2 py-1 text-ink placeholder:text-muted hover:border-border focus:border-primary focus:bg-surface-2 focus:outline-none" />
                              </td>
                            ))
                            : <td className="border-l border-border p-1 whitespace-nowrap text-muted">{areaOf(e.row) || "—"}</td>}
                          {shownCols.map((h) => (
                            <td key={h} data-loc={isLocationHeader(h) ? "" : undefined} className="border-l border-border p-1 whitespace-nowrap">
                              <input dir="rtl" value={e.row[h] ?? ""} readOnly={memberLocks.edit} onChange={(ev) => peUpdateField(e.id, h, ev.target.value)}
                                className="w-28 rounded border border-transparent bg-transparent px-2 py-1 text-ink hover:border-border focus:border-primary focus:bg-surface-2 focus:outline-none" />
                            </td>
                          ))}
                          <td className="border-l border-border p-1 whitespace-nowrap">
                            <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[11px] font-bold text-brand">{e.method}</span>
                          </td>
                          <td data-loc className="border-l border-border p-1 whitespace-nowrap">
                            {e.mapsLink ? (
                              <a href={e.mapsLink} target="_blank" rel="noopener noreferrer"
                                className="flex items-center gap-0.5 text-primary underline whitespace-nowrap">
                                <MapPin size={10} /> خريطة
                              </a>
                            ) : <span className="text-muted">—</span>}
                          </td>
                          <td className="border-l border-border p-1 whitespace-nowrap text-muted">{formatDate(e.checkedAt)}</td>
                          <td className="p-1 text-center">
                            {!memberLocks.edit && <button onClick={() => peDeleteEntry(e.id)} title="حذف اللوحة"
                              className="rounded-lg border border-danger/40 bg-danger/10 p-1.5 text-danger transition hover:bg-danger/20"><Trash2 size={14} /></button>}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
                {/* مستشعر آخر القايمة — بيزوّد دفعة تلقائياً مع التمرير */}
                {hasMore(peEntries.length, effShown) && (
                  <div ref={peMoreRef} className="flex flex-col items-center gap-1 py-3">
                    <span className="text-[11px] text-muted">
                      معروض {Math.min(effShown, peEntries.length)} من {peEntries.length}
                    </span>
                    <button onClick={() => setPeShown((s) => growShown(peEntries.length, Math.max(s, effShown)))}
                      className="rounded-lg border border-border bg-surface-2 px-3 py-1 text-xs font-bold text-primary transition hover:bg-surface">
                      عرض المزيد
                    </button>
                  </div>
                )}
              </div>

              <div className="border-t border-border p-3">
                {platesEditorDirty ? (
                  <div className="flex flex-col gap-1.5">
                    <p className="text-center text-[11px] text-alert">عملت تعديلات — تحب تحفظها؟{peRemovedN > 0 ? ` (هيتمسح ${peRemovedN} لوحة)` : ""}</p>
                    <div className="flex gap-2">
                      <button onClick={() => setPlatesEditorOpen(false)}
                        className="flex-1 rounded-xl border border-border py-2.5 text-sm text-muted transition active:scale-95">لا، إلغاء</button>
                      <button onClick={savePlatesEditor}
                        className="flex-1 rounded-xl bg-primary py-2.5 text-sm font-bold text-night transition active:scale-95">نعم، احفظ التعديلات</button>
                    </div>
                  </div>
                ) : (
                  <button onClick={() => setPlatesEditorOpen(false)}
                    className="w-full rounded-xl border border-border py-2.5 text-sm text-muted">إغلاق</button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

    </div>
  );
}

/**
 * مفتاح «التصدير التلقائي» — نفس المفتاح بيظهر في التلات طرق (يدوي/كاميرا/صوت)
 * وبيتحكم فيهم كلهم. مقفول = المندوب لازم يدوس «تصدير للسجلات» زي ما كان.
 */
function AutoExportToggle({ on, onToggle, waiting }: { on: boolean; onToggle: () => void; waiting: number }) {
  return (
    <button
      onClick={onToggle}
      aria-pressed={on}
      className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition active:scale-95 ${
        on ? "border-brand bg-brand/10 text-brand" : "border-border bg-surface-2 text-muted"
      }`}
    >
      <span className="flex items-center gap-1.5">
        {on ? <Zap size={14} /> : <ZapOff size={14} />}
        التصدير التلقائي
      </span>
      <span className="flex items-center gap-1.5">
        <span className="text-[10px] font-normal">
          {!on ? "لازم تدوس تصدير" : waiting > 0 ? `${waiting} مستنية الموقع` : "بتروح للسجلات لوحدها"}
        </span>
        <span className={`relative h-5 w-9 shrink-0 rounded-full transition ${on ? "bg-brand" : "bg-border"}`}>
          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-surface transition-all ${on ? "right-0.5" : "right-[1.125rem]"}`} />
        </span>
      </span>
    </button>
  );
}
