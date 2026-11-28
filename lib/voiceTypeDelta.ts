/**
 * ══════════════════════════════════════════════════════════════════════
 *  🏷️ سؤال النوع (كوهير) **من غير ما الموبايل يرفع الصوت تاني** (المالك ٢٨ نوفمبر ٢٠٢٦)
 * ══════════════════════════════════════════════════════════════════════
 * المالك: «اة اعمل كدة وقيس وشوف اكتر حاجه نقدر ننزل فيها في حجم استخدام النت من غير ما نخسر دقه البرنامج او حاجه تتأثر».
 *
 * كل لوحة متأكدة بتتسأل عن نوعها بـ٢–٣ نوافذ (`followUpAsks`)، وكل سؤال كان بيرفع النافذة **كاملة** (FLAC ~١٠٠ك) — مع إن
 * نفس النافذة دي لسه متبعتة للوسيط («الجديد بس» — `lib/voiceDelta.ts`). محاكاة ٢٤ ساعة حقيقية: ~٠.٣٥ سؤال لكل نافذة ⇒
 * ~٣٥٪ من نت Voice PRO كله.
 *
 * هنا الموبايل بيبعت **مدى النافذة بس** (`sid` + [a, b))، و`serving/delta_gateway.py` (`/d/type`) بيبني نفس النافذة بالبايت
 * اللي بيسلّمها لسيرفر اللوحات، ويسأل كوهير بيها (127.0.0.1:8762 — نفس اللي `type.qannas-ksa.com` بيوصّله).
 *
 * 🛟 الصوت مش عند الوسيط (٤٠٩) ⇒ نفس السؤال بالنافذة كاملة زي النهارده · الوسيط مش رادد/أي كود تاني ⇒ القديم + دقيقة ·
 * كوهير مزحوم (٥٠٣) ⇒ «مزحوم» زي النهارده بالظبط (مانرفعش نفس الطلب تاني لنفس السيرفر المزحوم).
 */

/**
 * 🟢 للكل — المالك (٢٩ نوفمبر ٢٠٢٦) بعد المراجعة: «لو ملقتش فيه اي تأثير سلبي … انشر للكل». مقيس: ١٢٠/١٢٠ نفس النص بالحرف،
 * والسؤال عبر الوسيط ~٠.٤ث (المهلة ٤ث). الرجوع: هنا `false`، أو وقّف الوسيط ⇒ كل سؤال على الطريق القديم لوحده.
 */
export const VOICE_TYPE_DELTA_FOR_ALL = true;

export function voiceTypeDeltaFor(isSuper: boolean): boolean {
  return VOICE_TYPE_DELTA_FOR_ALL || isSuper === true;
}

/** مسار ‎/d/type‎ على نفق المجمّع ⇒ 127.0.0.1:8790 (`serving/delta_gateway.py`) */
export const TYPE_DELTA_URL = "https://batch.qannas-ksa.com/d/type";
/** مهلة طلب الوسيط — السؤال كله ٨ث (`TYPE_ASK_TIMEOUT_MS`) ⇒ يفضل وقت للطريق القديم */
export const TYPE_DELTA_TIMEOUT_MS = 4_000;
/** الوسيط مش تمام ⇒ مانجرّبهوش تاني قبل دقيقة */
export const TYPE_DELTA_OFF_MS = 60_000;

/**
 * مدى النافذة عند الوسيط — نفس أرقام «الجديد بس» (`mic.sliceRaw`). `fix`/`h` = 🎯 طبق الأصل (`lib/voiceDeltaFix.ts`): التصحيح
 * والبصمة ⇒ كوهير بيسمع نفس بايتات الموبايل بالظبط.
 */
export interface TypeDeltaRef { sid: string; a: number; b: number; rate: number; fix?: Uint8Array; h?: string }

export function typeDeltaUrl(base: string, r: TypeDeltaRef): string {
  const exact = r.h ? `&c=${r.fix?.length ?? 0}&h=${r.h}` : "";
  return `${base}?sid=${encodeURIComponent(r.sid)}&a=${r.a}&b=${r.b}&rate=${r.rate}${exact}`;
}

export type TypeDeltaOutcome = "use" | "busy" | "missing" | "down";

/** `null` = النت/المهلة. */
export function typeDeltaOutcome(status: number | null): TypeDeltaOutcome {
  if (status === null) return "down";
  if (status >= 200 && status < 300) return "use";
  if (status === 503) return "busy";
  if (status === 409) return "missing";
  return "down";
}

export class TypeDeltaGate {
  private offUntil = 0;
  usable(now: number): boolean {
    return now >= this.offUntil;
  }
  down(now: number): void {
    this.offUntil = now + TYPE_DELTA_OFF_MS;
  }
}

/** طلب الوسيط — جسمه فاضي. أي استثناء/مهلة ⇒ `null` (مابيرميش). */
export async function postTypeDelta(
  ref: TypeDeltaRef,
  token: string,
  o: { fetchImpl?: typeof fetch; timeoutMs?: number; signal?: AbortSignal; base?: string } = {},
): Promise<Response | null> {
  const ac = new AbortController();
  const onOuter = () => { try { ac.abort(); } catch { /* ignore */ } };
  const timer = setTimeout(onOuter, o.timeoutMs ?? TYPE_DELTA_TIMEOUT_MS);
  try {
    if (o.signal?.aborted) return null;
    o.signal?.addEventListener("abort", onOuter);
    const f = o.fetchImpl ?? fetch;
    const body = ref.h && ref.fix && ref.fix.length ? new Blob([ref.fix as BlobPart], { type: "application/octet-stream" }) : undefined;
    return await f(typeDeltaUrl(o.base ?? TYPE_DELTA_URL, ref), {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      ...(body ? { body } : {}),
      signal: ac.signal,
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    try { o.signal?.removeEventListener("abort", onOuter); } catch { /* ignore */ }
  }
}

/** عدّاد الجلسة للصندوق (`rv2-type-bytes`): النوافذ اللي كانت هتترفع · اللي اترفع فعلاً · كام سؤال عبر الوسيط. */
export class TypeNetBytes {
  asks = 0;
  viaDelta = 0;
  wav = 0;
  sent = 0;
  add(wavSize: number, sentSize: number, viaDelta: boolean): void {
    this.asks++;
    if (viaDelta) this.viaDelta++;
    this.wav += wavSize;
    this.sent += sentSize;
  }
  snapshot(): { asks: number; delta: number; wavKB: number; sentKB: number; pct: number } {
    return {
      asks: this.asks,
      delta: this.viaDelta,
      wavKB: Math.round(this.wav / 1024),
      sentKB: Math.round(this.sent / 1024),
      pct: this.wav ? Math.round((100 * this.sent) / this.wav) : 100,
    };
  }
}
