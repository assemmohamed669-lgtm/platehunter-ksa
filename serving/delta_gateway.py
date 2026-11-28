#!/usr/bin/env python3
"""
═══════════════════════════════════════════════════════════════════════
 🗜️➕ delta_gateway — Voice PRO يبعت **الصوت الجديد بس**، والنافذة تتبني هنا
═══════════════════════════════════════════════════════════════════════
المالك (٢٦ نوفمبر ٢٠٢٦): «البرنامج بيستهلك انترنت كتير جدا … ٥٢ جيجا» ⇒ «نفذ انت دة امر مني اهم حاجه انه ميأثرش لا علي
السيرفر ولا علي المناديب ولا علي الشغل».

Voice PRO بيبعت نافذة ٥.٤ث كل ١.٥ث ⇒ كل ثانية صوت بتطلع ~٣.٦ مرة. هنا الموبايل بيبعت **الجزء اللي ماتبعتش قبل كده** بس
(خام ٢٤-بت FLAC)، والوسيط ده:
  ١. بيحفظ صوت الجلسة بأرقام عيّناته (`sid` + المدى المطلق [u, b))
  ٢. بيبني النافذة [a, b) **بنفس تعلية الموبايل بالظبط** (`normalizePeak` + `floatToPcm16` في lib/wav.ts)
  ٣. بيسلّمها WAV لسيرفر اللوحات الشغّال (127.0.0.1:8761/transcribe) **زي ما بيستلمها من الموبايل النهارده**، ويرجّع رده
     زي ما هو.

🔴 **مابيلمسش سيرفر اللوحات** — عملية لوحدها على 8790 (مسار ‎/d/‎ على نفق المجمّع). أي حاجة ناقصة ⇒ ٤٠٩ والموبايل بيبعت
النافذة كاملة على الطريق القديم (`lib/voiceDelta.ts`). وقع ⇒ الموبايل بيرجع للقديم لوحده.

المقيس (١٣٧ نافذة ميدانية): الطلب ~٣٤٪ من الـWAV (القديم المضغوط ٥٩٪)، والنافذة اللي بتتبني مختلفة عن بتاعة الموبايل في
~٠.١٢٪ من العيّنات بـ١/٣٢٧٦٨ (تقريب ٢٤-بت) — أصغر من فرق سيرفر اللوحات نفسه بين طلبين متطابقين (تجميع الكارت).

POST /d/transcribe?sid=&a=&b=&u=&rate=   ترويسة X-Plate-Token (نفس توكن المناديب) · جسم FLAC ٢٤-بت للعيّنات [u, b)
POST /d/type?sid=&a=&b=&rate=            ترويسة Authorization: Bearer (نفس المفتاح) · **جسم فاضي** — سؤال النوع (كوهير)
GET  /d/health

🏷️ (المالك ٢٨ نوفمبر: «اة اعمل كدة وقيس وشوف اكتر حاجه نقدر ننزل فيها … من غير ما نخسر دقه البرنامج»)
سؤال النوع كان بيرفع النافذة كاملة تاني (٢–٣ مرات لكل لوحة ⇒ ~٣٥٪ من نت Voice PRO). صوتها هنا أصلاً ⇒ `/d/type` بيبني
**نفس النافذة** من صوت الجلسة ويسلّمها WAV لـ type_fwd (127.0.0.1:8762 — نفس اللي النفق بيوصّله النهارده). مش موجودة ⇒
٤٠٩ والموبايل بيسأل بالنافذة كاملة زي النهارده.

🎯 **نسخة طبق الأصل** (`&c=&h=`): كوهير طلع حسّاس لفرق التقريب الصغير (نفس النافذة مرتين ⇒ نفس النص ٤٠/٤٠، بس المبنية هنا ⇒
٣٧/٤٠). فالموبايل بيبعت آخر الجسم **تصحيحات** (`c` بايت: لكل عيّنة مختلفة varint المسافة + int8 الفرق — ~٢٠٠ بايت) و**بصمة**
(`h` = CRC32 لعيّنات النافذة بتاعته). الوسيط بيصحّح ويتأكد إن البصمة طابقت ⇒ **نفس بايتات الموبايل بالظبط** تروح للموديل
وكوهير. ماطابقتش ⇒ ٤١٢ ومابيبعتش حاجة (الموبايل يبعت كامل زي النهارده). من غير `h` ⇒ زي الأول بالحرف (للنسخ القديمة).
"""
from __future__ import annotations

