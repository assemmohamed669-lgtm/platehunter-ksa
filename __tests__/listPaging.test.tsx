import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { readFileSync } from "node:fs";

vi.mock("@/lib/gps", () => ({ haversineKm: () => 0, gpsService: { getLastCoords: () => null, getFreshFix: async () => null } }));
const shared: string[] = [];
vi.mock("@/lib/share", () => ({ shareTextViaChooser: async (t: string) => { shared.push(t); } }));
vi.mock("@/lib/memberShareGuard", () => ({ copyMemberData: async () => true }));
vi.mock("@/components/PlateImagesButton", () => ({ default: () => null }));

// الحدود مصغّرة عشان الرسم في الاختبار يبقى سريع (المنطق واحد) — الأرقام الحقيقية متقفولة في أول اختبار
vi.mock("@/lib/listPaging", async (orig) => ({ ...(await orig<typeof import("@/lib/listPaging")>()), LIST_STEP: 10, LIST_MAX: 50 }));

import RecordingsTable from "@/components/RecordingsTable";
import {
  LIST_PAGING_FOR_ALL, LIST_STEP, LIST_MAX, listPagingOn, rememberListPaging, useListPaging, plateSearchKey, searchPlates,
} from "@/lib/listPaging";
import type { RecordingEntry } from "@/lib/idb";

/**
 * 🐘 المالك (٢٦ ديسمبر ٢٠٢٦) — فيديو من مندوب عنده ٤٣ ألف سجل: «لوحات السجلات» واقفة على «جاري التحميل» والبرنامج بيقع.
 * الجدول كان بيرسم **كل** السجلات مرة واحدة (٤٣٬١٠٣ صف = ٢ مليون عنصر و٧ جيجا على اللابتوب).
 */
const L = "ابحدرسصطعقكلمنهوي";
const rec = (i: number, plate?: string): RecordingEntry => ({
  localId: `r${i}`, agentId: "a", plate: plate ?? `${L[i % 17]}${L[(i * 3 + 1) % 17]}${L[(i * 5 + 2) % 17]}${1000 + i}`,
  recordedAt: "2026-12-26T10:00:00Z", synced: true,
} as RecordingEntry);
const many = (n: number) => Array.from({ length: n }, (_, i) => rec(i));
const bodyRows = () => document.querySelectorAll("tbody tr").length;
const box = () => screen.getByPlaceholderText(/ابحث برقم اللوحة/);

