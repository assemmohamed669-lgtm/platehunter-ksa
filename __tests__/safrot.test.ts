// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";

/**
 * 📧 إيميل الشهايد التالت («سفروت») لكل المشتركين — المالك (٢٦ ديسمبر ٢٠٢٦): «فيه ايميل تاني عايزين نربط … بدون ما يأثر
 * علي الشهايد اللي بتيجي عن طريق ايميل محمد عفيفي … متتكررش»، «في اشعار سفروت يطلع الاشعار عادي بالعدد … لكن في اشعار
 * محمد يطلع انه نزل 182 منهم 43 مكررين بس طبعا ميذكرش من عند مين».
 */
type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
let missing: string[] = [];
const asked: string[] = [];
function from(name: string) {
  asked.push(name);
  let rows = [...(tables[name] ?? [])];
  let head = false;
  let patch: Row | null = null;
  let error = missing.includes(name) ? { code: "42P01", message: `relation "${name}" does not exist` } : null;
  const b: Record<string, unknown> = {
    select: (c: string, o?: { head?: boolean }) => {
      head = !!o?.head;
      if (/bank/.test(c) && missing.includes(`${name}:bank`)) error = { code: "57014", message: "timeout" };
      return b;
    },
    eq: (k: string, v: unknown) => { rows = rows.filter((r) => r[k] === v); return b; },
    gt: (k: string, v: string) => { rows = rows.filter((r) => String(r[k]) > v); return b; },
    gte: (k: string, v: string) => { rows = rows.filter((r) => String(r[k]) >= v); return b; },
    lt: (k: string, v: unknown) => { rows = rows.filter((r) => (r[k] as string) < (v as string)); return b; },
    lte: (k: string, v: string) => { rows = rows.filter((r) => String(r[k]) <= v); return b; },
    in: (k: string, v: unknown[]) => { rows = rows.filter((r) => v.includes(r[k])); return b; },
    like: (k: string, v: string) => { rows = rows.filter((r) => String(r[k]).endsWith(v.replace(/%/g, ""))); return b; },
    is: () => b, delete: () => b, limit: (n: number) => { rows = rows.slice(0, n); return b; },
    update: (v: Row) => { patch = v; return b; },
    order: (k: string, o?: { ascending?: boolean }) => { rows.sort((x, y) => (String(x[k]) < String(y[k]) ? -1 : 1) * (o?.ascending === false ? -1 : 1)); return b; },
    range: (a: number, z: number) => { rows = rows.slice(a, z + 1); return b; },
    maybeSingle: async () => ({ data: error ? null : rows[0] ? { ...rows[0] } : null, error }),
    then: (res: (v: unknown) => void) => {
      if (patch) rows.forEach((r) => Object.assign(r, patch));
      res({ data: error || head ? null : rows, count: rows.length, error });
    },
  };
  return b;
}
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: { from: (t: string) => from(t) } }));
const pushed: string[] = [];
vi.mock("@/lib/fcm", () => ({ sendPush: async (t: string[], p: { title: string; body: string }) => { pushed.push(`${t.join(",")}: ${p.title} | ${p.body}`); return { sent: t.length, dead: [] }; } }));

let user = "S";
vi.mock("@/lib/apiAuth", () => ({ verifySession: async () => user, rateLimit: () => true }));
vi.mock("@/lib/certLink", () => ({ signCertLink: (id: string) => `t-${id}`, verifyCertLink: (t: string) => t.replace(/^t-/, "") }));
vi.mock("@/lib/securityLogServer", () => ({ requestMeta: () => ({ ip: "1.1.1.1" }) }));
const drive: string[] = [];
let archive: { id: string; name: string }[] = [];
vi.mock("@/lib/gdrive", async (orig) => {
  const real = await orig<typeof import("@/lib/gdrive")>();
  const list = async (q: string, token: string) => {
    drive.push(`${token}:${/not 'me' in owners/.test(q) ? "shared" : "all"}`);
    return token === "tok-safrot" && !q.includes("fullText") ? archive : [];
  };
  return {
    ...real,
    getDriveAccessToken: async (s = "main") => `tok-${s}`,
    driveSearch: list,
    driveSearchWithStatus: async (q: string, t: string) => ({ files: await list(q, t), ok: true, truncated: false }),
    driveListPage: async (q: string, token: string) => { drive.push(`list ${token}: ${q}`); return { ok: true, files: [], next: null }; },
    driveDownloadPdf: async (id: string, token: string) => {
      drive.push(`get ${token}:${id}`);
      return (id.startsWith("SAF") ? "tok-safrot" : "tok-main") === token ? new TextEncoder().encode("pdf").buffer : null;
    },
  };
});

