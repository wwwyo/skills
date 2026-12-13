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
    print(json.dumps({"number": 7, "isDraft": False, "url": "https://github.com/o/r/pull/7",
                      "title": "レビュアーの thread を返信だけにする",
                      "state": open(st).read().strip() if os.path.exists(st) else "OPEN",
                      "mergeable": "MERGEABLE", "headRefOid": "h2" * 20}))
elif args[:2] == ["pr", "comment"]:
    open(os.path.join(fake, "comments"), "a").write(args[args.index("--body") + 1] + "\n")
elif args[:2] == ["pr", "merge"]:
    open(os.path.join(fake, "merged"), "a").write(" ".join(args) + "\n")
    open(os.path.join(fake, "pr_state"), "w").write("MERGED")
elif args[:2] == ["api", "graphql"]:
    print(json.dumps({"data": {"repository": {"pullRequest": {"reviewThreads": {
        "nodes": [], "pageInfo": {"hasNextPage": False}}}}}}))
else:
    sys.exit("unexpected gh call: " + " ".join(args))
PY
chmod +x "$work/bin/gh"

# 偽の vercel: board post の引数と stdin の本文を $FAKE/board に追記し、--json なら message の id を返す
cat >"$work/bin/vercel" <<'PY'
#!/usr/bin/env python3
import json, os, sys
if sys.argv[1:3] == ["board", "read"]:
    print(open(os.path.join(os.environ["FAKE"], "thread.json")).read())
    sys.exit(0)
path = os.path.join(os.environ["FAKE"], "board")
n = len(open(path).read().splitlines()) + 1 if os.path.exists(path) else 1
open(path, "a").write(
    json.dumps({"args": sys.argv[1:], "text": sys.stdin.read()}, ensure_ascii=False) + "\n")
if "--json" in sys.argv:
    no_id = os.path.exists(os.path.join(os.environ["FAKE"], "no_id"))
    print(json.dumps({"outcome": "posted"} if no_id else
                     {"message": {"id": f"msg_{n}"}, "outcome": "posted"}))
PY
chmod +x "$work/bin/vercel"

# 偽の orca: 引数を $FAKE/orca に追記して ok を返す
cat >"$work/bin/orca" <<'PY'
#!/usr/bin/env python3
import json, os, sys
open(os.path.join(os.environ["FAKE"], "orca"), "a").write(json.dumps(sys.argv[1:]) + "\n")
print(json.dumps({"ok": True, "result": {}}))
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
TITLE = "レビュアーの thread を返信だけにする"
# Board の mention はオーナーの principal で書く（handle は変わると mention にならない）
MENTION = "@[vercel:user:ks4x11s6bkf9DIuTfnPVPiYY]"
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
                     "url": "https://github.com/o/r/pull/7", "title": TITLE},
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

# Orca の bot が動かしている worker（`orca bot work list` の item）。既定は誰も動いていない
WORKERS = []
real_bot_workers = t.bot_workers.__wrapped__
t.bot_workers = lambda: WORKERS

def waited(f, minutes, state=None):
    """f の待ちを見回りが minutes 分前から見ていた state を返す。"""
    items = t.dispatch_items(REPO, N, f)
    token = t.notify_token(H, items, t.author_waits(f["view"], items, f["required"]))
    st = state if state is not None else {}
    st.setdefault("author_waits", {})[t.pr_key(REPO, N)] = {"token": token, "since": iso(-minutes)}
    return st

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
# bot 以外の PR は直さない。待ちが始まってから 1 時間、PR も動かなかったら Board で知らせる
f = facts(threads=[lead_thread()])
check("open thread, quiet 1h", decide(f, waited(f, 90)), "notify")
check("open thread, author active", decide(facts(threads=[lead_thread()], updated=-20), waited(f, 90)),
      "hold", "実装者の対応待ち")
f = facts(mergeable="CONFLICTING")
check("conflict, quiet 1h", decide(f, waited(f, 90)), "notify")
# PR は 1 時間以上動いていなくても、競合が起きたのが 2 分前なら知らせない
check("conflict appeared 2 min ago", decide(f, waited(f, 2)), "hold", "待ちが始まって 2 分")
# 初めて見た待ちは、見た時刻を state に残してから測り始める
st = {}
check("first seen wait", decide(f, st), "hold", "待ちが始まって 0 分")
if st.get("author_waits", {}).get(t.pr_key(REPO, N), {}).get("since") is None:
    sys.exit(f"FAIL first seen wait not recorded: {st}")
