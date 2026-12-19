import { blockSheetShare, memberShareText } from "./memberShareGuard";
/**
 * share.ts — share a plate finding (text + photo) to WhatsApp / any app.
 *
 * Native (Capacitor): writes the image to the cache dir and opens the system
 * share sheet with the text + file attached. Web: uses the Web Share API with
 * the image file when the browser/OS supports file sharing, otherwise falls
 * back to a text-only wa.me link (URLs can't carry an image attachment).
 */

/** Build the WhatsApp/share caption for a wanted-plate finding. */
export function buildPlateShareText(opts: {
  plate: string;
  status?: string;                 // e.g. "متشيكة بالكاميرا"
  details?: [string, string][];    // [label, value] extra columns
  mapsLink?: string;
  dateText?: string;
}): string {
  const lines = [`🚗 لوحة مطلوبة: ${opts.plate}`];
  if (opts.status) lines.push(`✅ ${opts.status}`);
  for (const [k, v] of opts.details ?? []) {
    if (!String(v).trim()) continue;
    lines.push(`${k}: ${v}`);
  }
  if (opts.mapsLink) lines.push(`📍 الموقع: ${opts.mapsLink}`);
  if (opts.dateText) lines.push(`التاريخ: ${opts.dateText}`);
  return lines.join("\n");
}

/**
 * يشارك نص (نتيجة/لوحات) عبر **قائمة تطبيقات النظام** بدل ما يفتح واتساب مباشرة.
 *
 * المشكلة: رابط `https://wa.me/?text=...` بيتفتح على أي واتساب مسجّل تلقائياً —
 * فاللي عنده «واتساب أعمال» بيروحله على طول من غير ما يسأل. الحل: على الموبايل
 * نستخدم Share plugin (بيطلّع قائمة اختيار النظام: واتساب / واتساب أعمال / أي
 * تطبيق)؛ على الويب نستخدم Web Share API لو متاح؛ وإلا نرجع لرابط wa.me.
 */
/**
 * أقصى حجم آمن لنص المشاركة — **بالبايت مش بالحروف**.
 *
 * الحد الحقيقي اللي بيقطع مش حد واتساب (٦٥٬٥٣٦ حرف للرسالة — واسع)، ده حد
 * **نقل** النص من التطبيق للتطبيق:
 *  • آيفون (PWA): النص بيعدّي على share sheet بتاعة iOS، وبتقطع عند ~١٦ كيلوبايت
 *    **بايت** — من غير أي تنبيه. واتساب بيستلم الناقص وهو فاكره كامل.
 *  • أندرويد (APK): Intent، ميزانيته ~١ ميجا — مابيقطعش عند الأحجام دي.
 *
 * ⚠️ ليه بايت: العربي = **٢ بايت للحرف**، فحد الـ١٦ كيلوبايت بيسع ٨ آلاف حرف
 * عربي بس. الحارس القديم كان بيعدّ **حروف** (٦٠ ألف) فما كانش بيشوف المشكلة:
 * ٦٧ لوحة = ١٥٬٣٥٢ حرف (عدّت) لكن ٢٣٬٥٢٧ بايت (اتقصّت لـ٤٥ لوحة في صمت).
 *
 * ١٥ ألف بايت = هامش ~٨٪ تحت الحيطة.
 */
export const ANDROID_SHARE_MAX_BYTES = 500_000;

/**
 * حد الجزء الواحد على الآيفون — **بهامش واسع تحت الحيطة**.
 *
 * ⚠️ درس اتدفع تمنه: أول مرة حطّيته ١٥ ألف بايت، وده كان **فوق** الحيطة
 * الحقيقية (~١٣٬٧٠٠ بايت على جهاز المندوب). النتيجة: الجزء الأول اتبنى فيه ٤٩
 * سجل، آيفون قصّه عند ٤٥، والجزء التاني بدأ من ٥٠ — فضاعت ٤ لوحات في نص
 * القائمة من غير ما حد ياخد باله. الحيطة دي مقدَّرة بالرصد مش موثّقة، فممنوع
 * نلزق فيها: ٨ آلاف = أقل من نصّها.
 */
export const IOS_SHARE_PART_BYTES = 8_000;

