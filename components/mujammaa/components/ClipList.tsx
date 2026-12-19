/**
 * 🎙️ مقاطع المجمّع — تحت بعض، وقدام كل مقطع «تفريغ» (طلب المالك ٣ أكتوبر ٢٠٢٦)
 *
 * «لما المندوب يسجل كذا مقطع تظهر المقاطع دي تحت بعض وكل مقطع يبقي قدامه
 * كلمه تفريغ ولما يدوس عليها يتفرغ المقطع اللي داس عليه».
 *
 *  · المقاطع محفوظة على الجهاز (`clipStore`) — بتفضل بعد التحديث والخروج
 *    والتنقّل وبدء تسجيل جديد.
 *  · «امسح» بيسأل الأول، وبيحذّر لو المقطع لسه ماتفرّغش — مافيش حاجة
 *    بتتمسح غير بإيد المندوب.
 *  · المقطع اللي خلص بيعرض لوحاته وموقع كل لوحة (أو «من غير موقع دقيق»).
 *  · 📚 (١٩ ديسمبر ٢٠٢٦) مربع تحديد جنب كل مقطع + ٣ زراير تحت المربع: «تفريغ كل المقاطع» · «مسح كل المقاطع» (بتأكيد)
 *    · «مشاركة الكل» — على المحدد لو فيه، وإلا على الكل، ودايماً مقطع ١ الأول (`lib/clipBulk.ts`). وكل مقطع بتاريخه
 *    ووقت تسجيله (حتى لو النهارده).
 */
import { useState } from "react";
import { ChevronDown, ChevronUp, Loader2, MapPin, Play, Share2, Square, Trash2, Wand2 } from "lucide-react";
import { bulkDeletableIds, bulkDeleteWarning, bulkTargets, bulkTranscribeIds } from "../lib/clipBulk";
import {
  MEM_ONLY_WARNING,
  canPlay,
  clipDurationSec,
  clipForRow,
  clipStatusText,
  deleteWarning,
  formatBytes,
  replaceTableWarning,
  transcribeAction,
  type StoredClip,
} from "../lib/clipStore";
import { pinLink } from "../lib/gps";
import { NO_PRECISE_PIN, PIN_MAX_ACCURACY_M, neighborPinOf } from "../lib/platePin";

export interface ClipListProps {
  clips: StoredClip[];
  /** المقطع اللي بيتسجّل دلوقتي — مدته الحيّة من العدّاد */
  recordingId: string | null;
  recordingSeconds: number;
  /** false = IndexedDB مش شغّالة ⇒ المقاطع للجلسة دي بس */
  persistent: boolean;
  storageWarn: string | null;
  /** عدد اللوحات في الجدول دلوقتي — «اعرض لوحاته» بيسأل الأول لو فيه */
  tableRows: number;
  playing: { id: string; url: string } | null;
  onTranscribe: (id: string) => void;
  onPlay: (id: string) => void;
  /** 🎧 «مشاركة» صوت المقطع على واتساب (١١ ديسمبر ٢٠٢٦) — من غيره الزرار مابيظهرش */
  onShare?: (id: string) => void;
  /** المقطع اللي بيتجهّز للمشاركة دلوقتي */
  sharingId?: string | null;
  onShow: (id: string) => void;
  onDelete: (id: string) => void;
  /** 📋 «اتصدّر للسجلات» / «لسه ماتصدّرتش» تحت كل مقطع خلص (لما التصدير للسجلات شغّال) */
  showExportState?: boolean;
  /** false = المندوب: من غير أرقام التشخيص (قراءات الموقع · التقارير) — للسوبر أدمن بس */
  advanced?: boolean;
  /** فيه تفريغ شغّال (أو مستني في طابور السيرفر) ⇒ «اعرض لوحاته» بيستنى يخلص */
  transcribing?: boolean;
  /** 📚 «تفريغ كل المقاطع» / «تفريغ المحدد» — المعرّفات بالترتيب (مقطع ١ الأول) */
  onTranscribeMany?: (ids: string[]) => void;
  /** 📚 «مسح كل المقاطع» / «مسح المحدد» — بعد «أيوه امسح الكل» بس */
  onDeleteMany?: (ids: string[]) => void;
  /** 📚 «مشاركة الكل» / «مشاركة المحدد» — من غيره الزرار مابيظهرش */
  onShareMany?: (ids: string[]) => void;
  /** «مشاركة الكل» بتتجهّز دلوقتي */
  sharingMany?: boolean;
}