beforeEach(() => { localStorage.clear(); shared.length = 0; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("🔴 مين بياخده", () => {
  it("🟢 للكل (المالك ٢٨ ديسمبر ٢٠٢٦: «خليه للكل») — مش مستني البروفايل ولا اللي محفوظ على الموبايل", () => {
    expect(LIST_PAGING_FOR_ALL).toBe(true);
    expect(listPagingOn()).toBe(true);
    rememberListPaging(false);
    expect(listPagingOn()).toBe(true);
  });
  it("🔴 من أول رسمة — رسمة واحدة بكل السجلات كفاية توقّع البرنامج", () => {
    const seen: boolean[] = [];
    const Probe = () => { seen.push(useListPaging()); return null; };
    render(<Probe />);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(Boolean)).toBe(true);
  });
  it("الأرقام الحقيقية: ١٠٠ في الدفعة و٥٠٠ بالكتير", async () => {
    const real = await vi.importActual<typeof import("@/lib/listPaging")>("@/lib/listPaging");
    expect([real.LIST_STEP, real.LIST_MAX]).toEqual([100, 500]);
  });
  it("🛑 من غيره الجدول زي الأول بالحرف: كل الصفوف ومفيش خانة بحث", () => {
    render(<RecordingsTable recordings={many(350)} onDelete={() => {}} />);
    expect(bodyRows()).toBe(350);
    expect(screen.queryByPlaceholderText(/ابحث برقم اللوحة/)).toBeNull();
    expect(screen.queryByText(/معروض/)).toBeNull();
  });
  it("🔴 التوصيل: البروفايل بيحفظه، والصفحة بتبعته للجدول", () => {
    expect(readFileSync("app/(app)/layout.tsx", "utf8")).toMatch(/if \(profile\) rememberListPaging\(rp\?\.is_super === true\)/);
    const page = readFileSync("app/(app)/list/page.tsx", "utf8");
    expect(page).toMatch(/useListPaging\(\)/);
    expect(page).toMatch(/paged=\{paged\}/);
  });
});

describe("🔴 الرسم بالدفعات", () => {
  it("🔴 أول ما تفتح: دفعة واحدة بس، والعدد الكامل ظاهر", () => {
    render(<RecordingsTable paged recordings={many(2500)} onDelete={() => {}} />);
    expect(bodyRows()).toBe(LIST_STEP);
    expect(screen.getByText("إجمالي").parentElement!.textContent).toBe("2500إجمالي");
    expect(screen.getByText(`معروض 1 – ${LIST_STEP} من 2500`)).toBeTruthy();
  });
  it("🔴 «عرض المزيد» يزوّد دفعة، والترتيب والترقيم صح", () => {
    render(<RecordingsTable paged recordings={many(2500)} onDelete={() => {}} />);
    fireEvent.click(screen.getByText("عرض المزيد"));
    expect(bodyRows()).toBe(2 * LIST_STEP);
    const last = document.querySelectorAll("tbody tr")[2 * LIST_STEP - 1];
    expect(last.textContent).toContain(String(2 * LIST_STEP));
    expect(last.textContent).toContain(many(2500)[2 * LIST_STEP - 1].plate.slice(-4));
  });
  it("🔴 بينزل لوحده لما آخر الجدول يبان", () => {
    let fire: (es: { isIntersecting: boolean }[]) => void = () => {};
    vi.stubGlobal("IntersectionObserver", class { constructor(cb: typeof fire) { fire = cb; } observe() {} disconnect() {} });
    render(<RecordingsTable paged recordings={many(2500)} onDelete={() => {}} />);
    act(() => fire([{ isIntersecting: true }]));
    expect(bodyRows()).toBe(2 * LIST_STEP);
    act(() => fire([{ isIntersecting: false }]));
    expect(bodyRows()).toBe(2 * LIST_STEP);
  });
  it("🔴 عمره ما يرسم أكتر من الحد — واللي بعدهم كلهم بيتوصلّهم، ويقدر يرجع للأول", () => {
    const n = LIST_MAX + 25;
    render(<RecordingsTable paged recordings={many(n)} onDelete={() => {}} />);
    for (let i = 1; i < LIST_MAX / LIST_STEP; i++) fireEvent.click(screen.getByText("عرض المزيد"));
    expect(bodyRows()).toBe(LIST_MAX);
    expect(screen.queryByText("عرض المزيد")).toBeNull();
    fireEvent.click(screen.getByText("عرض اللي بعدهم"));
    expect(bodyRows()).toBe(LIST_STEP);
    expect(document.querySelector("tbody tr")!.textContent).toContain(String(LIST_MAX + 1));
    fireEvent.click(screen.getByText("عرض المزيد")); fireEvent.click(screen.getByText("عرض المزيد"));
    expect(screen.getByText(`معروض ${LIST_MAX + 1} – ${n} من ${n}`)).toBeTruthy();
    expect(screen.queryByText("عرض المزيد")).toBeNull();
    fireEvent.click(screen.getByText("ارجع لأول القايمة"));
    expect(document.querySelector("tbody tr")!.textContent).toContain(many(1)[0].plate.slice(-4));
  });
  it("🔴 اتمسح كتير والنافذة كانت في الآخر ⇒ ترجع للأول بدل جدول فاضي", () => {
    const n = LIST_MAX + 25;
    const { rerender } = render(<RecordingsTable paged recordings={many(n)} onDelete={() => {}} />);
    for (let i = 1; i < LIST_MAX / LIST_STEP; i++) fireEvent.click(screen.getByText("عرض المزيد"));
    fireEvent.click(screen.getByText("عرض اللي بعدهم"));
    rerender(<RecordingsTable paged recordings={many(5)} onDelete={() => {}} />);
    expect(bodyRows()).toBe(5);
  });
});

describe("🔴 كل حاجة تفضل على السجلات كلها مش على المعروض", () => {
  it("🔴 «تحديد الكل» + مسح ⇒ كل السجلات", () => {
    const del = vi.fn();
    render(<RecordingsTable paged recordings={many(2500)} onDelete={() => {}} onDeleteMany={del} />);
    fireEvent.click(screen.getByText("تحديد الكل"));
    expect(screen.getByText("2500 محددة")).toBeTruthy();
    fireEvent.click(screen.getByText("مسح"));
    expect(del.mock.calls[0][0]).toHaveLength(2500);
  });
  it("🔴 المشاركة ⇒ كل المحدد حتى اللي ماظهرش", () => {
    render(<RecordingsTable paged recordings={many(300)} onDelete={() => {}} />);
    fireEvent.click(screen.getByText("تحديد الكل"));
    fireEvent.click(screen.getByText("واتساب"));
    expect(shared[0]).toContain("السجلات الميدانية (300)");
    expect(shared[0]).toContain(many(300)[299].plate);
  });
});

describe("🔎 البحث", () => {
  const rows = () => [...many(2400), rec(9001, "نكد5678"), rec(9002, "أبح0076"), rec(9003, "نكد1111")];
  it("🔴 بيلاقي لوحة في آخر القايمة على طول — ولو جزء منها، أو بمسافات، أو بأرقام عربي", () => {
    render(<RecordingsTable paged recordings={rows()} onDelete={() => {}} />);
    for (const q of ["نكد5678", "ن ك د 5678", "نكد٥٦٧٨", "نكد 567"]) {
      fireEvent.change(box(), { target: { value: q } });
      expect(bodyRows(), q).toBe(1);
      expect(document.querySelector("tbody tr")!.textContent, q).toContain("5678");
    }
    fireEvent.change(box(), { target: { value: "نكد" } });
    expect(bodyRows()).toBe(rows().filter((r) => r.plate.includes("نكد")).length);
    fireEvent.change(box(), { target: { value: "" } });
    expect(bodyRows()).toBe(LIST_STEP);
  });
  it("🔴 وهو لسه بيكتب: رقم أو اتنين أو تلاتة بيلاقوا — والصفر اللي في الأول مايلزمش يتكتب", () => {
    const r = rows(), keys = r.map((x) => plateSearchKey(x.plate)), ids = (q: string) => searchPlates(r, keys, q).map((x) => x.localId);
    for (const q of ["نكد5", "نكد56", "نكد٥٦٧", "NKD 567"]) expect(ids(q), q).toContain("r9001");
    expect(ids("نكد5"), "أول رقم مختلف").not.toContain("r9003");
    expect(ids("ابح76")).toEqual(["r9002"]);          // «ابح76» = «ابح0076»
    expect(ids("567")).toContain("r9001");            // أرقام بس
    expect(ids("5678")).toEqual(r.filter((x) => x.plate.includes("5678")).map((x) => x.localId));
  });
  it("🔴 مفيش نتيجة ⇒ يقول كده، والعدد الكامل يفضل", () => {
    render(<RecordingsTable paged recordings={rows()} onDelete={() => {}} />);
    fireEvent.change(box(), { target: { value: "ققق0000" } });
    expect(bodyRows()).toBe(0);
    expect(screen.getByText(/مفيش لوحة بالرقم ده/)).toBeTruthy();
    expect(screen.getByText("إجمالي").parentElement!.textContent).toBe(`${rows().length}إجمالي`);
  });
  it("🔴 وهو بيبحث: التحديد على نتايج البحث بس — مايمسحش السجلات كلها بالغلط", () => {
    const del = vi.fn();
    render(<RecordingsTable paged recordings={rows()} onDelete={() => {}} onDeleteMany={del} />);
    fireEvent.change(box(), { target: { value: "5678" } });
    const hits = bodyRows();
    fireEvent.click(screen.getByText("تحديد النتايج"));
    expect(screen.getByText(`${hits} محددة`)).toBeTruthy();
    fireEvent.click(screen.getByText("مسح"));
    expect(del.mock.calls[0][0]).toHaveLength(hits);
    expect(del.mock.calls[0][0]).toContain("r9001");
  });
  it("🔴 التحديد بيفضل لما يمسح البحث (يحدد كذا لوحة من كذا بحث)", () => {
    render(<RecordingsTable paged recordings={rows()} onDelete={() => {}} />);
    fireEvent.change(box(), { target: { value: "نكد5678" } });
    fireEvent.click(screen.getByText("تحديد النتايج"));
    fireEvent.change(box(), { target: { value: "نكد1111" } });
    fireEvent.click(screen.getByText("تحديد النتايج"));
    expect(screen.getByText("2 محددة")).toBeTruthy();
  });
  it("🔴 الجدول مسحوب على الجنب أو نازل لتحت وبحث ⇒ يرجع لأوله (رقم اللوحة يبان في النتيجة)", () => {
    render(<RecordingsTable paged recordings={rows()} onDelete={() => {}} />);
    const scroller = document.querySelector("tbody")!.closest(".overflow-auto") as HTMLElement;
    scroller.scrollTop = 900; scroller.scrollLeft = -479;
    fireEvent.change(box(), { target: { value: "5678" } });
    expect([scroller.scrollTop, scroller.scrollLeft]).toEqual([0, 0]);
  });
  it("المفتاح بيوحّد الشكل، وبحث فاضي ⇒ الكل", () => {
    expect(plateSearchKey("أ ب ح 1234")).toBe(plateSearchKey("ابح1234"));
    const r = rows(); const keys = r.map((x) => plateSearchKey(x.plate));
    expect(searchPlates(r, keys, "  ")).toBe(r);
    expect(searchPlates(r, keys, "ابح0076").map((x) => x.localId)).toEqual(["r9002"]);
  });
});
