/**
 * 🏘️🛣️ «داتا التسجيلات» — «اسم الحي» و«اسم الشارع» يظهروا ويتعدّلوا جوّه البرنامج (١٣ ديسمبر ٢٠٢٦).
 *
 * المالك: «في سجل التسجيل لما المندوب بيفتحه علي البرنامج مش مبين فيه الشارع والحي اظهرهم علشان المناديب بتقولي
 * عايزين نعدل في الشارع والحي ولما بيعملو تعديل مش بيظهر الاعمدة بتاعتهم … بيظهر معاهم عادي لما بيشاركو ملف
 * التسجيل واتس اب».
 *
 * السبب: نافذة «تعديل اللوحات» كانت بتقرا الحي بـ`areaOf` (عمود «الحي-الشارع» بتاع التشييك) — وسجلات المجمّع
 * حيّها في «اسم الحي» وشارعها في «اسم الشارع» (`mujammaaRecordOf`) ⇒ الخانة «—» دايماً، والشارع مالوش عمود
 * خالص. المشاركة (`buildFieldRows`) كانت بتقراهم صح، عشان كده بيظهروا في الواتساب.
 *
 * ⛔ «سجل التشييك» (اللي المناديب شغّالين عليه) مايتغيّرش ولا حرف — كله ورا `recTab === "mjdata"`.
 * 🟢 للكل من ١٣ ديسمبر ٢٠٢٦ (`MJ_AREA_EDIT_FOR_ALL = true`) — المالك: «افتح للكل». الرجوع = `false` (السوبر أدمن بس).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MJ_AREA_EDIT_COLUMNS,
  MJ_AREA_EDIT_FOR_ALL,
  mjAreaEditOn,
  mjAreaEditValue,
  MUJAMMAA_DISTRICT_KEY,
} from "@/lib/mujammaaRecords";
import { STREET_KEY } from "@/lib/streetName";

describe("أعمدة الحي والشارع في «تعديل اللوحات»", () => {
  it("عمودين بنفس أسامي سجل المجمّع والمشاركة: «اسم الحي» ثم «اسم الشارع»", () => {
    expect([...MJ_AREA_EDIT_COLUMNS]).toEqual([MUJAMMAA_DISTRICT_KEY, STREET_KEY]);
    expect([...MJ_AREA_EDIT_COLUMNS]).toEqual(["اسم الحي", "اسم الشارع"]);
  });

  it("الحي والشارع اللي في السجل بيظهروا زي ما هم", () => {
    const row = { "اسم الحي": "النرجس", "اسم الشارع": "طريق الملك فهد" };
    expect(mjAreaEditValue(row, "اسم الحي")).toBe("النرجس");
    expect(mjAreaEditValue(row, "اسم الشارع")).toBe("طريق الملك فهد");
  });

  it("سجل من غير «اسم الحي» ⇒ نفس الحي اللي في العرض والمشاركة (`mujammaaDistrictOf`)", () => {
    expect(mjAreaEditValue({ "الحي-الشارع": "حي الياسمين" }, "اسم الحي")).toBe("حي الياسمين");
  });

  it("المندوب مسح الخانة بإيده ⇒ تفضل فاضية (مايرجعش فيها الكلام القديم وهو بيكتب)", () => {
    expect(mjAreaEditValue({ "اسم الحي": "", "الحي-الشارع": "حي الياسمين" }, "اسم الحي")).toBe("");
    expect(mjAreaEditValue({ "اسم الشارع": "" }, "اسم الشارع")).toBe("");
  });

  it("من غير شارع ⇒ خانة فاضية", () => {
    expect(mjAreaEditValue({}, "اسم الشارع")).toBe("");
    expect(mjAreaEditValue(null, "اسم الشارع")).toBe("");
    expect(mjAreaEditValue(undefined, "اسم الحي")).toBe("");
  });

  it("🟢 للكل (المالك ١٣ ديسمبر: «افتح للكل») — وفي «داتا التسجيلات» بس", () => {
    expect(MJ_AREA_EDIT_FOR_ALL).toBe(true);
    expect(mjAreaEditOn("mjdata", true)).toBe(true);
    expect(mjAreaEditOn("mjdata", false)).toBe(true);
    // ⛔ «سجل التشييك» زي ما هو للكل
    expect(mjAreaEditOn("check", true)).toBe(false);
    expect(mjAreaEditOn("check", false)).toBe(false);
  });
});

const SRC = readFileSync(join(__dirname, "..", "app", "(app)", "instant-check", "page.tsx"), "utf8").replace(/\r\n/g, "\n");
const EDITOR = (() => {
  const i = SRC.indexOf("نافذة «إظهار وتعديل اللوحات» — تعديل/حذف بتأكيد حفظ ──");
  return SRC.slice(i, SRC.indexOf("function AutoExportToggle", i));
})();
const COMPACT = (() => {
  const i = SRC.indexOf("{/* عرض مصغّر — ٤ سيارات بس");
  const head = SRC.lastIndexOf("<thead", i);
  return SRC.slice(head, SRC.indexOf("</tr>", SRC.indexOf("formatDate(e.checkedAt)", i)));
})();

describe("الصفحة — الحي والشارع في «داتا التسجيلات»", () => {
  it("المفتاح بيتحسب مرة: التاب + السوبر أدمن", () => {
    expect(SRC).toMatch(/const mjAreaEdit = mjAreaEditOn\(recTab, isSuper\);/);
  });

  it("المحرّر: عمودين «اسم الحي» و«اسم الشارع» بيتعدّلوا في المسوّدة (بيتحفظوا مع «احفظ التعديلات»)", () => {
    expect(EDITOR).toMatch(/\{mjAreaEdit\s*\?\s*MJ_AREA_EDIT_COLUMNS\.map\(\(k\) => \(\s*<th key=\{k\}[^>]*>\{k\}<\/th>/);
    expect(EDITOR).toMatch(/onChange=\{\(ev\) => peUpdateField\(e\.id, k, ev\.target\.value\)\}/);
    // عضو المجموعة المقفول عليه التعديل ⇒ يشوف بس زي باقي الخانات
    expect(EDITOR).toMatch(/value=\{mjAreaEditValue\(e\.row, k\)\} readOnly=\{memberLocks\.edit\}/);
  });

  it("⛔ «سجل التشييك» والمفتاح مقفول: عمود «الحي-الشارع» القديم زي ما هو بالحرف", () => {
    expect(EDITOR).toMatch(/:\s*<th className="border-b border-l border-border px-2 py-2 text-right font-bold whitespace-nowrap">الحي-الشارع<\/th>\}/);
    expect(EDITOR).toMatch(/:\s*<td className="border-l border-border p-1 whitespace-nowrap text-muted">\{areaOf\(e\.row\) \|\| "—"\}<\/td>\}/);
  });

  it("العرض المصغّر: «اسم الشارع» جنب «اسم الحي» — والحي زي ما هو", () => {
    expect(COMPACT).toMatch(/\{recTab === "mjdata" \? "اسم الحي" : "الحي-الشارع"\}<\/th>\s*\{mjAreaEdit && <th[^>]*>اسم الشارع<\/th>\}/);
    expect(COMPACT).toMatch(/\{mjAreaEdit && <td[^>]*>\{String\(e\.row\?\.\[STREET_KEY\] \?\? ""\) \|\| "—"\}<\/td>\}/);
  });
});
