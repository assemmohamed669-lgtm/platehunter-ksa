/**
 * 🔎 البحث باللوحة جوّه الشهايد **على درايف** (السيرفر بس) — نفس الشغل لشاشة البحث ولعمود «شهايد» في الفرز.
 * القواعد والتأكد من اللوحة في `lib/certInside.ts`.
 */
import { driveSearchWithStatus, driveDownloadPdf, type DriveFile } from "./gdrive";
import { insideQuery, readInside, type InsideItem, type InsideResult } from "./certInside";
import { extractPdfText } from "./pdfText";

export type InsideFile = DriveFile & InsideItem;
/** كام سؤال لدرايف مع بعض. */
const SEARCH_PARALLEL = 5;
/** بعد كده مابنفتحش ملف جديد (+ ١٥ث أقصى تنزيل < ٦٠ث حد السيرفر). */
const BUDGET_MS = 40_000;

export async function deepFindCerts(
  wanted: ReadonlyMap<string, readonly InsideFile[]>, tokens: readonly string[], maxFiles?: number,
): Promise<InsideResult<InsideFile> & { /** لوحات مش معروف ليها شهادة ولا لأ (درايف ماردّش / ملف مانزلش). */ failed: Set<string> }> {
  const until = Date.now() + BUDGET_MS;
  const failed = new Set<string>();
  const tokenOf = new Map<string, string>();
  const keysOf = new Map<string, string[]>();
  const found: InsideFile[] = [];
  const asks = tokens.flatMap((token) => [...wanted.keys()].map((key) => ({ token, key })));
  let next = 0;
  const worker = async () => {
    while (next < asks.length) {
      const { token, key } = asks[next++];
      const q = insideQuery(key);
      if (!q) continue;
      const r = await driveSearchWithStatus(q, token, { maxFiles: 50 }).catch(() => null);
      if (!r?.ok) { failed.add(key); continue; }
      for (const f of r.files) {
        if (!tokenOf.has(f.id)) { tokenOf.set(f.id, token); found.push(f); }
        keysOf.set(f.id, [...(keysOf.get(f.id) ?? []), key]);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(SEARCH_PARALLEL, asks.length) }, worker));

  const r = await readInside(wanted, found, {
    download: async (f) => {
      // اللي البحث بالاسم لقاها مش معروف من أنهي حساب ⇒ نجرّب الحسابات بالترتيب
      for (const token of tokenOf.has(f.id) ? [tokenOf.get(f.id) as string] : tokens) {
        const buf = await driveDownloadPdf(f.id, token, { timeoutMs: 15_000, maxBytes: 15 * 1024 * 1024 });
        if (buf) return new Uint8Array(buf);
      }
      return null;
    },
    extractText: extractPdfText,
  }, { until, maxFiles });
  for (const f of r.missed) for (const key of keysOf.get(f.id) ?? []) failed.add(key);
  // لقينا شهادة ⇒ تبان، حتى لو فيه ملف تاني مانزلش
  for (const key of [...failed]) if (r.byKey.get(key)?.length) failed.delete(key);
  return { ...r, failed };
}
