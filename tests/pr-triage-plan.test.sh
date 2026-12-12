#!/usr/bin/env bash
# pr_triage.py の見回りが PR ごとに出す action（再レビュー依頼・修正依頼・オーナーへの知らせ・merge・hold）と、
# merge 直前の hard gate、request-review の依頼の重複防止を確かめる。
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
tool="$root/plugins/local/skills/pr-auto-merge/tools/pr_triage.py"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin" "$work/state" "$work/me"
export PR_WATCH_STATE_DIR="$work/state" PR_WATCH_ME_REPO="$work/me" FAKE="$work"
export PATH="$work/bin:$PATH"

# 偽の gh: pr view と reviewThreads を返し、pr comment を $FAKE/comments に追記する
cat >"$work/bin/gh" <<'PY'
#!/usr/bin/env python3
import json, os, sys
fake = os.environ["FAKE"]
args = sys.argv[1:]
if args[:2] == ["pr", "view"]:
    print(json.dumps({"number": 7, "state": "OPEN", "isDraft": False,
                      "mergeable": "MERGEABLE", "headRefOid": "h2" * 20}))
elif args[:2] == ["pr", "comment"]:
    open(os.path.join(fake, "comments"), "a").write(args[args.index("--body") + 1] + "\n")
elif args[:2] == ["api", "graphql"]:
    print(json.dumps({"data": {"repository": {"pullRequest": {"reviewThreads": {
        "nodes": [], "pageInfo": {"hasNextPage": False}}}}}}))
else:
    sys.exit("unexpected gh call: " + " ".join(args))
PY
chmod +x "$work/bin/gh"

python3 - "$tool" <<'PY'
import copy, importlib.util, json, sys
from datetime import timedelta

spec = importlib.util.spec_from_file_location("pr_triage", sys.argv[1])
t = importlib.util.module_from_spec(spec)
spec.loader.exec_module(t)

H, OLD = "h1" * 20, "h0" * 20
REPO, N = "o/r", 7
now = t._now()

def iso(delta_min):
    return t._iso(now + timedelta(minutes=delta_min))

def lead_thread(resolved=False, reply_at=None, starter="orca-bots"):
    cs = [{"author": {"__typename": "Bot", "login": starter}, "body": "nit: x",
           "createdAt": iso(-60), "path": "src/a.py", "line": 1}]
    if reply_at is not None:
        cs.append({"author": {"login": "wwwyo"}, "body": "見送る: 理由",
                   "createdAt": iso(reply_at)})
    return {"id": "T1", "isResolved": resolved, "isOutdated": False,
            "comments": {"nodes": cs}}

def facts(files=("src/a.py",), threads=(), draft=False, author="wwwyo", updated=-120):
    return {"repo": REPO,
            "view": {"number": N, "state": "OPEN", "isDraft": draft,
                     "author": {"login": author}, "headRefOid": H,
                     "headRefName": "feat", "mergeable": "MERGEABLE",
                     "reviewDecision": "", "statusCheckRollup": [],
                     "reviews": [], "comments": [], "commits": [],
                     "updatedAt": iso(updated), "createdAt": iso(-180),
                     "url": "https://github.com/o/r/pull/7", "title": "x"},
            "files": list(files), "renamed_from": [],
            "threads": list(threads), "required": []}

def review(sha=H, verdict="lgtm", at=-30, claim=None):
    rec = {"sha": sha, "verdict": verdict, "at": iso(at)}
    if claim is not None:
        rec["claim"] = {"id": "c", "sha": H, "at": iso(claim)}
    t.REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    t.save_review(REPO, N, rec)

def clear_review():
    t.review_path(REPO, N).unlink(missing_ok=True)

def decide(f, state=None):
    entry = t.compute_pr_decision({"repo": REPO, "number": N}, f, [], {},
                                  state if state is not None else {})
    a = entry["actions"][0]
    return a["type"], a.get("reason", "")

def check(name, got, want_type, want_reason=""):
    typ, reason = got
    if typ != want_type or want_reason not in reason:
        sys.exit(f"FAIL {name}: got {got}, want {want_type} {want_reason!r}")

clear_review()
check("no review", decide(facts()), "request-review")
review(sha=OLD)
check("head moved", decide(facts()), "request-review")
review(verdict="draft")
check("reviewed as draft, now ready", decide(facts()), "request-review")
review()
check("lgtm at head", decide(facts()), "merge")
review(verdict="changes")
check("nit resolved by author", decide(facts(threads=[lead_thread(resolved=True)])), "merge")
check("reply after review", decide(facts(threads=[lead_thread(reply_at=-5)])), "request-review")
# bot の PR は見回りが直す。人・Duet の PR は直さず、1 時間止まっていたらオーナーに知らせる
BOT = "dependabot[bot]"
got = decide(facts(threads=[lead_thread()], author=BOT))
if got[0] == "notify-owner":
    sys.exit(f"FAIL bot PR was sent to the owner instead of being fixed: {got}")
check("open thread on a person's PR", decide(facts(threads=[lead_thread()])), "notify-owner")
check("person's PR updated recently", decide(facts(threads=[lead_thread()], updated=-30)),
      "hold", "author の対応待ち")
sig = t.unaddressed_sig(t.unaddressed_items(facts()["view"], [lead_thread()]))
notified = {"owner_notices": {t.pr_key(REPO, N): {"sha": H, "sig": sig, "at": iso(-10)}}}
check("owner already told", decide(facts(threads=[lead_thread()]), notified), "hold", "知らせ済み")
moved = copy.deepcopy(notified)
moved["owner_notices"][t.pr_key(REPO, N)]["sha"] = OLD
check("owner told about an older head", decide(facts(threads=[lead_thread()]), moved), "notify-owner")

