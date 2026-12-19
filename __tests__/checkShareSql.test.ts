import { describe, it, expect } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { makeGroupDb, asUser, sqlFile, U } from "./helpers/groupSqlDb";

/**
 * 📤 `docs/sql/check-share.sql` على Postgres حقيقي (PGlite) — فوق `app-check.sql` (اللي اتشغّل على Supabase ٢٥ أكتوبر).
 * قبل ما المالك يشغّله: بيتشغّل من غير أخطاء، ومرتين من غير ما يبوّظ حاجة، والصلاحيات زي ما المالك طلب بالظبط.
 */
const AFIFI = "5659243d-8298-4e6d-88ef-42571491d162";
const SUPER = U(90);
const OTHER_ADMIN = U(91);
const A1 = U(1);
const A2 = U(2);
const A3 = U(3);

/** زي asUser بس بيحفظ (commit) */
async function act<T = Record<string, unknown>>(db: PGlite, uid: string, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec("begin");
  try {
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role: "authenticated" })]);
    await db.exec("set local role authenticated");
    const r = await db.query<T>(sql, params);
    await db.exec("commit");
    return r.rows;
  } catch (e) {
    await db.exec("rollback");
    throw e;
  }
}

async function ready(opts: { octoberSet?: boolean } = {}): Promise<PGlite> {
  const db = await makeGroupDb();
  // اللي موجود على Supabase: أعمدة profiles + مخزن storage + قناة realtime
  await db.exec(`
    alter table public.profiles add column if not exists is_active boolean, add column if not exists last_seen timestamptz,
      add column if not exists email text;
    create schema if not exists storage;
    create table storage.buckets (id text primary key, name text, public boolean default false);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select, insert, update, delete on storage.objects to authenticated;
    create publication supabase_realtime;
  `);
  await db.query(
    `insert into public.profiles (id, username, team, role, is_super, is_active) values
      ($1, 'محمد عفيفي', null, 'admin', false, true),
      ($2, 'المالك', null, 'admin', true, true),
      ($3, 'أدمن تاني', null, 'admin', false, true),
      ($4, 'أحمد', 'مجموعه عاصم', 'agent', false, true),
      ($5, 'سامي', null, 'agent', false, true),
      ($6, 'متوقف', null, 'agent', false, false)`,
    [AFIFI, SUPER, OTHER_ADMIN, A1, A2, A3],
  );
  await db.exec(sqlFile("app-check.sql"));
  if (opts.octoberSet) {
    // نسخة ٢٦ أكتوبر القديمة (قبل القفل)
    await db.exec(`insert into public.app_check_set (id, version, files, updated_by) values (1, 'oct-26', '[{"slot":"check","path":"oct-26/check","fileName":"Copy of Vehicles Details For Repo-83.xlsx"}]'::jsonb, null)`);
    await db.exec(`insert into storage.objects (bucket_id, name) values ('app-check', 'oct-26/check')`);
  }
  await db.exec(sqlFile("check-share.sql"));
  return db;
}

const files = (n: number) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ slot: i ? `check-${i + 1}` : "check", path: `v1/${i ? `check-${i + 1}` : "check"}`, fileName: `f${i}.xlsx` })));

