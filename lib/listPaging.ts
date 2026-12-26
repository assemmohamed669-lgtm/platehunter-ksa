"use client";

/**
 * ══════════════════════════════════════════════════════════════════════
 *  🐘 «لوحات السجلات» ماترسمش كل السجلات مرة واحدة + خانة بحث — ٢٦ ديسمبر ٢٠٢٦
 * ══════════════════════════════════════════════════════════════════════
 * فيديو من مندوب عنده ٤٣٬١٠٣ سجل: الصفحة واقفة على «جاري التحميل» والبرنامج بيقع، وبعدها سامسونج بيقوله «إلغاء تثبيت
 * تحديثات WebView». ولأن البرنامج بيفتح على آخر صفحة (`lastPage`) بيرجع لنفس الصفحة ويقع تاني.
 *
 * السبب: `RecordingsTable` كان بيرسم صف لكل سجل. مقيس على كروم اللابتوب: ١٠٠ صف = ٤٩ ميجا · ٥٬٠٠٠ = ٩٨٦ ميجا ·
 * ٤٣٬١٠٣ = ٧ جيجا و٢ مليون عنصر.
 *
 * الحل على **الرسم بس**: دفعة أولى والباقي مع النزول. العدد و«تحديد الكل» والمشاركة والمسح و«الأقرب» والبحث على كل السجلات.
 *
 * السوبر أدمن الأول. الفتح للكل/الرجوع: `LIST_PAGING_FOR_ALL`.
 */

import { useEffect, useState } from "react";
import { bankPlateToArabic, normalizePlate } from "@/lib/plateParser";

/** للكل؟ — false = السوبر أدمن بس (لحد ما المالك يجرّب ويقول «ارفعه للكل»). */
export const LIST_PAGING_FOR_ALL = false;

/** أول رسم وكل زيادة بعده. */
export const LIST_STEP = 100;
/** أقصى صفوف مرسومة مع بعض (~١٢٠ ميجا) — اللي بعدهم بياخدوا مكانهم بدل ما يتضافوا عليهم. */
export const LIST_MAX = 500;

const FLAG_KEY = "ph:listPaging";
const FLAG_EVENT = "ph:list-paging";

/** محفوظ على الموبايل: لازم يتعرف **قبل** ما الجدول يترسم، مش بعد ما البروفايل ييجي من النت. */
export function listPagingOn(): boolean {
  if (LIST_PAGING_FOR_ALL) return true;
  try { return localStorage.getItem(FLAG_KEY) === "1"; } catch { return false; }
}

/** بيتنده من البروفايل (`is_super`). */
export function rememberListPaging(isSuper: boolean): void {
  try {
    if (isSuper) localStorage.setItem(FLAG_KEY, "1");
    else localStorage.removeItem(FLAG_KEY);
    window.dispatchEvent(new Event(FLAG_EVENT));
  } catch { /* التخزين مش متاح */ }
}

export function useListPaging(): boolean {
  const [on, setOn] = useState<boolean>(LIST_PAGING_FOR_ALL);
  useEffect(() => {
    const read = () => setOn(listPagingOn());
    read();
    window.addEventListener(FLAG_EVENT, read);
    return () => window.removeEventListener(FLAG_EVENT, read);
  }, []);
  return on;
}

// ── البحث ──

/** شكل اللوحة الموحّد للبحث — نفس بحث «تعديل اللوحات» في التشييك. */
export function plateSearchKey(plate: string): string {
  return normalizePlate(bankPlateToArabic(plate.trim()));
}

/**
 * اللي المندوب كتبه ⇒ الأشكال اللي بندوّر بيها. `normalizePlate` بتكمّل الأرقام أصفار («نكد567» ⇒ «نكد0567») — صح للوحة
 * الكاملة («ابح76» = «ابح0076»)، وغلط وهو لسه بيكتب ⇒ بندوّر كمان باللي مكتوب زي ما هو.
 */
function queryKeys(query: string): string[] {
  const full = plateSearchKey(query);
  if (!full) return [];
  const typed = (bankPlateToArabic(query).match(/[0-9٠-٩]+/)?.[0] ?? "").length;
  return typed > 0 && typed < 4 ? [full.slice(0, -4) + full.slice(-typed), full] : [full];
}

/** الصفوف اللي لوحتها فيها `query` (كلها أو جزء منها) بنفس الترتيب. `keys[i]` = مفتاح `rows[i]`. بحث فاضي ⇒ `rows` نفسها. */
export function searchPlates<T>(rows: T[], keys: string[], query: string): T[] {
  const qs = queryKeys(query);
  return qs.length ? rows.filter((_, i) => qs.some((q) => keys[i].includes(q))) : rows;
}
