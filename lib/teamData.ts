/**
 * داتا المجموعة — مسئول المجموعة يرفع ملف داتا، والأعضاء **يفرزوا عليه بس**.
 *
 * الأعضاء مايقدروش: يفتحوه · يحمّلوه · يغيّروه · يمسحوه · يشاركوه.
 * يقدروا: **يفرزوا عليه**، ويشاركوا **نتيجة الفرز** عادي.
 *
 * ⚠️ الميزة **مقفولة افتراضياً** لكل المجموعات. بتتفتح بإيد المالك لكل مجموعة
 * بعد ما يحدّد مسئولها. وأي شك هنا بيروح ناحية **القفل** — من غير إعدادات، من
 * غير مسئول، أو المفتاح مقفول ⇒ مافيش أي مربع بيظهر لأي حد.
 */

import { isGroupLeader } from "./groupLeaders";

/** سلوت التخزين المحلي للنسخة المنزّلة — منفصل عن سلوتات المندوب. */
export const TEAM_DATA_SLOT = "team-data";

export interface TeamDataSettings {
  leaderId: string | null;
  /** 👥👥 المسئولين التانيين (٢٠ ديسمبر ٢٠٢٦) — بيرفعوا زي المسئول، وآخر واحد رفع يكسب عند الأعضاء. */
  coLeaderIds?: readonly string[] | null;
  /** مفتاح المالك لكل مجموعة — الميزة متاحة للمجموعة دي أصلاً ولا لأ. */
  enabled: boolean;
  /**
   * 🔑 مفتاح **المسئول** نفسه (طلب المالك ١ أكتوبر ٢٠٢٦): «زر عند مسئول
   * المجموعة — لو فتحه الداتا توصل لباقي الأعضاء، ولو قفله تظهر للمسئول فقط».
   *
   * **الافتراضي مقفول** بقرار المالك: المسئول يرفع، وبعدين يفتح بإيده وقت ما
   * يحب. فالقيمة الناقصة = مقفول.
   */
  open?: boolean;
}

/** دور المستخدم الحالي في داتا المجموعة. */
export type TeamDataRole = "off" | "leader" | "member";

export function teamDataRole(settings: TeamDataSettings | null, myId: string | null): TeamDataRole {
  if (!settings || !settings.enabled || !settings.leaderId || !myId) return "off";
  return isGroupLeader({ leader_id: settings.leaderId, co_leader_ids: settings.coLeaderIds }, myId) ? "leader" : "member";
}

/**
 * الأعضاء يشوفوا داتا المجموعة دلوقتي؟ لازم **المفتاحين** يكونوا مفتوحين:
 * مفتاح المالك للمجموعة، ومفتاح المسئول.
 *
 * ⚠️ ده للواجهة بس. المنع الحقيقي على السيرفر في سياسات القراءة
 * (`docs/sql/team-data-open.sql`) — إخفاء الزرار لوحده مش حماية.
 */
export function teamDataOpenForMembers(settings: TeamDataSettings | null): boolean {
  if (!settings || !settings.enabled || !settings.leaderId) return false;
  return settings.open === true;
}

/**
 * يقدر يستعمل ملف المجموعة؟ **المسئول شايف ملفه دايماً** — القفل بيمنع
 * الأعضاء بس، والملف مايتمسحش فبيرجع يوصلهم بنفس الضغطة.
 */
export function canUseTeamFile(role: TeamDataRole, open: boolean): boolean {
  if (role === "leader") return true;
  if (role === "member") return open;
  return false;
}

/**
 * ننزّل نسخة جديدة؟ بنقارن تاريخ التحديث بدل ما نحمّل الملف كل مرة — الملف
 * ممكن يكون عشرات الميجات والمندوب على بيانات الموبايل.
 */
export function needsTeamDataRefresh(localUpdatedAt: string | null, remoteUpdatedAt: string | null): boolean {
  if (!remoteUpdatedAt) return false;            // المسئول مسح الملف — مافيش حاجة تتنزّل
  if (!localUpdatedAt) return true;              // مافيش نسخة محلية
  const local = new Date(localUpdatedAt).getTime();
  const remote = new Date(remoteUpdatedAt).getTime();
  if (!Number.isFinite(local)) return true;      // تاريخ محلي باظ ⇒ ننزّل (أأمن)
  if (!Number.isFinite(remote)) return false;
  return remote > local;
}

