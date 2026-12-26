/** السوبر أدمن؟ (السيرفر بس) — للميزات اللي بتنزل له الأول. الداتابيز بتتحمّل وقت السؤال بس، وأي غلط ⇒ لأ. */
export async function isSuperUser(userId: string): Promise<boolean> {
  try {
    const { supabaseAdmin } = await import("./supabaseAdmin");
    const { data, error } = await supabaseAdmin.from("profiles").select("role, is_super").eq("id", userId).maybeSingle();
    const p = (error ? null : data) as { role?: string; is_super?: boolean } | null;
    return p?.role === "admin" && p.is_super === true;
  } catch {
    return false;
  }
}