/**
 * أقصى عدد سجلات في الجزء الواحد — حزام أمان تاني جنب حد البايت.
 * لو طلع إن الحيطة بتُحسب بعدد مختلف عن اللي إحنا فاهمينه، ده بيحمينا برضه.
 */
export const IOS_SHARE_PART_RECORDS = 25;

/** حد النقل للجهاز الحالي: الآيفون ضيّق، والأندرويد واسع (Intent ~١ ميجا). */
export function shareLimitBytes(): number {
  return isIosDevice() ? IOS_SHARE_PART_BYTES : ANDROID_SHARE_MAX_BYTES;
}

/** طول النص بالبايت في UTF-8 (العربي حرفه ٢ بايت، الإنجليزي ١). */
export function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(text).length;
  return unescape(encodeURIComponent(text)).length;   // احتياطي لبيئة قديمة
}

/** أكبر عدد **حروف** من بداية النص حجمه لسه تحت `maxBytes`. */
function charsWithinBytes(text: string, maxBytes: number): number {
  if (utf8ByteLength(text) <= maxBytes) return text.length;
  let lo = 0, hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (utf8ByteLength(text.slice(0, mid)) <= maxBytes) lo = mid; else hi = mid - 1;
  }
  // ماتقطعش بين زوج بديل (surrogate pair) — الإيموجي بيبقى نص حرف باظ.
  const prev = text.charCodeAt(lo - 1);
  if (lo > 0 && prev >= 0xd800 && prev <= 0xdbff) lo -= 1;
  return lo;
}

const RECORD_SEPARATOR = "\n\n──────────\n\n";

/**
 * يقصّ نص المشاركة لحد آمن **بالبايت** — عند حدود سجل مش في نص سجل — ويضيف
 * سطر بيقول للمندوب يستخدم «نسخ». من غير ده كان بيوصل ناقص في صمت.
 */
export function trimShareText(
  text: string,
  maxBytes = shareLimitBytes(),
): { text: string; trimmed: boolean } {
  if (utf8ByteLength(text) <= maxBytes) return { text, trimmed: false };
  const notice = "\n\n… القائمة أطول من إن زرار المشاركة يوصّلها كاملة — استخدم «نسخ الكل» والزقها في المحادثة.";
  const room = Math.max(0, maxBytes - utf8ByteLength(notice));
  const roomChars = charsWithinBytes(text, room);
  // اقطع عند آخر فاصل سجل جوه المساحة المتاحة؛ لو مفيش فاصل قريب اقطع مباشرة.
  const sep = text.lastIndexOf(RECORD_SEPARATOR, roomChars);
  const cut = sep > roomChars * 0.5 ? sep : roomChars;
  return { text: text.slice(0, cut).trimEnd() + notice, trimmed: true };
}

/**
 * ينسخ نص المشاركة **كامل** للحافظة — بدون أي قص.
 *
 * ده الطريق الوحيد اللي بيوصّل قائمة كبيرة في **رسالة واحدة**: الحافظة
 * مابتعدّيش على share sheet فمالهاش حيطة الـ١٦ كيلوبايت. بيرجع false بدل ما
 * يرمي لو الحافظة مش متاحة أو المتصفح رفض.
 */
