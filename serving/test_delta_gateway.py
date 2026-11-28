#!/usr/bin/env python3
"""
اختبارات `delta_gateway.py` — من غير سيرفر لوحات ولا كوهير حقيقي (سيرفرين وهميين محليين).
التشغيل:  py -I serving/test_delta_gateway.py
"""
import importlib.util
import json
import os
import threading
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
os.environ["PLATE_JUDGE_TOKEN"] = "tok-123"


def load_gw():
    spec = importlib.util.spec_from_file_location("dg", os.path.join(HERE, "delta_gateway.py"))
    dg = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(dg)
    # فك ترميز وهمي: الجسم = int32 خام (بدل FLAC) — عشان الاختبار مايحتاجش soundfile
    dg.decode_int24 = lambda raw: (np.frombuffer(raw, "<i4").astype(np.int32), 16000)
    return dg


class Upstream(BaseHTTPRequestHandler):
    """سيرفر وهمي — بيسجّل اللي وصله ويرد بالكود المطلوب."""
    got: list = []
    code = 200
    reply = b'{"ok": true, "text": "\\u0648\\u0646\\u064a\\u062a"}'

    def log_message(self, *a):
        pass

    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0) or 0)
        body = self.rfile.read(n)
        type(self).got.append({"path": self.path, "body": body, "auth": self.headers.get("Authorization"),
                               "token": self.headers.get("X-Plate-Token"), "ctype": self.headers.get("Content-Type")})
        self.send_response(type(self).code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(type(self).reply)))
        self.end_headers()
        self.wfile.write(type(self).reply)


