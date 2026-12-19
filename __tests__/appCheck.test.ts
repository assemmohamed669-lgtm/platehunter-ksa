/**
 * 📤 «مشاركة التشييك» — محمد عفيفي بس، للي هو يختارهم (المالك ١٩ ديسمبر ٢٠٢٦) — `lib/appCheck.ts`.
 *
 * المالك: «عايزين نعمل تعديل بقي عند الادمن محمد عفيفي فقط يبقي فيه ميزة عندة انه يقدر يشارك شيت التشييك اللي بيرفعه
 * عندو في صفحه التسييك او فويس برو … ويختار من قايمه المستركين مين اللي لما يختار اسمه يظهر عندة التشييك دة ولما يرفع
 * كذا ملف تشييك يظهر عند الناس اللي هو اختارها دي وكنهم هما اللي رافعين الملفات دي».
 * قراراته: «ملف المندوب يكسب» · لو اتشال من القايمة/عفيفي مسح ⇒ «تفضل عنده» · القايمة = «كل المشتركين» · عفيفي يشوف
 * «اللي ظاهر عندة يبقي قدامه علامه صح واللي مش ظاهر علامه خطأ» · و«زر سهمين … يظهر القايمه او يخفيها».
 *
 * (كانت «تشييك البرنامج» لكل الناس ٢٥ أكتوبر واتقفلت ٢٦ أكتوبر #512 — الملفات اللي نزلت ساعتها عمرها ما بتتمسح من هنا.)
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Rec = { key: string; agentId: string; slot: string; fileName: string; headers: string[]; rows: Record<string, string>[]; uploadedAt: string; fileBlob?: Blob; source?: string; appVersion?: string };

const AFIFI = "5659243d-8298-4e6d-88ef-42571491d162";

const m = vi.hoisted(() => {
  const files = new Map<string, Rec>();
  const objects = new Map<string, Blob>();
  const state = {
    uid: "u-agent" as string | null,
    profile: { role: "agent", is_super: false, email: "agent@x.com" } as Record<string, unknown>,
    set: null as null | { version: string; files: unknown[]; updated_at: string; recipients: string[] },
    setError: null as null | { message: string },
    status: new Map<string, Record<string, unknown>>(),
    clock: Date.parse("2026-12-19T10:00:00Z"),
    rpcCalls: [] as { fn: string; args: Record<string, unknown> }[],
    people: [] as { id: string; username: string; team: string | null }[],
    report: [] as Record<string, unknown>[],
  };
  const tables = new Map<string, { headers: string[]; rows: Record<string, string>[] }>();
  return { files, objects, state, tables, notify: vi.fn() };
});

vi.mock("@/lib/idb", () => ({
  getUploadedFile: vi.fn(async (_a: string, slot: string) => m.files.get(`local:${slot}`) ?? null),
  saveUploadedFile: vi.fn(async (r: Rec) => { m.files.set(r.key, r); }),
  deleteUploadedFile: vi.fn(async (_a: string, slot: string) => { m.files.delete(`local:${slot}`); }),
}));
vi.mock("@/lib/checkSheetSync", () => ({ notifyCheckSheetChanged: m.notify }));
vi.mock("@/lib/authSession", () => ({ currentSession: vi.fn(async () => ({ userId: m.state.uid, signedOut: !m.state.uid })) }));
vi.mock("@/lib/excel", () => ({
  parseExcelFile: vi.fn(async (f: File) => {
    const t = m.tables.get(f.name);
    if (!t) throw new Error("bad file");
    return t;
  }),
}));
vi.mock("@/lib/supabaseClient", () => {
  const from = (table: string) => {
    const q = {
      select: () => q,
      eq: () => q,
      single: async () => (table === "profiles" ? { data: m.state.profile, error: null } : { data: null, error: null }),
      maybeSingle: async () => {
        if (table !== "app_check_set") return { data: null, error: null };
        if (m.state.setError) return { data: null, error: m.state.setError };
        const s = m.state.set;
        // 🔒 زي RLS بالظبط: الصف بيرجع للناشر + السوبر أدمن + اللي في القايمة بس
        const can = !!s && (m.state.uid === AFIFI || m.state.profile.is_super === true || s.recipients.includes(String(m.state.uid)));
        return { data: can ? s : null, error: null };
      },
      upsert: async (row: Record<string, unknown>) => { m.state.status.set(String(row.agent_id), row); return { error: null }; },
    };
    return q;
  };
  return {
    supabase: {
      from,
      rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
        m.state.rpcCalls.push({ fn, args });
        if (fn === "publish_check_share") {
          if (m.state.uid !== AFIFI) return { data: null, error: { message: "not allowed" } };
          const updated_at = new Date(m.state.clock).toISOString();
          m.state.set = { version: String(args.p_version), files: args.p_files as unknown[], updated_at, recipients: m.state.set?.recipients ?? [] };
          return { data: updated_at, error: null };
        }
        if (fn === "set_check_share_recipients") {
          if (m.state.uid !== AFIFI) return { data: null, error: { message: "not allowed" } };
          const ids = [...new Set(args.p_recipients as string[])];
          m.state.set = m.state.set ? { ...m.state.set, recipients: ids } : { version: "share-start", files: [], updated_at: new Date(m.state.clock).toISOString(), recipients: ids };
          return { data: ids.length, error: null };
        }
        if (fn === "check_share_people") return { data: m.state.people, error: null };
        if (fn === "check_share_report") return { data: m.state.report, error: null };
        return { data: null, error: null };
      }),
      storage: {
        from: () => ({
          upload: vi.fn(async (path: string, blob: Blob) => { m.objects.set(path, blob); return { data: { path }, error: null }; }),
          download: vi.fn(async (path: string) => {
            const b = m.objects.get(path);
            return b ? { data: b, error: null } : { data: null, error: { message: "not found" } };
          }),
          remove: vi.fn(async (paths: string[]) => { for (const p of paths) m.objects.delete(p); return { error: null }; }),
        }),
      },
      channel: () => ({ on: function () { return this; }, subscribe: function () { return this; } }),
      auth: { getSession: vi.fn(async () => ({ data: { session: m.state.uid ? { user: { id: m.state.uid } } : null } })) },
    },
  };
});

import {
  APP_CHECK_PUBLISHER_IDS, CHECK_SHARE_ENABLED, appCheckMode, canPublishAppCheck, canSeeAppCheckReport, appCheckForAllActive,
  planCheckShareSync, userChangeDismisses, classifyCheckShareReport, slotForIndex,
  publishAppCheck, syncAppCheck, onUserCheckChanged, appCheckReceivingNow, setCheckShareRecipients, fetchCheckSharePeople,
  fetchAppCheckReport, startAppCheckSync, getAppCheckState, refreshAppCheckUi,
  __resetAppCheckForTest, __setAppCheckEnabledForTest,
} from "@/lib/appCheck";

const T1 = { headers: ["رقم اللوحة"], rows: [{ "رقم اللوحة": "ابح1234" }, { "رقم اللوحة": "دهل5231" }] };
const T2 = { headers: ["Plate Number"], rows: [{ "Plate Number": "NKD 5678" }] };
const T3 = { headers: ["اللوحه"], rows: [{ "اللوحه": "رسي3367" }] };
m.tables.set("عفيفي ١.xlsx", T1);
m.tables.set("عفيفي ٢.xlsx", T2);
m.tables.set("بتاعي.xlsx", T3);

function put(slot: string, fileName: string, extra: Partial<Rec> = {}) {
  const t = m.tables.get(fileName)!;
  m.files.set(`local:${slot}`, { key: `local:${slot}`, agentId: "local", slot, fileName, headers: t.headers, rows: t.rows, uploadedAt: new Date(m.state.clock).toISOString(), fileBlob: new Blob([fileName]), ...extra });
}
const slots = () => [...m.files.values()].sort((a, b) => (a.slot < b.slot ? -1 : 1)).map((r) => `${r.slot}:${r.fileName}:${r.source ?? "own"}`);

function asAfifi() { m.state.uid = AFIFI; m.state.profile = { role: "admin", is_super: false, email: "afifi@x.com" }; }
function asOwner() { m.state.uid = "u-super"; m.state.profile = { role: "admin", is_super: true, email: "boss@x.com" }; }
function asAgent(uid = "u-agent") { m.state.uid = uid; m.state.profile = { role: "agent", is_super: false, email: `${uid}@x.com` }; }

/** عفيفي يرفع الملفات دي (ويختار القايمة لو اتبعتت)، وبعدين الجهاز يبقى جهاز المندوب `uid` فاضي */
async function afifiPublishes(names: string[], recipients?: string[], uid = "u-agent") {
  asAfifi();
  const mine = new Map(m.files);
  m.files.clear();
  __resetAppCheckForTest();
  if (recipients) await setCheckShareRecipients(recipients);
  names.forEach((n, i) => put(slotForIndex(i), n));
  await publishAppCheck();
  m.files.clear();
  for (const [k, v] of mine) m.files.set(k, v);
  __resetAppCheckForTest();
  asAgent(uid);
}

