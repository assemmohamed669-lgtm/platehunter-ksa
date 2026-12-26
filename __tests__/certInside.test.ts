// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { insideQuery, insidePlateKey, readInside, newestFirst, certRef, CERT_INSIDE_FOR_ALL, type InsideItem } from "@/lib/certInside";

/**
 * 🔎 البحث باللوحة **جوّه** الشهادة — المالك (٢٦ ديسمبر ٢٠٢٦): «برقم اللوحه مش بتظهر بس برقم الشهادة هيا اللي بتظهر».
 * الملف اسمه رقم الشهادة (REPO-…) واترفع قبل ١٢ نوفمبر (أول يوم في `cert_daily`) ⇒ لا الاسم ولا المقري بيلاقوه.
 * درايف بيفهرس اللي جوّه الملف واللوحة الإنجليزي مكتوبة نص سليم («5771-JRS» = س ر ح 5771).
 * 🛑 نتيجة درايف لوحدها مش كفاية: الشهادة بتتفتح ولوحتها لازم تطابق **بالظبط** — «السجل» بيكتب الإنجليزي بطريقتين
 * (#549)، فـ«5771-JRS» ممكن تبقى س ر ح أو ح ر س.
 */

describe("🔎 سؤال درايف باللوحة جوّه الملف", () => {
  it("🔴 «س ر ح 5771» ⇒ الإنجليزي بالمعكوس زي ما «السجل» بيكتبه", () => {
    const q = insideQuery("س ر ح 5771")!;
    expect(q).toContain(`fullText contains '"5771 JRS"'`);
    expect(q).toContain("mimeType='application/pdf'");
    expect(q).toContain("trashed=false");
  });
  it("🔴 «أ س ي 1147» ⇒ 1147 VSA", () => {
    expect(insideQuery("أ س ي 1147")).toContain(`"1147 VSA"`);
  });
  it("الإنجليزي بترتيب العربي كمان (REPO-119)، والعربي بمسافات («توثيق»)", () => {
    const q = insideQuery("س ر ح 5771")!;
    expect(q).toContain(`"5771 SRJ"`);
    expect(q).toContain(`"س ر ح 5771"`);
    expect(q).toContain(`"5771 س ر ح"`);
  });
  it("أي شكل كتابة ⇒ نفس السؤال", () => {
    const base = insideQuery("سرح5771");
    for (const s of ["س ر ح 5771", "س-ر-ح-5771", "٥٧٧١ سرح", "5771 JRS", "5771-JRS"]) expect(insideQuery(s)).toBe(base);
  });
  it("الأصفار اللي قبل الأرقام: «يهل0076» بيسأل عن 0076 و76", () => {
    const q = insideQuery("ي ه ل 0076")!;
    expect(q).toContain(`"0076 LHV"`);
    expect(q).toContain(`"76 LHV"`);
  });
  it("🛑 لوحة ناقصة / أرقام بس / شاص / رقم شهادة ⇒ مفيش سؤال", () => {
    for (const s of ["5771", "س ر 5771", "سرح", "LVSFMNFC5SSM39296", "REPO-290-00284592", "", "س ر ح د 5771"]) expect(insideQuery(s)).toBeNull();
  });
  it("مفيش علامة تنصيص مفردة من المدخل بتوصل للسؤال", () => {
    expect(insideQuery("س ر ح' 5771")).toBe(insideQuery("س ر ح 5771"));
  });
});

