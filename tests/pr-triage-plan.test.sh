#!/usr/bin/env bash
# pr_triage.py の見回りが PR ごとに出す action（再レビュー依頼・dispatch・通知・merge・hold）と、
# merge 直前の hard gate、request-review と notify の重複防止を確かめる。
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
tool="$root/plugins/local/skills/pr-auto-merge/tools/pr_triage.py"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin" "$work/state" "$work/me"
export PR_WATCH_STATE_DIR="$work/state" PR_WATCH_ME_REPO="$work/me" FAKE="$work" ORCA_CLI_COMMAND=orca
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

# 偽の orca: slack post・react の引数と stdin の本文を $FAKE/slack に追記し、post には投稿の ref を返す。
# slack read は $FAKE/thread.json を返す（仮の投稿の ref には、本物の ref を target に持つ $FAKE/posted.json）。それ以外は引数を $FAKE/orca に追記して ok を返す
cat >"$work/bin/orca" <<'PY'
#!/usr/bin/env python3
import json, os, sys
fake = os.environ["FAKE"]
args = sys.argv[1:]
if args[:2] == ["slack", "read"]:
    name = "posted.json" if "::post-" in args[2] else "thread.json"
    print(json.dumps({"ok": True, "result": json.load(open(os.path.join(fake, name)))}))
    sys.exit(0)
if args[:1] == ["slack"]:
    path = os.path.join(fake, "slack")
    n = len(open(path).read().splitlines()) + 1 if os.path.exists(path) else 1
    text = sys.stdin.read() if "-" in args else None
    open(path, "a").write(json.dumps({"args": args, "text": text}, ensure_ascii=False) + "\n")
    no_ref = os.path.exists(os.path.join(fake, "no_ref"))
    target = {} if no_ref or args[1] != "post" else {"target": {"ref": f"slack:T1:C1::{n}.000"}}
    print(json.dumps({"ok": True, "result": target}))
    sys.exit(0)
open(os.path.join(fake, "orca"), "a").write(json.dumps(args) + "\n")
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
# オーナーは Slack の member ID で mention する（@name は mention にならない）
MENTION = "<@U09M56H5NE7>"
ME = "slack:T09LW4RDYSK:C0CQN6K3G92"
# orca slack read の 1 message。書き手は表示名しか無く、bot・app の投稿にだけ app: true が付く
def SLACK_MESSAGE(ref, author, app=False):
    return {"ref": ref, "label": "", "author": author, "at": 0, "text": "merge して",
            **({"app": True} if app else {})}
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

def review(sha=H, verdict="lgtm", at=-30, claim=None, open_threads=None, chat=None):
    rec = {"sha": sha, "verdict": verdict, "at": iso(at)}
    if open_threads is not None:
        rec["open_threads"] = open_threads
    if claim is not None:
        rec["claim"] = {"id": "c", "sha": H, "at": iso(claim), "chat": chat}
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
# bot 以外の PR は直さない。待ちが始まってから 1 時間、PR も動かなかったら Slack で知らせる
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
notified = {"notified": {t.pr_key(REPO, N): {"token": token, "at": iso(-10), "via": "slack"}}}
check("already notified", decide(f, waited(f, 90, notified)), "hold", "通知済み")
# Board の頃の通知はオーナーに届いていないので、Slack に 1 度出し直す
board_notified = {"notified": {t.pr_key(REPO, N): {"token": token, "at": iso(-10)}}}
check("notified on Board only", decide(f, waited(f, 90, board_notified)), "notify")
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
# Lead が結果を返した後は、同じ head・返答でも 60 分たてば頼み直す（回数の上限は Lead が黙っている間だけ）
state["review_requests"][t.pr_key(REPO, N)].update(at=iso(-90), count=2)
check("Lead answered, same token, waited", decide(facts(), state), "request-review")
review(sha=OLD, at=-200)
check("request limit", decide(facts(), state), "notify")
# always-hold の PR も Lead のレビューは回し、merge だけを人の判断に残す
hp = ["src/auth/login.py"]
check("always-hold path, request limit", decide(facts(files=hp), state), "notify")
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
asked = {"owner_merge": {t.pr_key(REPO, N): {"repo": REPO, "number": N, "sha": H,
                                             "message": "slack:T1:C1::1.000"}}}