/**
 * 🔴 **كود المجموعة في مسار التخزين** — «t-» + UTF-8 hex لاسمها.
 *
 * تخزين Supabase بيرفض أي حرف برّه ASCII في مسار الملف (`400 InvalidKey`)،
 * والمسار كان اسم المجموعة نفسه («مجموعه بوحه/data.xlsx») — فملفات المجموعة
 * **عمرها ما اترفعت** لأي مجموعة اسمها عربي (بلاغ المالك ٢٩ سبتمبر ٢٠٢٦، اتقاس
 * على السيرفر). نفس الكود بيتحسب في الـSQL (`my_team_key()` في
 * docs/sql/team-files-ascii-path.sql) عشان سياسات التخزين تفضل تتحقق من المجموعة.
 */
export function teamStorageKey(team: string): string {
  let hex = "";
  for (const b of new TextEncoder().encode(team)) hex += b.toString(16).padStart(2, "0");
  return `t-${hex}`;
}

/** مسار الملف في التخزين — أول جزء هو كود المجموعة، وكل السياسات مبنية عليه. */
export function teamDataPath(team: string): string {
  return `${teamStorageKey(team)}/data.xlsx`;
}

/**
 * داتا المجموعة كبيرة ولا صغيرة؟ الكبيرة بتتقري بالـstreaming على الجهاز (زي ملف
 * الداتا الكبير العادي) عشان مايحصلش كراش ذاكرة على الآيفون؛ الصغيرة بتتفتح عادي.
 * القرار بالحجم زي مربع الرفع بالظبط (نفس LARGE_DATA_THRESHOLD_BYTES).
 */
export function teamIngestMode(sizeBytes: number, thresholdBytes: number): "small" | "large" {
  return sizeBytes > thresholdBytes ? "large" : "small";
}

// ─────────────────────────────────────────────────────────────────────────────
// الجزء اللي بيكلّم السيرفر والتخزين المحلي
// ─────────────────────────────────────────────────────────────────────────────

const BUCKET = "team-data";

export interface TeamDataFile {
  path: string;
  fileName: string;
  rowCount: number | null;
  plateCount: number | null;
  updatedAt: string;
}

export interface TeamDataState {
  role: TeamDataRole;
  team: string | null;
  file: TeamDataFile | null;
  /** مفتاح المسئول: الداتا مفتوحة للأعضاء ولا لأ. الافتراضي **مقفول**. */
  open: boolean;
}

/**
 * حالة داتا المجموعة للمستخدم الحالي.
 *
 * أي فشل (مافيش نت، السكريبت ماتشغّلش، مافيش مجموعة) بيرجّع «off» — يعني
 * الصفحات تشتغل زي ما هي بالظبط ومافيش مربع بيظهر. الميزة **مابتكسرش** حاجة
 * لو حاجة ناقصة.
 */
export async function fetchTeamDataState(): Promise<TeamDataState> {
  const off: TeamDataState = { role: "off", team: null, file: null, open: false };
  try {
    const { supabase } = await import("./supabaseClient");
    const { data: auth } = await supabase.auth.getUser();
    const myId = auth.user?.id ?? null;
    if (!myId) return off;

    const { data: prof } = await supabase.from("profiles").select("team").eq("id", myId).single();
    const team = (prof as { team?: string | null } | null)?.team ?? null;
    if (!team) return off;

    const { data: gs } = await supabase
      // «*» — 👥👥 عشان co_leader_ids ييجي، ومايفشلش لو group-co-leaders.sql لسه ماتشغّلش.
      .from("group_settings").select("*").eq("team", team).maybeSingle();
    const g = gs as {
      leader_id?: string | null; co_leader_ids?: string[] | null; shared_data_enabled?: boolean; shared_data_open?: boolean;
    } | null;
    const settings = g
      ? {
        leaderId: g.leader_id ?? null, coLeaderIds: g.co_leader_ids ?? null,
        enabled: !!g.shared_data_enabled, open: g.shared_data_open === true,
      }
      : null;
    const role = teamDataRole(settings, myId);
    if (role === "off") return off;
    const open = teamDataOpenForMembers(settings);

    const { data: fr } = await supabase
      .from("team_data_files").select("path, file_name, row_count, plate_count, updated_at")
      .eq("team", team).maybeSingle();
    const f = fr as {
      path: string; file_name: string; row_count: number | null;
      plate_count: number | null; updated_at: string;
    } | null;

    return {
      role, team, open,
      file: f ? {
        path: f.path, fileName: f.file_name, rowCount: f.row_count,
        plateCount: f.plate_count, updatedAt: f.updated_at,
      } : null,
    };
  } catch {
    return off;   // مافيش نت أو السكريبت ماتشغّلش — الصفحة تشتغل زي ما هي
  }
}

