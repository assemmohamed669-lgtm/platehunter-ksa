/**
 * ══════════════════════════════════════════════════════════════════════
 *  📤 «مشاركة التشييك» — محمد عفيفي بس، للي هو يختارهم (المالك ١٩ ديسمبر ٢٠٢٦)
 * ══════════════════════════════════════════════════════════════════════
 * المالك: «عند الادمن محمد عفيفي فقط يبقي فيه ميزة عندة انه يقدر يشارك شيت التشييك اللي بيرفعه عندو في صفحه التسييك
 * او فويس برو … ويختار من قايمه المستركين مين اللي لما يختار اسمه يظهر عندة التشييك دة ولما يرفع كذا ملف تشييك يظهر
 * عند الناس اللي هو اختارها دي وكنهم هما اللي رافعين الملفات دي».
 * قراراته: **«ملف المندوب يكسب»** (رافع ملف بنفسه ⇒ ملف عفيفي مابينزلش لحد ما يمسح بتاعه) · اتشال من القايمة / عفيفي
 * مسح ⇒ اللي نزل **«تفضل عنده»** · القايمة = **كل المشتركين** · عفيفي يشوف ✓/✗ قدام كل اسم.
 *
 *  · الملفات بتتحط في **نفس خانات المندوب** (`check` + `check-2`…) ومتعلّم عليها `source: "app"` ⇒ التشييك وVoice
 *    PRO والفرز والمطلوب بيشتغلوا عليها زي ما هي من غير ولا سطر زيادة.
 *  · السيرفر (`docs/sql/check-share.sql` فوق `app-check.sql`): `app_check_set` صف واحد (النسخة + الملفات + **القايمة**)
 *    بيتقري للي في القايمة بس (RLS) + مخزن `app-check` + `app_check_status` (✓/✗) + إشعار فوري أول ما عفيفي يرفع/يختار.
 *  · المزامنة **عمرها ما بتمسح** ملف عند حد — ولا عند اللي اتشال من القايمة، ولا ملفات أكتوبر القديمة (`source: "app"`)
 *    عند اللي مش في القايمة. بتنزّل بس.
 *  · المندوب مسح ملف من ملفات عفيفي بإيده ⇒ نفس النسخة مابترجعش (`dismissed`) — الرفع الجاي بس.
 *
 * التاريخ: كانت «تشييك البرنامج» لكل الناس (٢٥ أكتوبر) واتقفلت ٢٦ أكتوبر (#512): «فيه ناس اشتكت». الفرق دلوقتي: للي عفيفي
 * بيختارهم بس، وملف المندوب بيكسب (مش «آخر رفع يكسب»)، ومافيش مسح.
 */
import type { UploadedFileRecord } from "./idb";
import { bankPlateToArabic, detectPlateColumn, normalizePlate } from "./plateParser";

/** 🟢 مفتوحة لعفيفي (المالك ١٩ ديسمبر ٢٠٢٦). القفل = false (محدش بيرفع ولا بيستقبل، واللي نزل بيفضل). */
export const CHECK_SHARE_ENABLED = true;
let enabledForTest: boolean | null = null;
const featureOn = (): boolean => enabledForTest ?? CHECK_SHARE_ENABLED;
/** 🧪 الاختبارات بس (null = الحقيقي). */
export function __setAppCheckEnabledForTest(on: boolean | null): void { enabledForTest = on; }

/** مافيش «لكل الناس» تاني ⇒ ملف المجموعة القديم (`lib/teamCheck.ts`) شغّال زي ما هو عند المسئولين. */
export function appCheckForAllActive(): boolean { return false; }

export const APP_SOURCE = "app";
/** اللي بيشارك: **محمد عفيفي بس** (المالك: «عند الادمن محمد عفيفي فقط») — والسيرفر بيتأكد بنفس الرقم. */
export const APP_CHECK_PUBLISHER_IDS: readonly string[] = ["5659243d-8298-4e6d-88ef-42571491d162"];
export const APP_CHECK_PUBLISHER_NAME = "محمد عفيفي";
const BUCKET = "app-check";
const MAX_SLOTS = 100;
const REPORT_EVERY_MS = 6 * 3_600_000;
const VIS_RESYNC_MS = 30_000;
const DISMISS_KEY = "ph:checkShare:dismissed:";

