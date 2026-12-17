#!/usr/bin/env python3
"""External uptime probe for Momentum (lane L9 / plan A10, F10).

Runs on a GitHub Actions runner (OUTSIDE the VPS), so it still answers when the
VPS itself is down — the VPS-side watchdog cannot. Reuses the HTTP legs of
scripts/run-release-smoke.py (kept in sync with the canonical profile smoke
test) and, additionally, checks that the VPS watchdog is alive:

  1. The public smoke HTTP legs against Pages production and the staging
     preview (same checks as release-verify uses).
  2. The heartbeat file in this repo (docs/monitoring/VPS-WATCHDOG-HEARTBEAT.md):
     a scheduled factory-side push must keep it under 12 hours old. If the
     heartbeat is stale, the VPS watchdog/scheduler has died even if the
     public sites still answer (the sites are static — Cloudflare keeps
     serving the last deploy).

Alert model (no new credentials, public-repo friendly):
  - On FAIL: open (or re-open/bump) a single labeled GitHub issue
    `uptime-probe FAIL` (label `monitoring`), one issue per outage episode.
  - On recovery with an open episode issue: comment "recovered" and close it.
  - The issue feed is surfaced to Telegram by the VPS watchdog (step 2b/2c of
    factory-watchdog.sh), which greps for open monitoring issues.

Exit 0 = all green (and any recovery closed). Exit 1 = failure recorded.
"""
import datetime
import json
import os
import re
import subprocess
import sys

GH = os.environ.get("GH_BIN", "gh")

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
# run-release-smoke.py uses hyphens (not importable by name) — load by path.
import importlib.util

_spec = importlib.util.spec_from_file_location(
    "momentum_run_release_smoke", os.path.join(SCRIPT_DIR, "run-release-smoke.py"))
assert _spec is not None and _spec.loader is not None, "spec load failed"
_rrs = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_rrs)
check_site = _rrs.check_site

REPO_SLUG = os.environ.get("GITHUB_REPOSITORY", "Abdullah-Alholiel/mutual-tasks-pwa-webapp")
HEARTBEAT_REL = "docs/monitoring/VPS-WATCHDOG-HEARTBEAT.md"
HEARTBEAT_MAX_AGE_H = 12.0
LABEL = "monitoring"
TITLE = "uptime-probe FAIL (external)"
SITES = [
    "https://social-momentum-8zq.pages.dev",       # Pages PRODUCTION
    "https://staging.social-momentum-8zq.pages.dev",  # Pages staging preview
]
# Production today (pre-promote, run 43/44 blockers in OWNER-QUEUE) knowingly
# lacks the export-user-data + premium-interest Pages functions (405/HTML) and
# 005 premium_interest is not applied. Those legs pass on staging. Until the
# promote lands, the probe does NOT page on them — it pages on the shared
# legs (page/key/DB/CORS/functions) and on anything staging answers that
# production SHOULD answer. After the promote: set PROBE_FULL_PROD=1.
PRE_PROMOTE = os.environ.get("PROBE_FULL_PROD") != "1"


def ensure_label():
    r = gh("label", "create", LABEL, "--description",
           "external uptime probe outage episode (L9)", "--color", "D93F0B",
           "--force")
    if r.returncode != 0:
        print("gh label create failed:", r.stderr.strip()[:200])


def gh(*args):
    return subprocess.run([GH, *args], capture_output=True, text=True, timeout=60)


def find_open_issues():
    # Match by TITLE, not label: the VPS PAT can open issues but not label or
    # close them (fine-grained token, no issues:write), so a drill artifact
    # created from the VPS may arrive unlabeled — still an open episode that
    # the Actions run (github.token, issues:write) must find and close.
    # ALL matches are returned: every one must close on recovery, or the
    # watchdog's open-issue grep reports a perpetual outage.
    r = gh("issue", "list", "--state", "open", "--search",
           "uptime-probe FAIL in:title", "--limit", "100", "--json", "number,title")
    if r.returncode != 0:
        print("gh issue list failed:", r.stderr.strip()[:200])
        return []
    return [it["number"] for it in json.loads(r.stdout or "[]")
            if it.get("title", "").startswith("uptime-probe FAIL")]


def close_issue(num):
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    gh("issue", "comment", str(num), "--body",
       f"Recovered at {stamp} — next probe green, closing.")
    gh("issue", "close", str(num))
    print(f"closed episode issue #{num}")


def bump_issue(num, fail_lines):
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    gh("issue", "comment", str(num), "--body",
       f"Still failing at **{stamp}** ({len(fail_lines)} failed):\n\n```\n"
       + "\n".join(fail_lines) + "\n```")
    print(f"bumped episode issue #{num}")


