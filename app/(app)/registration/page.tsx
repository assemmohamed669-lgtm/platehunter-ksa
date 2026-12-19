"use client";

import {
  useState,
  useEffect,
  useRef,
  useCallback,
} from "react";
import {
  Mic,
  MicOff,
  MapPin,
  Wifi,
  WifiOff,
  Download,
  RefreshCw,
  AlertCircle,
  X,
  AlertTriangle,
  Share2,
  Eye,
  EyeOff,
  CheckCircle2,
  XCircle,
  Upload,
  Check,
  KeyRound,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { locationHiddenNow } from "@/lib/groupLocks";
import { memberSheetBlob } from "@/lib/locationBlob";
import { blockSheetShare } from "@/lib/memberShareGuard";
import PlateBadge from "@/components/PlateBadge";
import RecordingsTable from "@/components/RecordingsTable";
import OpenDownloadButton from "@/components/OpenDownloadButton";
import { gpsService, toMapsLink, type GpsCoords } from "@/lib/gps";
import { useRouter } from "next/navigation";
import { getActiveDeepgramKey, getDeepgramKey, PLATE_LETTER_KEYTERMS } from "@/lib/deepgramKey";
import { getVoiceEngine, getSpeechmaticsKey, getElevenlabsKey, getGroqKey } from "@/lib/voiceKeys";
import { type SpeechmaticsHandle } from "@/lib/speechmaticsRT";
import { createSpeechGate, type SpeechGate } from "@/lib/audioGate";
import { fireWantedAlert } from "@/lib/wantedAlert";
import { parseSessionChunk, newSessionState, type SessionState, type SessionEvent } from "@/lib/sessionParser";
import { reverseGeocode } from "@/lib/geocoding";
import {
  saveRecording,
  getAllRecordings,
  deleteRecording,
  updateGeodata,
  updateNotes,
  updatePlate,
  updateRecordingField,
  saveUploadedFile,
  getUploadedFile,
  deleteUploadedFile,
  saveFieldCheckEntry,
  saveVoiceSession,
  type RecordingEntry,
  type FieldCheckEntry,
} from "@/lib/idb";
import { findDuplicates, normalizePlate, bankPlateToArabic, detectPlateColumn, pickBestHypothesis, applyLetterConfusions, recordLetterCorrections, serializeLetterConfusions, deserializeLetterConfusions, applyWordBlend, recordWordBlend, serializeWordBlend, deserializeWordBlend, mergeCountMaps, diffLetterCorrections, buildWantedIndex, anchorPlateToWanted, plateNeedsReview, isValidManualPlate, type LetterConfusionMap, type WordBlendMap } from "@/lib/plateParser";
import { fetchSharedCorrections, pushCorrection, flushPendingCorrections } from "@/lib/plateCorrectionsSync";
import { type StructuredRow } from "@/lib/structuredPlates";
import ZoomControl, { zoomFontPx } from "@/components/ZoomControl";
import { usePinchZoom } from "@/components/usePinchZoom";
import { matchesPreferred } from "@/lib/sortingCols";
import { syncPending, restoreRecordings, registerOnlineSync } from "@/lib/sync";
import { supabase } from "@/lib/supabaseClient";
import { authHeader } from "@/lib/authHeader";
import { exportRecordingsToExcel, parseExcelFile, buildSpreadsheetBlob, buildSortBlobBestEffort, openExcelBlob, shareExcelBlob, toSafeCacheFilename, type ExcelTable } from "@/lib/excel";
import dynamic from "next/dynamic";
import { MJ_CLIP_SHARE_FOR_DELEGATES, MJ_FLAG_COL, MJ_PAUSE_FOR_DELEGATES, MJ_SHARE_FOR_DELEGATES, MJ_STREET_FOR_DELEGATES, canUseMujammaa, selectWithOptional } from "@/lib/mujammaaAccess";
import { recordingShareName, recordingShareRows, recordingShareTime } from "@/lib/recordingShare";
import { loadAgentPreview, saveAgentPreview } from "@/lib/mujammaaPreview";
import SharedCheckFileBox from "@/components/SharedCheckFileBox";
import { saveMujammaaRecords } from "@/lib/mujammaaRecords";
import type { PlateEntry } from "@/components/mujammaa/lib/plateEntry";
import type { BankSheet } from "@/components/mujammaa/lib/bankSheet";

/**
 * 🧮 المجمّع (صفحة المعمل «كامل ⚡» بالحرف — `components/mujammaa`) — للسوبر أدمن بس.
 * المالك (١٦ أكتوبر ٢٠٢٦): «تنقل شغل المجمع زي ماهو في صفحه التسجيل … ظاهرة للسوبر
 * ادمن فقط». بيتحمّل لما يتفتح بس (مش مع كل فتحة للصفحة) ومن غير SSR (بيستخدم
 * الميك وIndexedDB والموقع من أول سطر).
 */
const MujammaaSection = dynamic(
  () => import("@/components/mujammaa/MujammaaSection"),
  { ssr: false, loading: () => <p className="py-6 text-center text-xs text-muted">بيحمّل المجمّع…</p> },
);

const SPEEDS = [0.5, 1, 1.5, 2] as const;

const LS_LETTER_CONFUSIONS = "ph:registration:letterConfusions";
const LS_WORD_BLENDS = "ph:registration:wordBlends";
const LS_ANALYSIS_MODE = "ph:registration:analysisMode";
const LS_PACER = "ph:registration:pacer";
/** 🧮 «المجمّع» / «التسجيل القديم» — آخر اختيار للسوبر أدمن */
const LS_REG_MODE = "ph:registration:mode";
/**
 * 📴 آخر صلاحية متأكدة للحساب ده على الجهاز ده (super | agent | none) — مراجعة ١٨ أكتوبر: من غير نت
 * (أو نت بطيء) فحص الحساب بيفشل، والمندوب كان بيلاقي «التسجيل القديم» بتاع السوبر أدمن بدل المجمّع.
 * المجمّع بيسجّل ويحفظ على الموبايل من غير نت، فالمندوب لازم يفضل عليه. بالحساب (`uid`) مش بالجهاز.
 */
const LS_MJ_ACCESS = "ph:mj:access:";
type MjAccess = "super" | "agent" | "none";
function readMjAccess(uid: string): MjAccess | null {
  try {
    const v = localStorage.getItem(LS_MJ_ACCESS + uid);
    return v === "super" || v === "agent" || v === "none" ? v : null;
  } catch {
    return null;
  }
}
function writeMjAccess(uid: string, a: MjAccess) {
  try {
    localStorage.setItem(LS_MJ_ACCESS + uid, a);
    localStorage.setItem(LS_MJ_LAST, JSON.stringify({ uid, a }));
  } catch {
    /* تخزين مقفول */
  }
}
/**
 * آخر حساب اتأكد على الجهاز — من غير نت أكتر من ساعة الجلسة بتنتهي و`getSession` بترجع فاضية
 * **بغلط** (مش خروج) ⇒ نفس الحساب اللي كان شغّال. مراجعة ١٨ أكتوبر (جولة ٢).
 */
const LS_MJ_LAST = "ph:mj:access:last";
function readLastMjAccess(): { uid: string; a: MjAccess } | null {
  try {
    const v = JSON.parse(localStorage.getItem(LS_MJ_LAST) || "null");
    if (v && typeof v.uid === "string" && (v.a === "super" || v.a === "agent" || v.a === "none")) return v;
  } catch {
    /* مافيش */
  }
  return null;
}
/** الحساب الشغّال: الجلسة، ولو انتهت من غير نت (غلط مش خروج) ⇒ آخر حساب اتأكد */
async function currentUidForMujammaa(): Promise<string> {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (data.session?.user?.id) return data.session.user.id;
    if (error) return readLastMjAccess()?.uid ?? "";
  } catch {
    return readLastMjAccess()?.uid ?? "";
  }
  return "";
}

// Vercel rejects any serverless function request over 4.5MB — at this
// recorder's fixed 96kbps bitrate that's roughly 5 minutes of audio, so 180s
// per chunk (~2.2MB) still leaves a healthy margin. The longer chunk is a
// deliberate trade: each live chunk-switch stops/restarts the recorder, and
// the sub-second gap in between can clip a plate spoken right on the boundary.
// Fewer switches ⇒ fewer boundaries ⇒ fewer chances to lose a plate. (Chunk
// TEXTS are joined before parsing, so a lossless cut is healed automatically —
// only the live switch-gap actually drops audio, which this reduces.)
// 90 ثانية بدل 180: أول نتيجة أسرع 2×. الذيل النصي الناقص بيترحّل عبر
// sessionParser (carry-over) — لكن انتبه: تبديل المسجّل نفسه بيسيب فجوة صوتية
// فيزيائية ~100-300ms كل دورة (كلام فيها مش بيتسجّل أصلاً والترحيل مايقدرش
// يصلّح صوت ماتسجّلش) — فمابننزلش عن 90ث عشان مانضاعفش عدد الفجوات.
const GROQ_CHUNK_MS = 90_000;
// حارس Deepgram: لو عدّت المدة دي والمندوب بيتكلم ومفيش أي نص وصل → أعِد البث.
// (نفس قيمة التشييك الصوتي بالضبط.)
const DG_SILENT_MS = 20000;

// تنبيه صوتي قصير للوحة شكلها غلط (مش ٣ حروف+٤ أرقام) وقت الحفظ الحي — نبرة واطية
// (٣٢٠هرتز) مميّزة عن تنبيه «المطلوب»، عشان المندوب ياخد باله ويعيد قولها.
function playShapeAlert() {
  try {
    const AC = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext });
    const Ctor = AC.AudioContext || AC.webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = 320;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    o.connect(g); g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.36);
    o.onended = () => { try { void ctx.close(); } catch { /* ignore */ } };
  } catch { /* الصوت غير متاح — نتجاهل */ }
}

interface GroqChunkResult {
  text: string;
  audioBase64: string;
  mimeType: string;
}

// Uploads one finished recording chunk and returns its transcribed text
// alongside the raw audio (kept so the session's audio can be saved for
// playback later). Retries once on a genuine network failure (fetch()
// throwing — offline, DNS blip, timeout) since that's transient; an actual
// error response from Groq (bad key, bad format) is not retried since
// repeating the identical request would just fail identically again.
async function uploadGroqChunk(
  chunk: { value: { recordDataBase64: string; mimeType: string } },
  apiKey: string,
  retriesLeft = 1
): Promise<GroqChunkResult> {
  let res: Response;
  try {
    res = await fetch("/api/transcribe", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await authHeader()) },
      body: JSON.stringify({
        audio: chunk.value.recordDataBase64,
        mimeType: chunk.value.mimeType,
        apiKey,
      }),
    });
  } catch (networkErr) {
    if (retriesLeft > 0) {
      await new Promise((r) => setTimeout(r, 1500));
      return uploadGroqChunk(chunk, apiKey, retriesLeft - 1);
    }
    throw networkErr;
  }
  const data = await res.json();
  if (!data.text) {
    // Tag the error with Groq's error code (e.g. "unsupported_format") so
    // callers — specifically handleUploadAudioFile's re-encode fallback —
    // can react to THAT specific failure without string-matching Groq's
    // human-readable message text.
    const err = new Error(data.hint || data.detail || data.error || "unknown") as Error & { code?: string };
    err.code = data.error;
    throw err;
  }
  return {
    text: String(data.text).trim(),
    audioBase64: chunk.value.recordDataBase64,
    mimeType: chunk.value.mimeType,
  };
}

// Byte-concatenates base64-encoded audio parts. Only valid for self-framed
// formats where decoders read frame-by-frame regardless of file boundaries
// (verified for raw ADTS AAC, the native recorder's output) — callers must
// not use this for container formats like mp4/webm where it would produce
// a corrupt file.
function concatBase64Audio(parts: string[]): string {
  const buffers = parts.map((b64) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  });
  const total = buffers.reduce((sum, b) => sum + b.length, 0);
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const b of buffers) { combined.set(b, offset); offset += b.length; }
  let binary = "";
  for (let i = 0; i < combined.length; i++) binary += String.fromCharCode(combined[i]);
  return btoa(binary);
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

// Assembles one playable audio clip from successfully-transcribed chunks —
// only when every chunk shares the same MIME type. Byte-concatenating raw
// ADTS AAC (the native recorder's format, and this file's own compression
// output) produces valid playable audio (self-framed, verified); other
// container formats (web's mp4/webm) are NOT safely concatenable this way,
// so a single audio clip is kept as-is and multi-chunk sessions in those
// formats skip audio-saving rather than risk producing a corrupt file.
function assembleSessionAudio(chunks: GroqChunkResult[]): { base64: string; mimeType: string } | null {
  if (chunks.length === 1) return { base64: chunks[0].audioBase64, mimeType: chunks[0].mimeType };
  if (chunks.length > 1 && chunks[0].mimeType === "audio/aac" && chunks.every((c) => c.mimeType === chunks[0].mimeType)) {
    try {
      return { base64: concatBase64Audio(chunks.map((c) => c.audioBase64)), mimeType: chunks[0].mimeType };
    } catch {
      return null;
    }
  }
  return null;
}

const FFMPEG_CORE_BASE_URL = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd";

// Compresses a picked audio file to a small AAC (adequate for speech, not
// music) and, if it's still over the limit after compression (a genuinely
// long recording rather than just an inefficient format), segments it into
// GROQ_CHUNK_MS-ish pieces — same reasoning as live-recording chunking.
// Loads ffmpeg.wasm lazily (only when a file actually needs it — the core
// is a ~31MB one-time download, too heavy to load on every page visit).
async function compressAndChunkAudioFile(
  file: File,
  maxBytes: number,
  onStatus: (s: string) => void
): Promise<{ base64: string; mimeType: string }[]> {
  const { FFmpeg } = await import("@ffmpeg/ffmpeg");
  const { fetchFile, toBlobURL } = await import("@ffmpeg/util");

  onStatus("⏳ جارٍ تحميل أداة الضغط (أول مرة بس)…");
  const ffmpeg = new FFmpeg();
  try {
    await ffmpeg.load({
      coreURL: await toBlobURL(`${FFMPEG_CORE_BASE_URL}/ffmpeg-core.js`, "text/javascript"),
      wasmURL: await toBlobURL(`${FFMPEG_CORE_BASE_URL}/ffmpeg-core.wasm`, "application/wasm"),
    });

    onStatus("⏳ جارٍ ضغط الملف…");
    const inputExt = file.name.match(/\.[a-zA-Z0-9]+$/)?.[0] || ".dat";
    await ffmpeg.writeFile(`input${inputExt}`, await fetchFile(file));
    // Mono + 64kbps is well above what's needed to understand dictated speech,
    // and shrinks even an uncompressed WAV drastically.
    await ffmpeg.exec(["-i", `input${inputExt}`, "-vn", "-ac", "1", "-b:a", "64k", "-f", "adts", "compressed.aac"]);
    const compressed = await ffmpeg.readFile("compressed.aac");
    const compressedBytes = compressed instanceof Uint8Array ? compressed : new TextEncoder().encode(String(compressed));

    if (compressedBytes.byteLength <= maxBytes) {
      return [{ base64: uint8ToBase64(compressedBytes), mimeType: "audio/aac" }];
    }

    onStatus("⏳ الملف لسه طويل بعد الضغط، جارٍ تقسيمه…");
    await ffmpeg.exec([
      "-i", "compressed.aac",
      "-f", "segment", "-segment_time", String(GROQ_CHUNK_MS / 1000), "-c", "copy",
      "seg%03d.aac",
    ]);
    const entries = await ffmpeg.listDir("/");
    const segmentNames = entries
      .map((e: { name: string }) => e.name)
      .filter((name: string) => /^seg\d+\.aac$/.test(name))
      .sort((a: string, b: string) => parseInt(a.match(/\d+/)![0], 10) - parseInt(b.match(/\d+/)![0], 10));

    const chunks: { base64: string; mimeType: string }[] = [];
    for (const name of segmentNames) {
      const data = await ffmpeg.readFile(name);
      const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
      chunks.push({ base64: uint8ToBase64(bytes), mimeType: "audio/aac" });
    }
    return chunks;
  } finally {
    // Each call spins up a fresh worker + WASM instance — without an explicit
    // terminate, uploading several oversized files in one session would pile
    // up terminated-in-name-only workers that never actually release memory.
    ffmpeg.terminate();
  }
}

// A plate freshly extracted from a transcript, ready to save immediately.
// `originalPlate` is the raw pre-correction value the recognizer/parser produced —
// kept on the saved RecordingEntry so a later edit in the table can be diffed
// against it to learn a letter confusion.
type ExtractedPlate = { plate: string; originalPlate: string; vehicleType: string; notes: string; uncertain: boolean; rawLetterSource?: string };