export interface AppCheckFile { slot: string; path: string; fileName: string; rows?: number; plates?: number }
export interface AppCheckSet { version: string; updatedAt: string; files: AppCheckFile[]; recipients: string[] }
export interface LocalCheckMeta { slot: string; source?: string; appVersion?: string; uploadedAt?: string }
export type AppCheckMode = "app" | "own" | "none";
export type AppCheckAction = "none" | "apply";
export type AppCheckPublishResult = null | { ok: true; files: number; recipients: number } | { ok: false; error: string };

// ── القواعد (نقية) ──────────────────────────────────────────────────────────

/** خانات متتابعة: `check` ثم `check-2`… (القراية بتقف عند أول خانة فاضية). */
export function slotForIndex(i: number): string {
  return i === 0 ? "check" : `check-${i + 1}`;
}

export function canPublishAppCheck(p: { isSuper?: boolean; uid?: string | null }): boolean {
  // 🛑 السوبر أدمن **مابيشاركش** (درس ٢٦ أكتوبر: ملف رفعه لنفسه استبدل ملفات عفيفي عند الكل)
  return featureOn() && !!p.uid && APP_CHECK_PUBLISHER_IDS.includes(p.uid);
}

/** كارت ✓/✗: عفيفي + السوبر أدمن (بيتابع بس — مابيختارش). */
export function canSeeAppCheckReport(p: { isSuper?: boolean; uid?: string | null }): boolean {
  return featureOn() && (p.isSuper === true || canPublishAppCheck(p));
}

const isOwn = (f: LocalCheckMeta): boolean => f.source !== APP_SOURCE;

/** أي ملف رفعه بنفسه ⇒ «بتاعه» · كله من عفيفي ⇒ «app» · مفيش ⇒ none. */
export function appCheckMode(local: LocalCheckMeta[]): AppCheckMode {
  if (local.some(isOwn)) return "own";
  return local.length ? "app" : "none";
}

export function isCheckShareRecipient(set: AppCheckSet | null, uid: string | null | undefined): boolean {
  return !!set && !!uid && set.recipients.includes(uid);
}

/**
 * المزامنة تعمل إيه؟ (عمرها ما بتمسح)
 *  · مش في القايمة / عفيفي مالوش ملفات ⇒ ولا حاجة (اللي نزل بيفضل).
 *  · عنده ملف رفعه بنفسه ⇒ ولا حاجة (**ملف المندوب يكسب**).
 *  · مسح النسخة دي بإيده ⇒ ولا حاجة لحد ما عفيفي يرفع جديد.
 *  · نفس النسخة كاملة ⇒ ولا حاجة · غير كده ⇒ ينزّل.
 */
export function planCheckShareSync(
  local: LocalCheckMeta[], set: AppCheckSet | null, uid: string | null | undefined, dismissed: string | null,
): AppCheckAction {
  if (!set || !isCheckShareRecipient(set, uid) || set.files.length === 0) return "none";
  if (local.some(isOwn)) return "none";
  if (dismissed && dismissed === set.version) return "none";
  const upToDate = local.length === set.files.length && local.every((f) => f.appVersion === set.version);
  return upToDate ? "none" : "apply";
}

/** المندوب شال ملف (أو أكتر) من ملفات عفيفي بإيده ومعندوش ملف بتاعه ⇒ النسخة دي مابترجعش. مسح ملفه هو ⇒ لأ. */
export function userChangeDismisses(prev: LocalCheckMeta[] | null, now: LocalCheckMeta[]): boolean {
  if (!prev) return false;
  if (now.some(isOwn)) return false;
  const apps = (l: LocalCheckMeta[]) => l.filter((f) => !isOwn(f)).length;
  return apps(now) < apps(prev);
}

function countPlates(headers: string[], rows: Record<string, string>[]): number {
  const col = detectPlateColumn(headers, rows);
  if (!col) return 0;
  const s = new Set<string>();
  for (const r of rows) {
    const k = normalizePlate(bankPlateToArabic(String(r[col] ?? "")));
    if (k) s.add(k);
  }
  return s.size;
}

