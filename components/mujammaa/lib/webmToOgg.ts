/**
 * ══════════════════════════════════════════════════════════════════════
 *  📦 WebM/Opus ⇒ Ogg/Opus — **إعادة تغليف** من غير ما الصوت يتلمس (١١ ديسمبر ٢٠٢٦)
 * ══════════════════════════════════════════════════════════════════════
 * «مشاركة» المقطع على واتساب «اكنه مسجله علي تسجيل الموبايل» (المالك). الأندرويد بيسجّل WebM/Opus (`BatchRecorder`)،
 * وواتساب مابيشغّلش WebM (بيوصل ملف مستند). Ogg/Opus هي صيغة الفويس نوت بتاعة واتساب نفسها ⇒ بنفكّ باكتات Opus من
 * الـWebM ونحطها **زي ما هي بالبايت** في صفحات Ogg (RFC 7845). مافيش فكّ ولا إعادة ضغط ⇒ سريع وخفيف على الذاكرة
 * والجودة هي هي.
 *
 * بيفهم شكل MediaRecorder في كروم/أندرويد: Segment وClusters **بحجم مجهول** (تسجيل حي) + SimpleBlock من غير lacing.
 * أي حاجة تانية (مش Opus · lacing · ملف بايظ) ⇒ `null` والمشاركة بتبعت الملف الأصلي.
 */

const ID_EBML = 0x1a45dfa3;
const ID_SEGMENT = 0x18538067;
const ID_CLUSTER = 0x1f43b675;
const ID_TRACKS = 0x1654ae6b;
const ID_TRACK_ENTRY = 0xae;
const ID_AUDIO = 0xe1;
const ID_BLOCK_GROUP = 0xa0;
const ID_TRACK_NUMBER = 0xd7;
const ID_CODEC_ID = 0x86;
const ID_CODEC_PRIVATE = 0x63a2;
const ID_CHANNELS = 0x9f;
const ID_SIMPLE_BLOCK = 0xa3;
const ID_BLOCK = 0xa1;

/** عناصر بندخل جوّاها بدل ما نعدّيها (الحجم المجهول بيبقى في دول بس) */
const MASTERS = new Set([ID_SEGMENT, ID_CLUSTER, ID_TRACKS, ID_TRACK_ENTRY, ID_AUDIO, ID_BLOCK_GROUP]);

interface VInt { value: number; len: number; unknown: boolean }

/** رقم EBML متغيّر الطول. `keepMarker` للـID (بيتقري ببت العلامة) */
function readVint(b: Uint8Array, i: number, keepMarker: boolean): VInt | null {
  if (i >= b.length) return null;
  const first = b[i];
  if (first === 0) return null;
  let len = 1;
  while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++;
  if (len > 8 || i + len > b.length) return null;
  let value = keepMarker ? first : first & (0xff >> len);
  let allOnes = value === (0xff >> len);
  for (let k = 1; k < len; k++) {
    value = value * 256 + b[i + k];
    if (b[i + k] !== 0xff) allOnes = false;
  }
  return { value, len, unknown: !keepMarker && allOnes };
}

/** عدد عينات باكت Opus (على ٤٨ كيلو) من بايت الـTOC — RFC 6716 §3.1 */
export function opusPacketSamples(p: Uint8Array): number {
  if (!p.length) return 0;
  const toc = p[0];
  const config = toc >> 3;
  let frame: number; // بالعينات على ٤٨ كيلو
  if (config < 12) frame = [480, 960, 1920, 2880][config & 3];        // SILK: 10/20/40/60ms
  else if (config < 16) frame = [480, 960][config & 1];               // Hybrid: 10/20ms
  else frame = [120, 240, 480, 960][config & 3];                      // CELT: 2.5/5/10/20ms
  const code = toc & 3;
  const count = code === 0 ? 1 : code === 3 ? (p.length > 1 ? p[1] & 0x3f : 0) : 2;
  return frame * count;
}

let CRC_TABLE: Uint32Array | null = null;
/** CRC-32 بتاع Ogg (poly 0x04C11DB7، من غير عكس، يبدأ بصفر) */
export function oggCrc32(data: Uint8Array): number {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n << 24;
      for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let crc = 0;
  for (let i = 0; i < data.length; i++) crc = ((crc << 8) ^ CRC_TABLE[((crc >>> 24) ^ data[i]) & 0xff]) >>> 0;
  return crc >>> 0;
}

interface Parsed { head: Uint8Array; packets: Uint8Array[] }

