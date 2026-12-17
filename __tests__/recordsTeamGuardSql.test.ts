import { describe, it, expect, beforeEach } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { makeGroupDb, asUser, visibleIds, visibleRecordCount, sqlFile, U } from "./helpers/groupSqlDb";

/**
 * 🔒 فحص الأمان ١٧ ديسمبر ٢٠٢٦ — `docs/sql/records-team-guard-and-uploads-privacy.sql` على Postgres حقيقي.
 *
 * المالك: «انا عايز كل الامان فيها كل مندوب ب سجلاته وكل مجموعه بسجلاتها مش عايز شغل شخص او مجموعه يروح ل
 * شغل شخص او مجموعه تاني». وعن «سجل رفع الداتا»: «خليك فاكر ان فيه مجموعات شغاله بنظام ان مسئول المجموعه
 * بيرفع الداتا ف تظهر عند باقي المجموعه علشان منقفلش الميزة دي».
 *
 * (١) السجلات/الشاص: المندوب كان يقدر يكتب اسم مجموعة **مش بتاعته** على سجله فيظهر عندهم. دلوقتي القاعدة
 *     بترجّعه لمجموعته هو (أو بتسيب الختم القديم في التعديل) — من غير ما ترفض الحفظ، فاللوحة ماتضيعش.
 * (٢) `data_uploads`: كان مقروء لأي مسجّل. دلوقتي: رفعي + رفع أعضاء مجموعاتي + الأدمن بس.
 */
const PRE = ["multi-group-1-membership.sql", "multi-group-2-functions.sql", "multi-group-3-active.sql",
  "multi-group-4-add.sql", "multi-group-5-sort-all.sql", "multi-group-6-legacy-pin.sql"].map(sqlFile);
const FIX = sqlFile("records-team-guard-and-uploads-privacy.sql");

// «أ»: ١ (مسئول)، ٢، ٣، ٧ (أدمن) · «ب»: ٤ (مسئول)، ٥ · ٦ من غير مجموعة
const AGENTS: [number, string | null, string][] = [
  [1, "أ", "agent"], [2, "أ", "agent"], [3, "أ", "agent"], [7, "أ", "admin"],
  [4, "ب", "agent"], [5, "ب", "agent"], [6, null, "agent"],
];

// الموجود على Supabase ومش في الأداة: تعديل المندوب لسجلاته (field_checks_agent_update / chassis_records_own)،
// و`is_admin()`، وجدول سجل الرفع بسياسته القديمة (data-uploads.sql: قراءة `true`).
const LIVE_EXTRA = `
create policy "agent updates own field_checks" on public.field_checks for update to authenticated
  using (agent_id = (select auth.uid()));
create policy "agent updates own chassis" on public.chassis_records for update to authenticated
  using (agent_id = (select auth.uid()));
create policy "agent inserts own chassis" on public.chassis_records for insert to authenticated
  with check (agent_id = (select auth.uid()));
grant update on public.field_checks, public.chassis_records to authenticated;

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;
grant execute on function public.is_admin() to authenticated, anon;

create table public.data_uploads (
  fingerprint text primary key, plates jsonb not null default '[]'::jsonb, file_name text,
  uploaded_at timestamptz not null default now(), uploaded_by uuid, uploaded_by_name text
);
`;
const OLD_UPLOADS_POLICY = `
alter table public.data_uploads enable row level security;
create policy data_uploads_read on public.data_uploads for select to authenticated using (true);
create policy data_uploads_insert on public.data_uploads for insert to authenticated with check (uploaded_by = auth.uid());
grant select, insert on public.data_uploads to authenticated;
grant select on public.data_uploads to anon;   -- زي Supabase: المنح موجود والسياسة هي اللي بتمنع
`;

async function seed(db: PGlite) {
  for (const [n, team, role] of AGENTS) {
    await db.query("insert into public.profiles (id, username, team, role) values ($1, $2, $3, $4)", [U(n), `مندوب ${n}`, team, role]);
    await db.query("insert into public.field_checks (agent_id, plate, plate_norm) values ($1, $2, $2)", [U(n), `ابح${n}001`]);
    await db.query("insert into public.chassis_records (local_id, agent_id, vin) values ($1, $2, $3)", [`c${n}`, U(n), `VIN${n}`]);
  }
  await db.query("insert into public.group_settings (team, leader_id) values ('أ', $1), ('ب', $2)", [U(1), U(4)]);
}

async function ready(withFix = true): Promise<PGlite> {
  const db = await makeGroupDb();
  await seed(db);
  for (const s of PRE) await db.exec(s);
  await db.exec(LIVE_EXTRA);
  await db.exec(OLD_UPLOADS_POLICY);
  for (const [n] of AGENTS) {
    await db.query("insert into public.data_uploads (fingerprint, file_name, uploaded_by) values ($1, $2, $3)", [`fp${n}`, `شيت ${n}`, U(n)]);
  }
  if (withFix) await db.exec(FIX);
  return db;
}