beforeEach(() => {
  m.files.clear(); m.objects.clear(); m.notify.mockClear();
  m.state.set = null; m.state.setError = null; m.state.status.clear(); m.state.rpcCalls = [];
  m.state.people = []; m.state.report = [];
  m.state.clock = Date.parse("2026-12-19T10:00:00Z");
  try { localStorage.clear(); } catch { /* */ }
  __resetAppCheckForTest();
  __setAppCheckEnabledForTest(null);
});

/* ───────────────────────────── مين ───────────────────────────── */

describe("🔒 محمد عفيفي بس", () => {
  it("الميزة مفتوحة، وعفيفي بس بينشر — لا السوبر أدمن ولا أي أدمن تاني ولا مندوب", () => {
    expect(CHECK_SHARE_ENABLED).toBe(true);
    expect(APP_CHECK_PUBLISHER_IDS).toEqual([AFIFI]);
    expect(canPublishAppCheck({ uid: AFIFI })).toBe(true);
    expect(canPublishAppCheck({ isSuper: true, uid: "u-super" })).toBe(false);
    expect(canPublishAppCheck({ uid: "7b4bc404-50e7-46ad-935f-aa65e293d6b8" })).toBe(false);
    expect(canPublishAppCheck({ uid: null })).toBe(false);
    // الكارت: عفيفي + السوبر أدمن (بيتابع بس)
    expect(canSeeAppCheckReport({ uid: AFIFI })).toBe(true);
    expect(canSeeAppCheckReport({ isSuper: true, uid: "u-super" })).toBe(true);
    expect(canSeeAppCheckReport({ uid: "u-agent" })).toBe(false);
  });

  it("مفيش «للكل» تاني ⇒ ملف المجموعة القديم (teamCheck) شغّال زي ما هو", () => {
    expect(appCheckForAllActive()).toBe(false);
  });

  it("🛑 المفتاح مقفول ⇒ محدش بينشر ولا بيستقبل", async () => {
    __setAppCheckEnabledForTest(false);
    expect(canPublishAppCheck({ uid: AFIFI })).toBe(false);
    asAfifi();
    put("check", "عفيفي ١.xlsx");
    expect(await onUserCheckChanged()).toBeNull();
    expect(m.objects.size).toBe(0);
  });
});

