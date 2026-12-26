"use client";

import { useEffect, useRef, useState, useMemo } from "react";
import { copyMemberData } from "@/lib/memberShareGuard";
import { usePinchZoom } from "@/components/usePinchZoom";
import {
  Trash2,
  Share2,
  Copy,
  Check,
  ZoomIn,
  ZoomOut,
  MapPin,
  CheckCircle2,
  Clock,
  CheckSquare,
  Square,
  Pencil,
  AlertTriangle,
  Play,
  Pause,
  Navigation,
  Search,
  X,
} from "lucide-react";
import type { RecordingEntry } from "@/lib/idb";
import { findDuplicates, normalizePlate, isValidManualPlate } from "@/lib/plateParser";
import { haversineKm, gpsService } from "@/lib/gps";
import { shareTextViaChooser } from "@/lib/share";
import PlateImagesButton from "@/components/PlateImagesButton";
import type { PlateImageRow } from "@/lib/plateImage";
import { growShown, hasMore } from "@/lib/pagedRows";
import { LIST_MAX, LIST_STEP, plateSearchKey, searchPlates } from "@/lib/listPaging";

function formatDate(iso: string) {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2,"0")}-${String(d.getMonth()+1).padStart(2,"0")}-${d.getFullYear()} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
}

function rowToText(entry: RecordingEntry): string {
  const lines: string[] = [];
  if (entry.plate)        lines.push(`🚗 رقم اللوحة: ${entry.plate}`);
  if (entry.vehicleType)  lines.push(`نوع السيارة: ${entry.vehicleType}`);
  if (entry.street)       lines.push(`الشارع: ${entry.street}`);
  if (entry.district)     lines.push(`الحي: ${entry.district}`);
  if (entry.notes)        lines.push(`ملاحظات: ${entry.notes}`);
  if (entry.recorderName) lines.push(`المسجّل: ${entry.recorderName}`);
  if (entry.mapsLink)     lines.push(`📍 الموقع على الخريطة: ${entry.mapsLink}`);
  lines.push(`التاريخ: ${formatDate(entry.recordedAt)}`);
  return lines.join("\n");
}

interface Props {
  recordings: RecordingEntry[];
  onDelete: (id: string) => void;
  onDeleteMany?: (ids: string[]) => void;
  onUpdatePlate?: (id: string, plate: string) => void;
  onUpdateField?: (id: string, field: "vehicleType" | "notes", value: string) => void;
  onPlayAudio?: (entry: RecordingEntry) => void;
  onShareAudio?: (entry: RecordingEntry) => void;
  playingId?: string | null;
  checkPlates?: Set<string>;
  /**
   * 📋 أعمدة زيادة تتعرض بعد GPS — بترتيبها. بتستخدمها صفحة «مطلوبة اتلاقت»
   * عشان تعرض **كل** بيانات اللوحة: بتاعة السجل (النوع · الشارع · الحي) وبتاعة
   * المحفظة كمان (الموديل · اللون · سنة الصنع). فاضية = الجدول زي ما هو بالحرف.
   */
  extraColumns?: string[];
  /** قيم الأعمدة الزيادة لصف معيّن. بترجّع undefined = كل الخانات «—». */
  extraValuesFor?: (entry: RecordingEntry) => Record<string, string> | undefined;
  /** 🔒 عضو مجموعة مقفول عليه المسح (`lib/groupLocks.ts`) — أزرار الحذف مابتظهرش. الافتراضي زي ما هو. */
  canDelete?: boolean;
  /** 🔒 عضو مجموعة مقفول عليه التحميل/المشاركة — أزرار واتساب مابتظهرش. الافتراضي زي ما هو. */
  canShare?: boolean;
  /** 🐘 الصفوف تترسم بالدفعات + خانة بحث (`lib/listPaging.ts`) — لقايمة فيها آلاف السجلات. الافتراضي زي ما هو. */
  paged?: boolean;
}

const PAGE_BTN = "rounded-lg border border-border bg-surface-2 px-3 py-1 text-xs font-bold text-primary transition hover:bg-surface";

const ZOOM_LEVELS = [0.7, 0.8, 0.9, 1.0, 1.1, 1.25, 1.4];