check("always-hold path, owner asked", decide(facts(files=hp), asked), "hold", "投稿済み")
# Board の頃に聞いた分（message が Board の id か無い）は、Slack で聞き直す
for old in ({"message": "msg_9"}, {"message": None}, {}):
    check(f"always-hold path, owner asked on Board {old}",
          decide(facts(files=hp), {"owner_merge": {t.pr_key(REPO, N): {"sha": H, **old}}}),
          "owner-merge")
check("always-hold path, owner asked for an old head",
      decide(facts(files=hp), {"owner_merge": {t.pr_key(REPO, N): {"sha": OLD}}}),
      "owner-merge")
fc = facts(files=hp, mergeable="CONFLICTING")
check("always-hold path, conflict", decide(fc, waited(fc, 90)), "notify")
# team の agent の PR は再レビューの依頼と owner-merge まで進め、機械 merge・dispatch・作者待ちの通知はしない
for agent in sorted(t.TEAM_AGENT_AUTHORS):
    review(sha=OLD)
    check(f"team agent {agent}, head moved", decide(facts(author=agent)), "request-review")
    review()
    check(f"team agent {agent}, lgtm at head", decide(facts(author=agent)), "owner-merge")
    ok, reasons = t.hard_gate(facts(author=agent), review=t.load_review(REPO, N))
    if ok or reasons != [f"lane=hold: team agent author: {agent}"]:
        sys.exit(f"FAIL hard gate on a team agent PR: {reasons}")
    if not t.owner_merge_ready(facts(author=agent), t.load_review(REPO, N))[0]:
        sys.exit("FAIL owner-merge not ready on a team agent PR")
    view = {"number": N, "url": "https://github.com/o/r/pull/7", "title": TITLE,
            "author": {"login": agent}}
    if f"- team の agent（{agent}）の PR なので、見回りは merge しない" \
            not in t.build_owner_merge_message(REPO, view, H).splitlines():
        sys.exit("FAIL owner-merge message on a team agent PR")
    f = facts(author=agent, threads=[lead_thread()])
    check(f"team agent {agent}, open thread", decide(f, waited(f, 90)), "hold", "GitHub のレビューの thread")
    fc = facts(author=agent, mergeable="CONFLICTING")
    check(f"team agent {agent}, conflict", decide(fc, waited(fc, 90)), "hold", "GitHub のレビューの thread")
    if t.route_dispatch([], {}, REPO, facts(author=agent)["view"])["route"] != "none":
        sys.exit("FAIL team agent PR routed to dispatch/spawn")
review(sha=OLD)
check("other author", decide(facts(author="someone")), "hold", "ineligible")
# team の agent の login は team の slack の members.md（Slack の member ID の正本）に載る agent と一致させる
import pathlib, re as _re
members = (pathlib.Path(sys.argv[1]).parents[4] / "team/skills/slack/references/members.md").read_text()
listed = set(_re.findall(r"^\| [^|]+ \| `U[0-9A-Z]+` \| [^|]*`([^`]+)` on GitHub", members, _re.M))
if listed != set(t.TEAM_AGENT_AUTHORS):
    sys.exit(f"FAIL TEAM_AGENT_AUTHORS {sorted(t.TEAM_AGENT_AUTHORS)} != members.md {sorted(listed)}")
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
# notify は Slack に 1 回だけ投稿し、すぐ後の 2 回目は投稿しない
import argparse, contextlib, io, os
t.pr_facts = lambda repo, number, cache: facts(threads=[lead_thread()])
t.save_state(waited(facts(threads=[lead_thread()]), 90, t.load_state()))
def notify():
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        t._cmd_notify(argparse.Namespace(repo=REPO, number=N))
    return json.loads(out.getvalue())