/* ───────────────────────────── القواعد ───────────────────────────── */

describe("📐 القواعد (نقية)", () => {
  const SET = { version: "v2", updatedAt: "2026-12-19T10:00:00Z", recipients: ["u-agent"], files: [{ slot: "check", path: "v2/check", fileName: "a" }, { slot: "check-2", path: "v2/check-2", fileName: "b" }] };
  const app = (v: string, slot = "check") => ({ slot, source: "app", appVersion: v });

  it("مش في القايمة ⇒ ولا حاجة (حتى لو عنده ملفات قديمة من أكتوبر — ماتتلمسش)", () => {
    expect(planCheckShareSync([], SET, "u-other", null)).toBe("none");
    expect(planCheckShareSync([app("old-oct")], null, "u-agent", null)).toBe("none");
  });

  it("في القايمة ومفيش عنده حاجة / عنده نسخة قديمة أو ناقصة من عفيفي ⇒ ينزّل", () => {
    expect(planCheckShareSync([], SET, "u-agent", null)).toBe("apply");
    expect(planCheckShareSync([app("v1")], SET, "u-agent", null)).toBe("apply");
    expect(planCheckShareSync([app("v2")], SET, "u-agent", null)).toBe("apply");
  });

  it("عنده نفس النسخة كاملة ⇒ ولا حاجة", () => {
    expect(planCheckShareSync([app("v2"), app("v2", "check-2")], SET, "u-agent", null)).toBe("none");
  });

  it("✋ ملف المندوب يكسب: عنده ملف رفعه بنفسه ⇒ ملف عفيفي مابينزلش (مهما كان أحدث)", () => {
    expect(planCheckShareSync([{ slot: "check", uploadedAt: "2020-01-01T00:00:00Z" }], SET, "u-agent", null)).toBe("none");
    expect(planCheckShareSync([app("v1"), { slot: "check-2" }], SET, "u-agent", null)).toBe("none");
  });

  it("عفيفي مسح كل ملفاته ⇒ اللي نزل عند الناس يفضل عندهم (مافيش مسح خالص)", () => {
    const empty = { ...SET, version: "v3", files: [] };
    expect(planCheckShareSync([app("v2")], empty, "u-agent", null)).toBe("none");
  });

  it("المندوب مسح ملف من ملفات عفيفي ⇒ نفس النسخة مابترجعش (النسخة الجاية بس)", () => {
    expect(planCheckShareSync([app("v2")], SET, "u-agent", "v2")).toBe("none");
    expect(planCheckShareSync([app("v2")], { ...SET, version: "v3" }, "u-agent", "v2")).toBe("apply");
  });

  it("userChangeDismisses: شال ملف من ملفات عفيفي ومعندوش ملف بتاعه ⇒ أيوه · مسح ملفه هو ⇒ لأ (ملف عفيفي يرجع)", () => {
    expect(userChangeDismisses([app("v2"), app("v2", "check-2")], [app("v2")])).toBe(true);
    expect(userChangeDismisses([app("v2")], [])).toBe(true);
    expect(userChangeDismisses([{ slot: "check" }], [])).toBe(false);
    expect(userChangeDismisses([app("v2")], [{ slot: "check" }, app("v2", "check-2")])).toBe(false);
    expect(userChangeDismisses(null, [])).toBe(false);
  });

  it("الوضع: مفيش ⇒ none · من عفيفي ⇒ app · أي ملف بتاعه ⇒ own", () => {
    expect(appCheckMode([])).toBe("none");
    expect(appCheckMode([app("v1")])).toBe("app");
    expect(appCheckMode([app("v1"), { slot: "check-2" }])).toBe("own");
  });
});

