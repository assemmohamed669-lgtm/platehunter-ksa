/**
 * ══════════════════════════════════════════════════════════════════════
 *  📤 «مشاركة» مقطع من «التسجيل» على واتساب — زي تسجيل الموبايل (١١ ديسمبر ٢٠٢٦)
 * ══════════════════════════════════════════════════════════════════════
 * المالك: «قدام كل مقطع المندوب بيسجله يقدر يعمل للمقطع دة مشاركه بحيث ان المندوب يقدر يشارك المقطع دة علي واتس اب
 * اكنه مسجله علي تسجيل الموبايل زي ما كان بيعمل الاول … يبعت المقطع لحد يراجع ورا البرنامج للتسجيلات اللي هو بيعملها».
 *
 *  · الآيفون بيسجّل m4a ⇒ بيتبعت زي ما هو.
 *  · الأندرويد بيسجّل WebM/Opus (واتساب مابيشغّلوش) ⇒ Ogg/Opus بنفس الباكتات (`webmToOgg.ts`). فشل ⇒ الأصلي.
 *  · الاسم «تسجيل 11-12-2026 10.25 مقطع 3.m4a» (نفس شكل «مشاركة التسجيل»). الموبايل يجرّب الاسم العربي الأول، ولو رمى
 *    غلط يعيد باسم إنجليزي آمن — زي الإكسيل (`shareExcelBlob` keepName).
 */
import { webmOpusToOgg } from "./webmToOgg";

export interface ClipShareFormat { ext: string; type: string; remux: boolean }

/** الصيغة اللي هتتبعت من نوع التسجيل */
export function clipShareFormat(mime: string): ClipShareFormat {
  const m = (mime || "").toLowerCase();
  if (m.includes("mp4") || m.includes("aac") || m.includes("m4a")) return { ext: "m4a", type: "audio/mp4", remux: false };
  if (m.includes("ogg")) return { ext: "ogg", type: "audio/ogg", remux: false };
  // WebM (أو مش معروف — الأندرويد) ⇒ نحاول نغلّفه Ogg
  return { ext: "ogg", type: "audio/ogg", remux: true };
}

const p2 = (n: number) => String(n).padStart(2, "0");

/** «تسجيل 11-12-2026 10.25 مقطع 3.m4a» — من غير الحروف الممنوعة في أسماء الملفات */
export function clipShareFileName(clip: { startEpoch: number; label?: string | null }, ext: string): string {
  const at = new Date(clip.startEpoch);
  const label = String(clip.label ?? "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/\s+/g, " ").trim();
  const when = `${p2(at.getDate())}-${p2(at.getMonth() + 1)}-${at.getFullYear()} ${p2(at.getHours())}.${p2(at.getMinutes())}`;
  return `تسجيل ${when}${label ? ` ${label}` : ""}.${ext}`;
}

/** الصوت اللي هيتبعت فعلاً: m4a زي ما هو · WebM ⇒ Ogg (لو اتفهم) */
export async function clipShareBlob(audio: Blob): Promise<{ blob: Blob; ext: string }> {
  const f = clipShareFormat(audio.type);
  if (!f.remux) return { blob: new Blob([audio], { type: f.type }), ext: f.ext };
  const ogg = webmOpusToOgg(new Uint8Array(await audio.arrayBuffer()));
  if (ogg) return { blob: new Blob([ogg], { type: "audio/ogg" }), ext: "ogg" };
  return { blob: audio, ext: "webm" }; // مش فاهمينه ⇒ الأصلي (أحسن من ولا حاجة)
}

/** اسم الكاش: نفس الاسم العربي من غير الحروف الممنوعة */
function keptName(filename: string): string {
  return filename.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/\s+/g, " ").trim();
}

/**
 * يفتح قايمة المشاركة بملف الصوت (واتساب وغيره). `"cancelled"` = المندوب قفل القايمة.
 * الويب: Web Share بالملف، ولو مش متاح ⇒ تنزيل.
 */
export async function shareClipAudio(blob: Blob, filename: string, title = "تسجيل"): Promise<"shared" | "cancelled" | "downloaded"> {
  const { Capacitor } = await import("@capacitor/core");
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import("@capacitor/filesystem");
    const { Share } = await import("@capacitor/share");
    const { toSafeCacheFilename, blobToBase64 } = await import("@/lib/excel");
    const { writeBlobInChunks } = await import("@/lib/nativeFile");
    const names = [keptName(filename), toSafeCacheFilename(filename)];
    for (let i = 0; i < names.length; i++) {
      try {
        const uri = await writeBlobInChunks(
          Filesystem as unknown as Parameters<typeof writeBlobInChunks>[0],
          Directory.Cache,
          names[i],
          blob,
          blobToBase64,
        );
        await Share.share({ title, url: uri, dialogTitle: title });
        return "shared";
      } catch (err) {
        const e = err as { name?: string; message?: string };
        if (e?.name === "AbortError" || /cancel/i.test(e?.message ?? "")) return "cancelled";
        if (i === names.length - 1) throw err;
      }
    }
  }

  const file = new File([blob], filename, { type: blob.type });
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return "shared";
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "downloaded";
}

/**
 * 📚 «مشاركة الكل» / «مشاركة المحدد» (المالك ١٩ ديسمبر ٢٠٢٦): كل المقاطع في قايمة مشاركة **واحدة** بالترتيب (مقطع ١ الأول).
 * الموبايل: كل ملف بيتكتب في الكاش (الاسم العربي الأول، ولو رمى غلط ⇒ الاسم الآمن) وبعدين `Share.share({ files })`.
 * الويب: Web Share بالملفات، ولو مش متاح ⇒ تنزيل كل ملف.
 */
export async function shareClipAudios(
  items: ReadonlyArray<{ blob: Blob; filename: string }>,
  title = "تسجيل"
): Promise<"shared" | "cancelled" | "downloaded"> {
  if (items.length === 0) return "cancelled";
  const { Capacitor } = await import("@capacitor/core");
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import("@capacitor/filesystem");
    const { Share } = await import("@capacitor/share");
    const { toSafeCacheFilename, blobToBase64 } = await import("@/lib/excel");
    const { writeBlobInChunks } = await import("@/lib/nativeFile");
    const uris: string[] = [];
    for (const it of items) {
      const names = [keptName(it.filename), toSafeCacheFilename(it.filename)];
      for (let i = 0; i < names.length; i++) {
        try {
          uris.push(
            await writeBlobInChunks(
              Filesystem as unknown as Parameters<typeof writeBlobInChunks>[0],
              Directory.Cache,
              names[i],
              it.blob,
              blobToBase64,
            ),
          );
          break;
        } catch (err) {
          if (i === names.length - 1) throw err;
        }
      }
    }
    try {
      await Share.share({ title, files: uris, dialogTitle: title });
      return "shared";
    } catch (err) {
      const e = err as { name?: string; message?: string };
      if (e?.name === "AbortError" || /cancel/i.test(e?.message ?? "")) return "cancelled";
      throw err;
    }
  }

  const files = items.map((it) => new File([it.blob], it.filename, { type: it.blob.type }));
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (nav.canShare?.({ files })) {
    try {
      await navigator.share({ files, title });
      return "shared";
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return "cancelled";
    }
  }
  for (const it of items) {
    const url = URL.createObjectURL(it.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = it.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  return "downloaded";
}
