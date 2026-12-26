/**
 * 📧 قراية شهايد «سفروت» من غير المكرر (السيرفر بس) — القاعدة في `lib/safrot.ts`.
 * نفس الشهادة = نفس اللوحة + تاريخ الإصدار + الشركة (`certDupeKey`) ⇒ بتبان من عند محمد بس. اللي ماتقرتش أو اتجددت
 * بتاريخ تاني ⇒ بتفضل باينة (مانخبّيش شهادة مش متأكدين إنها مكررة).
 */
import { readDayCerts, type ParsedHit } from "./certDailyStore";
import { certDupeKey, type CertPushRow } from "./certPush";
import type { DayCerts } from "./certPrivate";
import { SAFROT_TABLE } from "./safrot";

/** الداتابيز بتتحمّل وقت السؤال بس — المندوب اللي مابيشوفش سفروت مابيدفعش تمنها. */
const db = async () => (await import("./supabaseAdmin")).supabaseAdmin;

/** مفاتيح الشهايد اللي عند محمد للوحات دي (لحد يوم `throughDay` لو متحدد). */
async function keysAtMain(plates: string[], throughDay?: string): Promise<Set<string>> {
  const out = new Set<string>();
  const uniq = [...new Set(plates.filter(Boolean))];
  for (let i = 0; i < uniq.length; i += 200) {
    let q = (await db()).from("cert_daily").select("plate, cert_date, bank").in("plate", uniq.slice(i, i + 200));
    if (throughDay) q = q.lte("day", throughDay);
    const { data, error } = await q.limit(1000);
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as { plate: string; cert_date: string; bank: string }[]) {
      out.add(certDupeKey({ plate: r.plate, certDate: r.cert_date, bank: r.bank }));
    }
  }
  return out;
}

/** من غير اللي عند محمد، ومن غير المتكرر جوّه سفروت نفسه. */
async function onlyNew<T extends CertPushRow>(rows: readonly T[], throughDay?: string): Promise<T[]> {
  const seen = await keysAtMain(rows.map((r) => r.plate), throughDay);
  return rows.filter((r) => {
    const k = certDupeKey(r);
    if (!k) return true;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** شهايد يوم من سفروت اللي ماكانتش عند محمد لحد اليوم ده. أي غلط ⇒ null (شهايد محمد بتكمّل عادي). */
export async function safrotDay(day: string): Promise<DayCerts | null> {
  try {
    const d = await readDayCerts(day, SAFROT_TABLE);
    const entries = await onlyNew(d.entries, day);
    const hidden = d.entries.length - entries.length;
    return { total: d.total - hidden, parsed: d.parsed - hidden, entries };
  } catch {
    return null;
  }
}

export interface SafrotHit extends ParsedHit, CertPushRow {}

/** شهايد سفروت المقرية للوحات/الأرقام/الشاص — اللي مش عند محمد بس. أي غلط ⇒ فاضي. */
export async function safrotFind(query: { plates?: string[]; plate?: string; digits?: string; vin?: string }): Promise<SafrotHit[]> {
  try {
    const plates = query.plate ? [query.plate] : (query.plates ?? []).filter(Boolean);
    const rows: SafrotHit[] = [];
    for (let i = 0; i < Math.max(1, plates.length); i += 200) {
      let q = (await db()).from(SAFROT_TABLE).select("file_id, name, plate, created_at, cert_date, bank");
      if (plates.length) q = q.in("plate", plates.slice(i, i + 200));
      else if (query.digits) q = q.like("plate", `%${query.digits}`);
      else if (query.vin) q = q.eq("vin", query.vin);
      else return [];
      const { data, error } = await q.order("created_at", { ascending: false }).limit(1000);
      if (error) return [];
      for (const r of (data ?? []) as { file_id: string; name: string; plate: string; cert_date: string; bank: string }[]) {
        rows.push({ id: r.file_id, name: r.name, plate: r.plate, certDate: r.cert_date, bank: r.bank, ...(r.cert_date ? { issued: r.cert_date } : {}) });
      }
    }
    return await onlyNew(rows);
  } catch {
    return [];
  }
}