export async function copyShareText(text: string): Promise<boolean> {
  // 🔒 مسئول المجموعة قافل مشاركة الشيتات / الموقع (lib/memberShareGuard.ts)
  if (blockSheetShare()) return false;
  text = memberShareText(text);
  try {
    const clip = (navigator as Navigator & { clipboard?: { writeText?: (t: string) => Promise<void> } }).clipboard;
    if (typeof clip?.writeText !== "function") return false;
    await clip.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// ── 📤 حد رسالة واتساب نفسها ─────────────────────────────────────────────────
/**
 * 🔴 **واتساب بيقص أي رسالة فوق ٤٠٩٦ بايت** — مقاس (المالك، ٢ أكتوبر ٢٠٢٦، أندرويد):
 * ٨٨ لوحة اتبعتت «واتساب» واتبعتت «نسخ الكل» ولزق، والاتنين وصلوا **٤٠٩٥ بايت + نص
 * حرف «ع»** (٢٤ لوحة، آخرها «العنوان: 61ك�») ومن غير «اقرأ المزيد». البرنامج كان
 * بيسلّم النص كامل؛ القص في واتساب. ده غير حد **النقل** (`ANDROID_SHARE_MAX_BYTES`
 * ~١ ميجا) — فالنقل بيوصّل كله وواتساب بيرمي الباقي.
 */
export const WHATSAPP_MESSAGE_MAX_BYTES = 4096;
/** حجم الرسالة الواحدة من القايمة الطويلة — تحت حد واتساب بهامش (~٨٥٪). */
export const SHARE_PART_BYTES = 3_500;
/** حزام أمان تاني بوحدة مختلفة: أقصى عدد لوحات في الرسالة الواحدة. */
export const SHARE_PART_RECORDS = 20;
/**
 * 🔑 الأجزاء للكل؟ اتجرّبت عند السوبر أدمن الأول، والمالك قال «ارفعه للكل»
 * (٢ أكتوبر ٢٠٢٦) ⇒ مفتوحة لكل المناديب. false = السوبر أدمن بس.
 */
export const SHARE_PARTS_FOR_ALL = true;

export type SharePartsMode = "share" | "copy";
export interface SharePartsRequest {
  parts: string[];
  title: string;
  /** «share» = زرار واتساب، «copy» = زرار «نسخ الكل» (الأساسي في الشاشة يختلف). */
  mode: SharePartsMode;
  /** بيتنادى لما الشاشة تتقفل: «shared» لو جزء واحد على الأقل اتبعت/اتنسخ. */
  done: (outcome: ShareOutcome) => void;
}

let partsSheet: ((req: SharePartsRequest) => void) | null = null;

/** شاشة الأجزاء (`SharePartsSheet`) بتسجّل نفسها هنا — بيرجّع دالة الإلغاء. */
export function registerSharePartsSheet(open: (req: SharePartsRequest) => void): () => void {
  partsSheet = open;
  return () => { if (partsSheet === open) partsSheet = null; };
}

/** الشاشة متركّبة ومفعّلة للمستخدم ده؟ */
export function hasSharePartsSheet(): boolean {
  return partsSheet !== null;
}

/** أجزاء رسالة واتساب — كل جزء تحت الحد ومنتهي بلوحة كاملة. */
export function whatsappParts(text: string): string[] {
  return splitShareText(text, SHARE_PART_BYTES, SHARE_PART_RECORDS);
}

/** أول وآخر رقم لوحة في الجزء («12. 🚗 …») — بيتعرض في الشاشة «اللوحات ١–١٥». */
export function partPlateRange(part: string): { from: number; to: number } | null {
  const nums = [...part.matchAll(/(?:^|\n)(\d+)\. /g)].map((m) => Number(m[1]));
  return nums.length ? { from: nums[0], to: nums[nums.length - 1] } : null;
}

/** يفتح شاشة الأجزاء لو النص أطول من رسالة واتساب — وإلا null (يمشي زي الأول). */
function openShareParts(text: string, title: string, mode: SharePartsMode): Promise<ShareOutcome> | null {
  const open = partsSheet;
  if (!open) return null;
  const parts = whatsappParts(text);
  if (parts.length <= 1) return null;
  return new Promise<ShareOutcome>((resolve) => open({ parts, title, mode, done: resolve }));
}

/**
 * «نسخ الكل» عشان يتلزق في واتساب: النص الطويل بيتقص في واتساب برضه وهو بيتلزق —
 * فبيفتح الأجزاء (انسخ جزء ← الزقه ← اللي بعده). القصير بيتنسخ كامل زي الأول.
 * بيرجّع «parts» لو فتح الأجزاء، وإلا نتيجة النسخ.
 */
export async function copyForWhatsApp(text: string, title = "نسخ الكل"): Promise<boolean | "parts"> {
  if (blockSheetShare()) return false;   // 🔒
  text = memberShareText(text);
  if (openShareParts(text, title, "copy")) return "parts";
  return copyShareText(text);
}

export async function shareTextViaChooser(
  rawText: string,
  dialogTitle = "مشاركة عبر",
): Promise<ShareOutcome> {
  if (blockSheetShare()) return "cancelled";   // 🔒 مسئول المجموعة قافل المشاركة
  rawText = memberShareText(rawText);           // 🔒📍 الموقع للمسئولين بس
  // 🔴 الرسالة الطويلة ⇐ أجزاء تحت حد واتساب (كل أزرار المشاركة النصية بتعدّي من هنا).
  const viaParts = openShareParts(rawText, dialogTitle, "share");
  if (viaParts) return viaParts;
  return shareOneText(rawText, dialogTitle);
}

/** رسالة واحدة عبر قائمة النظام — من غير تقسيم (الأجزاء نفسها بتتبعت بيه). */
export async function shareOneText(
  rawText: string,
  dialogTitle = "مشاركة عبر",
): Promise<ShareOutcome> {
  if (blockSheetShare()) return "cancelled";   // 🔒
  // حماية إجبارية لكل أزرار المشاركة النصية في التطبيق.
  const { text } = trimShareText(memberShareText(rawText));
  // ── Native (Capacitor): قائمة النظام ──────────────────────────────────────
  try {
    const { Capacitor } = await import("@capacitor/core");
    if (Capacitor.isNativePlatform()) {
      try {
        const { Share } = await import("@capacitor/share");
        await Share.share({ text, dialogTitle });
        return "shared";
      } catch (err: unknown) {
        const e = err as { name?: string; message?: string };
        if (e?.name === "AbortError" || /cancel/i.test(e?.message ?? "")) return "cancelled";
        // فشل حقيقي — نكمّل للويب/wa.me
      }
    }
  } catch {
    /* @capacitor/core غير متاح — عامله كويب */
  }

  // ── Web Share API (بيطلّع قائمة النظام في المتصفح كمان) ────────────────────
  try {
    const nav = navigator as Navigator & { share?: (d: { text?: string; title?: string }) => Promise<void> };
    if (typeof navigator !== "undefined" && typeof nav.share === "function") {
      await nav.share({ text });
      return "shared";
    }
  } catch (err: unknown) {
    if ((err as { name?: string })?.name === "AbortError") return "cancelled";
    /* fall through */
  }

  // ── Fallback: رابط واتساب النصي ────────────────────────────────────────────
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
  return "whatsapp-text";
}

/** Decode a base64 data URL into a Blob. Defaults to image/jpeg. */
export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(",");
  const head = dataUrl.slice(0, comma);
  const body = dataUrl.slice(comma + 1);
  const mime = head.match(/data:(.*?);/)?.[1] || "image/jpeg";
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

// ASCII-safe cache filename (Android FileProvider chokes on Arabic names).
function safeCacheName(filename: string): string {
  const dot = filename.lastIndexOf(".");
  const ext = (dot > 0 ? filename.slice(dot + 1) : "").replace(/[^a-zA-Z0-9]/g, "") || "jpg";
  return `plate-share.${ext}`;
}

export type ShareOutcome = "shared" | "whatsapp-text" | "cancelled";

/**
 * Share an image (data URL) plus a text caption. Prefers a real file share
 * (native sheet / Web Share API) so the photo is attached; falls back to a
 * text-only WhatsApp link when file sharing isn't available.
 */
export async function shareImageWithText(
  imageDataUrl: string,
  text: string,
  filename: string,
  title: string
): Promise<ShareOutcome> {
  if (blockSheetShare()) return "cancelled";   // 🔒
  text = memberShareText(text);
  // ── Native (Capacitor) ──────────────────────────────────────────────────
  try {
    const { Capacitor } = await import("@capacitor/core");
    if (Capacitor.isNativePlatform()) {
      try {
        const { Filesystem, Directory } = await import("@capacitor/filesystem");
        const { Share } = await import("@capacitor/share");
        const base64 = imageDataUrl.split(",")[1] ?? "";
        const { uri } = await Filesystem.writeFile({
          path: safeCacheName(filename),
          data: base64,
          directory: Directory.Cache,
        });
        await Share.share({ title, text, url: uri, dialogTitle: title });
        return "shared";
      } catch (err: unknown) {
        const e = err as { name?: string; message?: string };
        if (e?.name === "AbortError" || /cancel/i.test(e?.message ?? "")) return "cancelled";
        // real native failure — fall through to the web/text path
      }
    }
  } catch {
    /* @capacitor/core unavailable — treat as web */
  }

  // ── Web Share API with the image file ───────────────────────────────────
  try {
    const blob = dataUrlToBlob(imageDataUrl);
    const file = new File([blob], filename, { type: blob.type });
    const nav = navigator as Navigator & { canShare?: (d: { files?: File[] }) => boolean };
    if (typeof navigator !== "undefined" && nav.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text, title });
      return "shared";
    }
  } catch (err: unknown) {
    if ((err as { name?: string })?.name === "AbortError") return "cancelled";
    /* fall through to text-only */
  }

  // ── Fallback: WhatsApp text only (a URL can't attach the image) ──────────
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
  return "whatsapp-text";
}

