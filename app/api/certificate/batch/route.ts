import { NextRequest, NextResponse } from "next/server";
import { verifySession, rateLimit } from "@/lib/apiAuth";
import { getDriveAccessToken, driveSearchWithStatus } from "@/lib/gdrive";
import { batchFindCertificates, CERT_BATCH_MAX_PLATES, type CertBatchResult, type CertHit } from "@/lib/certBatch";
import { certAccessOf } from "@/lib/certAccessStore";
import { certSourcesFor, mergeCertBatch, CERT_SOURCE_TABLES, type CertSource } from "@/lib/certPrivate";
import { findParsedByPlates } from "@/lib/certDailyStore";
import { bankPlateToArabic, normalizePlate } from "@/lib/plateParser";
import { CERT_INSIDE_FOR_ALL, insidePlateKey, newestFirst } from "@/lib/certInside";
import { deepFindCerts, type InsideFile } from "@/lib/certInsideDrive";
import { isSuperUser } from "@/lib/superUser";
import { seesSafrot } from "@/lib/safrotAccess";
import { safrotFind } from "@/lib/safrotStore";

/** التدوير جوّه الشهايد بيفتح ملفات — محتاج وقت أكتر من البحث بالاسم. */
export const maxDuration = 60;
/** أقصى لوحات في طلب `deep` الواحد (العميل بيبعت ١٠). */
const DEEP_MAX_PLATES = 12;
const DEEP_MAX_FILES = 60;

/**
 * 🔎 الشهايد اللي اتقرت من جوّه الملف (`cert_daily`) لكل لوحة — المالك (١٩ نوفمبر ٢٠٢٦): أغلب الملفات اسمها رقم عقد
 * («REPO-301-…») فالبحث بالاسم في درايف مايلاقيهاش. نتيجة على شكل نتيجة درايف عشان تتدمج بنفس القاعدة.
 */
async function parsedBatch(plates: string[], source: CertSource): Promise<CertBatchResult> {
  const keyOf = new Map(plates.map((p) => [p, normalizePlate(bankPlateToArabic(p))] as const));
  const found = await (source === "main"
    ? findParsedByPlates([...keyOf.values()])
    : findParsedByPlates([...keyOf.values()], CERT_SOURCE_TABLES[source]));
  const results: CertBatchResult["results"] = {};
  for (const [p, key] of keyOf) results[p] = found.get(key) ?? [];
  return { results, failed: [] };
}

/**
 * 📄 شهايد عربيات الفرز/المطلوب **دفعة واحدة** — `POST { plates: string[] }`.
 *
 * المالك (٤ أكتوبر ٢٠٢٦): عمود «شهايد» قدام كل عربية مطلوبة. البحث العادي سؤال
 * لكل عربية (وحد ٦٠/دقيقة)؛ هنا طلب واحد بكل اللوحات وكل ٢٥ لوحة في سؤال درايف
 * واحد + ذاكرة على السيرفر (`lib/certBatch.ts`). الرد:
 *   `{ results: { [plate]: {id,name}[] }, failed: string[] }` — `failed` = درايف
 *   ماردّش (مش «مفيش شهادة»).
 *
 * 🔎 **على خطوتين** (المالك ٢٦ ديسمبر ٢٠٢٦ — السوبر أدمن الأول): الرد السريع زي ما هو + `more` = لوحات لسه يتدوّر عليها
 * **جوّه** الشهايد (اسم الملف رقم شهادة واترفعت قبل `cert_daily`). العميل بيسألها بعدين بـ`{ plates, deep: true }`
 * على دفعات صغيرة، فالجدول مابيستناش. اللي ليها شهادة مقرية (`cert_daily`) هي الأحدث أصلاً ⇒ مش محتاجة.
 */
