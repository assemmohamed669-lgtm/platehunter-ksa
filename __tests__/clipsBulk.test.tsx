/**
 * 📚 «المقاطع» في «التسجيل» — تفريغ/مسح/مشاركة كل المقاطع أو المحدد منها (المالك ١٩ ديسمبر ٢٠٢٦):
 * «عايزك تعملي زر تاني انه يقدر يشارك كل المقاطع مرة واحدة أو يقدر يحدد مقاطع معينه ويشاركها وأهم حاجه يبقي تحت المربع
 * ٣ خيارات تفريغ كل المقاطع … وزر مسح كل المقاطع ودة يبقي فيه رساله تأكيد للمسح وزر مشاركه الكل … ولما يتم تفريغهم
 * يتفرغو بالترتيب يعني مقطع ١ يتفرغ الاول وبعده مقطع ٢ … مقطع ١ ظاهر في الشيت الاول مقطع ٢ لوحاته تحتهم».
 * وردّه: «بعد تفريغ الكل … تتشارك كل اللي اتفرغ مش مقطع مقطع ولما يصدر للسجلات يجيله سؤال هل تريد مسح المقاطع الصوتيه
 * اللي تم تفريغها لو داس نعم يتمسحو لو لا يفضلون لحد ما هو يمسحهم يدوي» · «الأحدث فوق زي دلوقتي» · «للكل على طول».
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ClipList from "@/components/mujammaa/components/ClipList";
import type { StoredClip } from "@/components/mujammaa/lib/clipStore";
import type { PlateEntry } from "@/components/mujammaa/lib/plateEntry";
import {
  bulkDeletableIds,
  bulkDeleteWarning,
  bulkTargets,
  bulkTranscribeIds,
  clipResultFromTable,
  clipsInOrder,
  combineClipEntries,
  deleteAfterExportQuestion,
} from "@/components/mujammaa/lib/clipBulk";
import { recordingShareRows } from "@/lib/recordingShare";
import { shareClipAudios } from "@/components/mujammaa/lib/clipShare";

const BATCH = readFileSync(join(process.cwd(), "components/mujammaa/pages/BatchPage.tsx"), "utf8").replace(/\r\n/g, "\n");
const REG = readFileSync(join(process.cwd(), "app/(app)/registration/page.tsx"), "utf8").replace(/\r\n/g, "\n");

const T0 = new Date(2026, 11, 19, 16, 26).getTime();

function plate(p: string, capturedAt = T0, id = `plate-${p}`): PlateEntry {
  return {
    id,
    review: { plate: p, heardPlate: p, letters: [...p.slice(0, 3)], digits: p.slice(3), confidence: 90, status: "solid", corrections: [], notes: [], raw: p, order: 1, needsAudioReview: false },
    pin: null,
    match: { kind: "none", similarity: 0 },
    capturedAt,
    source: "batch",
  } as unknown as PlateEntry;
}

function clip(seqNo: number, over: Partial<StoredClip> = {}): StoredClip {
  return {
    id: `c${seqNo}`,
    seqNo,
    label: `مقطع ${seqNo}`,
    createdAt: T0 + seqNo * 60_000,
    startEpoch: T0 + seqNo * 60_000,
    durationSec: 30,
    mime: "audio/webm",
    source: "record",
    status: "ready",
    parts: 1,
    bytes: 1000,
    updatedAt: T0 + seqNo * 60_000 + 30_000,
    stamp: { events: [] },
    rawFixes: [],
    ...over,
  } as unknown as StoredClip;
}

const done = (seqNo: number, plates: string[], over: Partial<StoredClip> = {}) =>
  clip(seqNo, {
    status: "done",
    result: {
      at: 1,
      plates: plates.length,
      pinned: 0,
      entries: plates.map((p, i) => plate(p, T0 + seqNo * 60_000 + i * 1000, `plate-${seqNo}-${p}`)),
    },
    ...over,
  });

afterEach(() => cleanup());

/* ─────────────────────────────── الترتيب والاختيار ─────────────────────────────── */

describe("clipsInOrder — مقطع ١ الأول (الأقدم)", () => {
  it("القايمة بتيجي الأحدث فوق ⇒ الترتيب للتفريغ والشيت الأقدم الأول", () => {
    const ids = clipsInOrder([clip(3), clip(1), clip(2)]).map((c) => c.id);
    expect(ids).toEqual(["c1", "c2", "c3"]);
  });

  it("نفس لحظة البداية ⇒ بالرقم المسلسل", () => {
    const ids = clipsInOrder([clip(2, { startEpoch: T0 }), clip(1, { startEpoch: T0 })]).map((c) => c.id);
    expect(ids).toEqual(["c1", "c2"]);
  });
});