describe("🛑 اللوحة بتتأكد من جوّه الشهادة", () => {
  const text = (plate: string, date = "26/10/2026") => `شهادة\nرقم اللوحة: ${plate}\nتاريخ الشهادة: ${date}\nرقم الهيكل: LVSFMNFC5SSM39296`;
  const deps = (byId: Record<string, string | null>) => ({
    download: vi.fn(async (f: InsideItem) => (byId[f.id] === null ? null : new TextEncoder().encode(byId[f.id] ?? ""))),
    extractText: async (b: Uint8Array) => new TextDecoder().decode(b),
  });
  const K = insidePlateKey("س ر ح 5771");
  const run = (candidates: InsideItem[], byId: Record<string, string | null>, trusted: InsideItem[] = [], opts = {}) => {
    const d = deps(byId);
    return readInside(new Map([[K, trusted]]), candidates, d, opts).then((r) => ({ ...r, hits: r.byKey.get(K)!, d }));
  };

  it("🔴 نفس اللوحة ⇒ تطلع", async () => {
    const r = await run([{ id: "A", name: "REPO-290-00284592.pdf" }], { A: text("س ر ح 5771") });
    expect(r.hits.map((f) => f.id)).toEqual(["A"]);
    expect(r).toMatchObject({ candidates: 1, unread: 0, missed: [] });
  });
  it("🔴 لوحة تانية (ح ر س 5771) ⇒ ماتطلعش أبداً", async () => {
    expect((await run([{ id: "A", name: "REPO-1-1.pdf" }], { A: text("ح ر س 5771") })).hits).toEqual([]);
  });
  it("🔴 ماقدرناش نقرا اللوحة ⇒ ماتطلعش · الملف مانزلش ⇒ «missed» (مش «مفيش شهادة»)", async () => {
    const r = await run([{ id: "A", name: "REPO-1-1.pdf" }, { id: "B", name: "REPO-1-2.pdf" }], { A: "كلام من غير لوحة", B: null });
    expect(r.hits).toEqual([]);
    expect(r.unread).toBe(2);
    expect(r.missed.map((f) => f.id)).toEqual(["B"]);
  });
  it("🛑 اسم الملف لوحده مايكفّيش — اللوحة من الكلام اللي جوّه بس", async () => {
    expect((await run([{ id: "A", name: "س ر ح 5771.pdf" }], { A: "كلام من غير لوحة" })).hits).toEqual([]);
  });
  it("🔴 شهادتين لنفس العربية (اتجددت) ⇒ الاتنين، والأحدث إصداراً الأول", async () => {
    const r = await run([{ id: "OLD", name: "REPO-290-00272445.pdf" }, { id: "NEW", name: "REPO-290-00284592.pdf" }],
      { OLD: text("س ر ح 5771", "14/09/2026"), NEW: text("س ر ح 5771", "26/10/2026") });
    expect(r.hits.map((f) => [f.id, f.issued])).toEqual([["NEW", "26/10/2026"], ["OLD", "14/09/2026"]]);
  });
  it("نفس الشهادة مرفوعة كذا مرة («(1)» كمان) ⇒ مرة واحدة ومن غير تنزيل تاني", async () => {
    const r = await run([{ id: "A", name: "REPO-1-1.pdf" }, { id: "B", name: "REPO-1-1 (1).pdf" }], { A: text("س ر ح 5771"), B: text("س ر ح 5771") });
    expect(r.hits.map((f) => f.id)).toEqual(["A"]);
    expect(r.d.download).toHaveBeenCalledTimes(1);
  });
  it("🔴 ملفين اسمهم اللوحة نفسها ⇒ مش مكررين لمجرد الاسم (ممكن شهادة اتجددت)", async () => {
    const r = await run([{ id: "A", name: "س ر ح 5771.pdf" }, { id: "B", name: "س ر ح 5771.pdf" }],
      { A: text("س ر ح 5771", "01/02/2025"), B: text("س ر ح 5771", "26/10/2026") });
    expect(r.hits.map((f) => f.id)).toEqual(["B", "A"]);
  });
  it("اللي البحث العادي لقاها بتفضل حتى لو ماتقرتش، وتاريخها بيتقري", async () => {
    const r = await run([], { A: "كلام", B: text("س ر ح 5771", "01/02/2025") }, [{ id: "A", name: "س ر ح 5771.pdf" }, { id: "B", name: "5771.pdf" }]);
    expect(r.hits.map((f) => f.id)).toEqual(["B", "A"]);
    expect(r.hits[0].issued).toBe("01/02/2025");
  });
  it("اللي تاريخها معروف مابتتفتحش", async () => {
    const r = await run([], {}, [{ id: "A", name: "REPO-1-1.pdf", issued: "01/02/2026" }]);
    expect(r.d.download).not.toHaveBeenCalled();
  });
  it("🛑 الحد: اللي ماتفتحش بيتقال عليه «missed»", async () => {
    const files = Array.from({ length: 12 }, (_, i) => ({ id: `F${i}`, name: `REPO-1-${i}.pdf` }));
    const r = await run(files, {}, [], { maxFiles: 5 });
    expect(r.d.download).toHaveBeenCalledTimes(5);
    expect(r.missed).toHaveLength(7);
  });
  it("كذا لوحة مرة واحدة ⇒ كل شهادة لعربيتها بس", async () => {
    const K2 = insidePlateKey("أ س ي 1147");
    const r = await readInside(new Map([[K, []], [K2, []]]), [{ id: "A", name: "REPO-1-1.pdf" }, { id: "B", name: "REPO-1-2.pdf" }],
      deps({ A: text("س ر ح 5771"), B: text("أ س ي 1147") }));
    expect(r.byKey.get(K)!.map((f) => f.id)).toEqual(["A"]);
    expect(r.byKey.get(K2)!.map((f) => f.id)).toEqual(["B"]);
  });
  it("المفتاح: «يهل76» = «يهل0076»", () => expect(insidePlateKey("ي ه ل 76")).toBe(insidePlateKey("يهل0076")));
  it("رقم الشهادة من الاسم أو من جوّه", () => {
    expect(certRef("REPO-290-00284592 (1).pdf")).toBe("REPO-290-00284592");
    expect(certRef("س ر ح 5771.pdf")).toBe("");
    expect(certRef("س ر ح 5771.pdf", "x REPO-290-00272445: y")).toBe("REPO-290-00272445");
  });
  it("الأحدث الأول، واللي من غير تاريخ في الآخر بترتيبهم", () => {
    const L = [{ id: "a" }, { id: "b", issued: "31/12/2025" }, { id: "c", issued: "01/01/2026" }, { id: "d" }];
    expect(newestFirst(L).map((x) => x.id)).toEqual(["c", "b", "a", "d"]);
  });
});