d = notify()
if d["notified"] is not True or d["channel"] != ME:
    sys.exit(f"FAIL notify: {d}")
d = notify()
if d["notified"] is not False or "通知済み" not in d["reason"]:
    sys.exit(f"FAIL second notify: {d}")
posts = open(os.path.join(os.environ["FAKE"], "slack")).read().splitlines()
if len(posts) != 1:
    sys.exit(f"FAIL slack posts: {posts}")
post = json.loads(posts[0])
if post["args"] != ["slack", "post", ME, "--text-file", "-", "--json"] \
        or post["text"] != "\n".join([
            f"{MENTION} 【連絡】{TITLE} PR が実装者の対応待ちで止まっている",
            "- <https://github.com/o/r/pull/7|o/r#7>（作成者 wwwyo）",
            "- 待っているもの: 未解消の thread 1 件",
            "- 実装者が対応するまで merge できない。待ちが始まってから 1 時間、PR も動いていない"]):
    sys.exit(f"FAIL slack post: {post}")
# owner-merge は repo の Slack channel にオーナーを mention して投稿し、(PR, head) ごとに 1 回だけ。
# merge・close されたらその投稿に reaction を付ける。Orca の item（orchestration）は使わない
review()
t.pr_facts = lambda repo, number, cache: facts(files=["src/auth/login.py"])
slack_log = os.path.join(os.environ["FAKE"], "slack")
os.remove(slack_log)
def run(fn):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        fn(argparse.Namespace(repo=REPO, number=N))
    return json.loads(out.getvalue())
def slack_posts():
    return [json.loads(x) for x in open(slack_log)] if os.path.exists(slack_log) else []
d = run(t._cmd_owner_merge)
if d.get("asked") is not True or d.get("message") != "slack:T1:C1::1.000":
    sys.exit(f"FAIL owner-merge: {d}")
d = run(t._cmd_owner_merge)
if d.get("asked") is not False or "投稿済み" not in d["reason"]:
    sys.exit(f"FAIL second owner-merge: {d}")
posts = slack_posts()
post = posts[0] if posts else {}
args = post.get("args", [])
if len(posts) != 1 or args != ["slack", "post", ME, "--text-file", "-", "--json"] \
        or post["text"] != "\n".join([
            f"{MENTION} 【相談】{TITLE} PR の merge 判断",
            "- <https://github.com/o/r/pull/7|o/r#7>",
            f"- Lead の LGTM: {H[:7]}",
            "- CI green・未解消の thread 0・conflict なし",
            "- 見回りが merge しない path を触るので、見回りは merge しない",
            "- この thread で Lead を mention して「merge して」と返せば Lead が merge する"]):
    sys.exit(f"FAIL owner-merge post: {posts}")
# Slack は裸の URL を空白まで自動リンクにするので、Slack への投稿で URL の直後に全角文字を続けない
import re
def glued_urls(text):
    return re.findall(r"https?://\S*[^\x00-\x7f]\S*", re.sub(r"<[^<>]*>", "", text))
view = {"number": 7, "url": "https://github.com/o/r/pull/7", "title": "題",
        "author": {"login": "作成者名"}}
for text in (t.build_notify_message(REPO, view, ["未解消の thread 1 件"]),
             t.build_owner_merge_message(REPO, view, H)):
    if glued_urls(text):
        sys.exit(f"FAIL bare url glued to a non-ASCII char: {glued_urls(text)} in {text!r}")
if t.load_state()["owner_merge"][t.pr_key(REPO, N)].get("message") != "slack:T1:C1::1.000":
    sys.exit(f"FAIL owner-merge state: {t.load_state()}")
if os.path.exists(os.path.join(os.environ["FAKE"], "orca")):
    sys.exit("FAIL owner-merge used orca")
t.pr_facts = lambda repo, number, cache: facts()
t.save_state({})
d = run(t._cmd_owner_merge)
if d.get("asked") is not False:
    sys.exit(f"FAIL owner-merge on a review lane PR: {d}")