describe("bulkTargets — المحدد لو فيه، وإلا كل المقاطع", () => {
  const all = [clip(3), clip(2), clip(1)];

  it("مافيش تحديد ⇒ كل المقاطع بالترتيب (الأقدم الأول)", () => {
    expect(bulkTargets(all, new Set(), null).map((c) => c.id)).toEqual(["c1", "c2", "c3"]);
  });

  it("فيه تحديد ⇒ المحدد بس، بالترتيب", () => {
    expect(bulkTargets(all, new Set(["c3", "c1"]), null).map((c) => c.id)).toEqual(["c1", "c3"]);
  });

  it("المقطع اللي بيتسجّل دلوقتي مش منهم", () => {
    expect(bulkTargets(all, new Set(), "c3").map((c) => c.id)).toEqual(["c1", "c2"]);
  });

  it("تحديد لمقطع اتمسح ⇒ بيتجاهله (ومش بيقلب «الكل»)", () => {
    expect(bulkTargets(all, new Set(["gone", "c2"]), null).map((c) => c.id)).toEqual(["c2"]);
  });
});

describe("bulkTranscribeIds — اللي لسه ماتفرّغش بس، بالترتيب", () => {
  it("جاهز/اتقطع/فشل من غير نتيجة ⇒ يتفرّغوا؛ المتفرّغ/في الدور/بيتفرّغ ⇒ لأ", () => {
    const targets = clipsInOrder([
      clip(1, { status: "ready" }),
      done(2, ["ابح1234"]),
      clip(3, { status: "interrupted" }),
      clip(4, { status: "queued" }),
      clip(5, { status: "working" }),
      clip(6, { status: "failed" }),
      clip(7, { status: "recording" }),
    ]);
    expect(bulkTranscribeIds(targets)).toEqual(["c1", "c3", "c6"]);
  });

  it("فشل بعد ما لوحاته طلعت (ليه نتيجة) ⇒ مايتفرّغش تاني لوحده (تكرار في السجلات)", () => {
    const failedWithPlates = clip(1, {
      status: "failed",
      result: { at: 1, plates: 1, pinned: 0, entries: [plate("ابح1234")] },
    });
    expect(bulkTranscribeIds([failedWithPlates])).toEqual([]);
  });
});

/* ─────────────────────────────── جدول الكل ─────────────────────────────── */

describe("combineClipEntries — لوحات مقطع ١ فوق، ومقطع ٢ تحتهم …", () => {
  it("بالترتيب حتى لو القايمة جاية الأحدث فوق", () => {
    const { entries, ids } = combineClipEntries([done(3, ["سسس3333"]), done(1, ["ااا1111", "ببب1112"]), done(2, ["ححح2222"])]);
    expect(entries.map((e) => e.review.plate)).toEqual(["ااا1111", "ببب1112", "ححح2222", "سسس3333"]);
    expect(ids).toEqual(["c1", "c2", "c3"]);
  });

  it("مقطع من غير لوحات (أو لسه ماتفرّغش/اتصدّر كله) ⇒ مش داخل", () => {
    const { entries, ids } = combineClipEntries([done(1, ["ااا1111"]), clip(2), done(3, [])]);
    expect(entries.map((e) => e.review.plate)).toEqual(["ااا1111"]);
    expect(ids).toEqual(["c1"]);
  });

  it("مقطع مرفوع وقته متداخل مع اللي بعده ⇒ برضه لوحات مقطع ١ فوق (الترتيب بالمقطع مش بالوقت)", () => {
    const up1 = done(1, ["ااا1111", "ببب1112"], { source: "upload" });
    // المقطع التاني لوحته الأولى «أقدم» من التانية بتاعة المقطع الأول — برضه تحتهم
    const c2 = clip(2, {
      status: "done",
      result: { at: 1, plates: 1, pinned: 0, entries: [plate("ححح2222", T0 + 60_000 + 500, "plate-2-x")] },
    });
    expect(combineClipEntries([c2, up1]).entries.map((e) => e.review.plate)).toEqual(["ااا1111", "ببب1112", "ححح2222"]);
  });
});