def open_issue(first_fail):
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    body = (
        f"External uptime probe FAILED at **{stamp}**.\n\n"
        f"```\n{first_fail.strip()}\n```\n\n"
        "The VPS-side watchdog cannot see this class of outage (static Pages "
        "content keeps serving while the stack is degraded). This issue closes "
        "itself when the next green probe runs. surfaced to Telegram by the "
        "VPS watchdog's open-issue check."
    )
    r = gh("issue", "create", "--title", f"{TITLE} {stamp}", "--label", LABEL,
           "--body", body, "--json", "number")
    if r.returncode != 0:
        print("gh issue create failed:", r.stderr.strip()[:200])
        return None
    try:
        num = json.loads(r.stdout)["number"]
    except Exception:
        print("gh issue create: unparseable output:", r.stdout[:120])
        return None
    print(f"opened issue #{num}")
    return num


def check_heartbeat():
    """Fetch the watchdog heartbeat file via the GitHub API and check its age.

    Reads ref=staging explicitly (heartbeat.sh pushes to staging) — the
    default-branch copy only updates at a promote and would false-FAIL.
    """
    r = gh("api", f"repos/{REPO_SLUG}/contents/{HEARTBEAT_REL}?ref=staging", "-H",
           "Accept: application/vnd.github.raw")
    if r.returncode != 0:
        return False, f"heartbeat fetch failed: {r.stderr.strip()[:120]}"
    m = re.search(r"last beat: (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)", r.stdout)
    if not m:
        return False, "heartbeat file has no parseable 'last beat' line"
    beat = datetime.datetime.strptime(m.group(1), "%Y-%m-%dT%H:%M:%SZ").replace(
        tzinfo=datetime.timezone.utc)
    age_h = (datetime.datetime.now(datetime.timezone.utc) - beat).total_seconds() / 3600
    if age_h > HEARTBEAT_MAX_AGE_H:
        return False, f"heartbeat is {age_h:.1f}h old (max {HEARTBEAT_MAX_AGE_H:g}h)"
    return True, f"heartbeat {age_h:.1f}h old — OK"


def main():
    ensure_label()
    fail_lines = []
    for site in SITES:
        results = []
        # check_site appends to run-release-smoke's module-level `results`
        # list; capture per-site by swapping the module's add() and reading
        # its own results list after the call.
        _rrs.results.clear()
        orig_add = _rrs.add
        _rrs.add = lambda site_, check_, ok_, detail_="": results.append(
            (site_, check_, ok_, detail_))
        try:
            check_site(site)
        finally:
            _rrs.add = orig_add
        for s, check, ok, detail in results:
            print(f"{'PASS' if ok else 'FAIL'}  {s}  {check}" +
                  (f"  [{detail}]" if detail and not ok else ""))
            if not ok:
                if PRE_PROMOTE and "social-momentum-8zq.pages.dev" == s.replace(
                        "https://", "").split("/")[0] and s.endswith(
                        "social-momentum-8zq.pages.dev"):
                    prod_known_pre_promote = (
                        "PDPL export" in check or "premium interest" in check)
                    if prod_known_pre_promote:
                        print(f"      (known pre-promote gap on production — "
                              f"recorded, does not page until PROBE_FULL_PROD=1)")
                        continue
                fail_lines.append(f"{s} :: {check} :: {detail}")

    hb_ok, hb_detail = check_heartbeat()
    print(f"{'PASS' if hb_ok else 'FAIL'}  vps watchdog heartbeat  {hb_detail}")
    if not hb_ok:
        fail_lines.append(f"heartbeat :: {hb_detail}")

    # Drill hook (L9 injected-failure drill): PROBE_DRILL=1 injects a synthetic
    # failure WITHOUT touching any real check — proves the open-issue alert
    # path end to end and lets the watchdog/Telegram leg be exercised on demand
    # (workflow_dispatch with PROBE_DRILL input).
    if os.environ.get("PROBE_DRILL") == "1":
        fail_lines.append("drill :: INJECTED synthetic failure (PROBE_DRILL=1) — alert-path drill, no real outage")

    episodes = find_open_issues()
    if fail_lines:
        summary = "\n".join(fail_lines)
        print(f"UPTIME PROBE: FAIL ({len(fail_lines)} failed)")
        if episodes:
            # One issue per episode: the FIRST is the live episode (bump it so
            # a long outage stays visible), any extras are stray duplicates —
            # close them so the watchdog grep stays truthful.
            bump_issue(episodes[0], fail_lines)
            for extra in episodes[1:]:
                close_issue(extra)
        else:
            opened = open_issue(summary)
            if opened is None:
                print("WARNING: could not open the episode issue (label or perms)")
        sys.exit(1)
    else:
        print("UPTIME PROBE: PASS (all legs + heartbeat green)")
        for num in episodes:
            close_issue(num)
        sys.exit(0)


if __name__ == "__main__":
    main()
