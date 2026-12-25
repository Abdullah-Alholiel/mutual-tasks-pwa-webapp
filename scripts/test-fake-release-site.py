#!/usr/bin/env python3
"""Fake Momentum site for the release-verify retry-guard tests (run 86).

Plays the HTTP shape scripts/run-release-smoke.py walks, with the
export-user-data leg PERMANENTLY broken (405-empty = the Cloudflare Pages
deploy-window shape the guard exists for). Local DB-origin legs fail TLS
(HTTP 0) — extra FAILs, harmless for the tests' assertions.

Prints "PORT=<n>" on stdout once listening; tests read the port from there.

NOT a fixture for handler behavior tests — a behavior fake for the retry
contract only.
"""
import base64
import json
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

TEST_KEY = (
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.'
    + base64.urlsafe_b64encode(json.dumps({'role': 'anon', 'iss': 'supabase'}).encode()).decode().rstrip('=')
    + '.c2lg'
)
BUNDLE = f'const u="https://127-0-0-1.sslip.io";const k="{TEST_KEY}";'
HTML = '<!doctype html><html><body><script src="/assets/index-abc.js"></script></body></html>'


class H(BaseHTTPRequestHandler):
    def _answer(self, code, body, ctype='application/json'):
        b = body.encode()
        self.send_response(code)
        self.send_header('content-type', ctype)
        self.send_header('content-length', str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        u = self.path
        if u == '/api/export-user-data':
            return self._answer(405, '')  # the deploy-window broken shape
        if u == '/api/premium-interest':
            return self._answer(401, '{"error":"unauth"}')
        if u == '/api/ai-generated-description':
            return self._answer(400, '{"error":"need params"}')
        if u.startswith('/assets/index-'):
            return self._answer(200, BUNDLE, 'application/javascript')
        return self._answer(200, HTML, 'text/html')

    def do_POST(self):
        if self.path.startswith('/functions/v1/auth-magic-link'):
            return self._answer(400, '{"error":"bad"}')
        if self.path.startswith('/functions/v1/send-email'):
            return self._answer(401, '{"error":"locked"}')
        return self._answer(404, '{}')

    def do_OPTIONS(self):
        return self._answer(204, '')

    def log_message(self, *args, **kwargs):
        pass


if __name__ == '__main__':
    srv = HTTPServer(('127.0.0.1', 0), H)
    print(f'PORT={srv.server_address[1]}', flush=True)
    srv.serve_forever()
