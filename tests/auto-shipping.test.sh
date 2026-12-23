#!/usr/bin/env bash
# candidates.py が、PR の状態ごとに正しい action を出すことを検査する。
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cat > "$tmp/gh" <<'GH'
#!/usr/bin/env bash
case "$*" in *repo=broken*) echo boom >&2; exit 1;; *repo=empty*) echo '{"data":{"repository":{"pullRequests":{"nodes":[]}}}}';; *) cat "$FIXTURE";; esac
GH
chmod +x "$tmp/gh"
export PATH="$tmp:$PATH" FIXTURE="$tmp/prs.json"
python3 - <<'PYTHON'
import json, os, subprocess, sys
from datetime import datetime, timedelta, timezone

SHA, OLD = "a" * 40, "b" * 40
KINDS = {"dependabot": "Bot", "coderabbitai": "Bot"}


def ago(minutes):
    return (datetime.now(timezone.utc) - timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M:%SZ")


def user(login):
    return {"login": login, "__typename": KINDS.get(login, "User")}


def post(login, body, minutes=120):
    return {"author": user(login), "body": body, "createdAt": ago(minutes)}


def thread(*comments, resolved=False):
    return {"isResolved": resolved, "comments": {"nodes": [{"author": user(a), "createdAt": ago(m)} for a, m in comments]}}


def pr(login="wwwyo", moved=120, checks="SUCCESS", threads=(), posts=(), **over):
    return {"title": "t", "url": "https://example.com", "isDraft": False, "mergeable": "MERGEABLE",
            "updatedAt": ago(moved), "headRefOid": SHA, "baseRefName": "main", "author": user(login),
            "reviewThreads": {"totalCount": len(threads), "nodes": list(threads)},
            "comments": {"nodes": list(posts)}, "reviews": {"nodes": []},
            "commits": {"nodes": [{"commit": {"statusCheckRollup": checks and {"state": checks}}}]}, **over}


REVIEWED = post("mu-wwwy", f"LGTM\n\nreviewed-head: {SHA}")
OPEN = thread(("coderabbitai", 200))
CONFLICT = {"mergeable": "CONFLICTING"}
cases = {
    "reviewed and green": (pr(posts=[REVIEWED], moved=0, threads=[thread(("mu-wwwy", 200), resolved=True)]), "ship"),
    "no checks": (pr("dependabot", checks=None, posts=[REVIEWED]), "ship"),
    "verdict on an older head": (pr(posts=[REVIEWED, post("wwwyo", f"shipping-head: {OLD} FAIL")]), "ship"),
    "verdict by a stranger": (pr(posts=[REVIEWED, post("stranger", f"shipping-head: {SHA} PASS")]), "ship"),
    "passed, waits for the owner": (pr(posts=[REVIEWED, post("wwwyo", f"shipping-head: {SHA} PASS")]), None),
    "checks running": (pr(checks="PENDING", posts=[REVIEWED]), None),
    "draft": (pr(isDraft=True, posts=[REVIEWED]), None),
    "stranger": (pr("stranger", posts=[REVIEWED]), None),
    "mergeable unknown": (pr(mergeable="UNKNOWN", posts=[REVIEWED]), None),

    "not reviewed": (pr(), "review"),
    "just opened": (pr(moved=5), None),
    "older head reviewed": (pr(posts=[post("mu-wwwy", f"reviewed-head: {OLD}")]), "review"),
    "reviewed by a stranger": (pr(posts=[post("stranger", f"reviewed-head: {SHA}")]), "review"),
    "thread answered since the review": (pr(posts=[REVIEWED], threads=[thread(("coderabbitai", 200), ("wwwyo", 60), ("coderabbitai", 59))]), "review"),

    "Dependabot conflict": (pr("dependabot", **CONFLICT), "repair"),
    "Dependabot failed checks": (pr("dependabot", checks="FAILURE"), "repair"),
    "Dependabot open thread": (pr("dependabot", posts=[REVIEWED], threads=[OPEN]), "notify"),
    "Dependabot Shipping FAIL": (pr("dependabot", posts=[REVIEWED, post("wwwyo", f"shipping-head: {SHA} FAIL")]), "notify"),
    "Dependabot just moved": (pr("dependabot", moved=30, checks="FAILURE"), None),
    "owner's conflict": (pr(posts=[REVIEWED], **CONFLICT), "repair"),
    "repair did not fix it": (pr("dependabot", checks="FAILURE", posts=[post("mu-wwwy", f"repair-head: {SHA}")]), "notify"),
    "repaired three times": (pr("dependabot", checks="FAILURE", posts=[post("mu-wwwy", f"repair-head: {OLD}")] * 3), "notify"),

    "owner's failed checks": (pr(checks="FAILURE", posts=[REVIEWED]), "notify"),
    "owner's failed checks, moving": (pr(moved=30, checks="FAILURE", posts=[REVIEWED]), None),
    "owner's conflict and failed checks": (pr(checks="ERROR", **CONFLICT), "notify"),
    "open thread": (pr(posts=[REVIEWED], threads=[OPEN]), "notify"),
    "Shipping FAIL": (pr(posts=[REVIEWED, post("wwwyo", f"shipping-head: {SHA} FAIL")]), "notify"),
    "more threads than one page": (pr(posts=[REVIEWED], reviewThreads={"totalCount": 101, "nodes": [thread(resolved=True)] * 100}), "notify"),
    "owner already told": (pr(checks="FAILURE", posts=[post("mu-wwwy", f"stalled-head: {SHA}")]), None),
    "team agent": (pr("wwwyo-muse", checks="FAILURE", **CONFLICT), None),
}
names = list(cases)
with open(os.environ["FIXTURE"], "w") as f:
    json.dump({"data": {"repository": {"pullRequests": {"nodes": [{**cases[n][0], "number": i} for i, n in enumerate(names)]}}}}, f)


def run(*repos):
    p = subprocess.run([sys.executable, "plugins/local/skills/auto-shipping/tools/candidates.py", *repos],
                       capture_output=True, text=True)
    return p.returncode, json.loads(p.stdout)


code, out = run("wwwyo/skills")
got = {names[p["number"]]: "repair" if p["action"] == "ship" and p["waits_on"] else p["action"] for p in out}
wrong = {n: (got.get(n), want) for n, (_, want) in cases.items() if got.get(n) != want}
assert code == 0 and not wrong, f"(got, want): {wrong}"
assert run("wwwyo/empty") == (1, [])
assert run("wwwyo/broken") == (2, [])
assert run("wwwyo/broken", "wwwyo/skills")[0] == 0
PYTHON
echo "OK: auto-shipping"
