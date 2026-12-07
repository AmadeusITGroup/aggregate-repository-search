#!/usr/bin/env python3
"""
Serves the current directory over HTTP with CORS enabled for local pages,
unlike `python3 -m http.server`.

Use this to test the "load from a link" feature (FileLoaderPanel) locally,
either with `npm run dev` (http://localhost:3000) or with the built
extension loaded unpacked: a plain `http.server` doesn't send CORS headers,
so the browser refuses the cross-origin fetch and the connection gets reset
mid-transfer.

Only loopback is bound, and only loopback or extension origins may read
responses, so LAN hosts and arbitrary websites can't read files under the
served directory.

Usage:
    python3 scripts/cors-http-server.py [port]   # default port: 8000
"""

import re
import sys
from http.server import HTTPServer, SimpleHTTPRequestHandler
from typing import Optional

BIND_ADDRESS = '127.0.0.1'
ALLOWED_ORIGIN = re.compile(
    r'http://(localhost|127\.0\.0\.1)(:\d+)?'
    r'|(chrome|moz)-extension://[a-z0-9-]+'
)


class CORSRequestHandler(SimpleHTTPRequestHandler):
    """Static file handler readable cross-origin by allowed origins only."""

    def end_headers(self) -> None:
        """Echo the request's Origin in CORS headers when it is allowed."""
        origin: Optional[str] = self.headers.get('Origin')
        if origin and ALLOWED_ORIGIN.fullmatch(origin):
            self.send_header('Access-Control-Allow-Origin', origin)
        self.send_header('Vary', 'Origin')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    print(f'Serving HTTP on {BIND_ADDRESS} port {port} '
          '(CORS allowed for loopback and extension origins) ...')
    HTTPServer((BIND_ADDRESS, port), CORSRequestHandler).serve_forever()