check("first seen wait, next tick", decide(f, st), "hold", "待ちが始まって 0 分")
# 前から thread を待っていても、競合が新しく出たら時計をやり直す
f_old = facts(threads=[lead_thread()])
f_new = facts(threads=[lead_thread()], mergeable="CONFLICTING")
check("conflict added to an old wait", decide(f_new, waited(f_old, 90)), "hold", "待ちが始まって 0 分")
# PR が動いている間に始まった待ちも、その時刻から測る（PR が静かになってから測り始めない）
st = {}
check("wait seen while PR active", decide(facts(mergeable="CONFLICTING", updated=-5), st),
      "hold", "実装者の対応待ち")
if st.get("author_waits", {}).get(t.pr_key(REPO, N), {}).get("since") is None:
    sys.exit(f"FAIL wait seen while PR active not recorded: {st}")
# Lead の worker がこの PR を直している間は知らせない。PR の link が無くても title の参照で見る
for name, w in [
        ("pr link", {"state": "working", "dispatchId": "ctx_1", "pr": {"url": "https://github.com/o/r/pull/7"},
                     "title": "直す"}),
        ("title url", {"state": "working", "dispatchId": "ctx_1", "pr": None,
                       "title": "core:mode から始める。o/r#7（https://github.com/o/r/pull/7、boa..."}),
        ("title ref", {"state": "working", "dispatchId": "ctx_1", "pr": None, "title": "r#7 の競合を解く"})]:
    WORKERS[:] = [w]
    check(f"Lead worker fixing ({name})", decide(f, waited(f, 90)), "hold", "ctx_1")
for name, w in [
        ("completed", {"state": "completed", "dispatchId": "ctx_1", "pr": None, "title": "r#7 の競合を解く"}),
        ("other PR", {"state": "working", "dispatchId": "ctx_1", "pr": None, "title": "r#70 の競合を解く"}),
        ("other repo", {"state": "working", "dispatchId": "ctx_1", "pr": None, "title": "x/r#7 の競合を解く"}),
        ("idle", {"state": "working", "idle": True, "dispatchId": "ctx_1", "pr": None, "title": "r#7 の競合を解く"})]:
    WORKERS[:] = [w]
    check(f"no Lead worker ({name})", decide(f, waited(f, 90)), "notify")
def orca_down():
    raise t.ApiError("orca bot list failed(1)")
t.bot_workers = orca_down
check("Orca unreadable", decide(f, waited(f, 90)), "hold", "確かめられない")
t.bot_workers = lambda: WORKERS
WORKERS[:] = []
# bot ごとの work list が読めないときは、その bot だけ飛ばす
def fake_orca(args, timeout=120):
    if args[:2] == ["bot", "list"]:
        return {"bots": [{"name": "Remote"}, {"name": "Lead"}]}
    if args[-1] == "Remote":
        raise t.ApiError("orca bot work: not found")
    return {"items": [{"state": "working", "dispatchId": "ctx_2", "title": "r#7 の競合を解く"}]}
real_orca_json, t.orca_json = t.orca_json, fake_orca
got = real_bot_workers()
t.orca_json = real_orca_json
if [w["dispatchId"] for w in got] != ["ctx_2"]:
    sys.exit(f"FAIL bot_workers with an unreadable bot: {got}")
f = facts(threads=[lead_thread()])
items = t.dispatch_items(REPO, N, f)
token = t.notify_token(H, items, t.author_waits(f["view"], items, []))
notified = {"notified": {t.pr_key(REPO, N): {"token": token, "at": iso(-10)}}}
check("already notified", decide(f, waited(f, 90, notified)), "hold", "通知済み")
f2 = facts(threads=[lead_thread(), dict(lead_thread(), id="T2")])
check("new thread after notice", decide(f2, waited(f2, 90, notified)), "notify")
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
asked = {"owner_merge": {t.pr_key(REPO, N): {"repo": REPO, "number": N, "sha": H}}}
check("always-hold path, owner asked", decide(facts(files=hp), asked), "hold", "投稿済み")
check("always-hold path, owner asked for an old head",
      decide(facts(files=hp), {"owner_merge": {t.pr_key(REPO, N): {"sha": OLD}}}),
      "owner-merge")