function newVersion(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const metaOf = (r: UploadedFileRecord): LocalCheckMeta => ({
  slot: r.slot, source: r.source, appVersion: r.appVersion, uploadedAt: r.uploadedAt,
});

// ── الحالة للشاشة ───────────────────────────────────────────────────────────

export interface AppCheckUiState {
  /** العلامة تظهر (عفيفي، أو واحد في القايمة) */
  enabled: boolean;
  publisher: boolean;
  /** يشوف كارت ✓/✗ (عفيفي + السوبر أدمن) */
  reporter: boolean;
  /** في قايمة عفيفي دلوقتي */
  recipient: boolean;
  /** عفيفي: كام واحد في القايمة */
  recipients: number | null;
  mode: AppCheckMode;
  files: number;
  syncing: boolean;
  lastPublish: AppCheckPublishResult;
}
const UI0: AppCheckUiState = { enabled: false, publisher: false, reporter: false, recipient: false, recipients: null, mode: "none", files: 0, syncing: false, lastPublish: null };
let ui: AppCheckUiState = UI0;
const subs = new Set<() => void>();
function setUi(patch: Partial<AppCheckUiState>): void {
  ui = { ...ui, ...patch };
  for (const cb of Array.from(subs)) { try { cb(); } catch { /* مشترك واقع */ } }
}
export function getAppCheckState(): AppCheckUiState { return ui; }
export function subscribeAppCheck(cb: () => void): () => void {
  subs.add(cb);
  return () => { subs.delete(cb); };
}

// ── الحساب ──────────────────────────────────────────────────────────────────

interface Me { uid: string; isSuper: boolean; role: string | null; email: string | null }
let meCache: { at: number; me: Me | null } | null = null;

async function myAccess(): Promise<Me | null> {
  if (meCache && Date.now() - meCache.at < 5 * 60_000) return meCache.me;
  try {
    const { currentSession } = await import("./authSession");
    const { userId } = await currentSession();
    if (!userId) return null;
    const { supabase } = await import("./supabaseClient");
    const { data } = await supabase.from("profiles").select("role, is_super, email").eq("id", userId).single();
    const p = (data ?? null) as { role?: string | null; is_super?: boolean | null; email?: string | null } | null;
    if (!p) return null;
    const me: Me = { uid: userId, isSuper: p.is_super === true, role: p.role ?? null, email: p.email ?? null };
    meCache = { at: Date.now(), me };
    return me;
  } catch {
    return null;
  }
}

/**
 * ملف المجموعة القديم (`lib/teamCheck.ts`) يسكت؟ بس عند اللي في قايمة عفيفي وشغّال على ملفاته (معندوش ملف بتاعه) —
 * عشان الاتنين مايكتبوش على نفس المربع. عنده ملف بتاعه (ولا ملف المجموعة) ⇒ زي الأول (ملفه بيكسب).
 */
export async function appCheckReceivingNow(): Promise<boolean> {
  const me = await myAccess();
  if (!me || !featureOn() || canPublishAppCheck(me)) return false;
  const { ok, set } = await fetchAppCheckSet();
  if (!ok || !set || !isCheckShareRecipient(set, me.uid) || set.files.length === 0) return false;
  const local = await listLocalCheckFiles();
  return !local.some((r) => isOwn(metaOf(r)));
}

// ── الجهاز ──────────────────────────────────────────────────────────────────

async function listLocalCheckFiles(): Promise<UploadedFileRecord[]> {
  const { getUploadedFile } = await import("./idb");
  const out: UploadedFileRecord[] = [];
  const main = await getUploadedFile("local", "check").catch(() => null);
  if (main) out.push(main);
  for (let n = 2; n < MAX_SLOTS; n++) {
    const r = await getUploadedFile("local", `check-${n}`).catch(() => null);
    if (!r) break;
    out.push(r);
  }
  return out;
}

/** بيكتب الملفات في خانات متتابعة ويشيل أي خانة قديمة زيادة. */
async function writeCheckSlots(recs: UploadedFileRecord[], old: UploadedFileRecord[]): Promise<void> {
  const { saveUploadedFile, deleteUploadedFile } = await import("./idb");
  for (let i = 0; i < recs.length; i++) {
    const slot = slotForIndex(i);
    await saveUploadedFile({ ...recs[i], key: `local:${slot}`, agentId: "local", slot });
  }
  const keep = new Set(recs.map((_, i) => slotForIndex(i)));
  for (const o of old) if (!keep.has(o.slot)) await deleteUploadedFile("local", o.slot).catch(() => {});
}

/** كل الصفحات المفتوحة تعيد قراية التشييك (الأساسي **والإضافي**). */
async function announce(): Promise<void> {
  try {
    const { notifyCheckSheetChanged } = await import("./checkSheetSync");
    notifyCheckSheetChanged();
  } catch { /* ignore */ }
  try { window.dispatchEvent(new CustomEvent("idbFileUpdated", { detail: { slot: "check", all: true } })); } catch { /* SSR */ }
}

/** آخر ملفات شفناها على الجهاز — عشان نعرف المندوب مسح ملف عفيفي ولا ملفه هو (`userChangeDismisses`). */
let lastSeen: LocalCheckMeta[] | null = null;

function getDismissed(uid: string): string | null {
  try { return localStorage.getItem(DISMISS_KEY + uid); } catch { return null; }
}
function setDismissed(uid: string, version: string): void {
  try { localStorage.setItem(DISMISS_KEY + uid, version); } catch { /* تخزين مقفول */ }
}

let lastReport: { sig: string; at: number } | null = null;
async function reportStatus(me: Me, local: UploadedFileRecord[]): Promise<void> {
  const mode = appCheckMode(local.map(metaOf));
  const version = mode === "app" ? (local[0]?.appVersion ?? null) : null;
  const sig = `${me.uid}|${mode}|${version}|${local.length}`;
  if (lastReport && lastReport.sig === sig && Date.now() - lastReport.at < REPORT_EVERY_MS) return;
  try {
    const { supabase } = await import("./supabaseClient");
    const { error } = await supabase.from("app_check_status").upsert(
      { agent_id: me.uid, mode, version, files: local.length, updated_at: new Date().toISOString() },
      { onConflict: "agent_id" },
    );
    if (!error) lastReport = { sig, at: Date.now() };
  } catch { /* المرة الجاية */ }
}

async function refreshUi(local?: UploadedFileRecord[]): Promise<void> {
  const l = local ?? (await listLocalCheckFiles().catch(() => [] as UploadedFileRecord[]));
  lastSeen = l.map(metaOf);
  setUi({ mode: appCheckMode(lastSeen), files: l.length });
}

/** للشاشة: يعيد حساب «شغّال على ملف عفيفي ولا بتاعه» من الملفات اللي على الجهاز. */
export function refreshAppCheckUi(): Promise<void> {
  return refreshUi().catch(() => {});
}

// ── كارت ✓/✗ ────────────────────────────────────────────────────────────────

export interface AppCheckReportRow { agent_id: string; username: string | null; mode: string | null; version: string | null; files: number | null; updated_at: string | null; last_seen: string | null }
export interface CheckShareReportItem { row: AppCheckReportRow; ok: boolean; reason: string }
export interface AppCheckReport { set: AppCheckSet | null; rows: CheckShareReportItem[] }

/** ✓ = آخر نسخة كاملة عنده · ✗ بالسبب (المالك: «اللي ظاهر عندة يبقي قدامه علامه صح واللي مش ظاهر علامه خطأ»). */
export function classifyCheckShareReport(rows: AppCheckReportRow[], set: AppCheckSet | null): CheckShareReportItem[] {
  const n = set?.files.length ?? 0;
  return rows.map((r) => {
    if (!n) return { row: r, ok: false, reason: "لسه مارفعتش ملف تشييك" };
    if (r.mode === "own") return { row: r, ok: false, reason: "عنده ملف تشييك رفعه بنفسه — ملفه هو اللي شغّال (لو مسحه ملفك ينزل)" };
    if (r.mode === "app" && r.version === set!.version) {
      return (r.files ?? 0) >= n
        ? { row: r, ok: true, reason: "" }
        : { row: r, ok: false, reason: "مسح ملف من ملفاتك من عنده" };
    }
    if (r.mode === "app") return { row: r, ok: false, reason: "لسه مانزلش آخر رفع — هينزل أول ما يفتح البرنامج" };
    if (r.mode === "none") return { row: r, ok: false, reason: "مسح ملفاتك من عنده" };
    return { row: r, ok: false, reason: "لسه مافتحش البرنامج من ساعة ما اخترته" };
  });
}

export async function fetchAppCheckReport(): Promise<AppCheckReport | null> {
  try {
    const { supabase } = await import("./supabaseClient");
    const [{ data, error }, cur] = await Promise.all([supabase.rpc("check_share_report"), fetchAppCheckSet()]);
    if (error) return null;
    const rows = (Array.isArray(data) ? data : []) as AppCheckReportRow[];
    return { set: cur.set, rows: classifyCheckShareReport(rows, cur.set) };
  } catch {
    return null;
  }
}

export interface CheckSharePerson { id: string; username: string | null; team: string | null }

/** «كل المشتركين» — اللي عفيفي بيختار منهم. */
export async function fetchCheckSharePeople(): Promise<CheckSharePerson[] | null> {
  try {
    const { supabase } = await import("./supabaseClient");
    const { data, error } = await supabase.rpc("check_share_people");
    if (error) return null;
    return (Array.isArray(data) ? data : []) as CheckSharePerson[];
  } catch {
    return null;
  }
}

/** عفيفي اختار ⇒ بيتحفظ على السيرفر، واللي اتضاف بينزل عنده على طول (الإشعار الفوري). */
export async function setCheckShareRecipients(ids: string[]): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const me = await myAccess();
  if (!me || !canPublishAppCheck(me)) return { ok: false, error: "مش مسموح" };
  try {
    const { supabase } = await import("./supabaseClient");
    const uniq = Array.from(new Set(ids.filter(Boolean)));
    const { data, error } = await supabase.rpc("set_check_share_recipients", { p_recipients: uniq });
    if (error) return { ok: false, error: error.message };
    const count = typeof data === "number" ? data : uniq.length;
    setUi({ recipients: count });
    return { ok: true, count };
  } catch (e) {
    return { ok: false, error: String((e as Error)?.message ?? e).slice(0, 120) };
  }
}