/* ───────────────────────────── عفيفي ───────────────────────────── */

describe("📤 عفيفي بيرفع ويختار", () => {
  it("الرفع: الملفات بتطلع للسيرفر بمسار إنجليزي + النسخة بتتسجّل (والقايمة زي ما هي) + ملفاته بتتعلّم", async () => {
    asAfifi();
    await setCheckShareRecipients(["u-agent", "u-2"]);
    put("check", "عفيفي ١.xlsx");
    put("check-2", "عفيفي ٢.xlsx");
    const r = await publishAppCheck();
    expect(r).toMatchObject({ ok: true, files: 2 });
    const call = m.state.rpcCalls.find((c) => c.fn === "publish_check_share")!;
    const files = call.args.p_files as { slot: string; fileName: string; path: string; plates: number }[];
    expect(files.map((f) => [f.slot, f.fileName, f.plates])).toEqual([["check", "عفيفي ١.xlsx", 2], ["check-2", "عفيفي ٢.xlsx", 1]]);
    expect(files[0].path).toMatch(/^[a-z0-9-]+\/check$/);
    for (const f of files) expect(m.objects.has(f.path)).toBe(true);
    expect(m.state.set!.recipients).toEqual(["u-agent", "u-2"]);
    expect(slots()).toEqual(["check:عفيفي ١.xlsx:app", "check-2:عفيفي ٢.xlsx:app"]);
    // الرفع من صفحة التشييك أو Voice PRO بيعدّي من هنا
    put("check-3", "بتاعي.xlsx");
    const r2 = await onUserCheckChanged();
    expect(r2).toMatchObject({ ok: true, files: 3 });
  });

  it("اختيار الناس بيتحفظ على السيرفر — والقايمة من «كل المشتركين»", async () => {
    asAfifi();
    m.state.people = [{ id: "u-1", username: "أحمد", team: "مجموعه عاصم" }, { id: "u-2", username: "سامي", team: null }];
    expect((await fetchCheckSharePeople())?.map((p) => p.username)).toEqual(["أحمد", "سامي"]);
    expect(await setCheckShareRecipients(["u-1", "u-1", "u-2"])).toEqual({ ok: true, count: 2 });
    expect(m.state.rpcCalls.find((c) => c.fn === "set_check_share_recipients")!.args.p_recipients).toEqual(["u-1", "u-2"]);
  });

  it("🛑 السوبر أدمن أو أي حد تاني رفع ملف لنفسه ⇒ مابيتبعتش لحد", async () => {
    asOwner();
    put("check", "بتاعي.xlsx");
    expect(await publishAppCheck()).toBeNull();
    expect(await onUserCheckChanged()).toBeNull();
    expect(m.objects.size).toBe(0);
    expect(m.state.rpcCalls.some((c) => c.fn === "publish_check_share")).toBe(false);
    expect((await setCheckShareRecipients(["u-agent"])).ok).toBe(false);
  });
});