fc = facts(files=hp, mergeable="CONFLICTING")
check("always-hold path, conflict", decide(fc, waited(fc, 90)), "notify")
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
t.save_state(waited(facts(threads=[lead_thread()]), 90, t.load_state()))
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
        or post["text"] != "\n".join([
            f"{MENTION} 【連絡】{TITLE} PR が実装者の対応待ちで止まっている",
            "- o/r#7 https://github.com/o/r/pull/7（作成者 wwwyo）",
            "- 待っているもの: 未解消の thread 1 件",
            "- 実装者が対応するまで merge できない。待ちが始まってから 1 時間、PR も動いていない"]):
    sys.exit(f"FAIL board post: {post}")
# owner-merge は Board の repo の channel にオーナーを mention して投稿し、(PR, head) ごとに 1 回だけ。
# merge・close されたらその投稿の thread に reply する。Orca の item（orchestration）は使わない
review()
t.pr_facts = lambda repo, number, cache: facts(files=["src/auth/login.py"])
board = os.path.join(os.environ["FAKE"], "board")
os.remove(board)
def run(fn):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        fn(argparse.Namespace(repo=REPO, number=N))
    return json.loads(out.getvalue())
def board_posts():
    return [json.loads(x) for x in open(board)] if os.path.exists(board) else []
d = run(t._cmd_owner_merge)
if d.get("asked") is not True or d.get("message") != "msg_1":
    sys.exit(f"FAIL owner-merge: {d}")
d = run(t._cmd_owner_merge)
if d.get("asked") is not False or "投稿済み" not in d["reason"]:
    sys.exit(f"FAIL second owner-merge: {d}")
posts = board_posts()
post = posts[0] if posts else {}
args = post.get("args", [])
if len(posts) != 1 or args[:3] != ["board", "post", "wwwyo/me"] \
        or args[args.index("--as") + 1] != "lead" \
        or args[args.index("--scope") + 1] != t.BOARD_SCOPE \
        or args[args.index("--idempotency-key") + 1] != f"owner-merge:{REPO}#{N}:{H}" \
        or post["text"] != "\n".join([
            f"{MENTION} 【相談】{TITLE} PR の merge 判断",
            "- o/r#7 https://github.com/o/r/pull/7",
            f"- Lead の LGTM: {H[:7]}",
            "- CI green・未解消の thread 0・conflict なし",
            "- 見回りが merge しない path を触るので、見回りは merge しない",
            "- Board のこの thread に「merge して」と返せば Lead が merge する"
            "（Slack からの返信は本人と確認できないため数えない）"]):
    sys.exit(f"FAIL owner-merge post: {posts}")
if t.load_state()["owner_merge"][t.pr_key(REPO, N)].get("message") != "msg_1":
    sys.exit(f"FAIL owner-merge state: {t.load_state()}")
if os.path.exists(os.path.join(os.environ["FAKE"], "orca")):
    sys.exit("FAIL owner-merge used orca")
t.pr_facts = lambda repo, number, cache: facts()
t.save_state({})
d = run(t._cmd_owner_merge)
if d.get("asked") is not False:
    sys.exit(f"FAIL owner-merge on a review lane PR: {d}")
t.save_state({"owner_merge": {t.pr_key(REPO, N): {"repo": REPO, "number": N, "sha": H,
                                                  "message": "msg_9"}}})
d = run(t._cmd_owner_merge_done)
if d.get("done") is not False or "open" not in d["reason"]:
    sys.exit(f"FAIL owner-merge-done while open: {d}")
open(os.path.join(os.environ["FAKE"], "pr_state"), "w").write("MERGED")
d = run(t._cmd_owner_merge_done)
reply = board_posts()[-1]
if d.get("done") is not True or reply["args"][:3] != ["board", "post", "msg_9"] \
        or reply["text"] != "\n".join([
            f"【報告】{TITLE} PR を merge した",
            "- o/r#7 https://github.com/o/r/pull/7",
            "- 対応は不要です"]) \
        or t.load_state().get("owner_merge"):
    sys.exit(f"FAIL owner-merge-done: {d} {reply}")