function formatDate(iso: string): string {
  const d = new Date(iso);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${dd}-${mm}-${yyyy} ${hh}:${min}`;
}

function uid(): string {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const LS_RECORDER_NAME = "ph:registration:recorderName";
const LS_DISTRICT = "ph:registration:district";
const LS_EXCEL_NAME = "ph:registration:excelName";
// Each agent's own Groq key — stored on-device only, never sent anywhere but
// our own /api/transcribe route (which forwards it straight to Groq). Usage
// is billed against the agent's own free-tier account, not a shared one.
const LS_GROQ_API_KEY = "ph:registration:groqApiKey";
const LS_GROQ_PIN_HASH = "ph:registration:groqPinHash";

// SHA-256 hash of a PIN, hex-encoded — the raw PIN is never persisted.
async function hashPin(pin: string): Promise<string> {
  const bytes = new TextEncoder().encode(pin);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function defaultExcelName(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `اكسيل-${dd}-${mm}-${yyyy}`;
}

function emailToName(email: string): string {
  return email.replace("@platehunter.local", "").replace(/@.*/, "");
}

// ── Web Speech API types ─────────────────────────────────────────────────────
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

// ── Match modal ───────────────────────────────────────────────────────────────
interface MatchedPlate {
  plate: string;
  vehicleType?: string;
  street?: string;
  district?: string;
  mapsLink?: string;
}

function MatchModal({ matches, onClose }: { matches: MatchedPlate[]; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-brand p-6 shadow-2xl max-h-[85vh] flex flex-col">
        <div className="mb-4 flex items-center justify-center gap-2 shrink-0">
          <AlertTriangle size={28} className="text-night animate-bounce" />
          <span className="text-xl font-black text-night">
            {matches.length === 1 ? "لوحة متطابقة!" : `${matches.length} لوحات متطابقة!`}
          </span>
        </div>

        <div className="flex flex-col gap-3 overflow-y-auto flex-1">
          {matches.map((match, i) => (
            <div key={i} className="rounded-xl bg-white/15 p-3 text-center">
              <div className="mb-2 flex justify-center">
                <PlateBadge value={match.plate} size="lg" />
              </div>
              {match.vehicleType && (
                <p className="mb-1 text-base font-bold text-night">{match.vehicleType}</p>
              )}
              {(match.street || match.district) && (
                <p className="mb-1 text-sm text-night/80">
                  {match.street}{match.district ? ` • ${match.district}` : ""}
                </p>
              )}
              {match.mapsLink && (
                <a
                  href={match.mapsLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-bold text-night underline"
                >
                  📍 افتح الموقع في الخريطة
                </a>
              )}
            </div>
          ))}
        </div>

        <button
          onClick={onClose}
          className="mt-4 w-full rounded-xl bg-night py-3 text-base font-bold text-brand transition hover:bg-night/80 shrink-0"
        >
          إغلاق
        </button>
      </div>
    </div>
  );
}

export default function RegistrationPage() {
  const [agentId, setAgentId] = useState<string | null>(null);
  const [recorderName, setRecorderName] = useState<string>("");
  const [manualDistrict, setManualDistrict] = useState<string>("");
  // نسخ حية للقيم اللي الحفظ الحي (closures المؤقّت/الطابور) محتاج أحدث نسخة
  // منها — الـ state المجمّد وقت بدء التسجيل مايتغيّرش جوّه الـ closure.
  const agentIdRef = useRef<string | null>(null);
  const recorderNameRef = useRef("");
  const manualDistrictRef = useRef("");
  const checkPlatesRef = useRef<Set<string>>(new Set());
  const wantedIndexRef = useRef<Map<string, string[]>>(new Map());
  useEffect(() => { agentIdRef.current = agentId; }, [agentId]);
  useEffect(() => { recorderNameRef.current = recorderName; }, [recorderName]);
  useEffect(() => { manualDistrictRef.current = manualDistrict; }, [manualDistrict]);
  const [excelName, setExcelName] = useState<string>("");
  // When set, recording switches from the local (free, less accurate) device
  // speech recognizer to actual audio capture sent to Groq's cloud Whisper —
  // each agent's own key, so usage never pools onto a shared account.
  const [groqApiKey, setGroqApiKey] = useState<string>("");
  const [showGroqKey, setShowGroqKey] = useState(false);
  const [groqSectionOpen, setGroqSectionOpen] = useState(false); // collapse/expand the whole Groq-key box
  const [groqTestStatus, setGroqTestStatus] = useState<"idle" | "testing" | "ok" | "failed">("idle");
  const [groqTestError, setGroqTestError] = useState<string | null>(null);
  // PIN-gates revealing/clearing the Groq key — someone who grabs the phone
  // while the key happens to be shown (or reachable via the clear button)
  // shouldn't be able to see or wipe it without this. Stored as a hash only,
  // never the raw PIN. Recovery has no email on file to reset via (agent
  // accounts use a synthetic @platehunter.local address, not a real inbox —
  // see lib/auth.ts) — so "forgot PIN" re-verifies the agent's own account
  // password instead, then lets them set a new PIN for the same key.
  const [agentEmail, setAgentEmail] = useState<string>("");
  const [groqPinHash, setGroqPinHash] = useState<string | null>(null);
  const [pinPrompt, setPinPrompt] = useState<{ mode: "setup" | "verify" | "forgot"; onSuccess: () => void } | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [pinConfirmInput, setPinConfirmInput] = useState("");
  const [forgotPasswordInput, setForgotPasswordInput] = useState("");
  const [pinFlowError, setPinFlowError] = useState<string | null>(null);
  const [pinFlowBusy, setPinFlowBusy] = useState(false);
  const [showPinInput, setShowPinInput] = useState(false);
  const [gps, setGps] = useState<GpsCoords | null>(null);
  const [isOnline, setIsOnline] = useState(true);

  // حارس: صفحة التسجيل للسوبر أدمن فقط — أي مستخدم تاني يترجّع للتشييك.
  const router = useRouter();
  /**
   * 🧮 المجمّع ليه تأكيده هو: الحارس ده بيعدّي الصفحة لو الفحص فشل (`return`/`catch`)،
   * فالمجمّع مابيظهرش غير لما `is_super === true` يرجع فعلاً — غير كده التسجيل القديم.
   */
  const [superOk, setSuperOk] = useState(false);
  /**
   * 🧮➡️ المندوب المشترك في **كل** الخدمات (١٨ أكتوبر ٢٠٢٦ — `canUseMujammaa`): المجمّع بس، من غير
   * «التسجيل القديم» ولا الشروحات ولا التقارير. المالك: «متاح مبدأيا ل اللي مشترك في كل خدمات
   * البرنامج يظهر معاه تلقائي لكن اللي مشترك صوت بس واللي مشترك فرز بس ميظهرش معاهم».
   */
  const [mjAgentOk, setMjAgentOk] = useState(false);
  /** آخر صلاحية متأكدة على الجهاز (قبل ما الفحص يرجع) — `null` = مافيش */
  const [cachedAccess, setCachedAccess] = useState<MjAccess | null>(null);
  /**
   * الفحص خلص (أو عدّى ٤ث)؟ — قبله مافيش محتوى خالص: لو التسجيل القديم ظهر الأول
   * والمندوب بدأ يسجّل، أول ما `superOk` يرجع المجمّع كان هيغطّيه والميك شغّال ورا.
   */
  const [superChecked, setSuperChecked] = useState(false);
  /** المجمّع اتفتح مرة ⇒ يفضل متحمّل (مخفي في «القديم») — التسجيل والتفريغ مايقفوش لما تبدّل */
  const [mjOpened, setMjOpened] = useState(false);
  /** المجمّع بيسجّل أو بيقفل المقطع ⇒ المفتاح مقفول (الميك واحد) */
  const [mjBusy, setMjBusy] = useState(false);
  const [regMode, setRegModeState] = useState<"classic" | "mujammaa">("mujammaa");
  useEffect(() => {
    try {
      if (localStorage.getItem(LS_REG_MODE) === "classic") setRegModeState("classic");
    } catch { /* تخزين مقفول — الافتراضي */ }
  }, []);
  function setRegMode(m: "classic" | "mujammaa") {
    setRegModeState(m);
    try { localStorage.setItem(LS_REG_MODE, m); } catch { /* ignore */ }
  }
  /**
   * 👁️ «زي المندوب» (١٨ أكتوبر ٢٠٢٦ — `lib/mujammaaPreview.ts`): السوبر أدمن بيشوف «التسجيل» بنفس مسار
   * المندوب بالظبط (المجمّع على طول · من غير المفتاح ولا الشروحات ولا التقارير). المالك: «اظهر ليا انا بس
   * اللي هيظهر للمناديب وبعدين ابقي رجع تاني التقارير وكل حاجه». بيتقري بعد التحميل (مش وقت SSR).
   */
  const [agentPreview, setAgentPreviewState] = useState(false);
  useEffect(() => {
    setAgentPreviewState(loadAgentPreview());
  }, []);
  function setAgentPreview(on: boolean) {
    setAgentPreviewState(on);
    saveAgentPreview(on);
  }
  const asAgent = superOk && agentPreview;
  /** الصفحة بتتعرض زي المندوب (مندوب فعلاً أو السوبر أدمن في «زي المندوب») */
  const agentView = mjAgentOk || asAgent;
  /**
   * 📥 ملف التشييك من «التسجيل» كمان (١٨ أكتوبر — المالك: «لو غير الملف بتاع التشييك من صفحه التشييك او من
   * صفحه المجمع يظهر في باقي الصفحات والبرنامج يعتمدة في كل حاجه»). العدد من المجمّع نفسه (مافيش فهرس تاني).
   */
  const [mjCheckInfo, setMjCheckInfo] = useState<{ plates: number | null; files: number } | null>(null);
  useEffect(() => {
    if ((superOk && (asAgent || regMode === "mujammaa")) || mjAgentOk) setMjOpened(true);
  }, [superOk, regMode, mjAgentOk, asAgent]);
  /** المجمّع ظاهر دلوقتي؟ — السوبر أدمن بالمفتاح (أو «زي المندوب»)، والمندوب دايماً */
  const mjShown = superOk ? asAgent || regMode === "mujammaa" : mjAgentOk;
  useEffect(() => {
    // النت بطيء/معلّق ⇒ التسجيل القديم يظهر بعد ٤ث بالكتير (زي ما كان قبل كده: الحارس بيعدّي)
    const t = setTimeout(() => setSuperChecked(true), 4000);
    let alive = true;
    (async () => {
      // 📴 الجلسة على الجهاز (من غير نت) ⇒ آخر صلاحية متأكدة لنفس الحساب، قبل الفحص
      try {
        const sid = await currentUidForMujammaa();
        const c = sid ? readMjAccess(sid) : null;
        if (alive && c) {
          setCachedAccess(c);
          if (c === "agent") setMjAgentOk(true);
        }
      } catch { /* مافيش جلسة محفوظة */ }
      try {
        const { data } = await supabase.auth.getUser();
        if (!data.user) return;
        // 🔘 `mujammaa_enabled` (زرار الأدمن) — لو الـSQL لسه ماتشغّلش بنقرا من غيره
        const uid = data.user.id;
        const { data: prof, error } = await selectWithOptional<{
          is_super?: boolean | null; voicex_enabled?: boolean | null; voicex_until?: string | null;
          rest_pages_enabled?: boolean | null; rest_until?: string | null; mujammaa_enabled?: boolean | null;
        }>(
          (cols) => supabase.from("profiles").select(cols).eq("id", uid).single(),
          "is_super, voicex_enabled, voicex_until, rest_pages_enabled, rest_until",
          MJ_FLAG_COL,
        );
        // غلط عابر في القراية ⇒ نفضل على آخر صلاحية متأكدة (مانطردش مندوب مشترك بسبب النت)
        if (error || !prof) return;
        const mjAllowed = canUseMujammaa(prof);
        writeMjAccess(data.user.id, prof.is_super === true ? "super" : mjAllowed ? "agent" : "none");
        if (!prof?.is_super && !mjAllowed) {
          setMjAgentOk(false);
          router.replace("/instant-check");
        }
        if (prof?.is_super === true) {
          setSuperOk(true);
          setMjAgentOk(false);   // كان محفوظ «مندوب» واترقّى ⇒ السوبر أدمن بأدواته كلها
        } else if (mjAllowed) setMjAgentOk(true);
      } catch { /* غير متاح — نسيبها */ }
      finally { if (alive) setSuperChecked(true); }
    })();
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [router]);

  // Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const [liveTranscript, setLiveTranscript] = useState<string>("");
  // أي محرك تفريغ شغّال + هل بيسمع (VAD) — نفس مؤشّر تشييك صوت.
  const [regEngine, setRegEngine] = useState<null | "deepgram" | "speechmatics" | "groq" | "elevenlabs" | "whisper" | "local">(null);
  const [regMicActive, setRegMicActive] = useState(false);
  // فيه مفتاح صوت محفوظ (Deepgram/Speechmatics/ElevenLabs)؟ (عشان التسجيل يشتغل حتى من غير Groq).
  const [hasDgKey, setHasDgKey] = useState(false);
  const [hasSmKey, setHasSmKey] = useState(false);

  // Transcript captured from the last recording session, held until the user
  // presses "احفظ وصدّر الإكسيل" to extract + save plates from it.
  const [pendingTranscript, setPendingTranscript] = useState<string>("");

  // Recordings list
  const [recordings, setRecordings] = useState<RecordingEntry[]>([]);
  const [duplicates, setDuplicates] = useState<Set<string>>(new Set());

  // Audio playback
  const [playingId, setPlayingId] = useState<string | null>(null);
  // ── تحليل ذكي (إعادة تفريغ الصوت المحفوظ بدقة أعلى + ترتيب لخانات) ──
  const [reAnalyzing, setReAnalyzing] = useState(false);
  const [regLevel, setRegLevel] = useState(0);          // مستوى الصوت (٠..١) للمؤشّر
  const [sessionAudioTick, setSessionAudioTick] = useState(0); // يزيد لما صوت الجلسة يجهز
  const [reError, setReError] = useState<string | null>(null);
  const [reResult, setReResult] = useState<null | { transcript: string; rows: StructuredRow[]; engineUsed: string; srcId: string }>(null);
  const [reZoom, setReZoom] = useState(3);
  const rePinchRef = usePinchZoom(reZoom, setReZoom);
  // وضع التفريغ: «لحظي» (يفرّغ وإنت بتتكلم) أو «تسجيل ثم تحليل» (يسجّل وبعدين يحلّل تلقائي — أدق).
  const [analysisMode, setAnalysisMode] = useState<"live" | "afterRecord">("live");
  const prevRecordingRef = useRef(false);
  const pendingAutoAnalyzeRef = useRef(false);
  // منظّم الإيقاع: اهتزاز + نبضة بصرية بين اللوحات (بدون صوت — مايأثّرش على التفريغ).
  const [pacerOn, setPacerOn] = useState(false);
  const [pacerSec, setPacerSec] = useState(3);
  const [pacerPulse, setPacerPulse] = useState(false);
  function changeAnalysisMode(m: "live" | "afterRecord") {
    setAnalysisMode(m);
    try { localStorage.setItem(LS_ANALYSIS_MODE, m); } catch { /* ignore */ }
  }
  // لما التسجيل يقف في وضع «تسجيل ثم تحليل» → علّم إننا محتاجين تحليل تلقائي.
  useEffect(() => {
    const was = prevRecordingRef.current;
    prevRecordingRef.current = isRecording;
    if (was && !isRecording && analysisMode === "afterRecord") pendingAutoAnalyzeRef.current = true;
  }, [isRecording, analysisMode]);
  // أول ما التسجيلات تستقر بعد التوقّف (الصوت اتحفظ) → شغّل التحليل الذكي مرة واحدة.
  useEffect(() => {
    if (!pendingAutoAnalyzeRef.current) return;
    const hasAudio = !!lastSessionAudioRef.current || recordings.some((r) => !r.isManual && r.audioBlobBase64);
    if (!hasAudio) return;
    pendingAutoAnalyzeRef.current = false;
    const t = setTimeout(() => { void runReanalyze(); }, 300);
    return () => clearTimeout(t);
  }, [recordings, sessionAudioTick]);

  function savePacer(on: boolean, sec: number) {
    setPacerOn(on); setPacerSec(sec);
    try { localStorage.setItem(LS_PACER, JSON.stringify({ on, sec })); } catch { /* ignore */ }
  }
  // نبضة الإيقاع: اهتزاز + وميض بصري كل X ثانية أثناء التسجيل — بدون أي صوت، فمايدخلش
  // على الميكروفون ولا يأثّر على التفريغ. بس بينظّم المندوب: قول لوحة كل نبضة.
  useEffect(() => {
    if (!isRecording || !pacerOn) { setPacerPulse(false); return; }
    const ms = Math.max(1500, pacerSec * 1000);
    const id = setInterval(() => {
      try { navigator.vibrate?.(90); } catch { /* مايدعمش الاهتزاز */ }
      setPacerPulse(true);
      window.setTimeout(() => setPacerPulse(false), 500);
    }, ms);
    return () => clearInterval(id);
  }, [isRecording, pacerOn, pacerSec]);
  const [playSpeed, setPlaySpeed] = useState<Record<string, number>>({});
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Manual plate entry
  // (حالة الإدخال اليدوي اتشالت — الإدخال اليدوي بقى في صفحة التشييك بس)

  // Pin counter
  const [pinCount, setPinCount] = useState(0);

  // Check file (bank list for matching)
  const [checkPlates, setCheckPlates] = useState<Set<string>>(new Set());
  useEffect(() => {
    checkPlatesRef.current = checkPlates;
    // فهرس المطلوبين بالأرقام لتصحيح حرف الحلق (anchorPlateToWanted).
    wantedIndexRef.current = buildWantedIndex(checkPlates);
  }, [checkPlates]);
  const [checkFile, setCheckFile] = useState<File | null>(null);
  const [checkHeaders, setCheckHeaders] = useState<string[]>([]);
  const [selectedCheckCols, setSelectedCheckCols] = useState<Set<string>>(new Set());
  const [checkColsOpen, setCheckColsOpen] = useState(false);

  const checkPlateCol = checkHeaders.length ? detectPlateColumn(checkHeaders) : null;

  function toggleCheckCol(col: string) {
    setSelectedCheckCols((prev) => {
      const next = new Set(prev);
      next.has(col) ? next.delete(col) : next.add(col);
      return next;
    });
  }

  // Match modal
  const [matchedPlates, setMatchedPlates] = useState<MatchedPlate[]>([]);

  // Matched recordings (IDs of recordings that triggered check alert)
  const [matchedIds, setMatchedIds] = useState<Set<string>>(new Set());

  // Debug panel
  const [debugVisible, setDebugVisible] = useState(false);
  const [debugRaw, setDebugRaw] = useState("");
  const [debugFinal, setDebugFinal] = useState("");
  const [debugNormalized, setDebugNormalized] = useState("");
  const [debugPlate, setDebugPlate] = useState("");
  const [debugVehicle, setDebugVehicle] = useState("");
  const [debugNotes, setDebugNotes] = useState("");

  const gpsAtRecordRef = useRef<GpsCoords | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement>(null);
  // Guards the window between a record-button tap and isRecordingRef flipping
  // true — startRecording awaits a permission prompt + native calls before
  // that happens, so a rapid double-tap would otherwise start two concurrent
  // recording sessions (two chunk timers, one leaked and uncancelable).
  const startingRecordingRef = useRef(false);

  // Learned letter-confusion corrections (heard → actual), calibrated per device/mic
  // from the user's own edits in the review step. Loaded once on mount, persisted
  // to localStorage whenever a save teaches it something new.
  const letterConfusionsRef = useRef<LetterConfusionMap>(new Map());
  // Learned whole-fragment corrections (raw garbled word/overflow run → actual
  // letters) — the complement of letterConfusionsRef for guesses where the
  // whole letter group was wrong, not one letter drifting. See handlePlateEdit.
  const wordBlendRef = useRef<WordBlendMap>(new Map());
  // التعلّم المشترك من السيرفر (تصحيحات كل الفريق) — بيتحمّل على المونت، ومابيتحفظش
  // في localStorage (عشان مايتكررش الجمع). بيتدمج مع المحلي وقت التطبيق بس.
  const sharedLetterConfusionsRef = useRef<LetterConfusionMap>(new Map());
  const sharedWordBlendRef = useRef<WordBlendMap>(new Map());

  // Groq cloud transcription: chunk timer + in-flight/finished chunk uploads
  // (ordered — must be stitched back together in this order, not arrival order).
  const groqChunkTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const groqChunksRef = useRef<Promise<GroqChunkResult>[]>([]);
  const groqChunkBusyRef = useRef(false); // guards against overlapping chunk switches

  // ── جلسة التفريغ الحدثية (مسار Groq الحي) ────────────────────────────────
  // sessionParser state + طابور معالجة تسلسلي: الأجزاء بترفع بالتوازي لكن
  // بتتحلّل وتتحفظ بالترتيب (السياق «جراج يمين» لازم يمشي بترتيب الكلام).
  //
  // مهم: الحفظ الحي بيحصل من closures اتعملت وقت بدء التسجيل — أي قيمة بتتغيّر
  // أثناء الجلسة (تسجيل دخول، تعديل الحي/الاسم، تحميل ملف التشييك) لازم تتقري
  // من refs مش من الـ state المجمّد.
  const stoppingRef = useRef(false); // يمنع بدء جلسة جديدة أثناء إنهاء القديمة
  const sessionStateRef = useRef<SessionState>(newSessionState());
  const sessionQueueRef = useRef<Promise<void>>(Promise.resolve());
  const sessionCoordsRef = useRef<(GpsCoords | null)[]>([]);   // GPS لحظة بداية كل chunk
  const sessionChunkIndexRef = useRef(0);
  const sessionIdRef = useRef<string | null>(null);
  const sessionStartedAtRef = useRef("");
  const sessionTranscriptRef = useRef("");
  const sessionEventsRef = useRef<SessionEvent[]>([]);
  const sessionSavedCountRef = useRef(0);
  const sessionFailedChunksRef = useRef(0);
  // Session audio ready to attach to whatever plates get saved from
  // `pendingTranscript` — set on stop, consumed (and cleared) on save.
  const pendingAudioRef = useRef<{ base64: string; mimeType: string } | null>(null);

  // Speech recognition
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const finalTranscriptRef = useRef<string>("");
  const liveTranscriptRef  = useRef<string>("");
  const isRecordingRef     = useRef<boolean>(false); // ref so onend auto-restart sees current state

  // ── Deepgram (تفريغ لحظي streaming — نفس مسار تشييك صوت) ──
  const dgStreamRef = useRef<MediaStream | null>(null);
  const dgSocketRef = useRef<WebSocket | null>(null);
  const dgRecorderRef = useRef<MediaRecorder | null>(null);
  const dgActiveRef = useRef(false); // الجلسة الحالية بتستخدم Deepgram؟ (للإيقاف)
  const dgGateRef = useRef<SpeechGate | null>(null);   // بوابة الكلام (VAD)
  const dgChunksRef = useRef<Blob[]>([]);              // نسخة كاملة من صوت Deepgram لـ«تحليل ذكي»
  const lastSessionAudioRef = useRef<{ base64: string; mimeType: string } | null>(null);
  const dgKeepAliveRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const dgMicPollRef = useRef<ReturnType<typeof setInterval> | null>(null); // تحديث مؤشّر "بيسمع"
  // ── موثوقية Deepgram (منقولة من التشييك الصوتي حرفياً) ────────────────────────
  // حارس ضد «التفريغ علّق» + إعادة اتصال تلقائي لو السوكِت قفل والمندوب لسه بيسجّل.
  const dgLastTextAtRef = useRef<number>(0);
  const dgWatchdogRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const dgAutoRestartsRef = useRef(0);   // إعادة تشغيل بسبب علّق (محدودة)
  const dgReconnectsRef = useRef(0);     // إعادة اتصال بسبب قفل مفاجئ (محدودة)
  const smHandleRef = useRef<SpeechmaticsHandle | null>(null); // جلسة Speechmatics
  const smActiveRef = useRef(false); // الجلسة الحالية بتستخدم Speechmatics؟
  // مسار «تسجيل ثم تحليل» للمحركات اللي مش لحظية (ElevenLabs / Groq Whisper):
  // يسجّل الصوت الخام بس، وأول ما يقف يحفظه ويشغّل التحليل بالمحرك المختار.
  const rawActiveRef = useRef(false);
  const rawRecorderRef = useRef<MediaRecorder | null>(null);
  const rawStreamRef = useRef<MediaStream | null>(null);
  const rawChunksRef = useRef<Blob[]>([]);

  // مسار Groq لايف (شبه-لحظي): مايك مفتوح + VAD يقطّع عند السكوت (نهاية كل لوحة)
  // + كل مقطع يتبعت لـ Groq ويظهر فوراً عبر نفس طابور applySessionText المتسلسل.
  const groqLiveActiveRef = useRef(false);
  const groqLiveRecorderRef = useRef<MediaRecorder | null>(null);
  const groqLiveStreamRef = useRef<MediaStream | null>(null);
  const groqLiveGateRef = useRef<SpeechGate | null>(null);
  const groqLivePollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const groqLiveSegChunksRef = useRef<Blob[]>([]);
  const groqLiveSawSpeechRef = useRef(false);
  const groqLiveSegStartRef = useRef(0);
  const groqLiveMimeRef = useRef("audio/webm");
  const groqLiveStopResolveRef = useRef<(() => void) | null>(null); // يتحلّ لما آخر مقطع يتعلّق على الطابور عند الإيقاف

  // SR status for debug
  const [debugStatus, setDebugStatus] = useState("");

  // ── Bootstrap ──────────────────────────────────────────────────────
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_LETTER_CONFUSIONS);
      if (raw) letterConfusionsRef.current = deserializeLetterConfusions(JSON.parse(raw));
    } catch { /* corrupt/missing — start fresh */ }

    try {
      const raw = localStorage.getItem(LS_WORD_BLENDS);
      if (raw) wordBlendRef.current = deserializeWordBlend(JSON.parse(raw));
    } catch { /* corrupt/missing — start fresh */ }

    try {
      const m = localStorage.getItem(LS_ANALYSIS_MODE);
      if (m === "afterRecord" || m === "live") setAnalysisMode(m);
    } catch { /* ignore */ }

    try {
      const p = JSON.parse(localStorage.getItem(LS_PACER) || "null");
      if (p && typeof p === "object") {
        if (typeof p.on === "boolean") setPacerOn(p.on);
        if (typeof p.sec === "number" && p.sec >= 2 && p.sec <= 6) setPacerSec(p.sec);
      }
    } catch { /* ignore */ }

    // التعلّم المشترك: ابعت أي تصحيحات متعلّقة (أوفلاين)، وحمّل تعلّم الفريق من السيرفر.
    (async () => {
      try { await flushPendingCorrections(); } catch { /* ignore */ }
      const shared = await fetchSharedCorrections();
      if (shared) {
        sharedLetterConfusionsRef.current = shared.letters;
        sharedWordBlendRef.current = shared.blends;
      }
    })();

    try {
      const savedKey = localStorage.getItem(LS_GROQ_API_KEY) || "";
      setGroqApiKey(savedKey);
      const savedPinHash = localStorage.getItem(LS_GROQ_PIN_HASH) || null;
      setGroqPinHash(savedPinHash);
      // Safety net: a key saved before setup finished (app closed mid-setup)
      // would otherwise sit unprotected forever with no trigger to fix it.
      if (savedKey.trim() && !savedPinHash) {
        setPinPrompt({ mode: "setup", onSuccess: () => {} });
      }
    } catch { /* storage unavailable */ }

    // فيه مفتاح صوت؟ لو آه، التسجيل يشتغل حتى من غير مفتاح Groq.
    try { setHasDgKey(getDeepgramKey().trim() !== ""); setHasSmKey(getSpeechmaticsKey().trim() !== ""); } catch { /* ignore */ }

    supabase.auth.getUser().then(async ({ data }) => {
      if (data.user) {
        const uid = data.user.id;
        setAgentId(uid);
        setAgentEmail(data.user.email ?? "");
        try {
          const savedName = localStorage.getItem(LS_RECORDER_NAME);
          setRecorderName(savedName || emailToName(data.user.email ?? ""));
          setManualDistrict(localStorage.getItem(LS_DISTRICT) || "");
          setExcelName(localStorage.getItem(LS_EXCEL_NAME) || defaultExcelName());
        } catch {
          setRecorderName(emailToName(data.user.email ?? ""));
          setExcelName(defaultExcelName());
        }
        loadRecordings(uid);
        registerOnlineSync(uid);
        // استرجاع تلقائي: اسحب تسجيلات المندوب من السيرفر (لو غيّر التليفون).
        restoreRecordings(uid).then((r) => { if (r.restored > 0) loadRecordings(uid); }).catch(() => {});

        // Restore check file — read from shared "local:check" slot
        const checkRec = await getUploadedFile("local", "check");
        if (checkRec) {
          const plateCol = detectPlateColumn(checkRec.headers) ?? checkRec.headers[0];
          const plates = new Set(
            checkRec.rows
              .map((r) => normalizePlate(bankPlateToArabic(String(r[plateCol] ?? ""))))
              .filter(Boolean)
          );
          setCheckPlates(plates);
          setCheckFile(new File([checkRec.fileBlob ?? new Blob()], checkRec.fileName, {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          }));
          setCheckHeaders(checkRec.headers);
          setSelectedCheckCols(new Set(checkRec.headers.filter((h) => h !== plateCol && matchesPreferred(h))));
        }
      }
    });

    gpsService.startTracking().catch(() => {});
    const unsub = gpsService.subscribe((coords) => {
      setGps(coords);
    });

    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    setIsOnline(navigator.onLine);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      unsub();
      gpsService.stopTracking();
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      if (groqChunkTimerRef.current) clearInterval(groqChunkTimerRef.current);
      // Groq لايف: أقفل الحلقة والبوابة والمايك لو الصفحة اتقفلت أثناء التسجيل.
      teardownGroqLive();
    };
  }, []);

  function handleRecorderNameChange(v: string) {
    setRecorderName(v);
    try { localStorage.setItem(LS_RECORDER_NAME, v); } catch { /* storage full */ }
  }
  function clearRecorderName() { handleRecorderNameChange(""); }

  function handleDistrictChange(v: string) {
    setManualDistrict(v);
    try { localStorage.setItem(LS_DISTRICT, v); } catch { /* storage full */ }
  }
  function clearDistrict() { handleDistrictChange(""); }

  function handleExcelNameChange(v: string) {
    setExcelName(v);
    try { localStorage.setItem(LS_EXCEL_NAME, v); } catch { /* storage full */ }
  }
  function clearExcelName() { handleExcelNameChange(""); }

  function handleGroqKeyChange(v: string) {
    setGroqApiKey(v);
    setGroqTestStatus("idle"); // stale result from a since-edited key would be misleading
    setGroqTestError(null);
    try {
      if (v.trim()) localStorage.setItem(LS_GROQ_API_KEY, v.trim());
      else localStorage.removeItem(LS_GROQ_API_KEY);
    } catch { /* storage full */ }
  }

  // Fires once editing finishes (not per keystroke — a PIN prompt popping up
  // mid-paste would be jarring). A key entered with no PIN yet is either a
  // brand-new key, or was saved before setup finished last time (see the
  // bootstrap safety net above) — either way, it needs a PIN before it's
  // usable, so this always wins over just silently leaving it unprotected.
  function handleGroqKeyBlur() {
    if (groqApiKey.trim() && !groqPinHash) {
      setPinInput(""); setPinConfirmInput(""); setPinFlowError(null); setShowPinInput(false);
      setPinPrompt({ mode: "setup", onSuccess: () => {} });
    }
  }

  function clearGroqKey() {
    handleGroqKeyChange("");
    // The PIN protected THIS key — once it's gone, a freshly-entered key
    // starts over with its own new PIN rather than inheriting the old one.
    setGroqPinHash(null);
    try { localStorage.removeItem(LS_GROQ_PIN_HASH); } catch { /* storage full */ }
  }

  // Reveal/clear both touch the saved key, so both require the PIN — but
  // hiding an already-shown key back never needs it (it's only making
  // information LESS visible).
  function handleShowGroqKeyClick() {
    if (showGroqKey) { setShowGroqKey(false); return; }
    if (!groqPinHash) { setShowGroqKey(true); return; } // no PIN configured — nothing to gate against
    setPinInput(""); setPinFlowError(null); setShowPinInput(false);
    setPinPrompt({ mode: "verify", onSuccess: () => setShowGroqKey(true) });
  }

  function handleClearGroqKeyClick() {
    if (!groqApiKey.trim()) return;
    if (!groqPinHash) { clearGroqKey(); return; }
    setPinInput(""); setPinFlowError(null); setShowPinInput(false);
    setPinPrompt({ mode: "verify", onSuccess: () => clearGroqKey() });
  }

  async function submitPinSetup() {
    const pin = pinInput.trim();
    if (!/^\d{4,6}$/.test(pin)) { setPinFlowError("الرقم السري لازم يكون 4-6 أرقام."); return; }
    if (pin !== pinConfirmInput.trim()) { setPinFlowError("الرقمين مش متطابقين."); return; }
    const hash = await hashPin(pin);
    setGroqPinHash(hash);
    try { localStorage.setItem(LS_GROQ_PIN_HASH, hash); } catch { /* storage full */ }
    const onSuccess = pinPrompt?.onSuccess;
    setPinPrompt(null);
    setPinInput(""); setPinConfirmInput(""); setPinFlowError(null); setShowPinInput(false);
    onSuccess?.();
  }

  async function submitPinVerify() {
    const pin = pinInput.trim();
    if (!pin) return;
    const hash = await hashPin(pin);
    if (hash !== groqPinHash) { setPinFlowError("الرقم السري غلط."); return; }
    const onSuccess = pinPrompt?.onSuccess;
    setPinPrompt(null);
    setPinInput(""); setPinFlowError(null); setShowPinInput(false);
    onSuccess?.();
  }

  // Re-verifies the agent's OWN account password (the same one used to log
  // in) via Supabase — there's no real email to send a reset link to (see
  // the note by groqPinHash's declaration above). On success, chains into
  // "setup" so they immediately pick a new PIN, then the original
  // reveal/clear action they wanted still goes through once that's saved.
  async function submitForgotPassword() {
    if (!agentEmail) { setPinFlowError("تعذّر التحقق من الحساب — سجّل خروج ودخول تاني وجرّب."); return; }
    if (!forgotPasswordInput) return;
    setPinFlowBusy(true);
    setPinFlowError(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: agentEmail, password: forgotPasswordInput });
      if (error) { setPinFlowError("كلمة سر الحساب غلط."); return; }
      setPinInput(""); setPinConfirmInput(""); setForgotPasswordInput(""); setShowPinInput(false);
      setPinPrompt((prev) => prev && { ...prev, mode: "setup" });
    } finally {
      setPinFlowBusy(false);
    }
  }

  function cancelPinPrompt() {
    setPinPrompt(null);
    setPinInput(""); setPinConfirmInput(""); setForgotPasswordInput(""); setPinFlowError(null); setShowPinInput(false);
  }

  async function testGroqKey() {
    const key = groqApiKey.trim();
    if (!key) return;
    setGroqTestStatus("testing");
    setGroqTestError(null);
    try {
      const res = await fetch("/api/groq-test", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({ apiKey: key }),
      });
      const data = await res.json();
      if (data.ok) {
        setGroqTestStatus("ok");
      } else {
        setGroqTestStatus("failed");
        setGroqTestError(data.hint || data.detail || data.error || "خطأ غير معروف");
      }
    } catch (err: any) {
      setGroqTestStatus("failed");
      setGroqTestError(err?.message ?? String(err));
    }
  }

  const loadRecordings = useCallback(async (aid: string) => {
    const recs = await getAllRecordings(aid);
    setRecordings(recs);
    setDuplicates(findDuplicates(recs.map((r) => r.plate)));
  }, []);

  async function handleCheckFile(table: ExcelTable, file: File) {
    const plateCol = detectPlateColumn(table.headers) ?? table.headers[0];
    const plates = new Set(
      table.rows
        .map((r) => normalizePlate(bankPlateToArabic(String(r[plateCol] ?? ""))))
        .filter(Boolean)
    );
    await saveUploadedFile({
      key: "local:check",
      agentId: "local",
      slot: "check",
      fileName: file.name,
      headers: table.headers,
      rows: table.rows,
      uploadedAt: new Date().toISOString(),
      fileBlob: file,
    });
    setCheckPlates(plates);
    setCheckFile(file);
    setCheckHeaders(table.headers);
    setSelectedCheckCols(new Set(table.headers.filter((h) => h !== plateCol && matchesPreferred(h))));
  }

  async function handleDeleteCheck() {
    await deleteUploadedFile("local", "check");
    setCheckPlates(new Set());
    setCheckFile(null);
    setCheckHeaders([]);
    setSelectedCheckCols(new Set());
  }

  function checkPlateMatch(plate: string, entry: RecordingEntry) {
    // من الـ ref مش الـ state: الحفظ الحي بينادي من closure قديم — لو ملف
    // التشييك اتحمّل بعد بدء التسجيل، النسخة الحية هي اللي فيها اللوحات.
    const plates = checkPlatesRef.current;
    if (plates.size === 0) return;
    const norm = normalizePlate(plate);
    const source = entry.isManual ? "manual" : "voice";

    // مُطلِق التنبيه + إضافة اللوحة لقائمة المطابقة (مع تفاصيلها).
    const fire = (shownPlate: string, matchType: "exact" | "fuzzy", extra: [string, string][] = []) => {
      setMatchedIds((prev) => new Set(prev).add(entry.localId));
      const info: [string, string][] = [...extra];
      if (entry.vehicleType) info.push(["النوع", entry.vehicleType]);
      if (entry.street) info.push(["الشارع", entry.street]);
      if (entry.district) info.push(["الحي", entry.district]);
      fireWantedAlert({ plate: shownPlate, matchType, info, source });
      setMatchedPlates((prev) => [
        ...prev,
        { plate: shownPlate, vehicleType: entry.vehicleType, street: entry.street, district: entry.district, mapsLink: entry.mapsLink },
      ]);
    };
    // يعيد حفظ السجل بعد تعديل موضعي (تصحيح/تعليم غير-مؤكد) + تحديث القائمة.
    const persist = () => {
      saveRecording(entry).then(() => { if (agentIdRef.current) loadRecordings(agentIdRef.current); }).catch(() => {});
    };

    // ① مطابقة مباشرة — للصوت واليدوي.
    if (plates.has(norm)) { fire(norm, "exact"); return; }

    // ② تصحيح حرف الحلق بقائمة المطلوبين — للصوت/الكاميرا فقط. اللوحة اليدوية
    // المندوب كتبها بقصد، فمنعرّضهاش لتصحيح تلقائي لمطلوبة تانية.
    if (entry.isManual) return;

    const a = anchorPlateToWanted(norm, wantedIndexRef.current);
    if (a.corrected) {
      // تصحيح موضعي على السجل نفسه + احتفاظ بالأصل + تعليم «غير مؤكد» للمراجعة.
      // مهم: مابنغذّيش قاموس التصحيح العام (LS_LETTER_CONFUSIONS) بتخمين الـ
      // anchor — ده كان هيعامل التخمين كحقيقة ويحرّف كل اللوحات المستقبلية
      // (feedback loop). التعلّم بيحصل فقط من تصحيح المندوب اليدوي في الجدول.
      entry.originalPlate = entry.originalPlate ?? norm;
      entry.plate = a.plate;
      entry.uncertain = true;
      persist();
      fire(a.plate, "fuzzy", [["تصحيح تلقائي — راجعها", `${norm} ← ${a.plate}`]]);
      return;
    }
    if (a.ambiguous) {
      // سيارة مطلوبة موجودة فعلاً بس فيه أكتر من مرشّح — نعلّم ونطلّق تنبيه
      // مراجعة، من غير ما نختار واحدة تلقائياً.
      entry.uncertain = true;
      persist();
      fire(norm, "fuzzy", [["اشتباه — راجعها", "قريبة من أكتر من لوحة مطلوبة"]]);
      return;
    }
  }

  // ── Web Speech API recording ─────────────────────────────────────────
  async function startRecording() {
    if (isRecordingRef.current || startingRecordingRef.current) return;
    startingRecordingRef.current = true;
    try {
      await startRecordingInner();
    } finally {
      startingRecordingRef.current = false;
    }
  }

  async function startRecordingInner() {
    // A previous session's transcript/audio is still sitting unsaved (the
    // "جاهز للتفريغ" card) — starting a new one would silently overwrite
    // pendingAudioRef/pendingTranscript with no trace of the old recording.
    // Save it first, exactly as if the agent had tapped "احفظ" themselves.
    if (pendingTranscript.trim()) {
      const { ok } = await extractAndSaveTranscript();
      if (!ok) {
        setRecordingError("فيه تسجيل سابق لسه محفوظش — تعامل معاه الأول (الكرت اللي فوق) قبل ما تسجل تاني.");
        return;
      }
    }

    setRecordingError(null);
    setLiveTranscript("");
    setDebugStatus("");
    finalTranscriptRef.current = "";
    liveTranscriptRef.current  = "";
    lastSessionAudioRef.current = null; // صوت جلسة جديدة — امسح القديم عشان «تحليل ذكي» مايستخدمش صوت قديم

    const selectedEngine = getVoiceEngine();
    // ── التسجيل الصوتي = «سجّل ثم حلّل» (batch) بمفتاح Groq — دقيق وثابت (زي فيديو
    // المنافس). قرار المستخدم: **مفتاح Groq بيربط تلقائياً بالتسجيل** (مستقل عن المحرك
    // العام — التشييك الصوتي بياخد Deepgram اللحظي بمفتاحه). فطول ما فيه مفتاح Groq
    // نستخدمه للتسجيل؛ ElevenLabs يفضل بس لو مختار صراحةً. التقطيع اللحظي اتشال
    // (تجربة ميدانية أثبتت إنه هش بيلخبط الحروف على حدود المقاطع).
    if (groqApiKey.trim() || selectedEngine === "elevenlabs") {
      if (stoppingRef.current) { setRecordingError("لحظة — التسجيل السابق لسه بيتحفظ. جرّب تاني بعد ثانية."); return; }
      if (!agentIdRef.current) { setRecordingError("سجّل دخول الأول عشان اللوحات تتحفظ على حسابك."); return; }
      if (!groqApiKey.trim()) { setRecordingError("المحرك ده محتاج مفتاح Groq — حطّه من القائمة ← «مفتاح Groq»."); return; }
      const engineLabel = selectedEngine === "elevenlabs" ? "elevenlabs" : "groq";
      const ok = await startRawRecording(engineLabel);
      if (ok) return;
      // لو فشل البدء → نكمّل بالمسارات التانية كـ fallback.
    }

    // ── Deepgram (الأولوية) — تفريغ لحظي مستمر أدق بالمصري، بيحفظ اللوحات
    // (لوحة/نوع/ملاحظة) فوراً أثناء الكلام عبر applySessionText. نفس مفتاح
    // تشييك صوت. لو البدء فشل بنكمّل بالمسارات التانية.
    const dgKey = getActiveDeepgramKey();
    if (dgKey) {
      if (stoppingRef.current) {
        setRecordingError("لحظة — التسجيل السابق لسه بيتحفظ. جرّب تاني بعد ثانية.");
        return;
      }
      if (!agentIdRef.current) {
        setRecordingError("سجّل دخول الأول عشان اللوحات تتحفظ على حسابك.");
        return;
      }
      const ok = await startDeepgramRecording(dgKey);
      if (ok) return;
    }

    // ── Cloud transcription (Groq Whisper) — used when the agent configured
    // their own key. Captures raw audio instead of running the on-device
    // recognizer; the audio is sent to Groq in chunks (see GROQ_CHUNK_MS)
    // rather than as one upload for the whole session.
    if (groqApiKey.trim()) {
      // جلسة قديمة لسه بتقفل؟ استنى — بدء جديد دلوقتي هيتصارع معاها على المسجّل.
      if (stoppingRef.current) {
        setRecordingError("لحظة — التسجيل السابق لسه بيتحفظ. جرّب تاني بعد ثانية.");
        return;
      }
      // الحفظ الحي محتاج حساب — من غيره اللوحات هتتحلّل وتضيع بصمت.
      if (!agentIdRef.current) {
        setRecordingError("سجّل دخول الأول عشان اللوحات تتحفظ على حسابك.");
        return;
      }
      try {
        const { VoiceRecorder } = await import("@independo/capacitor-voice-recorder");
        const perm = await VoiceRecorder.requestAudioRecordingPermission();
        if (!perm.value) {
          setRecordingError("محتاج صلاحية الميكروفون عشان التسجيل السحابي يشتغل.");
          return;
        }
        await VoiceRecorder.startRecording();
        gpsAtRecordRef.current = gpsService.getLastCoords();
        isRecordingRef.current = true;
        setIsRecording(true);
        setDebugStatus("✅ STARTED (Groq Cloud)");
        setRegEngine("whisper");
        groqChunksRef.current = [];
        groqChunkBusyRef.current = false;

        // تهيئة جلسة التحليل الحدثي — سياق جديد، طابور فاضي، GPS أول جزء
        sessionStateRef.current = newSessionState();
        sessionQueueRef.current = Promise.resolve();
        sessionCoordsRef.current = [gpsService.getLastCoords()];
        sessionChunkIndexRef.current = 0;
        sessionIdRef.current = uid();
        sessionStartedAtRef.current = new Date().toISOString();
        sessionTranscriptRef.current = "";
        sessionEventsRef.current = [];
        sessionSavedCountRef.current = 0;
        sessionFailedChunksRef.current = 0;

        // A single upload covering a long session risks exceeding Vercel's
        // hard 4.5MB request-body limit (~5 minutes of audio at this
        // bitrate) — the request would be rejected before our code even
        // runs. Instead, seamlessly swap to a fresh recording segment every
        // GROQ_CHUNK_MS and transcribe the finished one in the background;
        // chunks are stitched back together in order when the user stops.
        groqChunkTimerRef.current = setInterval(async () => {
          if (!isRecordingRef.current || groqChunkBusyRef.current) return;
          groqChunkBusyRef.current = true;
          const { VoiceRecorder: VR } = await import("@independo/capacitor-voice-recorder");

          // Stop and resume are attempted independently — if stopping this
          // segment fails (e.g. EMPTY_RECORDING), we still must try to
          // resume recording so the session doesn't silently go dead for
          // the rest of the interval.
          let chunk: Awaited<ReturnType<typeof VR.stopRecording>> | null = null;
          try {
            chunk = await VR.stopRecording();
          } catch (err: any) {
            setRecordingError(`تعذّر إنهاء جزء من التسجيل: ${err?.message ?? err}`);
          }
          try {
            if (isRecordingRef.current) {
              await VR.startRecording();
              // GPS لحظة بداية الجزء الجديد — لوحاته هتاخد الموقع ده مش موقع
              // أول الجلسة (مندوب ماشي في شارع = كل جزء بمكانه الحقيقي).
              sessionCoordsRef.current.push(gpsService.getLastCoords());
            }
          } catch (err: any) {
            setRecordingError(`تعذّر استئناف التسجيل: ${err?.message ?? err}`);
          }
          if (chunk) {
            const idx = sessionChunkIndexRef.current++;
            enqueueGroqChunk(uploadGroqChunk(chunk, groqApiKey.trim()), idx);
          }
          groqChunkBusyRef.current = false;
        }, GROQ_CHUNK_MS);
      } catch (err: any) {
        setRecordingError(`تعذّر بدء التسجيل السحابي: ${err?.message ?? err}`);
      }
      return;
    }

    // ── Native Android: Capacitor Speech Recognition ──────────────────
    try {
      const { Capacitor } = await import("@capacitor/core");
      if (Capacitor.isNativePlatform()) {
        const { SpeechRecognition } = await import("@capacitor-community/speech-recognition") as any;

        setIsRecording(true);
        isRecordingRef.current = true;
        gpsAtRecordRef.current = gpsService.getLastCoords();
        setDebugStatus("✅ STARTED (Native)");
        setRegEngine("local");

        await SpeechRecognition.requestPermissions();

        // Auto-restart loop — keeps listening until user taps stop.
        // Native speech recognizers throw on every brief silence/no-match/timeout
        // between utterances — that must NOT end the session, only an explicit stop should.
        while (isRecordingRef.current) {
          try {
            const result = await SpeechRecognition.start({
              language: "ar-SA",
              maxResults: 5,          // get several hypotheses, keep the most plate-like
              partialResults: false,
              popup: false,
            });
            const text: string = pickBestHypothesis(result?.matches ?? []);
            if (text) {
              finalTranscriptRef.current = (finalTranscriptRef.current + " " + text).trim() + " ";
              setLiveTranscript(finalTranscriptRef.current);
              setDebugRaw(finalTranscriptRef.current);
            }
          } catch (err: any) {
            if (!isRecordingRef.current) break;
            setDebugStatus(`🔄 RESTARTING… (${err?.message ?? err ?? "صمت/لا يوجد كلام"})`);
            await new Promise((r) => setTimeout(r, 300));
          }
        }

        isRecordingRef.current = false;
        setIsRecording(false);

        // Nothing gets extracted/saved until the user presses "ابدأ التفريغ" themselves.
        const transcript = finalTranscriptRef.current.trim();
        setLiveTranscript("");
        liveTranscriptRef.current = "";
        finalTranscriptRef.current = "";
        setPendingTranscript(transcript);
        setDebugFinal(transcript || "(فارغ)");
        return;
      }
    } catch (err) {
      console.warn("Capacitor SR unavailable, falling back to Web SR:", err);
      isRecordingRef.current = false;
      setIsRecording(false);
    }

    // ── Web fallback (browser / Chrome) ───────────────────────────────
    const recognition = createSpeechRecognition();
    if (!recognition) {
      setRecordingError("المتصفح لا يدعم التعرف الصوتي. استخدم Chrome أو Edge.");
      return;
    }

    recognition.lang = "ar-SA";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 5;   // get several hypotheses, keep the most plate-like

    recognition.onstart = () => { setDebugStatus("✅ STARTED"); setRegEngine("local"); };

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interim = "";
      let final = finalTranscriptRef.current;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          // Pick the plate-likeliest alternative, not just the first.
          // Recognizer confidence breaks near-ties between equally plate-shaped alternatives.
          const alts: string[] = [];
          const confs: number[] = [];
          for (let a = 0; a < result.length; a++) {
            alts.push(result[a].transcript);
            confs.push(result[a].confidence);
          }
          final += pickBestHypothesis(alts, confs) + " ";
        }
        else { interim += result[0].transcript; }
      }
      finalTranscriptRef.current = final;
      liveTranscriptRef.current  = final + interim;
      setLiveTranscript(final + interim);
      setDebugRaw(final + interim);
    };

    recognition.onerror = (event: { error: string }) => {
      setDebugStatus(`❌ ERROR: ${event.error}`);
      if (event.error !== "aborted" && event.error !== "no-speech") {
        setRecordingError(`خطأ في التعرف الصوتي: ${event.error}`);
      }
    };

    recognition.onend = () => {
      setDebugStatus((prev) => prev.startsWith("✅") ? "🔄 RESTARTING…" : prev);
      if (isRecordingRef.current) {
        try { recognition.start(); } catch { /* stopping */ }
      }
    };

    recognitionRef.current = recognition;
    gpsAtRecordRef.current = gpsService.getLastCoords();
    isRecordingRef.current = true;

    recognition.start();
    setIsRecording(true);
  }

  async function stopRecording() {
    if (!isRecording) return;
    isRecordingRef.current = false;
    setIsRecording(false);
    setRegEngine(null);
    setRegMicActive(false);

    // ── ElevenLabs / Groq (تسجيل ثم تحليل): أوقف التسجيل → onstop بيحفظ الصوت ويحلّل. ──
    if (rawActiveRef.current) {
      rawActiveRef.current = false;
      setIsTranscribing(true); // نقفل زر التسجيل لحد ما التحليل يخلص (runReanalyze بيصفّيها)
      try { rawRecorderRef.current?.stop(); } catch { /* stopped */ }
      try { rawStreamRef.current?.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
      rawRecorderRef.current = null;
      rawStreamRef.current = null;
      setDebugStatus("⏳ بيحلّل الصوت بالمحرك المختار…");
      return;
    }

    // ── Groq لايف: أوقف الـ VAD، خُد آخر مقطع (بـ resolver مش انتظار أعمى)،
    // اقفل الموارد، استنى الطابور، flush نهائي واحفظ. ──
    if (groqLiveActiveRef.current) {
      groqLiveActiveRef.current = false; // onstop هيشوفها false → مش هيفتح مقطع جديد
      setIsTranscribing(true);
      try {
        if (groqLivePollRef.current) { clearInterval(groqLivePollRef.current); groqLivePollRef.current = null; }
        // استنى آخر مقطع يتعلّق على الطابور: onstop بيحلّ الـ resolver بعد الـ enqueue
        // (أو فوراً لو المقطع صامت). timeout أمان 2ث لو حصل حاجة غير متوقعة.
        const rec = groqLiveRecorderRef.current;
        const lastSegAttached = new Promise<void>((resolve) => { groqLiveStopResolveRef.current = resolve; });
        if (rec && rec.state === "recording") {
          try { rec.stop(); } catch { const r = groqLiveStopResolveRef.current; groqLiveStopResolveRef.current = null; r?.(); }
        } else {
          const r = groqLiveStopResolveRef.current; groqLiveStopResolveRef.current = null; r?.();
        }
        await Promise.race([lastSegAttached, new Promise((r) => setTimeout(r, 2000))]);
        groqLiveStopResolveRef.current = null;
        try { groqLiveGateRef.current?.close(); } catch { /* closed */ }
        groqLiveGateRef.current = null;
        try { groqLiveStreamRef.current?.getTracks().forEach((t) => t.stop()); } catch { /* stopped */ }
        groqLiveRecorderRef.current = null; groqLiveStreamRef.current = null;
        await sessionQueueRef.current;
        const lastCoords = gpsService.getLastCoords() ?? gpsAtRecordRef.current;
        await applySessionText("", lastCoords, null, true);
        await sessionQueueRef.current;
        const saved = sessionSavedCountRef.current;
        if (saved > 0) {
          setDebugStatus(`✅ اتحفظ ${saved} لوحة تلقائياً`);
        } else if (sessionTranscriptRef.current.trim()) {
          setPendingTranscript(sessionTranscriptRef.current.trim());
          setDebugFinal(sessionTranscriptRef.current.trim());
          setDebugStatus("✅ تم التفريغ — مفيش لوحات مكتملة، راجع النص تحت");
        } else {
          setRecordingError("مفيش كلام اتسجّل.");
          setDebugStatus("❌ مفيش نتيجة");
        }
      } catch (err: any) {
        setRecordingError(`تعذّر التفريغ: ${err?.message ?? err}`);
        setDebugStatus(`❌ ERROR: ${err?.message ?? err}`);
      } finally {
        setIsTranscribing(false);
      }
      return;
    }

    // ── Speechmatics: أوقف البث، استنى الطابور، flush نهائي واحفظ. ──
    if (smActiveRef.current) {
      smActiveRef.current = false;
      setIsTranscribing(true);
      try {
        try { await smHandleRef.current?.stop(); } catch { /* closed */ }
        smHandleRef.current = null;
        await sessionQueueRef.current;
        const lastCoords = gpsService.getLastCoords() ?? gpsAtRecordRef.current;
        await applySessionText("", lastCoords, null, true);
        await sessionQueueRef.current;
        const saved = sessionSavedCountRef.current;
        if (saved > 0) {
          setDebugStatus(`✅ اتحفظ ${saved} لوحة تلقائياً`);
        } else if (sessionTranscriptRef.current.trim()) {
          setPendingTranscript(sessionTranscriptRef.current.trim());
          setDebugFinal(sessionTranscriptRef.current.trim());
          setDebugStatus("✅ تم التفريغ — مفيش لوحات مكتملة، راجع النص تحت");
        } else {
          setRecordingError("مفيش كلام اتسجّل.");
          setDebugStatus("❌ مفيش نتيجة");
        }
      } catch (err: any) {
        setRecordingError(`تعذّر التفريغ اللحظي: ${err?.message ?? err}`);
        setDebugStatus(`❌ ERROR: ${err?.message ?? err}`);
      } finally {
        setIsTranscribing(false);
      }
      return;
    }

    // ── Deepgram: أوقف البث، استنى آخر النتايج، اعمل flush نهائي واحفظ ──
    if (dgActiveRef.current) {
      dgActiveRef.current = false; // قبل قفل السوكِت → onclose مايعيدش الاتصال
      dgAutoRestartsRef.current = 0;
      dgReconnectsRef.current = 0;
      setIsTranscribing(true);
      try {
        if (dgKeepAliveRef.current) { clearInterval(dgKeepAliveRef.current); dgKeepAliveRef.current = null; }
        if (dgMicPollRef.current) { clearInterval(dgMicPollRef.current); dgMicPollRef.current = null; }
        if (dgWatchdogRef.current) { clearInterval(dgWatchdogRef.current); dgWatchdogRef.current = null; }
        try { dgGateRef.current?.close(); } catch { /* closed */ }
        dgGateRef.current = null;
        try { dgRecorderRef.current?.stop(); } catch { /* already stopped */ }
        try { dgSocketRef.current?.send(JSON.stringify({ type: "CloseStream" })); } catch { /* closed */ }
        // استنى شوية عشان آخر نتايج نهائية توصل قبل ما نقفل السوكِت.
        await new Promise((r) => setTimeout(r, 600));
        try { dgSocketRef.current?.close(); } catch { /* closed */ }
        try { dgStreamRef.current?.getTracks().forEach((t) => t.stop()); } catch { /* stopped */ }
        dgRecorderRef.current = null; dgSocketRef.current = null; dgStreamRef.current = null;

        // اللوحات اتحفظت أولاً بأول؛ استنى الطابور يخلّص، وبعدين flush نهائي
        // للوحة اتقطعت في آخر جملة.
        await sessionQueueRef.current;
        const lastCoords = gpsService.getLastCoords() ?? gpsAtRecordRef.current;
        await applySessionText("", lastCoords, null, true);
        await sessionQueueRef.current;

        const saved = sessionSavedCountRef.current;
        if (saved > 0) {
          setDebugStatus(`✅ اتحفظ ${saved} لوحة تلقائياً`);
        } else if (sessionTranscriptRef.current.trim()) {
          setPendingTranscript(sessionTranscriptRef.current.trim());
          setDebugFinal(sessionTranscriptRef.current.trim());
          setDebugStatus("✅ تم التفريغ — مفيش لوحات مكتملة، راجع النص تحت");
        } else {
          setRecordingError("مفيش كلام اتسجّل.");
          setDebugStatus("❌ مفيش نتيجة");
        }
      } catch (err: any) {
        setRecordingError(`تعذّر التفريغ اللحظي: ${err?.message ?? err}`);
        setDebugStatus(`❌ ERROR: ${err?.message ?? err}`);
      } finally {
        setIsTranscribing(false);
        setLiveTranscript("");
        liveTranscriptRef.current = "";
      }
      return;
    }

    // ── Cloud transcription (Groq Whisper) ──────────────────────────────
    if (groqApiKey.trim()) {
      // امنع بدء جلسة جديدة لحد ما القديمة تقفل بالكامل (الاتنين بيتصارعوا
      // على نفس المسجّل والطابور والـ state لو اتداخلوا).
      stoppingRef.current = true;
      setIsTranscribing(true);
      if (groqChunkTimerRef.current) {
        clearInterval(groqChunkTimerRef.current);
        groqChunkTimerRef.current = null;
      }
      // If the user tapped stop right as a scheduled chunk-switch was mid-flight,
      // wait it out rather than racing it for the recorder — both call
      // VoiceRecorder.stopRecording(), and only one can win.
      while (groqChunkBusyRef.current) await new Promise((r) => setTimeout(r, 50));
      setDebugStatus("⏳ جارٍ رفع آخر جزء…");
      try {
        const { VoiceRecorder } = await import("@independo/capacitor-voice-recorder");
        try {
          const lastChunk = await VoiceRecorder.stopRecording();
          const idx = sessionChunkIndexRef.current++;
          enqueueGroqChunk(uploadGroqChunk(lastChunk, groqApiKey.trim()), idx);
        } catch (err: any) {
          // EMPTY_RECORDING when the user stops right after a chunk-switch —
          // fine, just means there's nothing new to add.
          setDebugStatus(`⚠️ آخر جزء فشل: ${err?.message ?? err}`);
        }

        // اللوحات اتحفظت أولاً بأول مع كل جزء — استنى الطابور يخلّص بس.
        setDebugStatus("⏳ جارٍ تفريغ وحفظ آخر الأجزاء…");
        await sessionQueueRef.current;

        // فرّغ الذيل المرحَّل (لوحة اتقطعت على آخر حد chunks) — final flush.
        const lastCoords =
          sessionCoordsRef.current[sessionCoordsRef.current.length - 1] ??
          gpsAtRecordRef.current;
        await applySessionText("", lastCoords, null, true);

        const saved = sessionSavedCountRef.current;
        const failed = sessionFailedChunksRef.current;
        if (saved > 0) {
          setDebugStatus(
            failed > 0
              ? `⚠️ اتحفظ ${saved} لوحة (${failed} جزء فشل تفريغه)`
              : `✅ اتحفظ ${saved} لوحة تلقائياً`
          );
          if (failed > 0) {
            setRecordingError(`${failed} جزء من التسجيل فشل تفريغه — أي لوحات فيه اتفقدت.`);
          }
        } else if (sessionTranscriptRef.current.trim()) {
          // فيه كلام بس مفيش لوحات مكتملة — اعرض النص للمندوب يفرّغه يدوياً.
          setPendingTranscript(sessionTranscriptRef.current.trim());
          setDebugFinal(sessionTranscriptRef.current.trim());
          setDebugStatus("✅ تم التفريغ — مفيش لوحات مكتملة، راجع النص تحت");
        } else {
          setRecordingError(
            failed > 0
              ? `فشل التفريغ السحابي — ${failed} جزء فشل.`
              : "مفيش كلام اتسجّل."
          );
          setDebugStatus("❌ مفيش نتيجة");
        }
      } catch (err: any) {
        setRecordingError(`تعذّر التفريغ السحابي: ${err?.message ?? err}`);
        setDebugStatus(`❌ ERROR: ${err?.message ?? err}`);
      } finally {
        setIsTranscribing(false);
        groqChunksRef.current = [];
        stoppingRef.current = false;
      }
      return;
    }

    // Native: stop Capacitor SR — startRecording's loop handles the rest
    try {
      const { Capacitor } = await import("@capacitor/core");
      if (Capacitor.isNativePlatform()) {
        const { SpeechRecognition } = await import("@capacitor-community/speech-recognition") as any;
        try { await SpeechRecognition.stop(); } catch {}
        return;
      }
    } catch {}

    // Web fallback
    recognitionRef.current?.stop();
    await new Promise((r) => setTimeout(r, 400));

    // Nothing gets extracted/saved until the user presses "ابدأ التفريغ" themselves.
    const transcript = finalTranscriptRef.current.trim();
    setLiveTranscript("");
    liveTranscriptRef.current = "";
    finalTranscriptRef.current = "";
    setPendingTranscript(transcript);
    setDebugFinal(transcript || "(فارغ)");
  }

  // ── الجلسة الحدثية: تحفظ اللوحات فوراً أثناء التسجيل (مسار Groq) ──────────
  // يطبّق نص جزء مفرَّغ على sessionParser: يحدّث السياق («جراج يمين» تنطبق على
  // ما بعدها)، يصحّح بالتعلّم، يحفظ اللوحات المكتملة append-only بموقع الجزء
  // وصوته، ويحدّث سجل الجلسة (النص الخام + الأحداث) لإعادة المعالجة مستقبلاً.
  async function applySessionText(
    text: string,
    coords: GpsCoords | null,
    audio: { base64: string; mimeType: string } | null,
    final: boolean
  ) {
    if (text.trim()) {
      sessionTranscriptRef.current = `${sessionTranscriptRef.current} ${text}`.trim();
      setDebugRaw(sessionTranscriptRef.current);
    }

    // reverseCarry: يلمّ اللوحة المعكوسة (أرقام قبل حروف من Deepgram) عبر
    // الرسائل. مُفعَّل في التسجيل فقط — التشييك (مسار المناديب) لسه مطفّي عنده
    // لحد ما نتأكد من التعديل هنا (صفحة التسجيل مقفولة على المالك).
    const res = parseSessionChunk(text, sessionStateRef.current, { final, reverseCarry: true });
    sessionStateRef.current = res.state;
    sessionEventsRef.current.push(...res.events);

    // القيم الحية — مش الـ state المجمّد في closure المؤقّت (تعديل الحي/الاسم
    // أثناء الجلسة لازم يلحق اللوحات الجاية).
    const liveAgentId = agentIdRef.current;
    const liveDistrict = manualDistrictRef.current.trim();
    const savedIds: string[] = [];
    let sawBadShape = false; // لوحة شكلها غلط اتحفظت في الدفعة دي → تنبيه صوتي مرة واحدة
    for (const r of res.records) {
      // نفس تصحيح التعلّم المستخدم في مسار «فرّغ واحفظ»
      let working = r.plate;
      if (r.rawLetterSource) {
        const learned = applyWordBlend(r.rawLetterSource, mergeCountMaps(wordBlendRef.current, sharedWordBlendRef.current));
        if (learned) working = learned + r.plate.replace(/^\D+/, "");
      }
      const corrected = applyLetterConfusions(working, mergeCountMaps(letterConfusionsRef.current, sharedLetterConfusionsRef.current));
      if (!liveAgentId) continue;
      const localId = uid();
      const entry: RecordingEntry = {
        localId,
        agentId: liveAgentId,
        plate: corrected,
        originalPlate: corrected !== r.plate ? r.plate : undefined,
        // مكسورة الشكل (أرقام بس/حرف غريب) → علّمها للمراجعة كمان.
        uncertain: (r.uncertain || corrected !== r.plate || plateNeedsReview(corrected)) || undefined,
        rawLetterSource: r.rawLetterSource,
        vehicleType: r.vehicleType?.trim() || "ملاكي",
        notes: r.notes?.trim() || undefined,
        lat: coords?.lat,
        lng: coords?.lng,
        recordedAt: new Date().toISOString(),
        mapsLink: coords ? toMapsLink(coords.lat, coords.lng) : undefined,
        recorderName: recorderNameRef.current,
        district: liveDistrict || undefined,
        // صوت الجزء بيتحفظ مرة واحدة (على أول سجل) مش مكرر على كل لوحة —
        // 60-90ث صوت × عشرات اللوحات كان هينفخ التخزين على موبايلات الميدان.
        audioBlobBase64: savedIds.length === 0 ? audio?.base64 : undefined,
        audioMimeType: savedIds.length === 0 ? audio?.mimeType : undefined,
        synced: false,
      };
      await saveRecording(entry);
      savedIds.push(localId);
      sessionSavedCountRef.current++;
      if (!isValidManualPlate(corrected)) sawBadShape = true;
      checkPlateMatch(corrected, entry);
    }
    // تنبيه صوتي مرة واحدة لو أي لوحة في الدفعة شكلها غلط — المندوب يراجعها فوراً.
    if (sawBadShape) playShapeAlert();

    if (savedIds.length && coords) {
      reverseGeocode(coords.lat, coords.lng)
        .then(async (addr) => {
          for (const id of savedIds) {
            await updateGeodata(id, addr.street, liveDistrict || addr.district);
          }
          if (agentIdRef.current) loadRecordings(agentIdRef.current);
        })
        .catch(() => {});
    }
    if (savedIds.length && liveAgentId) {
      await loadRecordings(liveAgentId);
      if (typeof navigator === "undefined" || navigator.onLine) syncPending(liveAgentId);
      setDebugStatus(`✅ اتحفظ ${sessionSavedCountRef.current} لوحة حتى الآن…`);
    }

    // upsert سجل الجلسة — النص الخام + الأحداث
    if (sessionIdRef.current && liveAgentId) {
      saveVoiceSession({
        id: sessionIdRef.current,
        agentId: liveAgentId,
        startedAt: sessionStartedAtRef.current,
        endedAt: final ? new Date().toISOString() : undefined,
        transcript: sessionTranscriptRef.current,
        events: sessionEventsRef.current,
      }).catch(() => {});
    }
  }

  // يضيف جزء مرفوع لطابور المعالجة التسلسلي — الرفع بالتوازي، التحليل بالترتيب
  // (السياق لازم يمشي بترتيب الكلام، مش بترتيب وصول الردود).
  function enqueueGroqChunk(chunkPromise: Promise<GroqChunkResult>, chunkIndex: number) {
    sessionQueueRef.current = sessionQueueRef.current.then(async () => {
      try {
        const res = await chunkPromise;
        const coords = sessionCoordsRef.current[chunkIndex] ?? gpsService.getLastCoords();
        await applySessionText(res.text, coords, { base64: res.audioBase64, mimeType: res.mimeType }, false);
      } catch (err: unknown) {
        sessionFailedChunksRef.current++;
        setRecordingError(`جزء من التسجيل فشل تفريغه: ${(err as { message?: string })?.message ?? err}`);
      }
    });
  }

  // ── Groq Whisper لايف (شبه-لحظي) ─────────────────────────────────────────
  // مايك مفتوح + بوابة كلام (VAD). المسجّل بيشتغل لكل «نطقة»؛ أول ما الـ VAD
  // يحس سكوت (نهاية اللوحة) بيقفل المقطع ويبعته لـ Groq (كل مقطع ملف مستقل
  // قابل للفك), ويفتح مقطع جديد فوراً — صفر فقد على الحدود تقريباً. النتيجة
  // بتغذّي enqueueGroqChunk/applySessionText (نفس الحفظ الحي التسلسلي +
  // carry-over اللي بيصحّح اللوحة المقطوعة على حدود المقاطع = تصحيح ذاتي).
  // بيقطّع بالـ VAD مش بالوقت الثابت عشان مايقطعش نص اللوحة.
  // أمان: أقصى طول مقطع لو المندوب بيقرا **بلا** وقفات. رفعناه من 7ث لـ 20ث عشان
  // مايقطعش نص لوحة (يفصل الحروف عن الأرقام) — التقطيع الطبيعي بيحصل عند السكوت
  // بين اللوحات (VAD)؛ ده مجرد شبكة أمان للقراءة المتواصلة الطويلة.
  const GROQ_LIVE_MAX_SEG_MS = 20000;
  async function startGroqLiveRecording(): Promise<boolean> {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setRecordingError("جهازك مايدعمش تسجيل الصوت — استخدم Deepgram أو حدّث التطبيق.");
      return false;
    }
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"]
      .find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } });
    if (!mime) { setRecordingError("متصفحك مايدعمش صيغة التسجيل المطلوبة."); return false; }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setRecordingError("تعذّر فتح الميكروفون — اسمح بالإذن وجرّب تاني.");
      return false;
    }
    groqLiveStreamRef.current = stream;
    groqLiveMimeRef.current = mime;
    // لو فشلت تهيئة الـ VAD بنسيبها null → بنقطّع بالحد الأقصى فقط (مايضيّعش لوحات).
    try { groqLiveGateRef.current = createSpeechGate(stream); } catch { groqLiveGateRef.current = null; }

    // تهيئة جلسة التحليل الحدثي (نفس مسار Deepgram) — سياق جديد، طابور فاضي.
    sessionStateRef.current = newSessionState();
    sessionQueueRef.current = Promise.resolve();
    sessionCoordsRef.current = [gpsService.getLastCoords()];
    sessionChunkIndexRef.current = 0;
    sessionIdRef.current = uid();
    sessionStartedAtRef.current = new Date().toISOString();
    sessionTranscriptRef.current = "";
    sessionEventsRef.current = [];
    sessionSavedCountRef.current = 0;
    sessionFailedChunksRef.current = 0;

    groqLiveActiveRef.current = true;
    // لازم أول مقطع يبدأ فعلاً. لو الـ MediaRecorder فشل الإنشاء (isTypeSupported=true
    // بس الـ constructor بيرمي — شائع على WebView أندرويد) نظّف كل حاجة وارجع false
    // عشان startRecordingInner يجرّب محرك بديل بدل «نجاح كذّاب» بمايك شغّال بلا تسجيل.
    if (!startGroqLiveSegment()) {
      teardownGroqLive();
      setRecordingError("تعذّر تشغيل مسجّل الصوت على جهازك — جرّب Deepgram أو حدّث التطبيق.");
      return false;
    }
    isRecordingRef.current = true;
    setIsRecording(true);
    gpsAtRecordRef.current = gpsService.getLastCoords();
    setRegEngine("whisper");
    setDebugStatus("✅ STARTED (Groq لايف)");

    // حلقة الـ VAD: تقطّع المقطع عند السكوت (نهاية النطقة، بعد hangover البوابة)
    // أو عند الحد الأقصى للطول. المقاطع الصامتة (بلا كلام) مابتتبعتش.
    // ⚠️ معلومة معروفة (خطورة منخفضة): القطع عند الحد الأقصى أثناء كلام متواصل
    // (وقفات < hangover) بيسيب فجوة ~100-300ms فممكن تبلع حرف على حد الـ7ث؛ القطع
    // عند السكوت (الغالب في الإملاء بوقفات) آمن. لو ظهرت في التجربة → مسجّلين متداخلين.
    groqLivePollRef.current = setInterval(() => {
      if (!groqLiveActiveRef.current) return;
      const gate = groqLiveGateRef.current;
      const speaking = gate ? gate.isSpeaking() : true;
      setRegMicActive(speaking);
      setRegLevel(gate ? gate.level() : 0);
      if (speaking) groqLiveSawSpeechRef.current = true;
      const segMs = performance.now() - groqLiveSegStartRef.current;
      const shouldCut =
        groqLiveSawSpeechRef.current &&
        (!speaking || segMs > GROQ_LIVE_MAX_SEG_MS);
      if (shouldCut) {
        const rec = groqLiveRecorderRef.current;
        if (rec && rec.state === "recording") { try { rec.stop(); } catch { /* ignore */ } }
      }
    }, 150);
    return true;
  }

  // أقفل كل موارد Groq لايف (الحلقة + البوابة + المايك + المسجّل). آمنة للتكرار.
  // بتُستخدم عند فشل البدء/الاستئناف والـ unmount عشان مايفضلش المايك شغّال.
  function teardownGroqLive() {
    groqLiveActiveRef.current = false;
    if (groqLivePollRef.current) { clearInterval(groqLivePollRef.current); groqLivePollRef.current = null; }
    try { groqLiveGateRef.current?.close(); } catch { /* closed */ }
    groqLiveGateRef.current = null;
    try { groqLiveStreamRef.current?.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    groqLiveStreamRef.current = null;
    groqLiveRecorderRef.current = null;
  }

  // تفريغ مقطع لحظي: نص فاضي (صمت/ضوضاء عابرة فتحت البوابة، أو نطقة اترفضت بفلتر
  // no_speech) = «مفيش لوحة» مش فشل — نرجّع "" بدل ما نرمي فيظهر بانر خطأ كاذب مع
  // كل ضوضاء شارع. بنرمي بس على خطأ HTTP حقيقي (مفتاح/صيغة/سيرفر) أو فشل شبكة.
  async function transcribeSegmentLive(b64: string, mimeType: string, apiKey: string): Promise<GroqChunkResult> {
    const res = await fetch("/api/transcribe", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await authHeader()) },
      body: JSON.stringify({ audio: b64, mimeType, apiKey }),
    });
    const data = await res.json().catch(() => ({} as { text?: string; error?: string; hint?: string; detail?: string }));
    if (!res.ok) {
      const err = new Error(data.hint || data.detail || data.error || `HTTP ${res.status}`) as Error & { code?: string };
      err.code = data.error;
      throw err;
    }
    return { text: typeof data.text === "string" ? data.text.trim() : "", audioBase64: b64, mimeType };
  }

  // يبدأ مقطع تسجيل جديد. بيرجّع false لو فشل إنشاء/تشغيل المسجّل. onstop بيجمّع
  // الصوت، يفتح المقطع اللي بعده فوراً (طالما لسه بنسجّل)، ويبعت الحالي لو فيه كلام.
  function startGroqLiveSegment(): boolean {
    const stream = groqLiveStreamRef.current;
    if (!stream || !groqLiveActiveRef.current) return false;
    const mime = groqLiveMimeRef.current;
    let rec: MediaRecorder;
    try { rec = new MediaRecorder(stream, { mimeType: mime }); } catch { return false; }
    groqLiveRecorderRef.current = rec;
    groqLiveSegChunksRef.current = [];
    groqLiveSawSpeechRef.current = false;
    groqLiveSegStartRef.current = performance.now();
    rec.ondataavailable = (e) => { if (e.data.size > 0) groqLiveSegChunksRef.current.push(e.data); };
    rec.onstop = () => {
      const hadSpeech = groqLiveSawSpeechRef.current;
      const parts = groqLiveSegChunksRef.current;
      groqLiveSegChunksRef.current = [];
      const wasActive = groqLiveActiveRef.current;
      // افتح المقطع الجاي فوراً قبل رفع الحالي — مايفوتش كلام النطقة الجاية. لو فشل
      // الاستئناف وسط الجلسة (constructor رمى) → أوقف بأمان مش موت صامت بمايك مفتوح.
      if (wasActive && !startGroqLiveSegment()) {
        teardownGroqLive();
        isRecordingRef.current = false;
        setIsRecording(false);
        setRegEngine(null);
        setRegMicActive(false);
        setRecordingError("تعذّر متابعة التسجيل الصوتي — جرّب تاني.");
      }
      // لو ده آخر مقطع (الإيقاف اليدوي)، حُلّ الـ resolver بعد ما الـ enqueue يتعلّق
      // على الطابور (أو فوراً لو صامت) عشان stopRecording يستنى بدقة مش انتظار أعمى.
      const done = () => {
        if (!wasActive && groqLiveStopResolveRef.current) {
          const r = groqLiveStopResolveRef.current; groqLiveStopResolveRef.current = null; r();
        }
      };
      if (!hadSpeech || parts.length === 0) { done(); return; } // سكوت — مانبعتش
      const blob = new Blob(parts, { type: mime });
      const idx = sessionChunkIndexRef.current++;
      sessionCoordsRef.current[idx] = gpsService.getLastCoords();
      blob.arrayBuffer()
        .then((ab) => {
          enqueueGroqChunk(transcribeSegmentLive(uint8ToBase64(new Uint8Array(ab)), mime, groqApiKey.trim()), idx);
        })
        .catch(() => { sessionFailedChunksRef.current++; })
        .finally(done);
    };
    try { rec.start(); } catch { return false; }
    return true;
  }

  // ── تسجيل خام للمحركات «تسجيل ثم تحليل» (ElevenLabs / Groq Whisper) ──
  // بيلتقط الصوت بس (من غير بث لحظي)، وأول ما يقف بيحفظه في lastSessionAudioRef
  // ويشغّل التحليل بالمحرك المختار عبر runReanalyze (نتيجته في جدول «تحليل ذكي»).
  // مبدأ «ممنوع الإسقاط الصامت»: لو مفيش صوت → رسالة واضحة مش سكوت.
  async function startRawRecording(engineLabel: "groq" | "elevenlabs"): Promise<boolean> {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setRecordingError("جهازك مايدعمش تسجيل الصوت — استخدم Deepgram أو حدّث التطبيق.");
      return false;
    }
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]
      .find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } });
    if (!mime) { setRecordingError("متصفحك مايدعمش صيغة التسجيل المطلوبة."); return false; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      rawStreamRef.current = stream;
      const rec = new MediaRecorder(stream, { mimeType: mime });
      rawRecorderRef.current = rec;
      rawChunksRef.current = [];
      lastSessionAudioRef.current = null;
      rec.ondataavailable = (e) => { if (e.data.size > 0) rawChunksRef.current.push(e.data); };
      rec.onstop = () => {
        if (rawChunksRef.current.length === 0) {
          pendingAutoAnalyzeRef.current = false; // مايفضلش تحليل تلقائي مسلّح على صوت قديم
          setIsTranscribing(false);
          setRecordingError("مااتسجّلش صوت — تأكد إن الميكروفون شغّال وجرّب تاني.");
          return;
        }
        const blob = new Blob(rawChunksRef.current, { type: mime });
        blob.arrayBuffer()
          .then((ab) => {
            lastSessionAudioRef.current = { base64: uint8ToBase64(new Uint8Array(ab)), mimeType: mime };
            setSessionAudioTick((t) => t + 1);
            pendingAutoAnalyzeRef.current = false; // نمنع تحليل مزدوج مع وضع «تسجيل ثم تحليل»
            void runReanalyze(true);               // حلّل بالمحرك المختار **ويحفظ تلقائي** (حفظ فوري بدون مراجعة)
          })
          .catch(() => {
            pendingAutoAnalyzeRef.current = false;
            setIsTranscribing(false);
            setRecordingError("تعذّر تجهيز الصوت للتحليل — جرّب تاني.");
          });
      };
      rec.start(250);
      rawActiveRef.current = true;
      isRecordingRef.current = true;
      setIsRecording(true);
      gpsAtRecordRef.current = gpsService.getLastCoords();
      setRegEngine(engineLabel);
      setDebugStatus(`✅ STARTED (${engineLabel} — تسجيل ثم تحليل)`);
      return true;
    } catch {
      // اقفل أي ستريم اتفتح قبل ما الـ MediaRecorder يرمي — عشان مايفضلش المايك شغّال.
      try { rawStreamRef.current?.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
      rawStreamRef.current = null;
      rawRecorderRef.current = null;
      setRecordingError("تعذّر فتح الميكروفون — اسمح بالإذن وجرّب تاني.");
      return false;
    }
  }

  // ── Deepgram: بث صوت لحظي (WebSocket) بموديل nova-3 لهجة مصرية مع تعزيز
  // حروف اللوحة — بيحفظ اللوحات (لوحة/نوع/ملاحظة) فوراً عبر applySessionText
  // (زي مسار Groq). يرجّع true لو بدأ بنجاح. ──
  // isReconnect=true: السوكِت قفل فجأة والمندوب لسه بيسجّل → نعيد الاتصال **بدون**
  // ما نصفّر الجلسة (نحافظ على carry-over + العدّادات + صوت «التحليل الذكي»).
  async function startDeepgramRecording(apiKey: string, isReconnect = false): Promise<boolean> {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      return false;
    }
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]
      .find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } });
    if (!mime) return false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      dgStreamRef.current = stream;
      // بوابة الكلام: نبعت الصوت وقت الكلام بس (الصمت مايتبعتش فمايتحسّبش). لو
      // فشلت التهيئة بنسيبها null → بنبعت كل حاجة زي الأول (مايضيّعش لوحات).
      try { dgGateRef.current = createSpeechGate(stream); } catch { dgGateRef.current = null; }

      // تهيئة جلسة التحليل الحدثي (نفس مسار Groq) — سياق جديد، طابور فاضي.
      // عند **إعادة الاتصال** بنتخطّاها عشان نحافظ على اللوحة اللي في carry-over
      // والعدّادات والصوت المجمّع (وإلا كل قطع اتصال يبدأ «جلسة» جديدة وسط التسجيل).
      if (!isReconnect) {
        sessionStateRef.current = newSessionState();
        sessionQueueRef.current = Promise.resolve();
        sessionCoordsRef.current = [gpsService.getLastCoords()];
        sessionChunkIndexRef.current = 0;
        sessionIdRef.current = uid();
        sessionStartedAtRef.current = new Date().toISOString();
        sessionTranscriptRef.current = "";
        sessionEventsRef.current = [];
        sessionSavedCountRef.current = 0;
        sessionFailedChunksRef.current = 0;
      }

      const params = new URLSearchParams({
        model: "nova-3",
        language: "ar",          // عربي عام — بيغطّي المصري والسعودي والعامية
        interim_results: "true", // نتائج حيّة أثناء الكلام (للعرض)
        smart_format: "false",
        punctuate: "false",
        numerals: "true",        // يرجّع الأرقام رقمياً (1234) بدل كلمات — أدق وأنضف للّوحات
        // endpointing أقصر (100ms بدل 300) — منقول من التشييك: لما المندوب يقول
        // اللوحات بسرعة ورا بعض، Deepgram بيقفل كل لوحة في مقطع أقصر لوحدها بدل ما
        // يلزقهم (اللزق كان بيخليه يخلط/يرمي أرقام). لو لوحة اتقطعت نصّين الـ
        // carry-over في sessionParser بيلحمها تاني.
        endpointing: "100",
        // نهاية النطق: Deepgram يبعت UtteranceEnd بعد ١ث سكوت فعلي → نفرّغ أي لوحة
        // متعلّقة في carry-over فوراً (تطلع كاملة في وقتها) بدل ما تستنى الكلام اللي بعدها.
        utterance_end_ms: "1000",
      });
      for (const t of PLATE_LETTER_KEYTERMS) params.append("keyterm", t);
      // المتصفح مايقدرش يبعت هيدر Authorization على WebSocket — Deepgram بيدعم
      // تمرير المفتاح عبر الـ subprotocol: ["token", KEY].
      const ws = new WebSocket(`wss://api.deepgram.com/v1/listen?${params.toString()}`, ["token", apiKey]);
      dgSocketRef.current = ws;
      dgActiveRef.current = true;
      isRecordingRef.current = true;
      if (!isReconnect) {
        setIsRecording(true);
        gpsAtRecordRef.current = gpsService.getLastCoords();
        setDebugStatus("✅ STARTED (Deepgram)");
        setRegEngine("deepgram");
      }

      // ابدأ التسجيل فوراً (قبل ما الاتصال يفتح) عشان مانفقدش أول حرف أثناء فتح
      // الاتصال. الأجزاء قبل الفتح تتخزّن وتتبعت بالترتيب. تيار WebM مترابط
      // فمنعش نرمي أجزاء.
      const rec = new MediaRecorder(stream, { mimeType: mime });
      dgRecorderRef.current = rec;
      // عند إعادة الاتصال بنحافظ على الصوت المجمّع (للتحليل الذكي) — منصفّرش.
      if (!isReconnect) { dgChunksRef.current = []; lastSessionAudioRef.current = null; }
      const pending: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size === 0) return;
        dgChunksRef.current.push(e.data);   // نسخة للتحليل الذكي (بره البث اللحظي)
        if (ws.readyState === WebSocket.OPEN) {
          while (pending.length) { try { ws.send(pending.shift()!); } catch { /* closed */ } }
          ws.send(e.data);
        } else {
          pending.push(e.data);
        }
      };
      // أول ما التسجيل يقف، نجمّع الصوت الكامل ونحوّله base64 عشان «تحليل ذكي».
      rec.onstop = () => {
        if (dgChunksRef.current.length === 0) return;
        const blob = new Blob(dgChunksRef.current, { type: mime });
        blob.arrayBuffer()
          .then((ab) => {
            lastSessionAudioRef.current = { base64: uint8ToBase64(new Uint8Array(ab)), mimeType: mime };
            setSessionAudioTick((t) => t + 1);
          })
          .catch(() => { /* تعذّر التجميع — تحليل ذكي هيرجع لصوت محفوظ لو موجود */ });
      };
      rec.start(250); // يبعت جزء صوت كل 250ms

      ws.onopen = () => {
        if (!isRecordingRef.current) { try { ws.close(); } catch { /* closed */ } try { rec.stop(); } catch { /* stopped */ } return; }
        dgReconnectsRef.current = 0; // اتصال ناجح → صفّر عدّاد إعادة الاتصال
        while (pending.length && ws.readyState === WebSocket.OPEN) { try { ws.send(pending.shift()!); } catch { /* closed */ } }
        // KeepAlive عشان Deepgram مايقفلش الاتصال في فترات الصمت.
        dgKeepAliveRef.current = setInterval(() => {
          const s = dgSocketRef.current;
          const speaking = dgGateRef.current ? dgGateRef.current.isSpeaking() : true;
          if (s && s.readyState === WebSocket.OPEN && !speaking) {
            try { s.send(JSON.stringify({ type: "KeepAlive" })); } catch { /* closed */ }
          }
        }, 7000);
        // مؤشّر "بيسمع" — بيعكس حالة بوابة الكلام (VAD) للعرض.
        dgMicPollRef.current = setInterval(() => {
          setRegMicActive(dgGateRef.current ? dgGateRef.current.isSpeaking() : true);
          setRegLevel(dgGateRef.current ? dgGateRef.current.level() : 0);
        }, 150);
        // الحارس (منقول من التشييك): لو عدّى DG_SILENT_MS والمندوب بيتكلم ومفيش أي
        // نص وصل → أعِد تشغيل البث (محدود بـ3 مرات عشان مايعملش لوب).
        dgLastTextAtRef.current = performance.now();
        dgWatchdogRef.current = setInterval(() => {
          if (!dgActiveRef.current) return;
          const speaking = dgGateRef.current ? dgGateRef.current.isSpeaking() : true;
          const silentFor = performance.now() - dgLastTextAtRef.current;
          if (!speaking || silentFor < DG_SILENT_MS) return;
          if (dgAutoRestartsRef.current >= 3) {
            setRecordingError("التفريغ مش راجع — أوقف المايك وشغّله تاني.");
            return;
          }
          dgAutoRestartsRef.current += 1;
          dgLastTextAtRef.current = performance.now();
          try { dgSocketRef.current?.close(); } catch { /* closed */ } // onclose بيعيد الاتصال
        }, 5000);
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          // نهاية النطق (سكتة المندوب): فرّغ أي لوحة متعلّقة في carry-over فوراً
          // → تطلع كاملة في وقتها بدل ما تستنى الكلام اللي بعدها (زي التشييك).
          if (msg.type === "UtteranceEnd") {
            sessionQueueRef.current = sessionQueueRef.current.then(async () => {
              try { await applySessionText("", gpsService.getLastCoords(), null, true); }
              catch { /* تجاهل — flush */ }
            });
            return;
          }
          const text: string = msg?.channel?.alternatives?.[0]?.transcript?.trim() ?? "";
          if (!text) return;
          dgLastTextAtRef.current = performance.now(); // القناة سليمة — صفّر الحارس
          dgAutoRestartsRef.current = 0;
          setLiveTranscript(text);
          setDebugRaw(text);
          if (msg.is_final) enqueueDeepgramText(text);
        } catch { /* رسالة مش JSON — تجاهل */ }
      };
      ws.onerror = () => setRecordingError("خطأ في الاتصال بـ Deepgram — راجع المفتاح والإنترنت.");
      // لو الاتصال قفل فجأة والمندوب لسه بيسجّل → أعِد الاتصال تلقائياً (محدود بـ5).
      // منقول من التشييك. العدّاد بيتصفّر مع كل اتصال ناجح (في onopen).
      ws.onclose = () => {
        if (dgKeepAliveRef.current) { clearInterval(dgKeepAliveRef.current); dgKeepAliveRef.current = null; }
        if (dgMicPollRef.current) { clearInterval(dgMicPollRef.current); dgMicPollRef.current = null; }
        if (dgWatchdogRef.current) { clearInterval(dgWatchdogRef.current); dgWatchdogRef.current = null; }
        if (!dgActiveRef.current) return; // المندوب أوقف بنفسه — مفيش إعادة اتصال
        // نضّف التيار/المسجّل/البوابة القديمة قبل بداية واحدة جديدة (منعاً للتسريب).
        try { rec.stop(); } catch { /* stopped */ }
        try { stream.getTracks().forEach((t) => t.stop()); } catch { /* stopped */ }
        try { dgGateRef.current?.close(); } catch { /* closed */ }
        dgGateRef.current = null;
        if (dgReconnectsRef.current < 5) {
          dgReconnectsRef.current += 1;
          setTimeout(() => { if (dgActiveRef.current) void startDeepgramRecording(apiKey, true); }, 1200);
        } else {
          setRecordingError("انقطع الاتصال بـ Deepgram كذا مرة — أوقف المايك وشغّله تاني.");
        }
      };
      return true;
    } catch (err) {
      dgActiveRef.current = false;
      try { dgStreamRef.current?.getTracks().forEach((t) => t.stop()); } catch { /* stopped */ }
      dgStreamRef.current = null;
      setRecordingError(`تعذّر بدء التفريغ اللحظي: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }

  // كل نتيجة نهائية من Deepgram بتتحفظ بالترتيب عبر نفس طابور الجلسة عشان
  // مايحصلش تعارض في الحفظ (نفس ضمان enqueueGroqChunk).
  function enqueueDeepgramText(text: string) {
    sessionQueueRef.current = sessionQueueRef.current.then(async () => {
      try {
        await applySessionText(text, gpsService.getLastCoords(), null, false);
      } catch (err: unknown) {
        setRecordingError(`تعذّر حفظ جزء من التفريغ: ${(err as { message?: string })?.message ?? err}`);
      }
    });
  }

  // Extract plates from the transcript and pre-correct their letters using
  // patterns learned from this device's past mishearings. Updates the debug
  // panel with the extraction result.
  function extractPlates(transcript: string): ExtractedPlate[] {
    setDebugFinal(transcript);
    setDebugNormalized("");
    setDebugPlate("جارٍ الاستخراج...");
    setDebugVehicle("");
    setDebugNotes("");

    // المحلّل الحدثي (batch): السياق الأمامي — «جراج يمين» تنطبق على اللوحات
    // اللي *بعدها* لحد ملاحظة جديدة (مش على آخر لوحة قبلها زي زمان)، ورقم
    // الجراج عمره ما يتلغبط بأرقام اللوحات.
    const { records: plates } = parseSessionChunk(transcript, newSessionState(), { final: true });

    if (plates.length === 0) {
      setDebugPlate("(لم يُستخرج)");
      setDebugNotes("(لا توجد لوحات)");
      return [];
    }

    setDebugPlate(plates.map((p) => p.plate).join(" | "));
    setDebugVehicle(plates.map((p) => p.vehicleType || "—").join(" | "));
    setDebugNotes(plates.map((p) => p.notes || "—").join(" | "));

    return plates.map((p) => {
      // A confidently-learned whole-fragment correction (only ever applicable
      // when the extraction had to guess — rawLetterSource is unset on a
      // clean extraction) is tried FIRST, then per-letter confusion on top —
      // the two learners never fight over the same input.
      let working = p.plate;
      if (p.rawLetterSource) {
        const learnedLetters = applyWordBlend(p.rawLetterSource, mergeCountMaps(wordBlendRef.current, sharedWordBlendRef.current));
        if (learnedLetters) working = learnedLetters + p.plate.replace(/^\D+/, "");
      }
      const corrected = applyLetterConfusions(working, mergeCountMaps(letterConfusionsRef.current, sharedLetterConfusionsRef.current));
      return {
        plate: corrected,
        originalPlate: p.plate,
        vehicleType: p.vehicleType ?? "",
        notes: p.notes ?? "",
        // Flag for a quick glance if the parser itself was unsure, OR if we just
        // auto-corrected it, OR the shape is broken (only numbers / bad letter).
        uncertain: !!p.uncertain || corrected !== p.plate || plateNeedsReview(corrected),
        rawLetterSource: p.rawLetterSource,
      };
    });
  }

  // Save extracted plates to IndexedDB immediately + return them. No review gate —
  // field agents dictate plate after plate while moving through a street, so a
  // blocking per-letter review isn't practical. `originalPlate` is kept on the
  // saved entry so a later table edit can still teach the letter-confusion learner.
  async function savePlateList(plates: ExtractedPlate[]): Promise<RecordingEntry[]> {
    if (!agentId) return [];

    const coords = gpsAtRecordRef.current;
    const audio = pendingAudioRef.current;
    const savedIds: string[] = [];
    const savedEntries: RecordingEntry[] = [];

    for (const { plate, originalPlate, vehicleType, notes, uncertain, rawLetterSource } of plates) {
      const cleanPlate = plate.trim();
      if (!cleanPlate) continue;
      const localId = uid();
      savedIds.push(localId);
      const entry: RecordingEntry = {
        localId,
        agentId,
        plate: cleanPlate,
        originalPlate: originalPlate !== cleanPlate ? originalPlate : undefined,
        uncertain: uncertain || undefined,
        rawLetterSource,
        // Field convention: a car with no type dictated in front of it
        // (ونيت/فان/دباب/…) is a regular private car — default it to "ملاكي"
        // so the vehicle-type column is never blank for a real plate.
        vehicleType: vehicleType?.trim() || "ملاكي",
        notes: notes?.trim() || undefined,
        lat: coords?.lat,
        lng: coords?.lng,
        recordedAt: new Date().toISOString(),
        mapsLink: coords ? toMapsLink(coords.lat, coords.lng) : undefined,
        recorderName,
        district: manualDistrict.trim() || undefined,
        audioBlobBase64: audio?.base64,
        audioMimeType: audio?.mimeType,
        synced: false,
      };
      await saveRecording(entry);
      savedEntries.push(entry);
      if (!coords) checkPlateMatch(plate, entry);
    }
    pendingAudioRef.current = null; // consumed — don't leak into an unrelated later save

    if (coords) {
      reverseGeocode(coords.lat, coords.lng)
        .then(async (addr) => {
          for (const localId of savedIds) {
            await updateGeodata(localId, addr.street, manualDistrict.trim() || addr.district);
          }
          if (agentId) {
            const updated = await getAllRecordings(agentId);
            for (const localId of savedIds) {
              const updatedEntry = updated.find((r) => r.localId === localId);
              if (updatedEntry) checkPlateMatch(updatedEntry.plate, updatedEntry);
            }
            setRecordings(updated);
            setDuplicates(findDuplicates(updated.map((r) => r.plate)));
          }
        })
        .catch(() => {});
    }

    await loadRecordings(agentId);
    if (isOnline) syncPending(agentId);
    return savedEntries;
  }

  // ── Manual plate entry ──────────────────────────────────────────────
  // handleManualSave/handleManualChange اتشالوا — الإدخال اليدوي في التسجيل بقى
  // مكرر مع «يدوي» في التشييك، فاتشال. (الإدخال الصوتي هو اللي فاضل هنا.)


  // زر «زامن دلوقتي» اتنقل لصفحة التشييك (مزامنة السجلات تدريجياً). التسجيلات
  // الصوتية بتتزامن تلقائياً via syncPending + بتتصدّر للتشييك.

  // ── Manual GPS pin ──────────────────────────────────────────────────
  async function handlePin() {
    if (!agentId) return;
    try {
      const coords = await gpsService.pinCurrentLocation();
      const addr = await reverseGeocode(coords.lat, coords.lng);
      const localId = uid();
      const entry: RecordingEntry = {
        localId,
        agentId,
        plate: "📍 دبوس يدوي",
        lat: coords.lat,
        lng: coords.lng,
        street: addr.street,
        district: manualDistrict.trim() || addr.district,
        recordedAt: new Date().toISOString(),
        mapsLink: toMapsLink(coords.lat, coords.lng),
        recorderName,
        synced: false,
      };
      await saveRecording(entry);
      setPinCount((n) => n + 1);
      await loadRecordings(agentId);
      if (isOnline) syncPending(agentId);
    } catch (err) {
      console.error("Pin failed:", err);
    }
  }

  // ── Audio playback ──────────────────────────────────────────────────
  function togglePlay(entry: RecordingEntry) {
    if (!entry.audioBlobBase64) return;

    if (playingId === entry.localId) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }

    const binary = atob(entry.audioBlobBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const blob = new Blob([bytes], { type: entry.audioMimeType || "audio/mp4" });
    const url = URL.createObjectURL(blob);

    if (audioRef.current) {
      audioRef.current.pause();
      URL.revokeObjectURL(audioRef.current.src);
    }

    const audio = new Audio(url);
    audio.playbackRate = playSpeed[entry.localId] ?? 1;
    audio.onended = () => setPlayingId(null);
    audio.play();
    audioRef.current = audio;
    setPlayingId(entry.localId);
  }

  function setSpeed(id: string, speed: number) {
    setPlaySpeed((prev) => ({ ...prev, [id]: speed }));
    if (playingId === id && audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  }

  async function shareAudio(entry: RecordingEntry) {
    if (!entry.audioBlobBase64) return;
    const binary = atob(entry.audioBlobBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const ext = (entry.audioMimeType?.split("/")[1] ?? "m4a").split(";")[0];
    const blob = new Blob([bytes], { type: entry.audioMimeType || "audio/mp4" });
    try {
      await shareBlob(blob, `${entry.plate}.${ext}`, `تسجيل صوتي — ${entry.plate}`);
    } catch (err: any) {
      alert(err?.message ?? "تعذّرت مشاركة المقطع الصوتي");
    }
  }

  async function handleDelete(localId: string) {
    await deleteRecording(localId);
    if (agentId) loadRecordings(agentId);
  }
  // مسح جماعي: يمسح كل السجلات **بالتوازي** ويعيد تحميل القائمة **مرة واحدة** في
  // الآخر — بدل ما كل واحدة تتمسح وتعيد رسم القائمة كلها (كان بيتمسحوا واحدة
  // واحدة قدام المندوب ببطء).
  async function handleDeleteMany(localIds: string[]) {
    await Promise.all(localIds.map((id) => deleteRecording(id).catch(() => {})));
    if (agentId) loadRecordings(agentId);
  }

  async function handleSync() {
    if (!agentId || !isOnline) return;
    await syncPending(agentId);
    loadRecordings(agentId);
  }

  async function handleNotesChange(localId: string, notes: string) {
    await updateNotes(localId, notes);
    setRecordings((prev) =>
      prev.map((r) => (r.localId === localId ? { ...r, notes } : r))
    );
  }

  function buildRows(recs: typeof recordings) {
    return recs
      .filter((r) => !r.plate.startsWith("📍"))
      .map((r) => {
        return {
          "رقم اللوحة": r.plate,
          "نوع السيارة": r.vehicleType ?? "",
          "الشارع": r.street ?? "",
          "الحي": r.district ?? "",
          "تاريخ التسجيل": formatDate(r.recordedAt),
          "GPS": r.mapsLink ?? "",
          "ملاحظات": r.notes ?? "",
        };
      });
  }

  // يبني ملف Excel للتسجيلات — يستخدمه زر «فتح» (فتح/تنزيل).
  function buildExportFile(recs = recordings): { blob: Blob; name: string } {
    const rows = buildRows(recs);
    if (rows.length === 0) throw new Error("مفيش لوحات تتصدّر.");
    const { blob, ext } = buildSpreadsheetBlob(rows, "اللوحات");
    return { blob, name: `${excelName.trim() || defaultExcelName()}.${ext}` };
  }

  async function handleShareExcelFor(recs = recordings) {
    if (blockSheetShare()) return;   // 🔒 مسئول المجموعة قافل مشاركة الشيتات (المقاطع الصوتية مسموحة)
    const rows = buildRows(recs);
    if (rows.length === 0) { alert("مفيش لوحات تتشارك."); return; }
    const built = buildSpreadsheetBlob(rows, "اللوحات");
    const filename = `${excelName.trim() || defaultExcelName()}.${built.ext}`;
    const blob = await memberSheetBlob(built.blob, filename, locationHiddenNow());   // 🔒📍 الموقع للمسئولين بس
    if (!blob) return;
    try {
      await shareBlob(blob, filename, "سجلات اللوحات");
    } catch (err: any) {
      alert(err?.message ?? "تعذّرت المشاركة");
    }
  }

  async function shareBlob(blob: Blob, filename: string, title: string) {
    const { Capacitor } = await import("@capacitor/core");
    if (Capacitor.isNativePlatform()) {
      // On native Android: write to cache then share via native intent. A
      // real failure here (FileProvider misconfigured, no share target,
      // plugin not registered in this APK build) must NOT be swallowed and
      // silently fall through to <a download>, which doesn't work inside a
      // Capacitor WebView either — that's exactly why the buttons using this
      // previously appeared to "do nothing" with no way to tell why.
      try {
        const { Filesystem, Directory } = await import("@capacitor/filesystem");
        const { Share } = await import("@capacitor/share");
        const arrayBuffer = await blob.arrayBuffer();
        const bytes = new Uint8Array(arrayBuffer);
        let binary = "";
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
        const base64 = btoa(binary);
        const { uri } = await Filesystem.writeFile({ path: toSafeCacheFilename(filename), data: base64, directory: Directory.Cache });
        await Share.share({ title, url: uri, dialogTitle: "مشاركة الملف" });
      } catch (e: any) {
        if (e?.name === "AbortError" || /cancel/i.test(e?.message ?? "")) return; // user dismissed the sheet
        // Rethrow so the caller can surface it where the button is (alert),
        // instead of swallowing it into the top banner the user can't see.
        throw new Error(`تعذّرت المشاركة: ${e?.message ?? e}`);
      }
      return;
    }

    // Web fallback: navigator.share with file
    const nav = navigator as any;
    if (nav.share) {
      const file = new File([blob], filename, { type: blob.type });
      try {
        await nav.share({ files: [file], title });
        return;
      } catch (e: any) {
        if (e?.name === "AbortError") return;
      }
    }

    // Last resort: download
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  }

  async function handleShareExcel() {
    await handleShareExcelFor(recordings);
  }

  // Extract + save the pending transcript's plates (no export side effect) —
  // shared by the "احفظ" button and the auto-flush guards in
  // startRecordingInner/handleUploadAudioFile. Those guards must NOT trigger
  // an Excel export: on native that opens/switches to a spreadsheet app,
  // which would fight the very "start a new recording" action they run in
  // front of. Returns ok:false only when there was a pending transcript that
  // couldn't be saved (nothing extracted) — callers use this to avoid
  // silently discarding the unresolved one.
  async function extractAndSaveTranscript(): Promise<{ ok: boolean; savedEntries: RecordingEntry[] }> {
    const transcript = pendingTranscript.trim();
    if (!transcript) return { ok: true, savedEntries: [] };

    const extracted = extractPlates(transcript);
    if (extracted.length === 0) {
      alert("لم يتم استخراج أي لوحة من التسجيل. جرّب تسجيل تاني أو أضف يدوياً.");
      return { ok: false, savedEntries: [] };
    }

    setPendingTranscript("");
    setIsTranscribing(true);
    const savedEntries = await savePlateList(extracted);
    setIsTranscribing(false);
    return { ok: true, savedEntries };
  }

  // "حفظ التسجيل" button → transcribe + save only. NO auto-open of Excel —
  // the delegate opens or shares from the buttons below if they want to.
  // No review gate — mistakes are fixed later by tapping the plate directly
  // in the table below.
  async function handleTranscribeAndSave(): Promise<boolean> {
    const { ok } = await extractAndSaveTranscript();
    return ok;
  }

  // "تجاهل" — explicitly discard a pending transcript that has nothing
  // extractable in it (Whisper completely misheard the recording). Without
  // this, a garbled transcript is a dead end: "احفظ" re-runs the same failed
  // extraction and re-shows the same alert every time, and the
  // start-a-new-recording guard in startRecordingInner requires this pending
  // transcript to be resolved first — so the agent would be stuck unable to
  // record again until they had some way to clear it.
  function discardPendingTranscript() {
    setPendingTranscript("");
    pendingAudioRef.current = null;
    setRecordingError(null);
  }

  // Transcribes a previously-recorded audio file picked from the device —
  // cloud-only (a local file has nothing for the on-device recognizer to
  // listen to live), so this requires a Groq key. A file under the limit
  // uploads directly; an oversized one is compressed (and, if still too
  // long after that, segmented) client-side via ffmpeg.wasm before upload —
  // see compressAndChunkAudioFile.
  // Base64 inflates raw bytes by 4/3, so 3MB raw would already land right at
  // ~4.0MB encoded — too close to Vercel's hard 4.5MB body cap once the JSON
  // wrapper is added. 2.5MB raw (~3.5MB encoded) leaves a real ~1MB margin.
  const MAX_UPLOAD_AUDIO_BYTES = 2.5 * 1024 * 1024;
  async function handleUploadAudioFile(file: File) {
    if (!groqApiKey.trim()) {
      setRecordingError("محتاج تحط مفتاح Groq الأول عشان ترفع مقطع صوتي جاهز.");
      return;
    }

    // Same reasoning as startRecordingInner — don't let an upload silently
    // clobber a still-unsaved earlier session's transcript/audio.
    if (pendingTranscript.trim()) {
      const { ok } = await extractAndSaveTranscript();
      if (!ok) {
        setRecordingError("فيه تسجيل سابق لسه محفوظش — تعامل معاه الأول (الكرت اللي فوق) قبل ما ترفع ملف جديد.");
        return;
      }
    }

    setRecordingError(null);
    setIsTranscribing(true);
    try {
      const uploadAll = (chunks: { base64: string; mimeType: string }[]) => {
        setDebugStatus(`⏳ جارٍ رفع ${chunks.length > 1 ? `${chunks.length} جزء` : "الملف"} لـ Groq…`);
        return Promise.allSettled(
          chunks.map((c) =>
            uploadGroqChunk({ value: { recordDataBase64: c.base64, mimeType: c.mimeType } }, groqApiKey.trim())
          )
        );
      };

      let settled: PromiseSettledResult<GroqChunkResult>[];
      if (file.size > MAX_UPLOAD_AUDIO_BYTES) {
        setDebugStatus(`⚠️ الملف كبير (${(file.size / 1024 / 1024).toFixed(1)} ميجا) — جارٍ ضغطه…`);
        const rawChunks = await compressAndChunkAudioFile(file, MAX_UPLOAD_AUDIO_BYTES, setDebugStatus);
        settled = await uploadAll(rawChunks);
      } else {
        // Try the file exactly as picked first — fast path, no ffmpeg.wasm
        // download, and correct for the common case of an already-compatible
        // recording. Some phones/browsers report a format Groq's API doesn't
        // recognize (a non-standard MIME label, or a codec Groq genuinely
        // doesn't support at all, e.g. AMR voice-memo files) — re-encoding
        // to AAC via ffmpeg.wasm fixes both, so fall back to that ONLY on
        // that specific failure, not on every failure (a bad key or network
        // drop retrying via re-encoding would just waste a 31MB download).
        const buffer = await file.arrayBuffer();
        const directChunk = { base64: uint8ToBase64(new Uint8Array(buffer)), mimeType: file.type || "audio/mp4" };
        settled = await uploadAll([directChunk]);

        const failure = settled[0].status === "rejected" ? (settled[0] as PromiseRejectedResult).reason : null;
        if (failure?.code === "unsupported_format") {
          setDebugStatus("⚠️ صيغة الملف مش مدعومة مباشرة — جارٍ تحويلها لصيغة مدعومة…");
          const rawChunks = await compressAndChunkAudioFile(file, MAX_UPLOAD_AUDIO_BYTES, setDebugStatus);
          settled = await uploadAll(rawChunks);
        }
      }

      const ok = settled.filter((s): s is PromiseFulfilledResult<GroqChunkResult> => s.status === "fulfilled").map((s) => s.value);
      const failedCount = settled.length - ok.length;
      const transcript = ok.map((c) => c.text).join(" ").trim();
      pendingAudioRef.current = assembleSessionAudio(ok);

      if (transcript) {
        setPendingTranscript(transcript);
        setDebugFinal(transcript);
        setDebugRaw(transcript);
        setDebugStatus(failedCount > 0 ? `⚠️ تم التفريغ (${failedCount} جزء فشل)` : "✅ تم تفريغ الملف المرفوع");
        if (failedCount > 0) {
          setRecordingError(`${failedCount} جزء من الملف فشل تفريغه — أي لوحات فيه اتفقدت.`);
        }
      } else {
        const firstFailure = settled.find((s): s is PromiseRejectedResult => s.status === "rejected");
        const reason = firstFailure ? String(firstFailure.reason?.message ?? firstFailure.reason) : "سبب غير معروف";
        setRecordingError(`فشل تفريغ الملف بالكامل — ${reason}`);
        setDebugStatus(`❌ ERROR: كل الأجزاء فشلت — ${reason}`);
      }
    } catch (err: any) {
      setRecordingError(`فشل تفريغ الملف: ${err?.message ?? err}`);
      setDebugStatus(`❌ ERROR: ${err?.message ?? err}`);
    } finally {
      setIsTranscribing(false);
    }
  }

  // Editing a plate directly in the table (post-save correction). Teaches
  // whichever learner fits the kind of mistake this was, persists the
  // learned map, updates storage, and re-checks the corrected plate against
  // the check file in case the fix reveals a match.
  // إعادة تحليل ذكي: بياخد صوت آخر جلسة محفوظ، يعيد تفريغه بالأداة المختارة
  // (على السيرفر — مفيش قيود CORS) بدقة أعلى، ويرتّبه لصفوف {لوحة، نوع، ملاحظات}
  // بالسياق الكامل. مش بيمسح حاجة — بيعرض النتيجة والمندوب يضيفها لو عجبته.
  async function runReanalyze(autoSave = false) {
    if (reAnalyzing) return;
    // مصدر الصوت: الأفضل صوت آخر جلسة اتسجّلت للتو؛ وإلا صوت محفوظ في تسجيل.
    let audioB64 = lastSessionAudioRef.current?.base64;
    let audioMime = lastSessionAudioRef.current?.mimeType || "audio/mp4";
    if (!audioB64) {
      const saved = recordings.filter((r) => !r.isManual && r.audioBlobBase64);
      const s = saved[saved.length - 1];
      audioB64 = s?.audioBlobBase64;
      audioMime = s?.audioMimeType || "audio/mp4";
    }
    if (!audioB64) { setReError("مفيش صوت محفوظ للتحليل — سجّل بالصوت الأول."); return; }
    const geoSrc = recordings.filter((r) => !r.isManual).slice(-1)[0]; // موقع الصفوف الجديدة
    setReAnalyzing(true); setReError(null); setReResult(null);
    try {
      const eng = getVoiceEngine();
      let transcribeKey = "";
      if (eng === "elevenlabs") transcribeKey = getElevenlabsKey();
      else if (eng === "deepgram") transcribeKey = getDeepgramKey();
      else if (eng === "groq") transcribeKey = getGroqKey();
      const res = await fetch("/api/reanalyze", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({ audio: audioB64, mimeType: audioMime, engine: eng, transcribeKey, groqKey: groqApiKey }),
      });
      const data = await res.json();
      if (!res.ok || (data.error && !Array.isArray(data.rows))) {
        setReError(data.detail || data.error || "فشل التحليل — راجع المفتاح والإنترنت.");
        return;
      }
      const rows: StructuredRow[] = data.rows || [];
      const srcId = geoSrc?.localId || "";
      if (autoSave) {
        // مسار «سجّل ثم حلّل» التلقائي: نمرّر **النص الكامل** من Whisper على البارسر
        // بتاعنا (extractPlates: قاموس الحروف + إصلاحات المرحلة ١أ + التعلّم) بدل ترتيب
        // llama — النص الكامل مفيهوش أخطاء تقطيع، والبارسر أدق على الحروف. حفظ فوري.
        const extracted = extractPlates(data.transcript || "");
        if (extracted.length > 0) {
          const saved = await savePlateList(extracted);
          setDebugStatus(`✅ اتحفظ ${saved.length} لوحة تلقائياً`);
        } else if ((data.transcript || "").trim()) {
          // اتفرّغ بس مفيش لوحات مكتملة — اعرض النص للمراجعة بدل الحفظ الصامت.
          setReResult({ transcript: data.transcript, rows: [], engineUsed: data.engineUsed || eng, srcId });
          setDebugStatus("تم التفريغ — مفيش لوحات مكتملة، راجع النص تحت");
        } else {
          setReError("مفيش كلام اتسجّل — تأكد إن المايك شغّال وجرّب تاني.");
        }
      } else {
        setReResult({ transcript: data.transcript || "", rows, engineUsed: data.engineUsed || eng, srcId });
      }
    } catch {
      setReError("تعذّر الاتصال بالسيرفر.");
    } finally {
      setReAnalyzing(false);
      setIsTranscribing(false); // يصفّي قفل زر التسجيل بتاع مسار «تسجيل ثم تحليل» (ElevenLabs/Groq)
    }
  }

  // يحفظ صفوف التحليل الذكي كتسجيلات جديدة (يورّث الشارع/الحي/GPS من مصدر الصوت).
  async function persistReanalyzedRows(rows: StructuredRow[], srcId: string) {
    const agentId = agentIdRef.current;
    if (!agentId) return;
    const src = recordings.find((r) => r.localId === srcId);
    for (const row of rows) {
      const entry: RecordingEntry = {
        localId: uid(),
        agentId,
        plate: row.plate,
        uncertain: row.needsReview || undefined,
        vehicleType: row.vehicleType || undefined,
        notes: row.notes || undefined,
        lat: src?.lat,
        lng: src?.lng,
        street: src?.street,
        district: src?.district,
        recordedAt: new Date().toISOString(),
        mapsLink: src?.mapsLink,
        recorderName: recorderNameRef.current,
        synced: false,
      };
      await saveRecording(entry);
    }
    await loadRecordings(agentId);
    if (typeof navigator === "undefined" || navigator.onLine) syncPending(agentId);
  }

  // زر «أضِف» في لوحة التحليل الذكي اليدوي.
  async function saveReanalyzed() {
    if (!reResult || !agentIdRef.current) return;
    await persistReanalyzedRows(reResult.rows, reResult.srcId);
    setReResult(null);
  }

  async function handlePlateEdit(localId: string, newPlate: string) {
    const entry = recordings.find((r) => r.localId === localId);
    if (!entry) return;
    const trimmed = newPlate.trim();
    if (!trimmed || trimmed === entry.plate) return;

    // Only voice-dictated entries carry a meaningful "heard" value — a manual
    // entry's plate was typed, so editing it later is a typo fix, not a
    // mishearing signal, and must not teach either learner.
    //
    // Branch on rawLetterSource first: it reflects which learner model fits
    // this entry's mistake shape (whole-fragment blend vs single letter) and
    // doesn't change across edits. We do NOT also gate the letter-confusion
    // branch on entry.uncertain — diffLetterCorrections already refuses to
    // learn anything when the digit part or letter COUNT differs, so it's
    // safe to run unconditionally here. This matters for an entry the
    // wanted-list anchor already auto-corrected (anchorPlateToWanted): it's
    // marked uncertain for review but has the SAME letter count by
    // construction, so a further manual fix should still teach the learner
    // instead of silently falling through neither branch.
    if (!entry.isManual && entry.rawLetterSource) {
      // An uncertain extraction (garbled-word salvage or letter-overflow
      // guess): the WHOLE letter group was likely wrong, not one letter
      // drifting — diffing position-by-position would teach individually
      // wrong single-letter rules, so learn the whole raw fragment instead.
      const correctedLetters = trimmed.replace(/\d+$/, "");
      if (correctedLetters) {
        recordWordBlend(wordBlendRef.current, entry.rawLetterSource, correctedLetters);
        try {
          localStorage.setItem(LS_WORD_BLENDS, JSON.stringify(serializeWordBlend(wordBlendRef.current)));
        } catch { /* storage full */ }
        void pushCorrection("blend", entry.rawLetterSource, correctedLetters); // شارك التعلّم مع الفريق
      }
    } else if (!entry.isManual) {
      // A confident extraction that still needed a fix: one letter drifted
      // (a heard letter substituted for the actual one) — the per-letter
      // confusion learner fits this.
      recordLetterCorrections(letterConfusionsRef.current, entry.originalPlate ?? entry.plate, trimmed);
      try {
        localStorage.setItem(LS_LETTER_CONFUSIONS, JSON.stringify(serializeLetterConfusions(letterConfusionsRef.current)));
      } catch { /* storage full */ }
      // شارك نفس التصحيحات مع الفريق على السيرفر
      for (const d of diffLetterCorrections(entry.originalPlate ?? entry.plate, trimmed)) {
        void pushCorrection("letter", d.heard, d.corrected);
      }
    }

    await updatePlate(localId, trimmed);
    if (!agentId) return;
    const updated = await getAllRecordings(agentId);
    setRecordings(updated);
    setDuplicates(findDuplicates(updated.map((r) => r.plate)));
    const updatedEntry = updated.find((r) => r.localId === localId);
    if (updatedEntry) checkPlateMatch(trimmed, updatedEntry);
  }

  async function handleFieldEdit(localId: string, field: "vehicleType" | "notes", value: string) {
    await updateRecordingField(localId, field, value);
    if (!agentId) return;
    const updated = await getAllRecordings(agentId);
    setRecordings(updated);
  }

  /**
   * 📋 «تصدير للسجلات» من المجمّع ⇒ تاب «داتا التسجيلات» في صفحة السجلات (١٨ أكتوبر ٢٠٢٦).
   * نفس شيت السجلات بمعرّف `fc-mj-` (`lib/mujammaaRecords.ts`) — بيترفع على طول وبيتطابق في الفرز.
   * المالك عايز آخر رسالة: «اول ما تتصدر وتتحفظ تلقائي تتمسح» — المجمّع بيشيل اللي اتحفظ فعلاً بس.
   */
  const exportMujammaa = useCallback(
    async (entries: PlateEntry[], ctx: { sheet: BankSheet | null; clipKey: string }) => {
      // من غير نت والجلسة انتهت ⇒ آخر حساب اتأكد (السجل بيتحفظ على الجهاز ويترفع لما النت يرجع)
      const uid = await currentUidForMujammaa();
      return saveMujammaaRecords(entries, {
        uid,
        clipKey: ctx.clipKey,
        sheet: ctx.sheet,
      });
    },
    // 🧾 «اسم المسجّل» بقى من مربع المجمّع لحظة النطق (`entry.recorderName`) — مش اسم الحساب
    []
  );

  /**
   * 📤 «مشاركة التسجيل» (المالك ٢ ديسمبر ٢٠٢٦) — اللوحات اللي في جدول المجمّع بس، بشيت اسمه «تسجيل <التاريخ> <الوقت>»
   * (وقت أقدم لوحة = وقت ما سجّل). نفس تنسيق شيت الفرز: بولد + من اليمين لليسار + المتشابهة بلون واحد واضح
   * (`lib/recordingShare.ts`). الموبايل ماقدرش يبني الملوّن ⇒ إكسيل عادي ⇒ CSV (`buildSortBlobBestEffort`).
   */
  // 📚 `keepOrder` = جدول «تفريغ كل المقاطع» (١٩ ديسمبر): لوحات مقطع ١ فوق ومقطع ٢ تحتهم — بترتيب الجدول مش بالوقت
  const shareMujammaa = useCallback(async (entries: PlateEntry[], opts?: { keepOrder?: boolean }) => {
    const { rows, rowColors } = recordingShareRows(entries, opts);
    const { blob, ext } = await buildSortBlobBestEffort(rows, "تسجيل", rowColors);
    const name = recordingShareName(recordingShareTime(entries) ?? new Date(), ext);
    await shareExcelBlob(blob, name, "تسجيل", { keepName: true });
  }, []);

  // Push the given recordings onto شيت التسجيلات (field_check) — the same sheet
  // the التشييك «السجلات» tab shows and the sort reads from. Scoped to the
  // section's own recordings (manual button → manual, voice button → voice).
  async function exportToTashyeek(recs: RecordingEntry[]) {
    if (recs.length === 0) {
      alert("مفيش تسجيلات للتصدير.");
      return;
    }
    try {
      const stamp = Date.now();
      let n = 0;
      for (const r of recs) {
        const row: Record<string, string> = {};
        if (r.vehicleType) row["النوع"] = r.vehicleType;
        if (r.district) row["الحي"] = r.district;
        if (r.street) row["الشارع"] = r.street;
        if (r.notes) row["ملاحظات"] = r.notes;
        const entry: FieldCheckEntry = {
          id: `reg-${stamp}-${n++}`,
          agentId: r.agentId,
          plate: r.plate,
          row,
          method: r.isManual ? "متشيكة يدوي" : "متشيكة بالصوت",
          lat: r.lat,
          lng: r.lng,
          mapsLink: r.mapsLink ?? (r.lat && r.lng ? toMapsLink(r.lat, r.lng) : undefined),
          checkedAt: r.recordedAt,
        };
        await saveFieldCheckEntry(entry);
      }
      // ☁️ على السيرفر على طول (المالك ١٣ أكتوبر ٢٠٢٦: «ترفع للسيرفر علي طول اي حاجه تتصدر»)
      void import("@/lib/syncFieldCheck").then((m) => m.scheduleFieldChecksUpload()).catch(() => {});
      alert(`✅ تم تصدير ${n} لوحة لشيت التسجيلات.\nهتلاقيهم في تبويب «السجلات» بصفحة التشييك، والفرز هيطابقهم تلقائياً.`);
    } catch (err: any) {
      alert(`تعذّر التصدير للتشييك: ${err?.message ?? err}`);
    }
  }

  function dupClass(plate: string): string {
    if (duplicates.has(plate.replace(/\s/g, "").toLowerCase())) {
      return "border-alert bg-alert/10";
    }
    return "border-border bg-surface";
  }

  const pendingCount = recordings.filter((r) => !r.synced).length;
  const exportableCount = recordings.filter((r) => !r.plate.startsWith("📍")).length;

  // ── Render ──────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-4">
      {/* Match modal */}
      {matchedPlates.length > 0 && (
        <MatchModal matches={matchedPlates} onClose={() => setMatchedPlates([])} />
      )}

      {/* Header bar */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black text-ink">التسجيل</h1>
          {!agentView && <p className="text-xs text-muted">{recordings.length} سجل</p>}
        </div>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          {isOnline ? (
            <span className="flex items-center gap-1 text-xs text-primary">
              <Wifi size={13} /> متصل
            </span>
          ) : (
            <span className="flex items-center gap-1 text-xs text-alert">
              <WifiOff size={13} /> غير متصل
            </span>
          )}
          {!agentView && pendingCount > 0 && (
            <button
              onClick={handleSync}
              className="flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2 py-1 text-xs text-primary"
            >
              <RefreshCw size={11} />
              {pendingCount} معلّق
            </button>
          )}
        </div>
      </div>

      {/* 👁️ «زي المندوب» — الشريط ده للسوبر أدمن بس (المندوب مابيشوفوش)، ومقفول وفيه تسجيل/تفريغ شغّال */}
      {superOk && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800" data-testid="mj-agent-preview" dir="rtl">
          <span>
            {asAgent
              ? "👁️ بتشوف «التسجيل» زي المندوب بالظبط — الشريط ده ليك انت بس"
              : "👁️ عايز تشوف «التسجيل» زي ما المندوب هيشوفه؟"}
          </span>
          <button
            type="button"
            onClick={() => setAgentPreview(!agentPreview)}
            disabled={isRecording || isTranscribing || reAnalyzing || mjBusy}
            className="shrink-0 rounded-lg border border-amber-400 bg-white px-2 py-1 disabled:opacity-50"
          >
            {asAgent ? "رجّع أدواتي" : "زي المندوب"}
          </button>
        </div>
      )}

      {/* 🧮 «المجمّع» / «التسجيل القديم» — للسوبر أدمن بس، ومقفول وفيه تسجيل شغّال في القديم
          (الميك والتفريغ بتوعه مايفضلوش شغّالين ورا الشاشة). */}
      {superOk && !asAgent && (
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1" data-testid="reg-mode-switch" dir="rtl">
          {([["mujammaa", "🧮 المجمّع"], ["classic", "التسجيل القديم"]] as const).map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => setRegMode(m)}
              disabled={isRecording || isTranscribing || reAnalyzing || mjBusy}
              className={`rounded-lg px-3 py-2 text-sm font-bold transition disabled:opacity-50 ${
                regMode === m ? "bg-primary text-white" : "text-muted hover:bg-surface-2"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {(superOk || mjAgentOk) && mjShown && (
        <SharedCheckFileBox plateCount={mjCheckInfo?.plates ?? null} extraFiles={Math.max(0, (mjCheckInfo?.files ?? 0) - 1)} />
      )}

      {(superOk || mjAgentOk) && mjOpened && (
        <div hidden={!mjShown}>
          <MujammaaSection
            agentName={recorderName.trim() || agentEmail || agentId || ""}
            onBusyChange={setMjBusy}
            visible={mjShown}
            advanced={superOk && !asAgent}
            onExportToRecords={exportMujammaa}
            // 📤 «مشاركة التسجيل» (٢ ديسمبر ٢٠٢٦) — السوبر أدمن الأول (حتى في «زي المندوب»)، والمناديب لما المالك يفتحه
            onShareSheet={superOk || MJ_SHARE_FOR_DELEGATES ? shareMujammaa : undefined}
            hideCheckBox
            onCheckInfo={setMjCheckInfo}
            // ⏸️ «وقف مؤقت» — السوبر أدمن الأول (حتى في «زي المندوب»)، والمناديب لما المالك يفتحه
            canPause={superOk || MJ_PAUSE_FOR_DELEGATES}
            // 🎧 «مشاركة» صوت كل مقطع على واتساب (١١ ديسمبر) — السوبر أدمن الأول (حتى في «زي المندوب»)
            canShareClip={superOk || MJ_CLIP_SHARE_FOR_DELEGATES}
            // 🛣️ مربع «اسم الشارع» (٣١ أكتوبر) — السوبر أدمن الأول (حتى في «زي المندوب»)
            streetBox={superOk || MJ_STREET_FOR_DELEGATES}
            // 🎙️ يكمّل والمندوب في واتساب/الخريطة (أندرويد 1.8) — السوبر أدمن الأول (`BG_RECORDING_FOR_ALL`)
            bgAllowed={superOk}
            bgEmail={agentEmail}
          />
        </div>
      )}

      {/*
        📴 الفحص ماوصلش (من غير نت أول مرة) ⇒ رسالة بس — «التسجيل القديم» للسوبر أدمن بس (المتأكد أو
        المحفوظ على الجهاز)، ماينفعش يظهر لمندوب وبعدين يختفي وهو بيسجّل فيه.
      */}
      {superChecked && !superOk && !mjAgentOk && cachedAccess !== "super" && (
        <p className="rounded-xl border border-border bg-surface px-4 py-6 text-center text-sm text-muted">
          مش قادرين نتأكد من حسابك دلوقتي — اتأكد إن النت شغّال وافتح الصفحة تاني.
        </p>
      )}

      {superChecked && !mjShown && !mjAgentOk && (superOk || cachedAccess === "super") && (<>
      {/* ملف التشييك المشترك (local:check) — يُقرأ عند التحميل للمقارنة فقط.
          الرفع/التغيير/الحذف من صفحة «تشييك» — مفيش مربع رفع هنا. */}


      {/* زر «زامن دلوقتي» اتنقل لصفحة التشييك (مزامنة السجلات تدريجياً). التسجيلات
          الصوتية بتتزامن تلقائياً + بتتصدّر للتشييك فتترفع من هناك. */}

      {/* Session fields: recorder name / district / excel export name */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <label className="text-xs font-bold text-muted" dir="rtl">اسم المسجّل</label>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={recorderName}
              onChange={(e) => handleRecorderNameChange(e.target.value)}
              placeholder="اسمك"
              className="min-w-0 flex-1 rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-ink placeholder:text-muted focus:outline-none focus:border-primary"
              dir="rtl"
            />
            <button
              type="button"
              onClick={clearRecorderName}
              aria-label="مسح اسم المسجّل"
              className="shrink-0 rounded-lg border border-border bg-surface-2 p-2 text-muted transition hover:border-danger hover:text-danger"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-bold text-muted" dir="rtl">الحي</label>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={manualDistrict}
              onChange={(e) => handleDistrictChange(e.target.value)}
              placeholder="اسم الحي (اختياري)"
              className="min-w-0 flex-1 rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-ink placeholder:text-muted focus:outline-none focus:border-primary"
              dir="rtl"
            />
            <button
              type="button"
              onClick={clearDistrict}
              aria-label="مسح الحي"
              className="shrink-0 rounded-lg border border-border bg-surface-2 p-2 text-muted transition hover:border-danger hover:text-danger"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-bold text-muted" dir="rtl">اسم ملف الإكسيل</label>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={excelName}
              onChange={(e) => handleExcelNameChange(e.target.value)}
              placeholder={defaultExcelName()}
              className="min-w-0 flex-1 rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-ink placeholder:text-muted focus:outline-none focus:border-primary"
              dir="rtl"
            />
            <button
              type="button"
              onClick={clearExcelName}
              aria-label="مسح اسم ملف الإكسيل"
              className="shrink-0 rounded-lg border border-border bg-surface-2 p-2 text-muted transition hover:border-danger hover:text-danger"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Main record button */}
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-surface py-6">
        {!groqApiKey.trim() && !hasDgKey && !hasSmKey ? (
          // إجبار: مايقدرش يسجّل صوت من غير مفتاح خاص بيه.
          // ملاحظة: محركات Groq Whisper و ElevenLabs بتحتاج مفتاح Groq (للتسجيل + الترتيب) —
          // فمفتاح ElevenLabs لوحده مايكفيش للتسجيل، ومنشغّلش المحرك المحلي بالغلط.
          <div className="flex w-full flex-col items-center gap-3 px-4">
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-surface-2 opacity-60">
              <Mic size={36} className="text-muted" />
            </div>
            <div className="flex items-start gap-2 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5 text-center text-sm text-danger">
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              <span dir="rtl">لازم تدخل <b>مفتاح خاص بيك</b> عشان تسجّل بالصوت — <b>Deepgram</b> (الأدق، من صفحة المفاتيح)، أو <b>مفتاح Groq</b> (من القائمة ← «مفتاح Groq» — بيشغّل كمان Groq Whisper و ElevenLabs). منعتمدش كلنا على مفتاح واحد.</span>
            </div>
            <Link href="/keys/deepgram"
              className="flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-night transition active:scale-95">
              <KeyRound size={16} /> أدخل مفتاح Deepgram
            </Link>
          </div>
        ) : (
          <>
            {/* وضع التفريغ — يختار المندوب: لحظي ولا تسجيل ثم تحليل */}
            <div className="flex w-full max-w-xs flex-col items-center gap-1">
              <div className="flex w-full gap-1 rounded-xl border border-border bg-surface-2 p-1" dir="rtl">
                <button type="button" onClick={() => changeAnalysisMode("live")}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition ${analysisMode === "live" ? "bg-primary text-night" : "text-muted"}`}>
                  لحظي
                </button>
                <button type="button" onClick={() => changeAnalysisMode("afterRecord")}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition ${analysisMode === "afterRecord" ? "bg-primary text-night" : "text-muted"}`}>
                  تسجيل ثم تحليل
                </button>
              </div>
              <p className="text-center text-[10px] text-muted" dir="rtl">
                {analysisMode === "live" ? "يفرّغ وإنت بتتكلم ويحفظ فوراً" : "سجّل بس — التحليل الذكي هيشتغل تلقائي بعد ما توقف"}
              </p>
            </div>

            {/* منظّم الإيقاع — اهتزاز + وميض بين اللوحات (بدون صوت، مايأثّرش على التفريغ) */}
            <div className="flex w-full max-w-xs flex-col items-center gap-1">
              <div className="flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-surface-2 px-3 py-2" dir="rtl">
                <span className="text-xs font-bold text-ink">منظّم الإيقاع (اهتزاز)</span>
                <button type="button" onClick={() => savePacer(!pacerOn, pacerSec)}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${pacerOn ? "bg-primary text-night" : "border border-border text-muted"}`}>
                  {pacerOn ? "شغّال" : "مطفي"}
                </button>
              </div>
              {pacerOn && (
                <div className="flex items-center gap-1" dir="rtl">
                  <span className="text-[10px] text-muted">نبضة كل:</span>
                  {[2, 3, 4, 5].map((s) => (
                    <button key={s} type="button" onClick={() => savePacer(true, s)}
                      className={`rounded-lg px-2 py-0.5 text-[11px] font-bold transition ${pacerSec === s ? "bg-primary text-night" : "border border-border text-muted"}`}>
                      {s}ث
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              onClick={() => isRecording ? stopRecording() : startRecording()}
              disabled={isTranscribing}
              className={`relative flex h-24 w-24 items-center justify-center rounded-full transition-all duration-150 select-none
                ${isRecording
                  ? "bg-danger shadow-[0_0_32px_rgba(239,68,68,0.6)] scale-110"
                  : isTranscribing
                  ? "bg-surface-2 cursor-wait"
                  : "bg-brand shadow-brand-glow active:scale-95"
                }`}
            >
              {isRecording ? (
                <MicOff size={36} className="text-white" />
              ) : isTranscribing ? (
                <RefreshCw size={32} className="animate-spin text-muted" />
              ) : (
                <Mic size={36} className="text-night" />
              )}
              {isRecording && (
                <span className="absolute top-1 right-1 h-3 w-3 rounded-full bg-danger animate-pulse" />
              )}
            </button>

            {/* نبضة منظّم الإيقاع — "قول اللوحة دلوقتي" (اهتزاز + وميض، بدون صوت) */}
            {isRecording && pacerOn && (
              <div className={`rounded-full px-5 py-2 text-sm font-black transition-all duration-150 ${pacerPulse ? "scale-110 bg-brand text-night shadow-brand-glow" : "bg-surface-2 text-muted"}`} dir="rtl">
                {pacerPulse ? "🔵 قول اللوحة" : "…"}
              </div>
            )}

            {/* مؤشّر مستوى الصوت — اسم أداة التفريغ متخفي (بناءً على طلب العميل) */}
            {isRecording && regEngine === "deepgram" && (
              <div className="flex w-44 items-center gap-2">
                <span className={`shrink-0 text-[10px] font-bold ${regMicActive ? "text-brand" : "text-muted"}`}>
                  {regMicActive ? "بيسمعك" : "الصوت"}
                </span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full bg-brand transition-[width] duration-100"
                    style={{ width: `${Math.round(regLevel * 100)}%` }} />
                </div>
              </div>
            )}

            {/* النص اللحظي اتشال — بقى مؤشّر مستوى الصوت فوق بس (أنضف وأقل تشويش للمندوب) */}

            <p className="text-sm text-muted">
              {isRecording
                ? "جارٍ التسجيل... اضغط مرة ثانية للإيقاف"
                : isTranscribing
                ? "جارٍ معالجة الصوت..."
                : "اضغط للتسجيل"}
            </p>
          </>
        )}

        {recordingError && (
          <div className="flex items-center gap-2 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
            <AlertCircle size={15} />
            {recordingError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            onClick={handlePin}
            className="flex items-center gap-2 rounded-full border border-border bg-surface-2 px-5 py-2.5 text-sm font-medium text-ink transition hover:border-primary hover:text-primary"
          >
            <MapPin size={16} />
            دبوس يدوي
            {pinCount > 0 && (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-xs font-bold text-night">
                {pinCount}
              </span>
            )}
          </button>

          {groqApiKey.trim() && (
            <>
              <input
                ref={audioFileInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = ""; // allow re-selecting the same file later
                  if (file) handleUploadAudioFile(file);
                }}
              />
              <button
                onClick={() => audioFileInputRef.current?.click()}
                disabled={isRecording || isTranscribing}
                className="flex items-center gap-2 rounded-full border border-border bg-surface-2 px-5 py-2.5 text-sm font-medium text-ink transition hover:border-primary hover:text-primary disabled:opacity-40"
              >
                <Upload size={16} />
                رفع مقطع صوتي
              </button>
            </>
          )}
        </div>
      </div>

      {/* ── جاهز للتفريغ: النص الخام + زر يحفظ اللوحات فورًا (بدون مراجعة إجبارية) ── */}
      {pendingTranscript.trim() && (
        <div className="rounded-2xl border border-border bg-surface px-4 py-4">
          <p className="mb-2 text-sm font-bold text-ink" dir="rtl">جاهز للتفريغ</p>
          <p className="mb-3 text-sm text-muted" dir="rtl">{pendingTranscript}</p>
          <div className="flex gap-2">
            <button
              onClick={handleTranscribeAndSave}
              disabled={isTranscribing}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand py-3 text-sm font-bold text-night transition hover:bg-brand/90 disabled:opacity-40"
            >
              <Check size={16} /> فرّغ واحفظ اللوحات
            </button>
            <button
              onClick={discardPendingTranscript}
              disabled={isTranscribing}
              title="تجاهل هذا التسجيل — لو مفيش فيه لوحة أصلاً"
              className="flex items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm font-bold text-muted transition hover:border-danger hover:text-danger disabled:opacity-40"
            >
              <X size={16} /> تجاهل
            </button>
          </div>
          <p className="mt-2 text-[11px] text-muted" dir="rtl">
            هتتحفظ فورًا بأفضل تخمين — لو حرف غلط، اضغط عليه في الجدول تحت وصحّحه في أي وقت. لو التسجيل مفهوش لوحة أصلاً، دوس "تجاهل".
          </p>
        </div>
      )}

      {/* ── جدول التسجيلات الصوتية ── */}
      {(() => {
        const voiceRecs = recordings.filter((r) => !r.isManual);
        // نعرض الجزء كمان لو فيه نتيجة/خطأ تحليل ذكي (عشان مسار «سجّل ثم حلّل»
        // اللي مفيش قبله تسجيلات محفوظة — النتيجة/النص كانت بتتخفى قبل كده).
        if (voiceRecs.length === 0 && !isTranscribing && !reResult && !reError) return null;
        return (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2" dir="rtl">
              <p className="text-sm font-bold text-ink">التسجيلات الصوتية ({voiceRecs.length})</p>
              <button onClick={() => runReanalyze()} disabled={reAnalyzing}
                className="flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary/20 disabled:opacity-50">
                {reAnalyzing ? <RefreshCw size={13} className="animate-spin" /> : <span>🧠</span>}
                {reAnalyzing ? "قيد التحليل الذكي..." : "تحليل ذكي (أدق)"}
              </button>
            </div>
            {reError && <p className="text-xs text-danger" dir="rtl">{reError}</p>}
            {reResult && (
              <div className="flex flex-col gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3" dir="rtl">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-ink">
                    نتيجة التحليل الذكي — {reResult.rows.length} لوحة{" "}
                    <span className="font-normal text-muted">(محرك: {reResult.engineUsed})</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <ZoomControl zoom={reZoom} setZoom={setReZoom} />
                    <button onClick={() => setReResult(null)} className="px-1 text-sm text-muted hover:text-danger">✕</button>
                  </div>
                </div>
                {reResult.rows.length > 0 ? (
                  <>
                    <div ref={rePinchRef} className="overflow-auto rounded-lg border border-border" style={{ maxHeight: "40vh", touchAction: "pan-x pan-y" }}>
                      <table className="w-full border-collapse" style={{ direction: "rtl", fontSize: `${zoomFontPx(reZoom)}px` }}>
                        <thead className="sticky top-0 bg-surface-2 text-muted">
                          <tr>
                            <th className="border-b border-l border-border px-2 py-1.5 text-right">رقم اللوحة</th>
                            <th className="border-b border-l border-border px-2 py-1.5 text-right">النوع</th>
                            <th className="border-b border-border px-2 py-1.5 text-right">ملاحظات</th>
                          </tr>
                        </thead>
                        <tbody>
                          {reResult.rows.map((row, i) => (
                            <tr key={i} className={i % 2 ? "bg-surface-2/40" : "bg-surface"}>
                              <td className="border-b border-l border-border px-2 py-1.5 font-bold text-ink whitespace-nowrap">
                                {row.plate}
                                {row.needsReview && <span className="mr-1 rounded bg-alert/20 px-1 text-[9px] font-bold text-alert">راجع</span>}
                              </td>
                              <td className="border-b border-l border-border px-2 py-1.5 text-ink">{row.vehicleType || "—"}</td>
                              <td className="border-b border-border px-2 py-1.5 text-ink">{row.notes || "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <button onClick={saveReanalyzed}
                      className="rounded-lg bg-primary py-2 text-sm font-bold text-night transition hover:bg-primary/90">
                      أضِف الـ {reResult.rows.length} صف للتسجيلات
                    </button>
                  </>
                ) : (
                  <p className="text-xs text-muted">مطلعش لوحات من التحليل — جرّب محرك تاني، أو تأكد إن التسجيل فيه كلام واضح.</p>
                )}
              </div>
            )}
            {isTranscribing && (
              <div className="flex items-center gap-3 rounded-xl border border-brand/30 bg-brand/5 px-4 py-3" dir="rtl">
                <RefreshCw size={15} className="animate-spin shrink-0 text-brand" />
                <span className="text-sm text-brand">جارٍ معالجة اللوحة...</span>
              </div>
            )}
            {voiceRecs.length > 0 && (
              <RecordingsTable
                recordings={voiceRecs}
                onDelete={handleDelete}
                onDeleteMany={async (ids) => { for (const id of ids) await handleDelete(id); }}
                onUpdatePlate={handlePlateEdit}
              onUpdateField={handleFieldEdit}
                onPlayAudio={togglePlay}
                onShareAudio={shareAudio}
                playingId={playingId}
                checkPlates={checkPlates}
              />
            )}
            {voiceRecs.length > 0 && (
              <button
                onClick={async () => {
                  if (!window.confirm(`متأكد إنك عايز تمسح كل الـ ${voiceRecs.length} نتيجة؟ مش هترجع تاني.`)) return;
                  await handleDeleteMany(voiceRecs.map((r) => r.localId));
                }}
                className="flex items-center justify-center gap-2 rounded-xl border border-danger bg-danger/10 py-2.5 text-sm font-bold text-danger transition active:scale-95 hover:bg-danger/20">
                <Trash2 size={15} /> مسح الكل
              </button>
            )}
          </div>
        );
      })()}

      {/* ── أزرار Excel والمشاركة (صوتي فقط) ── */}
      {(() => {
        const voiceOnly = recordings.filter((r) => !r.isManual && !r.plate.startsWith("📍"));
        if (voiceOnly.length === 0) return null;
        return (
          <div className="flex flex-col gap-2">
            <div className="flex gap-2">
              <button
                onClick={() => handleShareExcelFor(voiceOnly)}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-night transition hover:bg-primary/90"
              >
                <Share2 size={16} /> مشاركة Excel
              </button>
              <OpenDownloadButton
                build={() => buildExportFile(voiceOnly)}
                label="فتح في Excel"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 py-3 text-sm font-bold text-ink transition hover:border-primary hover:text-primary"
              />
            </div>
            <button
              onClick={() => exportToTashyeek(voiceOnly)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-primary bg-primary/10 py-3 text-sm font-bold text-primary transition hover:bg-primary/20"
            >
              <Download size={16} /> تصدير للتشييك
            </button>
          </div>
        );
      })()}

      {/* Debug Panel */}
      <div className="rounded-xl border border-border bg-surface">
        <button
          onClick={() => setDebugVisible((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3 text-xs font-bold text-muted hover:text-ink transition"
        >
          <span>🛠 Debug Panel (تشخيص التفريغ الصوتي)</span>
          <span>{debugVisible ? "▲ إخفاء" : "▼ إظهار"}</span>
        </button>
        {debugVisible && (
          <div className="border-t border-border px-4 pb-4 pt-3 flex flex-col gap-3" dir="rtl">
            <div>
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted">0 — SR Status (حالة التعرف الصوتي)</p>
              <pre className={`whitespace-pre-wrap break-all rounded-lg px-3 py-2 text-xs font-mono ${
                debugStatus.startsWith("✅") || debugStatus.startsWith("🔄") ? "bg-primary/10 text-primary" :
                debugStatus.startsWith("❌") ? "bg-danger/10 text-danger" : "bg-surface-2 text-muted"
              }`}>
                {debugStatus || "(لم يبدأ بعد)"}
              </pre>
            </div>
            <div>
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted">1 — Raw Transcript (النص الخام)</p>
              <pre className="whitespace-pre-wrap break-all rounded-lg bg-surface-2 px-3 py-2 text-xs text-ink font-mono">
                {debugRaw || "(لم يبدأ التسجيل بعد)"}
              </pre>
            </div>
            <div>
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted">2 — Original Transcript (النص الأصلي من SR)</p>
              <pre className="whitespace-pre-wrap break-all rounded-lg bg-surface-2 px-3 py-2 text-xs text-ink font-mono" dir="rtl">
                {debugFinal || "(لم ينته التسجيل بعد)"}
              </pre>
            </div>
            <div>
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted">3 — Normalized Transcript (بعد التطبيع)</p>
              <pre className="whitespace-pre-wrap break-all rounded-lg bg-primary/5 border border-primary/20 px-3 py-2 text-xs text-ink font-mono" dir="rtl">
                {debugNormalized || "(لم يُطبَّع بعد)"}
              </pre>
            </div>
            <div>
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted">4 — Plate Parsing Result (رقم اللوحة)</p>
              <pre className={`whitespace-pre-wrap break-all rounded-lg px-3 py-2 text-xs font-mono ${
                debugPlate && !debugPlate.startsWith("(") ? "bg-primary/10 text-primary font-bold" : "bg-surface-2 text-alert"
              }`}>
                {debugPlate || "(لم يُنفَّذ بعد)"}
              </pre>
            </div>
            <div>
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted">5 — Vehicle Type Result (نوع السيارة)</p>
              <pre className={`whitespace-pre-wrap break-all rounded-lg px-3 py-2 text-xs font-mono ${
                debugVehicle && !debugVehicle.startsWith("(") ? "bg-primary/10 text-primary" : "bg-surface-2 text-muted"
              }`}>
                {debugVehicle || "(لم يُنفَّذ بعد)"}
              </pre>
            </div>
            <div>
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted">6 — Notes Result (الملاحظات المتبقية)</p>
              <pre className="whitespace-pre-wrap break-all rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted font-mono">
                {debugNotes || "(لم يُنفَّذ بعد)"}
              </pre>
            </div>
          </div>
        )}
      </div>

      {/* نافذة «اللوحات المطلوبة» المشتركة اتشالت — اللوحة المطلوبة بتفضل في
          نافذة مصدرها (صوتي/يدوي) متعلّم عليها بالأخضر + شارة «مطلوبة». */}

      {/* الإدخال اليدوي للوحة اتشال من هنا — بقى مكرر مع «يدوي» في صفحة التشييك
          (نفس الوظيفة: كتابة لوحة تتشيّك وتروح للسجلات). المندوب يستخدم تشييك. */}

      {/* ── جدول الإدخال اليدوي (يعرض أي إدخالات يدوية قديمة موجودة) ── */}
      {(() => {
        const manualRecs = recordings.filter((r) => r.isManual);
        return manualRecs.length > 0 ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-bold text-ink">الإدخال اليدوي</p>
            <RecordingsTable
              recordings={manualRecs}
              onDelete={handleDelete}
              onDeleteMany={async (ids) => { for (const id of ids) await handleDelete(id); }}
              onUpdatePlate={handlePlateEdit}
              onUpdateField={handleFieldEdit}
              checkPlates={checkPlates}
            />
            <div className="flex gap-2">
              <button onClick={() => handleShareExcelFor(manualRecs)}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-night transition hover:bg-primary/90">
                <Share2 size={16} /> مشاركة Excel
              </button>
              <OpenDownloadButton
                build={() => buildExportFile(manualRecs)}
                label="فتح في Excel"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 py-3 text-sm font-bold text-ink transition hover:border-primary hover:text-primary"
              />
            </div>
            <button
              onClick={() => exportToTashyeek(manualRecs)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-primary bg-primary/10 py-3 text-sm font-bold text-primary transition hover:bg-primary/20"
            >
              <Download size={16} /> تصدير للتشييك
            </button>
          </div>
        ) : null;
      })()}

      {recordings.length === 0 && !isTranscribing && (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <Mic size={32} className="text-muted/40" />
          <p className="text-sm text-muted">
            لا توجد سجلات بعد.
            <br />
            اضغط على الزر واتكلم لتسجيل لوحة.
          </p>
        </div>
      )}
      </>)}

      {/* PIN gate for the Groq key — reveal/clear both need it; a key saved
          with no PIN yet (mid-setup app close) forces setup again on load. */}
      {pinPrompt && !agentView && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" dir="rtl">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-5">
            {pinPrompt.mode === "setup" && (
              <>
                <p className="mb-1 text-sm font-bold text-ink">
                  {groqPinHash ? "رقم سري جديد لمفتاح Groq" : "أنشئ رقم سري لحماية مفتاح Groq"}
                </p>
                <p className="mb-3 text-xs text-muted">
                  هتحتاج الرقم ده كل مرة تحب تشوف المفتاح أو تمسحه — عشان محدش يقدر يشوفه أو يحذفه غيرك لو حد ثاني ماسك الموبايل.
                </p>
                <div className="mb-2 flex items-center gap-1.5">
                  <input
                    type={showPinInput ? "text" : "password"}
                    inputMode="numeric"
                    maxLength={6}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ""))}
                    placeholder="رقم سري (4-6 أرقام)"
                    autoFocus
                    className="min-w-0 flex-1 rounded-xl border border-border bg-surface-2 px-3 py-2 text-center text-lg tracking-widest text-ink focus:outline-none focus:border-primary"
                    dir="ltr"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPinInput((v) => !v)}
                    aria-label={showPinInput ? "إخفاء الرقم" : "إظهار الرقم"}
                    className="shrink-0 rounded-lg border border-border bg-surface-2 p-2 text-muted transition hover:border-primary hover:text-primary"
                  >
                    {showPinInput ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                <input
                  type={showPinInput ? "text" : "password"}
                  inputMode="numeric"
                  maxLength={6}
                  value={pinConfirmInput}
                  onChange={(e) => setPinConfirmInput(e.target.value.replace(/\D/g, ""))}
                  placeholder="أعد كتابة الرقم"
                  className="mb-3 w-full rounded-xl border border-border bg-surface-2 px-3 py-2 text-center text-lg tracking-widest text-ink focus:outline-none focus:border-primary"
                  dir="ltr"
                  onKeyDown={(e) => { if (e.key === "Enter") submitPinSetup(); }}
                />
                {pinFlowError && <p className="mb-2 text-xs text-danger">{pinFlowError}</p>}
                <div className="flex gap-2">
                  <button onClick={submitPinSetup} className="flex-1 rounded-xl bg-brand py-2.5 text-sm font-bold text-night transition hover:bg-brand/90">
                    حفظ الرقم السري
                  </button>
                  <button onClick={cancelPinPrompt} className="rounded-xl border border-border px-4 py-2.5 text-sm text-muted transition hover:text-ink">
                    لاحقاً
                  </button>
                </div>
              </>
            )}

            {pinPrompt.mode === "verify" && (
              <>
                <p className="mb-3 text-sm font-bold text-ink">أدخل الرقم السري</p>
                <div className="mb-2 flex items-center gap-1.5">
                  <input
                    type={showPinInput ? "text" : "password"}
                    inputMode="numeric"
                    maxLength={6}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ""))}
                    placeholder="الرقم السري"
                    autoFocus
                    className="min-w-0 flex-1 rounded-xl border border-border bg-surface-2 px-3 py-2 text-center text-lg tracking-widest text-ink focus:outline-none focus:border-primary"
                    dir="ltr"
                    onKeyDown={(e) => { if (e.key === "Enter") submitPinVerify(); }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPinInput((v) => !v)}
                    aria-label={showPinInput ? "إخفاء الرقم" : "إظهار الرقم"}
                    className="shrink-0 rounded-lg border border-border bg-surface-2 p-2 text-muted transition hover:border-primary hover:text-primary"
                  >
                    {showPinInput ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                {pinFlowError && <p className="mb-2 text-xs text-danger">{pinFlowError}</p>}
                <div className="flex gap-2">
                  <button onClick={submitPinVerify} className="flex-1 rounded-xl bg-brand py-2.5 text-sm font-bold text-night transition hover:bg-brand/90">
                    تأكيد
                  </button>
                  <button onClick={cancelPinPrompt} className="rounded-xl border border-border px-4 py-2.5 text-sm text-muted transition hover:text-ink">
                    إلغاء
                  </button>
                </div>
                <button
                  onClick={() => { setPinFlowError(null); setPinInput(""); setShowPinInput(false); setPinPrompt((prev) => prev && { ...prev, mode: "forgot" }); }}
                  className="mt-3 w-full text-center text-xs text-primary underline"
                >
                  نسيت الرقم السري؟
                </button>
              </>
            )}

            {pinPrompt.mode === "forgot" && (
              <>
                <p className="mb-1 text-sm font-bold text-ink">تأكيد الهوية</p>
                <p className="mb-3 text-xs text-muted">
                  أدخل كلمة سر حسابك (نفس اللي بتسجّل بيها دخول) عشان تقدر تعمل رقم سري جديد.
                </p>
                <div className="mb-2 flex items-center gap-1.5">
                  <input
                    type={showPinInput ? "text" : "password"}
                    value={forgotPasswordInput}
                    onChange={(e) => setForgotPasswordInput(e.target.value)}
                    placeholder="كلمة سر الحساب"
                    autoFocus
                    className="min-w-0 flex-1 rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-ink focus:outline-none focus:border-primary"
                    dir="ltr"
                    onKeyDown={(e) => { if (e.key === "Enter") submitForgotPassword(); }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPinInput((v) => !v)}
                    aria-label={showPinInput ? "إخفاء كلمة السر" : "إظهار كلمة السر"}
                    className="shrink-0 rounded-lg border border-border bg-surface-2 p-2 text-muted transition hover:border-primary hover:text-primary"
                  >
                    {showPinInput ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                {pinFlowError && <p className="mb-2 text-xs text-danger">{pinFlowError}</p>}
                <div className="flex gap-2">
                  <button
                    onClick={submitForgotPassword}
                    disabled={pinFlowBusy}
                    className="flex-1 rounded-xl bg-brand py-2.5 text-sm font-bold text-night transition hover:bg-brand/90 disabled:opacity-50"
                  >
                    {pinFlowBusy ? "جارٍ التحقق..." : "تأكيد"}
                  </button>
                  <button onClick={cancelPinPrompt} className="rounded-xl border border-border px-4 py-2.5 text-sm text-muted transition hover:text-ink">
                    إلغاء
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
