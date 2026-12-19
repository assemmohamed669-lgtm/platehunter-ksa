// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  memberLocks, NO_LOCKS, isRouteLockedForMember, saveCachedLocks, loadCachedLocks, sheetShareLocked, locationHiddenNow,
} from "@/lib/groupLocks";
import { leaderView, leaderSettingsPatch } from "@/lib/leaderSettings";
import { blockSheetShare, SHEET_SHARE_LOCKED_MSG } from "@/lib/memberShareGuard";
import { isLocationHeader, stripLocationColumns, stripLocationText } from "@/lib/locationPrivacy";

/**
 * 🔒 خصوصية شغل الأعضاء (المالك ٢٠ ديسمبر ٢٠٢٦): «المسئولين يقدرو يتحكمو في كل حاجه بالنسبه ل مجموعتهم … شغل الناس دي
 * كلها اللي في مجموعتهم يظهر فقط ل المسئولين». قراراته:
 *   • «الأعضاء مايشوفوش سجلاتهم» في إيد المسئول — و«لا يشوفوها ولا يشاركوها ولا ينزلوها».
 *   • «الموقع للمسئولين بس» — «يتشال من عند الاعضاء بس يظهرلو فقط السيارة اللي طلعت معاه مطلوبه».
 *   • «مايحمّلوش» ⇒ «يقدر فقط يشارك مقاطع الصوت … ميقدرش يشارك الشيت ابدا».
 */
const LEADER = "11111111-1111-4111-8111-111111111111";
const CO = "22222222-2222-4222-8222-222222222222";
const ME = "33333333-3333-4333-8333-333333333333";

describe("🔴 الأقفال الجديدة", () => {
  it("🔴 «مايشوفوش سجلاتهم» ⇒ كمان مايشاركوهاش ولا ينزّلوها", () => {
    expect(memberLocks({ leader_id: LEADER, lock_member_records: true }, { id: ME, team: "أ" }))
      .toEqual({ ...NO_LOCKS, records: true, download: true });
  });
  it("🔴 «الموقع للمسئولين بس» ⇒ العضو بس", () => {
    const s = { leader_id: LEADER, co_leader_ids: [CO], lock_member_location: true };
    expect(memberLocks(s, { id: ME, team: "أ" })).toEqual({ ...NO_LOCKS, location: true });
    expect(memberLocks(s, { id: LEADER, team: "أ" })).toEqual(NO_LOCKS);
    expect(memberLocks(s, { id: CO, team: "أ" })).toEqual(NO_LOCKS);
    expect(memberLocks(s, { id: ME, team: "أ", role: "admin" })).toEqual(NO_LOCKS);
  });
  it("الافتراضي: مفيش قفل موقع", () => {
    expect(NO_LOCKS.location).toBe(false);
    expect(memberLocks({ leader_id: LEADER }, { id: ME, team: "أ" }).location).toBe(false);
  });
  it("🔴 صفحة الخرائط مقفولة مع قفل الموقع (الصفحة كلها مواقع)", () => {
    expect(isRouteLockedForMember("/maps", { ...NO_LOCKS, location: true })).toBe(true);
    expect(isRouteLockedForMember("/instant-check", { ...NO_LOCKS, location: true })).toBe(false);
  });
  it("🔴 مشاركة الشيتات مقفولة مع «مايحمّلوش» أو «مايشوفوش سجلاتهم»", () => {
    expect(sheetShareLocked(NO_LOCKS)).toBe(false);
    expect(sheetShareLocked({ ...NO_LOCKS, download: true })).toBe(true);
    expect(sheetShareLocked({ ...NO_LOCKS, records: true })).toBe(true);
    expect(sheetShareLocked({ ...NO_LOCKS, sort: true, edit: true, location: true })).toBe(false);
  });
  it("🔴 الحفظ على الجهاز بيحفظ قفل الموقع (من غير نت)", () => {
    saveCachedLocks({ ...NO_LOCKS, location: true });
    expect(loadCachedLocks()).toEqual({ ...NO_LOCKS, location: true });
    expect(locationHiddenNow()).toBe(true);
    saveCachedLocks(NO_LOCKS);
    expect(locationHiddenNow()).toBe(false);
  });
});

