/**
 * 📄🔔 إشعار الشهايد الجديدة — التوصيل بالداتابيز وFCM (سيرفر بس — مفتاح الخدمة). المنطق كله في `lib/certPush.ts`.
 * الجدول: `docs/sql/cert-push.sql`. لو لسه ماتشغّلش ⇒ الدورة بترجع غلط والشهايد اليومية بتكمّل عادي.
 *
 * 🔒 **الشهايد الخاصة** (`lib/certPrivate.ts`، المالك ١٧ نوفمبر ٢٠٢٦): نفس الإشعار بالظبط بس لكل حساب جدوله وحالته:
 *  · «main» (الافتراضي) — `cert_daily` + `cert_push_state` لكل المشتركين زي الأول، **إلا** اللي مختارله «الجديد بس».
 *  · «private» — `cert_daily_private` + `cert_push_state_private` للمختارين بس.
 */
import { supabaseAdmin } from "./supabaseAdmin";
import { sendPush } from "./fcm";
import { riyadhDayStart } from "./certDaily";
import {
  certPushTick, certDupeKey, countCertDupes, CERT_PUSH_DUPES_FOR_ALL, type CertPushResult, type CertPushRow, type SubscriberRow,
} from "./certPush";
import { CERT_SOURCE_TABLES, CERT_PUSH_STATE_TABLES, pushAudience, type CertSource } from "./certPrivate";
import { certAccessMap } from "./certAccessStore";

interface DupeDbRow { plate?: string | null; cert_date?: string | null; bank?: string | null }
const toRow = (r: DupeDbRow): CertPushRow => ({ plate: r.plate ?? "", certDate: r.cert_date ?? "", bank: r.bank ?? "" });

/** 🔁 شركات شهايد الدفعة (بعد `afterIso` لحد `untilIso`) وكام واحدة فيها نزلت قبل كده في نفس الجدول. */
export async function certBatchDupes(certTable: string, afterIso: string, untilIso: string): Promise<{ banks: string[]; dupes: number }> {
  const rows: CertPushRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin.from(certTable).select("plate, cert_date, bank")
      .gt("created_at", afterIso).lte("created_at", untilIso)
      .order("created_at", { ascending: true }).order("file_id", { ascending: true }).range(from, from + 999);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as DupeDbRow[];
    rows.push(...page.map(toRow));
    if (page.length < 1000) break;
  }
  const plates = [...new Set(rows.filter(certDupeKey).map((r) => r.plate))];
  const earlier = new Set<string>();
  for (let i = 0; i < plates.length; i += 100) {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabaseAdmin.from(certTable).select("plate, cert_date, bank")
        .in("plate", plates.slice(i, i + 100)).lte("created_at", afterIso)
        .order("created_at", { ascending: true }).order("file_id", { ascending: true }).range(from, from + 999);
      if (error) throw new Error(error.message);
      const page = (data ?? []) as DupeDbRow[];
      for (const r of page) earlier.add(certDupeKey(toRow(r)));
      if (page.length < 1000) break;
    }
  }
  return { banks: rows.map((r) => r.bank), dupes: countCertDupes(rows, earlier) };
}

export async function runCertPush(source: CertSource = "main"): Promise<CertPushResult> {
  const certTable = CERT_SOURCE_TABLES[source];
  const stateTable = CERT_PUSH_STATE_TABLES[source];
  return certPushTick({
    now: () => new Date(),
    today: () => riyadhDayStart(new Date()).day,

    async readMark() {
      const { data, error } = await supabaseAdmin.from(stateTable).select("last_created_at").eq("id", 1).maybeSingle();
      if (error) throw new Error(error.message);
      return ((data as { last_created_at?: string | null } | null)?.last_created_at) ?? null;
    },

    async newest(today) {
      const { data, error } = await supabaseAdmin.from(certTable).select("created_at")
        .eq("day", today).order("created_at", { ascending: false }).limit(1);
      if (error) throw new Error(error.message);
      return ((data ?? [])[0] as { created_at?: string } | undefined)?.created_at ?? null;
    },

    async claim(prev, next) {
      let q = supabaseAdmin.from(stateTable)
        .update({ last_created_at: next, last_sent_at: new Date().toISOString() }).eq("id", 1);
      q = prev ? q.eq("last_created_at", prev) : q.is("last_created_at", null);
      const { data, error } = await q.select("id");
      if (error) throw new Error(error.message);
      return (data ?? []).length === 1;
    },

    async uploadersBetween(afterIso, untilIso) {
      const out: string[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabaseAdmin.from(certTable).select("uploader")
          .gt("created_at", afterIso).lte("created_at", untilIso)
          .order("created_at", { ascending: true }).order("file_id", { ascending: true })
          .range(from, from + 999);
        if (error) throw new Error(error.message);
        const rows = (data ?? []) as { uploader?: string }[];
        out.push(...rows.map((r) => r.uploader ?? ""));
        if (rows.length < 1000) return out;
      }
    },

    async recipients(today) {
      const { data, error } = await supabaseAdmin.from("profiles")
        .select("id, role, is_active, is_trial, subscription_end, rest_pages_enabled, is_super");
      if (error) throw new Error(error.message);
      // القايمة فاضية/مش موجودة ⇒ القديم لكل المشتركين زي الأول، والجديد لحد
      const access = await certAccessMap();
      const out: { url: string; tokens: string[]; dupes: boolean }[] = [];
      const people = (data ?? []) as (SubscriberRow & { id: string })[];
      // 🔁 النص اللي فيه المكرر: السوبر أدمن الأول (والباقي النص القديم بالحرف)
      const withDupes = new Set(people.filter((p) => CERT_PUSH_DUPES_FOR_ALL || p.is_super === true).map((p) => p.id));
      const groups = pushAudience(people, today, source, access).flatMap(({ url, ids }) => [
        { url, ids: ids.filter((id) => !withDupes.has(id)), dupes: false },
        { url, ids: ids.filter((id) => withDupes.has(id)), dupes: true },
      ]).filter((g) => g.ids.length);
      for (const { url, ids, dupes } of groups) {
        const tokens: string[] = [];
        for (let i = 0; i < ids.length; i += 200) {
          const { data: t } = await supabaseAdmin.from("device_tokens").select("token").in("agent_id", ids.slice(i, i + 200));
          tokens.push(...((t ?? []) as { token: string }[]).map((x) => x.token));
        }
        out.push({ url, tokens, dupes });
      }
      return out;
    },

    batch: (afterIso, untilIso) => certBatchDupes(certTable, afterIso, untilIso),

    // الانتظار بيأخّر إشعار **الكل** (علامة واحدة) ⇒ مابيشتغلش غير لما الميزة تبقى للكل
    ...(CERT_PUSH_DUPES_FOR_ALL ? {
      async unread(afterIso: string, untilIso: string) {
        const { count, error } = await supabaseAdmin.from(certTable).select("file_id", { count: "exact", head: true })
          .gt("created_at", afterIso).lte("created_at", untilIso).eq("parsed", false);
        if (error) throw new Error(error.message);
        return count ?? 0;
      },
    } : {}),

    send: sendPush,
    async dropDead(tokens) { await supabaseAdmin.from("device_tokens").delete().in("token", tokens); },
  });
}
