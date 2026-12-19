import { describe, it, expect } from "vitest";
import { makeGroupDb, asUser, sqlFile, U } from "./helpers/groupSqlDb";

/** 🗄️ docs/sql/group-member-privacy.sql على Postgres حقيقي: بيتشغّل مرتين من غير أخطاء، مقفول للكل، والعضو بيقراه. */
const SQL = sqlFile("group-member-privacy.sql");

describe("🗄️ «الموقع للمسئولين بس» — ملف الـSQL", { timeout: 60_000 }, () => {
  it("🔴 مرتين من غير أخطاء، والافتراضي مقفول لكل المجموعات (مفيش حاجة بتتغيّر)", async () => {
    const db = await makeGroupDb();
    await db.exec(`insert into public.group_settings (team, leader_id) values ('أ', '${U(1)}')`);
    await db.exec(SQL);
    await db.exec(SQL);
    const r = await db.query<{ lock_member_location: boolean }>(`select lock_member_location from public.group_settings where team = 'أ'`);
    expect(r.rows).toEqual([{ lock_member_location: false }]);
    await db.exec(`insert into public.group_settings (team) values ('ب')`);
    const b = await db.query<{ lock_member_location: boolean }>(`select lock_member_location from public.group_settings where team = 'ب'`);
    expect(b.rows).toEqual([{ lock_member_location: false }]);
  });
  it("🔴 العضو بيقرا المفتاح بتاع مجموعته (عشان القفل يوصله) — ومايقدرش يغيّره", async () => {
    const db = await makeGroupDb();
    await db.exec(`insert into public.profiles (id, team) values ('${U(1)}', 'أ'), ('${U(2)}', 'أ')
      on conflict (id) do update set team = excluded.team`);
    await db.exec(`insert into public.group_settings (team, leader_id) values ('أ', '${U(1)}')`);
    await db.exec(SQL);
    await db.exec(`update public.group_settings set lock_member_location = true where team = 'أ'`);
    const seen = await asUser<{ lock_member_location: boolean }>(db, U(2), `select lock_member_location from public.group_settings`);
    expect(seen).toEqual([{ lock_member_location: true }]);
    await expect(asUser(db, U(2), `update public.group_settings set lock_member_location = false`)).rejects.toThrow();
  });
});