/** مندوب بيحفظ سجل (زي التطبيق) وبيرجّع الختم اللي اتحفظ فعلاً. */
const saveRecord = async (db: PGlite, n: number, plate: string, team: string | null) =>
  (await asUser<{ team: string | null }>(db, U(n),
    "insert into public.field_checks (agent_id, plate, plate_norm, team) values ($1, $2, $2, $3) returning team", [U(n), plate, team]))[0]?.team;
const saveChassis = async (db: PGlite, n: number, id: string, team: string | null) =>
  (await asUser<{ team: string | null }>(db, U(n),
    "insert into public.chassis_records (local_id, agent_id, vin, team) values ($1, $2, 'VINX', $3) returning team", [id, U(n), team]))[0]?.team;

/** سجل المندوب بيظهر عند مين؟ (بيحفظه وبيبص من عين التاني — في نفس المعاملة عشان مايترجعش) */
async function seenBy(db: PGlite, writer: number, team: string | null, viewer: number): Promise<boolean> {
  await db.exec("begin");
  try {
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: U(writer), role: "authenticated" })]);
    await db.exec("set local role authenticated");
    await db.query("insert into public.field_checks (agent_id, plate, plate_norm, team) values ($1, 'زرع9999', 'زرع9999', $2)", [U(writer), team]);
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: U(viewer), role: "authenticated" })]);
    await db.exec("set local role authenticated");
    const r = await db.query<{ c: number }>("select count(*)::int c from public.field_checks where plate = 'زرع9999'");
    return r.rows[0].c > 0;
  } finally {
    await db.exec("rollback");
  }
}

const uploadsSeenBy = async (db: PGlite, n: number) =>
  (await asUser<{ fingerprint: string }>(db, U(n), "select fingerprint from public.data_uploads order by fingerprint")).map((r) => r.fingerprint);

async function snapshot(db: PGlite) {
  const o: Record<number, unknown> = {};
  for (const [n] of AGENTS) {
    o[n] = {
      ids: await visibleIds(db, U(n)), recs: await visibleRecordCount(db, U(n)),
      chassis: (await asUser<{ local_id: string }>(db, U(n), "select local_id from public.chassis_records order by local_id")).map((r) => r.local_id),
    };
  }
  return o;
}

describe("🔴 الملف مابيغيّرش اللي كل مندوب شايفه من سجلات النهارده — ومرتين", () => {
  it("🔴 نفس الزمايل ونفس السجلات ونفس الشاص عند كل مندوب قبل وبعد", async () => {
    const db = await ready(false);
    const before = await snapshot(db);
    await db.exec(FIX); await db.exec(FIX);
    expect(await snapshot(db)).toEqual(before);
  });
});

describe("🔴 السجلات: محدش يزرع سجل في مجموعة مش بتاعته", () => {
  let db: PGlite;
  beforeEach(async () => { db = await ready(); });

  it("🔴 مندوب في «أ» كتب «ب» على سجله ⇒ بيتحفظ على «أ» (اللوحة ماتضيعش)", async () => {
    expect(await saveRecord(db, 2, "زرع0001", "ب")).toBe("أ");
  });
  it("🔴 والسجل ده مايظهرش عند «ب» خالص — ويظهر عند زمايله في «أ»", async () => {
    expect(await seenBy(db, 2, "ب", 5)).toBe(false);
    expect(await seenBy(db, 2, "ب", 4)).toBe(false);
    expect(await seenBy(db, 2, "ب", 3)).toBe(true);
  });
  it("🔴 قبل التصليح كان بيظهر عند «ب» (ده اللي اتقفل)", async () => {
    const old = await ready(false);
    expect(await seenBy(old, 2, "ب", 5)).toBe(true);
  });
  it("🔴 مندوب من غير مجموعة كتب «أ» ⇒ من غير ختم، ومحدش في «أ» يشوفه", async () => {
    expect(await saveRecord(db, 6, "زرع0002", "أ")).toBeNull();
    expect(await seenBy(db, 6, "أ", 1)).toBe(false);
    expect(await seenBy(db, 6, "أ", 3)).toBe(false);
  });
  it("🔴 الشاص نفس القفل", async () => {
    expect(await saveChassis(db, 2, "cz1", "ب")).toBe("أ");
    expect(await saveChassis(db, 6, "cz2", "أ")).toBeNull();
  });
  it("🔴 التعديل: مندوب حاول يقلب سجله لـ«ب» ⇒ الختم بيفضل «أ»", async () => {
    await db.query("update public.field_checks set team = 'أ' where agent_id = $1", [U(2)]);
    await db.query("update public.chassis_records set team = 'أ' where agent_id = $1", [U(2)]);
    const r = await asUser<{ team: string }>(db, U(2),
      "update public.field_checks set team = 'ب' where agent_id = $1 returning team", [U(2)]);
    expect(r.map((x) => x.team)).toEqual(["أ"]);
    const c = await asUser<{ team: string }>(db, U(2),
      "update public.chassis_records set team = 'ب' where agent_id = $1 returning team", [U(2)]);
    expect(c.map((x) => x.team)).toEqual(["أ"]);
  });
  it("🔴 سجل قديم من غير ختم: محاولة قلبه لـ«ب» ⇒ بيفضل من غير ختم (مايتزرعش)", async () => {
    const r = await asUser<{ team: string | null }>(db, U(2),
      "update public.field_checks set team = 'ب' where agent_id = $1 returning team", [U(2)]);
    expect(r.map((x) => x.team)).toEqual([null]);
  });
});