describe("🔴 «إدارة مجموعتي»: المسئول بيتحكّم في المفتاحين", () => {
  it("🔴 «مايشوفوش سجلاتهم» و«الموقع للمسئولين بس»", () => {
    expect(leaderSettingsPatch({ lockRecords: true, lockLocation: true }, [ME]))
      .toEqual({ lock_member_records: true, lock_member_location: true });
    expect(leaderSettingsPatch({ lockRecords: false, lockLocation: false }, [ME]))
      .toEqual({ lock_member_records: false, lock_member_location: false });
  });
  it("بيظهروا في صفحة المسئول", () => {
    expect(leaderView({ lock_member_records: true, lock_member_location: true })).toMatchObject({ lockRecords: true, lockLocation: true });
    expect(leaderView(null)).toMatchObject({ lockRecords: false, lockLocation: false });
  });
});

describe("🔴 حارس مشاركة الشيتات", () => {
  beforeEach(() => { saveCachedLocks(NO_LOCKS); vi.restoreAllMocks(); });
  it("🔴 مقفول ⇒ رسالة ومفيش مشاركة", () => {
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    saveCachedLocks({ ...NO_LOCKS, download: true });
    expect(blockSheetShare()).toBe(true);
    expect(alert).toHaveBeenCalledWith(SHEET_SHARE_LOCKED_MSG);
  });
  it("مفتوح ⇒ عادي", () => {
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    expect(blockSheetShare()).toBe(false);
    expect(alert).not.toHaveBeenCalled();
  });
  it("الرسالة بتقول إن المقاطع الصوتية والتصدير للسجلات شغّالين", () => {
    expect(SHEET_SHARE_LOCKED_MSG).toMatch(/مسئول المجموعة/);
    expect(SHEET_SHARE_LOCKED_MSG).toMatch(/الصوت/);
  });
});

describe("🔴 شيل الموقع", () => {
  it("🔴 أعمدة الموقع", () => {
    for (const h of ["GPS", "gps", "الموقع", "موقع", "رابط الموقع", "الموقع (GPS)", "📍 الموقع", "Location", "location link",
      "Maps", "خريطة", "الخريطة", "الإحداثيات", "احداثيات", "lat", "lng", "Latitude", "Longitude", "لوكيشن", "اللوكيشن"]) {
      expect(isLocationHeader(h), h).toBe(true);
    }
    for (const h of ["رقم اللوحة", "الحي", "اسم الشارع", "العنوان", "الطراز", "المندوب", "التاريخ", "البنك", "موقف"]) {
      expect(isLocationHeader(h), h).toBe(false);
    }
  });
  it("🔴 أي عمود فيه لينك خرائط بيتشال حتى لو اسمه غريب", () => {
    const t = stripLocationColumns(["اللوحة", "x"], [{ "اللوحة": "ابح1234", x: "https://maps.google.com/?q=21.5,39.2" }, { "اللوحة": "حبك1", x: "" }]);
    expect(t.headers).toEqual(["اللوحة"]);
    expect(t.rows).toEqual([{ "اللوحة": "ابح1234" }, { "اللوحة": "حبك1" }]);
  });
  it("🔴 الأعمدة التانية زي ما هي", () => {
    const t = stripLocationColumns(["اللوحة", "GPS", "الحي"], [{ "اللوحة": "ابح1234", GPS: "21.5,39.2", "الحي": "النسيم" }]);
    expect(t).toEqual({ headers: ["اللوحة", "الحي"], rows: [{ "اللوحة": "ابح1234", "الحي": "النسيم" }] });
  });
  it("🔴 النص: لينكات الخرائط وسطور الموقع بتتشال", () => {
    const text = [
      "🚗 ابح 1234",
      "الطراز: كامري",
      "📍 الموقع: https://www.google.com/maps?q=21.5,39.2",
      "https://maps.google.com/?q=21.5,39.2",
      "GPS: 21.512345,39.212345",
      "الحي: النسيم",
      "https://goo.gl/maps/abc",
      "https://maps.app.goo.gl/xyz",
    ].join("\n");
    expect(stripLocationText(text)).toBe("🚗 ابح 1234\nالطراز: كامري\nالحي: النسيم");
  });
  it("نص من غير موقع بيفضل زي ما هو", () => {
    expect(stripLocationText("ابح 1234\nكامري")).toBe("ابح 1234\nكامري");
  });
});