# notify-owner: Lead に 1 回だけ handoff し、bot の PR と動いている PR には送らない
sent = []
t.orca_json = lambda args, timeout=120: sent.append(args) or {}
cur = {}
t.pr_facts = lambda repo, num, cache: copy.deepcopy(cur)
class A: repo, number = REPO, N
def notify(f):
    global cur
    cur = f
    out = []
    t.emit = out.append
    t._cmd_notify_owner(A)
    return out[0]
t.save_state({})
d = notify(facts(threads=[lead_thread()], author=BOT))
if d["notified"] or sent:
    sys.exit(f"FAIL notify-owner sent for a bot PR: {d}")
d = notify(facts(threads=[lead_thread()], updated=-30))
if d["notified"] or sent:
    sys.exit(f"FAIL notify-owner sent for a PR updated recently: {d}")
d = notify(facts(threads=[lead_thread()]))
if not d["notified"] or len(sent) != 1:
    sys.exit(f"FAIL notify-owner did not hand off: {d} {sent}")
a = sent[0]
if a[a.index("--to") + 1] != "bot:Lead" or "wwwyo/me" not in a[a.index("--body") + 1] \
        or "src/a.py" not in a[a.index("--body") + 1]:
    sys.exit(f"FAIL notify-owner handoff: {a}")
d = notify(facts(threads=[lead_thread()]))
if d["notified"] or len(sent) != 1:
    sys.exit(f"FAIL notify-owner sent twice for the same head and items: {d}")
check("plan after notify", decide(facts(threads=[lead_thread()]), t.load_state()), "hold", "知らせ済み")
if t.board_channel("fudoki-hensansitu/x") != "fudoki-hensansitu/home" or \
        t.board_channel("wwwyo/jarvis") != "wwwyo/jarvis" or t.board_channel("wwwyo/x") != "wwwyo/me":
    sys.exit("FAIL board channel mapping")
check("author replied to a CodeRabbit thread",
      decide(facts(threads=[lead_thread(reply_at=-5, starter="coderabbitai")])), "request-review")
review(claim=-5)
check("lgtm at head but Lead re-reading", decide(facts()), "hold", "レビュー中")
ok, reasons = t.hard_gate(facts(), review=t.load_review(REPO, N))
if ok or "Lead review in progress" not in reasons:
    sys.exit(f"FAIL hard gate passed during a live claim: {reasons}")
review(sha=OLD, claim=-5)
check("Lead reviewing", decide(facts()), "hold", "レビュー中")
review(sha=OLD)
state = {"review_requests": {t.pr_key(REPO, N): {
    "token": t.review_request_token(H, []), "at": iso(-10), "count": 1}}}
check("already requested", decide(facts(), state), "hold", "依頼済み")
state["review_requests"][t.pr_key(REPO, N)].update(at=iso(-90), count=2)
check("request limit", decide(facts(), state), "hold", "届かない")
check("always-hold path", decide(facts(files=["src/auth/login.py"])), "hold", "人の判断")
check("draft", decide(facts(draft=True)), "hold", "draft")

clear_review()
ok, reasons = t.hard_gate(facts(), review=None)
if ok or not any("no Lead review" in r for r in reasons):
    sys.exit(f"FAIL hard gate without review: {reasons}")
review()
ok, reasons = t.hard_gate(facts(), review=t.load_review(REPO, N))
if not ok:
    sys.exit(f"FAIL hard gate with lgtm: {reasons}")
ok, reasons = t.hard_gate(facts(threads=[lead_thread(reply_at=-5)]),
                          review=t.load_review(REPO, N))
if ok:
    sys.exit("FAIL hard gate passed with an open Lead thread")
clear_review()

# run lock: 15 分前の lock は生きている（次の tick は飛ばす）。26 分前は回収する
import json as _json, time as _time
def hold_lock(age_min):
    import shutil
    shutil.rmtree(t.LOCK_DIR, ignore_errors=True)
    t.LOCK_DIR.mkdir(parents=True)
    (t.LOCK_DIR / "info.json").write_text(_json.dumps(
        {"run_id": "old", "ts": _time.time() - age_min * 60}))
hold_lock(16)
if t._lock_acquire(t.LOCK_TTL_S) is not None:
    sys.exit("FAIL lock held 16 min ago was taken over")
hold_lock(26)
if t._lock_acquire(t.LOCK_TTL_S) is None:
    sys.exit("FAIL lock held 26 min ago was not reclaimed")
PY

# request-review は 1 回だけ書き、すぐ後の 2 回目は書かない
r="$(python3 "$tool" request-review --repo o/r --number 7)"
python3 -c 'import json,sys; d=json.loads(sys.argv[1]); assert d["requested"] is True, d' "$r"
r="$(python3 "$tool" request-review --repo o/r --number 7)"
python3 -c 'import json,sys; d=json.loads(sys.argv[1]); assert d["requested"] is False and "依頼済み" in d["reason"], d' "$r"
[ "$(wc -l <"$work/comments" | tr -d ' ')" = 1 ] || { echo "FAIL: comments: $(cat "$work/comments")" >&2; exit 1; }
grep -q '^@orca-bots 再レビュー: h2h2h2h' "$work/comments" || { echo "FAIL: comment text: $(cat "$work/comments")" >&2; exit 1; }

echo "ok: pr-triage-plan"
