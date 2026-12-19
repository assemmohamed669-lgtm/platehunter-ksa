/**
 * 🔒📍 «الموقع للمسئولين بس» على **ملفات** الإكسيل: أي شيت بيخرج من موبايل عضو مقفول عليه الموقع (مشاركة / فتح /
 * تنزيل — \`lib/excel.ts\`) بيتشال منه عمود الموقع، وأي لينك خرائط في خانة تانية بيتمسح.
 * xlsx بـ ExcelJS (الألوان والتنسيق بيفضلوا)، csv بـ SheetJS.
 */
import * as XLSX from "xlsx";
import { isLocationColumn, isLocationHeader, isLocationValue, stripLocationAoa } from "./locationPrivacy";

/** أكبر ملف بنقدر ننضّفه على الموبايل — أكبر من كده العضو المقفول عليه الموقع مايقدرش يطلّعه. */
export const MAX_LOCATION_STRIP_BYTES = 25 * 1024 * 1024;

function cellText(v: unknown): string {
  if (v == null) return "";
  if (typeof v !== "object") return String(v);
  if (v instanceof Date) return v.toISOString();
  const o = v as { text?: unknown; hyperlink?: unknown; richText?: { text?: string }[]; result?: unknown };
  if (typeof o.hyperlink === "string") return `${cellText(o.text)} ${o.hyperlink}`.trim();
  if (Array.isArray(o.richText)) return o.richText.map((t) => t.text ?? "").join("");
  if ("result" in o) return cellText(o.result);
  return String(v);
}

async function stripXlsx(blob: Blob): Promise<Blob> {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await blob.arrayBuffer());
  let changed = false;
  wb.eachSheet((ws) => {
    const nCols = ws.columnCount;
    let spliced = false;
    for (let c = nCols; c >= 1; c--) {
      const header = cellText(ws.getRow(1).getCell(c).value);
      const values: string[] = [];
      for (let r = 2; r <= ws.rowCount; r++) values.push(cellText(ws.getRow(r).getCell(c).value));
      if (isLocationColumn(header, values) && (isLocationHeader(header) || values.some(Boolean))) {
        ws.spliceColumns(c, 1);
        changed = spliced = true;
        continue;
      }
      for (let r = 2; r <= ws.rowCount; r++) {
        const cell = ws.getRow(r).getCell(c);
        if (isLocationValue(cellText(cell.value))) { cell.value = ""; changed = true; }
      }
    }
    // spliceColumns بيسيب خانات فاضية في آخر كل صف ⇒ الشيت كان بيطلع بأعمدة فاضية زيادة. بنقصّها.
    if (spliced) {
      const keep = ws.actualColumnCount;
      ws.eachRow({ includeEmpty: true }, (row) => {
        const cells = (row as unknown as { _cells?: unknown[] })._cells;
        if (Array.isArray(cells) && cells.length > keep) cells.length = keep;
      });
    }
  });
  if (!changed) return blob;
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: blob.type || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

async function stripCsv(blob: Blob): Promise<Blob> {
  const text = (await blob.text()).replace(/^\uFEFF/, "");
  const wb = XLSX.read(text, { type: "string", raw: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) return blob;
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: false }) as unknown[][];
  if (aoa.length === 0) return blob;
  const [head, ...body] = aoa;
  const t = stripLocationAoa(head.map((h) => String(h ?? "")), body);
  if (!t.changed) return blob;
  const esc = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [t.columns, ...t.rows].map((r) => r.map(esc).join(","));
  return new Blob(["\uFEFF" + lines.join("\r\n")], { type: blob.type || "text/csv;charset=utf-8" });
}

/** الشيت من غير موقع. نفس الـBlob لو مفيهوش موقع أو مش إكسيل/csv. */
export async function stripLocationFromBlob(blob: Blob, filename: string): Promise<Blob> {
  if (/\.csv$/i.test(filename) || /text\/csv/i.test(blob.type)) return stripCsv(blob);
  if (/\.xlsx$/i.test(filename) || /spreadsheetml/i.test(blob.type)) return stripXlsx(blob);
  return blob;
}

export const LOCATION_FILE_TOO_BIG_MSG =
  "🔒 مسئول المجموعة قافل الموقع — والملف ده أكبر من إن الموقع يتشال منه على الموبايل، فمش هينفع يخرج.";

/**
 * 🔒📍 الشيت اللي خارج من موبايل العضو: لو «الموقع للمسئولين بس» مقفول عليه ⇒ من غير الموقع.
 * \`null\` = ماينفعش يخرج (كبير أو اتعذّر تنضيفه — الرسالة ظهرت). مش مقفول ⇒ نفس الـBlob.
 */
export async function memberSheetBlob(blob: Blob, filename: string, hidden: boolean): Promise<Blob | null> {
  if (!hidden) return blob;
  const say = (m: string) => { try { window.alert(m); } catch { /* مافيش نافذة */ } };
  if (blob.size > MAX_LOCATION_STRIP_BYTES) { say(LOCATION_FILE_TOO_BIG_MSG); return null; }
  try { return await stripLocationFromBlob(blob, filename); }
  catch { say("🔒 مسئول المجموعة قافل الموقع — واتعذّر شيله من الملف ده، فمش هينفع يخرج."); return null; }
}
