"use client";

import { useEffect, useRef, useState } from "react";
import {
  X, Settings, HelpCircle, LogOut, Info,
  Palette, KeyRound, ChevronLeft,
  RefreshCw, Download, MessageCircle, BarChart3, CloudDownload, FileUp, Mic, Users,
} from "lucide-react";
import Link from "next/link";
import { getAllFieldCheckEntries, getUploadedFile, getAllRecordings } from "@/lib/idb";
import { canOpenTrialPage } from "@/lib/trialModelGate";
import { isAllowedForVoiceOnly } from "@/lib/voiceOnlyRoutes";
import { isRouteLockedForMember } from "@/lib/groupLocks";
import { useMemberLocks } from "@/lib/groupLocksClient";
import { isGroupLeader, type LeaderFields } from "@/lib/groupLeaders";
import { collapseDuplicateChecks } from "@/lib/fieldCheck";
import { detectPlateColumn, normalizePlate, bankPlateToArabic } from "@/lib/plateParser";
import { forceSyncAll, restoreRecordings } from "@/lib/sync";
import { pushFieldChecks, restoreFieldChecks, syncFieldChecksSmart } from "@/lib/syncFieldCheck";
import { safeDraftsOn } from "@/lib/safeDrafts";
import { subStatus } from "@/lib/subscription";
import { pushBackHandler } from "@/lib/backStack";
import { supabase } from "@/lib/supabaseClient";
import { APP_VERSION, refreshAppNow } from "@/lib/appVersion";
import { getNativeAppInfo, nativeVersionLabel } from "@/lib/nativeAppVersion";
import { voiceProNames } from "@/lib/voiceProName";
import ActiveTeamSwitcher from "@/components/ActiveTeamSwitcher";

// رقم واتساب الأدمن بصيغة دولية بدون + أو 00
const ADMIN_WHATSAPP = "971542482545";

function clamp01(n: number) { return Math.min(1, Math.max(0, n)); }

/**
 * Global slide-in menu. Controlled via `open`. Opens by tapping the ☰ button
 * (rendered in the header, home page only) OR by dragging a finger from the
 * right edge of the screen leftward — the drawer tracks the finger both ways.
 */