/* ───────────────────────────── المندوب ───────────────────────────── */

describe("📥 عند اللي عفيفي اختارهم", () => {
  it("في القايمة ومعندوش حاجة ⇒ الملفات بتنزل في خانات التشييك كأنه رافعها + الصفحات بتتبلّغ + ✓", async () => {
    await afifiPublishes(["عفيفي ١.xlsx", "عفيفي ٢.xlsx"], ["u-agent"]);
    expect(await syncAppCheck()).toBe(true);
    expect(slots()).toEqual(["check:عفيفي ١.xlsx:app", "check-2:عفيفي ٢.xlsx:app"]);
    expect(m.files.get("local:check")!.rows).toEqual(T1.rows);
    expect(m.notify).toHaveBeenCalled();
    expect(m.state.status.get("u-agent")).toMatchObject({ mode: "app", version: m.state.set!.version, files: 2 });
    expect(getAppCheckState()).toMatchObject({ recipient: true, mode: "app", enabled: true });
  });

  it("🚫 مش في القايمة ⇒ ولا حاجة بتنزل، وملفاته (حتى القديمة من أكتوبر) ماتتلمسش، ومابيبعتش حالته", async () => {
    await afifiPublishes(["عفيفي ١.xlsx"], ["u-agent"], "u-other");
    put("check", "عفيفي ٢.xlsx", { source: "app", appVersion: "oct-old" });
    expect(await syncAppCheck()).toBe(false);
    expect(slots()).toEqual(["check:عفيفي ٢.xlsx:app"]);
    expect(m.state.status.has("u-other")).toBe(false);
    expect(getAppCheckState().enabled).toBe(false);
  });

  it("✋ عنده ملف رفعه بنفسه ⇒ ملف عفيفي مابينزلش · مسح ملفه ⇒ ملف عفيفي ينزل", async () => {
    asAgent();
    put("check", "بتاعي.xlsx", { uploadedAt: "2020-01-01T00:00:00Z" });
    await afifiPublishes(["عفيفي ١.xlsx"], ["u-agent"]);
    expect(await syncAppCheck()).toBe(false);
    expect(slots()).toEqual(["check:بتاعي.xlsx:own"]);
    expect(m.state.status.get("u-agent")).toMatchObject({ mode: "own" });
    m.files.delete("local:check");
    await onUserCheckChanged();
    expect(slots()).toEqual(["check:عفيفي ١.xlsx:app"]);
  });

  it("رفع ملف بنفسه وهو شغّال على ملفات عفيفي ⇒ بيشتغل على بتاعه بس (ملفات عفيفي بتتشال)", async () => {
    await afifiPublishes(["عفيفي ١.xlsx", "عفيفي ٢.xlsx"], ["u-agent"]);
    await syncAppCheck();
    put("check", "بتاعي.xlsx");
    await onUserCheckChanged();
    expect(slots()).toEqual(["check:بتاعي.xlsx:own"]);
    expect(await syncAppCheck()).toBe(false);
  });

  it("مسح ملف من ملفات عفيفي ⇒ مابيرجعش تاني · عفيفي رفع جديد ⇒ الجديد ينزل", async () => {
    await afifiPublishes(["عفيفي ١.xlsx", "عفيفي ٢.xlsx"], ["u-agent"]);
    await syncAppCheck();
    await refreshAppCheckUi();
    m.files.delete("local:check-2");
    await onUserCheckChanged();
    expect(slots()).toEqual(["check:عفيفي ١.xlsx:app"]);
    expect(await syncAppCheck()).toBe(false);
    m.state.clock += 60_000;
    await afifiPublishes(["عفيفي ٢.xlsx"]);
    expect(await syncAppCheck()).toBe(true);
    expect(slots()).toEqual(["check:عفيفي ٢.xlsx:app"]);
  });

  it("عفيفي شاله من القايمة ⇒ الملفات اللي نزلت عنده بتفضل", async () => {
    await afifiPublishes(["عفيفي ١.xlsx"], ["u-agent"]);
    await syncAppCheck();
    asAfifi(); __resetAppCheckForTest();
    expect(await setCheckShareRecipients(["u-2"])).toEqual({ ok: true, count: 1 });
    asAgent(); __resetAppCheckForTest();
    expect(m.state.set!.recipients).toEqual(["u-2"]);
    expect(await syncAppCheck()).toBe(false);
    expect(slots()).toEqual(["check:عفيفي ١.xlsx:app"]);
  });

  it("عفيفي مسح ملفاته ⇒ اللي نزل عنده بيفضل", async () => {
    await afifiPublishes(["عفيفي ١.xlsx"], ["u-agent"]);
    await syncAppCheck();
    await afifiPublishes([]);
    expect(m.state.set!.files).toEqual([]);
    expect(await syncAppCheck()).toBe(false);
    expect(slots()).toEqual(["check:عفيفي ١.xlsx:app"]);
  });

  it("اختاره بعد ما رفع ⇒ الملفات الموجودة بتنزل عنده من غير رفع تاني", async () => {
    await afifiPublishes(["عفيفي ١.xlsx"], []);
    expect(await syncAppCheck()).toBe(false);
    asAfifi(); __resetAppCheckForTest();
    expect(await setCheckShareRecipients(["u-agent"])).toEqual({ ok: true, count: 1 });
    asAgent(); __resetAppCheckForTest();
    expect(await syncAppCheck()).toBe(true);
    expect(slots()).toEqual(["check:عفيفي ١.xlsx:app"]);
  });

  it("🛡️ السيرفر مش بيرد ⇒ ولا حاجة · ملف مابيتقريش ⇒ مابيستبدلش اللي عنده", async () => {
    await afifiPublishes(["عفيفي ١.xlsx"], ["u-agent"]);
    await syncAppCheck();
    m.state.setError = { message: "offline" };
    expect(await syncAppCheck()).toBe(false);
    expect(slots()).toEqual(["check:عفيفي ١.xlsx:app"]);
    m.state.setError = null;
    m.state.set!.files = [{ slot: "check", path: "x/check", fileName: "مكسور.xlsx" }];
    m.state.set!.version = "broken";
    m.objects.set("x/check", new Blob(["?"]));
    expect(await syncAppCheck()).toBe(false);
    expect(slots()).toEqual(["check:عفيفي ١.xlsx:app"]);
  });

  it("ملف المجموعة القديم: بيسكت بس عند اللي شغّال على ملفات عفيفي — عنده ملف بتاعه (أو مش في القايمة) ⇒ زي ما هو", async () => {
    await afifiPublishes(["عفيفي ١.xlsx"], ["u-agent"]);
    expect(await appCheckReceivingNow()).toBe(true);
    put("check", "بتاعي.xlsx");
    expect(await appCheckReceivingNow()).toBe(false);
    m.files.clear();
    asAgent("u-other");
    __resetAppCheckForTest();
    expect(await appCheckReceivingNow()).toBe(false);
    asAfifi();
    __resetAppCheckForTest();
    expect(await appCheckReceivingNow()).toBe(false);
  });
});

