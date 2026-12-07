"use client";

/**
 * ══════════════════════════════════════════════════════════════════════
 *  📋 «لصق نصي» بيفرز على أي داتا — مش لازم ملف في المربع الأساسي (٧ ديسمبر ٢٠٢٦)
 * ══════════════════════════════════════════════════════════════════════
 * المالك: «لما محمد يضيف داتا علشان تظهر عند طه وطه يحب يعمل فرز لصق نصي كلمه فرز مش مفعله عنده بس لما طه يحط شيت
 * داتا وهمي في اول مربع بيرفع فيه الداتا … بيطلع نتيجه الفرز» ⇒ «فعل الزرار».
 *
 * الفرز العادي بيقبل «داتا من المسئول» / «ملفات داتا من المسئول» / داتا المجموعة / مربع داتا إضافي من غير المربع
 * الأساسي، واللصق كان بيشترط `dataTable` (زرار «فرز» مقفول + «رفع ملف الداتا بالأعلى مطلوب أولاً»).
 *
 * السوبر أدمن + طه الأول. للكل ⇒ `PASTE_ANY_DATA_FOR_ALL = true`. الرجوع: شيل الرقم.
 */

import { useEffect, useState } from "react";

/** للكل؟ — false = السوبر أدمن + اللي في `PASTE_ANY_DATA_IDS` بس (لحد ما المالك يجرّب). */
export const PASTE_ANY_DATA_FOR_ALL = false;

export const PASTE_ANY_DATA_IDS: string[] = [
  "8b152493-2868-46da-820c-5e0069d8083c",   // طه خورشد (أندرويد) — داتاه من المسئول (محمد عفيفي)
];

export function pasteAnyDataFor(uid: string | null | undefined, isSuper: boolean): boolean {
  return PASTE_ANY_DATA_FOR_ALL || isSuper || (!!uid && PASTE_ANY_DATA_IDS.includes(uid));
}

/**
 * زرار «فرز» في اللصق يشتغل؟ ملف في المربع الأساسي ⇒ زي الأول دايماً. من غيره ⇒ أي داتا تانية، للي واخدين الإصلاح بس.
 */
export function pasteSortReady(a: { hasMain: boolean; hasOther: boolean; anyData: boolean }): boolean {
  return a.hasMain || (a.anyData && a.hasOther);
}

let onPromise: Promise<boolean> | null = null;
function fetchOn(): Promise<boolean> {
  if (!onPromise) {
    onPromise = (async () => {
      try {
        const { supabase } = await import("./supabaseClient");
        const { data } = await supabase.auth.getUser();
        const id = data.user?.id;
        if (!id) { onPromise = null; return false; }   // الجلسة لسه مش جاهزة ⇒ نسأل تاني بعدين
        if (pasteAnyDataFor(id, false)) return true;
        const { data: prof } = await supabase.from("profiles").select("is_super").eq("id", id).single();
        return pasteAnyDataFor(id, !!(prof as { is_super?: boolean } | null)?.is_super);
      } catch {
        onPromise = null;
        return false;
      }
    })();
  }
  return onPromise;
}

/** الإصلاح شغّال للمندوب ده؟ */
export function usePasteAnyData(): boolean {
  const [on, setOn] = useState<boolean>(PASTE_ANY_DATA_FOR_ALL);
  useEffect(() => {
    if (PASTE_ANY_DATA_FOR_ALL) return;
    let alive = true;
    void fetchOn().then((v) => { if (alive) setOn(v); });
    return () => { alive = false; };
  }, []);
  return on;
}