// ── السيرفر ─────────────────────────────────────────────────────────────────

/** الصف بيرجع للي في القايمة + عفيفي + السوبر أدمن بس (RLS) — لأي حد تاني `set: null`. */
async function fetchAppCheckSet(): Promise<{ ok: boolean; set: AppCheckSet | null }> {
  try {
    const { supabase } = await import("./supabaseClient");
    const { data, error } = await supabase.from("app_check_set").select("version, files, updated_at, recipients").eq("id", 1).maybeSingle();
    if (error) return { ok: false, set: null };
    if (!data) return { ok: true, set: null };
    const d = data as { version: unknown; files: unknown; updated_at: unknown; recipients?: unknown };
    const files = Array.isArray(d.files)
      ? (d.files as AppCheckFile[]).filter((f) => f && typeof f.path === "string" && typeof f.slot === "string")
      : [];
    const recipients = Array.isArray(d.recipients) ? (d.recipients as unknown[]).map(String) : [];
    return { ok: true, set: { version: String(d.version), updatedAt: String(d.updated_at), files, recipients } };
  } catch {
    return { ok: false, set: null };
  }
}

/**
 * بينزّل كل الملفات **مع بعض** (أسرع) ويقراهم **واحد ورا واحد** (الآيفون بيقفل البرنامج لو ملفات كبيرة اتقرت في نفس
 * اللحظة). أي ملف واقع ⇒ null (مانستبدلش حاجة بنص نسخة).
 */