t.save_state({"owner_merge": {t.pr_key(REPO, N): {"repo": REPO, "number": N, "sha": H,
                                                  "message": "slack:T1:C1::9.000"}}})
d = run(t._cmd_owner_merge_done)
if d.get("done") is not False or "open" not in d["reason"]:
    sys.exit(f"FAIL owner-merge-done while open: {d}")
open(os.path.join(os.environ["FAKE"], "pr_state"), "w").write("MERGED")
d = run(t._cmd_owner_merge_done)
react = slack_posts()[-1]
if d.get("done") is not True \
        or react["args"] != ["slack", "react", "slack:T1:C1::9.000", "white_check_mark", "--json"] \
        or any(p["args"][1] == "post" for p in slack_posts()[1:]) \
        or t.load_state().get("owner_merge"):
    sys.exit(f"FAIL owner-merge-done: {d} {slack_posts()}")
# Slack の投稿の ref が無い entry（Board の頃の投稿の id を含む）は、reaction を付けずに state だけ落とす
for old in ({}, {"message": "msg_9"}):
    before = len(slack_posts())
    t.save_state({"owner_merge": {t.pr_key(REPO, N): {"repo": REPO, "number": N, "sha": H, **old}}})
    d = run(t._cmd_owner_merge_done)
    if d.get("done") is not True or len(slack_posts()) != before or t.load_state().get("owner_merge"):
        sys.exit(f"FAIL owner-merge-done without a Slack ref {old}: {d}")
os.remove(os.path.join(os.environ["FAKE"], "pr_state"))
# オーナーが Slack で「merge して」と返したら、Lead は merge --owner-approved <返答の ref> で merge する。
# 返答が merge 待ちの投稿の thread にあり、聞いた head が今の head のときだけ lane=hold を外す。
# 書き手がオーナーかは orca slack read で確かめられない（表示名しか無い）ので、起きた Lead が確かめる
ROOT = "slack:T1:C1::1.000"
def reply_ref(n):
    return f"slack:T1:C1:1.000:{n}.000"
def thread(replies):
    open(os.path.join(os.environ["FAKE"], "thread.json"), "w").write(json.dumps({
        "target": {"ref": "slack:T1:C1:1.000", "label": "thread"},
        "messages": [SLACK_MESSAGE("slack:T1:C1:1.000:1.000", "Lead", app=True)]
                    + [SLACK_MESSAGE(reply_ref(n), who, app=who == "Lead") for n, who in replies]}))
def merge(owner_approved=None):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        t._cmd_merge(argparse.Namespace(repo=REPO, number=N, via="lane", sha=H,
                                        owner_approved=owner_approved))
    return json.loads(out.getvalue())
def asked_at(sha):
    t.save_state({"owner_merge": {t.pr_key(REPO, N): {"repo": REPO, "number": N, "sha": sha,
                                                      "message": ROOT}}})
def blocked(name, d, want):
    if d["merged"] or not any(want in r for r in d["blocked"]):
        sys.exit(f"FAIL {name}: {d}")
merged = os.path.join(os.environ["FAKE"], "merged")
t.pr_facts = lambda repo, number, cache: facts(files=hp)
thread([(2, "wwwyo"), (3, "Lead")])
asked_at(H)
blocked("merge of an always-hold PR without approval", merge(), "lane=hold: ")
blocked("approval missing from the thread", merge(reply_ref(9)), "thread に無い")
blocked("approval in another thread", merge("slack:T1:C1:5.000:6.000"), "thread の返答ではない")
blocked("the asked post itself as approval", merge("slack:T1:C1:1.000:1.000"), "thread の返答ではない")
blocked("a bot reply as approval", merge(reply_ref(3)), "bot の投稿")
t.pr_facts = lambda repo, number, cache: facts(files=hp, threads=[lead_thread()])
blocked("owner-approved merge skipped the other gates", merge(reply_ref(2)), "unaddressed")
t.pr_facts = lambda repo, number, cache: facts(files=hp)
asked_at(OLD)
blocked("owner-approved merge for another head", merge(reply_ref(2)), "オーナーに聞いた head")
if os.path.exists(merged):
    sys.exit("FAIL blocked merges called gh pr merge")
