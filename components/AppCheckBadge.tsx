"use client";

/**
 * 📤 سطر صغير تحت مربع التشييك (التشييك + Voice PRO) — «مشاركة التشييك» (المالك ١٩ ديسمبر ٢٠٢٦، `lib/appCheck.ts`).
 *  · محمد عفيفي: اللي هيرفعه هنا بيتبعت للي اختارهم + نتيجة آخر رفع.
 *  · اللي في قايمته: «ملف التشييك ده جالك من محمد عفيفي» · «شغّال على تشييكك انت» · «بينزّل…».
 * مابيظهرش خالص عند أي حد تاني.
 */
import { useEffect, useSyncExternalStore } from "react";
import { APP_CHECK_PUBLISHER_NAME, getAppCheckState, refreshAppCheckUi, subscribeAppCheck } from "@/lib/appCheck";

export default function AppCheckBadge() {
  const s = useSyncExternalStore(subscribeAppCheck, getAppCheckState, getAppCheckState);
  useEffect(() => { void refreshAppCheckUi(); }, []);
  if (!s.enabled) return null;

  const pill = (text: string, tone: "ok" | "own" | "wait" | "bad") => (
    <p
      dir="rtl"
      className={`rounded-xl px-3 py-1.5 text-[11px] font-bold leading-relaxed ${
        tone === "ok" ? "bg-primary/10 text-primary"
          : tone === "own" ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
            : tone === "bad" ? "bg-danger/10 text-danger"
              : "bg-surface-2 text-muted"
      }`}
    >
      {text}
    </p>
  );

  if (s.publisher) {
    if (s.lastPublish && s.lastPublish.ok) {
      return pill(
        s.lastPublish.recipients > 0
          ? `✅ اتبعت للي اخترتهم (${s.lastPublish.recipients} شخص · ${s.lastPublish.files} ملف) — هينزل عندهم كأنهم رافعينه`
          : "⚠️ اترفع، بس لسه مااخترتش حد — اختار الناس من «مشاركة التشييك» تحت صفحة التشييك",
        s.lastPublish.recipients > 0 ? "ok" : "own",
      );
    }
    if (s.lastPublish && !s.lastPublish.ok) return pill(`❌ ماتبعتش: ${s.lastPublish.error}`, "bad");
    return pill(
      s.recipients
        ? `📤 أي ملف تشييك ترفعه هنا بيتبعت للي اخترتهم (${s.recipients} شخص)`
        : "📤 أي ملف تشييك ترفعه هنا بيتبعت للي تختارهم من «مشاركة التشييك» تحت صفحة التشييك",
      "wait",
    );
  }
  if (s.syncing) return pill("⏳ بينزّل ملف التشييك…", "wait");
  if (s.mode === "app") return pill(`📥 ملف التشييك ده جالك من ${APP_CHECK_PUBLISHER_NAME}${s.files > 1 ? ` (${s.files} ملفات)` : ""}`, "ok");
  if (s.mode === "own") return pill(`📁 شغّال على تشييكك انت — لو مسحته هينزل التشييك اللي بعته ${APP_CHECK_PUBLISHER_NAME}`, "own");
  return null;
}
