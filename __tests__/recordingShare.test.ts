/**
 * 📤 «مشاركة التسجيل» من صفحة التسجيل (المالك ٢ ديسمبر ٢٠٢٦):
 * «عايزك تضيفلي زر مشاركه لما المشترك يدوس عليه يشارك معاه التسجيلات اللي فرغها واتس اب والشيت اللي بيشاركه يتشارك
 * بأسم "تسجيل ويكتب تاريخ اليوم والوقت اللي سجل وفرغ دة فيه المهم اللي يتشارك معاك اللي موجود في الصفحه مش كل التسجيلات
 * … البيانات من اليمين لليسار والخط بولد ولو فيه لوحات متشابهه تبقي ملونه بلون واحد … ولو لوحات تاني يبقي لون جديد».
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  recordingShareName,
  recordingShareRows,
  recordingShareTime,
  RECORDING_DUP_HEX,
} from "@/lib/recordingShare";
import { MJ_SHARE_FOR_DELEGATES } from "@/lib/mujammaaAccess";
import type { PlateEntry } from "@/components/mujammaa/lib/plateEntry";

const at = (h: number, m: number) => new Date(2026, 11, 2, h, m).getTime();

function plate(p: string, over: Partial<PlateEntry> = {}): PlateEntry {
  return {
    id: `plate-${p}-${Math.random()}`,
    review: { plate: p, heardPlate: p, letters: [...p.slice(0, 3)], digits: p.slice(3), confidence: 90, status: "solid", corrections: [], notes: [], raw: p, order: 1 },
    pin: null,
    match: { kind: "none", similarity: 0 },
    capturedAt: at(11, 24),
    source: "batch",
    ...over,
  } as unknown as PlateEntry;
}

describe("📛 اسم الشيت: «تسجيل» + تاريخ اليوم + الوقت", () => {
  it("🔴 «تسجيل 02-12-2026 11.24.xlsx» (من غير «:» — ممنوعة في أسماء الملفات)", () => {
    expect(recordingShareName(new Date(2026, 11, 2, 11, 24), "xlsx")).toBe("تسجيل 02-12-2026 11.24.xlsx");
    expect(recordingShareName(new Date(2026, 0, 5, 9, 3), "csv")).toBe("تسجيل 05-01-2026 09.03.csv");
  });

  it("🔴 الوقت = وقت التسجيل (أقدم لوحة في الصفحة) — مش وقت الضغط على المشاركة", () => {
    expect(recordingShareTime([plate("حلب8984", { capturedAt: at(11, 30) }), plate("دبا5681", { capturedAt: at(11, 24) })]))
      .toEqual(new Date(at(11, 24)));
  });

  it("مفيش وقت سليم ⇒ null (اللي بينادي بياخد دلوقتي)", () => {
    expect(recordingShareTime([])).toBeNull();
    expect(recordingShareTime([plate("حلب8984", { capturedAt: Number.NaN })])).toBeNull();
  });
});

describe("📋 صفوف الشيت = اللي في الصفحة بالظبط", () => {
  it("🔴 أعمدة جدول الصفحة: رقم اللوحة · النوع · اسم الحي · ملاحظة · GPS · التاريخ", () => {
    const { rows } = recordingShareRows([
      plate("حلب8984", {
        vehicleType: "ملاكي",
        neighborhood: "النسيم",
        note: "قدام البيت",
        pin: { lat: 24.7, lng: 46.7, accuracy: 5, at: 1, stale: false } as PlateEntry["pin"],
        capturedAt: at(11, 24),
      }),
    ]);
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0])).toEqual(["رقم اللوحة", "النوع", "اسم الحي", "ملاحظة", "GPS", "التاريخ"]);
    expect(rows[0]["رقم اللوحة"]).toBe("حلب8984");
    expect(rows[0]["النوع"]).toBe("ملاكي");
    expect(rows[0]["اسم الحي"]).toBe("النسيم");
    expect(rows[0]["ملاحظة"]).toBe("قدام البيت");
    expect(String(rows[0]["GPS"])).toMatch(/^https:\/\/.*24\.7.*46\.7/);
    expect(rows[0]["التاريخ"]).toBe("02-12-2026 11:24");
  });

  it("🔴 مفيش عمود «الحالة» (المالك ٢ ديسمبر: «مش عايز عامود الحاله دة بلاش منه») — حتى للمطلوبة", () => {
    const { rows } = recordingShareRows([
      plate("حلب8984", { match: { kind: "exact", similarity: 100, row: {} } as PlateEntry["match"] }),
      plate("دبا5681"),
    ]);
    for (const r of rows) expect(Object.keys(r)).not.toContain("الحالة");
  });

  it("«اسم الشارع» و«اسم المسجّل» بيظهروا بس لو فيه قيمة (زي الجدول)", () => {
    expect(Object.keys(recordingShareRows([plate("حلب8984")]).rows[0])).not.toContain("اسم الشارع");
    const { rows } = recordingShareRows([plate("حلب8984", { streetName: "شارع الملك فهد", recorderName: "احمد" }), plate("دبا5681")]);
    expect(Object.keys(rows[0])).toEqual(["رقم اللوحة", "النوع", "اسم الحي", "اسم الشارع", "اسم المسجّل", "ملاحظة", "GPS", "التاريخ"]);
    expect(rows[0]["اسم الشارع"]).toBe("شارع الملك فهد");
    expect(rows[1]["اسم الشارع"]).toBe("");
  });

  it("بالترتيب الزمني (الأقدم الأول) — اللي اتقال الأول فوق", () => {
    const { rows } = recordingShareRows([plate("حلب8984", { capturedAt: at(11, 30) }), plate("دبا5681", { capturedAt: at(11, 24) })]);
    expect(rows.map((r) => r["رقم اللوحة"])).toEqual(["دبا5681", "حلب8984"]);
  });
});

describe("🎨 اللوحات المتشابهة بلون واحد، وكل مجموعة لون جديد", () => {
  it("🔴 كل نسخ اللوحة بنفس اللون، والمجموعة التانية لون تاني، واللي مرة واحدة من غير لون", () => {
    const { rows, rowColors } = recordingShareRows([
      plate("حلب8984", { capturedAt: at(11, 1) }),
      plate("دبا5681", { capturedAt: at(11, 2) }),
      plate("حقن2574", { capturedAt: at(11, 3) }),
      plate("حلب8984", { capturedAt: at(11, 4) }),
      plate("دبا5681", { capturedAt: at(11, 5) }),
    ]);
    expect(rows.map((r) => r["رقم اللوحة"])).toEqual(["حلب8984", "دبا5681", "حقن2574", "حلب8984", "دبا5681"]);
    expect(rowColors[0]).toBe(RECORDING_DUP_HEX[0]);
    expect(rowColors[3]).toBe(RECORDING_DUP_HEX[0]);
    expect(rowColors[1]).toBe(RECORDING_DUP_HEX[1]);
    expect(rowColors[4]).toBe(RECORDING_DUP_HEX[1]);
    expect(rowColors[2]).toBeNull();
  });

  it("«أ» و«ا» نفس اللوحة (بعد التطبيع)", () => {
    const { rowColors } = recordingShareRows([plate("أبح1234"), plate("ابح1234")]);
    expect(rowColors[0]).not.toBeNull();
    expect(rowColors[0]).toBe(rowColors[1]);
  });

  it("الألوان من ألوان الفرز — الإكسيل بيحوّلها لدرجة واضحة مش باهتة (`vividDupColor`)", () => {
    expect(RECORDING_DUP_HEX.length).toBeGreaterThanOrEqual(8);
    const src = readFileSync(join(process.cwd(), "lib", "excel.ts"), "utf8");
    expect(src).toMatch(/const argb = "FF" \+ vividDupColor\(hex\)/);
  });
});

describe("🔌 التوصيل في صفحة التسجيل — السوبر أدمن الأول", () => {
  const BATCH = readFileSync(join(process.cwd(), "components", "mujammaa", "pages", "BatchPage.tsx"), "utf8").replace(/\r\n/g, "\n");
  const SECTION = readFileSync(join(process.cwd(), "components", "mujammaa", "MujammaaSection.tsx"), "utf8").replace(/\r\n/g, "\n");
  const REG = readFileSync(join(process.cwd(), "app", "(app)", "registration", "page.tsx"), "utf8").replace(/\r\n/g, "\n");

  it("🟢 للكل (المالك ٢ ديسمبر: «تمام انشر للكل بقي بعد ماتشيل عامود الحاله») — الرجوع = false", () => {
    expect(MJ_SHARE_FOR_DELEGATES).toBe(true);
    expect(REG).toMatch(/onShareSheet=\{superOk \|\| MJ_SHARE_FOR_DELEGATES \? shareMujammaa : undefined\}/);
  });

  it("🔴 الزرار بيشارك `entries` (اللي في الجدول) بس — مش كل التسجيلات", () => {
    expect(SECTION).toMatch(/onShareSheet=\{onShareSheet\}/);
    expect(BATCH).toMatch(/\{onShareSheet && \(/);
    expect(BATCH).toMatch(/await onShareSheet\(entries[,)]/);
    expect(BATCH).toContain("مشاركة التسجيل");
  });

  it("الصفحة بتبني الشيت المنسّق (بولد + يمين لليسار + ألوان) وبتشاركه بالاسم العربي", () => {
    const i = REG.indexOf("const shareMujammaa = useCallback(");
    expect(i).toBeGreaterThan(0);
    const body = REG.slice(i, i + 1400);
    expect(body).toMatch(/recordingShareRows\(entries[,)]/);
    expect(body).toMatch(/buildSortBlobBestEffort\(rows, "تسجيل", rowColors\)/);
    expect(body).toMatch(/recordingShareName\(/);
    expect(body).toMatch(/keepName: true/);
  });
});
