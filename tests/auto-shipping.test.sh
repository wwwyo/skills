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
KINDS = {"dependabot": "Bot", "coderabbitai": "Bot", "some-app": "Bot"}


def ago(minutes):
    return (datetime.now(timezone.utc) - timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M:%SZ")


def user(login):
    return {"login": login, "__typename": KINDS.get(login, "User")}


def post(login, body, minutes=120, state="COMMENTED"):
    return {"author": user(login), "body": body, "createdAt": ago(minutes), "state": state}


def thread(*comments, resolved=False):
    return {"isResolved": resolved, "comments": {"nodes": [{"author": user(a), "createdAt": ago(m)} for a, m in comments]}}


def pr(login="wwwyo", moved=120, checks="SUCCESS", ended=120, threads=(), posts=(), reviews=(), **over):
    contexts = [{"__typename": "CheckRun", "conclusion": checks, "completedAt": ago(ended)}]
    return {"title": "t", "url": "https://example.com", "isDraft": False, "mergeable": "MERGEABLE", "reviewDecision": None,
            "updatedAt": ago(moved), "headRefOid": SHA, "baseRefName": "main", "author": user(login),
            "reviewThreads": {"totalCount": len(threads), "nodes": list(threads)},
            "comments": {"nodes": list(posts)}, "reviews": {"nodes": list(reviews)},
            "commits": {"nodes": [{"commit": {"statusCheckRollup": checks and {"state": checks, "contexts": {"nodes": contexts}}}}]}, **over}


LGTM = post("mu-wwwy", f"LGTM\n\nreviewed-head: {SHA} LGTM", 180)
FINDINGS = post("mu-wwwy", f"返答待ち\n\nreviewed-head: {SHA} findings", 180)
OPEN = thread(("coderabbitai", 200))
CONFLICT = {"mergeable": "CONFLICTING"}


def shipped(word, sha=SHA, login="wwwyo", minutes=120):
    return post(login, f"verdict\nshipping-head: {sha} {word}", minutes)


TOLD = post("mu-wwwy", f"stalled-head: {SHA}", 30)
cases = {
    "reviewed and green": (pr(posts=[LGTM], moved=0, threads=[thread(("mu-wwwy", 200), resolved=True)]), "ship"),
    "reviewed in a review body": (pr(reviews=[LGTM]), "ship"),
    "no checks": (pr("dependabot", checks=None, posts=[LGTM]), "ship"),
    "conflict": (pr(posts=[LGTM], **CONFLICT), "ship"),
    "Dependabot failed checks": (pr("dependabot", checks="FAILURE", posts=[LGTM]), "ship"),
    "verdict on an older head": (pr(posts=[LGTM, shipped("FAIL", OLD)]), "ship"),
    "verdict by a stranger": (pr(posts=[LGTM, shipped("PASS", login="stranger")]), "ship"),
    "team agent, reviewed": (pr("wwwyo-muse", posts=[LGTM]), "ship"),
    "just passed": (pr(posts=[LGTM, shipped("PASS", minutes=10)]), None),
    "passed but not merged": (pr(posts=[LGTM, shipped("PASS")]), "notify"),
    "just repaired": (pr(posts=[shipped("REPAIRED", minutes=20)]), None),
    "repaired but not finished": (pr(posts=[shipped("REPAIRED")]), "notify"),
    "repaired by a stranger": (pr(posts=[shipped("REPAIRED", login="stranger")]), "review"),
    "checks running": (pr(checks="PENDING", posts=[LGTM]), None),
    "draft": (pr(isDraft=True, posts=[LGTM]), None),
    "stranger": (pr("stranger", posts=[LGTM]), None),
    "unknown app": (pr("some-app", posts=[LGTM]), None),
    "mergeable unknown": (pr(mergeable="UNKNOWN", posts=[LGTM]), None),

    "not reviewed": (pr(), "review"),
    "not reviewed, conflict": (pr(**CONFLICT), "review"),
    "not reviewed, failed checks": (pr(checks="FAILURE"), "review"),
    "just opened": (pr(moved=5), None),
    "older head reviewed": (pr(posts=[post("mu-wwwy", f"reviewed-head: {OLD} LGTM")]), "review"),
    "reviewed by a stranger": (pr(posts=[post("stranger", f"reviewed-head: {SHA} LGTM")]), "review"),
    "thread answered since the review": (pr(posts=[LGTM], threads=[thread(("coderabbitai", 200), ("wwwyo", 60), ("coderabbitai", 59))]), "review"),
    "finding resolved without a commit": (pr(reviews=[FINDINGS], threads=[thread(("mu-wwwy", 180), resolved=True)]), "review"),

    "failed checks": (pr(checks="FAILURE", posts=[LGTM]), "notify"),
    "checks just failed": (pr(checks="FAILURE", ended=10, posts=[LGTM]), None),
    "commented since the checks failed": (pr(checks="FAILURE", moved=1, posts=[LGTM]), "notify"),
    "conflict and failed checks": (pr(checks="ERROR", posts=[LGTM], **CONFLICT), "notify"),
    "open thread": (pr(posts=[LGTM], threads=[OPEN]), "notify"),
    "new thread": (pr(posts=[LGTM], threads=[thread(("coderabbitai", 10))]), None),
    "open finding": (pr(reviews=[FINDINGS], threads=[thread(("mu-wwwy", 180))]), "notify"),
    "Dependabot open thread": (pr("dependabot", posts=[LGTM], threads=[OPEN]), "notify"),
    "more threads than one page": (pr(posts=[LGTM], reviewThreads={"totalCount": 101, "nodes": [thread(resolved=True)] * 100}), "notify"),
    "changes requested": (pr(posts=[LGTM], reviews=[post("wwwyo", "", state="CHANGES_REQUESTED")], reviewDecision="CHANGES_REQUESTED"), "notify"),
    "Shipping FAIL": (pr(posts=[LGTM, shipped("FAIL")]), "notify"),
    "worker asks": (pr("wwwyo-muse", posts=[LGTM, shipped("PASS", minutes=20), shipped("ASK", minutes=1)]), "notify"),
    "already asked": (pr(posts=[LGTM, shipped("ASK"), TOLD]), None),
    "owner already told": (pr(checks="FAILURE", posts=[LGTM, TOLD]), None),
    "team agent, stalled": (pr("wwwyo-muse", checks="FAILURE", posts=[LGTM]), None),
}
names = list(cases)
with open(os.environ["FIXTURE"], "w") as f:
    json.dump({"data": {"repository": {"pullRequests": {"nodes": [{**cases[n][0], "number": i} for i, n in enumerate(names)]}}}}, f)


def run(*repos):
    p = subprocess.run([sys.executable, "automation/auto-shipping/candidates.py", *repos],
                       capture_output=True, text=True)
    return p.returncode, json.loads(p.stdout)


code, out = run("wwwyo/skills")
got = {names[p["number"]]: p["action"] for p in out}
wrong = {n: (got.get(n), want) for n, (_, want) in cases.items() if got.get(n) != want}
assert code == 0 and not wrong, f"(got, want): {wrong}"
assert run("wwwyo/empty") == (1, [])
assert run("wwwyo/broken") == (2, [])
assert run("wwwyo/broken", "wwwyo/skills")[0] == 0
PYTHON
echo "OK: auto-shipping"