const T = (m: number) => new Date(Date.UTC(2026, 11, 26, 9, m)).toISOString();
const DAY = "2026-12-26";
const cert = (id: string, at: number, plate: string, o: Row = {}): Row => ({
  file_id: id, name: `${plate}.pdf`, day: DAY, created_at: T(at), uploader: id.startsWith("SAF") ? "estr@x" : "mani@x", plate, plate_text: plate,
  vin: "", bank: "بنك الرياض", make: "", model: "", year: "", color: "", status: "", cert_date: "24/12/2026", cert_no: "", tenant: "", parsed: true, ...o,
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(T(30)));
  process.env.GDRIVE3_REFRESH_TOKEN = "r3";
  user = "S"; missing = []; archive = []; pushed.length = 0; asked.length = 0; drive.length = 0;
  tables = {
    cert_daily: [], cert_push_state: [{ id: 1, last_created_at: T(0) }],
    cert_daily_safrot: [], cert_push_state_safrot: [{ id: 1, last_created_at: T(0) }],
    cert_private_access: [],
    profiles: [{ id: "S", role: "admin", is_super: true, is_active: true }, { id: "A", role: "agent", is_active: true, subscription_end: "2027-01-01" }],
    device_tokens: [{ agent_id: "S", token: "tS" }, { agent_id: "A", token: "tA" }],
  };
});
afterEach(() => { vi.useRealTimers(); delete process.env.GDRIVE3_REFRESH_TOKEN; });

describe("👀 مين بيشوف سفروت", () => {
  const sees = async (u: string, m: "private_only" | "both" | null = null) => (await import("@/lib/safrotAccess")).seesSafrot(u, m);
  it("🔴 السوبر أدمن بس لحد ما المالك يجرّب", async () => {
    expect((await import("@/lib/safrot")).SAFROT_FOR_ALL).toBe(false);
    expect(await sees("S")).toBe(true);
    expect(await sees("A")).toBe(false);
  });
  it("🔴 المختار «الجديد بس» ⇒ لأ", async () => expect(await sees("S", "private_only")).toBe(false));
  it("🔴 المفتاح لسه ماتحطش ⇒ لأ، من غير أي سؤال للداتابيز", async () => {
    delete process.env.GDRIVE3_REFRESH_TOKEN;
    expect(await sees("S")).toBe(false);
    expect(asked).toEqual([]);
  });
});

