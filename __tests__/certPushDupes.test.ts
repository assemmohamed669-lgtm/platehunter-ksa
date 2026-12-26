import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  certPushTick, buildCertPushDupeText, countCertDupes, certDupeKey, CERT_PUSH_DUPES_FOR_ALL, CERT_PUSH_READ_WAIT_MS,
  type CertPushDeps,
} from "@/lib/certPush";

/**
 * 🔁 المكرر في إشعار الشهايد — المالك (٢٦ ديسمبر ٢٠٢٦): «في اشعار محمد يطلع اشعار انه نزل 182 منهم 43 مكررين بس طبعا
 * ميذكرش من عند مين».
 */
const c = (plate: string, certDate = "13/12/2026", bank = "بنك الرياض") => ({ plate, certDate, bank });

describe("✉️ النص", () => {
  it("🔴 العدد كله ومنهم كام مكرر — والسطر التاني شركات مش إيميلات", () => {
    const rows = [...Array(120).fill("بنك الرياض"), ...Array(62).fill("تمويل الاولى")];
    expect(buildCertPushDupeText(rows, 43)).toEqual({ title: "📄 نزل ١٨٢ شهادة · منهم ٤٣ مكررين", body: "بنك الرياض ١٢٠ · تمويل الاولى ٦٢" });
  });
  it("مفيش مكرر ⇒ «شهادة جديدة» زي الأول", () => {
    expect(buildCertPushDupeText(["بنك الرياض", "بنك الرياض"], 0)?.title).toBe("📄 نزل ٢ شهادة جديدة");
    expect(buildCertPushDupeText(["بنك الرياض"], 0)?.title).toBe("📄 نزلت شهادة جديدة");
  });
  it("واحدة مكررة", () => {
    expect(buildCertPushDupeText(["أ", "أ", "أ"], 1)?.title).toBe("📄 نزل ٣ شهادة · منهم واحدة مكررة");
  });
  it("🔴 كلهم مكررين ⇒ مفيش إشعار", () => expect(buildCertPushDupeText(["أ", "أ"], 2)).toBeNull());
  it("شركة مش معروفة ⇒ مابتتكتبش", () => expect(buildCertPushDupeText(["", ""], 0)?.body).toBe("اضغط وافرز عليها"));
});

describe("🔎 إيه اللي يتحسب مكرر", () => {
  it("🔴 نفس اللوحة + التاريخ + الشركة نزلت قبل كده", () => {
    expect(countCertDupes([c("سرح5771"), c("اسي1147")], new Set([certDupeKey(c("سرح5771"))]))).toBe(1);
  });
  it("🔴 اتجددت (تاريخ تاني) ⇒ جديدة · شركة تانية ⇒ جديدة", () => {
    const old = new Set([certDupeKey(c("سرح5771", "14/09/2026"))]);
    expect(countCertDupes([c("سرح5771", "26/10/2026"), c("سرح5771", "14/09/2026", "مصرف الراجحي")], old)).toBe(0);
  });
  it("مرتين في نفس الدفعة ⇒ التانية مكررة", () => expect(countCertDupes([c("سرح5771"), c("سرح5771")], new Set())).toBe(1));
  it("🔴 ماتقرتش (من غير لوحة أو تاريخ) ⇒ جديدة دايماً", () => {
    expect(countCertDupes([c(""), c(""), c("سرح5771", ""), c("سرح5771", "")], new Set([""]))).toBe(0);
  });
});