describe("🔴 الشغل العادي زي ما هو بالظبط", () => {
  let db: PGlite;
  beforeEach(async () => { db = await ready(); });

  it("🔴 سجل من غير مجموعة (زي أي نسخة من البرنامج) ⇒ بيتختم بمجموعته زي الأول", async () => {
    expect(await saveRecord(db, 2, "عادي0001", null)).toBe("أ");
    expect(await saveRecord(db, 6, "عادي0002", null)).toBeNull();
  });
  it("🔴 سجل عليه مجموعته ⇒ زي ما هو", async () => {
    expect(await saveRecord(db, 4, "عادي0003", "ب")).toBe("ب");
  });
  it("🔴 مندوب في مجموعتين يقدر يحفظ على الاتنين (زي ما بيقلب بينهم)", async () => {
    await db.query("select public.add_agent_to_team($1, 'ب')", [U(3)]);
    expect(await saveRecord(db, 3, "مزدوج0001", "ب")).toBe("ب");
    expect(await saveRecord(db, 3, "مزدوج0002", "أ")).toBe("أ");
    const r = await asUser<{ team: string }>(db, U(3),
      "update public.field_checks set team = 'ب' where agent_id = $1 returning team", [U(3)]);
    expect(r.map((x) => x.team)).toEqual(["ب"]);
  });
  it("🔴 تعديل الملاحظات/الحي من غير ما يلمس المجموعة ⇒ شغّال", async () => {
    await db.query("update public.field_checks set team = 'أ' where agent_id = $1", [U(2)]);
    const r = await asUser<{ team: string; extra: unknown }>(db, U(2),
      "update public.field_checks set extra = '{\"اسم الحي\":\"النسيم\"}'::jsonb where agent_id = $1 returning team, extra", [U(2)]);
    expect(r).toHaveLength(1);
    expect(r[0].team).toBe("أ");
  });
  it("🔴 السيرفر (نقل/إضافة مندوب من صفحة المجموعات) مش بيتأثر", async () => {
    await db.query("select public.move_agent_team($1, 'ب')", [U(2)]);
    const r = await db.query<{ team: string }>("insert into public.field_checks (agent_id, plate, team) values ($1, 'سيرفر0001', 'أ') returning team", [U(5)]);
    expect(r.rows[0].team).toBe("أ");
  });
});

describe("🔴 سجل رفع الداتا: برّه المجموعة مقفول — جوّه المجموعة زي ما هو", () => {
  let db: PGlite;
  beforeEach(async () => { db = await ready(); });

  it("🔴 قبل التصليح: أي مندوب كان شايف رفع الكل", async () => {
    const old = await ready(false);
    expect(await uploadsSeenBy(old, 6)).toHaveLength(AGENTS.length);
  });
  it("🔴 عضو «أ» شايف رفعه + رفع زمايله في «أ» بس — مش «ب» ولا اللي من غير مجموعة", async () => {
    expect(await uploadsSeenBy(db, 2)).toEqual(["fp1", "fp2", "fp3", "fp7"]);
  });
  it("🔴 عضو «ب» شايف «ب» بس", async () => {
    expect(await uploadsSeenBy(db, 5)).toEqual(["fp4", "fp5"]);
  });
  it("🔴 مندوب من غير مجموعة شايف رفعه هو بس", async () => {
    expect(await uploadsSeenBy(db, 6)).toEqual(["fp6"]);
  });
  it("🔴 الأدمن شايف الكل", async () => {
    expect(await uploadsSeenBy(db, 7)).toHaveLength(AGENTS.length);
  });
  it("🔴 مندوب في مجموعتين شايف رفع الاتنين", async () => {
    await db.query("select public.add_agent_to_team($1, 'ب')", [U(3)]);
    expect(await uploadsSeenBy(db, 3)).toEqual(["fp1", "fp2", "fp3", "fp4", "fp5", "fp7"]);
  });
  it("🔴 الرفع نفسه شغّال زي الأول (رفعي أنا بس)", async () => {
    const ok = await asUser(db, U(6), "insert into public.data_uploads (fingerprint, uploaded_by) values ('new6', $1) returning fingerprint", [U(6)]);
    expect(ok).toHaveLength(1);
    await expect(asUser(db, U(6), "insert into public.data_uploads (fingerprint, uploaded_by) values ('fake', $1)", [U(2)])).rejects.toThrow();
  });
  it("🔴 الزائر المجهول مايشوفش حاجة", async () => {
    await db.exec("begin");
    try {
      await db.exec("set local role anon");
      const r = await db.query("select * from public.data_uploads");
      expect(r.rows).toHaveLength(0);
    } finally { await db.exec("rollback"); }
  });
});