function parseWebmOpus(b: Uint8Array): Parsed | null {
  let i = 0;
  // لازم يبدأ بترويسة EBML
  const first = readVint(b, 0, true);
  if (!first || first.value !== ID_EBML) return null;

  // التراك الـOpus اللي لقيناه (أوبجكت مش متغيرات — بيتملى جوّه closeTrack)
  const found: { track: number; head: Uint8Array | null; channels: number } = { track: -1, head: null, channels: 1 };
  // التراك اللي بنقرا مواصفاته دلوقتي
  let curTrack = -1;
  let curCodec = "";
  let curPrivate: Uint8Array | null = null;
  let curChannels = 1;
  const closeTrack = () => {
    if (curTrack >= 0 && curCodec === "A_OPUS" && found.track < 0) {
      found.track = curTrack;
      found.head = curPrivate;
      found.channels = curChannels;
    }
    curTrack = -1;
    curCodec = "";
    curPrivate = null;
    curChannels = 1;
  };

  const packets: Uint8Array[] = [];
  while (i < b.length) {
    const id = readVint(b, i, true);
    if (!id) break;
    const size = readVint(b, i + id.len, false);
    if (!size) break;
    const start = i + id.len + size.len;

    if (id.value === ID_TRACK_ENTRY) closeTrack();
    if (id.value === ID_CLUSTER) closeTrack();

    if (MASTERS.has(id.value)) {
      i = start; // ادخل جوّاه
      continue;
    }
    if (size.unknown) return null; // عنصر عادي بحجم مجهول ⇒ مش فاهمينه
    const end = start + size.value;
    if (end > b.length) {
      // آخر جزء اتقطع (التسجيل وقف فجأة) ⇒ ناخد اللي قبله
      break;
    }
    const body = b.subarray(start, end);
    switch (id.value) {
      case ID_TRACK_NUMBER: {
        let n = 0;
        for (const x of body) n = n * 256 + x;
        curTrack = n;
        break;
      }
      case ID_CODEC_ID:
        curCodec = String.fromCharCode(...body).replace(/\0+$/, "");
        break;
      case ID_CODEC_PRIVATE:
        curPrivate = body;
        break;
      case ID_CHANNELS:
        curChannels = body.length ? body[body.length - 1] : 1;
        break;
      case ID_SIMPLE_BLOCK:
      case ID_BLOCK: {
        closeTrack();
        if (found.track < 0) return null;
        const tn = readVint(body, 0, false);
        if (!tn) return null;
        const flags = body[tn.len + 2];
        if (flags === undefined) return null;
        if (flags & 0x06) return null; // lacing — MediaRecorder مابيعملهوش
        if (tn.value === found.track) packets.push(body.subarray(tn.len + 3));
        break;
      }
    }
    i = end;
  }
  closeTrack();
  if (found.track < 0 || !packets.length) return null;
  const h = found.head;
  const validHead = !!h && h.length >= 19 && String.fromCharCode(...h.subarray(0, 8)) === "OpusHead";
  return { head: validHead && h ? h : defaultOpusHead(found.channels), packets };
}

/** OpusHead لو الـWebM مافيهوش (نادر) */
function defaultOpusHead(channels: number): Uint8Array {
  const h = new Uint8Array(19);
  h.set([..."OpusHead"].map((c) => c.charCodeAt(0)), 0);
  h[8] = 1;
  h[9] = channels;
  new DataView(h.buffer).setUint16(10, 312, true);
  new DataView(h.buffer).setUint32(12, 48000, true);
  return h;
}

function opusTags(): Uint8Array {
  const vendor = [..."qannas"].map((c) => c.charCodeAt(0));
  const t = new Uint8Array(8 + 4 + vendor.length + 4);
  t.set([..."OpusTags"].map((c) => c.charCodeAt(0)), 0);
  new DataView(t.buffer).setUint32(8, vendor.length, true);
  t.set(vendor, 12);
  return t; // عدد التعليقات = صفر
}

/** صفحة Ogg فيها باكتات كاملة (مافيش باكت بيتقسم على صفحتين) */
function oggPage(packets: Uint8Array[], granule: number, serial: number, seq: number, type: number): Uint8Array {
  const lacing: number[] = [];
  let bodyLen = 0;
  for (const p of packets) {
    let n = p.length;
    while (n >= 255) { lacing.push(255); n -= 255; }
    lacing.push(n);
    bodyLen += p.length;
  }
  const page = new Uint8Array(27 + lacing.length + bodyLen);
  const dv = new DataView(page.buffer);
  page.set([0x4f, 0x67, 0x67, 0x53], 0); // "OggS"
  page[4] = 0;
  page[5] = type;
  dv.setUint32(6, granule % 0x100000000, true);
  dv.setUint32(10, Math.floor(granule / 0x100000000), true);
  dv.setUint32(14, serial, true);
  dv.setUint32(18, seq, true);
  page[26] = lacing.length;
  page.set(lacing, 27);
  let off = 27 + lacing.length;
  for (const p of packets) { page.set(p, off); off += p.length; }
  dv.setUint32(22, oggCrc32(page), true);
  return page;
}

/** حد الصفحة: ~ثانية صوت أو ٢٥٥ سيجمنت (الأقل) */
const PAGE_MAX_SAMPLES = 48000;

/** WebM/Opus ⇒ Ogg/Opus. `null` = مش فاهمين الملف ⇒ ابعت الأصلي. */
export function webmOpusToOgg(webm: Uint8Array, serial = 0x71616e6e): Uint8Array<ArrayBuffer> | null {
  let parsed: Parsed | null;
  try {
    parsed = parseWebmOpus(webm);
  } catch {
    return null;
  }
  if (!parsed) return null;

  const pages: Uint8Array[] = [];
  let seq = 0;
  pages.push(oggPage([parsed.head], 0, serial, seq++, 0x02));
  pages.push(oggPage([opusTags()], 0, serial, seq++, 0x00));

  let granule = 0;
  let cur: Uint8Array[] = [];
  let curSegs = 0;
  let curSamples = 0;
  const flush = (last: boolean) => {
    if (!cur.length) return;
    pages.push(oggPage(cur, granule, serial, seq++, last ? 0x04 : 0x00));
    cur = [];
    curSegs = 0;
    curSamples = 0;
  };
  const { packets } = parsed;
  for (let k = 0; k < packets.length; k++) {
    const p = packets[k];
    const segs = Math.floor(p.length / 255) + 1;
    if (cur.length && (curSegs + segs > 255 || curSamples >= PAGE_MAX_SAMPLES)) flush(false);
    cur.push(p);
    curSegs += segs;
    const s = opusPacketSamples(p);
    curSamples += s;
    granule += s;
  }
  flush(true);

  let total = 0;
  for (const p of pages) total += p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of pages) { out.set(p, off); off += p.length; }
  return out;
}