const T = (m: number) => new Date(Date.UTC(2026, 11, 26, 9, m)).toISOString();
function run(o: Partial<CertPushDeps> = {}, now = 30) {
  const sent: string[] = [];
  const d: CertPushDeps = {
    now: () => new Date(Date.UTC(2026, 11, 26, 9, now)), today: () => "2026-12-26",
    readMark: async () => T(0), newest: async () => T(20), claim: async () => true,
    uploadersBetween: async () => ["mani@x", "mani@x", "mani@x"],
    recipients: async () => [{ url: "/wanted", tokens: ["agent"] }, { url: "/wanted", tokens: ["super"], dupes: true }],
    batch: async () => ({ banks: ["بنك الرياض", "بنك الرياض", "بنك الرياض"], dupes: 2 }),
    send: async (t, p) => { sent.push(`${t[0]}: ${p.title} | ${p.body}`); return { sent: 1, dead: [] }; },
    dropDead: async () => {}, ...o,
  };
  return certPushTick(d).then((r) => ({ r, sent }));
}
describe("🔁 الدورة — السوبر أدمن الأول", () => {
  const OLD = "agent: 📄 نزل ٣ شهادة جديدة | mani@x ٣";
  it("لسه للسوبر أدمن بس", () => expect(CERT_PUSH_DUPES_FOR_ALL).toBe(false));
  it("🔴 السوبر بالمكرر، والمندوب نفس الأول بالحرف", async () => {
    expect((await run()).sent).toEqual([OLD, "super: 📄 نزل ٣ شهادة · منهم ٢ مكررين | بنك الرياض ٣"]);
  });
  it("🔴 كلها مكررة ⇒ السوبر مايجيلوش، والمندوب زي الأول", async () => {
    expect((await run({ batch: async () => ({ banks: ["أ", "أ", "أ"], dupes: 3 }) })).sent).toEqual([OLD]);
  });
  it("🔴 حساب المكرر وقع ⇒ الإشعار مايضيعش (النص القديم)", async () => {
    expect((await run({ batch: async () => { throw new Error("x"); } })).sent).toEqual([OLD, "super: 📄 نزل ٣ شهادة جديدة | mani@x ٣"]);
  });
  it("محدش عايز المكرر ⇒ مابنحسبوش أصلاً", async () => {
    const batch = vi.fn();
    await run({ batch, recipients: async () => [{ url: "/wanted", tokens: ["agent"] }] });
    expect(batch).not.toHaveBeenCalled();
  });
  it("🔴 لسه شهايد ماتقرتش ⇒ يستنى من غير ما ياخد العلامة، وليه حد أقصى", async () => {
    const claim = vi.fn(async () => true);
    expect((await run({ claim, unread: async () => 5 })).r.action).toBe("wait");
    expect(claim).not.toHaveBeenCalled();
    expect((await run({ unread: async () => 0 })).r.action).toBe("send");
    expect((await run({ unread: async () => { throw new Error("x"); } })).r.action).toBe("send");
    expect((await run({ unread: async () => 5 }, 20 + CERT_PUSH_READ_WAIT_MS / 60_000)).r.action).toBe("send");
  });
});

// ── التوصيل بالداتابيز: جدول صغير في الذاكرة ──
type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
const asked: string[] = [];
function from(name: string) {
  asked.push(name);
  let rows = [...(tables[name] ?? [])];
  let head = false;
  let patch: Row | null = null;   // بيتطبق في الآخر بعد كل الشروط (زي الداتابيز)
  const b: Record<string, unknown> = {
    select: (_c: string, o?: { head?: boolean }) => { head = !!o?.head; return b; },
    eq: (k: string, v: unknown) => { rows = rows.filter((r) => r[k] === v); return b; },
    gt: (k: string, v: string) => { rows = rows.filter((r) => String(r[k]) > v); return b; },
    lte: (k: string, v: string) => { rows = rows.filter((r) => String(r[k]) <= v); return b; },
    in: (k: string, v: unknown[]) => { rows = rows.filter((r) => v.includes(r[k])); return b; },
    is: () => b, delete: () => b, limit: (n: number) => { rows = rows.slice(0, n); return b; },
    update: (v: Row) => { patch = v; return b; },
    order: (k: string, o?: { ascending?: boolean }) => { rows.sort((x, y) => (String(x[k]) < String(y[k]) ? -1 : 1) * (o?.ascending === false ? -1 : 1)); return b; },
    range: (a: number, z: number) => { rows = rows.slice(a, z + 1); return b; },
    maybeSingle: async () => ({ data: rows[0] ? { ...rows[0] } : null, error: null }),
    then: (res: (v: unknown) => void) => {
      if (patch) rows.forEach((r) => Object.assign(r, patch));
      res({ data: head ? null : rows, count: rows.length, error: null });
    },
  };
  return b;
}
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: { from: (t: string) => from(t) } }));
const pushed: string[] = [];
vi.mock("@/lib/fcm", () => ({ sendPush: async (t: string[], p: { title: string; body: string }) => { pushed.push(`${t.join(",")}: ${p.title} | ${p.body}`); return { sent: t.length, dead: [] }; } }));

