"use client";

/**
 * 📤 كارت «مشاركة التشييك» تحت صفحة التشييك (المالك ١٩ ديسمبر ٢٠٢٦) — لمحمد عفيفي (والسوبر أدمن بيتابع بس).
 *  · «👥 اختار مين يوصله التشييك»: كل المشتركين ببحث + تحديد الكل/إلغاء الكل ⇒ حفظ ⇒ ينزل عندهم على طول.
 *  · ✓/✗ قدام كل اسم في القايمة (المالك: «اللي ظاهر عندة يبقي قدامه علامه صح واللي مش ظاهر علامه خطأ») + السبب.
 *  · زرار السهمين يظهر/يخفي القايمة (المالك: «علشان لما يختار كذا مندوب والقايمه تكبر هتبقي ماليه للشاشه … ف يقدر يخفيها
 *    بعد ما يشوف اللي عايز يشوفه») — والاختيار بيفضل محفوظ.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, RefreshCw, Search, Users, XCircle } from "lucide-react";
import {
  fetchAppCheckReport, fetchCheckSharePeople, getAppCheckState, setCheckShareRecipients, subscribeAppCheck,
  type AppCheckReport, type CheckSharePerson,
} from "@/lib/appCheck";

/** القايمة مفتوحة ولا مقفولة (بيفضل زي ما سابها) */
const LIST_OPEN_KEY = "ph:checkShare:listOpen";

const fmt = (iso: string | null | undefined): string => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ar-EG", { day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" });
};

