/**
 * 📍 «العنوان» في نتيجة فرز الشهايد — المالك (١٨ ديسمبر ٢٠٢٦): «الناس لما بتفرز علي الشهايد ليه مش بيظهر في نتيجه الفرز
 * عمود العنوان» ⇒ «للكل على طول» + «صلّحه كمان» في نافذة السجلات بتاعة «فرز المطلوب».
 *
 * السبب:
 *  · نافذة السجلات كانت بتقرا «الشارع»/«العنوان» بس — وحي المندوب متسجّل بـ٣ أسامي تانية حسب المصدر: التشييك
 *    «الحي-الشارع» · Voice PRO «اسم الحي - الشارع» · المجمّع «اسم الحي» (+ «اسم الشارع» اللي المندوب بيكتبه) ⇒ فاضي.
 *    (الفرز العادي اتصلّح ٢٠ أكتوبر — `lib/recordArea.ts` — والشهايد/المطلوب ماخدوش الإصلاح.)
 *  · نافذة الداتا: «العنوان» من عمود الشارع بس، و«الحي» كان مستخبي إلا للسوبر أدمن + عادل (#570) ⇒ للكل.
 *  · المشاركة (صورة/إكسيل) بتشيل العمود الفاضي ⇒ «العمود مش بيظهر» خالص.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { recordPlaceOf } from "@/lib/recordPlace";
import { runDailyCertSort, type DailyCertSortInput } from "@/lib/dailyCertSort";
import type { DailyCertEntry } from "@/lib/certDaily";
import type { FieldCheckEntry } from "@/lib/idb";
import { CERT_DISTRICT_DEFAULT_FOR_ALL, certDistrictDefaultFor } from "@/lib/certDistrictDefault";

const MJ = "fc-mj-abc";

describe("🔴 recordPlaceOf — عنوان وحي السجل من أي مصدر", () => {
  it("🔴 التشييك: «الحي-الشارع» ⇒ العنوان", () => {
    expect(recordPlaceOf({ id: "e1", row: { "الحي-الشارع": "النسيم - شارع ١٥" } }))
      .toEqual({ address: "النسيم - شارع ١٥", district: "" });
  });
  it("🔴 Voice PRO: «اسم الحي - الشارع» ⇒ العنوان", () => {
    expect(recordPlaceOf({ id: "e2", row: { "اسم الحي - الشارع": "الملز" } }))
      .toEqual({ address: "الملز", district: "" });
  });
  it("🔴 المجمّع: «اسم الشارع» ⇒ العنوان و«اسم الحي» ⇒ الحي", () => {
    expect(recordPlaceOf({ id: MJ, row: { "اسم الحي": "حي الروضة", "اسم الشارع": "شارع الأمير" } }))
      .toEqual({ address: "شارع الأمير", district: "حي الروضة" });
  });
  it("🔴 المجمّع من غير شارع ⇒ الحي في العنوان (من غير ما يتكرر في عمودين)", () => {
    expect(recordPlaceOf({ id: MJ, row: { "اسم الحي": "حي الروضة" } }))
      .toEqual({ address: "حي الروضة", district: "" });
  });
  it("🔴 التشييك + «اسم الشارع» اللي المندوب كتبه ⇒ الشارع عنوان والحي-الشارع حي", () => {
    expect(recordPlaceOf({ id: "e3", row: { "الحي-الشارع": "النسيم", "اسم الشارع": "شارع ١٥" } }))
      .toEqual({ address: "شارع ١٥", district: "النسيم" });
  });
  it("التسجيل: «الشارع» + «الحي» زي الأول بالظبط", () => {
    expect(recordPlaceOf({ id: "e4", row: { "الشارع": "شارع التخصصي", "الحي": "العليا" } }))
      .toEqual({ address: "شارع التخصصي", district: "العليا" });
  });
  it("حي المندوب يكسب «العنوان» اللي جاي من ملف البنك (عنوان صاحب العربية)", () => {
    expect(recordPlaceOf({ id: "e5", row: { "العنوان": "عنوان البنك", "الحي-الشارع": "النسيم" } }).address).toBe("النسيم");
    expect(recordPlaceOf({ id: "e6", row: { "العنوان": "عنوان البنك" } }).address).toBe("عنوان البنك");
  });
  it("«اسم الحي» في سجل **مش** من المجمّع = عمود من ملف البنك ⇒ مايتقريش", () => {
    expect(recordPlaceOf({ id: "e7", row: { "اسم الحي": "من البنك" } })).toEqual({ address: "", district: "" });
  });
  it("سجل من غير صف ⇒ فاضي من غير غلط", () => {
    expect(recordPlaceOf({ id: "e8" })).toEqual({ address: "", district: "" });
  });
});

describe("🔴 نافذة السجلات في فرز الشهايد", () => {
  const cert = (plate: string): DailyCertEntry => ({
    fileId: plate, name: `${plate}.pdf`, createdAt: "2026-12-18T08:00:00.000Z", plate, plateText: plate,
    vin: "", bank: "", tenant: "", make: "", model: "", year: "", color: "", status: "", certDate: "", certNo: "",
  });
  const fe = (id: string, plate: string, row: Record<string, string>): FieldCheckEntry =>
    ({ id, plate, row, method: "يدوي", checkedAt: "2026-12-18T09:00:00.000Z" }) as FieldCheckEntry;
  const input = (fieldEntries: FieldCheckEntry[]): DailyCertSortInput => ({
    certs: ["ابح1234", "ابح1235", "ابح1236"].map(cert), sources: [], iterate: async () => {},
    fieldEntries, chassisRecords: [], checkPlates: new Set(), checkVins: new Set(), fmtDate: (s) => s,
  });

  it("🔴 التشييك / Voice PRO / المجمّع — العنوان مايطلعش فاضي", async () => {
    const out = await runDailyCertSort(input([
      fe("a", "ابح1234", { "الحي-الشارع": "حي التشييك" }),
      fe("b", "ابح1235", { "اسم الحي - الشارع": "حي فويس برو" }),
      fe(MJ, "ابح1236", { "اسم الحي": "حي المجمع", "اسم الشارع": "شارع المجمع" }),
    ]));
    expect(out.recordRows.map((r) => [r.address, r.district ?? ""])).toEqual([
      ["حي التشييك", ""], ["حي فويس برو", ""], ["شارع المجمع", "حي المجمع"],
    ]);
  });
});

describe("🔴 المصدر بيعدّي على recordPlaceOf (الشهايد + فرز المطلوب)", () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
  it("🔴 فرز الشهايد", () => {
    const src = read("lib/dailyCertSort.ts");
    expect(src).toMatch(/recordPlaceOf\(e\)/);
    expect(src).not.toMatch(/e\.row\?\.\["الشارع"\]/);
  });
  it("🔴 نافذة السجلات في «فرز المطلوب»", () => {
    const src = read("app/(app)/wanted/page.tsx");
    expect(src).toMatch(/recordPlaceOf\(e\)/);
    expect(src).not.toMatch(/e\.row\?\.\["الشارع"\]/);
  });
});

describe("🟢 «الحي» جنب «العنوان» في نافذة الداتا — للكل", () => {
  it("🔴 CERT_DISTRICT_DEFAULT_FOR_ALL = true ⇒ أي مندوب", () => {
    expect(CERT_DISTRICT_DEFAULT_FOR_ALL).toBe(true);
    expect(certDistrictDefaultFor("x", false)).toBe(true);
    expect(certDistrictDefaultFor(null, false)).toBe(true);
  });
});