const mmss = (s: number) => {
  const t = Math.max(0, Math.round(s));
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

const timeOf = (epoch: number) =>
  new Date(epoch).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });

const dayOf = (epoch: number) => new Date(epoch).toLocaleDateString("ar-EG", { day: "numeric", month: "short" });

export default function ClipList({
  clips,
  recordingId,
  recordingSeconds,
  persistent,
  storageWarn,
  tableRows,
  playing,
  onTranscribe,
  onPlay,
  onShare,
  sharingId = null,
  onShow,
  onDelete,
  showExportState = false,
  advanced = true,
  transcribing = false,
  onTranscribeMany,
  onDeleteMany,
  onShareMany,
  sharingMany = false,
}: ClipListProps) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  /** «اعرض لوحاته» مستني تأكيد (الجدول فيه لوحات هتتبدّل) */
  const [showAskId, setShowAskId] = useState<string | null>(null);
  /** 📚 المقاطع المحددة — الزراير اللي تحت بتشتغل عليها (فاضي = الكل) */
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [confirmMany, setConfirmMany] = useState(false);

  if (clips.length === 0 && persistent && !storageWarn) return null;

  const targets = bulkTargets(clips, selected, recordingId);
  const picked = clips.some((c) => selected.has(c.id) && c.id !== recordingId && c.status !== "recording");
  const selectable = clips.filter((c) => c.id !== recordingId && c.status !== "recording");
  const toTranscribe = bulkTranscribeIds(targets);
  const deletable = bulkDeletableIds(targets);
  const shareable = targets.filter((c) => canPlay(c));
  const toggle = (id: string) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const n = targets.length;

  return (
    <div className="card">
      <div className="card-title justify-between">
        <span className="flex items-center gap-2">
          🎙️ المقاطع
          <span className="chip bg-white/10 text-slate-300">{clips.length}</span>
        </span>
        <span className="text-[11px] font-normal text-slate-500">
          {clips.filter((c) => c.status === "done").length} اتفرّغ ·{" "}
          {clips.filter((c) => c.status === "ready" || c.status === "interrupted").length} مستني تفريغ
        </span>
      </div>

      {!persistent && (
        <p className="mb-2 rounded-lg bg-amber-500/15 p-2 text-[11px] leading-relaxed text-amber-100">
          ⚠️ المتصفح مش سامح بالحفظ على الجهاز — المقاطع هتفضل لحد ما الصفحة تتقفل بس.
          فرّغها قبل ما تقفل.
        </p>
      )}
      {storageWarn && (
        <p className="mb-2 rounded-lg bg-amber-500/15 p-2 text-[11px] leading-relaxed text-amber-100">
          ⚠️ {storageWarn}
        </p>
      )}

      <ul className="grid gap-2">
        {clips.map((raw) => {
          // «بيسجّل» بس لو هو التسجيل الشغّال فعلاً — غير كده «اتقطع» بزراير شغّالة
          const { isRec, clip: c } = clipForRow(raw, recordingId);
          const dur = isRec ? recordingSeconds : clipDurationSec(c);
          const action = transcribeAction(c);
          const isPlaying = playing?.id === c.id;
          const open = openId === c.id && !!c.result;
          const askShow = showAskId === c.id ? replaceTableWarning(tableRows) : null;
          return (
            <li
              key={c.id}
              className={`rounded-xl border p-2.5 text-xs ${
                c.memOnly ? "border-amber-400/50 bg-amber-500/10" : "border-white/10 bg-black/25"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5 text-slate-200">
                  {/* 📚 تحديد المقطع — الزراير اللي تحت المربع بتشتغل على المحدد */}
                  {!isRec && (onTranscribeMany || onDeleteMany || onShareMany) && (
                    <input
                      type="checkbox"
                      className="h-4 w-4 shrink-0 accent-sky-400"
                      checked={selected.has(c.id)}
                      onChange={() => toggle(c.id)}
                      aria-label={`حدّد ${c.label}`}
                    />
                  )}
                  <span className="min-w-0">
                  <strong>{c.label}</strong>
                  <span className="ltr-nums text-slate-400">
                    {" · "}
                    {/* 📅 تاريخ ووقت التسجيل دايماً (المالك ١٩ ديسمبر) */}
                    {dayOf(c.startEpoch)} {timeOf(c.startEpoch)} · {mmss(dur)}
                    {isRec
                      ? c.memOnly
                        ? " · ⚠️ في الذاكرة بس"
                        : " · 💾 بيتحفظ أول بأول"
                      : c.memOnly
                        ? " · في الذاكرة"
                        : ` · ${formatBytes(c.bytes)}`}
                    {advanced && !isRec && c.source === "record" && (
                      <span title={`قراءات موقع دقتها ${PIN_MAX_ACCURACY_M}م أو أحسن`}>
                        {" · 📍 "}
                        {(c.rawFixes || []).filter((f) => f.acc <= PIN_MAX_ACCURACY_M).length} قراءة دقيقة
                      </span>
                    )}
                  </span>
                  </span>
                </span>
                <span className="text-[11px] text-slate-300">
                  {isRec ? "🔴 بيسجّل…" : clipStatusText({ ...c, memOnly: false })}
                </span>
              </div>

              {/* 🔴 صوته في الذاكرة بس — المساحة مليانة (عيب ١) */}
              {c.memOnly && (
                <p className="mt-1.5 rounded-lg bg-amber-500/20 p-2 text-[11px] font-semibold leading-relaxed text-amber-100">
                  ⚠️ {MEM_ONLY_WARNING}
                </p>
              )}

              {!isRec && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <button
                    className="btn-primary btn-sm"
                    disabled={!action.enabled}
                    onClick={() => onTranscribe(c.id)}
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    {action.label}
                  </button>
                  {/* 🔴 (عيب ٧) صوت في الذاكرة بس (٠ بايت على الجهاز) بيتسمع برضه */}
                  <button className="btn-ghost btn-sm" onClick={() => onPlay(c.id)} disabled={!canPlay(c)}>
                    {isPlaying ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {isPlaying ? "اقفل" : "اسمع"}
                  </button>
                  {/* 🎧 ملف الصوت على واتساب زي تسجيل الموبايل — حد يراجع ورا البرنامج */}
                  {onShare && (
                    <button
                      className="btn-ghost btn-sm text-emerald-300"
                      onClick={() => onShare(c.id)}
                      disabled={!canPlay(c) || sharingId === c.id}
                    >
                      {sharingId === c.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Share2 className="h-3.5 w-3.5" />}
                      مشاركة
                    </button>
                  )}
                  {c.result && (
                    <>
                      <button
                        className="btn-ghost btn-sm text-sky-300"
                        onClick={() => {
                          // الجدول فيه لوحات ⇒ سؤال الأول (التعديلات اليدوية هتضيع)
                          if (replaceTableWarning(tableRows)) setShowAskId(c.id);
                          else onShow(c.id);
                        }}
                      >
                        اعرض لوحاته في الجدول
                      </button>
                      <button
                        className="btn-ghost btn-sm"
                        onClick={() => setOpenId((cur) => (cur === c.id ? null : c.id))}
                      >
                        {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        اللوحات والموقع
                      </button>
                    </>
                  )}
                  {confirmId === c.id ? (
                    <>
                      <button
                        className="btn-danger btn-sm"
                        disabled={c.status === "queued" || c.status === "working"}
                        onClick={() => {
                          setConfirmId(null);
                          onDelete(c.id);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        أيوه امسح
                      </button>
                      <button className="btn-ghost btn-sm" onClick={() => setConfirmId(null)}>
                        رجوع
                      </button>
                    </>
                  ) : (
                    <button
                      className="btn-ghost btn-sm text-red-300"
                      disabled={c.status === "queued" || c.status === "working"}
                      onClick={() => setConfirmId(c.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      امسح
                    </button>
                  )}
                </div>
              )}

              {confirmId === c.id && (
                <p className="mt-1.5 rounded-lg bg-red-500/10 p-2 text-[11px] leading-relaxed text-red-100">
                  {deleteWarning(c)}
                </p>
              )}

              {askShow && (
                <div className="mt-1.5 rounded-lg bg-sky-500/10 p-2 text-[11px] leading-relaxed text-sky-100">
                  <p>{askShow}</p>
                  <div className="mt-1.5 flex gap-1.5">
                    <button
                      className="btn-primary btn-sm"
                      onClick={() => {
                        setShowAskId(null);
                        onShow(c.id);
                      }}
                    >
                      أيوه اعرضها
                    </button>
                    <button className="btn-ghost btn-sm" onClick={() => setShowAskId(null)}>
                      رجوع
                    </button>
                  </div>
                </div>
              )}

              {isPlaying && playing && <audio src={playing.url} controls autoPlay className="mt-2 w-full" />}

              {/*
                📋 اللوحات اللي لسه ماتصدّرتش بتفضل في مقطعها (بتعديلاتها) — التسجيل الجديد بيفضّي
                الجدول، فلازم المندوب يشوف إن فيه لوحات مستنياه يصدّرها.
              */}
              {showExportState && !isRec && c.status === "done" && c.result && (
                c.result.entries.length > 0 ? (
                  <p className="mt-1.5 rounded-lg bg-amber-500/15 p-2 text-[11px] font-semibold leading-relaxed text-amber-100">
                    ⚠️ {c.result.entries.length} لوحة لسه ماتصدّرتش للسجلات — «اعرض لوحاته في الجدول» وبعدين «تصدير للسجلات»
                    {transcribing ? " (بعد ما التفريغ اللي شغّال يخلص)." : "."}
                  </p>
                ) : c.result.exportedAt ? (
                  <p className="mt-1 text-[11px] text-emerald-300">
                    ✅ اتصدّر للسجلات{c.result.exportedCount ? ` (${c.result.exportedCount} لوحة)` : ""}
                  </p>
                ) : null
              )}

              {c.result?.tookSec ? (
                <p className="mt-1 text-[10px] text-slate-500">
                  التفريغ خد {c.result.tookSec.toFixed(1)}ث
                  {advanced && c.result.reportId ? " · 📊 تقريره محفوظ تحت في «التقارير»" : ""}
                </p>
              ) : null}

              {open && c.result && (
                <ul className="mt-2 grid gap-1">
                  {c.result.entries.length === 0 && (
                    <li className="text-[11px] text-slate-500">مافيش لوحات طلعت من المقطع ده.</li>
                  )}
                  {c.result.entries.map((e, i) => {
                    const link = pinLink(e.pin);
                    const miss = e.review.notes.find((n) => String(n).startsWith(NO_PRECISE_PIN));
                    return (
                      <li
                        key={e.id || `${c.id}-${i}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/[0.04] px-2 py-1"
                      >
                        <span className="text-slate-200">
                          <span className="font-bold">{e.review.plate}</span>
                          {e.vehicleType ? <span className="text-slate-400"> · {e.vehicleType}</span> : null}
                          {e.note ? <span className="text-slate-400"> · {e.note}</span> : null}
                        </span>
                        {link ? (
                          <a
                            href={link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="qx-accent-tx inline-flex items-center gap-0.5 text-[11px] hover:underline"
                            title={`±${Math.round(e.pin!.accuracy)}م`}
                          >
                            <MapPin className="h-3 w-3" /> الموقع (±{Math.round(e.pin!.accuracy)}م)
                            {neighborPinOf(e) === "before" ? " · نفس اللي قبلها" : neighborPinOf(e) === "after" ? " · نفس اللي بعدها" : ""}
                          </a>
                        ) : (
                          <span className="text-[11px] text-amber-300" title={miss}>
                            {NO_PRECISE_PIN}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>

      {/*
        📚 ٣ زراير تحت المربع (المالك ١٩ ديسمبر ٢٠٢٦) — على المحدد لو فيه، وإلا على كل المقاطع؛ مقطع ١ الأول دايماً.
      */}
      {selectable.length > 0 && (onTranscribeMany || onDeleteMany || onShareMany) && (
        <div className="mt-3 border-t border-white/10 pt-2.5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>
              {picked
                ? `محدد ${n} مقطع — الزراير دي على المحدد بس`
                : "حدّد مقاطع معيّنة من المربع اللي جنب اسمها، أو الزراير دي على كل المقاطع"}
            </span>
            {picked ? (
              <button className="text-sky-300 hover:underline" onClick={() => setSelected(new Set())}>
                إلغاء التحديد
              </button>
            ) : (
              <button
                className="text-sky-300 hover:underline"
                onClick={() => setSelected(new Set(selectable.map((c) => c.id)))}
              >
                تحديد الكل
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {onTranscribeMany && (
              <button
                className="btn-primary btn-sm"
                disabled={toTranscribe.length === 0 && !targets.some((c) => (c.result?.entries.length ?? 0) > 0)}
                title={toTranscribe.length === 0 ? "كلهم متفرّغين — هيعرض لوحاتهم في الجدول" : undefined}
                onClick={() => {
                  setConfirmMany(false);
                  onTranscribeMany(targets.map((c) => c.id));
                  setSelected(new Set());
                }}
              >
                <Wand2 className="h-3.5 w-3.5" />
                {picked ? `تفريغ المحدد (${n})` : "تفريغ كل المقاطع"}
              </button>
            )}
            {onDeleteMany && (
              <button
                className="btn-ghost btn-sm text-red-300"
                disabled={deletable.length === 0}
                onClick={() => setConfirmMany(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {picked ? `مسح المحدد (${n})` : "مسح كل المقاطع"}
              </button>
            )}
            {onShareMany && (
              <button
                className="btn-ghost btn-sm text-emerald-300"
                disabled={shareable.length === 0 || sharingMany}
                onClick={() => onShareMany(shareable.map((c) => c.id))}
              >
                {sharingMany ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Share2 className="h-3.5 w-3.5" />}
                {sharingMany ? "بيجهّز…" : picked ? `مشاركة المحدد (${n})` : "مشاركة الكل"}
              </button>
            )}
          </div>
          {confirmMany && onDeleteMany && (
            <div className="mt-2 rounded-lg bg-red-500/10 p-2 text-[11px] leading-relaxed text-red-100">
              <p className="whitespace-pre-line">{bulkDeleteWarning(targets)}</p>
              <div className="mt-1.5 flex gap-1.5">
                <button
                  className="btn-danger btn-sm"
                  disabled={deletable.length === 0}
                  onClick={() => {
                    setConfirmMany(false);
                    onDeleteMany(deletable);
                    setSelected(new Set());
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  أيوه امسح الكل
                </button>
                <button className="btn-ghost btn-sm" onClick={() => setConfirmMany(false)}>
                  رجوع
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