asked_at(H)
d = merge(reply_ref(2))
if d["merged"] is not True or f"--match-head-commit {H}" not in open(merged).read():
    sys.exit(f"FAIL owner-approved merge: {d}")
last = json.loads(t.jsonl_path().read_text().splitlines()[-1])
if last["event"] != "merge" or last.get("approved_by") != "wwwyo":
    sys.exit(f"FAIL owner-approved merge event: {last}")
os.remove(os.path.join(os.environ["FAKE"], "pr_state"))
# orca slack post は Slack に送る前の仮の ref（slack:<team>:<channel>::post-<uuid>）を返すことがある。
# state にそれが残っていても、read で本物の投稿の ref に解いてから thread を照合する
PROVISIONAL = "slack:T1:C1::post-0f0f"
def posted(ref):
    open(os.path.join(os.environ["FAKE"], "posted.json"), "w").write(json.dumps({
        "target": {"ref": ref, "label": "#c"}, "messages": []}))
t.save_state({"owner_merge": {t.pr_key(REPO, N): {"repo": REPO, "number": N, "sha": H,
                                                  "message": PROVISIONAL}}})
os.remove(merged)
posted(PROVISIONAL)
blocked("approval before the asked post reached Slack", merge(reply_ref(2)), "Slack にまだ届いていない")
posted(ROOT)
blocked("approval in another thread of a provisional post", merge("slack:T1:C1:5.000:6.000"),
        "thread の返答ではない")
blocked("a bot reply to a provisional post", merge(reply_ref(3)), "bot の投稿")
if os.path.exists(merged):
    sys.exit("FAIL blocked merges of a provisional post called gh pr merge")
d = merge(reply_ref(2))
if d["merged"] is not True:
    sys.exit(f"FAIL owner-approved merge of a provisional post: {d}")
os.remove(os.path.join(os.environ["FAKE"], "pr_state"))
# orca slack が待ちきれなかったら、traceback ではなく ApiError として fail() に渡る
real_run = t.subprocess.run
def slow(*args, **kw):
    raise t.subprocess.TimeoutExpired(args[0], kw.get("timeout"))
t.subprocess.run = slow
try:
    t.slack_post(ME, "x")
    sys.exit("FAIL slack timeout did not raise")
except t.ApiError as e:
    if "timed out" not in str(e):
        sys.exit(f"FAIL slack timeout: {e}")
finally:
    t.subprocess.run = real_run
if t.ORCA_SLACK_TIMEOUT_S <= 180:
    sys.exit("FAIL orca slack timeout must outlast its own 180s retry wait")
FUDOKI, JARVIS = "slack:T09LW4RDYSK:C0CQGF9QB2A", "slack:T09LW4RDYSK:C0CQCFRGUQK"
for repo, channel in (("fudoki-hensansitu/fudoki", FUDOKI), ("fudoki-hensansitu/prototype", FUDOKI),
                      ("fudoki-hensansitu/platform", FUDOKI), ("fudoki-hensansitu/home", FUDOKI),
                      ("wwwyo/jarvis", JARVIS), ("wwwyo/jarvish", JARVIS),
                      ("wwwyo/apps", ME), ("wwwyo/skills", ME), ("wwwyo/me", ME)):
    if t.slack_channel(repo) != channel:
        sys.exit(f"FAIL slack channel {repo}: {t.slack_channel(repo)}")
clear_review()

# Lead が再レビューの結果を返さないまま head が進んでも、依頼の回数は 1 回目に戻らない。
# 2 回（結果を返さずに切れた claim を含む）で依頼をやめ、Slack でオーナーに 1 度だけ知らせる
def asked(sha=OLD, at=-20, count=1, **kw):
    return {"review_requests": {t.pr_key(REPO, N): {
        "token": t.review_request_token(sha, []), "sha": sha, "at": iso(at), "count": count, **kw}}}