describe("clipResultFromTable — تعديل الجدول المجمّع بيرجع لكل مقطع لوحاته هو", () => {
  const c1 = done(1, ["ااا1111", "ببب1112"]);
  const c2 = done(2, ["ححح2222"]);
  const table = [
    { ...c1.result!.entries[0], note: "متثبته" },
    // «ببب1112» اتمسحت من الجدول
    c2.result!.entries[0],
  ];

  it("المقطع ١: لوحته المتعدّلة بس — والممسوحة اتشالت", () => {
    const r = clipResultFromTable(c1.result!, table, undefined, 99);
    expect(r.entries.map((e) => e.review.plate)).toEqual(["ااا1111"]);
    expect(r.entries[0].note).toBe("متثبته");
    expect(r.plates).toBe(1);
    expect(r.exportedAt).toBeUndefined();
  });

  it("المقطع ٢: لوحاته هو بس (مافيش لوحات من مقطع تاني)", () => {
    expect(clipResultFromTable(c2.result!, table, undefined, 99).entries.map((e) => e.review.plate)).toEqual(["ححح2222"]);
  });

  it("بعد التصدير: عدّ اللي اتصدّر من المقطع ده بس، والباقي فاضي", () => {
    const saved = new Set([c1.result!.entries[0].id, c1.result!.entries[1].id, c2.result!.entries[0].id]);
    const r = clipResultFromTable({ ...c1.result!, exportedCount: 3 }, [], saved, 99);
    expect(r.entries).toEqual([]);
    expect(r.exportedCount).toBe(5);
    expect(r.exportedAt).toBe(99);
  });
});

/* ─────────────────────────────── المسح ─────────────────────────────── */

describe("مسح كل المقاطع — رسالة تأكيد", () => {
  it("اللي في الدور/بيتفرّغ/بيتسجّل مابيتمسحش", () => {
    const targets = [clip(1), clip(2, { status: "queued" }), clip(3, { status: "working" }), done(4, ["ااا1111"])];
    expect(bulkDeletableIds(targets)).toEqual(["c1", "c4"]);
  });

  it("الرسالة: العدد + تحذير اللي لسه ماتفرّغش + اللوحات اللي لسه ماتصدّرتش + اللي مش هيتمسح", () => {
    const msg = bulkDeleteWarning([clip(1), clip(2), done(3, ["ااا1111"]), clip(4, { status: "working" })]);
    expect(msg).toMatch(/تمسح 3 مقطع/);
    expect(msg).toMatch(/2 .*لسه ماتفرّغ/);
    expect(msg).toMatch(/1 .*لوحات لسه ماتصدّرتش/);
    expect(msg).toMatch(/1 .*(في الدور|بيتفرّغ)/);
  });

  it("كلهم متفرّغين واتصدّروا ⇒ من غير تحذيرات زيادة", () => {
    const msg = bulkDeleteWarning([done(1, []), done(2, [])]);
    expect(msg).toMatch(/تمسح 2 مقطع/);
    expect(msg).not.toMatch(/⚠️/);
  });

  it("سؤال بعد التصدير: تمسح المقاطع اللي اتفرّغت ولا تفضل (عشان يشاركها)", () => {
    const q = deleteAfterExportQuestion(3);
    expect(q).toMatch(/3 مقطع/);
    expect(q).toMatch(/تمسح/);
    expect(q).toMatch(/تشارك/);
    expect(q).toMatch(/بإيدك/);
  });

  it("مقطع واحد ⇒ السؤال بالمفرد: «المقطع الصوتي ده» ويفضل عشان يشاركه", () => {
    const q = deleteAfterExportQuestion(1);
    expect(q).toMatch(/تمسح المقطع الصوتي ده/);
    expect(q).toMatch(/تشاركه/);
    expect(q).toMatch(/بإيدك/);
    expect(q).not.toMatch(/1 مقطع/);
  });
});

/* ─────────────────────────────── الشيت ─────────────────────────────── */

describe("«مشاركة التسجيل» لجدول الكل — بترتيب المقاطع مش بالوقت", () => {
  it("keepOrder ⇒ صفوف الشيت بنفس ترتيب الجدول", () => {
    const entries = [plate("ااا1111", T0 + 5000, "a"), plate("ببب1112", T0 + 9000, "b"), plate("ححح2222", T0 + 1000, "c")];
    const kept = recordingShareRows(entries, { keepOrder: true }).rows.map((r) => Object.values(r).join(" "));
    expect(kept[0]).toMatch(/ااا|1111/);
    expect(kept[2]).toMatch(/ححح|2222/);
    // من غيره زي الأول (بالوقت)
    const byTime = recordingShareRows(entries).rows.map((r) => Object.values(r).join(" "));
    expect(byTime[0]).toMatch(/ححح|2222/);
  });

  it("صفحة التسجيل بتبعت الترتيب للشيت", () => {
    expect(REG).toMatch(/recordingShareRows\(entries, opts\)/);
  });
});

