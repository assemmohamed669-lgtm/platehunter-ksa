import { describe, it, expect } from "vitest";
import { groupLeaderIds, isGroupLeader, cleanCoLeaderIds } from "@/lib/groupLeaders";
import { memberLocks, findAlertRecipients, shouldShowFind, NO_LOCKS } from "@/lib/groupLocks";
import { leaderAccess } from "@/lib/memberData";
import { teamDataRole } from "@/lib/teamData";
import { canSeeGroupFile } from "@/lib/groupDataFiles";

/**
 * 👥👥 أكتر من مسئول للمجموعة (المالك ٢٠ ديسمبر ٢٠٢٦) — المسئول التاني بياخد كل صلاحيات المسئول في البرنامج كمان
 * (مش السيرفر بس). مجموعة من غير مسئول تاني ⇒ زي النهارده بالحرف.
 */
const L = "11111111-1111-4111-8111-111111111111";   // المسئول الأساسي
const C = "22222222-2222-4222-8222-222222222222";   // مسئول تاني
const M = "33333333-3333-4333-8333-333333333333";   // عضو
const X = "44444444-4444-4444-8444-444444444444";   // عضو تاني

describe("🔴 groupLeaderIds / isGroupLeader", () => {
  it("المسئول الأساسي الأول وبعده التانيين من غير تكرار", () => {
    expect(groupLeaderIds({ leader_id: L, co_leader_ids: [C, L, C] })).toEqual([L, C]);
  });
  it("🔴 من غير مسئول أساسي ⇒ مفيش مسئولين خالص", () => {
    expect(groupLeaderIds({ leader_id: null, co_leader_ids: [C] })).toEqual([]);
    expect(isGroupLeader({ leader_id: null, co_leader_ids: [C] }, C)).toBe(false);
  });
  it("العمود لسه مش موجود (الـSQL ماتشغّلش) ⇒ الأساسي بس", () => {
    expect(groupLeaderIds({ leader_id: L })).toEqual([L]);
    expect(isGroupLeader({ leader_id: L }, C)).toBe(false);
  });
  it("🔴 المسئول التاني مسئول، والعضو لأ", () => {
    const g = { leader_id: L, co_leader_ids: [C] };
    expect(isGroupLeader(g, L)).toBe(true);
    expect(isGroupLeader(g, C)).toBe(true);
    expect(isGroupLeader(g, M)).toBe(false);
    expect(isGroupLeader(g, null)).toBe(false);
    expect(isGroupLeader(null, L)).toBe(false);
  });
});