async function downloadSet(set: AppCheckSet): Promise<UploadedFileRecord[] | null> {
  try {
    const { supabase } = await import("./supabaseClient");
    const { parseExcelFile } = await import("./excel");
    const blobs = await Promise.all(set.files.map(async (f) => {
      const { data, error } = await supabase.storage.from(BUCKET).download(f.path);
      if (error || !data) throw new Error("download");
      return data;
    }));
    const out: UploadedFileRecord[] = [];
    for (let i = 0; i < set.files.length; i++) {
      const f = set.files[i];
      const data = blobs[i];
      const file = new File([data], f.fileName, { type: data.type || "application/octet-stream" });
      const table = await parseExcelFile(file);
      if (!table.rows.length) throw new Error("empty");
      const slot = slotForIndex(i);
      out.push({
        key: `local:${slot}`, agentId: "local", slot, fileName: f.fileName,
        headers: table.headers, rows: table.rows, uploadedAt: set.updatedAt, fileBlob: file,
        source: APP_SOURCE, appVersion: set.version,
      } as UploadedFileRecord);
    }
    return out;
  } catch {
    return null;
  }
}

// ── الرفع (عفيفي) ───────────────────────────────────────────────────────────

/** عفيفي رفع/غيّر/مسح ⇒ كل ملفات التشييك اللي عنده بتتبعت للي في القايمة (القايمة نفسها مابتتغيّرش). */
export async function publishAppCheck(): Promise<AppCheckPublishResult> {
  const me = await myAccess();
  if (!me || !canPublishAppCheck(me)) return null;
  try {
    const { supabase } = await import("./supabaseClient");
    const all = await listLocalCheckFiles();
    const local = all.filter((r) => r.fileBlob);
    const prev = await fetchAppCheckSet();
    const version = newVersion();
    const files: AppCheckFile[] = [];
    for (let i = 0; i < local.length; i++) {
      const r = local[i];
      const slot = slotForIndex(i);
      const path = `${version}/${slot}`;
      const blob = r.fileBlob as Blob;
      const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: blob.type || "application/octet-stream" });
      if (error) return { ok: false, error: error.message };
      files.push({ slot, path, fileName: r.fileName, rows: r.rows.length, plates: countPlates(r.headers, r.rows) });
    }
    const { data, error } = await supabase.rpc("publish_check_share", { p_version: version, p_files: files });
    if (error) {
      try { if (files.length) await supabase.storage.from(BUCKET).remove(files.map((f) => f.path)); } catch { /* ignore */ }
      return { ok: false, error: error.message };
    }
    const updatedAt = typeof data === "string" && data ? data : new Date().toISOString();
    // ملفات عفيفي نفسه بتتعلّم بنفس النسخة
    const marked = local.map((r) => ({ ...r, source: APP_SOURCE, appVersion: version, uploadedAt: updatedAt }));
    await writeCheckSlots(marked, all);
    const old = prev.ok && prev.set ? prev.set.files.map((f) => f.path).filter((p) => !p.startsWith(`${version}/`)) : [];
    if (old.length) { try { await supabase.storage.from(BUCKET).remove(old); } catch { /* ignore */ } }
    await refreshUi(marked);
    const recipients = prev.set?.recipients.length ?? 0;
    setUi({ recipients });
    return { ok: true, files: files.length, recipients };
  } catch (e) {
    return { ok: false, error: String((e as Error)?.message ?? e).slice(0, 120) };
  }
}

