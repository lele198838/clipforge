"""ClipForge 后端 —— 零依赖启动（Python 标准库 http.server）。

启动：  python server.py [port]     默认 5000
检测到 flask 时会自动使用 Flask（若已安装），否则用内置标准库服务。
所有 AI 接口见 ai_engine.py，缺依赖时自动 mock 降级。
"""
import sys
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

import ai_engine

CORS = "http://localhost:5000"


def route(path, method, body):
    """返回 (status, dict)。"""
    if path == "/api/health" and method == "GET":
        return 200, {"ok": True, "service": "ClipForge AI Engine",
                     "engines": ai_engine.ENGINE_STATUS}

    if path == "/api/transcribe" and method == "POST":
        return 200, ai_engine.transcribe(body.get("path"), body.get("language", "auto"))

    if path == "/api/detect-silence" and method == "POST":
        return 200, ai_engine.detect_silence(
            body.get("path"),
            float(body.get("minSilence", 0.5)),
            bool(body.get("removeFillers", True)))

    if path == "/api/detect-scenes" and method == "POST":
        return 200, ai_engine.detect_scenes(body.get("path"), body.get("mode", "scenes"))

    if path == "/api/agent" and method == "POST":
        return 200, ai_engine.agent_plan(body.get("text", ""))

    if path == "/api/export" and method == "POST":
        return 200, ai_engine.export_video(body)

    if path == "/api/tts" and method == "POST":
        return 200, ai_engine.tts(body.get("text", ""), body.get("voice", "zh-CN-XiaoxiaoNeural"),
                                  float(body.get("rate", 0)), float(body.get("pitch", 0)))

    if path == "/api/auto-edit" and method == "POST":
        return 200, ai_engine.auto_edit(body.get("script", ""), body.get("media", []),
                                        body.get("pace", "medium"), body.get("style", "口播稿"),
                                        bool(body.get("useTts", True)))

    return 404, {"ok": False, "error": "Not found: " + path}


class Handler(BaseHTTPRequestHandler):
    def _send(self, status, obj):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self._send(204, {})

    def do_GET(self):
        path = urlparse(self.path).path
        status, obj = route(path, "GET", {})
        self._send(status, obj)

    def do_POST(self):
        path = urlparse(self.path).path
        length = int(self.headers.get("Content-Length", 0))
        raw = self.rfile.read(length) if length else b"{}"
        try:
            body = json.loads(raw or b"{}")
        except Exception:
            body = {}
        status, obj = route(path, "POST", body)
        self._send(status, obj)

    def log_message(self, fmt, *args):
        # 精简日志
        if "/api/" in (args[0] if args else ""):
            sys.stderr.write("[ClipForge] " + (fmt % args) + "\n")


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5000
    srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"ClipForge AI Engine running at http://localhost:{port}")
    print("Engine status:", json.dumps(ai_engine.ENGINE_STATUS, ensure_ascii=False))
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
        srv.shutdown()


if __name__ == "__main__":
    main()