/**
 * يفتح/يقفل مشاركة داتا المجموعة — **المسئول بس**.
 *
 * بيمرّ على دالة على السيرفر عشان الصلاحية تتحقّق هناك مش هنا؛ إخفاء الزرار
 * في الواجهة مش حماية. الملف **مايتمسحش** لما يقفل — بيرجع يوصلهم بنفس الضغطة.
 */
export async function setTeamDataOpen(open: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const { supabase } = await import("./supabaseClient");
    const { error } = await supabase.rpc("set_team_data_open", { p_open: open });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error)?.message ?? "تعذّر الحفظ" };
  }
}

/** رفع/استبدال ملف داتا المجموعة — **المسئول بس** (السيرفر بيتحقق كمان). */
export async function uploadTeamData(
  team: string, file: File, rowCount: number, plateCount: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const { supabase } = await import("./supabaseClient");
    const path = teamDataPath(team);
    const up = await supabase.storage.from(BUCKET).upload(path, file, { upsert: true });
    if (up.error) return { ok: false, error: up.error.message };
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase.from("team_data_files").upsert({
      team, path, file_name: file.name, row_count: rowCount, plate_count: plateCount,
      updated_at: new Date().toISOString(), updated_by: auth.user?.id ?? null,
    }, { onConflict: "team" });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error)?.message ?? "تعذّر الرفع" };
  }
}

/** مسح ملف داتا المجموعة — **المسئول بس**. بيتشال من عند الأعضاء كمان. */
export async function deleteTeamData(team: string): Promise<boolean> {
  try {
    const { supabase } = await import("./supabaseClient");
    await supabase.storage.from(BUCKET).remove([teamDataPath(team)]);
    const { error } = await supabase.from("team_data_files").delete().eq("team", team);
    return !error;
  } catch { return false; }
}

/** بينزّل الملف من التخزين (للأعضاء والمسئول). */
export async function downloadTeamData(path: string): Promise<Blob | null> {
  try {
    const { supabase } = await import("./supabaseClient");
    const { data, error } = await supabase.storage.from(BUCKET).download(path);
    return error ? null : (data ?? null);
  } catch { return null; }
}

/**
 * 👥 سطر حالة ملف المجموعة في صفحة الأدمن — عشان المالك يعرف من عنده الملف
 * **وصل السيرفر** ولا لأ (بلاغ ٢٩ سبتمبر: المسئول «رافع» والعضو مش شايف حاجة).
 */
export function describeTeamFile(
  f: { file_name: string; row_count: number | null; plate_count: number | null; updated_at: string } | null | undefined,
): string {
  if (!f) return "لسه مفيش ملف مرفوع للمجموعة";
  const d = new Date(f.updated_at);
  const when = Number.isNaN(d.getTime())
    ? ""
    : ` · ${d.toLocaleDateString("en-GB")} ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
  const rows = f.row_count != null ? ` · ${f.row_count.toLocaleString("en-US")} صف` : "";
  return `${f.file_name}${rows}${when}`;
}

/**
 * 👥 المسئول حط ملف داتا (من واتساب مثلاً) ⇒ يوصل لباقي المجموعة. الدور بيتسأل
 * **وقت الرفع**. `null` = مش مسئول أو الميزة مقفولة ⇒ مفيش حاجة تتقال.
 */
export async function shareDataFileToTeamIfLeader(
  file: File, rowCount: number,
): Promise<null | { ok: true } | { ok: false; error: string }> {
  const s = await fetchTeamDataState();
  if (s.role !== "leader" || !s.team) return null;
  return uploadTeamData(s.team, file, rowCount, 0);
}

/** نص الرسالة للمسئول بعد رفع الداتا للمجموعة. */
export function teamDataShareMessage(r: null | { ok: true } | { ok: false; error: string }): string | null {
  if (!r) return null;
  return r.ok
    ? "✅ الداتا اترفعت للمجموعة — هتوصل لكل الأعضاء"
    : `❌ تعذّر رفع الداتا للمجموعة: ${r.error}`;
}
