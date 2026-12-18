"use client";

/**
 * ══════════════════════════════════════════════════════════════════════
 *  📍 «الحي» في نتيجة الشهايد من الأول جنب «العنوان» (٧ ديسمبر ٢٠٢٦)
 * ══════════════════════════════════════════════════════════════════════
 * المالك عن عادل عطية: «لما بيفرز علي الشهايد من صفحه المطلوب وبيطلعلو نتيجه الفرز مش بيظهر معاه العنوان بتاع نتيجه
 * الفرز» ⇒ «اعمل الاتنين».
 *
 * داتا عادل (٦٨٨ ألف صف): رقم اللوحه · الشارع · الحي · التاريخ · المندوب. «العنوان» في الشهايد بيتقري من «الشارع» بس،
 * و«الحي» كان عمود زيادة مستخبي (`CERT_EXTRA_COLS`) — الفرز العادي والمطلوب بيظهّروه لوحده.
 *  ١) «الحي» عمود أساسي بعد «العنوان» (`certDefaultCols(true)` في `lib/certColumns.ts`).
 *  ٢) الصندوق (`certAddrStats`): كام نتيجة بعنوان وكام بحي + الأعمدة الظاهرة/المخبّية + أعمدة كل ملف.
 *
 * السوبر أدمن + عادل الأول. للكل ⇒ `CERT_DISTRICT_DEFAULT_FOR_ALL = true`. الرجوع: شيل الرقم.
 */

import { useEffect, useState } from "react";
import type { WantedRow } from "@/components/WantedResultsTable";
import type { CertColPrefs } from "./certColumns";

/**
 * للكل؟ — 🟢 من ١٨ ديسمبر ٢٠٢٦ (المالك: «الناس لما بتفرز علي الشهايد ليه مش بيظهر … عمود العنوان» ⇒ «للكل على طول»).
 * false = السوبر أدمن + اللي في `CERT_DISTRICT_DEFAULT_IDS` بس.
 */
export const CERT_DISTRICT_DEFAULT_FOR_ALL = true;

export const CERT_DISTRICT_DEFAULT_IDS: string[] = [
  "b6c7d5a7-e967-4d80-9265-3b1a42795c9e",   // عادل عطية (آيفون)
];

export function certDistrictDefaultFor(uid: string | null | undefined, isSuper: boolean): boolean {
  return CERT_DISTRICT_DEFAULT_FOR_ALL || isSuper || (!!uid && CERT_DISTRICT_DEFAULT_IDS.includes(uid));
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
        if (certDistrictDefaultFor(id, false)) return true;
        const { data: prof } = await supabase.from("profiles").select("is_super").eq("id", id).single();
        return certDistrictDefaultFor(id, !!(prof as { is_super?: boolean } | null)?.is_super);
      } catch {
        onPromise = null;
        return false;
      }
    })();
  }
  return onPromise;
}

/** «الحي» أساسي للمندوب ده؟ */
export function useCertDistrictDefault(): boolean {
  const [on, setOn] = useState<boolean>(CERT_DISTRICT_DEFAULT_FOR_ALL);
  useEffect(() => {
    if (CERT_DISTRICT_DEFAULT_FOR_ALL) return;
    let alive = true;
    void fetchOn().then((v) => { if (alive) setOn(v); });
    return () => { alive = false; };
  }, []);
  return on;
}

/**
 * 🩺 للصندوق الكامل (سطر `cert-sort` / `done`): كام نتيجة داتا/سجلات فيها عنوان وكام فيها حي، والأعمدة الظاهرة والمخبّية،
 * وأسامي أعمدة كل ملف داتا (أول ١٥). أعداد وأسامي أعمدة بس — مفيش لوحات ولا قيم.
 */
export function certAddrStats(
  out: { dataRows: readonly Pick<WantedRow, "address" | "district">[]; recordRows: readonly Pick<WantedRow, "address" | "district">[] },
  sources: readonly { headers: readonly string[] }[],
  cols: readonly string[],
  prefs: CertColPrefs,
) {
  const filled = (rows: readonly Pick<WantedRow, "address" | "district">[], k: "address" | "district") =>
    rows.filter((r) => String(r[k] ?? "").trim() !== "").length;
  return {
    dAddr: filled(out.dataRows, "address"),
    dDist: filled(out.dataRows, "district"),
    rAddr: filled(out.recordRows, "address"),
    rDist: filled(out.recordRows, "district"),
    cols: [...cols],
    hidden: [...prefs.hidden],
    heads: sources.map((s) => s.headers.slice(0, 15).map((h) => String(h).trim().slice(0, 30))),
  };
}
