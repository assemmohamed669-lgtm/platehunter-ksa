/**
 * 📄 «الحي» في نتيجة الشهايد من الأول، جنب «العنوان» — المالك (٧ ديسمبر ٢٠٢٦) عن عادل عطية: «لما بيفرز علي الشهايد من صفحه
 * المطلوب وبيطلعلو نتيجه الفرز مش بيظهر معاه العنوان» ⇒ «اعمل الاتنين».
 *
 * داتا عادل (٦٨٨ ألف صف): رقم اللوحه · الشارع · الحي · التاريخ · المندوب — «العنوان» بيتقري من «الشارع» بس، و«الحي» كان
 * عمود زيادة مستخبي (الفرز العادي والمطلوب بيظهّروه لوحده). السوبر أدمن + عادل الأول.
 * + الصندوق: كام نتيجة بعنوان/بحي + الأعمدة المخبّية + أعمدة الملفات.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CERT_DEFAULT_COLS, CERT_EXTRA_COLS, DEFAULT_CERT_COL_PREFS,
  certDefaultCols, certExtraCols, certDisplayCols, isCertColOn, toggleCertCol,
} from "@/lib/certColumns";
import {
  CERT_DISTRICT_DEFAULT_FOR_ALL, CERT_DISTRICT_DEFAULT_IDS, certDistrictDefaultFor, certAddrStats,
} from "@/lib/certDistrictDefault";
import type { WantedRow } from "@/components/WantedResultsTable";

const ADEL = "b6c7d5a7-e967-4d80-9265-3b1a42795c9e";
const ON = { districtDefault: true };

describe("مين ياخدها — كان السوبر أدمن + عادل الأول، و🟢 للكل من ١٨ ديسمبر ٢٠٢٦", () => {
  it("🟢 للكل: أي مندوب (عادل والسوبر أدمن زي الأول)", () => {
    expect(CERT_DISTRICT_DEFAULT_FOR_ALL).toBe(true);
    expect(CERT_DISTRICT_DEFAULT_IDS).toContain(ADEL);
    expect(certDistrictDefaultFor(ADEL, false)).toBe(true);
    expect(certDistrictDefaultFor("x", true)).toBe(true);
    expect(certDistrictDefaultFor("x", false)).toBe(true);
    expect(certDistrictDefaultFor(null, false)).toBe(true);
  });
});

describe("«الحي» عمود أساسي جنب «العنوان»", () => {
  it("🔴 الترتيب: … العنوان › الحي › GPS …", () => {
    const d = certDefaultCols(true);
    expect(d.indexOf("الحي")).toBe(d.indexOf("العنوان") + 1);
    expect(d.indexOf("GPS")).toBe(d.indexOf("الحي") + 1);
    expect(certDisplayCols(DEFAULT_CERT_COL_PREFS, ON)).toEqual(d);
  });

  it("🔴 مابقاش في الأعمدة الزيادة (ولا بيتكرر لو كان المندوب مظهّره قبل كده)", () => {
    expect(certExtraCols(true)).not.toContain("الحي");
    const cols = certDisplayCols({ hidden: [], extras: ["اللون", "الحي"] }, ON);
    expect(cols.filter((c) => c === "الحي")).toHaveLength(1);
    expect(cols.indexOf("الحي")).toBe(cols.indexOf("العنوان") + 1);
    expect(cols[cols.length - 1]).toBe("اللون");
  });

  it("المندوب يخبّيه ويرجّعه مكانه زي أي عمود أساسي", () => {
    const hidden = toggleCertCol(DEFAULT_CERT_COL_PREFS, "الحي", ON);
    expect(isCertColOn(hidden, "الحي", ON)).toBe(false);
    expect(certDisplayCols(hidden, ON)).not.toContain("الحي");
    const back = toggleCertCol(hidden, "الحي", ON);
    expect(isCertColOn(back, "الحي", ON)).toBe(true);
    expect(certDisplayCols(back, ON)).toEqual(certDefaultCols(true));
  });

  it("باقي المناديب زي ما هم بالظبط (من غير الخيار)", () => {
    expect(certDefaultCols(false)).toEqual([...CERT_DEFAULT_COLS]);
    expect(certExtraCols(false)).toEqual([...CERT_EXTRA_COLS]);
    expect(certDisplayCols(DEFAULT_CERT_COL_PREFS)).toEqual([...CERT_DEFAULT_COLS]);
    expect(certDisplayCols({ hidden: [], extras: ["الحي"] })).toEqual([...CERT_DEFAULT_COLS, "الحي"]);
    expect(toggleCertCol(DEFAULT_CERT_COL_PREFS, "الحي")).toEqual({ hidden: [], extras: ["الحي"] });
  });
});

describe("🩺 certAddrStats — العنوان والحي اتملوا ولا لأ", () => {
  const row = (address: string, district?: string) => ({ address, district } as unknown as WantedRow);
  it("🔴 بيعدّ بالقيم، وبيكتب الأعمدة الظاهرة والمخبّية وأعمدة كل ملف", () => {
    const s = certAddrStats(
      { dataRows: [row("", "النسيم"), row("شارع ١", "الروضة"), row("", "")], recordRows: [row("شارع ٢", "")] },
      [{ headers: ["رقم اللوحه", "الشارع", "الحي", "التاريخ", "المندوب"] }],
      ["النوع", "العنوان", "GPS"],
      { hidden: ["الحي"], extras: [] },
    );
    expect(s).toEqual({
      dAddr: 1, dDist: 2, rAddr: 1, rDist: 0,
      cols: ["النوع", "العنوان", "GPS"], hidden: ["الحي"],
      heads: [["رقم اللوحه", "الشارع", "الحي", "التاريخ", "المندوب"]],
    });
  });
});

describe("🔌 التوصيل في «شهايد النهارده»", () => {
  const C = readFileSync(join(process.cwd(), "components", "DailyCertSort.tsx"), "utf8").replace(/\r\n/g, "\n");

  it("الأعمدة والاختيار والدوسة بيسألوا الخيار", () => {
    expect(C).toMatch(/const districtDefault = useCertDistrictDefault\(\);/);
    expect(C).toMatch(/const cols = certDisplayCols\(prefs, colOpts\);/);
    expect(C).toMatch(/certDefaultCols\(districtDefault\)\.map\(\(lbl\) => chip\(lbl, isCertColOn\(prefs, lbl, colOpts\)\)\)/);
    expect(C).toMatch(/certExtraCols\(districtDefault\)\.map\(/);
    expect(C).toMatch(/setPrefs\(toggleCertCol\(prefs, lbl, colOpts\)\)/);
  });

  it("🔴 سطر «done» في الصندوق فيه أرقام العنوان/الحي", () => {
    expect(C).toMatch(/dn\("done", \{[^}]*\.\.\.certAddrStats\(out, sources, cols, prefs\)/);
  });
});
