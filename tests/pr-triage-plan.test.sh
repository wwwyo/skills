#!/usr/bin/env bash
# pr_triage.py の見回りが PR ごとに出す action（再レビュー依頼・dispatch・通知・merge・hold）と、
# merge 直前の hard gate、request-review と notify の重複防止を確かめる。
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
    st = os.path.join(fake, "pr_state")
    print(json.dumps({"number": 7, "isDraft": False,
                      "state": open(st).read().strip() if os.path.exists(st) else "OPEN",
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

# 偽の vercel: board post の引数と stdin の本文を $FAKE/board に追記する
cat >"$work/bin/vercel" <<'PY'
#!/usr/bin/env python3
import json, os, sys
open(os.path.join(os.environ["FAKE"], "board"), "a").write(
    json.dumps({"args": sys.argv[1:], "text": sys.stdin.read()}, ensure_ascii=False) + "\n")
PY
chmod +x "$work/bin/vercel"

# 偽の orca: 引数を $FAKE/orca に追記し、bot item の list・add・set・done に答える
cat >"$work/bin/orca" <<'PY'
#!/usr/bin/env python3
import json, os, sys
args = sys.argv[1:]
open(os.path.join(os.environ["FAKE"], "orca"), "a").write(json.dumps(args) + "\n")
items = [{"number": 145}] if os.path.exists(os.path.join(os.environ["FAKE"], "item")) else []
result = {"list": {"items": items}, "add": {"item": {"number": 201}}}.get(args[2], {})
print(json.dumps({"ok": True, "result": result}))
PY
chmod +x "$work/bin/orca"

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

def facts(files=("src/a.py",), threads=(), draft=False, author="wwwyo",
          updated=-120, mergeable="MERGEABLE"):
    return {"repo": REPO,
            "view": {"number": N, "state": "OPEN", "isDraft": draft,
                     "author": {"login": author}, "headRefOid": H,
                     "headRefName": "feat", "mergeable": mergeable,
                     "reviewDecision": "", "statusCheckRollup": [],
                     "reviews": [], "comments": [], "commits": [],
                     "updatedAt": iso(updated), "createdAt": iso(-180),
                     "url": "https://github.com/o/r/pull/7", "title": "x"},
            "files": list(files), "renamed_from": [],
            "threads": list(threads), "required": []}

def review(sha=H, verdict="lgtm", at=-30, claim=None, open_threads=None):
    rec = {"sha": sha, "verdict": verdict, "at": iso(at)}
    if open_threads is not None:
        rec["open_threads"] = open_threads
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
# Lead が changes で残した thread を実装者が返答なしで resolve したら、merge せず確かめ直してもらう
review(verdict="changes", open_threads=["T1"])
resolved = facts(threads=[lead_thread(resolved=True)])
check("Lead thread resolved by author", decide(resolved), "request-review")
ok, reasons = t.hard_gate(resolved, review=t.load_review(REPO, N))
if ok:
    sys.exit("FAIL hard gate passed after the author resolved a Lead thread")
review(verdict="changes")
# 変更依頼のレビューだけなら、無い thread を数えない
cr = facts()
cr["view"]["reviewDecision"] = "CHANGES_REQUESTED"
cr["view"]["reviews"] = [{"author": {"login": "someone"}, "state": "CHANGES_REQUESTED",
                         "body": "x", "submittedAt": iso(-60), "commit": {"oid": H}}]
waits = t.author_waits(cr["view"], t.dispatch_items(REPO, N, cr), [])
if any("thread" in w for w in waits) or "変更依頼のレビュー" not in waits:
    sys.exit(f"FAIL waits for a changes-requested review: {waits}")
# bot 以外の PR は直さない。対応待ちで 1 時間止まったら Board で知らせる
check("open thread, quiet 1h", decide(facts(threads=[lead_thread()])), "notify")
check("open thread, author active", decide(facts(threads=[lead_thread()], updated=-20)),
      "hold", "実装者の対応待ち")
check("conflict, quiet 1h", decide(facts(mergeable="CONFLICTING")), "notify")
f = facts(threads=[lead_thread()])
items = t.dispatch_items(REPO, N, f)
token = t.notify_token(H, items, t.author_waits(f["view"], items, []))
notified = {"notified": {t.pr_key(REPO, N): {"token": token, "at": iso(-10)}}}
check("already notified", decide(f, notified), "hold", "通知済み")
check("new thread after notice",
      decide(facts(threads=[lead_thread(), dict(lead_thread(), id="T2")]), notified), "notify")
check("bot PR is fixed by dispatch",
      decide(facts(threads=[lead_thread()], author="dependabot[bot]")), "dispatch")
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
# always-hold の PR も Lead のレビューは回し、merge だけを人の判断に残す
hp = ["src/auth/login.py"]
check("always-hold path, request limit", decide(facts(files=hp), state), "hold", "届かない")
clear_review()
check("always-hold path, no review", decide(facts(files=hp)), "request-review")
review(sha=OLD)
check("always-hold path, head moved", decide(facts(files=hp)), "request-review")
review(verdict="changes")
check("always-hold path, reply after review",
      decide(facts(files=hp, threads=[lead_thread(reply_at=-5)])), "request-review")
review()
check("always-hold path, lgtm at head", decide(facts(files=hp)), "owner-merge")
ok, reasons = t.hard_gate(facts(files=hp), review=t.load_review(REPO, N))
if ok or not any(r.startswith("lane=hold: ") for r in reasons):
    sys.exit(f"FAIL hard gate passed an always-hold PR: {reasons}")
asked = {"owner_merge": {t.pr_key(REPO, N): {"repo": REPO, "number": N, "sha": H, "item": 3}}}
check("always-hold path, owner asked", decide(facts(files=hp), asked), "hold", "item #3")
check("always-hold path, owner asked for an old head",
      decide(facts(files=hp), {"owner_merge": {t.pr_key(REPO, N): {"sha": OLD, "item": 3}}}),
      "owner-merge")
check("always-hold path, conflict", decide(facts(files=hp, mergeable="CONFLICTING")), "notify")
review(sha=OLD)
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
# notify は Board に 1 回だけ投稿し、すぐ後の 2 回目は投稿しない
import argparse, contextlib, io, os
t.pr_facts = lambda repo, number, cache: facts(threads=[lead_thread()])
def notify():
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        t._cmd_notify(argparse.Namespace(repo=REPO, number=N))
    return json.loads(out.getvalue())
d = notify()
if d["notified"] is not True or d["channel"] != "wwwyo/me":
    sys.exit(f"FAIL notify: {d}")
d = notify()
if d["notified"] is not False or "通知済み" not in d["reason"]:
    sys.exit(f"FAIL second notify: {d}")
posts = open(os.path.join(os.environ["FAKE"], "board")).read().splitlines()
if len(posts) != 1:
    sys.exit(f"FAIL board posts: {posts}")
post = json.loads(posts[0])
if post["args"][:3] != ["board", "post", "wwwyo/me"] or "--as" not in post["args"] \
        or post["args"][post["args"].index("--scope") + 1] != t.BOARD_SCOPE \
        or not post["text"].startswith("@yuito118 ") or "未解消の thread 1 件" not in post["text"]:
    sys.exit(f"FAIL board post: {post}")
# owner-merge は Lead の item を needs-you にして 1 回だけ聞き、閉じた PR の item を done にする
t.ORCA = os.path.join(os.environ["FAKE"], "bin", "orca")
review()
t.pr_facts = lambda repo, number, cache: facts(files=["src/auth/login.py"])
def run(fn):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        fn(argparse.Namespace(repo=REPO, number=N))
    return json.loads(out.getvalue())
d = run(t._cmd_owner_merge)
if d.get("asked") is not True or d["item"] != 201:
    sys.exit(f"FAIL owner-merge: {d}")
d = run(t._cmd_owner_merge)
if d.get("asked") is not False or "item #201" not in d["reason"]:
    sys.exit(f"FAIL second owner-merge: {d}")
calls = [json.loads(x) for x in open(os.path.join(os.environ["FAKE"], "orca"))]
if [c[2] for c in calls] != ["list", "add", "set"] \
        or calls[2][3:7] != ["201", "--status", "needs-you", "--comment"] or "--ask" not in calls[2]:
    sys.exit(f"FAIL owner-merge orca calls: {calls}")
open(os.path.join(os.environ["FAKE"], "item"), "w").close()
t.save_state({"owner_merge": {}})
d = run(t._cmd_owner_merge)
if d.get("item") != 145:
    sys.exit(f"FAIL owner-merge reuses the open item: {d}")
t.pr_facts = lambda repo, number, cache: facts()
d = run(t._cmd_owner_merge)
if d.get("asked") is not False:
    sys.exit(f"FAIL owner-merge on a review lane PR: {d}")
d = run(t._cmd_owner_merge_done)
if d.get("done") is not False or "open" not in d["reason"]:
    sys.exit(f"FAIL owner-merge-done while open: {d}")
open(os.path.join(os.environ["FAKE"], "pr_state"), "w").write("MERGED")
d = run(t._cmd_owner_merge_done)
calls = [json.loads(x) for x in open(os.path.join(os.environ["FAKE"], "orca"))]
if d.get("done") is not True or calls[-1][2:4] != ["done", "145"] or t.load_state().get("owner_merge"):
    sys.exit(f"FAIL owner-merge-done: {d} {calls[-1]}")
os.remove(os.path.join(os.environ["FAKE"], "pr_state"))
for repo, channel in (("fudoki-hensansitu/x", "fudoki-hensansitu/home"),
                      ("wwwyo/jarvish", "wwwyo/jarvis"), ("wwwyo/apps", "wwwyo/me")):
    if t.board_channel(repo) != channel:
        sys.exit(f"FAIL board channel {repo}: {t.board_channel(repo)}")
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