import argparse
import io
import json
import os
import re
import sys
import threading
import time
import urllib.error
import zlib
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import numpy as np

try:
    import soundfile as sf
except Exception:  # الاختبارات المحلية بتحقن فك الترميز
    sf = None

TOKEN = os.environ.get("PLATE_JUDGE_TOKEN", "")
UPSTREAM = os.environ.get("DELTA_UPSTREAM", "http://127.0.0.1:8761/transcribe")
TYPE_UPSTREAM = os.environ.get("DELTA_TYPE_UPSTREAM", "http://127.0.0.1:8762/type")
SCALE24 = 8388607.0
MAX_WINDOW_S = 10.0
KEEP_S = 150.0              # صوت الجلسة اللي بيتحفظ (النافذة ٥.٤ث — والإعادة بتبعت كامل أصلاً)
IDLE_S = 300.0              # جلسة سكتت ٥ دقايق ⇒ تتمسح
MAX_SESSIONS = 500
WAIT_MISSING_S = 1.5        # طلبين في نفس الوقت ممكن يوصلوا بالعكس ⇒ نستنى الجزء الناقص شوية
SID_RE = re.compile(r"^[A-Za-z0-9_-]{8,64}$")

_DEFAULT_ORIGINS = [
    "https://platehunter-ksa.vercel.app",
    "capacitor://localhost", "ionic://localhost",
    "http://localhost", "https://localhost",
    "http://localhost:3000", "http://127.0.0.1:3000",
]
ALLOWED_ORIGINS = set(_DEFAULT_ORIGINS + [o.strip() for o in os.environ.get("SEG_ALLOWED_ORIGINS", "").split(",") if o.strip()])


# ═════════════════════════════════════════ نفس تعلية الموبايل بالظبط (lib/wav.ts)
def normalize_like_app(x32: np.ndarray) -> np.ndarray:
    """`normalizePeak(input, 0.97)` ثم `floatToPcm16` — نفس الحساب: الكسب double، التخزين float32، القصّ trunc."""
    x32 = np.asarray(x32, dtype=np.float32)
    peak = float(np.max(np.abs(x32))) if x32.size else 0.0
    if peak >= 0.0015 and 0.97 / peak > 1.02:
        y = (x32.astype(np.float64) * (0.97 / peak)).astype(np.float32)
    else:
        y = x32
    s = np.clip(y.astype(np.float64), -1.0, 1.0)
    return np.trunc(np.where(s < 0, s * 32768.0, s * 32767.0)).astype(np.int16)


def wav_bytes(pcm16: np.ndarray, rate: int) -> bytes:
    """نفس ترويسة `encodeWav` (٤٤ بايت، PCM ١٦-بت مونو)."""
    data = pcm16.astype("<i2").tobytes()
    h = bytearray()
    h += b"RIFF" + (36 + len(data)).to_bytes(4, "little") + b"WAVE"
    h += b"fmt " + (16).to_bytes(4, "little") + (1).to_bytes(2, "little") + (1).to_bytes(2, "little")
    h += int(rate).to_bytes(4, "little") + int(rate * 2).to_bytes(4, "little")
    h += (2).to_bytes(2, "little") + (16).to_bytes(2, "little")
    h += b"data" + len(data).to_bytes(4, "little")
    return bytes(h) + data


def decode_int24(raw: bytes) -> tuple[np.ndarray, int]:
    """FLAC/WAV ٢٤-بت ⇒ قيم ٢٤-بت صحيحة (int32) + المعدل."""
    a, rate = sf.read(io.BytesIO(raw), dtype="int32", always_2d=False)
    if a.ndim > 1:
        raise ValueError("mono only")
    return (a.astype(np.int64) >> 8).astype(np.int32), int(rate)