// ── الراوت ────────────────────────────────────────────────────────────────
let superUser = false;
let nameHits: { id: string; name: string }[] = [];
let mode: "private_only" | "both" | null = null;
const calls: string[] = [];
let insideOk = true;
const NEW = { id: "INSIDE00001", name: "REPO-290-00284592.pdf" };
let insideHits = [NEW];
const pdf: Record<string, string> = {
  INSIDE00001: "رقم اللوحة: س ر ح 5771\nتاريخ الشهادة: 26/10/2026",
  NAMEHIT0001: "رقم اللوحة: س ر ح 5771\nتاريخ الشهادة: 01/02/2025",
};
vi.mock("@/lib/apiAuth", () => ({ verifySession: async () => "u1", rateLimit: () => true }));
vi.mock("@/lib/certAccessStore", () => ({ certAccessOf: async () => mode }));
vi.mock("@/lib/superUser", () => ({ isSuperUser: async () => { calls.push("super?"); return superUser; } }));
let parsed: { id: string; name: string; issued?: string }[] = [];
let parsedPlates: Record<string, { id: string; name: string; issued?: string }[]> = {};
vi.mock("@/lib/certDailyStore", () => ({
  findParsedCerts: async () => parsed,
  findParsedByPlates: async (keys: string[]) => new Map(keys.filter((k) => parsedPlates[k]).map((k) => [k, parsedPlates[k]])),
}));
vi.mock("@/lib/pdfText", () => ({ extractPdfText: async (b: Uint8Array) => new TextDecoder().decode(b) }));
vi.mock("@/lib/gdrive", () => ({
  getDriveAccessToken: async (s?: string) => `tok-${s ?? "main"}`,
  driveSearch: async (q: string, token: string) => {
    calls.push(`${token}:${q.includes("fullText") ? "inside" : "name"}`);
    return q.includes("fullText") ? insideHits : nameHits;
  },
  driveSearchWithStatus: async (q: string, token: string) => {
    const inside = q.includes("fullText");
    calls.push(`${token}:${inside ? "inside" : "name"}`);
    return { files: inside ? insideHits : nameHits, ok: inside ? insideOk : true, truncated: false };
  },
  driveDownloadPdf: async (id: string) => (pdf[id] === undefined ? null : new TextEncoder().encode(pdf[id]).buffer),
}));
const req = (q: string) => new NextRequest(`http://localhost/api/certificate?q=${encodeURIComponent(q)}`, { headers: { authorization: "Bearer x" } });
const get = async (q: string) => (await (await import("@/app/api/certificate/route")).GET(req(q))).json();

beforeEach(() => { superUser = false; nameHits = []; parsed = []; parsedPlates = {}; insideHits = [NEW]; insideOk = true; mode = null; calls.length = 0; });