/* ─────────────────────────────── مشاركة الصوت ─────────────────────────────── */

describe("shareClipAudios — كل المقاطع في مشاركة واحدة (الويب)", () => {
  it("navigator.share بالملفات بالترتيب", async () => {
    const share = vi.fn(async () => {});
    const nav = navigator as unknown as Record<string, unknown>;
    const prev = { share: nav.share, canShare: nav.canShare };
    nav.share = share;
    nav.canShare = () => true;
    try {
      const r = await shareClipAudios(
        [
          { blob: new Blob(["a"], { type: "audio/ogg" }), filename: "تسجيل 19-12-2026 16.27 مقطع 1.ogg" },
          { blob: new Blob(["b"], { type: "audio/ogg" }), filename: "تسجيل 19-12-2026 16.28 مقطع 2.ogg" },
        ],
        "تسجيل"
      );
      expect(r).toBe("shared");
      const files = (share.mock.calls[0] as unknown as [{ files: File[] }])[0].files;
      expect(files.map((f) => f.name)).toEqual(["تسجيل 19-12-2026 16.27 مقطع 1.ogg", "تسجيل 19-12-2026 16.28 مقطع 2.ogg"]);
    } finally {
      nav.share = prev.share;
      nav.canShare = prev.canShare;
    }
  });
});

/* ─────────────────────────────── الشاشة ─────────────────────────────── */

const noop = () => {};
const list = (clips: StoredClip[], extra: Record<string, unknown> = {}) =>
  render(
    <ClipList
      clips={clips}
      recordingId={null}
      recordingSeconds={0}
      persistent
      storageWarn={null}
      tableRows={0}
      playing={null}
      onTranscribe={noop}
      onPlay={noop}
      onShow={noop}
      onDelete={noop}
      onTranscribeMany={noop}
      onDeleteMany={noop}
      onShareMany={noop}
      {...extra}
    />
  );

describe("ClipList — ٣ زراير تحت المربع + تحديد", () => {
  it("التاريخ والوقت قدام كل مقطع (حتى النهارده)", () => {
    list([clip(1, { startEpoch: Date.now() })]);
    const day = new Date().toLocaleDateString("ar-EG", { day: "numeric", month: "short" });
    expect(screen.getAllByText((_, el) => el?.tagName === "SPAN" && (el.textContent ?? "").includes(day)).length).toBeGreaterThan(0);
  });

  it("مافيش تحديد ⇒ «تفريغ كل المقاطع» / «مسح كل المقاطع» / «مشاركة الكل»", () => {
    list([clip(2), clip(1)]);
    expect(screen.getByRole("button", { name: /تفريغ كل المقاطع/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /مسح كل المقاطع/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /مشاركة الكل/ })).toBeTruthy();
  });

  it("«تفريغ كل المقاطع» ⇒ كل المقاطع مقطع ١ الأول", () => {
    const onTranscribeMany = vi.fn();
    list([clip(3), clip(2), clip(1)], { onTranscribeMany });
    fireEvent.click(screen.getByRole("button", { name: /تفريغ كل المقاطع/ }));
    expect(onTranscribeMany).toHaveBeenCalledWith(["c1", "c2", "c3"]);
  });

  it("تحديد مقاطع ⇒ الزراير على المحدد بس", () => {
    const onShareMany = vi.fn();
    const onTranscribeMany = vi.fn();
    list([clip(3), clip(2), clip(1)], { onShareMany, onTranscribeMany });
    fireEvent.click(screen.getByRole("checkbox", { name: /حدّد مقطع 3/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /حدّد مقطع 1/ }));
    fireEvent.click(screen.getByRole("button", { name: /مشاركة المحدد \(2\)/ }));
    expect(onShareMany).toHaveBeenCalledWith(["c1", "c3"]);
    fireEvent.click(screen.getByRole("button", { name: /تفريغ المحدد \(2\)/ }));
    expect(onTranscribeMany).toHaveBeenCalledWith(["c1", "c3"]);
  });

  it("«مسح كل المقاطع» ⇒ رسالة تأكيد الأول، و«أيوه امسح» بس هو اللي بيمسح", () => {
    const onDeleteMany = vi.fn();
    list([clip(2), clip(1)], { onDeleteMany });
    fireEvent.click(screen.getByRole("button", { name: /مسح كل المقاطع/ }));
    expect(onDeleteMany).not.toHaveBeenCalled();
    expect(screen.getByText(/تمسح 2 مقطع/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /أيوه امسح الكل/ }));
    expect(onDeleteMany).toHaveBeenCalledWith(["c1", "c2"]);
  });

  it("«رجوع» ⇒ مابيمسحش", () => {
    const onDeleteMany = vi.fn();
    list([clip(1)], { onDeleteMany });
    fireEvent.click(screen.getByRole("button", { name: /مسح كل المقاطع/ }));
    fireEvent.click(screen.getByRole("button", { name: /^رجوع$/ }));
    expect(onDeleteMany).not.toHaveBeenCalled();
  });

  it("من غير onShareMany ⇒ «مشاركة الكل» مابتظهرش", () => {
    list([clip(1)], { onShareMany: undefined });
    expect(screen.queryByRole("button", { name: /مشاركة الكل/ })).toBeNull();
  });
});

