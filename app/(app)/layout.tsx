"use client";

import { useEffect, useState } from "react";
import { applyOverlayScrollFix, overlayScrollFixFor } from "@/lib/overlayScrollFix";
import { rememberListPaging } from "@/lib/listPaging";
import { applyLocationHiding } from "@/lib/locationPrivacy";
import { ShieldCheck, Menu, MessageCircle, LogOut, CalendarClock, RefreshCw } from "lucide-react";
import { useRouter, usePathname } from "next/navigation";
import SessionGuard from "@/components/SessionGuard";
import BottomNav from "@/components/BottomNav";
import PlateIcon from "@/components/PlateIcon";
import BackButton from "@/components/BackButton";
import WantedAlertOverlay from "@/components/WantedAlertOverlay";
import SharePartsSheet from "@/components/SharePartsSheet";
import WheelPopup from "@/components/WheelPopup";
import GroupFindNotifier from "@/components/GroupFindNotifier";
import PushRegistrar from "@/components/PushRegistrar";
import ForegroundPushBanner from "@/components/ForegroundPushBanner";
import AppMenu from "@/components/AppMenu";
import UpdateBanner from "@/components/UpdateBanner";
import NoticeBanner from "@/components/NoticeBanner";
import AgentNoticeBanner from "@/components/AgentNoticeBanner";
import PollBanner from "@/components/PollBanner";
import AgentPresenceReporter from "@/components/AgentPresenceReporter";
import MujammaaGpsWarmup from "@/components/MujammaaGpsWarmup";
import { MJ_FLAG_COL, canUseMujammaa } from "@/lib/mujammaaAccess";
import { isTabActive } from "@/lib/navTabs";
import { logoutAgent } from "@/lib/auth";
import { initAppearance } from "@/lib/appSettings";
import { applyServiceKeys } from "@/lib/voiceKeys";
import { fetchSharedDeepgramKey } from "@/lib/sharedVoiceKey";
import { getDeepgramKey, setDeepgramKey } from "@/lib/deepgramKey";
import { supabase } from "@/lib/supabaseClient";
import { currentSession } from "@/lib/authSession";
import { readCachedRole, saveCachedRole } from "@/lib/roleCache";
import { subStatus, isCutOff, GRACE_DAYS, serviceActive, subscriptionNotice, type SubInfo } from "@/lib/subscription";
import { APP_VERSION, refreshAppNow } from "@/lib/appVersion";
import { getDevicePlatform } from "@/lib/devicePlatform";
import { setSilentRingSuper } from "@/lib/alertSiren";
import { isAllowedForVoiceOnly } from "@/lib/voiceOnlyRoutes";
import { isRouteLockedForMember } from "@/lib/groupLocks";
import { useMemberLocks } from "@/lib/groupLocksClient";
import { rememberPage } from "@/lib/lastPage";
import { diagNav, startDeviceDiag, startDeviceDiagLight, diagActive } from "@/lib/deviceDiag";
import { startIssueLog } from "@/lib/issueLog";
import { startAppCheckSync } from "@/lib/appCheck";
import { getNativeAppInfo, heartbeatVersion } from "@/lib/nativeAppVersion";
import { markBootStable, takeBootGuardHit, pageLabel, BOOT_STABLE_MS } from "@/lib/bootGuard";

const ADMIN_WHATSAPP = "971542482545";