describe("🔔 الإشعار", () => {
  const push = async (s: "main" | "safrot") => (await import("@/lib/certPushStore")).runCertPush(s);
  it("🔴 سفروت: العدد عادي، للسوبر بس، وعمره ما يكتب الإيميل", async () => {
    tables.cert_daily_safrot = [cert("SAF1", 5, "سرح5771"), cert("SAF2", 6, "اسي1147")];
    await push("safrot");
    expect(pushed).toEqual(["tS: 📄 نزل ٢ شهادة جديدة | بنك الرياض ٢"]);
  });
  it("🔴 وبعدها محمد: «نزل ٣ · منهم ٢ مكررين»، والمندوب النص القديم بالحرف", async () => {
    tables.cert_daily_safrot = [cert("SAF1", 5, "سرح5771"), cert("SAF2", 6, "اسي1147")];
    tables.cert_daily = [cert("M1", 10, "سرح5771"), cert("M2", 11, "اسي1147"), cert("M3", 12, "رحع7726")];
    await push("main");
    expect(pushed.sort()).toEqual(["tA: 📄 نزل ٣ شهادة جديدة | mani@x ٣", "tS: 📄 نزل ٣ شهادة · منهم ٢ مكررين | بنك الرياض ٣"]);
  });
  it("🔴 الدفعتين متداخلين ⇒ كل شهادة جديدة عند واحد بالظبط (مش مكررة عند الاتنين)", async () => {
    tables.cert_daily_safrot = [cert("SAF1", 5, "سرح5771"), cert("SAF2", 12, "اسي1147"), cert("SAF3", 13, "رحع7726")];
    tables.cert_daily = [cert("M1", 7, "سرح5771"), cert("M2", 8, "اسي1147"), cert("M3", 13, "رحع7726")];
    await push("safrot"); await push("main");
    expect(pushed.filter((p) => p.startsWith("tS"))).toEqual([
      "tS: 📄 نزل ٣ شهادة · منهم ٢ مكررين | بنك الرياض ٣", "tS: 📄 نزل ٣ شهادة · منهم واحدة مكررة | بنك الرياض ٣"]);
  });
  it("🔴 اتجددت بتاريخ تاني ⇒ جديدة", async () => {
    tables.cert_daily_safrot = [cert("SAF1", 5, "سرح5771", { cert_date: "14/09/2026" })];
    tables.cert_daily = [cert("M1", 10, "سرح5771")];
    await push("main");
    expect(pushed).toContain("tS: 📄 نزلت شهادة جديدة | بنك الرياض ١");
  });
  it("🔴 جدول سفروت مش موجود ⇒ إشعار محمد يفضل شغّال بالمكرر بتاعه", async () => {
    missing = ["cert_daily_safrot"];
    tables.cert_daily = [cert("M0", -5, "سرح5771"), cert("M1", 10, "سرح5771"), cert("M2", 11, "اسي1147")];
    await push("main");
    expect(pushed).toContain("tS: 📄 نزل ٢ شهادة · منهم واحدة مكررة | بنك الرياض ٢");
  });
  it("🔴 حساب المكرر وقع في إشعار سفروت ⇒ يتبعت من غير الإيميل", async () => {
    tables.cert_daily_safrot = [cert("SAF1", 5, "سرح5771")];
    missing = ["cert_daily_safrot:bank"];
    await push("safrot");
    expect(pushed).toEqual(["tS: 📄 نزلت شهادة جديدة | اضغط وافرز عليها"]);
  });
  it("🔴 المفتاح مش متحط ⇒ إشعار محمد مايسألش جدول سفروت", async () => {
    delete process.env.GDRIVE3_REFRESH_TOKEN;
    tables.cert_daily = [cert("M1", 10, "سرح5771")];
    await push("main");
    expect(asked).not.toContain("cert_daily_safrot");
  });
});

const req = (path: string, body?: unknown) => new NextRequest(`http://localhost${path}`, {
  headers: { authorization: "Bearer x", "content-type": "application/json" }, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
});
const daily = async (o = "offset=0") => (await (await import("@/app/api/certificate/daily/route")).GET(req(`/api/certificate/daily?${o}`))).json();
const ids = (b: { entries: { fileId: string }[] }) => b.entries.map((e) => e.fileId);

describe("📄 شهايد النهارده", () => {
  beforeEach(() => {
    tables.cert_daily = [cert("M1", 10, "سرح5771"), cert("M0", -3000, "دهط6843", { day: "2026-12-24" }), cert("M9", 3000, "طلع4925", { day: "2026-12-28" })];
    tables.cert_daily_safrot = [
      cert("SAF1", 1, "سرح5771"), cert("SAF2", 2, "اسي1147"), cert("SAF3", 3, "اسي1147"), cert("SAF4", 4, "دهط6843"),
      cert("SAF5", 5, "طلع4925"), cert("SAF6", 6, "", { parsed: false }), cert("SAF7", 7, "سرح5771", { cert_date: "25/12/2026" }),
    ];
  });
  it("🔴 السوبر: الجديد من سفروت بس — اللي عند محمد (النهارده أو قبله) والمتكرر مايتعدّوش", async () => {
    const b = await daily();
    expect(ids(b)).toEqual(["SAF2", "SAF5", "SAF7", "M1"]);
    expect([b.total, b.parsed]).toEqual([5, 4]);
    const c = await daily("offset=0&count=1");
    expect([c.total, c.parsed]).toEqual([5, 4]);
  });
  it("🔴 المندوب: زي الأول بالظبط", async () => {
    user = "A";
    const b = await daily();
    expect(ids(b)).toEqual(["M1"]);
    expect(b.total).toBe(1);
    expect(asked).not.toContain("cert_daily_safrot");
  });
  it("🔴 جدول سفروت وقع ⇒ شهايد محمد عادي", async () => {
    missing = ["cert_daily_safrot"];
    expect(ids(await daily())).toEqual(["M1"]);
  });
});