describe("🧪 زرار «جرّب إشعار الشهايد»", () => {
  it("🔴 على أجهزة السوبر ⇒ الشكل الجديد (مثال لو مفيش شهايد النهارده)", async () => {
    const { certPushPreview } = await import("@/lib/certPush");
    expect(certPushPreview({ banks: [], dupes: 0 }).title).toBe("📄 نزل ١٨٢ شهادة · منهم ٤٣ مكررين");
    expect(certPushPreview({ banks: ["أ", "أ", "ب"], dupes: 1 }).title).toBe("📄 نزل ٣ شهادة · منهم واحدة مكررة");
    expect(certPushPreview({ banks: ["أ", "أ"], dupes: 2 }).title).toBe("📄 نزل ٢ شهادة كلهم مكررين (مايتبعتش إشعار)");
  });
});

describe("🗄️ من الجداول للإشعار", () => {
  const cert = (i: number, at: number, plate: string, o: Row = {}) =>
    ({ file_id: `f${i}`, day: "2026-12-26", created_at: T(at), uploader: "mani@x", plate, cert_date: "24/12/2026", bank: "بنك الرياض", parsed: true, ...o });
  beforeEach(() => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(T(30)));
    pushed.length = 0; asked.length = 0;
    const certs = [cert(1, -3000, "سرح5771"), cert(2, 0, "اسي1147"), cert(3, 10, "سرح5771"), cert(4, 11, "اسي1147"), cert(5, 12, "رحع7726"), cert(6, 13, "رحع7726", { cert_date: "25/12/2026" })];
    tables = {
      cert_daily: certs.map((r) => ({ ...r })), cert_push_state: [{ id: 1, last_created_at: T(0) }],
      cert_daily_private: certs.map((r) => ({ ...r })), cert_push_state_private: [{ id: 1, last_created_at: T(0) }],
      cert_private_access: [],
      profiles: [{ id: "S", role: "admin", is_super: true, is_active: true }, { id: "A", role: "agent", is_active: true, subscription_end: "2027-01-01" }],
      device_tokens: [{ agent_id: "S", token: "tS" }, { agent_id: "A", token: "tA" }],
    };
    return () => vi.useRealTimers();
  });
  it("🔴 السوبر «٤ منهم ٢ مكررين»، والمندوب النص القديم", async () => {
    const { runCertPush } = await import("@/lib/certPushStore");
    await runCertPush();
    expect(pushed.sort()).toEqual(["tA: 📄 نزل ٤ شهادة جديدة | mani@x ٤", "tS: 📄 نزل ٤ شهادة · منهم ٢ مكررين | بنك الرياض ٤"]);
  });
  it("🔴 إيميل محمد: شهادة لسه ماتقرتش مابتأخّرش إشعار المناديب", async () => {
    tables.cert_daily[5].parsed = false;
    const { runCertPush } = await import("@/lib/certPushStore");
    expect((await runCertPush()).action).toBe("send");
  });
  it("🔒 الشهايد الخاصة: من جدولها بس", async () => {
    tables.cert_private_access = [{ agent_id: "S", mode: "private_only" }];
    const { runCertPush } = await import("@/lib/certPushStore");
    await runCertPush("private");
    expect(pushed).toEqual(["tS: 📄 نزل ٤ شهادة · منهم ٢ مكررين | بنك الرياض ٤"]);
    expect(asked).not.toContain("cert_daily");
  });
});