export async function POST(req: NextRequest) {
  const userId = await verifySession(req.headers.get("authorization"), req);
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { plates?: unknown; deep?: unknown } | null;
  const allowed = CERT_INSIDE_FOR_ALL || await isSuperUser(userId);
  const deep = allowed && body?.deep === true;
  // طلب لكل فرز (والعميل بيقسّم القايمة الكبيرة) — ٢٠ في الدقيقة كفاية ومايتعدّاش (والتدوير جوّه الشهايد ليه حد لوحده)
  if (!rateLimit(`${deep ? "certd" : "certb"}:${userId}`, deep ? 30 : 20, 60_000, req)) {
    // ⏳ `Retry-After` بالثواني — العميل بيستنى ويعيد بدل ما يرمي الدفعة
    //    ويطلّع «تعذّر» (lib/certificateBatch.ts).
    return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: { "Retry-After": "30" } });
  }

  const plates = Array.isArray(body?.plates)
    ? (body!.plates as unknown[]).filter((p): p is string => typeof p === "string").slice(0, deep ? DEEP_MAX_PLATES : CERT_BATCH_MAX_PLATES)
    : [];
  if (!plates.length) return NextResponse.json({ results: {}, failed: [] });

  // 🔒 الشهايد الخاصة (`lib/certPrivate.ts`): المختار بيدوّر في الحساب التاني كمان أو لوحده حسب وضعه، وكل حساب
  //    ليه ذاكرة لوحده. اللي مش في القايمة ⇒ الحساب القديم بس زي الأول بالظبط.
  const parts: CertBatchResult[] = [];
  const tokens: string[] = [];
  const issued = new Map<string, string | undefined>();   // الشهايد المقرية ⇐ تاريخ إصدارها
  const parsed = new Set<string>();                       // لوحات ليها شهادة مقرية
  const access = await certAccessOf(userId);
  const addParsed = (read: CertBatchResult) => {
    parts.push(read);
    for (const [p, hits] of Object.entries(read.results)) for (const h of hits) { parsed.add(p); issued.set(h.id, (h as InsideFile).issued); }
  };
  for (const source of certSourcesFor(access)) {
    const token = await getDriveAccessToken(source);
    if (!token) continue;
    parts.push(await batchFindCertificates(plates, (q) => driveSearchWithStatus(q, token), Date.now(), source));
    addParsed(await parsedBatch(plates, source));
    tokens.push(token);
  }
  // 📧 سفروت (`lib/safrot.ts`): المقرية اللي مش عند محمد بس
  if (parts.length && await seesSafrot(userId, access)) {
    const keyOf = new Map(plates.map((p) => [p, normalizePlate(bankPlateToArabic(p))] as const));
    const found = await safrotFind({ plates: [...keyOf.values()] });
    addParsed({ results: Object.fromEntries([...keyOf].map(([p, key]) => [p, found.filter((f) => f.plate === key)])), failed: [] });
  }
  if (!parts.length) return NextResponse.json({ results: {}, failed: plates, error: "drive_unavailable" });
  const { results, failed } = mergeCertBatch(parts);
  const plain = (hits: readonly CertHit[]) => hits.map((h) => ({ id: h.id, name: h.name }));
  const out: CertBatchResult["results"] = {};
  if (!allowed) {
    for (const [p, hits] of Object.entries(results)) out[p] = plain(hits);
    return NextResponse.json({ results: out, failed });
  }

  // الأحدث إصداراً الأول — هي اللي بتتفتح لما يدوس «شهادة»
  const dated = (p: string): InsideFile[] => (results[p] ?? []).map((h) => ({ id: h.id, name: h.name, issued: issued.get(h.id) }));
  if (!deep) {
    for (const p of Object.keys(results)) out[p] = plain(newestFirst(dated(p)));
    const more = Object.keys(results).filter((p) => !parsed.has(p) && !failed.includes(p) && insidePlateKey(p));
    return NextResponse.json({ results: out, failed, ...(more.length ? { more } : {}) });
  }
  const wanted = new Map<string, InsideFile[]>();
  for (const p of plates) {
    const key = insidePlateKey(p);
    if (key && !wanted.has(key)) wanted.set(key, dated(p));
  }
  const r = await deepFindCerts(wanted, tokens, DEEP_MAX_FILES);
  const bad = new Set(failed);
  for (const p of plates) {
    const key = insidePlateKey(p);
    out[p] = plain(r.byKey.get(key) ?? dated(p));
    if (key && r.failed.has(key)) bad.add(p);
    if (out[p].length) bad.delete(p);
  }
  return NextResponse.json({ results: out, failed: [...bad] });
}
