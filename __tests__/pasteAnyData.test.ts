/**
 * 📋 «لصق نصي» من غير ملف في المربع الأساسي — المالك (٧ ديسمبر ٢٠٢٦): «لما محمد يضيف داتا علشان تظهر عند طه وطه يحب
 * يعمل فرز لصق نصي كلمه فرز مش مفعله عنده بس لما طه يحط شيت داتا وهمي في اول مربع … بيطلع نتيجه الفرز» ⇒ «فعل الزرار».
 *
 * الفرز العادي بيقبل «داتا من المسئول» / ملفات المسئول / داتا المجموعة / مربع إضافي، واللصق كان بيشترط `dataTable` بس.
 * السوبر أدمن + طه الأول — الرجوع: `PASTE_ANY_DATA_FOR_ALL=false` وشيل الرقم.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PASTE_ANY_DATA_FOR_ALL, PASTE_ANY_DATA_IDS, pasteAnyDataFor, pasteSortReady } from "@/lib/pasteAnyData";

const P = readFileSync(join(process.cwd(), "app", "(app)", "sorting", "page.tsx"), "utf8").replace(/\r\n/g, "\n");
const TAHA = "8b152493-2868-46da-820c-5e0069d8083c";

describe("مين ياخدها — السوبر أدمن + طه الأول", () => {
  it("🔴 السوبر أدمن وطه آه، وأي حد تاني لأ (لحد ما المالك يقول للكل)", () => {
    expect(PASTE_ANY_DATA_FOR_ALL).toBe(false);
    expect(PASTE_ANY_DATA_IDS).toContain(TAHA);
    expect(pasteAnyDataFor(TAHA, false)).toBe(true);
    expect(pasteAnyDataFor("someone-else", true)).toBe(true);
    expect(pasteAnyDataFor("someone-else", false)).toBe(false);
    expect(pasteAnyDataFor(null, false)).toBe(false);
  });
});

describe("pasteSortReady — الزرار يتفعّل إمتى", () => {
  it("ملف في المربع الأساسي ⇒ زي الأول دايماً", () => {
    expect(pasteSortReady({ hasMain: true, hasOther: false, anyData: false })).toBe(true);
    expect(pasteSortReady({ hasMain: true, hasOther: true, anyData: false })).toBe(true);
  });

  it("🔴 «داتا من المسئول» (أو أي داتا تانية) من غير المربع الأساسي ⇒ شغّال للي واخدين الإصلاح", () => {
    expect(pasteSortReady({ hasMain: false, hasOther: true, anyData: true })).toBe(true);
  });

  it("باقي المناديب زي ما هم (مقفول من غير المربع الأساسي)", () => {
    expect(pasteSortReady({ hasMain: false, hasOther: true, anyData: false })).toBe(false);
  });

  it("مفيش داتا خالص ⇒ مقفول", () => {
    expect(pasteSortReady({ hasMain: false, hasOther: false, anyData: true })).toBe(false);
  });
});

describe("🔌 صفحة الفرز", () => {
  it("🔴 الزرار والتنبيه والفرز نفسه بيسألوا `pasteCanRun` (مش `dataTable` بس)", () => {
    expect(P).toMatch(/disabled=\{!pasteText\.trim\(\) \|\| !pasteCanRun \|\| pasteBusy\}/);
    expect(P).toMatch(/\{!pasteCanRun && <p className="text-xs text-alert">/);
    expect(P).toMatch(/if \(!pasteCanRun \|\| !pasteText\.trim\(\)\) return;/);
    expect(P).not.toMatch(/disabled=\{!pasteText\.trim\(\) \|\| !dataTable \|\| pasteBusy\}/);
  });

  it("`pasteCanRun` = المربع الأساسي أو (الإصلاح + أي داتا تانية: المسئول/ملفاته/المجموعة/إضافي)", () => {
    const i = P.indexOf("const pasteCanRun = ");
    expect(i).toBeGreaterThan(0);
    const body = P.slice(Math.max(0, i - 500), i + 300);
    expect(body).toMatch(/memberDataReady/);
    expect(body).toMatch(/teamDataReady/);
    expect(body).toMatch(/groupFilesReady/);
    expect(body).toMatch(/extraData\.some\(/);
    expect(body).toMatch(/usePasteAnyData\(\)|pasteAnyData/);
    expect(body).toMatch(/pasteSortReady\(/);
  });

  it("🔴 من غير المربع الأساسي مايلفّش على سلوت «data» ولا يشيل أول مصدر (كان هيشيل داتا المسئول)", () => {
    const i = P.indexOf("async function runPasteSort()");
    const body = P.slice(i, i + 4000);
    expect(body).toMatch(/const mainStreamed = dataStreamed && !!dataStreamMeta && !!dataTable && !!effectiveDataPlateCol;/);
    expect(body).toMatch(/if \(mainStreamed && dataStreamMeta\) \{/);
    expect(body).toMatch(/const allMem = mainStreamed \? collectDataSources\(rec\)\.slice\(1\) : collectDataSources\(rec\);/);
    expect(body).toMatch(/if \(mainStreamed && selectedDataSheetFilter/);
  });
});