/* ───────────────────────────── الكارت ───────────────────────────── */

describe("✓/✗ قدام كل اسم في كارت عفيفي", () => {
  const set = { version: "v9", updatedAt: "2026-12-19T10:00:00Z", recipients: [], files: [{ slot: "check", path: "v9/check", fileName: "a" }, { slot: "check-2", path: "v9/check-2", fileName: "b" }] };
  const row = (agent_id: string, mode: string | null, version: string | null, files: number | null = 2) =>
    ({ agent_id, username: agent_id, mode, version, files, updated_at: null, last_seen: null });

  it("✓ = آخر نسخة كاملة عنده · ✗ بالسبب: ملفه هو · نسخة قديمة · مسح ملف · مسحهم · مافتحش البرنامج", () => {
    const r = classifyCheckShareReport(
      [row("a", "app", "v9"), row("b", "own", null), row("c", "app", "v8"), row("d", "app", "v9", 1), row("e", "none", null), row("f", null, null)],
      set,
    );
    expect(r.map((x) => [x.row.agent_id, x.ok])).toEqual([["a", true], ["b", false], ["c", false], ["d", false], ["e", false], ["f", false]]);
    const why = Object.fromEntries(r.map((x) => [x.row.agent_id, x.reason]));
    expect(why.b).toMatch(/رفعه بنفسه/);
    expect(why.c).toMatch(/لسه/);
    expect(why.d).toMatch(/مسح/);
    expect(why.e).toMatch(/مسح/);
    expect(why.f).toMatch(/مافتحش/);
  });

  it("لسه مفيش ملف مرفوع ⇒ كله ✗", () => {
    const r = classifyCheckShareReport([row("a", "app", "v9")], { ...set, files: [] });
    expect(r[0].ok).toBe(false);
  });

  it("التقرير من السيرفر (اللي في القايمة بس)", async () => {
    await afifiPublishes(["عفيفي ١.xlsx"], ["u-agent"]);
    asAfifi();
    m.state.report = [row("u-agent", "app", m.state.set!.version, 1)];
    const rep = await fetchAppCheckReport();
    expect(rep?.rows.map((x) => x.ok)).toEqual([true]);
    expect(rep?.set?.recipients).toEqual(["u-agent"]);
  });
});

