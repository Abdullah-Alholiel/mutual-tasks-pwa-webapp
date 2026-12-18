"""Neutral-200 probes for auth-magic-link + send-email lock (card D-20261203-08 / KC-17).
Never prints keys. Usage: python3 -I fn_probes.py [--real-handle @qa-bot]"""
import json, re, sys, urllib.request, urllib.error, hashlib

SITE = "https://staging.social-momentum-8zq.pages.dev"
UA = {"User-Agent": "momentum-probe/1.0"}

def http(url, method="GET", headers=None, data=None):
    req = urllib.request.Request(url, method=method, headers={**UA, **(headers or {})}, data=data)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()

html = http(SITE + "/")[1].decode()
js_path = re.search(r"assets/index-[A-Za-z0-9_-]+\.js", html).group(0)
js = http(f"{SITE}/{js_path}")[1].decode("utf-8", "replace")
supa = sorted(set(re.findall(r"https://sb\.[0-9.]+\.sslip\.io", js)))[0]
key = re.findall(r"eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}", js)[0]
auth = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}
fn = f"{supa}/functions/v1"

def login(payload):
    code, body = http(f"{fn}/auth-magic-link", "POST", auth, json.dumps(payload).encode())
    return code, body

print("functions base:", fn)
neutral = []
for label, payload in [
    ("unknown handle", {"action": "request-login", "handle": "@nonexistent_9z"}),
    ("unknown handle 2", {"action": "request-login", "handle": "@nobody_q7x_20261218"}),
    ("malformed handle", {"action": "request-login", "handle": "@@ bad handle!"}),
]:
    code, body = login(payload)
    neutral.append((code, body))
    print(f"{label:18} HTTP {code} sha256={hashlib.sha256(body).hexdigest()[:16]} body={body[:160]!r}")
print("NEUTRAL IDENTICAL:", len({(c, b) for c, b in neutral}) == 1 and neutral[0][0] == 200)
print("any email/@ address in neutral body:", bool(re.search(rb"[\w.+-]+@[\w-]+\.[\w.]+", neutral[0][1])))

code, body = http(f"{fn}/send-email", "POST", auth, b'{"to":"x@example.invalid","subject":"probe","html":"x"}')
print(f"send-email anon caller  HTTP {code} (expect 401/403) body={body[:120]!r}")

if "--real-handle" in sys.argv:
    h = sys.argv[sys.argv.index("--real-handle") + 1]
    for i in (1, 2):
        code, body = login({"action": "request-login", "handle": h})
        print(f"real handle try {i}   HTTP {code} sha256={hashlib.sha256(body).hexdigest()[:16]} same-as-neutral={(code, body) == neutral[0]}")