describe("البحث — السوبر أدمن الأول", () => {
  it("لسه للسوبر أدمن بس", () => expect(CERT_INSIDE_FOR_ALL).toBe(false));
  it("🔴 السوبر: الاسم مالقاش ⇒ بيلاقيها من جوّه الملف + تاريخ إصدارها", async () => {
    superUser = true;
    const b = await get("س ر ح 5771");
    expect(b.results).toEqual([{ id: "INSIDE00001", name: "REPO-290-00284592.pdf", link: null, issued: "26/10/2026" }]);
    expect(b.inside).toEqual({ candidates: 1, unread: 0 });
  });
  it("🔴 الاسم لقى قديمة وجوّه فيه أحدث ⇒ الاتنين والأحدث الأول", async () => {
    superUser = true; nameHits = [{ id: "NAMEHIT0001", name: "س ر ح 5771.pdf" }];
    const b = await get("س ر ح 5771");
    expect(b.results.map((r: { id: string; issued: string }) => [r.id, r.issued])).toEqual([["INSIDE00001", "26/10/2026"], ["NAMEHIT0001", "01/02/2025"]]);
  });
  it("🛑 المندوب العادي: نفس الأول بالظبط (ولا سؤال زيادة لدرايف ولا خانة زيادة ولا ترتيب)", async () => {
    parsed = [{ id: "P1", name: "REPO-1-1.pdf", issued: "01/01/2024" }, { id: "P2", name: "REPO-1-2.pdf", issued: "01/01/2026" }];
    const b = await get("س ر ح 5771");
    expect(b).toEqual({ found: true, results: [{ id: "P1", name: "REPO-1-1.pdf", link: null }, { id: "P2", name: "REPO-1-2.pdf", link: null }], scanned: 0, mode: "plate" });
    expect(calls.filter((c) => c.endsWith("inside"))).toEqual([]);
  });
  it("أرقام بس ⇒ مابندوّرش جوّه", async () => {
    superUser = true;
    await get("5771");
    expect(calls.filter((c) => c.endsWith("inside"))).toEqual([]);
  });
  it("🔒 الشهايد الخاصة: بيدوّر في حساباته هو بس", async () => {
    superUser = true; mode = "private_only";
    await get("س ر ح 5771");
    expect(calls.filter((c) => c.endsWith("inside"))).toEqual(["tok-private:inside"]);
  });
});

const post = async (body: unknown) => {
  const { POST } = await import("@/app/api/certificate/batch/route");
  const { clearCertBatchCache } = await import("@/lib/certBatch");
  clearCertBatchCache();
  return (await POST(new NextRequest("http://localhost/api/certificate/batch", { method: "POST", headers: { authorization: "Bearer x" }, body: JSON.stringify(body) }))).json();
};
describe("عمود «شهايد» — السوبر أدمن الأول", () => {
  const P = "سرح5771", Q = "اسي1147";
  it("🛑 المندوب العادي: نفس الأول بالظبط — حتى لو بعت deep", async () => {
    expect(await post({ plates: [P] })).toEqual({ results: { [P]: [] }, failed: [] });
    expect(await post({ plates: [P], deep: true })).toEqual({ results: { [P]: [] }, failed: [] });
    expect(calls.filter((c) => c.endsWith("inside"))).toEqual([]);
  });
  it("🔴 السوبر: الرد السريع زي الأول + «more» = اللي لسه يتدوّر عليها جوّه الشهايد", async () => {
    superUser = true; parsedPlates = { [Q]: [{ id: "P1", name: "REPO-1-1.pdf", issued: "01/12/2026" }] };
    const b = await post({ plates: [P, Q, "5771"] });
    expect(b.more).toEqual([P]);          // المقري (من ١٢ نوفمبر) هو الأحدث أصلاً ⇒ مش محتاج
    expect(calls.filter((c) => c.endsWith("inside"))).toEqual([]);
  });
  it("🔴 deep ⇒ الشهادة بتطلع لعربيتها بس، والتانية مفيش", async () => {
    superUser = true;
    const b = await post({ plates: [P, Q], deep: true });
    expect(b.results[P].map((h: { id: string }) => h.id)).toEqual(["INSIDE00001"]);
    expect(b.results[Q]).toEqual([]);
    expect(b.failed).toEqual([]);
  });
  it("🔴 deep: الأحدث الأول (هي اللي بتتفتح بالدوس)", async () => {
    superUser = true; nameHits = [{ id: "NAMEHIT0001", name: "س ر ح 5771.pdf" }];
    const b = await post({ plates: [P], deep: true });
    expect(b.results[P].map((h: { id: string }) => h.id)).toEqual(["INSIDE00001", "NAMEHIT0001"]);
  });
  it("🔴 درايف ماردّش أو الملف مانزلش ⇒ «تعذّر» مش «مفيش شهادة»", async () => {
    superUser = true; insideOk = false;
    expect((await post({ plates: [P], deep: true })).failed).toEqual([P]);
    insideOk = true; insideHits = [{ id: "NOFILE00001", name: "REPO-9-9.pdf" }];
    expect((await post({ plates: [P], deep: true })).failed).toEqual([P]);
  });
});
