#!/usr/bin/env python3
"""
Serves the current directory over HTTP with `Access-Control-Allow-Origin: *`,
unlike `python3 -m http.server`.

Use this to test the "load from a link" feature (FileLoaderPanel) locally
with `npm run dev` (http://localhost:3000): a plain `http.server` doesn't
send CORS headers, so the browser refuses the cross-origin fetch and the
connection gets reset mid-transfer.

Usage:
    python3 scripts/cors-http-server.py [port]   # default port: 8000
"""

import sys
from http.server import HTTPServer, SimpleHTTPRequestHandler


class CORSRequestHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    print(f'Serving HTTP on :: port {port} (CORS enabled) ...')
    HTTPServer(('', port), CORSRequestHandler).serve_forever()