# reply の出力に id が無くても投稿は済んでいるので done にする
no_id = os.path.join(os.environ["FAKE"], "no_id")
open(no_id, "w").close()
t.save_state({"owner_merge": {t.pr_key(REPO, N): {"repo": REPO, "number": N, "sha": H,
                                                  "message": "msg_9"}}})
d = run(t._cmd_owner_merge_done)
if d.get("done") is not True or t.load_state().get("owner_merge"):
    sys.exit(f"FAIL owner-merge-done without a reply id: {d}")
os.remove(no_id)
# 投稿の id が無い entry は、何の話か分からない投稿をせずに state だけ落とす
before = len(board_posts())
t.save_state({"owner_merge": {t.pr_key(REPO, N): {"repo": REPO, "number": N, "sha": H}}})
d = run(t._cmd_owner_merge_done)
if d.get("done") is not True or len(board_posts()) != before or t.load_state().get("owner_merge"):
    sys.exit(f"FAIL owner-merge-done without a message: {d}")
os.remove(os.path.join(os.environ["FAKE"], "pr_state"))
# オーナーが Board で「merge して」と返したら、Lead は merge --owner-approved <返答の id> で merge する。
# 返答が merge 待ちの投稿の thread にあるオーナーの message で、聞いた head が今の head のときだけ lane=hold を外す
OWNER = t.OWNER_BOARD_AUTHORS[0]
def thread(replies):
    open(os.path.join(os.environ["FAKE"], "thread.json"), "w").write(json.dumps({
        "message": {"id": "msg_1", "author": {"id": "u+lead"}},
        "replies": [{"id": i, "author": {"id": a}} for i, a in replies]}))
def merge(owner_approved=None):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        t._cmd_merge(argparse.Namespace(repo=REPO, number=N, via="lane", sha=H,
                                        owner_approved=owner_approved))
    return json.loads(out.getvalue())
def asked_at(sha):
    t.save_state({"owner_merge": {t.pr_key(REPO, N): {"repo": REPO, "number": N, "sha": sha,
                                                      "message": "msg_1"}}})
def blocked(name, d, want):
    if d["merged"] or not any(want in r for r in d["blocked"]):
        sys.exit(f"FAIL {name}: {d}")
merged = os.path.join(os.environ["FAKE"], "merged")
t.pr_facts = lambda repo, number, cache: facts(files=hp)
SLACK = "vercel:project:prj_lB4TxxDLWLjxVDZyxZ1tsW8xiryo:production+slack:user:U09M56H5NE7"
thread([("msg_2", OWNER), ("msg_3", "u+lead"), ("msg_4", SLACK)])
asked_at(H)
blocked("merge of an always-hold PR without approval", merge(), "lane=hold: ")
blocked("approval by someone other than the owner", merge("msg_3"), "オーナーの返答ではない")
blocked("approval not in the thread", merge("msg_9"), "オーナーの返答ではない")
blocked("approval synced from Slack", merge("msg_4"), "オーナーの返答ではない")
t.pr_facts = lambda repo, number, cache: facts(files=hp, threads=[lead_thread()])
blocked("owner-approved merge skipped the other gates", merge("msg_2"), "unaddressed")
t.pr_facts = lambda repo, number, cache: facts(files=hp)
asked_at(OLD)
blocked("owner-approved merge for another head", merge("msg_2"), "オーナーに聞いた head")
if os.path.exists(merged):
    sys.exit("FAIL blocked merges called gh pr merge")
asked_at(H)
d = merge("msg_2")
if d["merged"] is not True or f"--match-head-commit {H}" not in open(merged).read():
    sys.exit(f"FAIL owner-approved merge: {d}")
os.remove(os.path.join(os.environ["FAKE"], "pr_state"))
for repo, channel in (("fudoki-hensansitu/fudoki", "fudoki-hensansitu/home"),
                      ("fudoki-hensansitu/prototype", "fudoki-hensansitu/home"),
                      ("fudoki-hensansitu/auth", "fudoki-hensansitu/home"),
                      ("fudoki-hensansitu/home", "fudoki-hensansitu/home"),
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
