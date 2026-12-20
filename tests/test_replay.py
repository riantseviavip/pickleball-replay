"""Run with python3 -m unittest discover -s tests. Never calls a paid service."""
import http.client
import json
import threading
import unittest
from unittest.mock import patch

import coach
import start


def sample():
    return dict(duration=7.5, demo=False, players=[
        {**dict.fromkeys(coach.PERCENT, 74), **dict.fromkeys(coach.COUNTS, 2)}
        for i in range(4)
    ])


class ReplayTests(unittest.TestCase):
    def setUp(self):
        self.server = start.make_server(0, "unit-test-placeholder")
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def request(self, path, data=None, **headers):
        conn = http.client.HTTPConnection(self.server.host, timeout=3)
        head = {"Content-Type": "application/json", "X-Replay-Action": "coach",
                "Origin": "http://" + self.server.host, **headers}
        conn.request("POST" if data is not None else "GET", path,
                     json.dumps(data) if data is not None else None, head)
        result = conn.getresponse()
        body = result.read()
        conn.close()
        return result.status, body

    def test_static_routes(self):
        for path in ("/", "/api/status", "/bundle", *start.STATIC):
            status, page = self.request(path)
            self.assertEqual(status, 200)
            self.assertNotIn(self.server.key.encode(), page)
        for path in ("/.env", "/coach.py", "/.git/config", "/video.mp4"):
            self.assertEqual(self.request(path)[0], 404)
        self.assertEqual(self.request("/", Host="example.org")[0], 403)

    def test_portable_template(self):
        page = start.bundle()
        self.assertNotIn(b'="web/', page)
        self.assertIn(b"MIT License", page)
        self.assertEqual(page.count(b'<script type="application/json" id="pack">null</script>'), 1)

    @patch("start.coach")
    def test_no_unintended_requests(self, mock):
        for header in ({"Origin": "null"}, {"X-Replay-Action": ""}, {"Content-Type": "text/plain"}):
            self.assertEqual(self.request("/api/coach", sample(), **header)[0], 403)
        self.assertEqual(self.request("/api/coach", "x" * 5000)[0], 413)
        self.assertEqual(self.request("/api/coach", dict(sample(), name="Someone"))[0], 400)
        self.assertEqual(self.request("/api/coach", sample()["players"])[0], 400)
        self.server.key = ""
        self.assertEqual(self.request("/api/coach", sample())[0], 409)
        mock.assert_not_called()

    def test_numeric_only(self):
        for key, value in (("near", 101), ("cover", -1), ("shots", True), ("level", "text"),
                           ("name", "Someone"), ("errors", None)):
            data = sample()
            data["players"][2][key] = value
            self.assertFalse(coach.valid_summary(data))
        data = sample()
        data["players"][2]["near"] = None
        self.assertTrue(coach.valid_summary(data))
        data["players"].pop()
        self.assertFalse(coach.valid_summary(data))

    @patch("coach.http.client.HTTPSConnection")
    def test_one_request_with_only_reviewed_stats(self, https):
        conn = https.return_value
        response = conn.getresponse.return_value
        response.status = 200
        response.read.return_value = json.dumps({"status": "completed", "output": [
            {"type": "message", "content": [{"type": "output_text", "text": "ok"}]}
        ]}).encode()
        status, body = self.request("/api/coach", sample())
        self.assertEqual((status, json.loads(body)), (200, {"text": "ok"}))
        https.assert_called_once_with("api.openai.com", timeout=60)
        conn.request.assert_called_once()
        method, route, raw, headers = conn.request.call_args.args
        self.assertEqual((method, route), ("POST", "/v1/responses"))
        self.assertEqual(headers["Authorization"], "Bearer " + self.server.key)
        payload = json.loads(raw)
        self.assertIs(payload["store"], False)
        self.assertEqual(json.loads(payload["input"]), sample())
        self.assertNotIn(self.server.key.encode(), raw)
        conn.close.assert_called_once()

    @patch("coach.http.client.HTTPSConnection")
    def test_provider_error_is_not_repeated_or_echoed(self, https):
        conn = https.return_value
        conn.getresponse.return_value.status = 401
        status, data = self.request("/api/coach", sample())
        self.assertEqual(status, 502)
        self.assertNotIn(self.server.key.encode(), data)
        conn.request.assert_called_once()