export default function RecordingsTable({ recordings, onDelete, onDeleteMany, onUpdatePlate, onUpdateField, onPlayAudio, onShareAudio, playingId, checkPlates, extraColumns, extraValuesFor, canDelete = true, canShare = true, paged = false }: Props) {
  const [zoom, setZoom] = useState(3); // index into ZOOM_LEVELS (1.0 default)
  const pinchRef = usePinchZoom(zoom, setZoom);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [editingField, setEditingField] = useState<{ id: string; field: "vehicleType" | "notes" } | null>(null);
  const [editFieldValue, setEditFieldValue] = useState("");
  // «الأقرب» — ترتيب التسجيلات حسب أقرب سيارة لموقع المندوب. التحديد بالـ localId
  // فإعادة الترتيب مابتخربطش أي صف متحدّد.
  const [nearest, setNearest] = useState(false);
  const [userLoc, setUserLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);

  const duplicates = useMemo(
    () => findDuplicates(recordings.map((r) => r.plate)),
    [recordings]
  );

  async function handleNearest() {
    if (nearest) { setNearest(false); return; }
    setLocating(true);
    try {
      const warm = gpsService.getLastCoords();
      let loc = warm ? { lat: warm.lat, lng: warm.lng } : null;
      if (!loc) {
        // 🔴 كان بينده `navigator.geolocation` مباشرةً ⇒ رسالة إذن الموقع
        //    للموقع الإلكتروني على آيفون. `gpsService` بيفرّق بين الجهاز
        //    والمتصفّح فمابيلمسش واجهة الويب جوّه التطبيق.
        const fx = await gpsService.getFreshFix({ timeoutMs: 10000 }).catch(() => null);
        loc = fx ? { lat: fx.lat, lng: fx.lng } : null;
      }
      if (!loc) { alert("تعذّر الوصول للموقع. تأكد من إذن الـ GPS."); return; }
      setUserLoc(loc);
      setNearest(true);
    } finally { setLocating(false); }
  }

  const sortedRecordings = useMemo(() => {
    if (!nearest || !userLoc) return recordings;
    const distOf = (r: RecordingEntry) =>
      r.lat != null && r.lng != null ? haversineKm(userLoc.lat, userLoc.lng, r.lat, r.lng) : Infinity;
    return [...recordings].sort((a, b) => distOf(a) - distOf(b));
  }, [recordings, nearest, userLoc]);

  // 🔎 البحث في السجلات كلها. المفاتيح بتتحسب أول ما يبدأ يكتب بس (مش مع كل حرف).
  const [search, setSearch] = useState("");
  const searching = paged && plateSearchKey(search) !== "";
  const searchKeys = useMemo(
    () => (searching ? sortedRecordings.map((r) => plateSearchKey(r.plate)) : []),
    [searching, sortedRecordings],
  );
  const listed = useMemo(
    () => (searching ? searchPlates(sortedRecordings, searchKeys, search) : sortedRecordings),
    [searching, sortedRecordings, searchKeys, search],
  );

  // 🐘 النافذة المرسومة: [بدايتها، وكام صف]. ماتعدّيش `LIST_MAX` — اللي بعدهم بياخدوا مكانهم.
  const [win, setWin] = useState({ start: 0, shown: LIST_STEP });
  const winStart = win.start < listed.length ? win.start : 0;
  const left = listed.length - winStart;
  const winEnd = paged ? winStart + Math.min(left, win.shown) : listed.length;
  const drawn = paged ? listed.slice(winStart, winEnd) : listed;
  const canGrow = paged && hasMore(left, win.shown) && win.shown < LIST_MAX;
  const canMoveOn = paged && hasMore(left, win.shown) && win.shown >= LIST_MAX;
  const endRef = useRef<HTMLDivElement | null>(null);   // آخر مربع السكرول

  function grow() {
    setWin((w) => ({ ...w, shown: Math.min(LIST_MAX, growShown(listed.length, w.shown, LIST_STEP)) }));
  }
  function goTo(start: number) {
    setWin({ start, shown: LIST_STEP });
    if (endRef.current?.parentElement) endRef.current.parentElement.scrollTop = 0;
  }
  // بحث أو ترتيب جديد ⇒ من الأول، والجدول يرجع لأوله (لو مسحوب على الجنب رقم اللوحة مايبانش في النتيجة)
  useEffect(() => {
    setWin({ start: 0, shown: LIST_STEP });
    const box = endRef.current?.parentElement;
    if (box) { box.scrollTop = 0; box.scrollLeft = 0; }
  }, [search, nearest]);
  // قرّب من آخر الجدول ⇒ دفعة كمان لوحدها
  useEffect(() => {
    const el = endRef.current;
    if (!canGrow || !el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (es) => { if (es.some((e) => e.isIntersecting)) grow(); },
      { root: el.parentElement, rootMargin: "400px 10000px" },   // بالعرض مفتوح: لو ساحب الجدول على جنب يفضل يزوّد
    );
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canGrow, win, listed.length]);

  function imgRows(): PlateImageRow[] {
    return listed.map((e) => {
      const details: [string, string][] = [];
      if (e.vehicleType) details.push(["النوع", e.vehicleType]);
      if (e.street) details.push(["الشارع", e.street]);
      if (e.district) details.push(["الحي", e.district]);
      if (e.notes) details.push(["ملاحظات", e.notes]);
      if (e.recorderName) details.push(["المسجّل", e.recorderName]);
      return { plate: e.plate, details };
    });
  }

  const scale = ZOOM_LEVELS[zoom];

  function zoomIn()  { setZoom((z) => Math.min(z + 1, ZOOM_LEVELS.length - 1)); }
  function zoomOut() { setZoom((z) => Math.max(z - 1, 0)); }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    // وهو بيبحث: النتايج بس (بتتضاف على اللي متحدد قبلها) — عشان «تحديد» + «مسح» مايشيلش السجلات كلها بالغلط
    if (searching) {
      const next = new Set(selected);
      for (const r of listed) { if (allSelected) next.delete(r.localId); else next.add(r.localId); }
      setSelected(next);
      return;
    }
    if (selected.size === recordings.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(recordings.map((r) => r.localId)));
    }
  }

  async function copyRow(entry: RecordingEntry) {
    if (!(await copyMemberData(rowToText(entry)))) return;   // 🔒
    setCopiedId(entry.localId);
    setTimeout(() => setCopiedId(null), 1200);
  }

  function shareRow(entry: RecordingEntry) {
    void shareTextViaChooser(rowToText(entry));
  }

  function shareSelected() {
    const rows = recordings.filter((r) => selected.has(r.localId));
    const text = rows
      .map((r, i) => `${i + 1}. ${rowToText(r)}`)
      .join("\n\n──────────\n\n");
    const full = `*السجلات الميدانية (${rows.length})*\n\n${text}`;
    void shareTextViaChooser(full);
  }

  function startEdit(entry: RecordingEntry) {
    if (!onUpdatePlate || entry.plate.startsWith("📍")) return;
    setEditingId(entry.localId);
    setEditValue(entry.plate);
  }

  function commitEdit() {
    if (editingId) {
      const trimmed = editValue.trim();
      if (trimmed) onUpdatePlate?.(editingId, trimmed);
    }
    setEditingId(null);
    setEditValue("");
  }

  function startFieldEdit(entry: RecordingEntry, field: "vehicleType" | "notes") {
    if (!onUpdateField) return;
    setEditingField({ id: entry.localId, field });
    setEditFieldValue((field === "vehicleType" ? entry.vehicleType : entry.notes) || "");
  }

  function commitFieldEdit() {
    if (editingField) {
      onUpdateField?.(editingField.id, editingField.field, editFieldValue.trim());
    }
    setEditingField(null);
    setEditFieldValue("");
  }

  function deleteSelected() {
    const ids = Array.from(selected);
    if (onDeleteMany) {
      onDeleteMany(ids);
    } else {
      ids.forEach(onDelete);
    }
    setSelected(new Set());
  }

  const allSelected = searching
    ? listed.length > 0 && listed.every((r) => selected.has(r.localId))
    : selected.size === recordings.length && recordings.length > 0;
  const someSelected = selected.size > 0;
  const syncedCount  = recordings.filter((r) => r.synced).length;
  const dupCount     = duplicates.size;

  if (recordings.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      {/* Stats */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl border border-border bg-surface p-2">
          <p className="text-lg font-black text-ink">{recordings.length}</p>
          <p className="text-[11px] text-muted">إجمالي</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-2">
          <p className="text-lg font-black text-primary">{syncedCount}</p>
          <p className="text-[11px] text-muted">مزامَن</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-2">
          <p className="text-lg font-black text-alert">{dupCount}</p>
          <p className="text-[11px] text-muted">مكرر</p>
        </div>
      </div>

      {/* 🔎 بحث برقم اللوحة في السجلات كلها */}
      {paged && (
        <div className="relative">
          <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
          <input dir="rtl" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث برقم اللوحة أو جزء منها..."
            className="w-full rounded-xl border border-border bg-surface-2 py-2 pr-9 pl-8 text-sm text-ink placeholder:text-muted focus:border-primary focus:outline-none" />
          {search && (
            <button onClick={() => setSearch("")} title="مسح البحث" className="absolute left-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink"><X size={14} /></button>
          )}
        </div>
      )}

      {/* Zoom controls */}
      <div className="flex items-center justify-between rounded-xl border border-border bg-surface px-3 py-2">
        {/* «تحديد الكل» على اليمين والزوم على الشمال (بطلب المستخدم) */}
        <div className="flex items-center gap-1.5">
          <button onClick={toggleAll}
            className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-xs text-muted hover:text-ink transition">
            {allSelected ? <CheckSquare size={13} className="text-primary" /> : <Square size={13} />}
            {searching ? (allSelected ? "إلغاء النتايج" : "تحديد النتايج") : allSelected ? "إلغاء الكل" : "تحديد الكل"}
          </button>
          <button onClick={handleNearest} disabled={locating} title="ترتيب حسب الأقرب لموقعك"
            className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs transition ${nearest ? "bg-primary text-night font-bold" : "border border-border bg-surface-2 text-muted hover:text-primary"}`}>
            <Navigation size={13} /> {locating ? "..." : "الأقرب"}
          </button>
          <PlateImagesButton title="السجلات الميدانية" build={imgRows}
            className="flex items-center gap-1 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-xs text-muted hover:text-primary transition" />
        </div>
        <div className="flex items-center gap-2">
          <button onClick={zoomOut} disabled={zoom === 0}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface-2 text-muted disabled:opacity-30 hover:text-ink transition">
            <ZoomOut size={14} />
          </button>
          <span className="text-xs text-muted w-10 text-center">{Math.round(scale * 100)}%</span>
          <button onClick={zoomIn} disabled={zoom === ZOOM_LEVELS.length - 1}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface-2 text-muted disabled:opacity-30 hover:text-ink transition">
            <ZoomIn size={14} />
          </button>
        </div>
      </div>

      {/* Table container — fixed height, scrollable both axes */}
      <div
        ref={pinchRef}
        className="overflow-auto rounded-xl border border-border"
        style={{ maxHeight: "55vh", touchAction: "pan-x pan-y" }}
      >
        <div style={{ fontSize: `${scale * 12}px`, minWidth: "max-content" }}>
          <table className="border-collapse w-full" style={{ direction: "rtl" }}>
            <thead className="sticky top-0 z-10">
              <tr className="bg-surface-2 text-muted">
                <th className="border-b border-l border-border px-2 py-2 text-right font-bold whitespace-nowrap">☐</th>
                <th className="border-b border-l border-border px-2 py-2 text-center font-bold whitespace-nowrap">إجراءات</th>
                <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">رقم اللوحة</th>
                <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">نوع السيارة</th>
                <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">الشارع</th>
                <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">الحي</th>
                <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">التاريخ</th>
                <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">ملاحظات</th>
                <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">المسجّل</th>
                <th className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap" data-loc>GPS</th>
                {(extraColumns ?? []).map((c) => (
                  <th key={c} className="border-b border-l border-border px-3 py-2 text-right font-bold whitespace-nowrap">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {drawn.map((entry, k) => {
                const i = paged ? winStart + k : k;
                const normPlate = normalizePlate(entry.plate);
                const isDup = duplicates.has(normPlate);
                const isMatched = !!(checkPlates?.has(normPlate));
                const isSelected = selected.has(entry.localId);
                const isPin = entry.plate.startsWith("📍");
                // شكل غلط = مش (٣ حروف سيارة / حرفين موتوسيكل) + ٤ أرقام. علامة بارزة
                // «راجع الشكل» عشان المندوب يشوفها بسرعة ويصلّحها (الكلام السريع بيكتّرها).
                const badShape = !isPin && !isValidManualPlate(entry.plate);
                return (
                  <tr
                    key={entry.localId}
                    className={`border-b border-border transition ${
                      isSelected
                        ? "bg-primary/15"
                        : isMatched
                        ? "bg-brand/10"
                        : isDup
                        ? "bg-alert/10"
                        : i % 2 === 0
                        ? "bg-surface"
                        : "bg-surface-2/40"
                    }`}
                  >
                    {/* Checkbox */}
                    <td className="border-l border-border px-2 py-2 text-center">
                      <button onClick={() => toggleSelect(entry.localId)} className="text-muted hover:text-primary transition">
                        {isSelected
                          ? <CheckSquare size={14} className="text-primary" />
                          : <Square size={14} />
                        }
                      </button>
                    </td>

                    {/* ترقيم + إجراءات — تاني عمود بعد التحديد */}
                    <td className="border-l border-border px-2 py-2">
                      <div className="flex items-center gap-2 whitespace-nowrap">
                        <span className="text-[11px] font-bold text-muted">{i + 1}</span>
                        {onPlayAudio && entry.audioBlobBase64 && (
                          <button onClick={() => onPlayAudio(entry)} title="تشغيل المقطع الصوتي"
                            className="text-muted hover:text-primary transition">
                            {playingId === entry.localId
                              ? <Pause size={13} className="text-primary" />
                              : <Play size={13} />
                            }
                          </button>
                        )}
                        {onShareAudio && entry.audioBlobBase64 && (
                          <button onClick={() => onShareAudio(entry)} title="مشاركة المقطع الصوتي"
                            className="text-muted hover:text-primary transition">
                            <Share2 size={13} />
                          </button>
                        )}
                        <button onClick={() => copyRow(entry)} title="نسخ"
                          className="text-muted hover:text-primary transition">
                          {copiedId === entry.localId
                            ? <Check size={13} className="text-primary" />
                            : <Copy size={13} />
                          }
                        </button>
                        {canShare && (
                        <button onClick={() => shareRow(entry)} title="واتساب"
                          className="text-muted hover:text-primary transition">
                          <Share2 size={13} />
                        </button>
                        )}
                        {canDelete && (
                        <button onClick={() => onDelete(entry.localId)} title="حذف"
                          className="text-muted hover:text-danger transition">
                          <Trash2 size={13} />
                        </button>
                        )}
                      </div>
                    </td>

                    {/* Plate */}
                    <td className="border-l border-border px-3 py-2">
                      {editingId === entry.localId ? (
                        <input
                          autoFocus
                          dir="rtl"
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          onBlur={commitEdit}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitEdit();
                            if (e.key === "Escape") { setEditingId(null); setEditValue(""); }
                          }}
                          className="w-24 rounded-lg border border-primary bg-surface px-2 py-1 text-sm font-bold text-ink focus:outline-none"
                        />
                      ) : (
                        <div
                          className={`flex items-center gap-1.5 whitespace-nowrap ${onUpdatePlate && !isPin ? "cursor-pointer" : ""}`}
                          onClick={() => startEdit(entry)}
                        >
                          {entry.synced
                            ? <CheckCircle2 size={10} className="text-primary shrink-0" />
                            : <Clock size={10} className="text-muted shrink-0" />
                          }
                          <span className={`font-bold ${badShape ? "text-danger" : isMatched ? "text-brand" : isDup ? "text-alert" : isPin ? "text-primary" : "text-ink"}`}>
                            {entry.plate}
                          </span>
                          {onUpdatePlate && !isPin && <Pencil size={10} className="text-muted shrink-0" />}
                          {badShape ? (
                            <span title="الشكل مش ٣ حروف + ٤ أرقام — أعد قولها أو صلّحها" className="flex items-center gap-0.5 rounded-full bg-danger/20 px-1.5 py-0.5 text-[9px] font-bold text-danger leading-none">
                              <AlertTriangle size={10} className="text-danger" /> راجع الشكل
                            </span>
                          ) : entry.uncertain && (
                            <span title="الاستخراج مش متأكد منه — يستاهل نظرة" className="flex items-center rounded-full bg-alert/20 px-1 py-0.5 leading-none">
                              <AlertTriangle size={10} className="text-alert" />
                            </span>
                          )}
                          {isMatched && (
                            <span className="rounded-full bg-brand/20 px-1 py-0.5 text-[9px] font-bold text-brand leading-none">
                              مطلوبة
                            </span>
                          )}
                          {isDup && !isMatched && (
                            <span className="rounded-full bg-alert/20 px-1 py-0.5 text-[9px] font-bold text-alert leading-none">
                              مكررة
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Vehicle type */}
                    <td className="border-l border-border px-3 py-2 whitespace-nowrap text-ink">
                      {editingField?.id === entry.localId && editingField.field === "vehicleType" ? (
                        <input
                          autoFocus dir="rtl" value={editFieldValue}
                          onChange={(e) => setEditFieldValue(e.target.value)}
                          onBlur={commitFieldEdit}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitFieldEdit();
                            if (e.key === "Escape") { setEditingField(null); setEditFieldValue(""); }
                          }}
                          className="w-28 rounded-lg border border-primary bg-surface px-2 py-1 text-sm text-ink focus:outline-none"
                        />
                      ) : (
                        <div
                          className={`flex items-center gap-1.5 ${onUpdateField ? "cursor-pointer" : ""}`}
                          onClick={() => startFieldEdit(entry, "vehicleType")}
                        >
                          <span>{entry.vehicleType || "—"}</span>
                          {onUpdateField && <Pencil size={10} className="text-muted shrink-0" />}
                        </div>
                      )}
                    </td>

                    {/* Street */}
                    <td className="border-l border-border px-3 py-2 whitespace-nowrap text-ink">
                      {entry.street || "—"}
                    </td>

                    {/* District */}
                    <td className="border-l border-border px-3 py-2 whitespace-nowrap text-ink">
                      {entry.district || "—"}
                    </td>

                    {/* Date */}
                    <td className="border-l border-border px-3 py-2 whitespace-nowrap text-muted">
                      {formatDate(entry.recordedAt)}
                    </td>

                    {/* Notes */}
                    <td className="border-l border-border px-3 py-2 text-ink">
                      {editingField?.id === entry.localId && editingField.field === "notes" ? (
                        <input
                          autoFocus dir="rtl" value={editFieldValue}
                          onChange={(e) => setEditFieldValue(e.target.value)}
                          onBlur={commitFieldEdit}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitFieldEdit();
                            if (e.key === "Escape") { setEditingField(null); setEditFieldValue(""); }
                          }}
                          className="w-36 rounded-lg border border-primary bg-surface px-2 py-1 text-sm text-ink focus:outline-none"
                        />
                      ) : (
                        <div
                          className={`flex items-center gap-1.5 ${onUpdateField ? "cursor-pointer" : ""}`}
                          onClick={() => startFieldEdit(entry, "notes")}
                        >
                          <span>{entry.notes || "—"}</span>
                          {onUpdateField && <Pencil size={10} className="text-muted shrink-0" />}
                        </div>
                      )}
                    </td>

                    {/* Recorder */}
                    <td className="border-l border-border px-3 py-2 whitespace-nowrap text-muted">
                      {entry.recorderName || "—"}
                    </td>

                    {/* GPS */}
                    <td data-loc className="border-l border-border px-3 py-2">
                      {entry.mapsLink ? (
                        <a href={entry.mapsLink} target="_blank" rel="noopener noreferrer"
                          className="flex items-center gap-0.5 text-primary underline whitespace-nowrap">
                          <MapPin size={10} /> خريطة
                        </a>
                      ) : "—"}
                    </td>

                    {/* 📋 الأعمدة الزيادة — بيانات السجل والمحفظة كاملة */}
                    {(extraColumns ?? []).map((c) => (
                      <td key={c} className="border-l border-border px-3 py-2 whitespace-nowrap text-muted">
                        {extraValuesFor?.(entry)?.[c] || "—"}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {paged && <div ref={endRef} className="h-px" />}
      </div>

      {/* 🐘 معروض كام من كام */}
      {paged && (listed.length === 0 ? (
        <p className="text-center text-sm text-muted">مفيش لوحة بالرقم ده في السجلات.</p>
      ) : (
        <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-muted">
          <span>{`معروض ${winStart + 1} – ${winEnd} من ${listed.length}`}</span>
          {canGrow && <button onClick={grow} className={PAGE_BTN}>عرض المزيد</button>}
          {canMoveOn && <button onClick={() => goTo(winEnd)} className={PAGE_BTN}>عرض اللي بعدهم</button>}
          {winStart > 0 && <button onClick={() => goTo(0)} className={PAGE_BTN}>ارجع لأول القايمة</button>}
        </div>
      ))}

      {/* Bulk action bar — shows when rows selected */}
      {someSelected && (
        <div className="sticky bottom-0 flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2 shadow-lg">
          <span className="text-xs font-bold text-ink">{selected.size} محددة</span>
          <div className="flex gap-2">
            {canShare && (
            <button
              onClick={shareSelected}
              className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-night transition hover:bg-primary/90"
            >
              <Share2 size={13} /> واتساب
            </button>
            )}
            {canDelete && (
            <button
              onClick={deleteSelected}
              className="flex items-center gap-1.5 rounded-lg border border-danger/50 bg-danger/10 px-3 py-1.5 text-xs font-bold text-danger transition hover:bg-danger/20"
            >
              <Trash2 size={13} /> مسح
            </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