describe("🔎 البحث وعمود «شهايد»", () => {
  const search = async (q: string) => (await (await import("@/app/api/certificate/route")).GET(req(`/api/certificate?q=${encodeURIComponent(q)}`))).json();
  const column = async (p: string) => (await (await import("@/app/api/certificate/batch/route")).POST(req("/api/certificate/batch", { plates: [p] }))).json();
  const got = (b: { results: { id: string }[] }) => b.results.map((r) => r.id);
  beforeEach(async () => (await import("@/lib/certBatch")).clearCertBatchCache());
  it("🔴 عند سفروت بس ⇒ تطلع", async () => {
    tables.cert_daily_safrot = [cert("SAF1", 1, "سرح5771")];
    expect(got(await search("س ر ح 5771"))).toEqual(["SAF1"]);
    expect((await column("س ر ح 5771")).results["س ر ح 5771"].map((h: { id: string }) => h.id)).toEqual(["SAF1"]);
  });
  it("🔴 عند الاتنين ⇒ مرة واحدة، من عند محمد · والمتجددة عند سفروت تبان الأول", async () => {
    tables.cert_daily = [cert("M1", 10, "سرح5771")];
    tables.cert_daily_safrot = [cert("SAF1", 1, "سرح5771")];
    expect(got(await search("س ر ح 5771"))).toEqual(["M1"]);
    tables.cert_daily_safrot.push(cert("SAF2", 1, "سرح5771", { cert_date: "25/12/2026" }));
    expect(got(await search("س ر ح 5771"))).toEqual(["SAF2", "M1"]);
    expect((await column("س ر ح 5771")).results["س ر ح 5771"].map((h: { id: string }) => h.id)).toEqual(["SAF2", "M1"]);
  });
  it("🔴 مش في أي حتة ⇒ أرشيف سفروت على درايف — المتشارك معاه بس، مش ملفاته الشخصية", async () => {
    archive = [{ id: "SAFARCH0001", name: "س ر ح 5771.pdf" }];
    expect(got(await search("س ر ح 5771"))).toEqual(["SAFARCH0001"]);
    expect(drive).toContain("tok-safrot:shared");
  });
  it("🔴 المندوب: ولا سؤال لسفروت", async () => {
    user = "A"; archive = [{ id: "SAFARCH0001", name: "س ر ح 5771.pdf" }];
    tables.cert_daily_safrot = [cert("SAF1", 1, "سرح5771")];
    expect(got(await search("س ر ح 5771"))).toEqual([]);
    expect((await column("س ر ح 5771")).results["س ر ح 5771"]).toEqual([]);
    expect(drive.join()).not.toContain("safrot");
    expect(asked).not.toContain("cert_daily_safrot");
  });
});

describe("⬇️ فتح الشهادة", () => {
  const open = async (id: string) => (await import("@/app/api/certificate/download/route")).GET(req(`/api/certificate/download?fileId=${id}`));
  it("🔴 السوبر بيفتح شهادة سفروت، وشهادة محمد من غير ما نسأل سفروت", async () => {
    expect((await open("SAF0000001")).status).toBe(200);
    drive.length = 0;
    expect((await open("MAIN000001")).status).toBe(200);
    expect(drive).toEqual(["get tok-main:MAIN000001"]);
  });
  it("🔴 المندوب لأ", async () => { user = "A"; expect((await open("SAF0000001")).status).toBe(502); });
  it("🔗 لينك الواتساب بيفتح لأي حد (التوقيع هو الإذن)", async () => {
    const { GET } = await import("@/app/c/[token]/route");
    expect((await GET(req("/c/t-SAF0000001"), { params: { token: "t-SAF0000001" } })).status).toBe(200);
  });
});