describe("🗄️ check-share.sql على Postgres حقيقي", () => {
  it("بيتشغّل من غير أخطاء — ونسخة أكتوبر القديمة بتتصفّر أول مرة (عشان ماتنزلش عند حد لما عفيفي يختاره)", async () => {
    const db = await ready({ octoberSet: true });
    const r = await db.query<{ version: string; files: unknown[]; recipients: string[] }>("select version, files, recipients from public.app_check_set");
    expect(r.rows).toEqual([{ version: "share-start", files: [], recipients: [] }]);
  });

  it("بيتشغّل مرتين من غير ما يبوّظ حاجة — القايمة والملفات اللي عفيفي رفعها بتفضل", async () => {
    const db = await ready();
    await act(db, AFIFI, "select public.set_check_share_recipients($1::uuid[])", [[A1, A2]]);
    await act(db, AFIFI, "select public.publish_check_share('v1', $1::jsonb)", [files(2)]);
    await db.exec(sqlFile("check-share.sql"));
    const r = await db.query<{ version: string; n: number; recipients: string[] }>("select version, jsonb_array_length(files) as n, recipients from public.app_check_set");
    expect(r.rows[0].version).toBe("v1");
    expect(r.rows[0].n).toBe(2);
    expect([...r.rows[0].recipients].sort()).toEqual([A1, A2].sort());
  });

  it("🔒 الصف بيتقري للي في القايمة + عفيفي + السوبر أدمن بس — أي حد تاني ولا حاجة", async () => {
    const db = await ready();
    await act(db, AFIFI, "select public.set_check_share_recipients($1::uuid[])", [[A1]]);
    await act(db, AFIFI, "select public.publish_check_share('v1', $1::jsonb)", [files(1)]);
    const see = async (uid: string) => (await asUser(db, uid, "select version from public.app_check_set")).length;
    expect(await see(A1)).toBe(1);
    expect(await see(AFIFI)).toBe(1);
    expect(await see(SUPER)).toBe(1);
    expect(await see(A2)).toBe(0);
    expect(await see(OTHER_ADMIN)).toBe(0);
  });

  it("🔒 الرفع والاختيار لعفيفي بس — السوبر أدمن وأي أدمن تاني بيترفضوا، والنشر القديم «للكل» مقفول", async () => {
    const db = await ready();
    for (const uid of [SUPER, OTHER_ADMIN, A1]) {
      await expect(act(db, uid, "select public.publish_check_share('x', '[]'::jsonb)")).rejects.toThrow(/not allowed/);
      await expect(act(db, uid, "select public.set_check_share_recipients($1::uuid[])", [[A1]])).rejects.toThrow(/not allowed/);
    }
    for (const uid of [AFIFI, SUPER, OTHER_ADMIN]) {
      await expect(act(db, uid, "select public.publish_app_check('x', '[]'::jsonb)")).rejects.toThrow(/closed/);
    }
  });

  it("الاختيار: حسابات موجودة بس، من غير تكرار، ومن غير عفيفي نفسه — والرفع مابيغيّرش القايمة", async () => {
    const db = await ready();
    const n = await act<{ n: number }>(db, AFIFI, "select public.set_check_share_recipients($1::uuid[]) as n", [[A1, A1, A2, AFIFI, U(77)]]);
    expect(n[0].n).toBe(2);
    await act(db, AFIFI, "select public.publish_check_share('v2', $1::jsonb)", [files(1)]);
    const r = await db.query<{ recipients: string[] }>("select recipients from public.app_check_set");
    expect([...r.rows[0].recipients].sort()).toEqual([A1, A2].sort());
  });

  it("«كل المشتركين»: المفعّلين بس من غير عفيفي — والمندوب مابيشوفش القايمة", async () => {
    const db = await ready();
    const p = await asUser<{ username: string }>(db, AFIFI, "select username from public.check_share_people()");
    expect(p.map((x) => x.username).sort()).toEqual(["أحمد", "أدمن تاني", "المالك", "سامي"].sort());
    expect(await asUser(db, A1, "select * from public.check_share_people()")).toEqual([]);
  });

  it("✓/✗: التقرير = اللي في القايمة بس + حالة كل واحد — لعفيفي والسوبر أدمن بس", async () => {
    const db = await ready();
    await act(db, AFIFI, "select public.set_check_share_recipients($1::uuid[])", [[A1, A2]]);
    await act(db, A1, "insert into public.app_check_status (agent_id, mode, version, files) values ($1, 'app', 'v1', 1)", [A1]);
    const rep = await asUser<{ username: string; mode: string | null }>(db, AFIFI, "select username, mode from public.check_share_report()");
    expect(rep.map((x) => [x.username, x.mode]).sort()).toEqual([["أحمد", "app"], ["سامي", null]].sort());
    expect((await asUser(db, SUPER, "select * from public.check_share_report()")).length).toBe(2);
    expect(await asUser(db, A1, "select * from public.check_share_report()")).toEqual([]);
  });

  it("🔒 الملفات نفسها: اللي في القايمة بيقراها، أي حد تاني لأ · عفيفي بس بيرفع ويمسح", async () => {
    const db = await ready();
    await act(db, AFIFI, "select public.set_check_share_recipients($1::uuid[])", [[A1]]);
    await act(db, AFIFI, "insert into storage.objects (bucket_id, name) values ('app-check', 'v1/check')");
    const read = async (uid: string) => (await asUser(db, uid, "select name from storage.objects where bucket_id = 'app-check'")).length;
    expect(await read(A1)).toBe(1);
    expect(await read(SUPER)).toBe(1);
    expect(await read(A2)).toBe(0);
    expect(await read(OTHER_ADMIN)).toBe(0);
    await expect(act(db, OTHER_ADMIN, "insert into storage.objects (bucket_id, name) values ('app-check', 'x/check')")).rejects.toThrow(/row-level security/);
    await expect(act(db, SUPER, "insert into storage.objects (bucket_id, name) values ('app-check', 'x/check')")).rejects.toThrow(/row-level security/);
    // مسح من غير عفيفي ⇒ مابيمسحش حاجة
    await act(db, OTHER_ADMIN, "delete from storage.objects where bucket_id = 'app-check'");
    expect(await read(AFIFI)).toBe(1);
    await act(db, AFIFI, "delete from storage.objects where bucket_id = 'app-check'");
    expect(await read(AFIFI)).toBe(0);
  });

  it("المندوب بيبعت حالته (✓/✗) عادي بعد التعديل", async () => {
    const db = await ready();
    await act(db, A2, "insert into public.app_check_status (agent_id, mode, version, files) values ($1, 'own', null, 1)", [A2]);
    await act(db, A2, "update public.app_check_status set mode = 'app', version = 'v1' where agent_id = $1", [A2]);
    const r = await db.query<{ mode: string }>("select mode from public.app_check_status where agent_id = $1", [A2]);
    expect(r.rows[0].mode).toBe("app");
  });
});