describe("🔴 «مايشوفوش سجلاتهم» — كل الأماكن اللي بتقرا السجلات", () => {
  beforeEach(() => saveCachedLocks(NO_LOCKS));
  it("🔴 فرز «صوت فقط» ومربع «شيت السجلات»: مفيش سجلات ولا عدد", async () => {
    const { getRecordsEntries, getRecordsSummary } = await import("@/lib/recordsSheet");
    saveCachedLocks({ ...NO_LOCKS, records: true });
    expect(await getRecordsEntries()).toEqual([]);
    expect(await getRecordsSummary()).toEqual({ check: 0, mj: 0 });
  });
  it("🔴 «شهايد النهارده» مابتقراش السجلات للعضو المقفول عليه", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync("components/DailyCertSort.tsx", "utf8");
    expect(src).toMatch(/recordsLockedNow\(\)\s*\?\s*Promise\.resolve\(\[\]/);
  });
});

describe("🔴 الموقع مستخبي من كل الشاشات مرة واحدة", () => {
  it("🔴 العلامة على <html>", async () => {
    const { applyLocationHiding, HIDE_LOCATION_ATTR } = await import("@/lib/locationPrivacy");
    applyLocationHiding(true);
    expect(document.documentElement.getAttribute(HIDE_LOCATION_ATTR)).toBe("1");
    applyLocationHiding(false);
    expect(document.documentElement.hasAttribute(HIDE_LOCATION_ATTR)).toBe(false);
  });
  it("🔴 القاعدة بتخفي لينكات الخرائط والخريطة", async () => {
    const fs = await import("node:fs");
    const css = fs.readFileSync("app/globals.css", "utf8");
    for (const sel of [`a[href*="google.com/maps"]`, `a[href*="maps.app.goo.gl"]`, `a[href^="geo:"]`, `.leaflet-container`, `[data-loc]`]) {
      expect(css).toContain(`html[data-hide-loc="1"] ${sel}`);
    }
  });
  it("🔴 الـlayout بيحطها من أقفال العضو", async () => {
    const fs = await import("node:fs");
    expect(fs.readFileSync("app/(app)/layout.tsx", "utf8")).toMatch(/applyLocationHiding\(memberLocks\.location\)/);
  });
});

describe("🔴 صور الجدول من غير موقع", () => {
  beforeEach(() => saveCachedLocks(NO_LOCKS));
  it("🔴 الصورة بتتبني من غير عمود الموقع للعضو المقفول عليه", async () => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function () {
      return { font: "10px x", measureText: (t: string) => ({ width: Array.from(t).length * 6 }) };
    } as unknown as typeof real;
    try { await checkImage(); } finally { HTMLCanvasElement.prototype.getContext = real; }
  });
  async function checkImage() {
    const { planTableImages } = await import("@/lib/plateImage");
    saveCachedLocks({ ...NO_LOCKS, location: true });
    const p = planTableImages({ title: "x", columns: ["رقم اللوحة", "GPS", "الحي"], rows: [["ابح1234", "https://www.google.com/maps?q=1.5,2.5", "النسيم"]] });
    expect(p.opts.columns).toEqual(["رقم اللوحة", "الحي"]);
    expect(p.opts.rows).toEqual([["ابح1234", "النسيم"]]);
    saveCachedLocks(NO_LOCKS);
    expect(planTableImages({ title: "x", columns: ["رقم اللوحة", "GPS"], rows: [["ا1", "1.5,2.5"]] }).opts.columns).toEqual(["رقم اللوحة", "GPS"]);
  }
});

