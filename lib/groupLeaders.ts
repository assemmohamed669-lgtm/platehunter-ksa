/**
 * 👥👥 مسئولين المجموعة (المالك ٢٠ ديسمبر ٢٠٢٦: «اقدر اخلي مثلا 2 مسئولين ل مجموعه واحد … يبقي ليهم الصلاحيه بتاع
 * المسئول»). `group_settings.leader_id` = المسئول الأساسي، و`co_leader_ids` = المسئولين التانيين (من
 * `docs/sql/group-co-leaders.sql`). من غير مسئول أساسي مفيش مسئولين خالص — زي السيرفر (`is_leader_of`).
 *
 * ⚠️ أي مكان بيسأل «أنا المسئول؟» يستعمل `isGroupLeader` بدل `leader_id === uid` — وإلا المسئول التاني بيتعامل
 * كعضو عادي في الشاشة دي. وقراءة group_settings تبقى بـ«*» عشان العمود الجديد ييجي (ومايفشلش لو الـSQL لسه).
 */

export interface LeaderFields {
  leader_id?: string | null;
  co_leader_ids?: readonly string[] | null;
}

/** حد أقصى للمسئولين التانيين في المجموعة. */
export const MAX_CO_LEADERS = 10;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** كل مسئولين المجموعة — الأساسي الأول. */
export function groupLeaderIds(g: LeaderFields | null | undefined): string[] {
  if (!g?.leader_id) return [];
  const out = [g.leader_id];
  for (const id of Array.isArray(g.co_leader_ids) ? g.co_leader_ids : []) {
    if (typeof id === "string" && id && !out.includes(id)) out.push(id);
  }
  return out;
}

/** المندوب ده مسئول المجموعة دي (الأساسي أو واحد من التانيين)؟ */
export function isGroupLeader(g: LeaderFields | null | undefined, uid: string | null | undefined): boolean {
  return !!uid && groupLeaderIds(g).includes(uid);
}

/** قايمة المسئولين التانيين اللي هتتحفظ: أرقام سليمة بس، من غير تكرار ومن غير الأساسي. */
export function cleanCoLeaderIds(mainLeader: string | null | undefined, ids: unknown): string[] {
  if (!mainLeader || !Array.isArray(ids)) return [];
  const out: string[] = [];
  for (const id of ids) {
    if (typeof id !== "string" || !UUID.test(id) || id === mainLeader || out.includes(id)) continue;
    out.push(id);
    if (out.length >= MAX_CO_LEADERS) break;
  }
  return out;
}