def serve(handler):
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def call(port, path, body=b"", headers=None, method="POST"):
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=body if method == "POST" else None,
                                 method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, r.read(), dict(r.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read(), dict(e.headers)


class TypeUp(Upstream):
    got = []


class PlateUp(Upstream):
    got = []
    reply = b'{"plate": "", "accepted": false}'


class GatewayTypeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.type_up = serve(TypeUp)
        cls.plate_up = serve(PlateUp)
        cls.dg = load_gw()
        cls.dg.UPSTREAM = f"http://127.0.0.1:{cls.plate_up.server_port}/transcribe"
        cls.dg.TYPE_UPSTREAM = f"http://127.0.0.1:{cls.type_up.server_port}/type"
        cls.dg.WAIT_MISSING_S = 0.2
        cls.gw = serve(cls.dg.Handler)
        cls.port = cls.gw.server_port
        rng = np.random.default_rng(1)
        cls.raw = (rng.standard_normal(16000 * 6) * 0.05 * cls.dg.SCALE24).astype(np.int32)

    def setUp(self):
        TypeUp.got.clear(); PlateUp.got.clear(); TypeUp.code = 200

    def store(self, sid, a, b):
        """نفس اللي الموبايل بيعمله: [a, b) كله جديد ⇒ الوسيط يحفظه."""
        body = self.raw[a:b].astype("<i4").tobytes()
        code, _, _ = call(self.port, f"/d/transcribe?sid={sid}&a={a}&b={b}&u={a}&rate=16000", body, {"X-Plate-Token": "tok-123"})
        self.assertEqual(code, 200)

    def test_type_uses_stored_audio_and_forwards_same_window(self):
        sid = "sessAAAA1111"
        self.store(sid, 0, 86400)
        code, body, _ = call(self.port, f"/d/type?sid={sid}&a=0&b=86400&rate=16000", b"", {"Authorization": "Bearer tok-123"})
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(body)["text"], "ونيت")
        self.assertEqual(len(TypeUp.got), 1)
        sent = TypeUp.got[0]
        self.assertEqual(sent["path"], "/type")
        self.assertEqual(sent["auth"], "Bearer tok-123")
        self.assertEqual(sent["ctype"], "audio/wav")
        # نفس النافذة بالبايت اللي اتبعتت لسيرفر اللوحات للمدى ده
        self.assertEqual(sent["body"], PlateUp.got[0]["body"])

    def test_type_sub_range_of_stored_audio(self):
        sid = "sessBBBB2222"
        self.store(sid, 0, 86400)
        self.store(sid, 86400, 96000)
        code, _, _ = call(self.port, f"/d/type?sid={sid}&a=24000&b=96000&rate=16000", b"", {"Authorization": "Bearer tok-123"})
        self.assertEqual(code, 200)
        expect = self.dg.build_window(self.dg.SESSIONS[sid], 24000, 96000, 16000, wait_s=0)
        self.assertEqual(TypeUp.got[0]["body"], expect)

    def test_unknown_session_or_missing_audio_is_409_and_nothing_forwarded(self):
        code, _, _ = call(self.port, "/d/type?sid=nosuchsess99&a=0&b=1000&rate=16000", b"", {"Authorization": "Bearer tok-123"})
        self.assertEqual(code, 409)
        sid = "sessCCCC3333"
        self.store(sid, 0, 16000)
        code, _, _ = call(self.port, f"/d/type?sid={sid}&a=0&b=32000&rate=16000", b"", {"Authorization": "Bearer tok-123"})
        self.assertEqual(code, 409)
        self.assertEqual(TypeUp.got, [])

    def test_type_does_not_create_sessions(self):
        before = len(self.dg.SESSIONS)
        call(self.port, "/d/type?sid=ghostsess777&a=0&b=1000&rate=16000", b"", {"Authorization": "Bearer tok-123"})
        self.assertEqual(len(self.dg.SESSIONS), before)

    def test_bad_or_missing_key_is_401(self):
        sid = "sessDDDD4444"
        self.store(sid, 0, 16000)
        for h in ({}, {"Authorization": "Bearer wrong"}, {"Authorization": "tok-123"}):
            code, _, _ = call(self.port, f"/d/type?sid={sid}&a=0&b=16000&rate=16000", b"", h)
            self.assertEqual(code, 401)
        self.assertEqual(TypeUp.got, [])

    def test_bad_params_are_400(self):
        for q in ("sid=bad!&a=0&b=10&rate=16000", "sid=sessEEEE5555&a=10&b=5&rate=16000",
                  "sid=sessEEEE5555&a=0&b=0&rate=16000", "sid=sessEEEE5555&a=0&b=999999&rate=16000",
                  "sid=sessEEEE5555&a=0&b=10&rate=99"):
            code, _, _ = call(self.port, f"/d/type?{q}", b"", {"Authorization": "Bearer tok-123"})
            self.assertEqual(code, 400, q)

    def test_busy_type_server_passes_503_through(self):
        sid = "sessFFFF6666"
        self.store(sid, 0, 16000)
        TypeUp.code = 503
        code, _, _ = call(self.port, f"/d/type?sid={sid}&a=0&b=16000&rate=16000", b"", {"Authorization": "Bearer tok-123"})
        self.assertEqual(code, 503)

    def test_cors_allows_authorization_header(self):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}/d/type", method="OPTIONS",
                                     headers={"Origin": "https://platehunter-ksa.vercel.app"})
        with urllib.request.urlopen(req, timeout=5) as r:
            allow = r.headers.get("Access-Control-Allow-Headers", "")
        self.assertIn("Authorization", allow)

    def test_health_reports_type_counters(self):
        code, body, _ = call(self.port, "/d/health", method="GET")
        j = json.loads(body)
        for k in ("t_req", "t_served", "t_missing", "t_busy", "t_up_err", "t_bytes_win"):
            self.assertIn(k, j)

    def test_transcribe_with_empty_body_when_nothing_new(self):
        """b == u (كله اتبعت قبل كده) ⇒ جسم فاضي — لازم يشتغل (ده اللي الموبايل هيبعته بعد الإصلاح)."""
        sid = "sessGGGG7777"
        self.store(sid, 0, 86400)
        code, _, _ = call(self.port, f"/d/transcribe?sid={sid}&a=8000&b=86400&u=86400&rate=16000", b"", {"X-Plate-Token": "tok-123"})
        self.assertEqual(code, 200)


if __name__ == "__main__":
    unittest.main(verbosity=1)