export default function AppCheckReportCard() {
  const s = useSyncExternalStore(subscribeAppCheck, getAppCheckState, getAppCheckState);
  const [rep, setRep] = useState<AppCheckReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [listOpen, setListOpen] = useState<boolean>(() => {
    try { return localStorage.getItem(LIST_OPEN_KEY) !== "0"; } catch { return true; }
  });
  const [picking, setPicking] = useState(false);
  const [people, setPeople] = useState<CheckSharePerson[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set());
  const [q, setQ] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const r = await fetchAppCheckReport();
    setRep(r);
    setFailed(!r);
    setLoading(false);
  }, []);

  // بيتحمّل أول ما الكارت يظهر، وبعد كل رفع
  useEffect(() => { if (s.reporter) void load(); }, [s.reporter, s.lastPublish, load]);

  const toggleList = () =>
    setListOpen((o) => {
      const n = !o;
      try { localStorage.setItem(LIST_OPEN_KEY, n ? "1" : "0"); } catch { /* تخزين مقفول */ }
      return n;
    });

  const openPicker = async () => {
    setPicking(true);
    setMsg(null);
    setQ("");
    setChosen(new Set(rep?.set?.recipients ?? []));
    if (!people) {
      const p = await fetchCheckSharePeople();
      setPeople(p ?? []);
      if (!p) setMsg("❌ مش قادر أجيب أسماء المشتركين — جرّب تاني");
    }
  };

  const save = async () => {
    setSaving(true);
    const r = await setCheckShareRecipients(Array.from(chosen));
    setSaving(false);
    if (r.ok) {
      setPicking(false);
      setMsg(`✅ اتحفظ — التشييك هينزل عند ${r.count} شخص كأنهم رافعينه`);
      await load();
    } else {
      setMsg(`❌ ماتحفظش: ${r.error}`);
    }
  };

  // عفيفي (والسوبر أدمن بيتابع بس)
  if (!s.reporter) return null;

  const items = rep?.rows ?? [];
  const okN = items.filter((x) => x.ok).length;
  const badN = items.length - okN;
  const term = q.trim();
  const shown = (people ?? []).filter((p) => !term || (p.username ?? "").includes(term) || (p.team ?? "").includes(term));
  const flip = (id: string) =>
    setChosen((cur) => {
      const n = new Set(cur);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <section dir="rtl" className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-ink">📤 مشاركة التشييك{s.publisher ? "" : " — محمد عفيفي"}</h3>
        <button type="button" onClick={() => void load()} disabled={loading}
          className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-primary disabled:opacity-50" aria-label="تحديث">
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> تحديث
        </button>
      </div>

      {failed && <p className="text-[11px] font-bold text-danger">مش قادر أجيب الحالة — اتأكد إن ملف check-share.sql اتشغّل، وجرّب «تحديث».</p>}

      {rep && (
        <div className="text-[11px] text-muted">
          {rep.set && rep.set.files.length ? (
            <>
              <span className="font-bold text-ink">آخر رفع: {fmt(rep.set.updatedAt)}</span>
              {" · "}
              {rep.set.files.map((f) => `${f.fileName}${f.plates ? ` (${f.plates.toLocaleString("ar-EG")} لوحة)` : ""}`).join(" · ")}
            </>
          ) : s.publisher ? "لسه مارفعتش ملف تشييك — ارفعه فوق وهيتبعت للي اخترتهم." : "لسه مفيش ملف مرفوع."}
        </div>
      )}

      {/* ✓/✗ — وزرار السهمين يظهر/يخفي القايمة */}
      {rep && (
        <button
          type="button"
          onClick={toggleList}
          aria-expanded={listOpen}
          className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2 text-[12px] font-bold text-ink"
        >
          <span>
            {items.length ? (
              <>
                <span className="text-primary">✓ {okN}</span>
                {" · "}
                <span className="text-danger">✗ {badN}</span>
                {" · "}
                {items.length} شخص
              </>
            ) : s.publisher ? "لسه مااخترتش حد" : "مفيش حد في القايمة"}
          </span>
          {items.length > 0 && (
            <span className="flex items-center gap-1 text-[11px] text-primary">
              {listOpen ? "اخفي القايمة" : "اظهر القايمة"}
              {listOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </span>
          )}
        </button>
      )}

      {rep && listOpen && items.length > 0 && (
        <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto text-[11px]">
          {items.map((x) => (
            <li key={x.row.agent_id} className="flex items-start gap-2 rounded-lg bg-surface-2 px-2 py-1.5">
              {x.ok
                ? <CheckCircle2 size={16} className="mt-px shrink-0 text-primary" aria-label="نزل عنده" />
                : <XCircle size={16} className="mt-px shrink-0 text-danger" aria-label="مش عنده" />}
              <span className="min-w-0">
                <span className="font-bold text-ink">{x.row.username || "—"}</span>
                {!x.ok && x.reason && <span className="block text-muted">{x.reason}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* 👥 الاختيار — لعفيفي بس */}
      {s.publisher && (
        picking ? (
          <div className="flex flex-col gap-2 rounded-xl border border-border p-2">
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-muted" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="دوّر بالاسم أو المجموعة"
                className="w-full rounded-lg border border-border bg-surface-2 py-1.5 pl-2 pr-7 text-[12px] text-ink outline-none"
              />
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-ink">اخترت {chosen.size}</span>
              <span className="flex gap-3">
                <button type="button" className="font-bold text-primary"
                  onClick={() => setChosen((cur) => new Set([...cur, ...shown.map((p) => p.id)]))}>
                  تحديد الكل
                </button>
                <button type="button" className="font-bold text-danger"
                  onClick={() => setChosen((cur) => { const n = new Set(cur); for (const p of shown) n.delete(p.id); return n; })}>
                  إلغاء الكل
                </button>
              </span>
            </div>
            <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto text-[12px]">
              {people === null && <li className="text-muted">بيحمّل الأسماء…</li>}
              {people !== null && shown.length === 0 && <li className="text-muted">مفيش أسماء.</li>}
              {shown.map((p) => (
                <li key={p.id}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-surface-2 px-2 py-1.5">
                    <input type="checkbox" className="h-4 w-4 shrink-0" checked={chosen.has(p.id)} onChange={() => flip(p.id)} />
                    <span className="font-bold text-ink">{p.username || "—"}</span>
                    {p.team && <span className="text-[11px] text-muted">· {p.team}</span>}
                  </label>
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <button type="button" onClick={() => void save()} disabled={saving}
                className="flex-1 rounded-xl bg-primary px-3 py-2 text-[12px] font-bold text-white disabled:opacity-50">
                {saving ? "بيحفظ…" : `حفظ (${chosen.size})`}
              </button>
              <button type="button" onClick={() => setPicking(false)} disabled={saving}
                className="rounded-xl bg-surface-2 px-3 py-2 text-[12px] font-bold text-ink">
                إلغاء
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => void openPicker()}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-primary/10 px-3 py-2 text-[12px] font-bold text-primary">
            <Users size={15} /> اختار مين يوصله التشييك
          </button>
        )
      )}

      {msg && <p className="text-[11px] font-bold text-ink">{msg}</p>}
    </section>
  );
}