# ═════════════════════════════════════════════════════════ صوت الجلسات
class Session:
    def __init__(self):
        self.segs: list[tuple[int, np.ndarray]] = []   # (بداية مطلقة، عيّنات int24) — مرتّبة ومن غير تداخل
        self.last = time.time()
        self.cond = threading.Condition()

    def add(self, start: int, arr: np.ndarray) -> None:
        with self.cond:
            self.last = time.time()
            end = start + len(arr)
            keep: list[tuple[int, np.ndarray]] = []
            for s, a in self.segs:
                e = s + len(a)
                if e <= start or s >= end:
                    keep.append((s, a))
                    continue
                # الجديد بيغطّي جزء — نسيب اللي برّه بس (العيّنات نفسها في الحالتين)
                if s < start:
                    keep.append((s, a[: start - s]))
                if e > end:
                    keep.append((end, a[end - s:]))
            keep.append((start, arr))
            keep.sort(key=lambda t: t[0])
            # نلزق المتلاصق ونرمي القديم
            merged: list[tuple[int, np.ndarray]] = []
            for s, a in keep:
                if merged and merged[-1][0] + len(merged[-1][1]) == s:
                    ps, pa = merged[-1]
                    merged[-1] = (ps, np.concatenate([pa, a]))
                else:
                    merged.append((s, a))
            self.segs = merged
            self.cond.notify_all()

    def trim(self, rate: int) -> None:
        with self.cond:
            if not self.segs:
                return
            newest = self.segs[-1][0] + len(self.segs[-1][1])
            floor_ = newest - int(KEEP_S * rate)
            out = []
            for s, a in self.segs:
                e = s + len(a)
                if e <= floor_:
                    continue
                if s < floor_:
                    a, s = a[floor_ - s:], floor_
                out.append((s, a))
            self.segs = out

    def get(self, a: int, b: int) -> np.ndarray | None:
        for s, arr in self.segs:
            if s <= a and s + len(arr) >= b:
                return arr[a - s: b - s]
        return None

    def wait_get(self, a: int, b: int, timeout: float) -> np.ndarray | None:
        deadline = time.time() + timeout
        with self.cond:
            while True:
                got = self.get(a, b)
                if got is not None:
                    return got.copy()
                left = deadline - time.time()
                if left <= 0:
                    return None
                self.cond.wait(left)


SESSIONS: dict[str, Session] = {}
# 🔎 آخر الطلبات المرفوضة (٤٠٠) وسببها — من غير صوت ولا مفاتيح (الـquery فيه أرقام النافذة بس)
BAD_LOG: list[dict] = []


def note_bad(why: str, query: str, n: int, clen: int) -> None:
    STATS["bad"] += 1
    BAD_LOG.append({"t": time.strftime("%H:%M:%S"), "why": why, "q": query[:160], "got": n, "clen": clen})
    del BAD_LOG[:-30]
S_LOCK = threading.Lock()
STATS = {"req": 0, "served": 0, "missing": 0, "bad": 0, "up_err": 0, "bytes_in": 0, "bytes_win": 0,
         # 🏷️ أسئلة النوع (`/d/type`)
         "t_req": 0, "t_served": 0, "t_missing": 0, "t_busy": 0, "t_up_err": 0, "t_bytes_win": 0,
         # 🎯 طبق الأصل: اتصحّحت وطابقت البصمة · ماطابقتش (٤١٢)
         "exact": 0, "mismatch": 0}


def session(sid: str) -> Session:
    with S_LOCK:
        s = SESSIONS.get(sid)
        if s is None:
            if len(SESSIONS) >= MAX_SESSIONS:
                oldest = min(SESSIONS, key=lambda k: SESSIONS[k].last)
                SESSIONS.pop(oldest, None)
            s = SESSIONS[sid] = Session()
        return s


def sweeper() -> None:
    while True:
        time.sleep(30)
        now = time.time()
        with S_LOCK:
            for k in [k for k, v in SESSIONS.items() if now - v.last > IDLE_S]:
                SESSIONS.pop(k, None)


def build_pcm(sess: Session, a: int, b: int, wait_s: float = WAIT_MISSING_S) -> np.ndarray | None:
    raw = sess.wait_get(a, b, wait_s)
    if raw is None:
        return None
    x32 = (raw.astype(np.float64) / SCALE24).astype(np.float32)
    return normalize_like_app(x32)


def build_window(sess: Session, a: int, b: int, rate: int, wait_s: float = WAIT_MISSING_S) -> bytes | None:
    pcm = build_pcm(sess, a, b, wait_s)
    return None if pcm is None else wav_bytes(pcm, rate)


MAX_FIX_BYTES = 65536


