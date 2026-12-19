// @vitest-environment node
import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { stripLocationFromBlob } from "@/lib/locationBlob";
import { stripLocationColumns } from "@/lib/locationPrivacy";

/** 🔒📍 «الموقع للمسئولين بس»: الشيت اللي بيخرج من موبايل العضو (مشاركة/فتح/تنزيل) من غير عمود الموقع. */
function xlsxBlob(aoa: unknown[][]): Blob {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "اللوحات");
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  return new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
async function readBack(b: Blob): Promise<unknown[][]> {
  const wb = XLSX.read(new Uint8Array(await b.arrayBuffer()), { type: "array" });
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "" }) as unknown[][];
}

describe("🔴 شيل الموقع من ملف الإكسيل", () => {
  it("🔴 xlsx: عمود GPS وعمود «الموقع» بيتشالوا، والباقي زي ما هو", async () => {
    const b = xlsxBlob([
      ["رقم اللوحة", "GPS", "الحي", "الموقع", "الطراز"],
      ["ابح1234", "21.512345,39.212345", "النسيم", "https://www.google.com/maps?q=21.5,39.2", "كامري"],
      ["حبك5678", "", "الصفا", "", "يارس"],
    ]);
    const out = await readBack(await stripLocationFromBlob(b, "سجلات.xlsx"));
    expect(out).toEqual([
      ["رقم اللوحة", "الحي", "الطراز"],
      ["ابح1234", "النسيم", "كامري"],
      ["حبك5678", "الصفا", "يارس"],
    ]);
  });
  it("🔴 لينك خرائط في عمود عادي (ملاحظات) ⇒ الخانة بس بتتمسح، العمود بيفضل", async () => {
    const b = xlsxBlob([
      ["رقم اللوحة", "ملاحظات"],
      ["ابح1234", "https://maps.app.goo.gl/abc"],
      ["حبك5678", "مركونة"],
    ]);
    const out = await readBack(await stripLocationFromBlob(b, "x.xlsx"));
    expect(out).toEqual([["رقم اللوحة", "ملاحظات"], ["ابح1234", ""], ["حبك5678", "مركونة"]]);
  });
  it("🔴 csv", async () => {
    const csv = "\uFEFFرقم اللوحة,GPS,الحي\r\nابح1234,\"21.5123,39.2123\",النسيم\r\n";
    const out = await stripLocationFromBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), "x.csv");
    const text = (await out.text()).replace(/^\uFEFF/, "");
    expect(text.trim().split(/\r?\n/)).toEqual(["رقم اللوحة,الحي", "ابح1234,النسيم"]);
  });
  it("ملف من غير موقع بيرجع زي ما هو", async () => {
    const b = xlsxBlob([["رقم اللوحة", "الحي"], ["ابح1234", "النسيم"]]);
    expect(await stripLocationFromBlob(b, "x.xlsx")).toBe(b);
  });
});

describe("🔴 شيل الموقع من الصفوف", () => {
  it("🔴 لينك في عمود عادي ⇒ الخانة بس", () => {
    const t = stripLocationColumns(["اللوحة", "ملاحظات"], [{ "اللوحة": "ا1", "ملاحظات": "https://goo.gl/maps/x" }, { "اللوحة": "ب2", "ملاحظات": "مركونة" }]);
    expect(t).toEqual({ headers: ["اللوحة", "ملاحظات"], rows: [{ "اللوحة": "ا1", "ملاحظات": "" }, { "اللوحة": "ب2", "ملاحظات": "مركونة" }] });
  });
});