// ── الاستقبال (اللي في القايمة) ─────────────────────────────────────────────

let inflight: Promise<boolean> | null = null;
let lastRun = 0;

/** بيجيب ملفات عفيفي لو محتاج. true = غيّر ملفات على الجهاز. عمرها ما بتمسح. */
export function syncAppCheck(): Promise<boolean> {
  if (!inflight) inflight = doSync().finally(() => { inflight = null; });
  return inflight;
}

async function doSync(): Promise<boolean> {
  lastRun = Date.now();
  const me = await myAccess();
  if (!me || !featureOn() || canPublishAppCheck(me)) return false;
  const { ok, set } = await fetchAppCheckSet();
  if (!ok) return false;   // 🛡️ السيرفر مش بيرد ⇒ ولا حاجة
  const recipient = isCheckShareRecipient(set, me.uid);
  const local = await listLocalCheckFiles();
  const action = planCheckShareSync(local.map(metaOf), set, me.uid, getDismissed(me.uid));
  let changed = false;
  if (action === "apply" && set) {
    setUi({ syncing: true });
    try {
      const recs = await downloadSet(set);
      if (recs) { await writeCheckSlots(recs, local); changed = true; }
    } finally {
      setUi({ syncing: false });
    }
  }
  const now = changed ? await listLocalCheckFiles() : local;
  if (changed) await announce();
  // ✓/✗ عند عفيفي — اللي في القايمة بس بيبعت حالته
  if (recipient) await reportStatus(me, now);
  setUi({ recipient, enabled: recipient });
  await refreshUi(now);
  return changed;
}

