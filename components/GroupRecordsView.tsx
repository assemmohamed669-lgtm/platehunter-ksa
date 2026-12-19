"use client";

/**
 * سجلات المجموعة — كل سجلات كل أعضاء مجموعة المندوب، من السيرفر بالتقسيم + بحث.
 *
 * **مكوّن واحد بيتعرض في مكانين**: صفحة /group-records، وجوّه تبويب «السجلات»
 * كزر «سجلات المجموعة». نسختين من نفس المنطق كانت هتبقى نفس غلطة قارئ الإكسيل
 * (إصلاح بيوصل لمكان ويفوت التاني) — فمكان واحد بس.
 * البيانات كلها على Supabase (ممكن ملايين) — التطبيق بيجيب صفحة‑صفحة وإنت بتنزل،
 * مش بينزّل الكل على الجهاز (عشان مايقفلش). كل سجل مكتوب عليه مين سجّله.
 * الفرز على كل ده بيتعمل على السيرفر (ميزة منفصلة).
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, Users, Search, MapPin, AlertCircle, Pencil, Check, X, ZoomIn, ZoomOut, Trash2, FileSpreadsheet } from "lucide-react";
import VehicleTypeSelect from "@/components/VehicleTypeSelect";
import EditableTextCell from "@/components/EditableTextCell";
import { NOTES_KEY, TYPE_KEY } from "@/lib/fieldCheckEdit";
import { areaOf } from "@/lib/fieldCheckView";
import { supabase } from "@/lib/supabaseClient";
import { currentSession } from "@/lib/authSession";
import { dedupeDuplicateRows } from "@/lib/fieldCheck";
import { canDeleteGroupRecord, type GroupViewer } from "@/lib/groupAdmin";
import { teamScopeFilter, authorLabel } from "@/lib/groupRecordScope";
import { isGroupLeader, type LeaderFields } from "@/lib/groupLeaders";
import { buildExcelBlob, shareExcelBlob } from "@/lib/excel";

const PAGE = 100;

type Source = "plates" | "chassis";
interface Row {
  id: string;
  primary: string;                       // اللوحة أو الشاص
  sub: string | null;                    // الحالة (صوتي/يدوي…) أو نوع المركبة
  maps_link: string | null;
  checked_at: string;
  agent_id: string;
  extra: Record<string, string>;         // الحي-الشارع + النوع + الملاحظات
}

function fmtDate(iso: string): string {
  try { return new Date(iso).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); }
  catch { return iso; }
}

export default function GroupRecordsView({
  embedded = false,
  excludeMujammaa = false,
}: {
  embedded?: boolean;
  /**
   * 📋 «سجل التشييك» في السجلات (١٨ أكتوبر ٢٠٢٦): من غير لوحات المجمّع (`fc-mj-`) — ليها تاب «داتا
   * التسجيلات». المالك: «كل واحد يظهر في التاب بتاعه». صفحة «سجلات المجموعة» لوحدها بتعرض الكل.
   */
  excludeMujammaa?: boolean;
}) {
  const router = useRouter();
  const excludeMjRef = useRef(excludeMujammaa);
  excludeMjRef.current = excludeMujammaa;
  const [ready, setReady] = useState<null | "ok" | "no-team">(null);
  const [team, setTeam] = useState("");
  const teamRef = useRef("");
  const [names, setNames] = useState<Record<string, string>>({});
  const memberIdsRef = useRef<string[]>([]);
  /** كل اللي ليهم شغل في المجموعة (أعضاء + اللي مشيوا) — فلتر السجلات القديمة اللي من غير ختم. */
  const scopeIdsRef = useRef<string[]>([]);
  const [memberCount, setMemberCount] = useState(0);
  /**
   * 👥 «سجلات فلان» — المالك (١١ أكتوبر ٢٠٢٦): «لما يحبو يفصلو الشغل وقالو هياخد سجلاته ... نقدر نطلع فقط سجلاته».
   * كل اللي ليهم شغل في المجموعة، حتى اللي مشيوا (`my_team_record_authors`).
   */
  const [authors, setAuthors] = useState<{ id: string; username: string | null; is_member: boolean }[]>([]);
  const [author, setAuthor] = useState("");
  const authorRef = useRef("");
  const [exporting, setExporting] = useState(false);
  /** «سجلات فلان» للمسئول والأدمن بس (المالك: «موجودين ل مسئول المجموعه»). */
  const [isLeader, setIsLeader] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [search, setSearch] = useState("");
  const searchRef = useRef("");
  const [source, setSource] = useState<Source>("plates");   // لوحات / شاص
  const sourceRef = useRef<Source>("plates");
  const [err, setErr] = useState<string | null>(null);
  const [meId, setMeId] = useState<string>("");          // سجلاتي أنا = القابلة للتعديل
  // الأدمن اللي في مجموعة بيمسح أي سجل من سجلات مجموعته (RLS بيطبّقها على السيرفر).
  const [viewer, setViewer] = useState<GroupViewer>({ id: "", role: null, team: null });
  const [busyDel, setBusyDel] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [editVal, setEditVal] = useState("");
  const [zoom, setZoom] = useState(1);                    // نفس فكرة تكبير شيت السجلات
  const genRef = useRef(0);   // رقم الطلب الحالي — يلغي نتيجة أي طلب قديم
  const loadedRef = useRef(0);
  const loadingRef = useRef(false);

  const load = useCallback(async (reset: boolean) => {
    // «تحميل المزيد» بس اللي بيتمنع وقت وجود طلب شغّال؛ تبديل المصدر/البحث لازم
    // يمشي دايمًا (الطلب القديم بيترمي بفرق رقم الطلب) وإلا القايمة تفضل قديمة.
    if (loadingRef.current && !reset) return;
    const ids = scopeIdsRef.current.length ? scopeIdsRef.current : memberIdsRef.current;
    if (ids.length === 0) return;
    loadingRef.current = true; setLoading(true);
    try {
      const gen = genRef.current;          // أي تبديل مصدر/بحث بيزوّدها فنرمي النتيجة القديمة
      const offset = reset ? 0 : loadedRef.current;
      const isCh = sourceRef.current === "chassis";
      const tbl = isCh ? "chassis_records" : "field_checks";
      const pcol = isCh ? "chassis" : "plate";
      const scol = isCh ? "vehicle_type" : "method";
      // ⚠️ chassis_records مفتاحها local_id (مفيش عمود id) — الاختيار الغلط كان
      //    بيفشل الاستعلام فتاب «شاص» يطلع فاضي.
      const idCol = isCh ? "local_id" : "id";
      // 👥 المجموعة اللي شغّال لها بس: المختوم بيها (حتى لو صاحبه مشي) + القديم لأعضائها — من غير خلط مع مجموعة تانية.
      //    السيرفر رفض الفلتر لأي سبب ⇒ الطريقة القديمة (أعضاء المجموعة) — الصفحة ماتقفش.
      const build = (scoped: boolean) => {
        let q = supabase.from(tbl)
          .select(`${idCol}, ${pcol}, ${scol}, maps_link, checked_at, agent_id${isCh ? "" : ", extra"}`, reset ? { count: "exact" } : {});
        q = scoped ? q.or(teamScopeFilter(teamRef.current, ids)) : q.in("agent_id", ids);
        if (authorRef.current) q = q.eq("agent_id", authorRef.current);
        // من غير المجمّع — والسجل اللي مالوش local_id يفضل (NOT LIKE على NULL كان هيخفيه)
        if (!isCh && excludeMjRef.current) q = q.or("local_id.is.null,local_id.not.like.fc-mj-*");
        q = q
          .order("checked_at", { ascending: false })
          .order(idCol, { ascending: false })   // فاصل ثابت — يمنع تكرار/تخطّي صفوف بين الصفحات
          .range(offset, offset + PAGE - 1);
        const term = searchRef.current.trim();
        if (term) q = q.ilike(pcol, `%${term}%`);
        return q;
      };
      let { data, count, error } = await build(true);
      if (error && gen === genRef.current) ({ data, count, error } = await build(false));
      if (gen !== genRef.current) return;   // اتبدّل المصدر/البحث وإحنا مستنيين → ارمِ النتيجة
      if (error) { setErr("تعذّر تحميل السجلات. جرّب تاني."); return; }
      setErr(null);
      const got = ((data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
        id: String(r[idCol]), primary: String(r[pcol] ?? ""), sub: (r[scol] as string) ?? null,
        maps_link: (r.maps_link as string) ?? null, checked_at: String(r.checked_at), agent_id: String(r.agent_id),
        extra: (r.extra as Record<string, string>) ?? {},
      })) as Row[];
      // محرك الصوت بيعيد إرسال نفس النطق ⇒ نفس اللوحة بتتسجّل كذا مرة في نفس
      // الدقيقة. بنوريها مرة واحدة (لكل مندوب على حدة — مندوبين مختلفين ممكن
      // يشيّكوا نفس اللوحة في نفس الدقيقة بشكل شرعي).
      const clean = dedupeDuplicateRows(got, (r) => ({ plate: r.primary, at: r.checked_at, owner: r.agent_id, location: r.maps_link }));
      if (reset) { setRows(clean); loadedRef.current = got.length; setTotal(count ?? null); }
      else { setRows((r) => dedupeDuplicateRows([...r, ...clean], (x) => ({ plate: x.primary, at: x.checked_at, owner: x.agent_id, location: x.maps_link }))); loadedRef.current += got.length; }
      setHasMore(got.length === PAGE);
    } finally { loadingRef.current = false; setLoading(false); }
  }, []);

  useEffect(() => {
    (async () => {
      const { userId, signedOut } = await currentSession();   // مش getUser: فشل الشبكة ≠ خروج
      if (!userId) { if (signedOut) router.replace("/login"); return; }
      setMeId(userId);
      const { data: me } = await supabase.from("profiles").select("team, role").eq("id", userId).single();
      const t = (me as { team?: string | null } | null)?.team ?? null;
      setViewer({ id: userId, role: (me as { role?: string | null } | null)?.role ?? null, team: t });
      if (!t) { setReady("no-team"); return; }
      setTeam(t); teamRef.current = t;
      // أعضاء المجموعة عبر دالة security definer — قراءة profiles مباشرة بترجّع
      // المندوب نفسه بس (RLS)، فالمشاركة ماكانتش بتحصل.
      // 👥 + اللي مشيوا وليهم شغل فيها (لفلتر «سجلات فلان») — الدالة لسه ماتشغّلتش ⇒ الأعضاء زي الأول.
      const ra = await supabase.rpc("my_team_record_authors");
      const list = !ra.error && ra.data
        ? (ra.data as { id: string; username: string | null; is_member: boolean }[])
        : (((await supabase.rpc("my_team_members")).data ?? []) as { id: string; username: string }[]).map((m) => ({ ...m, is_member: true }));
      const members = list.filter((m) => m.is_member);
      memberIdsRef.current = members.map((m) => m.id);
      scopeIdsRef.current = list.map((m) => m.id);
      setMemberCount(members.length);
      setAuthors(list);
      try {
        // «*» — 👥👥 عشان co_leader_ids ييجي (المسئول التاني بياخد فلتر «سجلات فلان» زي الأساسي).
        const { data: gs } = await supabase.from("group_settings").select("*").eq("team", t).maybeSingle();
        setIsLeader(isGroupLeader(gs as LeaderFields | null, userId));
      } catch { /* مش مسئول */ }
      setNames(Object.fromEntries(list.map((m) => [m.id, m.username ?? ""])));
      setReady("ok");
      void load(true);
    })();
  }, [router, load]);

  /** تعديل سجل — سجلاتي أنا بس. RLS بيرفض أي صف لحد تاني، فده حارس تاني مش الوحيد. */
  async function saveRow(r: Row, patch: { plate?: string; type?: string; notes?: string }) {
    if (r.agent_id !== meId || sourceRef.current === "chassis") return;
    const extra = { ...r.extra };
    if (patch.type !== undefined) extra[TYPE_KEY] = patch.type;
    if (patch.notes !== undefined) extra[NOTES_KEY] = patch.notes;
    const upd: Record<string, unknown> = { extra };
    if (patch.plate !== undefined) upd.plate = patch.plate;
    const { error } = await supabase.from("field_checks").update(upd).eq("id", r.id);
    if (error) { setErr("تعذّر حفظ التعديل: " + error.message); return; }
    setErr(null);
    setRows((list) => list.map((x) => (x.id === r.id ? { ...x, extra, primary: patch.plate ?? x.primary } : x)));
  }

  /**
   * مسح سجل من المجموعة — سجلاتي أنا، أو أي سجل لو أنا أدمن في المجموعة.
   * السيرفر هو اللي بيقرّر فعلاً (RLS)؛ لو رفض بنقول للمستخدم بدل ما نبلعها.
   */
  async function deleteRow(r: Row) {
    if (!canDeleteGroupRecord(viewer, r.agent_id, memberIdsRef.current)) return;
    const who = names[r.agent_id] ?? "";
    if (!window.confirm(`متأكد تمسح «${r.primary}»${who ? ` (سجّلها ${who})` : ""}؟ المسح نهائي.`)) return;
    setBusyDel(r.id);
    try {
      const isCh = sourceRef.current === "chassis";
      const { error } = await supabase
        .from(isCh ? "chassis_records" : "field_checks")
        .delete()
        .eq(isCh ? "local_id" : "id", r.id);
      if (error) { setErr("تعذّر المسح: " + error.message); return; }
      setErr(null);
      setRows((list) => list.filter((x) => x.id !== r.id));
      setTotal((t) => (t != null && t > 0 ? t - 1 : t));
    } finally { setBusyDel(null); }
  }

  function runSearch() { genRef.current++; searchRef.current = search; setRows([]); setTotal(null); setHasMore(true); setErr(null); loadedRef.current = 0; void load(true); }
  function chooseAuthor(id: string) {
    setAuthor(id); authorRef.current = id;
    genRef.current++; setRows([]); setTotal(null); setHasMore(true); setErr(null); loadedRef.current = 0; void load(true);
  }

  /** 👥 سجلات المندوب المختار في المجموعة دي كلها — إكسيل (على دفعات ١٠٠٠ عشان حد Supabase). */
  async function exportAuthor() {
    if (!authorRef.current || exporting) return;
    setExporting(true);
    try {
      const isCh = sourceRef.current === "chassis";
      const all: Record<string, unknown>[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from(isCh ? "chassis_records" : "field_checks")
          .select("*")
          .or(teamScopeFilter(teamRef.current, scopeIdsRef.current.length ? scopeIdsRef.current : memberIdsRef.current))
          .eq("agent_id", authorRef.current)
          .order("checked_at", { ascending: true })
          .range(from, from + 999);
        if (error) { setErr("تعذّر التحميل: " + error.message); return; }
        all.push(...((data ?? []) as Record<string, unknown>[]));
        if (!data || data.length < 1000) break;
      }
      const who = names[authorRef.current] || "مندوب";
      const rowsOut = all.map((r) => ({
        [isCh ? "رقم الشاص" : "رقم اللوحة"]: String(r[isCh ? "chassis" : "plate"] ?? ""),
        ...((r.extra as Record<string, string>) ?? {}),
        "الطريقة": String(r[isCh ? "vehicle_type" : "method"] ?? ""),
        "GPS": String(r.maps_link ?? ""),
        "التاريخ": fmtDate(String(r.checked_at ?? "")),
        "المندوب": who,
      }));
      const name = `سجلات ${who} - ${teamRef.current}.xlsx`;
      await shareExcelBlob(buildExcelBlob(rowsOut, `سجلات ${who}`), name, name);
    } catch { /* المندوب لغى المشاركة */ }
    finally { setExporting(false); }
  }
  function switchSource(s: Source) {
    if (s === source) return;
    genRef.current++;
    setSource(s); sourceRef.current = s;
    setRows([]); setTotal(null); setHasMore(true); setErr(null); loadedRef.current = 0; setSearch(""); searchRef.current = "";
    void load(true);
  }

  // عمود الحذف بيبان للأدمن اللي في مجموعة، أو لأي حد عنده سجل هو مسجّله.
  const canDelete = viewer.role === "admin" && !!viewer.team;

  const content = (
    <>
        {!embedded && (
        <div className="flex items-center justify-between gap-2">
          <button onClick={() => router.back()}
            className="flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-muted transition hover:text-ink">
            <ChevronLeft size={15} /> رجوع
          </button>
          <div className="text-center">
            <h1 className="flex items-center justify-center gap-1.5 text-lg font-bold text-ink"><Users size={18} /> سجلات المجموعة</h1>
            {ready === "ok" && <p className="text-[11px] text-muted">مجموعة «{team}» — {memberCount} مندوب</p>}
          </div>
          <span className="w-[52px]" />
        </div>
        )}
        {embedded && ready === "ok" && (
          <p className="text-center text-[11px] text-muted">مجموعة «{team}» — {memberCount} مندوب</p>
        )}

        {ready === "no-team" && (
          <p className="rounded-xl border border-border bg-surface px-3 py-8 text-center text-sm text-muted">
            إنت مش في مجموعة. تواصل مع الإدارة عشان يضيفوك.
          </p>
        )}

        {ready === "ok" && (
          <>
            {/* لوحات / شاص */}
            <div className="flex gap-1.5">
              {([["plates", "لوحات"], ["chassis", "شاص"]] as [Source, string][]).map(([k, label]) => (
                <button key={k} onClick={() => switchSource(k)}
                  className={`flex-1 rounded-full border px-3 py-1.5 text-xs transition ${source === k ? "border-primary bg-primary/15 font-bold text-primary" : "border-border text-muted"}`}>
                  {label}
                </button>
              ))}
            </div>

            {/* 👥 «سجلات فلان» — كل اللي ليهم شغل في المجموعة (حتى اللي مشيوا) + تحميل سجلاته إكسيل */}
            {authors.length > 1 && (isLeader || viewer.role === "admin") && (
              <div className="flex items-center gap-1.5">
                <select value={author} onChange={(e) => chooseAuthor(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-border bg-surface-2 px-2 py-2 text-xs text-ink">
                  <option value="">كل المجموعة</option>
                  {authors.map((a) => <option key={a.id} value={a.id}>سجلات {authorLabel(a)}</option>)}
                </select>
                {author && (
                  <button onClick={() => void exportAuthor()} disabled={exporting}
                    className="flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600/15 px-3 py-2 text-xs font-bold text-emerald-600 disabled:opacity-50">
                    <FileSpreadsheet size={14} /> {exporting ? "جارٍ…" : "إكسيل"}
                  </button>
                )}
              </div>
            )}

            {/* العدد الإجمالي */}
            <div className="rounded-2xl border border-primary/40 bg-primary/10 p-3 text-center">
              <p className="text-3xl font-black text-primary">{total != null ? total.toLocaleString("ar-EG") : "…"}</p>
              <p className="text-[11px] text-muted">إجمالي {source === "chassis" ? "شاص" : "لوحات"} المجموعة{searchRef.current ? " (نتيجة البحث)" : ""}</p>
            </div>

            {/* بحث */}
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") runSearch(); }}
                  placeholder={source === "chassis" ? "ابحث برقم الشاص..." : "ابحث بلوحة..."} dir="rtl"
                  className="w-full rounded-lg border border-border bg-surface-2 py-2.5 pr-9 pl-4 text-sm text-ink placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-primary" />
              </div>
              <button onClick={runSearch} className="shrink-0 rounded-lg bg-primary px-4 py-2.5 text-xs font-bold text-night">بحث</button>
            </div>

            {err && (
              <div className="flex items-center gap-2 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2.5 text-xs text-danger">
                <AlertCircle size={15} className="shrink-0" /> {err}
              </div>
            )}

            {/* تكبير/تصغير زي شيت السجلات */}
            <div className="flex w-fit items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2">
              <button onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.15).toFixed(2)))} className="text-muted hover:text-ink"><ZoomOut size={15} /></button>
              <span className="text-[11px] font-bold text-muted">{Math.round(zoom * 100)}%</span>
              <button onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.15).toFixed(2)))} className="text-muted hover:text-ink"><ZoomIn size={15} /></button>
            </div>

            {/* الجدول — نفس شكل شيت السجلات بالظبط */}
            <div className="overflow-auto rounded-xl border border-border" style={{ maxHeight: "55vh" }}>
              <div style={{ fontSize: `${zoom * 12}px`, minWidth: "max-content" }}>
                <table className="w-full border-collapse" style={{ direction: "rtl" }}>
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-surface-2 text-muted">
                      <th className="whitespace-nowrap border-b border-l border-border px-3 py-2 text-right font-bold">{source === "chassis" ? "رقم الشاص" : "رقم اللوحة"}</th>
                      <th className="whitespace-nowrap border-b border-l border-border px-3 py-2 text-right font-bold">النوع</th>
                      <th className="whitespace-nowrap border-b border-l border-border px-3 py-2 text-right font-bold">ملاحظات</th>
                      <th className="whitespace-nowrap border-b border-l border-border px-3 py-2 text-right font-bold">الحي-الشارع</th>
                      <th className="whitespace-nowrap border-b border-l border-border px-3 py-2 text-right font-bold">المندوب</th>
                      <th className="whitespace-nowrap border-b border-l border-border px-3 py-2 text-right font-bold">الحالة</th>
                      <th className="whitespace-nowrap border-b border-l border-border px-3 py-2 text-right font-bold" data-loc>GPS</th>
                      <th className="whitespace-nowrap border-b border-border px-3 py-2 text-right font-bold">التاريخ</th>
                      {canDelete && <th className="whitespace-nowrap border-b border-border px-3 py-2 text-center font-bold">حذف</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => {
                      const mine = r.agent_id === meId && source !== "chassis";
                      return (
                        <tr key={r.id} className={`border-b border-border ${i % 2 === 0 ? "bg-surface" : "bg-surface-2/40"}`}>
                          <td className="whitespace-nowrap border-l border-border px-3 py-2 font-bold text-brand">
                            {editId === r.id ? (
                              <span className="inline-flex items-center gap-1">
                                <input dir="rtl" autoFocus value={editVal}
                                  onChange={(e) => setEditVal(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") { void saveRow(r, { plate: editVal.trim() }); setEditId(null); }
                                    if (e.key === "Escape") setEditId(null);
                                  }}
                                  className="w-24 rounded border border-primary bg-surface-2 px-2 py-1 text-center text-ink outline-none" />
                                <button onClick={() => { void saveRow(r, { plate: editVal.trim() }); setEditId(null); }} className="text-brand" title="حفظ"><Check size={14} /></button>
                                <button onClick={() => setEditId(null)} className="text-muted" title="إلغاء"><X size={14} /></button>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5" dir={source === "chassis" ? "ltr" : "rtl"}>
                                {r.primary}
                                {mine && (
                                  <button onClick={() => { setEditId(r.id); setEditVal(r.primary); }}
                                    className="text-muted transition hover:text-primary" title="تعديل اللوحة"><Pencil size={12} /></button>
                                )}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap border-l border-border px-3 py-2 text-ink">
                            {mine
                              ? <VehicleTypeSelect value={r.extra[TYPE_KEY] ?? ""} onChange={(code) => void saveRow(r, { type: code })} />
                              : <span>{r.extra[TYPE_KEY] || (source === "chassis" ? (r.sub ?? "—") : "—")}</span>}
                          </td>
                          <td className="min-w-[120px] border-l border-border px-3 py-2 text-ink">
                            <EditableTextCell disabled={!mine} value={r.extra[NOTES_KEY] ?? ""} placeholder="ملاحظة…"
                              onSave={(v) => void saveRow(r, { notes: v })} />
                          </td>
                          <td className="whitespace-nowrap border-l border-border px-3 py-2 text-muted">{areaOf(r.extra) || "—"}</td>
                          <td className="whitespace-nowrap border-l border-border px-3 py-2 text-ink">
                            {names[r.agent_id] ?? "—"}
                            {mine && <span className="mr-1 rounded-full bg-primary/15 px-1.5 py-0.5 text-[0.75em] font-bold text-primary">أنا</span>}
                          </td>
                          <td className="whitespace-nowrap border-l border-border px-3 py-2">
                            {r.sub ? <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[0.8em] font-bold text-brand">{r.sub}</span> : <span className="text-muted">—</span>}
                          </td>
                          <td data-loc className="border-l border-border px-3 py-2">
                            {r.maps_link
                              ? <a href={r.maps_link} target="_blank" rel="noopener noreferrer" className="flex items-center gap-0.5 whitespace-nowrap text-primary underline"><MapPin size={10} /> خريطة</a>
                              : <span className="text-muted">—</span>}
                          </td>
                          <td className="whitespace-nowrap border-border px-3 py-2 text-muted">{fmtDate(r.checked_at)}</td>
                          {canDelete && (
                            <td className="border-border px-3 py-2 text-center">
                              {canDeleteGroupRecord(viewer, r.agent_id, memberIdsRef.current) ? (
                                <button onClick={() => void deleteRow(r)} disabled={busyDel === r.id} title="حذف السجل"
                                  className="rounded-lg border border-danger/40 bg-danger/10 p-1.5 text-danger transition hover:bg-danger/20 disabled:opacity-40">
                                  <Trash2 size={13} />
                                </button>
                              ) : <span className="text-muted">—</span>}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                    {rows.length === 0 && !loading && (
                      <tr><td colSpan={canDelete ? 9 : 8} className="py-8 text-center text-sm text-muted">مفيش سجلات{searchRef.current ? " للبحث ده" : ""}.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {loading && <p className="py-3 text-center text-sm text-muted">جارٍ التحميل...</p>}
            {!loading && hasMore && rows.length > 0 && (
              <button onClick={() => void load(false)}
                className="rounded-xl border border-border bg-surface py-2.5 text-sm font-bold text-primary transition hover:bg-surface-2">
                تحميل المزيد
              </button>
            )}
          </>
        )}
    </>
  );

  if (embedded) return <div className="flex flex-col gap-3">{content}</div>;
  return (
    <main className="min-h-screen bg-night pb-10">
      <div className="mx-auto flex max-w-2xl flex-col gap-3 px-4 py-5">{content}</div>
    </main>
  );
}