describe("🔴 cleanCoLeaderIds — اللي بيتحفظ على السيرفر", () => {
  it("بيشيل الأساسي والمكرر والكلام الغلط", () => {
    expect(cleanCoLeaderIds(L, [C, L, C, "x", 5, null, M])).toEqual([C, M]);
  });
  it("من غير مسئول أساسي ⇒ فاضي", () => {
    expect(cleanCoLeaderIds(null, [C])).toEqual([]);
  });
  it("مش array ⇒ فاضي", () => {
    expect(cleanCoLeaderIds(L, "abc")).toEqual([]);
    expect(cleanCoLeaderIds(L, undefined)).toEqual([]);
  });
  it("حد أقصى ١٠", () => {
    const many = Array.from({ length: 15 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    expect(cleanCoLeaderIds(L, many)).toHaveLength(10);
  });
});

describe("🔴 الأقفال مابتتطبّقش على المسئول التاني", () => {
  const s = { leader_id: L, co_leader_ids: [C], lock_member_records: true, lock_member_sort: true, lock_member_download: true, lock_member_edit: true };
  it("🔴 المسئول التاني ⇒ مفيش أقفال", () => {
    expect(memberLocks(s, { id: C, team: "أ" })).toEqual(NO_LOCKS);
  });
  it("العضو ⇒ مقفول زي الأول", () => {
    expect(memberLocks(s, { id: M, team: "أ" })).toEqual({ records: true, sort: true, download: true, edit: true, location: false });
  });
});

describe("🔴 «إشعار المطلوب للمسئول بس» ⇒ المسئولين كلهم", () => {
  const base = { mateIds: [L, C, M, X], notifyEnabled: true, findsLeaderOnly: true, leaderId: L };
  it("🔴 بيوصل للمسئولين الاتنين", () => {
    expect(findAlertRecipients({ ...base, finderId: M, coLeaderIds: [C] }).sort()).toEqual([L, C].sort());
  });
  it("🔴 المسئول التاني هو اللي لقاها ⇒ للأساسي بس", () => {
    expect(findAlertRecipients({ ...base, finderId: C, coLeaderIds: [C] })).toEqual([L]);
  });
  it("مسئول تاني مش عضو في المجموعة دلوقتي ⇒ مابيوصلوش", () => {
    expect(findAlertRecipients({ ...base, mateIds: [L, M], finderId: M, coLeaderIds: [C] })).toEqual([L]);
  });
  it("من غير مسئولين تانيين ⇒ زي الأول", () => {
    expect(findAlertRecipients({ ...base, finderId: M })).toEqual([L]);
  });
  it("🔴 اللقطة جوّه البرنامج بتظهر للمسئول التاني", () => {
    const s = { leader_id: L, co_leader_ids: [C], finds_leader_only: true };
    expect(shouldShowFind(s, C)).toBe(true);
    expect(shouldShowFind(s, L)).toBe(true);
    expect(shouldShowFind(s, M)).toBe(false);
  });
});

describe("🔴 «إدارة مجموعتي» + ملفات المجموعة", () => {
  it("🔴 leaderAccess: المسئول التاني يدخل صفحة المجموعة (لو مفتوحة)", () => {
    expect(leaderAccess({ leader_id: L, co_leader_ids: [C], leader_page_enabled: true }, C, false)).toBe(true);
    expect(leaderAccess({ leader_id: L, co_leader_ids: [C], leader_page_enabled: false }, C, false)).toBe(false);
    expect(leaderAccess({ leader_id: L, co_leader_ids: [C], leader_page_enabled: true }, M, false)).toBe(false);
  });
  it("🔴 teamDataRole: المسئول التاني «leader» (بيرفع ومابيستقبلش — ملفه مابيتمسحش)", () => {
    expect(teamDataRole({ leaderId: L, coLeaderIds: [C], enabled: true }, C)).toBe("leader");
    expect(teamDataRole({ leaderId: L, coLeaderIds: [C], enabled: true }, M)).toBe("member");
    expect(teamDataRole({ leaderId: L, enabled: true }, C)).toBe("member");
  });
  it("🔴 ملفات الداتا «المجموعة كلها»: اللي رافع الملف مابياخدوش تاني — والأساسي زي الأول", () => {
    const all = { audience: "all", memberIds: [] };
    expect(canSeeGroupFile(all, C, L, C)).toBe(false);   // المسئول التاني رفعه
    expect(canSeeGroupFile(all, C, L, L)).toBe(true);    // الأساسي رفعه ⇒ يوصل للتاني
    expect(canSeeGroupFile(all, L, L, C)).toBe(false);   // الأساسي زي النهارده
    expect(canSeeGroupFile(all, M, L, C)).toBe(true);
    expect(canSeeGroupFile(all, M, L)).toBe(true);
  });
});

// ── التوصيل: كل مكان بيسأل «مسئول؟» بيعدّي على isGroupLeader، والسوبر أدمن بيختار التانيين ──
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const read = (p: string) => readFileSync(path.resolve(__dirname, "..", p), "utf8").replace(/\r\n/g, "\n");
function srcFiles(dir: string): string[] {
  return readdirSync(path.resolve(__dirname, "..", dir)).flatMap((n) => {
    const rel = `${dir}/${n}`;
    if (statSync(path.resolve(__dirname, "..", rel)).isDirectory()) return srcFiles(rel);
    return /\.(ts|tsx)$/.test(n) ? [rel] : [];
  });
}

describe("🔴 التوصيل", () => {
  it("🔴 مفيش مكان في البرنامج بيقارن بالمسئول الأساسي بس", () => {
    const offenders = ["app", "lib", "components"].flatMap(srcFiles).filter((f) => {
      const s = read(f);
      return /\.leader_id\s*[!=]==/.test(s) || /eq\("leader_id"/.test(s);
    });
    expect(offenders).toEqual([]);
  });
  it("🔴 قراءة إعدادات المجموعة اللي بتقرر «مسئول؟» بـ«*» (عشان co_leader_ids ييجي)", () => {
    for (const f of ["lib/teamData.ts", "lib/teamCheck.ts", "components/GroupActivityView.tsx", "components/GroupRecordsView.tsx",
      "components/AppMenu.tsx", "app/api/group/data-files/route.ts", "app/api/group/member-data/route.ts"]) {
      expect(read(f), f).not.toMatch(/from\("group_settings"\)\.select\("(?!\*)[^"]*leader_id/);
      expect(read(f), f).toMatch(/isGroupLeader|leaderAccess|teamDataRole/);
    }
  });
  it("🔴 «إدارة مجموعتي» بتظهر للمسئول التاني (السيرفر بيفلتر بـisGroupLeader)", () => {
    const r = read("app/api/group/leader-settings/route.ts");
    expect(r).toMatch(/r\.leader_page_enabled === true && isGroupLeader\(r as LeaderFields, uid\)/);
  });
  it("🔴 إشعار المطلوب بيبعت للمسئولين التانيين", () => {
    expect(read("app/api/group-push/route.ts")).toMatch(/coLeaderIds: Array\.isArray\(s\?\.co_leader_ids\) \? s\.co_leader_ids : null,/);
  });
  it("🔴 صفحة المجموعات: «+ مسئول تاني» + بيتحفظ + السيرفر بينضّفه", () => {
    const pg = read("app/admin/groups/page.tsx");
    expect(pg).toMatch(/<option value="">\+ مسئول تاني<\/option>/);
    expect(pg).toMatch(/coLeaderIds: next\.leader \? \(next\.coLeaders \?\? \[\]\)\.filter\(\(id\) => id !== next\.leader\) : \[\],/);
    expect(pg).toMatch(/aria-label=\{`شيل «\$\{nameOf\(id\)\}» من المسئولين`\}/);
    const api = read("app/api/admin/group-settings/route.ts");
    expect(api).toMatch(/co_leader_ids: cleanCoLeaderIds\(leaderNow,/);
    expect(api).toMatch(/شغّل ملف docs\/sql\/group-co-leaders\.sql على Supabase الأول\./);
  });
  it("🔴 شيل مسئول تاني من المجموعة ⇒ بيسأل وبيتشال من المسئولين", () => {
    const pg = read("app/admin/groups/page.tsx");
    expect(pg).toMatch(/مسئول تاني — لو اتشال من المجموعة هيتشال من المسئولين كمان\. تكمّل؟/);
    expect(pg).toMatch(/coLeaders: coNow\.filter\(\(id\) => !removedCo\.includes\(id\)\)/);
  });
});