/**
 * المستخدم رفع/غيّر/مسح ملف تشييك **بإيده** (مش المزامنة):
 *  · عفيفي ⇒ يتبعت للي في القايمة.
 *  · واحد في القايمة رفع بتاعه ⇒ بيشتغل على بتوعه **بس** (ملفات عفيفي بتتشال) · مسح ملفه هو ⇒ ملف عفيفي يرجع ·
 *    مسح ملف من ملفات عفيفي ⇒ النسخة دي مابترجعش.
 *  · أي حد تاني ⇒ ولا حاجة.
 */
export async function onUserCheckChanged(): Promise<AppCheckPublishResult> {
  const me = await myAccess();
  if (!me || !featureOn()) return null;
  if (canPublishAppCheck(me)) {
    const r = await publishAppCheck();
    setUi({ lastPublish: r });
    return r;
  }
  const prev = lastSeen;
  const local = await listLocalCheckFiles();
  const { ok, set } = await fetchAppCheckSet();
  if (ok && set && isCheckShareRecipient(set, me.uid)) {
    const own = local.filter((r) => isOwn(metaOf(r)));
    if (own.length && own.length < local.length) {
      await writeCheckSlots(own, local);
      await announce();
    } else if (userChangeDismisses(prev, local.map(metaOf))) {
      setDismissed(me.uid, set.version);
    }
  }
  await refreshUi();
  await syncAppCheck();
  return null;
}

/** بيبدأ مرة واحدة من اللياوت: مزامنة فورية + أول ما عفيفي يرفع/يختار (realtime) + كل رجوع للبرنامج. */
let started = false;
export function startAppCheckSync(_uid: string): () => void {
  if (started || typeof window === "undefined") return () => {};
  started = true;
  let channel: { unsubscribe?: () => unknown } | null = null;
  let alive = true;
  void (async () => {
    if (!featureOn()) { setUi({ enabled: false }); return; }
    const me = await myAccess();
    if (!alive || !me) return;
    const publisher = canPublishAppCheck(me);
    setUi({ publisher, reporter: canSeeAppCheckReport(me), enabled: publisher });
    if (publisher) {
      const { set } = await fetchAppCheckSet();
      setUi({ recipients: set?.recipients.length ?? 0 });
      await refreshUi();
      return;
    }
    await refreshUi();
    void syncAppCheck();
    try {
      const { supabase } = await import("./supabaseClient");
      channel = supabase
        .channel("app-check-set")
        .on("postgres_changes", { event: "*", schema: "public", table: "app_check_set" }, () => { void syncAppCheck(); })
        .subscribe() as unknown as { unsubscribe?: () => unknown };
    } catch { /* من غير realtime ⇒ الفتح/الرجوع بيكفّوا */ }
  })();
  const onVis = () => {
    if (document.visibilityState === "visible" && Date.now() - lastRun > VIS_RESYNC_MS) void syncAppCheck();
  };
  document.addEventListener("visibilitychange", onVis);
  return () => {
    alive = false;
    document.removeEventListener("visibilitychange", onVis);
    try { channel?.unsubscribe?.(); } catch { /* ignore */ }
    started = false;
  };
}

/** 🧪 الاختبارات بس */
export function __resetAppCheckForTest(): void {
  meCache = null; lastReport = null; inflight = null; lastRun = 0; started = false; lastSeen = null;
  ui = UI0;
}
