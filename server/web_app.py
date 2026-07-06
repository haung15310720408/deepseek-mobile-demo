#!/usr/bin/env python3
"""
Local web UI for streaming DeepSeek/OpenAI-compatible chat calls.

The server binds to 127.0.0.1 by default and proxies requests so the browser
does not call the model provider directly.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parent
WEB_ROOT = ROOT / "web"
DEFAULT_BASE_URL = "https://api.deepseek.com"
DEFAULT_MODEL = "deepseek-v4-flash"


def build_endpoint(base_url: str) -> str:
    base = base_url.rstrip("/")
    if base.endswith("/chat/completions"):
        return base
    return f"{base}/chat/completions"


def should_bypass_proxy(url: str) -> bool:
    host = urllib.parse.urlparse(url).hostname or ""
    return host == "localhost" or host == "::1" or host.startswith("127.")


def open_upstream(
    request: urllib.request.Request,
    endpoint: str,
    timeout: float,
    *,
    bypass_proxy: bool,
) -> Any:
    if bypass_proxy or should_bypass_proxy(endpoint):
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        return opener.open(request, timeout=timeout)
    return urllib.request.urlopen(request, timeout=timeout)


def json_bytes(payload: dict[str, Any]) -> bytes:
    return json.dumps(payload, ensure_ascii=False).encode("utf-8")


class AppHandler(SimpleHTTPRequestHandler):
    server_version = "DeepSeekStreamWeb/1.0"

    def log_message(self, fmt: str, *args: Any) -> None:
        sys.stderr.write("%s - %s\n" % (self.log_date_time_string(), fmt % args))

    def send_cors_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_cors_headers()
        self.send_header("Access-Control-Max-Age", "86400")
        self.end_headers()

    def do_GET(self) -> None:
        if self.path == "/api/health":
            self.send_json(
                HTTPStatus.OK,
                {
                    "ok": True,
                    "envKeyAvailable": bool(os.getenv("DEEPSEEK_API_KEY") or os.getenv("LLM_API_KEY")),
                    "defaultBaseUrl": os.getenv("LLM_BASE_URL", DEFAULT_BASE_URL),
                    "defaultModel": os.getenv("LLM_MODEL", DEFAULT_MODEL),
                    "systemProxyAvailable": bool(urllib.request.getproxies()),
                },
            )
            return

        path = self.path.split("?", 1)[0]
        if path == "/":
            path = "/index.html"

        file_path = (WEB_ROOT / path.lstrip("/")).resolve()
        if WEB_ROOT not in file_path.parents and file_path != WEB_ROOT:
            self.send_error(HTTPStatus.FORBIDDEN)
            return
        if not file_path.exists() or not file_path.is_file():
            self.send_error(HTTPStatus.NOT_FOUND)
            return

        self.send_response(HTTPStatus.OK)
        content_type = mimetypes.guess_type(str(file_path))[0] or "application/octet-stream"
        if file_path.suffix == ".js":
            content_type = "text/javascript; charset=utf-8"
        elif file_path.suffix in {".html", ".css"}:
            content_type = f"{content_type}; charset=utf-8"
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        with file_path.open("rb") as handle:
            self.wfile.write(handle.read())

    def do_POST(self) -> None:
        if self.path != "/api/chat":
            self.send_error(HTTPStatus.NOT_FOUND)
            return

        try:
            request_body = self.read_json_body()
            self.proxy_chat(request_body)
        except ValueError as exc:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", errors="replace")
            self.send_json(exc.code, {"error": body or exc.reason})
        except urllib.error.URLError as exc:
            self.send_json(HTTPStatus.BAD_GATEWAY, {"error": str(exc)})
        except BrokenPipeError:
            return

    def read_json_body(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            raise ValueError("Missing request body.")
        raw = self.rfile.read(length)
        try:
            payload = json.loads(raw.decode("utf-8"))
        except json.JSONDecodeError as exc:
            raise ValueError(f"Invalid JSON: {exc}") from exc
        if not isinstance(payload, dict):
            raise ValueError("Request body must be a JSON object.")
        return payload

    def proxy_chat(self, request_body: dict[str, Any]) -> None:
        api_key = (
            str(request_body.get("apiKey") or "").strip()
            or os.getenv("DEEPSEEK_API_KEY")
            or os.getenv("LLM_API_KEY")
        )
        if not api_key:
            raise ValueError("Missing API key. Enter one in the page or set DEEPSEEK_API_KEY.")

        base_url = str(request_body.get("baseUrl") or os.getenv("LLM_BASE_URL", DEFAULT_BASE_URL)).strip()
        model = str(request_body.get("model") or os.getenv("LLM_MODEL", DEFAULT_MODEL)).strip()
        messages = request_body.get("messages")
        if not isinstance(messages, list) or not messages:
            raise ValueError("messages must be a non-empty array.")

        upstream_payload: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "stream": bool(request_body.get("stream", True)),
            "temperature": float(request_body.get("temperature", 0.7)),
        }

        max_tokens = request_body.get("maxTokens")
        if max_tokens not in (None, ""):
            upstream_payload["max_tokens"] = int(max_tokens)

        thinking = str(request_body.get("thinking") or "disabled")
        if thinking != "omit":
            upstream_payload["thinking"] = {"type": thinking}
            reasoning_effort = str(request_body.get("reasoningEffort") or "")
            if thinking == "enabled" and reasoning_effort:
                upstream_payload["thinking"]["reasoning_effort"] = reasoning_effort

        endpoint = build_endpoint(base_url)
        upstream_request = urllib.request.Request(
            endpoint,
            data=json_bytes(upstream_payload),
            method="POST",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "Accept": "text/event-stream" if upstream_payload["stream"] else "application/json",
            },
        )

        timeout = float(request_body.get("timeout") or 120)
        bypass_proxy = bool(request_body.get("bypassProxy", False))
        request_started = time.perf_counter()
        with open_upstream(upstream_request, endpoint, timeout=timeout, bypass_proxy=bypass_proxy) as upstream:
            if upstream_payload["stream"]:
                self.send_response(HTTPStatus.OK)
                self.send_cors_headers()
                self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                self.send_header("Cache-Control", "no-cache, no-transform")
                self.send_header("Connection", "close")
                self.send_header("X-Accel-Buffering", "no")
                self.end_headers()
                for raw_line in upstream:
                    self.wfile.write(raw_line)
                    self.wfile.flush()
                    if raw_line.decode("utf-8", errors="ignore").strip() == "data: [DONE]":
                        break
                elapsed_ms = int((time.perf_counter() - request_started) * 1000)
                sys.stderr.write(f"stream completed in {elapsed_ms}ms\n")
                return

            body = upstream.read()
            self.send_response(HTTPStatus.OK)
            self.send_cors_headers()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

    def send_json(self, status: int | HTTPStatus, payload: dict[str, Any]) -> None:
        data = json_bytes(payload)
        self.send_response(int(status))
        self.send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run the local web UI for streaming LLM API calls.")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8788)
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if not WEB_ROOT.exists():
        print(f"Missing web assets: {WEB_ROOT}", file=sys.stderr)
        return 1

    server = ThreadingHTTPServer((args.host, args.port), AppHandler)
    print(f"Web UI: http://{args.host}:{args.port}")
    print("Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