def apply_fix(pcm: np.ndarray, fix: bytes) -> np.ndarray | None:
    """تصحيحات الموبايل (`encodeFix` في lib/voiceDeltaFix.ts): varint(المسافة) + int8(الفرق) لكل عيّنة. أي حاجة مش منطقية ⇒ None."""
    out = pcm.astype(np.int32)
    i, p, n = -1, 0, len(fix)
    while p < n:
        gap = shift = 0
        while True:
            if p >= n or shift > 28:
                return None
            byte = fix[p]
            p += 1
            gap |= (byte & 0x7F) << shift
            shift += 7
            if not byte & 0x80:
                break
        if p >= n or gap < 1:
            return None
        d = fix[p] - 256 if fix[p] > 127 else fix[p]
        p += 1
        i += gap
        if i >= len(out) or d == 0:
            return None
        out[i] += d
    if len(out) and (out.min() < -32768 or out.max() > 32767):
        return None
    return out.astype(np.int16)


def exact_pcm(pcm: np.ndarray, fix: bytes, h: str) -> np.ndarray | None:
    """تصحيح + تأكيد البصمة. None ⇒ مش نفس بايتات الموبايل (مابيتبعتش)."""
    fixed = apply_fix(pcm, fix)
    if fixed is None:
        return None
    try:
        want = int(h, 16)
    except Exception:
        return None
    return fixed if (zlib.crc32(fixed.astype("<i2").tobytes()) & 0xFFFFFFFF) == want else None