describe("🔴 الحارس قاعد في أدوات المشاركة نفسها", () => {
  beforeEach(() => { saveCachedLocks(NO_LOCKS); vi.restoreAllMocks(); });
  it("🔴 مشاركة نص / نسخ ⇒ مقفولة", async () => {
    vi.spyOn(window, "alert").mockImplementation(() => {});
    const { shareTextViaChooser, shareOneText, copyShareText, copyForWhatsApp, shareImageWithText } = await import("@/lib/share");
    saveCachedLocks({ ...NO_LOCKS, download: true });
    expect(await shareTextViaChooser("ابح 1234")).toBe("cancelled");
    expect(await shareOneText("ابح 1234")).toBe("cancelled");
    expect(await copyShareText("ابح 1234")).toBe(false);
    expect(await copyForWhatsApp("ابح 1234")).toBe(false);
    expect(await shareImageWithText("data:image/png;base64,", "x", "a.png", "t")).toBe("cancelled");
  });
  it("🔴 تنزيل/مشاركة إكسيل ⇒ مقفولة (مفيش ملف بيتعمل)", async () => {
    vi.spyOn(window, "alert").mockImplementation(() => {});
    const created = vi.fn(() => "blob:x");
    const realCreate = URL.createObjectURL;
    URL.createObjectURL = created as unknown as typeof URL.createObjectURL;
    try {
      const { downloadExcelBlob, shareExcelBlob, openExcelBlob } = await import("@/lib/excel");
      saveCachedLocks({ ...NO_LOCKS, records: true });
      downloadExcelBlob(new Blob(["x"]), "a.xlsx");
      await shareExcelBlob(new Blob(["x"]), "a.xlsx", "t");
      await openExcelBlob(new Blob(["x"]), "a.xlsx");
      expect(created).not.toHaveBeenCalled();
    } finally { URL.createObjectURL = realCreate; }
  });
  it("🔴 النسخ للحافظة: مقفول ⇒ مفيش نسخ؛ الموقع مقفول ⇒ بيتشال", async () => {
    vi.spyOn(window, "alert").mockImplementation(() => {});
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const { copyMemberData } = await import("@/lib/memberShareGuard");
    saveCachedLocks({ ...NO_LOCKS, download: true });
    expect(await copyMemberData("ابح 1234")).toBe(false);
    expect(writeText).not.toHaveBeenCalled();
    saveCachedLocks({ ...NO_LOCKS, location: true });
    expect(await copyMemberData("ابح 1234\n📍 https://www.google.com/maps?q=1.5,2.5")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("ابح 1234");
  });
  it("🔴 أزرار النسخ في الصفحات بتعدّي على الحارس", async () => {
    const fs = await import("node:fs");
    for (const f of ["app/(app)/instant-check/page.tsx", "app/(app)/sorting/page.tsx", "app/(app)/maps/page.tsx", "components/RecordingsTable.tsx",
      "components/VoiceOnlySort.tsx", "components/WantedResultsTable.tsx"]) {
      expect(fs.readFileSync(f, "utf8"), f).toMatch(/copyMemberData\(/);
    }
    expect(fs.readFileSync("app/(app)/registration/page.tsx", "utf8")).toMatch(/async function handleShareExcelFor[^]*?if \(blockSheetShare\(\)\) return;/);
  });
  it("🔴 المقاطع الصوتية برّه الحارس (مسموحة دايماً)", async () => {
    const fs = await import("node:fs");
    expect(fs.readFileSync("components/mujammaa/lib/clipShare.ts", "utf8")).not.toMatch(/memberShareGuard|blockSheetShare/);
  });
});

describe("🔴 أعمدة الموقع في الجداول بتستخبى (العنوان والخانات مع بعض — من غير ما الجدول يتلخبط)", () => {
  it("🔴 كل عنوان «GPS» / «الموقع» ثابت عليه data-loc", async () => {
    const fs = await import("node:fs");
    const files = ["app/(app)/instant-check/page.tsx", "app/(app)/sorting/page.tsx", "components/GroupRecordsView.tsx", "components/RecordingsTable.tsx",
      "components/mujammaa/components/PlateTable.tsx", "components/ChassisResultsBox.tsx"];
    for (const f of files) {
      const src = fs.readFileSync(f, "utf8");
      const ths = src.match(/<th[^>]*>(GPS|الموقع)<\/th>/g) ?? [];
      expect(ths.length, f).toBeGreaterThan(0);
      for (const th of ths) expect(th, f).toMatch(/data-loc/);
      // عدد خانات الموقع المستخبية = عدد العناوين (العمود كله بيختفي)
      const tds = (src.match(/<td data-loc /g) ?? []).length;
      expect(tds, f).toBe(ths.length);
    }
  });
  it("🔴 الأعمدة اللي جاية من الملف نفسه: العنوان والخانة بنفس الشرط", async () => {
    const fs = await import("node:fs");
    for (const f of ["app/(app)/instant-check/page.tsx", "app/(app)/sorting/page.tsx", "components/VoiceOnlySort.tsx", "components/DataEditTable.tsx"]) {
      const src = fs.readFileSync(f, "utf8");
      const th = (src.match(/<th key=\{(\w+(?:\.\w+)?)\} data-loc=\{isLocationHeader\(\1(?:\.label)?\)/g) ?? []).length;
      const td = (src.match(/<td key=\{(\w+(?:\.\w+)?)\} data-loc=\{isLocationHeader\(\1(?:\.label)?\)/g) ?? []).length;
      expect(th, f).toBeGreaterThan(0);
      expect(td, f).toBe(th);
    }
  });
});