/**
 * 🖼️ **كل الصور في مشاركة واحدة** — المالك (١١ أكتوبر ٢٠٢٦): «كذا ورقه صورة يتشاركو كلهم مرة واحده لان دلوقتي
 * بيتشاركو صورة بصورة». الموبايل: ملف لكل صورة في الكاش (أسماء مختلفة) و`Share.share({ files })` مرة واحدة
 * (أندرويد ACTION_SEND_MULTIPLE — موجودة في البلجن من غير APK جديد). المتصفّح: `navigator.share({ files })`.
 * جهاز مابيدعمش كذا ملف ⇒ «unsupported» (والمشاركة صورة صورة لسه موجودة).
 */
export async function shareImagesWithText(
  imageDataUrls: string[],
  text: string,
  filenames: string[],
  title: string
): Promise<ShareOutcome | "unsupported"> {
  if (blockSheetShare()) return "cancelled";   // 🔒
  text = memberShareText(text);
  // ── Native (Capacitor) ──────────────────────────────────────────────────
  try {
    const { Capacitor } = await import("@capacitor/core");
    if (Capacitor.isNativePlatform()) {
      try {
        const { Filesystem, Directory } = await import("@capacitor/filesystem");
        const { Share } = await import("@capacitor/share");
        const files: string[] = [];
        for (let i = 0; i < imageDataUrls.length; i++) {
          const ext = safeCacheName(filenames[i] ?? "").split(".").pop();
          const { uri } = await Filesystem.writeFile({
            path: `plate-share-${i + 1}.${ext}`,
            data: imageDataUrls[i].split(",")[1] ?? "",
            directory: Directory.Cache,
          });
          files.push(uri);
        }
        /**
         * 🔴 **من غير `text`** — بلاغ المالك (١٣ أكتوبر ٢٠٢٦): دوس «مشاركة كل
         * الصور مرة واحدة (٥)» ⇒ واتساب وصله **النص بس** «نتائج الفرز — ٥ صور»
         * والصور ماوصلتش.
         *
         * السبب: لما بنبعت نص **مع** ملفات، أندرويد بيعلّم الرسالة على إنها
         * «نص»، فالواتساب بيفتح مسار النص ويتجاهل الملفات. المشاركة العادية
         * (صورة واحدة) بتعدّي لأنها بتستعمل `url` مش `files`.
         *
         * الصور هي المطلوب؛ النص كان «نتائج الفرز — ٥ صور» وبس. العنوان
         * (`title`) بيفضل — بيروح في خانة الموضوع ومابيأثرش على النوع.
         */
        await Share.share({ title, files, dialogTitle: title });
        return "shared";
      } catch (err: unknown) {
        const e = err as { name?: string; message?: string };
        if (e?.name === "AbortError" || /cancel/i.test(e?.message ?? "")) return "cancelled";
        // real native failure — fall through to the web path
      }
    }
  } catch {
    /* @capacitor/core unavailable — treat as web */
  }

  // ── Web Share API with all the files ────────────────────────────────────
  try {
    const files = imageDataUrls.map((src, i) => {
      const blob = dataUrlToBlob(src);
      return new File([blob], filenames[i] ?? `image-${i + 1}.png`, { type: blob.type });
    });
    const nav = navigator as Navigator & { canShare?: (d: { files?: File[] }) => boolean };
    if (typeof navigator !== "undefined" && nav.canShare?.({ files })) {
      await navigator.share({ files, text, title });
      return "shared";
    }
  } catch (err: unknown) {
    if ((err as { name?: string })?.name === "AbortError") return "cancelled";
  }
  return "unsupported";
}

