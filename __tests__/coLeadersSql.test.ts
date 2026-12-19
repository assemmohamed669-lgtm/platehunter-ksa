import { describe, it, expect } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { makeGroupDb, asUser, visibleIds, visibleRecordCount, sqlFile, U } from "./helpers/groupSqlDb";

/**
 * 👥👥 أكتر من مسئول للمجموعة (المالك ٢٠ ديسمبر ٢٠٢٦: «اقدر اخلي مثلا 2 مسئولين ل مجموعه واحد يعني اللي اختارهم ك
 * مسئولين يبقي ليهم الصلاحيه بتاع المسئول»). `docs/sql/group-co-leaders.sql` على Postgres حقيقي فوق كل ملفات
 * المجموعات اللي اتشغّلت على Supabase:
 *   • مجموعة فيها مسئول واحد (كل المجموعات النهارده) ⇒ **نفس النتيجة بالظبط** لكل مندوب، ومرتين.
 *   • المسئول التاني بياخد كل صلاحيات المسئول — في مجموعته هو بس.
 */
const PRE = [
  "multi-group-1-membership.sql", "multi-group-2-functions.sql", "multi-group-3-active.sql",
  "multi-group-4-add.sql", "multi-group-5-sort-all.sql", "multi-group-6-legacy-pin.sql",
  "group-activity.sql", "group-leader-page.sql", "agent-events.sql",
  "team-shared-data.sql", "team-shared-check.sql", "team-files-ascii-path.sql", "team-data-open.sql",
].map(sqlFile);
const CO = sqlFile("group-co-leaders.sql");

// «أ»: ١ مسئول · ٢، ٣، ٤ أعضاء · «ب»: ٥ مسئول · ٦ عضو
const AGENTS: [number, string][] = [[1, "أ"], [2, "أ"], [3, "أ"], [4, "أ"], [5, "ب"], [6, "ب"]];
const ALL_NORMS = AGENTS.map(([n]) => `ابح${n}001`);

async function ready(withCo = true): Promise<PGlite> {
  const db = await makeGroupDb();
  await db.exec(`
    create or replace function public.is_group_admin() returns boolean language sql stable security definer set search_path = public as $$
      select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and team is not null) $$;
    grant execute on function public.is_group_admin() to authenticated;
    create schema if not exists storage;
    create table storage.buckets (id text primary key, name text, public boolean default false,
      file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
    create function storage.foldername(name text) returns text[] language sql immutable as $$
      select (string_to_array(name, '/'))[1:greatest(array_length(string_to_array(name, '/'), 1) - 1, 0)] $$;
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant execute on function storage.foldername(text) to authenticated;
    grant select, insert, update, delete on storage.objects to authenticated;
  `);
  for (const [n, team] of AGENTS) {
    await db.query("insert into public.profiles (id, username, team) values ($1, $2, $3)", [U(n), `مندوب ${n}`, team]);
    await db.query("insert into public.field_checks (agent_id, plate, plate_norm, extra) values ($1, $2, $2, $3)",
      [U(n), `ابح${n}001`, JSON.stringify({ "رقم اللوحة": `ابح${n}001` })]);
  }
  await db.query("insert into public.group_settings (team, leader_id) values ('أ', $1), ('ب', $2)", [U(1), U(5)]);
  for (const s of PRE) await db.exec(s);
  for (const [n, team] of AGENTS) {
    await db.query("insert into public.agent_events (agent_id, team, kind) values ($1, $2, 'sort')", [U(n), team]);
  }
  await db.query("insert into public.group_finds (team, finder_id, plate) values ('أ', $1, 'حبك1234')", [U(3)]);
  if (withCo) await db.exec(CO);
  return db;
}

const set = (db: PGlite, sql: string, params: unknown[] = []) => db.query(`update public.group_settings set ${sql}`, params);
const coLead = (db: PGlite, team: string, ids: number[]) =>
  db.query("update public.group_settings set co_leader_ids = $1 where team = $2", [ids.map(U), team]);
const count = async (db: PGlite, n: number, sql: string, params: unknown[] = []) =>
  (await asUser(db, U(n), sql, params)).length;
