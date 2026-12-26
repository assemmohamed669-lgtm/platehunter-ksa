// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { insideQuery, insidePlateKey, findInsideCerts, INSIDE_MAX_FILES, CERT_INSIDE_FOR_ALL } from "@/lib/certInside";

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
  const text = (plate: string) => `شهادة\nرقم اللوحة: ${plate}\nرقم الهيكل: LVSFMNFC5SSM39296`;
  const deps = (files: { id: string; name: string }[], byId: Record<string, string | null>) => ({
    search: vi.fn(async () => files),
    download: vi.fn(async (id: string) => (byId[id] === null ? null : new TextEncoder().encode(byId[id] ?? ""))),
    extractText: async (b: Uint8Array) => new TextDecoder().decode(b),
  });

  it("🔴 نفس اللوحة ⇒ تطلع", async () => {
    const r = await findInsideCerts("س ر ح 5771", deps([{ id: "A", name: "REPO-290-00284592.pdf" }], { A: text("س ر ح 5771") }));
    expect(r.files.map((f) => f.id)).toEqual(["A"]);
    expect(r).toMatchObject({ candidates: 1, unread: 0 });
  });
  it("🔴 لوحة تانية (ح ر س 5771) ⇒ ماتطلعش أبداً", async () => {
    const r = await findInsideCerts("س ر ح 5771", deps([{ id: "A", name: "REPO-1.pdf" }], { A: text("ح ر س 5771") }));
    expect(r.files).toEqual([]);
    expect(r.candidates).toBe(1);
  });
  it("🔴 ماقدرناش نقرا اللوحة أو الملف مانزلش ⇒ ماتطلعش (ومحسوبة «ماتقرتش»)", async () => {
    const r = await findInsideCerts("س ر ح 5771", deps(
      [{ id: "A", name: "REPO-1.pdf" }, { id: "B", name: "REPO-2.pdf" }], { A: "كلام من غير لوحة", B: null }));
    expect(r.files).toEqual([]);
    expect(r.unread).toBe(2);
  });
  it("🛑 اسم الملف لوحده مايكفّيش — اللوحة من الكلام اللي جوّه بس", async () => {
    const r = await findInsideCerts("س ر ح 5771", deps([{ id: "A", name: "س ر ح 5771.pdf" }], { A: "كلام من غير لوحة" }));
    expect(r.files).toEqual([]);
  });
  it("نفس الشهادة مرفوعة مرتين (نفس الاسم) ⇒ مرة واحدة ومن غير تنزيل تاني", async () => {
    const d = deps([{ id: "A", name: "REPO-1.pdf" }, { id: "B", name: "REPO-1.pdf" }], { A: text("س ر ح 5771"), B: text("س ر ح 5771") });
    const r = await findInsideCerts("س ر ح 5771", d);
    expect(r.files.map((f) => f.id)).toEqual(["A"]);
    expect(d.download).toHaveBeenCalledTimes(1);
  });
  it("بالكتير INSIDE_MAX_FILES ملف بيتفتحوا", async () => {
    const files = Array.from({ length: 40 }, (_, i) => ({ id: `F${i}`, name: `REPO-${i}.pdf` }));
    const d = deps(files, {});
    await findInsideCerts("س ر ح 5771", d);
    expect(d.download).toHaveBeenCalledTimes(INSIDE_MAX_FILES);
  });
  it("مش لوحة كاملة ⇒ مفيش أي نداء", async () => {
    const d = deps([], {});
    expect(await findInsideCerts("5771", d)).toEqual({ files: [], candidates: 0, unread: 0 });
    expect(d.search).not.toHaveBeenCalled();
  });
  it("المفتاح: «يهل76» = «يهل0076»", () => {
    expect(insidePlateKey("ي ه ل 76")).toBe(insidePlateKey("يهل0076"));
  });
});

// ── الراوت ────────────────────────────────────────────────────────────────
let superUser = false;
let nameHits: { id: string; name: string }[] = [];
let mode: "private_only" | "both" | null = null;
const calls: string[] = [];
vi.mock("@/lib/apiAuth", () => ({ verifySession: async () => "u1", rateLimit: () => true }));
vi.mock("@/lib/certAccessStore", () => ({ certAccessOf: async () => mode }));
vi.mock("@/lib/superUser", () => ({ isSuperUser: async () => { calls.push("super?"); return superUser; } }));
vi.mock("@/lib/certDailyStore", () => ({ findParsedCerts: async () => [] }));
vi.mock("@/lib/pdfText", () => ({ extractPdfText: async (b: Uint8Array) => new TextDecoder().decode(b) }));
vi.mock("@/lib/gdrive", () => ({
  getDriveAccessToken: async (s?: string) => `tok-${s ?? "main"}`,
  driveSearch: async (q: string, token: string) => {
    calls.push(`${token}:${q.includes("fullText") ? "inside" : "name"}`);
    return q.includes("fullText") ? [{ id: "INSIDE00001", name: "REPO-290-00284592.pdf" }] : nameHits;
  },
  driveDownloadPdf: async () => new TextEncoder().encode("رقم اللوحة: س ر ح 5771").buffer,
}));
const req = (q: string) => new NextRequest(`http://localhost/api/certificate?q=${encodeURIComponent(q)}`, { headers: { authorization: "Bearer x" } });
const get = async (q: string) => (await (await import("@/app/api/certificate/route")).GET(req(q))).json();

describe("الراوت — السوبر أدمن الأول", () => {
  beforeEach(() => { superUser = false; nameHits = []; mode = null; calls.length = 0; });

  it("لسه للسوبر أدمن بس", () => expect(CERT_INSIDE_FOR_ALL).toBe(false));
  it("🔴 السوبر: الاسم مالقاش ⇒ بيلاقيها من جوّه الملف", async () => {
    superUser = true;
    const b = await get("س ر ح 5771");
    expect(b.found).toBe(true);
    expect(b.results.map((r: { id: string }) => r.id)).toEqual(["INSIDE00001"]);
    expect(b.inside).toEqual({ candidates: 1, unread: 0 });
  });
  it("🛑 المندوب العادي: نفس الأول بالظبط (ولا سؤال زيادة لدرايف ولا خانة زيادة)", async () => {
    const b = await get("س ر ح 5771");
    expect(b).toEqual({ found: false, results: [], scanned: 0, mode: "plate" });
    expect(calls.filter((c) => c.endsWith("inside"))).toEqual([]);
  });
  it("الاسم لقاها ⇒ مابندوّرش جوّه (السرعة زي الأول)", async () => {
    superUser = true; nameHits = [{ id: "NAMEHIT0001", name: "س ر ح 5771.pdf" }];
    const b = await get("س ر ح 5771");
    expect(b.results.map((r: { id: string }) => r.id)).toEqual(["NAMEHIT0001"]);
    expect(calls).toEqual(["tok-main:name"]);
  });
  it("أرقام بس / شاص / رقم شهادة ⇒ مابندوّرش جوّه باللوحة", async () => {
    superUser = true;
    await get("5771");
    expect(calls).toEqual(["tok-main:name"]);
  });
  it("🔒 الشهايد الخاصة: بيدوّر في حساباته هو بس", async () => {
    superUser = true; mode = "private_only";
    await get("س ر ح 5771");
    expect(calls.filter((c) => c.endsWith("inside"))).toEqual(["tok-private:inside"]);
  });
});