export default function AppMenu({
  open,
  onOpenChange,
  onLogout,
  voiceOnly = false,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onLogout: () => void;
  /** المندوب في وضع «الصوت فقط»؟ وقتها روابط /list محجوبة — نوجّه السجلات لتبويبها. */
  voiceOnly?: boolean;
}) {
  // frac: 0 = fully open, 1 = fully closed. Drives the drawer transform.
  const [frac, setFrac] = useState(1);
  const [dragging, setDragging] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [stats, setStats] = useState({ field: 0, wanted: 0, rec: 0 });
  const [subEnd, setSubEnd] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  /** اللينك يظهر للمندوب ده؟ المشترك صوت-فقط بيشوف المسموح بس — نفس سياسة
      الحارس بالظبط، فاللي بيتخفي هو اللي بيترمي، مافيش فرق بينهم. */
  // 🔒 صلاحيات أعضاء المجموعة — الصفحة المقفولة على العضو لينكها مايظهرش (الحارس في اللياوت).
  const locks = useMemberLocks();
  const canOpen = (href: string) => (!voiceOnly || isAllowedForVoiceOnly(href)) && !isRouteLockedForMember(href, locks);
  // مدخل مؤقّت لصفحة التسجيل الجديدة اللي بتتجرَّب — بقت **للأدمنز** (بطلب
  // المالك) والسوبر أدمن. الافتراضي **مقفول**: أي فشل في القراءة = الرابط
  // مايظهرش، فالمندوب مايشوفهوش بأي حال. القرار في `canOpenTrialPage` —
  // نفس الدالة اللي الصفحة نفسها بتتحرس بيها، فمستحيل القايمة والحارس يختلفوا.
  const [canTrial, setCanTrial] = useState(false);
  const [menuSuper, setMenuSuper] = useState(false);
  /**
   * 🧭 «إدارة مجموعتي» — بتظهر بس لمسئول مجموعة السوبر أدمن فاتحله الصفحة (leader_page_enabled). أي غلط ⇒ مابتظهرش.
   */
  const [leadsGroup, setLeadsGroup] = useState(false);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const uid = data.session?.user?.id;
        if (!uid) return;
        // 👥👥 الأساسي أو مسئول تاني (co_leader_ids) — «*» عشان مايفشلش لو group-co-leaders.sql لسه ماتشغّلش.
        //    القراءة أصلاً مقصورة على مجموعاتي (RLS)، فدي صف أو اتنين.
        const { data: gs, error } = await supabase.from("group_settings").select("*");
        if (!alive || error) return;
        setLeadsGroup(((gs ?? []) as (LeaderFields & { leader_page_enabled?: boolean })[])
          .some((g) => g.leader_page_enabled === true && isGroupLeader(g, uid)));
      } catch { /* مابتظهرش */ }
    })();
    return () => { alive = false; };
  }, [open]);
  // إيميل المندوب — بيظهر فوق في القائمة عشان كل مندوب يعرف هو داخل بأنهي حساب.
  const [userEmail, setUserEmail] = useState<string | null>(null);
  /** 📱 رقم التطبيق الحقيقي (1.8 مش رقم الصفحات) — المتصفح ⇒ null */
  const [nativeVer, setNativeVer] = useState<string | null>(null);
  useEffect(() => { void getNativeAppInfo().then((i) => setNativeVer(nativeVersionLabel(i))); }, []);

  const drawerRef = useRef<HTMLDivElement>(null);
  const fracRef = useRef(1);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const widthRef = useRef(320);
  const axisRef = useRef<"?" | "x" | "y">("?");
  const dragBlockedRef = useRef(false); // true when the drag started on a control (slider/button/link)


  // Sync drawer position to the controlled `open` when not mid-drag.
  useEffect(() => {
    if (dragging) return;
    const target = open ? 0 : 1;
    fracRef.current = target;
    setFrac(target);
  }, [open, dragging]);

  function setFracBoth(f: number) { fracRef.current = f; setFrac(f); }

  function drawerWidth() {
    return drawerRef.current?.offsetWidth || Math.min(320, (typeof window !== "undefined" ? window.innerWidth : 360) * 0.82);
  }

  // ── Edge-swipe to OPEN (only while closed) ──────────────────────────────────
  function onEdgeStart(e: React.TouchEvent) {
    if (open) return;
    setDragging(true);
    widthRef.current = drawerWidth();
    startXRef.current = e.touches[0].clientX;
  }
  function onEdgeMove(e: React.TouchEvent) {
    if (!dragging) return;
    const movedLeft = startXRef.current - e.touches[0].clientX; // leftward = positive
    setFracBoth(clamp01(1 - movedLeft / widthRef.current));
  }
  function onDragEnd() {
    if (!dragging) return;
    setDragging(false);
    const shouldOpen = fracRef.current < 0.5;
    onOpenChange(shouldOpen);
    setFracBoth(shouldOpen ? 0 : 1);
  }

  // ── Drag the open drawer to CLOSE (horizontal drags only, so vertical
  //    scrolling inside the drawer still works) ──────────────────────────────
  function onDrawerStart(e: React.TouchEvent) {
    if (!open) return;
    widthRef.current = drawerWidth();
    startXRef.current = e.touches[0].clientX;
    startYRef.current = e.touches[0].clientY;
    axisRef.current = "?";
    // A drag that begins on an interactive control (the font slider, a colour
    // input, a button, a link) must NOT slide the whole drawer — let the
    // control handle its own gesture.
    dragBlockedRef.current = !!(e.target as HTMLElement).closest("input, button, a, select, textarea, label");
  }
  function onDrawerMove(e: React.TouchEvent) {
    if (!open && !dragging) return;
    if (dragBlockedRef.current) return;
    const dx = e.touches[0].clientX - startXRef.current; // rightward = positive = closing
    const dy = e.touches[0].clientY - startYRef.current;
    if (axisRef.current === "?") {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      axisRef.current = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (axisRef.current === "x") setDragging(true);
    }
    if (axisRef.current !== "x") return; // vertical → let it scroll
    setFracBoth(clamp01(dx / widthRef.current));
  }


  // While the drawer is open, the hardware back button closes it (instead of
  // navigating away / exiting the app).
  useEffect(() => {
    if (!open) return;
    return pushBackHandler(() => onOpenChange(false));
  }, [open, onOpenChange]);

  // Quick counts, refreshed whenever the drawer opens.
  useEffect(() => {
    if (!open) return;
    (async () => {
      // العدّاد لازم يطابق اللي المندوب بيشوفه في الشيت بعد تجميع التكرار.
      const fieldEntries = collapseDuplicateChecks(await getAllFieldCheckEntries().catch(() => []));
      let wanted = 0;
      try {
        const check = await getUploadedFile("local", "check");
        if (check) {
          const col = detectPlateColumn(check.headers);
          const set = new Set(check.rows.map((r) => normalizePlate(bankPlateToArabic(String(r[col ?? ""] ?? "")))).filter(Boolean));
          wanted = fieldEntries.filter((e) => set.has(normalizePlate(bankPlateToArabic(e.plate)))).length;
        }
      } catch { /* no check file */ }
      let rec = 0;
      try {
        const { data } = await supabase.auth.getUser();
        if (data.user) {
          setUserEmail(data.user.email ?? null);
          rec = (await getAllRecordings(data.user.id)).length;
          const { data: prof } = await supabase.from("profiles")
            .select("role, subscription_end, is_super").eq("id", data.user.id).single();
          if (prof?.role === "agent") setSubEnd(prof.subscription_end ?? null);
          setCanTrial(canOpenTrialPage(prof));   // مزوّدة على نفس الطلب — مافيش رحلة زيادة
          setMenuSuper(prof?.is_super === true);  // 🏷️ «Voice PRO» للسوبر أدمن الأول
        }
      } catch { /* offline */ }
      setStats({ field: fieldEntries.length, wanted, rec });
    })().catch(() => {});
  }, [open]);

  // مزامنة كاملة في الاتجاهين: يرفع اللي على الجهاز للسيرفر، ويسحب اللي على
  // السيرفر للجهاز (استرجاع). بيشتغل من أي مكان — مفيد بعد تغيير التليفون.
  async function fullSync() {
    if (syncing) return;
    setSyncing(true);
    try {
      const { data } = await supabase.auth.getUser();
      const uid = data.user?.id;
      if (!uid) { alert("لازم تكون مسجّل دخول."); return; }
      /**
       * 🔄 السوبر أدمن الأول: **الناقص بس في الاتجاهين** (`syncFieldChecksSmart`) — كان بيرفع كل السجلات من الأول
       * (طلب لكل سجل) وينزّلهم كلهم تاني. المالك: «يرفع بس اللي ناقص على السيرفر أو اللي لسه مترفعش، وينزّل الناقص بس».
       */
      if (safeDraftsOn()) {
        const pushR = await forceSyncAll(uid);
        const f = await syncFieldChecksSmart(uid);
        const pullR = await restoreRecordings(uid);
        const err = pushR.error || f.error || pullR.error;
        alert(
          `تمّت المزامنة:\n` +
          `⬆️ رفع: ${pushR.synced} تسجيل + ${f.uploaded} تشييك\n` +
          `⬇️ استرجاع: ${pullR.restored} تسجيل + ${f.downloaded} تشييك` +
          (err ? `\n\n⚠️ ${err}` : "")
        );
        window.location.reload();
        return;
      }
      const pushR = await forceSyncAll(uid);
      const pushF = await pushFieldChecks(uid);
      const pullR = await restoreRecordings(uid);
      const pullF = await restoreFieldChecks(uid);
      const err = pushR.error || pushF.error || pullR.error || pullF.error;
      alert(
        `تمّت المزامنة:\n` +
        `⬆️ رفع: ${pushR.synced} تسجيل + ${pushF.synced} تشييك\n` +
        `⬇️ استرجاع: ${pullR.restored} تسجيل + ${pullF.restored} تشييك` +
        (err ? `\n\n⚠️ ${err}` : "")
      );
      window.location.reload();
    } catch (e: any) {
      alert(`تعذّرت المزامنة: ${e?.message ?? e}`);
    } finally {
      setSyncing(false);
    }
  }

  const translate = `translateX(${frac * 100}%)`;
  const visible = frac < 1;

  return (
    <>
      {/* Right-edge catcher — thin strip that starts an open-drag from anywhere */}
      {!open && (
        <div
          className="fixed right-0 top-0 z-40 h-full"
          style={{ width: 20 }}
          onTouchStart={onEdgeStart}
          onTouchMove={onEdgeMove}
          onTouchEnd={onDragEnd}
        />
      )}

      {/* Backdrop */}
      {visible && (
        <div
          className="fixed inset-0 z-40 bg-black"
          style={{ opacity: (1 - frac) * 0.6 }}
          onClick={() => onOpenChange(false)}
        />
      )}

      {/* Drawer */}
      <div
        ref={drawerRef}
        className="fixed right-0 top-0 z-50 flex h-full w-[82vw] max-w-xs flex-col border-l border-border bg-surface shadow-2xl"
        style={{ transform: translate, transition: dragging ? "none" : "transform 0.25s ease", visibility: visible ? "visible" : "hidden" }}
        onTouchStart={onDrawerStart}
        onTouchMove={onDrawerMove}
        onTouchEnd={onDragEnd}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-4 pb-3 pt-[max(0.75rem,var(--safe-top))]">
          <div className="min-w-0">
            <span className="text-sm font-bold text-ink">القائمة</span>
            {/* إيميل المندوب — عشان يعرف هو داخل بأنهي حساب */}
            {userEmail && (
              <p dir="ltr" className="mt-0.5 truncate text-start text-[11px] text-muted">{userEmail}</p>
            )}
          </div>
          <button onClick={() => onOpenChange(false)} className="shrink-0 rounded-lg p-1 text-muted hover:text-ink" aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-4">
          {/* ── الخلفية والنمط — بتفتح صفحة مستقلة (قوالب + تخصيص) ── */}
          <section className="flex flex-col gap-3">
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-muted"><Settings size={14} /> الإعدادات</h3>
            <Link
              href="/appearance"
              onClick={() => onOpenChange(false)}
              className="flex items-center justify-between rounded-xl border border-border bg-surface-2 p-3 text-sm font-bold text-ink transition hover:border-primary/40 hover:bg-primary/5"
            >
              <span className="flex items-center gap-2"><Palette size={16} className="text-primary" /> الخلفية والنمط</span>
              <span className="flex items-center gap-1 text-[11px] font-normal text-muted">قوالب + ألوان + وضع ليلي <ChevronLeft size={15} /></span>
            </Link>
          </section>

          {/* ── إحصائيات سريعة ── */}
          <section className="border-t border-border pt-3">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-muted"><BarChart3 size={14} /> إحصائيات</div>
            {/* 👥 «شغّال لـ» — بيظهر بس للي في أكتر من مجموعة */}
            <ActiveTeamSwitcher />
            <div className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-surface-2 p-2 text-center">
              {locks.records ? (
                <div className="rounded-lg py-1"><p className="text-lg font-black text-brand">{stats.field}</p><p className="text-[10px] text-muted">لوحات السجلات</p></div>
              ) : (
              <Link href={voiceOnly ? "/instant-check?tab=sheet" : "/list?type=records"} onClick={() => onOpenChange(false)} className="rounded-lg py-1 transition hover:bg-surface active:scale-95"><p className="text-lg font-black text-brand">{stats.field}</p><p className="text-[10px] text-muted">لوحات السجلات</p></Link>
              )}
              {/* المشترك صوت-فقط: الرقم يفضل ظاهر، بس من غير لينك — الصفحة
                  مقفولة عنده وكانت بترميه لصفحة التشييك من غير ما يفهم ليه. */}
              {voiceOnly || locks.records ? (
                <div className="rounded-lg py-1"><p className="text-lg font-black text-danger">{stats.wanted}</p><p className="text-[10px] text-muted">مطلوبة اتلاقت</p></div>
              ) : (
                <Link href="/list?type=wanted" onClick={() => onOpenChange(false)} className="rounded-lg py-1 transition hover:bg-surface active:scale-95"><p className="text-lg font-black text-danger">{stats.wanted}</p><p className="text-[10px] text-muted">مطلوبة اتلاقت</p></Link>
              )}
              {voiceOnly || locks.records ? (
                <div className="rounded-lg py-1"><p className="text-lg font-black text-primary">{stats.rec}</p><p className="text-[10px] text-muted">تسجيلات صوتية</p></div>
              ) : (
                <Link href="/list?type=voice" onClick={() => onOpenChange(false)} className="rounded-lg py-1 transition hover:bg-surface active:scale-95"><p className="text-lg font-black text-primary">{stats.rec}</p><p className="text-[10px] text-muted">تسجيلات صوتية</p></Link>
              )}
            </div>
            {subEnd && (() => {
              const s = subStatus(subEnd);
              return (
                <div className="mt-2 flex items-center justify-between rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs">
                  <span className="text-muted">اشتراكك حتى {subEnd}</span>
                  <span className="font-bold" style={{ color: s.color }}>{s.label}</span>
                </div>
              );
            })()}
          </section>

          {/* ── أدوات ── */}
          <section className="flex flex-col gap-2 border-t border-border pt-3">
            <Link href="/keys" onClick={() => onOpenChange(false)}
              className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-ink hover:bg-surface-2 transition">
              <KeyRound size={16} className="text-alert" /> المفاتيح
            </Link>
            <button onClick={fullSync} disabled={syncing}
              className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-ink hover:bg-surface-2 transition disabled:opacity-50">
              <CloudDownload size={16} className="text-primary" /> {syncing ? "جارٍ المزامنة..." : "مزامنة واسترجاع بياناتي"}
            </button>
            {canOpen("/group-records") ? (
            <Link href="/group-records" onClick={() => onOpenChange(false)}
              className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-ink hover:bg-surface-2 transition">
              <Users size={16} className="text-primary" /> سجلات المجموعة
            </Link>
            ) : null}
            {canOpen("/group-sort") ? (
            <Link href="/group-sort" onClick={() => onOpenChange(false)}
              className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-ink hover:bg-surface-2 transition">
              <FileUp size={16} className="text-primary" /> فرز على سجلات المجموعة
            </Link>
            ) : null}
            {leadsGroup && (
            <Link href="/my-group" onClick={() => onOpenChange(false)}
              className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold text-ink hover:bg-surface-2 transition">
              <Users size={16} className="text-primary" /> إدارة مجموعتي
            </Link>
            )}
            {/* نشاط المجموعة اليومي — الصفحة نفسها بتتقفل على غير المسئول/الأدمن. */}
            {canOpen("/group-activity") ? (
            <Link href="/group-activity" onClick={() => onOpenChange(false)}
              className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-ink hover:bg-surface-2 transition">
              <Users size={16} className="text-primary" /> نشاط المجموعة اليومي
            </Link>
            ) : null}
            {canOpen("/backup") ? (
            <Link href="/backup" onClick={() => onOpenChange(false)}
              className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-ink hover:bg-surface-2 transition">
              <Download size={16} className="text-brand" /> نسخة احتياطية
            </Link>
            ) : null}
            {canOpen("/data-upload") ? (
            <Link href="/data-upload" onClick={() => onOpenChange(false)}
              className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-ink hover:bg-surface-2 transition">
              <FileUp size={16} className="text-alert" /> رفع للداتا
            </Link>
            ) : null}
            {canTrial && (
              <Link href="/registration-v2" onClick={() => onOpenChange(false)}
                className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-ink hover:bg-surface-2 transition">
                <Mic size={16} className="text-brand" /> {voiceProNames(menuSuper).menu}
              </Link>
            )}
            <button onClick={() => refreshAppNow()}
              className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-ink hover:bg-surface-2 transition">
              <RefreshCw size={16} className="text-primary" /> تحديث التطبيق (آخر نسخة)
            </button>
            {ADMIN_WHATSAPP && (
              <a href={`https://wa.me/${ADMIN_WHATSAPP}`} target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-ink hover:bg-surface-2 transition">
                <MessageCircle size={16} className="text-brand" /> تواصل مع الأدمن (واتساب)
              </a>
            )}
          </section>

          {/* ── شرح ومساعدة — بيفتح صفحة شرح كاملة لكل الخدمات ── */}
          <section className="border-t border-border pt-3">
            <Link href="/help" onClick={() => onOpenChange(false)}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm text-ink hover:bg-surface-2 transition">
              <span className="flex items-center gap-2"><HelpCircle size={16} className="text-alert" /> شرح ومساعدة</span>
              <ChevronLeft size={16} className="text-muted" />
            </Link>
          </section>

          {/* ── الحساب ── */}
          <section className="border-t border-border pt-3">
            {confirmLogout ? (
              <div className="rounded-xl border border-danger/40 bg-danger/10 p-3 flex flex-col gap-2">
                <p className="text-xs font-bold text-ink">متأكد إنك عايز تسجّل خروج؟</p>
                <div className="flex gap-2">
                  <button onClick={() => { setConfirmLogout(false); onOpenChange(false); onLogout(); }}
                    className="flex-1 rounded-lg bg-danger py-2 text-xs font-bold text-white">تأكيد الخروج</button>
                  <button onClick={() => setConfirmLogout(false)}
                    className="flex-1 rounded-lg border border-border py-2 text-xs text-muted">إلغاء</button>
                </div>
              </div>
            ) : (
              <button onClick={() => setConfirmLogout(true)}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold text-danger hover:bg-danger/10 transition">
                <LogOut size={16} /> تسجيل الخروج
              </button>
            )}
          </section>
        </div>

        {/* ── عن التطبيق ── (footer ثابت أسفل الدرج — بياخد مسافة المنطقة الآمنة
            السفلى على iOS عشان الإصدار ما يتغطّاش تحت مؤشّر الهوم/شريط التنقّل) */}
        <div className="flex items-center gap-1.5 border-t border-border px-4 pt-3 pb-[max(0.75rem,var(--safe-bottom))] text-[11px] text-muted">
          <Info size={12} /> قناص اللوحات — {nativeVer ? <>التطبيق {nativeVer} · الصفحات {APP_VERSION}</> : <>الإصدار {APP_VERSION}</>}
        </div>
      </div>
    </>
  );
}