/* ─────────────────────────────── التوصيل في الصفحة ─────────────────────────────── */

describe("BatchPage — التوصيل", () => {
  it("ClipList واخد الزراير الجديدة (للكل)", () => {
    expect(BATCH).toMatch(/onTranscribeMany=\{\(ids\) => void transcribeMany\(ids\)\}/);
    expect(BATCH).toMatch(/onDeleteMany=\{\(ids\) => void deleteClips\(ids\)\}/);
    expect(BATCH).toMatch(/onShareMany=\{canShareClip \? \(ids\) => void shareClips\(ids\) : undefined\}/);
  });

  it("تفريغ الكل بالترتيب: كل المقاطع بتدخل الطابور بالدور (مقطع ١ الأول)", () => {
    const fn = BATCH.slice(BATCH.indexOf("const transcribeMany"), BATCH.indexOf("const settleBulk"));
    expect(fn).toMatch(/clipsInOrder\(/);
    expect(fn).toMatch(/for \(const id of bulkTranscribeIds\(targets\)\) void transcribeClip\(id\)/);
  });

  it("لما يخلصوا ⇒ الجدول بلوحاتهم كلهم (العامل بيقفل بـsettleBulk)", () => {
    const run = BATCH.slice(BATCH.indexOf("const runQueue"), BATCH.indexOf("const runTranscription"));
    expect(run).toMatch(/finally \{\s*workerRef\.current = false;\s*settleBulk\(\);/);
    expect(BATCH).toMatch(/combineClipEntries\(/);
    expect(BATCH).toMatch(/setTableGroup\(/);
  });

  it("تعديل الجدول المجمّع بيتحفظ في كل مقطع (saveTableToClips)", () => {
    expect(BATCH).toMatch(/const saveTableToClips = useCallback/);
    expect(BATCH).toMatch(/clipResultFromTable\(/);
  });

  it("«تصدير للسجلات» من جدول الكل ⇒ سؤال المسح (نعم يتمسحوا · لا يفضلوا)", () => {
    const ex = BATCH.slice(BATCH.indexOf("const exportToRecords"), BATCH.indexOf("const copyAll"));
    expect(ex).toMatch(/window\.confirm\(deleteAfterExportQuestion\(/);
    expect(ex).toMatch(/await deleteClips\(/);
  });

  it("تصدير المقطع الواحد كمان بيسأل (المالك ١٩ ديسمبر: «يسيبو علشان يشاركه»)", () => {
    const ex = BATCH.slice(BATCH.indexOf("const exportToRecords"), BATCH.indexOf("const copyAll"));
    expect(ex).toMatch(/if \(exportClipId && window\.confirm\(deleteAfterExportQuestion\(1\)\)\) \{/);
    // مابقاش فيه مسح من غير سؤال
    expect(ex).not.toMatch(/if \(exportClipId\) await deleteClip\(exportClipId\);/);
    // لأ ⇒ رسالة إن المقطع لسه موجود ويقدر يشاركه
    expect(ex).toMatch(/المقطع لسه على الموبايل/);
  });

  it("«مشاركة التسجيل» لجدول الكل بترتيب المقاطع", () => {
    expect(BATCH).toMatch(/onShareSheet\(entries, \{ keepOrder: !!tableGroupRef\.current \}\)/);
  });
});