/** أرقام عربية-هندية (١٢٣) — عشان عنوان الجزء يبان بلغة الرسالة. */
export function arabicDigits(n: number): string {
  return String(n).replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
}

/**
 * يقسّم قائمة كبيرة لأجزاء، كل جزء تحت الحد الآمن ويتبعت كرسالة لوحده.
 *
 * ليه: على الآيفون القائمة الطويلة بتتقص عند ~١٦ كيلوبايت وهي رايحة لواتساب،
 * والنسخ ما نفعش مع كل الأجهزة. فبدل ما نوصّل ناقص، نبعت على مرتين (أو أكتر)
 * وكل رسالة كاملة. **الأندرويد مش محتاج ده** (حده ~١ ميجا) — شوف isIosDevice.
 *
 * القص بيحصل **عند حدود السجلات** بس، فمفيش سيارة بتتقسم على رسالتين. لو فيه
 * سجل واحد لوحده أكبر من الحد (نادر) بيتقطّع كآخر حل عشان مايكسرش الحد.
 * عنوان «جزء ن من م» بيتحط في **أول** الجزء عشان الرسالة تفضل منتهية بسجل كامل.
 */
export function splitShareText(
  text: string,
  maxBytes = IOS_SHARE_PART_BYTES,
  maxRecords = IOS_SHARE_PART_RECORDS,
): string[] {
  if (utf8ByteLength(text) <= maxBytes && text.split(RECORD_SEPARATOR).length <= maxRecords) return [text];
  const LABEL_ROOM = 60;                                  // مساحة «— جزء ن من م —»
  const room = Math.max(1, maxBytes - LABEL_ROOM);

  // (١) أي سجل أكبر من المساحة لوحده — نقطّعه **عند آخر سطر** جوّه المساحة: القايمة
  //     اللي سطر لكل لوحة (زي مشاركة الصوت المختصرة) مالهاش فواصل سجلات، فكانت
  //     بتتقطع في نص لوحة. سطر واحد أطول من الحد ⇒ عند حدود حروف كاملة زي الأول.
  //     القطع دي `cont` — كل واحدة رسالة لوحدها (مانحشرش بينها فاصل سجلات).
  const pieces: Array<{ text: string; cont: boolean }> = [];
  for (const block of text.split(RECORD_SEPARATOR)) {
    if (utf8ByteLength(block) <= room) { pieces.push({ text: block, cont: false }); continue; }
    let rest = block;
    while (utf8ByteLength(rest) > room) {
      const n = Math.max(1, charsWithinBytes(rest, room));
      const nl = rest.lastIndexOf("\n", n - 1);
      const cut = nl >= n * 0.5 ? nl : n;
      pieces.push({ text: rest.slice(0, cut), cont: true });
      rest = rest.slice(cut).replace(/^\n+/, "");
    }
    if (rest) pieces.push({ text: rest, cont: true });
  }

  // (٢) نلمّ السجلات في أجزاء — كل جزء بيمتلي لحد الحد وبعدين يبدأ جزء جديد.
  const parts: string[] = [];
  let cur = "";
  let curRecords = 0;
  for (const { text: piece, cont } of pieces) {
    if (cont) {
      if (cur) { parts.push(cur); cur = ""; curRecords = 0; }
      parts.push(piece);
      continue;
    }
    const merged = cur ? cur + RECORD_SEPARATOR + piece : piece;
    // الجزء بيقفل لو عدّى **أي** من الحدّين — البايت أو عدد السجلات.
    const full = utf8ByteLength(merged) > room || curRecords + 1 > maxRecords;
    if (cur && full) { parts.push(cur); cur = piece; curRecords = 1; }
    else { cur = merged; curRecords++; }
  }
  if (cur) parts.push(cur);

  const total = parts.length;
  return parts.map((part, i) => `— جزء ${arabicDigits(i + 1)} من ${arabicDigits(total)} —

${part}`);
}

/**
 * الجهاز آيفون/آيباد؟ التقسيم بيتطبّق عليه بس — الأندرويد حده ~١ ميجا فرسالة
 * واحدة بتوصل عنده كاملة، ومانحوّلهاش لرسالتين من غير سبب.
 *
 * آيباد من iPadOS 13 بيقول في الـuserAgent إنه «Macintosh» — فبنفرّقه باللمس.
 */
export function isIosDevice(
  ua: string = typeof navigator !== "undefined" ? navigator.userAgent : "",
  maxTouchPoints: number = typeof navigator !== "undefined" ? (navigator.maxTouchPoints ?? 0) : 0,
): boolean {
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  return /Macintosh/.test(ua) && maxTouchPoints > 1;
}
