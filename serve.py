"""Reskin local server.

Serves this folder on http://localhost:8766 and adds one extra endpoint:

    GET /proxy?url=<https url>

which fetches a page from a short allow-list of component sites (uiverse.io, mui.com,
21st.dev, GitHub) so the app can import components by link. Browsers block those
fetches from a web page directly. The proxy only ever does GET requests to the hosts
below and only listens on 127.0.0.1.

Run:  python serve.py   (optional: --port 8766)
"""
import argparse
import http.server
import os
import urllib.error
import urllib.parse
import urllib.request
import ipaddress
import socket

ALLOWED_HOSTS = {
    "uiverse.io", "www.uiverse.io",
    "21st.dev", "www.21st.dev",
    "mui.com", "www.mui.com",
    "raw.githubusercontent.com", "api.github.com",
}
MAX_BYTES = 6 * 1024 * 1024
UA = "ReskinReader/1.0 (+https://drakontosc9.github.io/reskin/terms.html#reader)"   # as cloudflare-proxy/worker.js


TEXT_TYPES = ("text/", "application/json", "application/javascript", "application/x-javascript", "application/xml", "application/xhtml+xml", "application/rss+xml", "image/svg+xml")


def public_address(url):
    """Only public https sites: never this computer, the network it's on, or anything else private."""
    t = urllib.parse.urlparse(url)
    try:
        if t.scheme != "https" or not t.hostname or t.username or t.port not in (None, 443):
            return False
        found = socket.getaddrinfo(t.hostname, 443, proto=socket.IPPROTO_TCP)
    except (ValueError, OSError):
        return False
    return bool(found) and all(ipaddress.ip_address(a[4][0].split("%")[0]).is_global for a in found)


class CheckedRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not public_address(newurl):
            raise urllib.error.URLError("it sends visitors to an address that can't be read")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


reader = urllib.request.build_opener(CheckedRedirects)


class Handler(http.server.SimpleHTTPRequestHandler):
    # Reskin's own files change while you work on it: make the browser check for a newer copy every time
    def end_headers(self):
        if not any(b"Cache-Control" in h for h in getattr(self, "_headers_buffer", [])):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path != "/proxy":
            return super().do_GET()
        target = urllib.parse.parse_qs(parsed.query).get("url", [""])[0]
        t = urllib.parse.urlparse(target)
        # any public site, but only for Reskin itself: browsers set this header, so another site's page can't
        ours = self.headers.get("Sec-Fetch-Site") == "same-origin"
        if not (t.scheme == "https" and t.hostname in ALLOWED_HOSTS) and not (ours and public_address(target)):
            return self._send(403, b"This address can't be read.", "text/plain")
        req = urllib.request.Request(target, headers={"User-Agent": UA, "Accept": "*/*"})
        try:
            with reader.open(req, timeout=20) as r:
                if not r.headers.get("Content-Type", "").lower().startswith(TEXT_TYPES):
                    return self._send(415, b"Only pages, code and data can be read.", "text/plain")
                body = r.read(MAX_BYTES + 1)
                if len(body) > MAX_BYTES:
                    return self._send(413, b"Page too large.", "text/plain")
                self._send(200, body, "text/plain; charset=utf-8")   # always as text: it's read, never shown as a page
        except urllib.error.HTTPError as e:
            self._send(e.code, f"The site answered {e.code}.".encode(), "text/plain")
        except Exception as e:  # network errors, timeouts
            self._send(502, f"Could not reach the site: {e}".encode(), "text/plain")

    def _send(self, code, body, ctype):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        if "/proxy" in (str(args[0]) if args else ""):   # errors pass an HTTPStatus here, not text
            super().log_message(fmt, *args)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8766)
    a = ap.parse_args()
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    print(f"Reskin running at http://localhost:{a.port}/")
    http.server.ThreadingHTTPServer(("127.0.0.1", a.port), Handler).serve_forever()
