/**
 * 📝 ملاحظة المندوب في عمود النوع ماكانتش بتظهر في نتيجة الفرز — المالك (١٩ ديسمبر ٢٠٢٦): «هو عمل التعديل على الموبايل
 * من جوه، وبعد كده حفظ … وبعد ما حفظ فرز، ما بتطلعش التعديل اللي هو بيعمله» ⇒ «للكل على طول».
 *
 * الملف الحقيقي (داتا عفيفي، ١٥٧ ألف صف): عمود النوع اسمه «نوع السيارة » (بمسافة في الآخر). «تعديل» بيحفظ صح والفرز بيقرا
 * «متثبته» — بس جدول النتيجة بيجيب الأعمدة **بالاسم**: عمود تاني اسمه «نوع السيارة» بالظبط (ملف داتا تاني / السجلات المربوطة)
 * كان بياخد مكان عمود الملف (`new Map(...)` آخر واحد يكسب)، ويدوّر على «نوع السيارة» من غير المسافة ⇒ «—» في كل اللوحات،
 * والعمود اتنقل بعد GPS. (اتشاف في الصورة بالظبط: المحفظة › GPS › «—».)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { headerKey, rowCell, colsByLabels, isUsedHeader } from "@/lib/resultColumnPick";

type Col = { id: string; key: string; label: string; source: "data" | "referral"; sourceCol: string; sourceCols: string[] };
const col = (id: string, key: string, label: string, source: "data" | "referral", ...src: string[]): Col =>
  ({ id, key, label, source, sourceCol: src[0], sourceCols: src });

describe("🔴 اسم العمود بالمسافة الزيادة = نفس العمود", () => {
  it("«نوع السيارة » و«نوع السيارة» واحد", () => {
    expect(headerKey("نوع السيارة ")).toBe(headerKey("نوع السيارة"));
    expect(headerKey(" نوع  السيارة ")).toBe(headerKey("نوع السيارة"));
    expect(headerKey("النوع")).not.toBe(headerKey("نوع السيارة"));
  });
  it("🔴 الخانة بتتقري حتى لو اسم العمود في الصف بمسافة", () => {
    expect(rowCell({ "نوع السيارة ": "متثبته" }, "نوع السيارة")).toBe("متثبته");
    expect(rowCell({ "نوع السيارة": "و" }, "نوع السيارة ")).toBe("و");
  });
  it("الاسم بالحرف يكسب لو موجود · ومفيش ⇒ فاضي", () => {
    expect(rowCell({ "نوع السيارة": "ف", "نوع السيارة ": "و" }, "نوع السيارة")).toBe("ف");
    expect(rowCell({ "الشارع": "x" }, "نوع السيارة")).toBe("");
    expect(rowCell(undefined, "نوع السيارة")).toBe("");
  });
  it("🔴 عمود متستخدم بالمسافة ⇒ النسخة من غير مسافة متستخدمة برضه (مايتضافش عمود تاني بنفس الاسم)", () => {
    const used = new Set(["نوع السيارة ", "GPS"]);
    expect(isUsedHeader(used, "نوع السيارة")).toBe(true);
    expect(isUsedHeader(used, "اللون")).toBe(false);
  });
});

describe("🔴 colsByLabels — عمودين بنفس الاسم", () => {
  const typeData = col("type-0", "type", "نوع السيارة", "data", "نوع السيارة ");
  const refType = col("type-1", "type", "نوع السيارة (المحفظة)", "referral", "Type of car");
  const gps = col("gps-0", "gps", "GPS", "data", "GPS");
  const extraType = col("xdata-1", "xdata-نوع السيارة", "نوع السيارة", "data", "نوع السيارة");

  it("🔴 عمود الملف الأساسي يكسب (مش العمود اللي جه بعده بنفس الاسم) — ومايتكررش", () => {
    const raw = [typeData, refType, gps, extraType];
    const out = colsByLabels(raw, raw.map((c) => c.label));
    expect(out.map((c) => c.label)).toEqual(["نوع السيارة", "نوع السيارة (المحفظة)", "GPS"]);
    expect(out[0].key).toBe("type");
    expect(out[0].sourceCols[0]).toBe("نوع السيارة ");
  });
  it("🔴 عمود الملف التاني (نفس المصدر) بيتقري بعده — قيم الملفين في نفس العمود", () => {
    const out = colsByLabels([typeData, extraType], ["نوع السيارة", "نوع السيارة"]);
    expect(out[0].sourceCols).toEqual(["نوع السيارة ", "نوع السيارة"]);
  });
  it("مابيغيّرش الأعمدة الأصلية (متخزّنة في useMemo)", () => {
    colsByLabels([typeData, extraType], ["نوع السيارة"]);
    expect(typeData.sourceCols).toEqual(["نوع السيارة "]);
  });
  it("مصدرين مختلفين (داتا/إحالة) بنفس الاسم ⇒ الأول بس من غير دمج", () => {
    const a = col("c-0", "color", "اللون", "referral", "The color");
    const b = col("raw", "raw-اللون", "اللون", "data", "اللون");
    const out = colsByLabels([a, b], ["اللون"]);
    expect(out).toHaveLength(1);
    expect(out[0].source).toBe("referral");
    expect(out[0].sourceCols).toEqual(["The color"]);
  });
  it("الترتيب = ترتيب الأسامي، واسم مش موجود بيتشال", () => {
    expect(colsByLabels([typeData, gps], ["GPS", "مش موجود", "نوع السيارة"]).map((c) => c.label)).toEqual(["GPS", "نوع السيارة"]);
  });
});

describe("🔴 المالك: «ملفين داتا … بمسافة أو من غير مسافة … الاتنين يظهروا في نفس العمود»", () => {
  it("🔴 الملف الأول «نوع السيارة » والتاني «نوع السيارة» ⇒ عمود واحد فيه قيم الاتنين", () => {
    const typeData = col("type-0", "type", "نوع السيارة", "data", "نوع السيارة ");
    const extraType = col("xdata-0", "xdata-نوع السيارة", "نوع السيارة", "data", "نوع السيارة");
    const cols = colsByLabels([typeData, extraType], ["نوع السيارة", "نوع السيارة"]);
    expect(cols).toHaveLength(1);
    const cell = (row: Record<string, string>) => {
      for (const c of cols[0].sourceCols) { const v = rowCell(row, c).trim(); if (v) return v; }
      return "";
    };
    expect(cell({ "رقم اللوحة": "رسح2863", "نوع السيارة ": "متثبته" })).toBe("متثبته");   // الملف الأول
    expect(cell({ "رقم اللوحة": "رهر1733", "نوع السيارة": "سحبت" })).toBe("سحبت");       // الملف التاني
  });
  it("🔴 والعكس: الأول من غير مسافة والتاني بمسافة", () => {
    const typeData = col("type-0", "type", "نوع السيارة", "data", "نوع السيارة");
    const cols = colsByLabels([typeData], ["نوع السيارة"]);
    expect(rowCell({ "نوع السيارة ": "مركونه" }, cols[0].sourceCols[0])).toBe("مركونه");
  });
});

describe("🔴 صفحة الفرز بتعدّي على الحل", () => {
  const src = readFileSync(join(process.cwd(), "app/(app)/sorting/page.tsx"), "utf8");
  it("🔴 أعمدة نتيجة الداتا بـcolsByLabels (مش new Map — آخر واحد يكسب)", () => {
    expect(src).toMatch(/colsByLabels\(pickableColsRaw, labels\)/);
    expect(src).not.toMatch(/new Map\(pickableColsRaw\.map/);
  });
  it("🔴 الخانة بـrowCell · والأعمدة الإضافية بـisUsedHeader", () => {
    expect(src).toMatch(/rowCell\(row, c\)/);
    expect(src).toMatch(/!isUsedHeader\(usedData, h\)/);
    expect(src).toMatch(/!isUsedHeader\(usedRef, h\)/);
  });
});