review(sha=OLD, at=-200)
check("Lead silent, head moved after 1 request", decide(facts(), asked()), "request-review")
check("Lead silent, head moved after 2 requests", decide(facts(), asked(count=2)), "notify")
check("Lead silent, same head, 2 requests, waiting", decide(facts(), asked(sha=H, count=2)),
      "hold", "依頼済み")
check("Lead silent, same head, 2 requests, waited", decide(facts(), asked(sha=H, at=-70, count=2)),
      "notify")
check("Lead silent, already notified",
      decide(facts(), asked(count=2, notified=iso(-5))), "hold", "通知済み")
review(sha=OLD, at=-10)
check("Lead answered after the requests", decide(facts(), asked(count=2)), "request-review")
# Lead が始めたまま結果を返さずに claim が切れたら、それも 1 回に数え、会話の id を添える
review(sha=OLD, at=-200, claim=-40, chat="chat-88")
st = asked(at=-50)
entry = t.compute_pr_decision({"repo": REPO, "number": N}, facts(), [], {}, st)
a = entry["actions"][0]
if a.get("type") != "notify" or a.get("kind") != "lead" or a.get("chat") != "chat-88" \
        or a.get("dead_claims") != 1:
    sys.exit(f"FAIL dead claim: {a}")
if [d["id"] for d in st["lead_dead_claims"][t.pr_key(REPO, N)]] != ["c"]:
    sys.exit(f"FAIL dead claim record: {st}")
t.compute_pr_decision({"repo": REPO, "number": N}, facts(), [], {}, st)
if len(st["lead_dead_claims"][t.pr_key(REPO, N)]) != 1:
    sys.exit(f"FAIL dead claim recorded twice: {st}")
# request-review は Lead が黙っている間、前の依頼の回数と最初の依頼の時刻を引き継ぐ
import argparse, contextlib, io, os
def run_cmd(fn):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        fn(argparse.Namespace(repo=REPO, number=N))
    return json.loads(out.getvalue())
real = (t.pr_view, t.pr_threads, t.gh, t.pr_facts)
comments = []
t.pr_view = lambda repo, number: facts()["view"]
t.pr_threads = lambda repo, number: []
t.gh = lambda args, timeout=120: comments.append(args)
review(sha=OLD, at=-200)
t.save_state(asked(at=-20))
d = run_cmd(t._cmd_request_review)
req = t.load_state()["review_requests"][t.pr_key(REPO, N)]
if d.get("count") != 2 or req["first_at"] != iso(-20) or len(comments) != 1:
    sys.exit(f"FAIL request-review count carry: {d} {req}")
review(sha=OLD, at=-10)
t.save_state(asked(sha=H, at=-90, count=2))
d = run_cmd(t._cmd_request_review)
if d.get("count") != 1:
    sys.exit(f"FAIL request-review count after Lead answered: {d}")
# 2 回黙っていたら request-review は頼まず、notify に回す
review(sha=OLD, at=-200)
t.save_state(asked(count=2))
d = run_cmd(t._cmd_request_review)
if d.get("requested") is not False or "notify" not in d["reason"]:
    sys.exit(f"FAIL request-review after 2 silent requests: {d}")
# 見回りの前に review-start が切れた claim を取り直しても、その claim を数える
rec = {"sha": OLD, "verdict": "lgtm", "at": iso(-200),
       "claim": {"id": "c2", "sha": H, "at": iso(-1), "chat": "chat-2"},
       "expired_claims": [{"id": "c1", "sha": H, "at": iso(-40), "chat": "chat-1"}]}
t.save_review(REPO, N, rec)
st = asked(at=-50)
t.compute_pr_decision({"repo": REPO, "number": N}, facts(), [], {}, st)
if [d["id"] for d in st["lead_dead_claims"][t.pr_key(REPO, N)]] != ["c1"]:
    sys.exit(f"FAIL expired claim kept by review-start: {st}")