/* ───────────────────────────── التوصيل ───────────────────────────── */

describe("🔌 التوصيل", () => {
  const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8").replace(/\r\n/g, "\n");

  it("اللياوت بيشغّل المزامنة بعد ما يعرف الحساب", () => {
    expect(read("app/(app)/layout.tsx")).toMatch(/startAppCheckSync\(userId\);/);
  });

  it("الرفع/المسح بالإيد في التشييك وVoice PRO والتسجيل وواتساب بيبلّغ", () => {
    expect(read("lib/checkFileOps.ts").match(/void onUserCheckChanged\(\)/g)?.length).toBe(2);
    expect(read("app/(app)/instant-check/page.tsx").match(/void onUserCheckChanged\(\)/g)?.length ?? 0).toBeGreaterThanOrEqual(4);
    expect(read("app/(app)/registration-v2/page.tsx").match(/void onUserCheckChanged\(\)/g)?.length).toBe(2);
    expect(read("components/IncomingExcelHandler.tsx")).toMatch(/void onUserCheckChanged\(\)/);
  });

  it("الكارت تحت صفحة التشييك والعلامة في التشييك وVoice PRO", () => {
    const ic = read("app/(app)/instant-check/page.tsx");
    expect(ic).toMatch(/<AppCheckBadge \/>/);
    expect(ic).toMatch(/<AppCheckReportCard \/>/);
    expect(read("app/(app)/registration-v2/page.tsx")).toMatch(/<AppCheckBadge \/>/);
  });

  it("ملف المجموعة القديم مابيتخانقش", () => {
    const tc = read("lib/teamCheck.ts");
    expect(tc).toMatch(/if \(await appCheckReceivingNow\(\)\) return false;/);
    expect(tc).toMatch(/if \(appCheckForAllActive\(\)\) return null;/);
  });

  it("الكارت: ✓/✗ + زرار السهمين (اظهر/اخفي القايمة) + اختيار الناس لعفيفي بس", () => {
    const c = read("components/AppCheckReportCard.tsx");
    expect(c).toMatch(/ChevronDown/);
    expect(c).toMatch(/ChevronUp/);
    expect(c).toMatch(/aria-expanded=\{listOpen\}/);
    expect(c).toMatch(/LIST_OPEN_KEY/);
    expect(c).toMatch(/s\.publisher && \(/);
    expect(c).toMatch(/setCheckShareRecipients\(/);
    expect(c).toMatch(/fetchCheckSharePeople\(/);
  });

  it("SQL: القايمة + الناشر عفيفي بس + RLS للي في القايمة + المخزن + الدوال", () => {
    const s = read("docs/sql/check-share.sql");
    for (const x of [
      "add column recipients uuid[] not null default '{}'",
      `'${AFIFI}'::uuid`,
      "create or replace function public.publish_check_share(",
      "create or replace function public.set_check_share_recipients(",
      "create or replace function public.check_share_people()",
      "create or replace function public.check_share_report()",
      "create policy \"check share readers\" on public.app_check_set",
      "create policy \"check share reads files\" on storage.objects",
      "create policy \"check share publisher uploads\" on storage.objects",
      "grant execute on function public.publish_check_share(text, jsonb) to authenticated",
    ]) expect(s).toContain(x);
    // النشر القديم (أي أدمن، لكل الناس) اتقفل
    expect(s).toMatch(/create or replace function public\.publish_app_check\([\s\S]*?raise exception 'closed'/);
    // مابيمسحش ملفات حد ومابيعدّلش جداول تانية
    expect(s).not.toMatch(/delete from public\./i);
  });
});

describe("🖥️ البداية", () => {
  it("عفيفي ⇒ الشاشة «بيرفع» من غير مزامنة · المندوب اللي مش في القايمة ⇒ مفيش علامة", async () => {
    asAfifi();
    await setCheckShareRecipients(["u-1", "u-2"]);
    __resetAppCheckForTest();
    const stop = startAppCheckSync(AFIFI);
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(getAppCheckState()).toMatchObject({ enabled: true, publisher: true, reporter: true });
    stop();
    asAgent("u-nobody");
    __resetAppCheckForTest();
    const stop2 = startAppCheckSync("u-nobody");
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(getAppCheckState().enabled).toBe(false);
    stop2();
  });
});