# ═════════════════════════════════════════════════════════════ HTTP
def forward(wav: bytes, token: str, agent: str, timeout: float = 30.0) -> tuple[int, bytes]:
    headers = {"Content-Type": "audio/wav", "X-Plate-Token": token}
    if agent:
        headers["X-Agent-Id"] = agent
    req = urllib.request.Request(UPSTREAM, data=wav, method="POST", headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def forward_type(wav: bytes, auth: str, timeout: float = 15.0) -> tuple[int, bytes]:
    """نفس الطلب اللي الموبايل بيبعته لـ type.qannas-ksa.com/type — بس النافذة مبنية هنا."""
    req = urllib.request.Request(TYPE_UPSTREAM, data=wav, method="POST",
                                 headers={"Content-Type": "audio/wav", "Authorization": auth})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def _cors(self):
        o = self.headers.get("Origin", "")
        if o and o in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", o)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "X-Plate-Token, Content-Type, X-Agent-Id, Authorization")
            self.send_header("Access-Control-Max-Age", "86400")

    def _send(self, code: int, body: bytes, ctype: str = "application/json; charset=utf-8"):
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Delta", "1")
        self.end_headers()
        self.wfile.write(body)

    def _json(self, code: int, obj) -> None:
        self._send(code, json.dumps(obj, ensure_ascii=False).encode("utf-8"))

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        if urlparse(self.path).path == "/d/health":
            with S_LOCK:
                n = len(SESSIONS)
            return self._json(200, {"ok": True, "sessions": n, **STATS, "bad_last": BAD_LOG[-12:]})
        return self._json(404, {"error": "not found"})

    def do_POST(self):
        p = urlparse(self.path)
        n = int(self.headers.get("Content-Length", 0) or 0)
        raw = self.rfile.read(n) if n else b""
        if p.path == "/d/type":
            return self._type(p, raw)
        if p.path != "/d/transcribe":
            return self._json(404, {"error": "not found"})
        STATS["req"] += 1
        if not TOKEN or self.headers.get("X-Plate-Token", "") != TOKEN:
            return self._json(401, {"error": "bad token"})
        q = parse_qs(p.query)
        clen = int(self.headers.get("Content-Length", 0) or 0)
        try:
            sid = q["sid"][0]
            a, b, u, rate = (int(q[k][0]) for k in ("a", "b", "u", "rate"))
            if not SID_RE.match(sid) or not (0 <= a <= u <= b) or not (8000 <= rate <= 48000):
                raise ValueError("range")
            if b - a > MAX_WINDOW_S * rate or b == a:
                raise ValueError("window")
            h = q["h"][0] if "h" in q else None          # 🎯 طبق الأصل
            c = int(q["c"][0]) if "c" in q else 0
            if c < 0 or c > len(raw) or c > MAX_FIX_BYTES:
                raise ValueError("fix")
        except Exception as e:
            note_bad("params:" + str(e)[:30], p.query, len(raw), clen)
            return self._json(400, {"error": "bad params"})
        fix = raw[len(raw) - c:] if c else b""
        raw = raw[: len(raw) - c] if c else raw
        sess = session(sid)
        if b > u:
            try:
                arr, r2 = decode_int24(raw)
            except Exception as e:
                note_bad("audio:" + type(e).__name__ + ":" + str(e)[:40], p.query, len(raw), clen)
                return self._json(400, {"error": "bad audio"})
            if r2 != rate or len(arr) != b - u:
                note_bad(f"len:{len(arr)}!={b - u}:r{r2}", p.query, len(raw), clen)
                return self._json(400, {"error": "length mismatch"})
            STATS["bytes_in"] += len(raw)
            sess.add(u, arr)
            sess.trim(rate)
        pcm = build_pcm(sess, a, b)
        if pcm is None:
            STATS["missing"] += 1
            return self._json(409, {"error": "missing"})
        if h is not None:
            pcm = exact_pcm(pcm, fix, h)
            if pcm is None:
                STATS["mismatch"] += 1
                return self._json(412, {"error": "mismatch"})
            STATS["exact"] += 1
        wav = wav_bytes(pcm, rate)
        STATS["bytes_win"] += len(wav)
        try:
            code, body = forward(wav, self.headers.get("X-Plate-Token", ""), self.headers.get("X-Agent-Id", ""))
        except Exception:
            STATS["up_err"] += 1
            return self._json(502, {"error": "upstream"})
        if code == 200:
            STATS["served"] += 1
        else:
            STATS["up_err"] += 1
        return self._send(code, body)

    def _type(self, p, body: bytes = b""):
        """🏷️ سؤال النوع من صوت الجلسة اللي هنا أصلاً — الموبايل مابيرفعش صوت."""
        STATS["t_req"] += 1
        auth = self.headers.get("Authorization", "")
        if not TOKEN or auth != "Bearer " + TOKEN:
            return self._json(401, {"error": "bad token"})
        q = parse_qs(p.query)
        fix = body
        try:
            sid = q["sid"][0]
            a, b, rate = (int(q[k][0]) for k in ("a", "b", "rate"))
            if not SID_RE.match(sid) or not (0 <= a < b) or not (8000 <= rate <= 48000) or b - a > MAX_WINDOW_S * rate:
                raise ValueError("range")
            if len(fix) > MAX_FIX_BYTES:
                raise ValueError("fix")
            h = q["h"][0] if "h" in q else None          # 🎯 طبق الأصل (الجسم = التصحيحات)
        except Exception as e:
            note_bad("tparams:" + str(e)[:30], p.query, len(fix), len(fix))
            return self._json(400, {"error": "bad params"})
        with S_LOCK:
            sess = SESSIONS.get(sid)          # مابنعملش جلسة جديدة — سؤال من غير صوت قبله = ٤٠٩
        pcm = build_pcm(sess, a, b) if sess is not None else None
        if pcm is None:
            STATS["t_missing"] += 1
            return self._json(409, {"error": "missing"})
        if h is not None:
            pcm = exact_pcm(pcm, fix, h)
            if pcm is None:
                STATS["mismatch"] += 1
                return self._json(412, {"error": "mismatch"})
            STATS["exact"] += 1
        wav = wav_bytes(pcm, rate)
        STATS["t_bytes_win"] += len(wav)
        try:
            code, body = forward_type(wav, auth)
        except Exception:
            STATS["t_up_err"] += 1
            return self._json(502, {"error": "upstream"})
        if code == 200:
            STATS["t_served"] += 1
        elif code == 503:
            STATS["t_busy"] += 1
        else:
            STATS["t_up_err"] += 1
        return self._send(code, body)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8790)
    ap.add_argument("--host", default="127.0.0.1")
    a = ap.parse_args()
    if not TOKEN:
        print("❌ PLATE_JUDGE_TOKEN مش موجود", flush=True)
        sys.exit(1)
    threading.Thread(target=sweeper, daemon=True).start()
    print(f"🗜️ delta_gateway على {a.host}:{a.port} ⇒ {UPSTREAM}", flush=True)
    ThreadingHTTPServer((a.host, a.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