export default function AppShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();

  /**
   * 📄 نفتكر آخر صفحة عشان الرجوع للتطبيق يفتح عليها.
   *
   * 🔴 نظام التليفون بيعيد تحميل الـWebView لما التطبيق يفضل في الخلفية (ضغط
   * ذاكرة، والآيفون بيعملها كتير). التحميل بيبدأ من `/`، وشاشة البداية كانت
   * بتودّيه `/sorting` **ثابتة** — فالمندوب اللي كان بيشيّك يلاقي نفسه في
   * الفرز ولازم يرجع بنفسه كل مرة. (بلاغ المالك ٢٧ سبتمبر ٢٠٢٦.)
   */
  useEffect(() => { if (pathname) rememberPage(pathname); }, [pathname]);
  // 🩺 الصندوق الأسود (للمندوب اللي في القايمة بس — `lib/deviceDiag.ts`): كل انتقال بين الصفحات
  useEffect(() => { if (pathname) diagNav(pathname); }, [pathname]);

  /**
   * 🔁 حارس اللفّة (`lib/bootGuard.ts` — السكربت في أول الـHTML): البرنامج عاش ٣٠ ثانية ⇒
   * التحميل الجاي يبدأ عدّ جديد. ولو السكربت حوّلنا من صفحة كانت بتقع، نقول للمندوب.
   */
  const [guardHit, setGuardHit] = useState<string | null>(null);
  useEffect(() => {
    setGuardHit(takeBootGuardHit(localStorage));
    const t = setTimeout(() => markBootStable(localStorage), BOOT_STABLE_MS);
    return () => clearTimeout(t);
  }, []);
  const [isAdmin, setIsAdmin] = useState(false);
  // 🎡 الأدمن فعّل لفّة عجلة حظ؟ بنقراها مع باقي بيانات المندوب — مافيش نداء زيادة.
  const [wheelGranted, setWheelGranted] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cutOff, setCutOff] = useState(false);
  const [isTrial, setIsTrial] = useState(false);
  const [sub, setSub] = useState<SubInfo | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  // «باقي صفحات البرنامج» — مفتوح افتراضياً. لو المالك قفله لمشترك (VoiceX فقط)
  // بيتحبس على صفحة الصوت. يبدأ true فمحدش يتأثر لحد ما البروفايل يرجع.
  const [restPagesEnabled, setRestPagesEnabled] = useState(true);
  // 📍 المجمّع: الموقع يصحى من أول الفتح للي يقدر يستخدمه بس (`MujammaaGpsWarmup` — ١٩ أكتوبر)
  const [mjGpsWarm, setMjGpsWarm] = useState(false);
  const isHome = pathname === "/sorting";

  // Apply the saved appearance (font size / colours) app-wide on every load.
  useEffect(() => { initAppearance(); }, []);

  // اطلب «تخزين دائم» من المتصفّح/الـWebView — يمنع الأندرويد من مسح داتا التطبيق
  // (جلسة الدخول في localStorage + سجلات التشييك في IndexedDB) تلقائياً وقت ضغط
  // المساحة. ده بيعالج تسجيل الخروج المتكرر وفقدان السجلات معاً. آمن ومايطلبش إذن
  // في أغلب الأجهزة؛ لو مش مدعوم بيتجاهل بهدوء.
  useEffect(() => {
    (async () => {
      try {
        if (typeof navigator !== "undefined" && navigator.storage?.persist) {
          const already = await navigator.storage.persisted?.();
          if (!already) await navigator.storage.persist();
        }
      } catch { /* غير مدعوم — نتجاهل */ }
    })();
  }, []);

  useEffect(() => {
    void (async () => {
      // الهوية من تخزين الجهاز مش من الشبكة — `getUser` كان بيروح للسيرفر في كل
      // فتحة، فالشريط العلوي كله (زرار الأدمن + عدّاد الأيام) كان مستني نداء
      // شبكة زيادة بلا لزوم. صفحات الأدمن مستعملة `currentSession` أصلاً.
      const { userId } = await currentSession();
      if (!userId) return;
      // 🩺 الصندوق الأسود — مقفول على أي حد مش في القايمة (ولا سطر بيتسجّل)
      startDeviceDiag(userId);
      // 👤 زرار «الأدمن» يظهر **فوراً** من آخر مرة، والسيرفر يأكّد بعدها بلحظة.
      //    (بلاغ المالك ٢٩ سبتمبر: «فيه لاج في ظهور كلمة أدمن».)
      const remembered = readCachedRole(userId);
      if (remembered) setIsAdmin(remembered === "admin");
      // ⚠️ لو عمود `wheel_spin_at` لسه ماتضافش (الـSQL ماتشغّلش)، الاستعلام كله
      //    بيفشل والشريط العلوي كله بيقع — فبنرجع للأعمدة القديمة بدل ما نكسر
      //    البرنامج على كل المناديب لمجرد ترتيب النشر.
      const BASE_COLS = "role, is_active, subscription_end, is_trial, service_keys, rest_pages_enabled, rest_until, is_super";
      type ProfileRow = {
        role?: string | null; is_active?: boolean | null; subscription_end?: string | null;
        is_trial?: boolean | null; service_keys?: unknown; rest_pages_enabled?: boolean | null;
        rest_until?: string | null; is_super?: boolean | null; wheel_spin_at?: string | null;
        mujammaa_enabled?: boolean | null;
      };
      // 🔘 `mujammaa_enabled` (زرار الأدمن — docs/sql/mujammaa-per-agent.sql): لو لسه ماتشغّلش الاستعلام بيفشل ⇒
      //    نفس الرجوع اللي فوق (من غيره ⇒ من غير wheel_spin_at كمان).
      let profile = (await supabase.from("profiles")
        .select(`${BASE_COLS}, wheel_spin_at, ${MJ_FLAG_COL}`).eq("id", userId).single()).data as ProfileRow | null;
      if (!profile) {
        profile = (await supabase.from("profiles")
          .select(`${BASE_COLS}, wheel_spin_at`).eq("id", userId).single()).data as ProfileRow | null;
      }
      if (!profile) {
        profile = (await supabase.from("profiles")
          .select(BASE_COLS).eq("id", userId).single()).data as ProfileRow | null;
      }
      // الشبكة فشلت ⇒ نسيب اللي فاكرينه زي ما هو بدل ما الزرار يظهر ويختفي.
      if (profile) {
        setIsAdmin(profile.role === "admin");
        if (typeof profile.role === "string") saveCachedRole(userId, profile.role);
      }
      // 🎡 لو فيه لفّة مفعّلة، العجلة بتظهر. السيرفر بيصفّرها أول ما يلفّ.
      setWheelGranted(!!profile?.wheel_spin_at);
      // باقي البرنامج متاح لو (مفتوح يدويًا) و(أيامه لسه سارية) — أو سوبر أدمن.
      // false فقط (يدوي) أو انتهاء الأيام = «صوت VoiceX فقط». undefined → مفتوح.
      const rp = profile;
      setRestPagesEnabled(rp?.is_super === true || (rp?.rest_pages_enabled !== false && serviceActive(rp?.rest_until)));
      // 🔕 «يرن حتى لو صامت» على الآيفون — السوبر أدمن الأول (`lib/alertSiren.ts`)
      setSilentRingSuper(rp?.is_super === true);
      // 📜 السكرول جوّه القايمة الجانبية والنوافذ مايحرّكش الصفحة اللي وراها (`lib/overlayScrollFix.ts`) — السوبر أدمن الأول
      if (profile) applyOverlayScrollFix(overlayScrollFixFor(rp?.is_super === true));
      if (profile) rememberListPaging(rp?.is_super === true);
      // 🧯 سجل المشاكل الخفيف (الوقعات/الأغلاط/التهنيج بس — `lib/issueLog.ts`): السوبر أدمن الأول، ومش مع الصندوق الكامل
      startIssueLog(userId, { isSuper: rp?.is_super === true, diagOn: diagActive() });
      // 🩺 الصندوق الأسود **الخفيف** (`lib/deviceDiag.ts` — `DIAG_LIGHT_FOR_ALL`): السوبر أدمن الأول، وبعد سجل المشاكل
      //    عشان مايقفلوش. الحساب اللي عليه الكامل ولا حاجة.
      startDeviceDiagLight(userId, { isSuper: rp?.is_super === true });
      // 📢 «تشييك البرنامج» (`lib/appCheck.ts`): ملفات الأدمن بتنزل أول ما البرنامج يفتح + أول ما الأدمن ينشر
      startAppCheckSync(userId);
      // 📍 نفس قفل المجمّع (دلوقتي السوبر أدمن بس) — المناديب موقعهم شغّال أصلاً من `AgentPresenceReporter`
      setMjGpsWarm(canUseMujammaa(rp));
      // مفاتيح الصوت اللي حطّها الأدمن للمندوب تنزل للجهاز (البروفايل مصدر الحقيقة).
      if (profile && profile.service_keys != null) {
        applyServiceKeys(profile.service_keys);
      }
      // مفتاح Deepgram المشترك (اللي حطّه السوبر أدمن مرة واحدة) — يُطبَّق لو الجهاز
      // مفيهوش مفتاح خاص، فكل المناديب ياخدوه تلقائياً بدون ما كل واحد يدخّله.
      fetchSharedDeepgramKey().then((shared) => {
        if (shared && !getDeepgramKey()) setDeepgramKey(shared);
      });
      if (profile && profile.role === "agent") {
        // حساب التجربة يتقطع فوراً بعد نهايته (بدون فترة سماح).
        const grace = profile.is_trial ? 0 : GRACE_DAYS;
        setIsTrial(!!profile.is_trial);
        setSub(subStatus(profile.subscription_end, grace));
        setCutOff(isCutOff(profile.subscription_end, !!profile.is_active, grace));
      }
      // heartbeat — «آخر ظهور» + نسخة البرنامج + نظام الجهاز (آيفون/أندرويد) للأدمن.
      // 📱 النسخة = «الصفحات|التطبيق» (رقم التطبيق الحقيقي من الموبايل — `lib/nativeAppVersion.ts`)
      const hbVersion = heartbeatVersion(APP_VERSION, await getNativeAppInfo());
      // لو نسخة الـ RPC اللي بتاخد النظام لسه ماتّشغّلتش (SQL)، بنرجع للنداء
      // اللي بالنسخة بس، وبعده للنداء القديم بدون بارامتر عشان «آخر ظهور» مايوقفش.
      supabase
        .rpc("touch_last_seen", { p_version: hbVersion, p_platform: getDevicePlatform() })
        .then(
          () => {},
          () => {
            supabase.rpc("touch_last_seen", { p_version: hbVersion }).then(
              () => {},
              () => { supabase.rpc("touch_last_seen").then(() => {}, () => {}); }
            );
          }
        );
    })();
  }, []);

  // حارس «صوت VoiceX فقط»: لو المالك قفل باقي الصفحات للمشترك، أي مسار غير
  // صفحة التشييك يترجّع لها. (إخفاء التبويبات في BottomNav تجميلي فقط —
  // ده الحارس الفعلي اللي بيمنع الوصول بالرابط المباشر.) /admin في مجموعة
  // مسارات منفصلة فمش متأثّر، والمالك يقدر يرجّع العلم من هناك.
  useEffect(() => {
    // 🔘 مشترك «صوت فقط» الأدمن فتحله «التسجيل» (`mujammaa_enabled`) ⇒ مايترجّعش منها
    if (!restPagesEnabled && pathname && !isAllowedForVoiceOnly(pathname) && !(mjGpsWarm && isTabActive(pathname, "/registration"))) {
      router.replace("/instant-check");
    }
  }, [restPagesEnabled, pathname, router, mjGpsWarm]);

  // 🔒 حارس صلاحيات أعضاء المجموعة (المالك ١١ أكتوبر ٢٠٢٦ — `lib/groupLocks.ts`): صفحة مقفولة على العضو
  //    (الفرز/السجلات/التحميل) ⇒ صفحة التشييك. المسئول ومن غير مجموعة مابيتأثروش (أقفالهم فاضية).
  const memberLocks = useMemberLocks();
  useEffect(() => {
    if (pathname && isRouteLockedForMember(pathname, memberLocks)) router.replace("/instant-check");
  }, [memberLocks, pathname, router]);
  // 🔒📍 «الموقع للمسئولين بس» ⇒ لينكات الخرائط والخريطة مستخبية من كل الشاشات (app/globals.css)
  useEffect(() => { applyLocationHiding(memberLocks.location); }, [memberLocks.location]);

  async function handleLogout() {
    await logoutAgent();
    router.replace("/login");
  }

  // اشتراك مقطوع (بعد فترة السماح): شاشة حظر — المندوب مايستخدمش التطبيق.
  if (cutOff) {
    const text = isTrial
      ? "السلام عليكم، انتهت فترة التجربة المجانية وأرغب في الاشتراك في تطبيق قناص اللوحات."
      : "السلام عليكم، انتهى اشتراكي في تطبيق قناص اللوحات وأرغب في معرفة طريقة الدفع لإعادة تشغيل الخدمة.";
    return (
      <SessionGuard>
        <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-night px-6 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-danger/15">
            <CalendarClock size={30} className="text-danger" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-ink">
              {isTrial ? "انتهت فترة التجربة المجانية" : "انتهى اشتراكك"}
            </h1>
            <p className="mt-2 text-sm text-muted">
              {isTrial
                ? "انتهت فترة التجربة المجانية (٣ أيام). للاشتراك والاستمرار تواصل مع الأدمن."
                : "اشتراكك في التطبيق انتهى وتم إيقاف الخدمة. برجاء التواصل مع الإدارة لمعرفة طريقة الدفع وإعادة تشغيل الخدمة."}
            </p>
          </div>
          <a href={`https://wa.me/${ADMIN_WHATSAPP}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-2 rounded-xl bg-brand px-6 py-3 text-sm font-bold text-night transition active:scale-95">
            <MessageCircle size={18} /> تواصل مع الإدارة (واتساب)
          </a>
          <button onClick={handleLogout} className="flex items-center gap-1.5 text-xs text-muted hover:text-ink transition">
            <LogOut size={13} /> تسجيل الخروج
          </button>
        </div>
      </SessionGuard>
    );
  }

  return (
    <SessionGuard>
      <div className="min-h-screen bg-night pb-24 overflow-x-hidden w-full">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-surface/95 px-4 pb-3 pt-[max(0.75rem,var(--safe-top))] backdrop-blur">
          <div className="flex min-w-0 items-center gap-1.5">
            {!isHome && <BackButton />}
            <PlateIcon size={56} />
            <span className="shrink-0 text-sm font-bold text-ink">قناص اللوحات</span>
            {/* عدد الأيام الباقية في اشتراك المندوب — ثابت فوق في كل الصفحات */}
            {sub && sub.status !== "none" && (
              <span
                className="flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-bold leading-none"
                style={{ color: sub.color, borderColor: `${sub.color}66` }}
                title="أيام الاشتراك المتبقية"
              >
                <CalendarClock size={11} />
                {sub.daysLeft >= 0 ? `${sub.daysLeft} يوم` : "منتهي"}
              </span>
            )}
            {/* زر تحديث البرنامج — ثابت فوق عشان المندوب يحدّث من أي مكان */}
            <button
              onClick={() => void refreshAppNow()}
              className="flex shrink-0 items-center justify-center rounded-full border border-border bg-surface-2 p-1.5 text-ink transition hover:text-primary"
              title="تحديث البرنامج"
              aria-label="تحديث البرنامج"
            >
              <RefreshCw size={14} />
            </button>
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <button
                onClick={() => router.push("/admin")}
                className="flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs text-primary transition hover:bg-primary/20"
                title="لوحة الأدمن"
              >
                <ShieldCheck size={14} />
                <span>الأدمن</span>
              </button>
            )}
            <button
              onClick={() => setMenuOpen(true)}
              className="flex items-center justify-center rounded-full border border-border bg-surface-2 p-2 text-ink transition hover:text-primary"
              title="القائمة"
              aria-label="القائمة"
            >
              <Menu size={18} />
            </button>
          </div>
        </header>

        <UpdateBanner />
        {guardHit && (
          <div className="flex items-start gap-2 border-b border-alert/40 bg-alert/10 px-4 py-2 text-xs font-bold text-alert" dir="rtl">
            <span className="flex-1">
              ⚠️ صفحة «{pageLabel(guardHit)}» كانت بتقفل البرنامج على الموبايل ده وتفتح تاني، فرجّعناك هنا.
              لو اتكررت كلّم الإدارة.
            </span>
            <button onClick={() => setGuardHit(null)} aria-label="إغلاق" className="shrink-0 text-alert/70">✕</button>
          </div>
        )}
        {/* رسالة الأدمن المؤقتة — بتظهر في كل صفحات المندوب */}
        <NoticeBanner />
        {/* رسالة خاصة بالمندوب ده وحده — تحت البانر العام. */}
        <AgentNoticeBanner />
        {/* استطلاع رأي الأدمن — بيظهر في كل صفحات المندوب */}
        <PollBanner />
        <AgentPresenceReporter />
        <MujammaaGpsWarmup enabled={mjGpsWarm} />

        {(() => {
          // آخر يوم / يوم السماح ياخدوا تحذير عاجل بنص واضح + طمأنة عن السجلات.
          const notice = sub ? subscriptionNotice(sub, isTrial) : null;
          if (!notice || bannerDismissed) return null;
          const tone = notice.urgent
            ? "border-danger/40 bg-danger/10 text-danger"
            : "border-alert/30 bg-alert/10 text-alert";
          return (
            <div className={`border-b px-4 py-2 text-xs ${tone}`}>
              <div className="flex items-start gap-2">
                <CalendarClock size={14} className="mt-0.5 shrink-0" />
                <span className={`flex-1 ${notice.urgent ? "font-bold" : ""}`}>{notice.text}</span>
                <a href={`https://wa.me/${ADMIN_WHATSAPP}`} target="_blank" rel="noopener noreferrer"
                  className="shrink-0 font-bold underline">تواصل</a>
                <button onClick={() => setBannerDismissed(true)} className="shrink-0 opacity-70">✕</button>
              </div>
              {notice.note && (
                <p className="mt-1 pr-5 leading-relaxed opacity-90">{notice.note}</p>
              )}
            </div>
          );
        })()}

        <main className="mx-auto w-full max-w-md px-4 py-5 min-h-[calc(100dvh-9rem)] overflow-x-hidden">{children}</main>

        <BottomNav />
        <WantedAlertOverlay />
        {/* 📤 القايمة الطويلة على واتساب ⇐ أجزاء (واتساب بيقص الرسالة عند ٤٠٩٦ بايت) */}
        <SharePartsSheet />
        <WheelPopup granted={wheelGranted} />
        <GroupFindNotifier />
        <PushRegistrar />
        <ForegroundPushBanner />
        <AppMenu open={menuOpen} onOpenChange={setMenuOpen} onLogout={handleLogout} voiceOnly={!restPagesEnabled} />
      </div>
    </SessionGuard>
  );
}
