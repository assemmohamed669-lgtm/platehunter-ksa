/**
 * 🩺 طه خورشد (أندرويد 1.8) — المالك (٧ ديسمبر ٢٠٢٦): «طه خورشيد لما بييجي يفرز الفرز علي الداتا عندة بيظهر بس مواقع ال
 * جي بي اس مش بتظهر وتحت في المربع اللي بيطلع معاه نتيجه فرز التشييك بتطلع المواقع معاه عادي» ⇒ «عايزك تعمل مراقبه كامله
 * وصندوق اسود عند طه».
 *
 * ملف «داتا من المسئول» بتاعه سليم (GPS في كل الصفوف والقارئ بيقراه) ⇒ السبب في **أنهي أعمدة بتطلع في النتيجة**: ملف في
 * المربع الأساسي بيحدد الأعمدة؟ «ترتيب مخصّص» مش معلّم على GPS؟ الصندوق الكامل مابيقولش ده ⇒ سطر `sort-cols` مع كل نتيجة:
 * المربعات بأعمدتها (من غير لوحات ولا أسامي ملفات) + أعمدة النتيجة ومنين + الظاهر فعلاً + كام نتيجة الموقع ظاهر فيها وكام
 * الموقع في صف الداتا بتاعها أصلاً.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DIAG_AGENT_IDS, diagEnabledFor, lightKeepsNote } from "@/lib/deviceDiag";
import { gpsResultStats, sortColsSnapshot, SORT_COLS_MAX_HEADERS } from "@/lib/sortColsDiag";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8").replace(/\r\n/g, "\n");
const TAHA = "8b152493-2868-46da-820c-5e0069d8083c";

describe("طه خورشد على الصندوق الكامل + مراقبة Voice PRO", () => {
  it("في القايمة", () => {
    expect(DIAG_AGENT_IDS).toContain(TAHA);
    expect(diagEnabledFor(TAHA)).toBe(true);
  });

  it("مكرّرش (كل حساب مرة واحدة)", () => {
    expect(new Set(DIAG_AGENT_IDS).size).toBe(DIAG_AGENT_IDS.length);
  });

  it("سطر `sort-cols` للصندوق الكامل بس — الخفيف (باقي المناديب) مابيكتبوش", () => {
    expect(lightKeepsNote("sort-cols")).toBe(false);
  });
});

describe("sortColsSnapshot — المربعات وأعمدة النتيجة", () => {
  const snap = sortColsSnapshot({
    boxes: [
      { box: "data", rows: 120, headers: ["رقم اللوحة", "الحي", "النوع"] },
      { box: "member", rows: 142585, headers: ["رقم اللوحة", "نوع السيارة ", "الشارع", "GPS"] },
      { box: "team", rows: 0, headers: [] },
    ],
    cols: [
      { label: "نوع السيارة", source: "data", sourceCols: ["النوع"] },
      { label: "الحي", source: "data", sourceCols: ["الحي"] },
      { label: "اللون", source: "referral", sourceCols: ["اللون", "Color"] },
    ],
    shown: ["نوع السيارة", "الحي"],
    orderMode: "custom",
  });

  it("🔴 المربعات الفاضية مابتتكتبش، والمليانة بعدد صفوفها وأعمدتها", () => {
    expect(snap.boxes).toEqual([
      { b: "data", n: 120, h: ["رقم اللوحة", "الحي", "النوع"] },
      { b: "member", n: 142585, h: ["رقم اللوحة", "نوع السيارة", "الشارع", "GPS"] },
    ]);
  });

  it("🔴 كل عمود نتيجة: اسمه = مصدره (d داتا / r إحالة) : أعمدة الملف اللي بيتقري منها", () => {
    expect(snap.cols).toEqual(["نوع السيارة=d:النوع", "الحي=d:الحي", "اللون=r:اللون|Color"]);
  });

  it("🔴 الظاهر فعلاً + وضع الترتيب (أساسي/مخصّص)", () => {
    expect(snap.shown).toEqual(["نوع السيارة", "الحي"]);
    expect(snap.mode).toBe("custom");
  });

  it("ملف بأعمدة كتير ⇒ أول ٣٠ + عدد الباقي، والاسم الطويل بيتقص (السطر مايكبرش)", () => {
    const many = Array.from({ length: SORT_COLS_MAX_HEADERS + 5 }, (_, i) => `عمود ${i}`);
    const long = "س".repeat(80);
    const s = sortColsSnapshot({ boxes: [{ box: "extra-1", rows: 3, headers: [long, ...many] }], cols: [], shown: [], orderMode: "basic" });
    expect(s.boxes[0].h).toHaveLength(SORT_COLS_MAX_HEADERS);
    expect(s.boxes[0].more).toBe(6);
    expect(s.boxes[0].h[0].length).toBeLessThanOrEqual(31);
  });
});

describe("gpsResultStats — الموقع ظاهر ولا موجود ومستخبي؟", () => {
  const link = "https://maps.app.goo.gl/6Dpe7mz8kux8FHau5";
  const cols = [
    { label: "الحي", source: "data" as const, sourceCols: ["الحي"] },
    { label: "GPS", source: "data" as const, sourceCols: ["GPS"] },
  ];
  const cell = (row: Record<string, string> | undefined, c: { sourceCols: string[] }) => {
    for (const k of c.sourceCols) { const v = String(row?.[k] ?? "").trim(); if (v) return v; }
    return "";
  };

  it("🔴 الموقع في عمود مش ظاهر (`gps-hidden`) ⇒ في الداتا بس مش في النتيجة", () => {
    const st = gpsResultStats(
      [
        { status: "exact", dataRow: { GPS: link, "الحي": "النسيم" } },
        { status: "exact", dataRow: { "موقع": link } },
        { status: "exact", dataRow: { "الحي": "الروضة" } },
        { status: "exact" },
        { status: "none", dataRow: { GPS: link } },
      ],
      cols,
      cell,
    );
    expect(st).toEqual({ matched: 4, withData: 3, gpsShown: 1, linkInData: 2 });
  });

  it("عمود GPS مش من ضمن الظاهر خالص ⇒ gpsShown صفر حتى لو الداتا فيها لينكات", () => {
    const st = gpsResultStats([{ status: "fuzzy", dataRow: { GPS: link } }], [cols[0]], cell);
    expect(st).toEqual({ matched: 1, withData: 1, gpsShown: 0, linkInData: 1 });
  });

  it("الإحداثيات «lat,lng» بتتحسب موقع زي اللينك", () => {
    const st = gpsResultStats([{ status: "exact", dataRow: { GPS: "24.7136, 46.6753" } }], cols, cell);
    expect(st.gpsShown).toBe(1);
    expect(st.linkInData).toBe(1);
  });
});

describe("🔌 التوصيل في صفحة الفرز", () => {
  const P = read("app/(app)/sorting/page.tsx");

  it("السطر بيتكتب مع كل نتيجة جديدة، وبس لو الصندوق شغّال على الموبايل", () => {
    const i = P.indexOf('diagNote("sort-cols"');
    expect(i).toBeGreaterThan(0);
    const before = P.slice(Math.max(0, i - 600), i);
    expect(before).toMatch(/!diagActive\(\)/);
    expect(before).toMatch(/sortColsNotedRef\.current === results/);
  });

  it("المربعات كلها: الأساسي + داتا من المسئول + المجموعة + ملفات المسئول + الإضافية + الإحالة + السجلات", () => {
    const i = P.indexOf("function sortColsBoxes(");
    expect(i).toBeGreaterThan(0);
    const body = P.slice(i, i + 2600);
    for (const b of ['"data"', '"member"', '"team"', "`group-", "`extra-", '"referral"', "`ref-", '"records"']) {
      expect(body).toContain(b);
    }
  });

  it("بيقيس على الأعمدة الظاهرة فعلاً (`allResultCols`) وبنفس قراية الخلية (`cellValue`)", () => {
    expect(P).toMatch(/gpsResultStats\(results, allResultCols, cellValue\)/);
    expect(P).toMatch(/sortColsSnapshot\(\{[^}]*cols: allResultColsRaw/);
  });

  it("التشخيص عمره ما يوقّع الفرز (try/catch)", () => {
    const i = P.indexOf('diagNote("sort-cols"');
    expect(P.slice(Math.max(0, i - 300), i)).toMatch(/try \{/);
  });
});

describe("📋 «لصق نصي» — المالك ٧ ديسمبر: «المشكله في لصق نصي عند طه خورشيد»", () => {
  const P = read("app/(app)/sorting/page.tsx");

  it("🔴 سطر `paste-cols` بعد كل فرز لصق: المربعات + الأعمدة الظاهرة + الموقع ظاهر ولا مستخبي + عدد السجلات", () => {
    const i = P.indexOf('diagNote("paste-cols"');
    expect(i).toBeGreaterThan(0);
    const before = P.slice(Math.max(0, i - 700), i);
    expect(before).toMatch(/if \(diagActive\(\)\)/);
    expect(before).toMatch(/try \{/);
    expect(before).toMatch(/pasteColumnsOf\(matches\.map\(\(m\) => m\.row\)\)/);
    const body = P.slice(i, i + 700);
    expect(body).toMatch(/sortColsSnapshot\(\{ boxes: sortColsBoxes\(\)/);
    expect(body).toMatch(/gpsResultStats\(/);
    expect(body).toMatch(/records: recordRows\.length/);
    expect(body).toMatch(/plates: tokens\.length/);
  });

  it("السطر بعد ما النتيجة اتحطت (`setPasteResults(matches)`)", () => {
    expect(P.indexOf('diagNote("paste-cols"')).toBeGreaterThan(P.indexOf("setPasteResults(matches);"));
  });

  it("للصندوق الكامل بس — الخفيف مابيكتبوش", () => {
    expect(lightKeepsNote("paste-cols")).toBe(false);
  });
});