describe("⏱️ الدورة والتوصيل", () => {
  const cron = async () => (await (await import("@/app/api/cron/cert-daily-safrot/route")).GET(req("/api/cron/cert-daily-safrot"))).json();
  it("🔴 دورة لوحدها كل دقيقة، ومن غير المفتاح مابتعملش حاجة", async () => {
    expect(JSON.parse(readFileSync("vercel.json", "utf8")).crons).toContainEqual({ path: "/api/cron/cert-daily-safrot", schedule: "* * * * *" });
    delete process.env.GDRIVE3_REFRESH_TOKEN;
    expect(await cron()).toEqual({ skipped: "not_configured" });
    expect([asked, drive]).toEqual([[], []]);
  });
  it("🔴 بتقرا المتشارك معاه بس، وبتكتب في جدولها بس", async () => {
    expect(await cron()).toMatchObject({ day: DAY, push: { action: "none" } });
    const lists = drive.filter((d) => d.startsWith("list "));
    expect(lists.length).toBeGreaterThan(0);
    for (const l of lists) { expect(l).toMatch(/^list tok-safrot: /); expect(l).toContain("not 'me' in owners"); }
    const src = readFileSync("app/api/cron/cert-daily-safrot/route.ts", "utf8");
    expect(src).toMatch(/cronAuthorized/);
    for (const f of ["insertNewCerts", "pendingCerts", "saveParsedCert", "cleanupCerts"]) expect(src).toMatch(new RegExp(`${f}\\([^)]*, T\\)`));
  });
  it("🔑 تطبيق ربط لوحده لسفروت لو الاتنين متحطين (جوجل بتسمح بسرّين بس للتطبيق) — وناقص واحد ⇒ بتاع التاني، ومحمد وأحمد زي ما هم", async () => {
    const real = await vi.importActual<typeof import("@/lib/gdrive")>("@/lib/gdrive");
    const sent: string[] = [];
    vi.stubGlobal("fetch", async (_u: string, i: { body: URLSearchParams }) => { sent.push(i.body.toString()); return new Response(JSON.stringify({ access_token: "a", expires_in: 1 })); });
    const env = { GDRIVE_CLIENT_ID: "c1", GDRIVE_CLIENT_SECRET: "s1", GDRIVE_REFRESH_TOKEN: "r1", GDRIVE2_CLIENT_ID: "c2", GDRIVE2_CLIENT_SECRET: "s2", GDRIVE2_REFRESH_TOKEN: "r2", GDRIVE3_CLIENT_ID: "c3" };
    Object.assign(process.env, env);
    await real.getDriveAccessToken("safrot");
    process.env.GDRIVE3_CLIENT_SECRET = "s3";
    for (const s of ["safrot", "private", "main"] as const) await real.getDriveAccessToken(s);
    expect(sent.map((b) => b.split("&grant_type")[0])).toEqual([
      "client_id=c2&client_secret=s2&refresh_token=r3",
      "client_id=c3&client_secret=s3&refresh_token=r3",
      "client_id=c2&client_secret=s2&refresh_token=r2",
      "client_id=c1&client_secret=s1&refresh_token=r1",
    ]);
    for (const k of [...Object.keys(env), "GDRIVE3_CLIENT_SECRET"]) delete process.env[k];
    vi.unstubAllGlobals();
  });
  it("🔑 المفتاح التالت، وبيانات التطبيق بتاعة التاني لو مش متحطة", async () => {
    const real = await vi.importActual<typeof import("@/lib/gdrive")>("@/lib/gdrive");
    const sent: string[] = [];
    vi.stubGlobal("fetch", async (_u: string, i: { body: URLSearchParams }) => { sent.push(i.body.toString()); return new Response(JSON.stringify({ access_token: "a", expires_in: 3600 })); });
    Object.assign(process.env, { GDRIVE_CLIENT_ID: "c1", GDRIVE_CLIENT_SECRET: "s1", GDRIVE2_CLIENT_ID: "c2", GDRIVE2_CLIENT_SECRET: "s2" });
    expect(await real.getDriveAccessToken("safrot")).toBe("a");
    expect(sent[0]).toContain("client_id=c2&client_secret=s2&refresh_token=r3");
    for (const k of ["GDRIVE_CLIENT_ID", "GDRIVE_CLIENT_SECRET", "GDRIVE2_CLIENT_ID", "GDRIVE2_CLIENT_SECRET"]) delete process.env[k];
    vi.unstubAllGlobals();
  });
  it("🗄️ الـSQL: جدولين جداد بس، للسيرفر بس، والعلامة من دلوقتي (أول دفعة تتبعت)", () => {
    const sql = readFileSync("docs/sql/cert-safrot.sql", "utf8");
    for (const t of ["cert_daily_safrot", "cert_push_state_safrot"]) {
      expect(sql).toMatch(new RegExp(`create table if not exists public\\.${t} `));
      expect(sql).toMatch(new RegExp(`alter table public\\.${t} enable row level security`));
      expect(sql).toMatch(new RegExp(`revoke all on public\\.${t} from public, anon, authenticated`));
      expect(sql).toMatch(new RegExp(`grant [a-z, ]+ on public\\.${t} to service_role`));
    }
    expect(sql).toMatch(/values \(1, date_trunc\('milliseconds', now\(\)\)\) on conflict do nothing/);
    expect(sql).not.toMatch(/drop |cert_daily\b|cert_push_state\b/i);
  });
});