const bool = async (db: PGlite, n: number, fn: string) =>
  (await asUser<{ b: boolean }>(db, U(n), `select public.${fn}() as b`))[0].b;

/** كل اللي المندوب بيشوفه/يقدر يعمله — لمقارنة قبل وبعد. */
async function snap(db: PGlite) {
  const o: Record<number, unknown> = {};
  for (const [n, team] of AGENTS) {
    o[n] = {
      ids: await visibleIds(db, U(n)),
      recs: await visibleRecordCount(db, U(n)),
      sort: (await asUser<{ plate: string }>(db, U(n), "select plate from public.match_group_plates($1) order by plate", [ALL_NORMS])).map((r) => r.plate),
      recordTeams: (await asUser<{ t: string }>(db, U(n), "select t from public.my_record_teams() t order by t")).map((r) => r.t),
      sortTeams: (await asUser<{ t: string }>(db, U(n), "select t from public.my_sort_teams() t order by t")).map((r) => r.t),
      finds: await count(db, n, "select 1 from public.group_finds"),
      daily: await count(db, n, "select 1 from public.my_team_daily_activity(30)"),
      status: await count(db, n, "select 1 from public.my_team_member_status()"),
      wanted: await count(db, n, "select 1 from public.my_team_wanted_found(30)"),
      wanted2: await count(db, n, "select 1 from public.my_team_wanted_found_v2(30)"),
      events: await count(db, n, "select 1 from public.team_agent_events($1, 7)", [team]),
      dataLeader: await bool(db, n, "is_team_leader"),
      checkLeader: await bool(db, n, "is_team_check_leader"),
      locked: (await db.query<{ b: boolean }>("select public.records_locked_for($1, $2) as b", [U(n), team])).rows[0].b,
    };
  }
  return o;
}

/** كل المفاتيح مفتوحة — عشان أي فرق في «مين المسئول» يبان. */
async function allOn(db: PGlite) {
  await set(db, `activity_report_enabled = true, shared_data_enabled = true, shared_check_enabled = true,
    records_leader_only = true, finds_leader_only = true, lock_member_records = true, lock_member_sort = true`);
}

describe("🔴 مجموعة فيها مسئول واحد = زي النهارده بالظبط", { timeout: 60_000 }, () => {
  it("🔴 كل مندوب نفس الصلاحيات قبل الملف وبعده (المفاتيح مقفولة) — ومرتين", async () => {
    const db = await ready(false);
    const before = await snap(db);
    await db.exec(CO); await db.exec(CO);
    expect(await snap(db)).toEqual(before);
  });
  it("🔴 وكمان والمفاتيح كلها مفتوحة", async () => {
    const db = await ready(false);
    await allOn(db);
    const before = await snap(db);
    await db.exec(CO); await db.exec(CO);
    expect(await snap(db)).toEqual(before);
  });
  it("العمود الجديد فاضي لكل المجموعات", async () => {
    const db = await ready();
    const r = await db.query<{ team: string; co: string[] }>("select team, co_leader_ids as co from public.group_settings order by team");
    expect(r.rows.map((x) => x.co)).toEqual([[], []]);
  });
});