# notify は Lead が止まった PR を、会話の id 付きで 1 回だけ知らせる
t.pr_facts = lambda repo, number, cache: facts()
review(sha=OLD, at=-200, claim=-40, chat="chat-88")
st = asked(at=-50)
t.compute_pr_decision({"repo": REPO, "number": N}, facts(), [], {}, st)
t.save_state(st)
slack_log = os.path.join(os.environ["FAKE"], "slack")
if os.path.exists(slack_log):
    os.remove(slack_log)
d = run_cmd(t._cmd_notify)
if d.get("notified") is not True or d.get("kind") != "lead" or d.get("channel") != ME:
    sys.exit(f"FAIL lead stall notify: {d}")
d = run_cmd(t._cmd_notify)
if d.get("notified") is not False or "通知済み" not in d["reason"]:
    sys.exit(f"FAIL second lead stall notify: {d}")
posts = [json.loads(x) for x in open(slack_log)]
if len(posts) != 1 or posts[0]["text"] != "\n".join([
        f"{MENTION} 【連絡】{TITLE} PR のレビューで Lead が止まっている",
        "- <https://github.com/o/r/pull/7|o/r#7>",
        f"- {t._jst_hm(iso(-50))} からの再レビューの依頼 1 回に、Lead のレビュー結果が無い",
        "- 始めたまま結果を返さずに切れたレビュー: 1 回",
        "- 止まっていそうな Lead の会話: chat-88",
        "- 見回りはこの PR に再レビューを頼まない。Lead がレビュー結果を返すと再開する"]):
    sys.exit(f"FAIL lead stall post: {posts}")
os.remove(slack_log)
# Lead が依頼の後に PR に返信したのに記録が無いときは、止まったのではなく手順を飛ばしたと知らせる
replied_view = facts()["view"]
replied_view["comments"] = [
    {"author": {"login": "orca-bots"}, "createdAt": iso(-30), "body": "LGTM"},
    {"author": {"login": "orca-bots"}, "createdAt": iso(-60), "body": "依頼より前"},
    {"author": {"login": "wwwyo"}, "createdAt": iso(-20), "body": "人の返信"}]
replied_view["reviews"] = [{"author": {"login": "orca-bots[bot]"}, "submittedAt": iso(-10),
                            "state": "COMMENTED", "body": "LGTM"}]
t.pr_facts = lambda repo, number, cache: dict(facts(), view=replied_view)
review(sha=OLD, at=-200)
t.save_state(asked(at=-50, count=2))
d = run_cmd(t._cmd_notify)
if d.get("notified") is not True or d.get("lead_posts") != 2:
    sys.exit(f"FAIL lead replied without record notify: {d}")
posts = [json.loads(x) for x in open(slack_log)]
if len(posts) != 1 or posts[0]["text"].splitlines()[:3] != [
        f"{MENTION} 【連絡】{TITLE} PR は Lead が返信したがレビューの記録が無い",
        "- <https://github.com/o/r/pull/7|o/r#7>",
        f"- {t._jst_hm(iso(-50))} からの再レビューの依頼 2 回に、Lead は PR に 2 回返信したが、"
        "review-result の記録が無い（pr-review skill の手順を飛ばした）"]:
    sys.exit(f"FAIL lead replied without record post: {posts}")
os.remove(slack_log)
t.pr_view, t.pr_threads, t.gh, t.pr_facts = real
t.save_state({})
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
[ "$(grep -c '^@orca-bots' "$work/comments")" = 1 ] || { echo "FAIL: comments: $(cat "$work/comments")" >&2; exit 1; }
grep -q '^@orca-bots 再レビュー: h2h2h2h' "$work/comments" || { echo "FAIL: comment text: $(cat "$work/comments")" >&2; exit 1; }
# mention で新しく起きた Lead の会話は依頼の本文しか持たないので、本文が記録まで含む手順の skill を名指す
grep -q 'pr-review skill の手順で、review-start から review-result の記録まで行う' "$work/comments" || { echo "FAIL: comment does not name the skill: $(cat "$work/comments")" >&2; exit 1; }

echo "ok: pr-triage-plan"