describe("🔴 المسئول التاني = كل صلاحيات المسئول", { timeout: 60_000 }, () => {
  it("🔴 «السجلات للمسئول بس» ⇒ بيشوف سجلات الكل زي المسئول", async () => {
    const db = await ready();
    await set(db, "records_leader_only = true where team = 'أ'");
    expect(await visibleRecordCount(db, U(2))).toBe(1);
    await coLead(db, "أ", [2]);
    expect(await visibleRecordCount(db, U(2))).toBe(4);
    expect(await visibleRecordCount(db, U(1))).toBe(4);
    expect(await visibleRecordCount(db, U(3))).toBe(1);
  });

  it("🔴 «إشعار المطلوب للمسئول بس» ⇒ بيوصل للمسئولين الاتنين بس", async () => {
    const db = await ready();
    await set(db, "finds_leader_only = true where team = 'أ'");
    await coLead(db, "أ", [2]);
    expect(await count(db, 1, "select 1 from public.group_finds")).toBe(1);
    expect(await count(db, 2, "select 1 from public.group_finds")).toBe(1);
    expect(await count(db, 3, "select 1 from public.group_finds")).toBe(1);   // اللي لقاها
    expect(await count(db, 4, "select 1 from public.group_finds")).toBe(0);
  });

  it("🔴 تقرير النشاط (الأربع تقارير) + شغل الأعضاء", async () => {
    const db = await ready();
    await set(db, "activity_report_enabled = true where team = 'أ'");
    await coLead(db, "أ", [2]);
    for (const n of [1, 2]) {
      expect(await count(db, n, "select 1 from public.my_team_daily_activity(30)")).toBe(4);
      expect(await count(db, n, "select 1 from public.my_team_member_status()")).toBe(4);
      expect(await count(db, n, "select 1 from public.my_team_wanted_found(30)")).toBe(4);
      expect(await count(db, n, "select 1 from public.my_team_wanted_found_v2(30)")).toBe(4);
      expect(await count(db, n, "select 1 from public.team_agent_events('أ', 7)")).toBe(4);
    }
    expect(await count(db, 3, "select 1 from public.my_team_daily_activity(30)")).toBe(0);
    expect(await count(db, 3, "select 1 from public.team_agent_events('أ', 7)")).toBe(0);
  });

  it("🔴 الأقفال مابتتطبّقش عليه (الفرز والسجلات)", async () => {
    const db = await ready();
    await set(db, "lock_member_sort = true, lock_member_records = true where team = 'أ'");
    await coLead(db, "أ", [2]);
    const sortTeams = async (n: number) => (await asUser<{ t: string }>(db, U(n), "select t from public.my_sort_teams() t")).map((r) => r.t);
    expect(await sortTeams(2)).toEqual(["أ"]);
    expect(await sortTeams(3)).toEqual([]);
    const locked = async (n: number) => (await db.query<{ b: boolean }>("select public.records_locked_for($1, 'أ') as b", [U(n)])).rows[0].b;
    expect(await locked(2)).toBe(false);
    expect(await locked(3)).toBe(true);
  });

  it("🔴 يرفع ملف داتا وتشييك للمجموعة (آخر واحد يكسب) — والعضو لأ", async () => {
    const db = await ready();
    await set(db, "shared_data_enabled = true, shared_check_enabled = true where team = 'أ'");
    await coLead(db, "أ", [2]);
    expect(await bool(db, 2, "is_team_leader")).toBe(true);
    expect(await bool(db, 2, "is_team_check_leader")).toBe(true);
    expect(await bool(db, 3, "is_team_leader")).toBe(false);
    expect(await bool(db, 3, "is_team_check_leader")).toBe(false);
    const up = (n: number) => asUser(db, U(n),
      `insert into public.team_check_files (team, path, file_name) values ('أ', 'x/check.xlsx', $1)
       on conflict (team) do update set file_name = excluded.file_name returning file_name`, [`من ${n}`]);
    expect((await up(2))[0]).toEqual({ file_name: "من 2" });
    await expect(up(3)).rejects.toThrow();
  });
});

describe("🔴 حدود المسئول التاني", { timeout: 60_000 }, () => {
  it("🔴 مالوش أي صلاحية في مجموعة تانية", async () => {
    const db = await ready();
    await allOn(db);
    await coLead(db, "ب", [2]);   // متحدد في «ب» وهو مش فيها
    const before = await snap(db);
    await coLead(db, "ب", []);
    expect(await snap(db)).toEqual(before);
  });

  it("🔴 من غير مسئول أساسي ⇒ مالوش صلاحية (المسئول الأساسي لازم يبقى موجود)", async () => {
    const db = await ready();
    await allOn(db);
    await coLead(db, "أ", [2]);
    await set(db, "leader_id = null where team = 'أ'");
    expect(await visibleRecordCount(db, U(2))).toBe(1);
    expect(await bool(db, 2, "is_team_check_leader")).toBe(false);
    expect(await count(db, 2, "select 1 from public.my_team_daily_activity(30)")).toBe(0);
  });

  it("🔴 المندوب مايقدرش يسأل «مين مسئول أي مجموعة» بنفسه", async () => {
    const db = await ready();
    await expect(asUser(db, U(3), "select public.is_leader_of('أ', $1)", [U(1)])).rejects.toThrow(/permission denied/);
  });
});
