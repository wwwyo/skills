#!/usr/bin/env python3
# /// script
# requires-python = ">=3.11"
# ///
"""pr_triage — PR の自動レビューから merge までの見回り（pr-merge-lane）の tool。

orca automation `pr-auto-merge`（15分間隔）の precheck と、起動された
executor session、Lead の PR レビューの会話から呼ばれる。全 subcommand は
JSON を stdout に出す。

  gate            precheck 入口。事実収集 + 全 action 決定 + plan 書き出し。
                  action あり → exit 0（run lock は保持したまま
                  session へ引き継ぐ）。なし → lock 解放して exit 1。
                  API 失敗 → lock 解放して exit 2（fail-closed）
  plan            現在の tick plan を返す（session はこれだけを見る）
  request-review  PR に `@orca-bots 再レビュー: <sha>` を書いて Lead を呼ぶ
  dispatch        bot の PR 1 件分の dispatch を実行（revive / spawn の解決、
                  上限管理、delivery 検証、jsonl 記録まで script がやる）
  notify          bot・team の agent 以外の PR が実装者の対応待ちになってから 1 時間止まり、
                  Lead の worker も直していなければ、repo の Slack channel で
                  オーナーに知らせる。再レビューを 2 回頼んでも Lead が結果を
                  返さないときも、Lead の会話の id を添えて知らせる
  escalate        上限到達 PR へ escalation コメントを投稿して打ち切る
  resume          人間の実査後に escalation を解除し、routine の対象へ戻す
  review-start    Lead のレビュー開始。claim を取り、Lead の未解消と resolve 済みの thread を返す
  review-result   Lead のレビュー結果を head SHA に紐付けて記録する
  resolve-threads Lead か review bot が始めた thread だけを resolve する
  merge           merge の唯一の発行経路。発行直前に hard gate を全件引き直す
  lock            run lock の acquire/release/status（session 終了時に release）
  log             executor の根拠・確認・引き継ぎを jsonl に追記する
  events          当日（または指定日）の pr-watch.jsonl イベントを返す
  schema          subcommand の入出力スキーマを返す

判定の所在: path の hold 分類・unaddressed 判定・再レビュー依頼・dispatch
routing・hard gate・上限は全部このファイルにあり、executor session は
script の決定を実行するだけ。内容の判断は Lead のレビュー（orca-bots の名義、
review-result で head SHA に紐付けて記録）が持ち、merge には「現在の head を
Lead がレビュー済み・未解消の thread が無い」が要る。bot の依存更新のみの PR で
全更新が minor/patch・devDependencies（major 含む）と base/head の実 manifest
差分から確定できるものは script が自動 ok とし、Lead のレビューを待たない。
mise の [tools] の固定 semver pin 更新は devDependencies 相当として扱う。

lock は mkdir lock。fcntl.flock の fd は process 寿命に紐づくため、
precheck(gate) → executor session と process を跨ぐこの形には使えない。
mkdir の atomicity で single-runner が保たれ、stale は TTL 超の info.json で
判定して取り直す。

副作用の内訳: この script が持つのは merge・再レビュー依頼コメント・
dispatch 送信・Slack への通知・escalate コメント・thread の resolve・state/plan/review
記録/jsonl の書き込み。レビューの本文と行コメントは Lead の会話が
`orca bot reply` で書く。
"""

import argparse
import fcntl
import functools
import hashlib
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import time
import tomllib
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path

try:
    from zoneinfo import ZoneInfo
    JST = ZoneInfo("Asia/Tokyo")
except Exception:
    # tzdata の無い環境向け fallback（JST は DST なし固定）
    JST = timezone(timedelta(hours=9))

OWNER = "wwwyo"
REPO_OWNERS = (OWNER, "fudoki-hensansitu")
STATE_DIR = Path(os.environ.get("PR_WATCH_STATE_DIR",
                                Path.home() / ".local" / "state" / "pr-watch"))
STATE_FILE = STATE_DIR / "state.json"
LOCK_DIR = STATE_DIR / "run.lockdir"
PLAN_FILE = STATE_DIR / "current-plan.json"
REVIEW_DIR = STATE_DIR / "reviews"
# live な executor の最長の所要時間より長く、tick 間隔（15分）の 2 回分より短くする。
# 間隔より長いので、前の executor が走っている間の tick は lock で飛ばされるだけ
# （二重には走らない）。release せずに死んだ lock は、25 分を過ぎた次の tick が
# 回収する（止まるのは最大 1 tick 分）。間隔より短くすると、dispatch の送信待ちで
# 長引いた live な executor の lock を次の tick が回収し、2 つの executor が並ぶ。
LOCK_TTL_S = int(os.environ.get("PR_WATCH_LOCK_TTL_S", 25 * 60))
ME_REPO = Path(os.environ.get(
    "PR_WATCH_ME_REPO", Path.home() / "src" / "github.com" / "wwwyo" / "me"))

DISPATCH_QUIET_S = 60 * 60  # PR 更新後1時間は author の作業を優先する
DISPATCH_MAX_PER_HEAD = 3   # 同一 (PR, head SHA) への送信上限
DISPATCH_MAX_ROUNDS = 3     # 往復ラウンド（dispatch を送った異なる head 数）上限
DISPATCH_MAX_FAILURES = 3   # 同一 head・同一エラーの送信前失敗上限
DISPATCH_STALE_TICKS = 6    # 送信後に指摘が動かないままの tick 数上限（~3h）
PLAN_ACTION_TYPES = ("request-review", "dispatch", "notify", "escalate",
                     "merge", "owner-merge", "owner-merge-done", "hold")
PLAN_WORK_ACTIONS = ("request-review", "dispatch", "notify", "escalate", "merge",
                     "owner-merge", "owner-merge-done")
# 実装者の対応待ち・merge 待ちを知らせる相手（オーナーの Slack の member ID）と、repo ごとの
# Slack channel（home repo ごとに 1 本）。投稿は `orca slack` で Lead として出すので、
# この script の notify・owner-merge・owner-merge-done と --owner-approved の merge は
# Lead の bot automation か Lead の chat の中で呼ぶ（bot の外では orca slack が拒む）
OWNER_SLACK_USER = "U09M56H5NE7"
NOTIFY_MENTION = f"<@{OWNER_SLACK_USER}>"
SLACK_ME = "slack:T09LW4RDYSK:C0CQN6K3G92"      # #wwwyo-me（wwwyo/me と、どれにも当たらない repo）
SLACK_JARVIS = "slack:T09LW4RDYSK:C0CQCFRGUQK"  # #wwwyo-jarvis
SLACK_FUDOKI = "slack:T09LW4RDYSK:C0CQGF9QB2A"  # #fudoki（fudoki-hensansitu の repo）
SLACK_CHANNELS = {"wwwyo/jarvis": SLACK_JARVIS, "wwwyo/jarvish": SLACK_JARVIS,
                  "wwwyo/seahorse": SLACK_JARVIS}
REVIEW_REQUEST_WAIT_S = 60 * 60  # 依頼から Lead の結果を待つ時間
REVIEW_REQUEST_MAX = 2           # 同じ head・返答への依頼回数の上限
THREADS_PAGE = 50           # reviewThreads の page size
MAX_PAGES = 20              # ページング暴走の止血帯
PR_ENUM_LIMIT = 100         # search の page size。total > limit*pages は fail-closed
DISPATCH_MSG_MAX = 3500     # terminal send へ送る指摘一覧の上限 chars
MERGEABLE_RETRY = 3         # GitHub の mergeable は非同期計算。UNKNOWN のとき取り直す回数
MERGEABLE_RETRY_WAIT_S = 2  # 取り直しの間隔（秒）
# 単発のネットワーク断で tick 全体を落とさないための gh リトライ。gate は
# 最初の facts 取得で失敗すると plan を残さず終わるので、1 回の瞬断が
# 30 分の空白になる（実測: `can't assign requested address` で plan 未生成）。
GH_RETRY_ATTEMPTS = 3        # 読み取り専用の gh 呼び出しの総試行回数
GH_RETRY_WAIT_S = 2          # 初回待機（秒）。以降は倍にする
try:
    SEND_WAIT_S = max(0, int(os.environ.get("PR_WATCH_SEND_WAIT_S", "30")))
except ValueError:
    SEND_WAIT_S = 30
TUI_IDLE_TIMEOUT_MS = 300_000

BOTS = ("dependabot[bot]", "renovate[bot]", "github-actions[bot]")
# team の agent の GitHub login。見回りは再レビューの依頼と、merge できる状態での
# オーナーへの merge の相談（owner-merge）だけをし、機械 merge・dispatch・作者待ちの通知はしない。
# 修正の依頼は GitHub のレビューの thread で agent に届き、merge は毎回オーナーが決める
TEAM_AGENT_AUTHORS = frozenset({"wwwyo-muse", "mu-wwwy"})
# Lead のレビューの名義。GraphQL は Bot の login を [bot] 無しで返す
LEAD_LOGINS = ("orca-bots", "orca-bots[bot]")
REVIEW_VERDICTS = ("lgtm", "changes", "draft")
REVIEW_CLAIM_TTL_S = 30 * 60
REVIEW_BODY_MAX = 4000


def _orca_cmd():
    """sync_automations.py と同じ解決順。Linux で裸の `orca` は GNOME
    screen reader になるので素通ししない。"""
    if os.environ.get("ORCA_CLI_COMMAND"):
        return os.environ["ORCA_CLI_COMMAND"]
    if os.environ.get("ORCA_DEV_REPO_ROOT"):
        return "orca-dev"
    if sys.platform != "darwin":
        return "orca-ide"
    return "orca"


ORCA = _orca_cmd()


def emit(obj):
    print(json.dumps(obj, ensure_ascii=False, indent=1))


def fail(msg, code=1, **kw):
    emit({"ok": False, "error": msg, **kw})
    sys.exit(code)


class ApiError(Exception):
    """gh/orca/API 層の失敗。cmd_* 境界で fail() に変換する。"""


def _now():
    return datetime.now(timezone.utc)


def _iso(dt):
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _ts(s):
    if not s:
        return None
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        return None


def _today_jst():
    return datetime.now(JST).strftime("%Y-%m-%d")


def jsonl_path(date=None):
    return ME_REPO / "daily" / (date or _today_jst()) / "pr-watch.jsonl"


def append_event(event, **kw):
    """pr-watch.jsonl へ1行追記。merge record / review / dispatch /
    escalate / エラーの実績エントリで、日次 report と監査の材料。"""
    p = jsonl_path()
    p.parent.mkdir(parents=True, exist_ok=True)
    rec = {"ts": _iso(_now()), "event": event, **kw}
    with p.open("a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    return rec


def read_events(date=None):
    try:
        text = jsonl_path(date).read_text(encoding="utf-8")
    except FileNotFoundError:
        return []
    out = []
    for line in text.splitlines():
        line = line.strip()
        if line:
            try:
                out.append(json.loads(line))
            except json.JSONDecodeError:
                out.append({"event": "unparseable", "raw": line[:200]})
    return out


# ---------- state ----------

def load_state():
    """無いファイルは {}。破損は escalate・送信上限の記録を黙って
    消すことになるので、空にせず fail-closed に倒す。"""
    try:
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    except (json.JSONDecodeError, OSError) as e:
        raise ApiError(f"state.json unreadable: {e}")


def save_state(st):
    """state.json の read-modify-write。fcntl.flock を取れる場所はここ —
    run 全体を覆う lock は mkdir lock (LOCK_DIR) で、こちらは同一 host 内の
    RMW 競合だけを潰す短命のクリティカルセクション。"""
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    lockf = STATE_DIR / "state.lock"
    with lockf.open("w") as lf:
        fcntl.flock(lf.fileno(), fcntl.LOCK_EX)
        tmp = STATE_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(st, ensure_ascii=False, indent=1),
                       encoding="utf-8")
        os.replace(tmp, STATE_FILE)
        fcntl.flock(lf.fileno(), fcntl.LOCK_UN)


# ---------- subprocess wrappers ----------

def sh(args, timeout=120, check=True):
    diagnostic_args = args if args[0] == "git" else args[:2]
    command = shlex.join(str(arg) for arg in diagnostic_args)[:600]
    try:
        r = subprocess.run(args, capture_output=True, text=True,
                           timeout=timeout)
    except subprocess.TimeoutExpired:
        raise ApiError(f"{command} timed out ({timeout}s)")
    if check and r.returncode != 0:
        raise ApiError(f"{command} failed({r.returncode}): {r.stderr.strip()[:400]}")
    return r


# ネットワーク断・一時的な 5xx の signature。両方の gh 実装で stderr に
# 出る語を並べる（ローカル環境の ephemeral port 枯渇・DNS・proxy 断を含む）
GH_TRANSIENT_MARKERS = (
    "can't assign requested address", "connection reset", "connection refused",
    "connection timed out", "i/o timeout", "tls handshake timeout",
    "context deadline exceeded", "temporary failure in name resolution",
    "network is unreachable", "unexpected eof", "dial tcp", " timed out",
    "http 502", "http 503", "http 504", "bad gateway",
    "service unavailable", "gateway timeout",
)
# 書き込み系の subcommand。再送するとコメント・close 等が二重実行になる
GH_WRITE_SUBCOMMANDS = (("pr", "comment"), ("pr", "close"), ("pr", "edit"),
                        ("pr", "ready"), ("pr", "review"),
                        ("pr", "merge"))
GH_WRITE_FLAGS = ("-f", "-F", "--field", "--raw-field", "--input")


def gh_retryable(args):
    """gh 呼び出しをリトライしてよいか（読み取り専用か）。

    一時的な失敗の再送は読み取りだけに限る — 書き込みは 1 回で諦め、
    executor が理由付きで report に残す。merge は cmd_merge が
    `gh pr merge` を直接発行するのでここには来ない（書き込み扱い）。"""
    if not args:
        return False
    if tuple(args[:2]) in GH_WRITE_SUBCOMMANDS:
        return False
    if args[0] == "api":
        method = None
        has_fields = False
        for i, arg in enumerate(args):
            if arg in ("-X", "--method") and i + 1 < len(args):
                method = args[i + 1].upper()
            elif arg.split("=", 1)[0] in GH_WRITE_FLAGS:
                has_fields = True
        # `gh api -f` は -X 省略時の既定が POST。`-X GET -f` は query param
        # なので読み取りのまま（search・files のページングがこれに当たる）
        if method is None:
            return not has_fields
        return method == "GET"
    return True


def gh_transient_failure(message):
    """ApiError のメッセージが一時的なネットワーク失敗か。"""
    low = (message or "").lower()
    return any(marker in low for marker in GH_TRANSIENT_MARKERS)


def gh(args, timeout=120):
    attempts = GH_RETRY_ATTEMPTS if gh_retryable(args) else 1
    for attempt in range(attempts):
        try:
            return sh(["gh", *args], timeout=timeout)
        except ApiError as e:
            if attempt + 1 >= attempts or not gh_transient_failure(str(e)):
                raise
            time.sleep(GH_RETRY_WAIT_S * (2 ** attempt))


def gh_json(args, timeout=120):
    return json.loads(gh(args, timeout=timeout).stdout or "null")


def orca_json(args, timeout=120):
    # Orca は非ゼロ終了時も stdout に JSON error を返す。先に終了コード
    # だけで弾くと repo_not_found が失われ、自動登録へ進めなくなる。
    r = sh([ORCA, *args, "--json"], timeout=timeout, check=False)
    command = f"{ORCA} {' '.join(args[:2])}"
    try:
        d = json.loads(r.stdout or "{}")
    except json.JSONDecodeError as e:
        raise ApiError(f"{command} failed({r.returncode}): "
                       f"{r.stderr.strip()[:400] or 'invalid JSON response'}") from e
    if isinstance(d, dict) and d.get("ok") is False:
        raise ApiError(f"{command}: {d.get('error')}")
    if r.returncode != 0:
        raise ApiError(f"{command} failed({r.returncode}): "
                       f"{r.stderr.strip()[:400]}")
    return d.get("result", d) if isinstance(d, dict) else d


# ---------- GitHub fetch ----------

def repo_is_archived(repo):
    """repo が archive 済みかを返す。archive 済み repo は read-only で
    push も merge もできないため、open PR の列挙段階で lane の対象から外す
    （hold として報告もしない — merge に進む余地が無い PR を毎 tick の判断
    待ちに積み続けない）。"""
    return bool((gh_json(["api", f"repos/{repo}"]) or {}).get("archived"))


def list_open_prs():
    """対象 owner の open PR を全件列挙する。search API は 1000 件 hard
    cap があり、total_count と一致しなければ取り切れていない → fail-closed
    （先頭だけで判定して 51件目以降を見落とすと同じ失敗を防ぐ。archive 済み
    repo の除外で列挙が減るのは取りこぼしではない）。"""
    items, total = [], None
    for page in range(1, MAX_PAGES + 1):
        d = gh_json(["api", "-X", "GET", "search/issues",
                     "-f", "q=is:pr is:open " + " ".join(
                         f"owner:{owner}" for owner in REPO_OWNERS),
                     "-f", f"per_page={PR_ENUM_LIMIT}",
                     "-f", f"page={page}"])
        if total is None:
            total = d.get("total_count", 0)
        items.extend(d.get("items") or [])
        if len(items) >= (total or 0):
            break
    if len(items) < (total or 0):
        raise ApiError(f"PR enumeration truncated: got {len(items)} of "
                       f"total_count={total} (search cap)")
    prs = []
    archived_cache = {}
    for it in items:
        repo = (it.get("repository_url") or "").rsplit("/", 2)
        name = "/".join(repo[-2:]) if len(repo) >= 2 else None
        if not name:
            continue
        if name not in archived_cache:
            archived_cache[name] = repo_is_archived(name)
        if archived_cache[name]:
            continue
        prs.append({"repo": name, "number": it.get("number"),
                    "title": it.get("title"), "url": it.get("html_url"),
                    "author": (it.get("user") or {}).get("login"),
                    "author_type": (it.get("user") or {}).get("type")})
    return prs


def pr_view(repo, number):
    # reviews は gh 内蔵の件数上限で切られ得るので --json からは外し、
    # 必要な経路では pr_reviews() で取り直す（古い CHANGES_REQUESTED が
    # 落ちると unaddressed が消えて fail-open になるため暗黙の上限を使わない）
    fields = ("number,title,body,author,isDraft,state,mergeable,"
              "reviewDecision,headRefOid,headRefName,"
              "baseRefName,baseRefOid,url,comments,commits,updatedAt,createdAt,"
              "statusCheckRollup")
    v = gh_json(["pr", "view", str(number), "--repo", repo,
                 "--json", fields])
    # GitHub の mergeable は非同期計算で、push 直後の PR は一時的に UNKNOWN を
    # 返す。UNKNOWN は「merge 不可」ではなく「未計算」— これを確定値として
    # 扱うと、plan が hold を出して次 tick（30分後）まで手戻りする。数秒待てば MERGEABLE /
    # CONFLICTING に確定するので、ここで取り直してから返す。
    for _ in range(MERGEABLE_RETRY - 1):
        if (v.get("mergeable") or "").upper() not in ("", "UNKNOWN"):
            break
        time.sleep(MERGEABLE_RETRY_WAIT_S)
        v = gh_json(["pr", "view", str(number), "--repo", repo,
                     "--json", fields])
    return v


def pr_reviews(repo, number):
    """reviews を REST で全件取る。GraphQL view の reviews 相当の形に
    寄せて返す（unaddressed 判定と author 最終活動に使う）。
    id は REST の integer ではなく node_id を使う — 旧 gh pr view の
    reviews[].id は GraphQL の文字列 id で、sig 生成が文字列連結に
    依存しているため integer のままだと TypeError になる。"""
    out = gh(["api", "-X", "GET",
              f"repos/{repo}/pulls/{number}/reviews",
              "-f", "per_page=100", "--paginate",
              "--jq", '.[] | {id:.node_id,state,'
                      'submittedAt:.submitted_at,body,'
                      'author:{login:.user.login}}'], timeout=180)
    return [json.loads(ln) for ln in out.stdout.splitlines() if ln.strip()]


def pr_files(repo, number):
    """files は `gh pr view --json files` が 100 件で切るので REST で全件
    取る。--paginate はページ毎に別 JSON 配列を出すため --jq で各行に
    潰して受け取る。path 分類は抜けがあると hold 見落とし →
    lane merge の方向に倒れうるので全件必須。

    戻り値は (現存 path 一覧, rename 元 path 一覧)。rename 元は分かれて
    返す必要がある — hold の path 分類には union を掛けて
    `.env` → `config.ts` や `x.lock.yml` → `x.yml` の rename 抜けを塞ぐ
    が、merge 後に存在しない path は test 欠落ルールの「test に触れた」
    証拠に使えない（`tests/x.py` → `src/x.py` の rename 1 件で prod と
    tests が両立してしまう）。"""
    out = gh(["api", "-X", "GET", f"repos/{repo}/pulls/{number}/files",
              "-f", "per_page=100", "--paginate",
              "--jq", '.[] | {f:.filename, p:.previous_filename}'],
             timeout=180)
    files, renamed_from = [], []
    for ln in out.stdout.splitlines():
        if not ln.strip():
            continue
        d = json.loads(ln)
        files.append(d["f"])
        if d.get("p"):
            renamed_from.append(d["p"])
    return files, renamed_from


THREADS_QUERY = """\
query($owner:String!,$name:String!,$num:Int!,$cursor:String){
repository(owner:$owner,name:$name){pullRequest(number:$num){
reviewThreads(first:%d, after:$cursor){
nodes{id isResolved isOutdated
comments(first:50){nodes{author{__typename login} body createdAt path line}
pageInfo{hasNextPage endCursor}}}
pageInfo{hasNextPage endCursor}}}}}""" % THREADS_PAGE

THREAD_COMMENTS_QUERY = """\
query($id:ID!,$cursor:String){node(id:$id){... on PullRequestReviewThread{
comments(first:100, after:$cursor){nodes{author{__typename login} body createdAt path line}
pageInfo{hasNextPage endCursor}}}}}"""


def _thread_rest(tid, cursor):
    """thread の 51 件目以降の comment。返答の有無は全件で決めるので、
    先頭だけで「返答なし」としない。"""
    out = []
    for _ in range(MAX_PAGES):
        d = gh_json(["api", "graphql", "-f", f"query={THREAD_COMMENTS_QUERY}",
                     "-F", f"id={tid}", "-F", f"cursor={cursor}"])
        c = ((((d or {}).get("data") or {}).get("node") or {})
             .get("comments") or {})
        out.extend(c.get("nodes") or [])
        pi = c.get("pageInfo") or {}
        if not pi.get("hasNextPage"):
            return out
        cursor = pi.get("endCursor")
        if not cursor:
            break
    raise ApiError(f"thread {tid}: comments pagination incomplete")


def pr_threads(repo, number):
    """reviewThreads を全ページ取る。first:50 の先頭だけで判定すると
    51件目以降の未解消 thread を見落とすので hasNextPage を追い切る。"""
    owner, name = repo.split("/", 1)
    nodes, cursor = [], None
    for _ in range(MAX_PAGES):
        args = ["api", "graphql", "-f", f"query={THREADS_QUERY}",
                "-F", f"owner={owner}", "-F", f"name={name}",
                "-F", f"num={int(number)}"]
        if cursor:
            args += ["-F", f"cursor={cursor}"]
        d = gh_json(args)
        rt = (((d or {}).get("data") or {}).get("repository") or {}) \
            .get("pullRequest", {}).get("reviewThreads") or {}
        for t in rt.get("nodes") or []:
            c = t.get("comments") or {}
            pi = c.pop("pageInfo", None) or {}
            if pi.get("hasNextPage"):
                c["nodes"] = (c.get("nodes") or []) + \
                    _thread_rest(t.get("id"), pi.get("endCursor"))
            nodes.append(t)
        pi = rt.get("pageInfo") or {}
        if not pi.get("hasNextPage"):
            return nodes
        cursor = pi.get("endCursor")
        if not cursor:
            raise ApiError(f"{repo}#{number}: reviewThreads cursor empty")
    raise ApiError(f"{repo}#{number}: reviewThreads exceeded "
                   f"MAX_PAGES={MAX_PAGES}")


def _thread_sig_view(t):
    """dispatch の署名に使う thread の形。id と、author の __typename（判定用に足した
    field）は外し、足す前の記録と同じ署名になるようにする。"""
    v = {k: x for k, x in t.items() if k != "id"}
    c = dict(v.get("comments") or {})
    c["nodes"] = [{**n, "author": {"login": ((n.get("author") or {}).get("login"))}}
                  if n.get("author") else n for n in (c.get("nodes") or [])]
    v["comments"] = c
    return v


def required_contexts(repo, base):
    """base branch の required status check contexts。protection 無しは
    []（CI が無い repo ではこの条件自体が無い）。404 以外の失敗は上位へ。
    private repo で Pro 無しだと protection API 自体が 403 を返すが、
    その tier では required check を設定できないので [] が実態と一致する
    — このメッセージ限定で空に倒す。他の 403（rate limit 等）は上位へ。"""
    try:
        d = gh_json(["api",
                     f"repos/{repo}/branches/{base}/protection/"
                     "required_status_checks"], timeout=60)
    except ApiError as e:
        if any(m in str(e) for m in
               ("404", "Not Found", "Upgrade to GitHub Pro")):
            return []
        raise
    ctxs = list(d.get("contexts") or [])
    for c in (d.get("checks") or []):  # 新形式 checks[]={context,app_id}
        if isinstance(c, dict) and c.get("context"):
            ctxs.append(c["context"])
    return sorted(set(ctxs))


TEST_DIR_RE = re.compile(
    r"(^|/)(tests?|__tests__|spec|e2e|testdata|fixtures?)(/|$)",
    re.IGNORECASE)
# ファイル名の convention は basename のみで判定する — `test_` を path 全体に
# 掛けると `latest_token.py`・`contest_handler.py` 等の本番コードが test に
# 誤判定され、hold 免除の抜け道になる
TEST_FILE_RE = re.compile(
    r"\.test\.|\.spec\.|_test\.|^test_.*\.py$|Tests?\.(cs|fs)$",
    re.IGNORECASE)


def is_test_path(path):
    base = path.rsplit("/", 1)[-1]
    return bool(TEST_DIR_RE.search(path) or TEST_FILE_RE.search(base))


# ---------- path 分類 ----------

# 常に hold — Lead のレビューがあっても lane では merge しない。
# 内容の良し悪しに関わらず本人の判断に残すポリシー領域。
# .claude/.codex/.pi/.cursor: PRD には「symlink なので tracked file として
# 現れず対象外」とあるが、実際には .claude/agents/reviewer.md のような実
# ファイルと .claude/skills/* の symlink entry が git に乗っている。
# symlink の retarget も agent の振る舞いを変えるので hold 側に入れる。
# .github/workflows/ はこの集合の例外 — dependabot の github-actions
# ecosystem が更新する依存の置き場で、review 側に回す（is_actions_workflow
# と classify_path のコメント参照）。
# .claude-plugin/.codex-plugin: どの skill・MCP server を読むかを決める manifest。
HOLD_SEGMENTS = {".github", ".agents", ".claude", ".codex", ".pi",
                 ".cursor", "terraform", ".changeset",
                 ".claude-plugin", ".codex-plugin"}
HOLD_API_SEGMENTS = {"api", "routes", "graphql"}
HOLD_SEGMENT_PREFIXES = ("license", "licence", "notice", "copying",
                         ".release-please")
HOLD_BASENAMES = {"agents.md", "claude.md", "profile.md"}
HOLD_BASENAME_PREFIXES = (".env", "license", "licence", "notice", "copying",
                          "openapi", ".release-please", "release-please",
                          ".releaserc", ".goreleaser")
HOLD_SUFFIXES = (".tf", ".tfvars", ".tfstate", ".proto", ".graphql", ".gql")
# 金銭・セキュリティ関連: path 名の substring 一致。`auth` は `author` や
# `AUTHORS` も拾うが、そちらも機械 merge しない側で害がないので substring
# のままにする（誤検出は hold 側=安全側にしか倒れない）
HOLD_SUBSTRINGS = ("auth", "billing", "payment", "stripe", "checkout",
                   "invoice", "crypto", "permission", "security", "secret")

# bot 依存更新 whitelist の判定に使う「依存 manifest・lockfile」集合
DEP_MANIFEST_BASENAMES = {
    "package.json", "package-lock.json", "npm-shrinkwrap.json",
    "bun.lock", "bun.lockb", "yarn.lock", "pnpm-lock.yaml",
    "cargo.toml", "cargo.lock", "go.mod", "go.sum",
    "pyproject.toml", "poetry.lock", "uv.lock", "pdm.lock",
    "requirements.txt", "gemfile", "gemfile.lock",
    "composer.json", "composer.lock",
    "mise.toml", ".mise.toml", ".tool-versions", "renovate.json",
    ".nvmrc", ".node-version", ".python-version", ".ruby-version",
    "flake.nix", "flake.lock", "default.nix", "shell.nix",
}

MISE_CONFIG_PATHS = {
    ".config/mise/config.toml", "home/dot_config/mise/config.toml",
}

LOCKFILE_BASENAMES = {
    "package-lock.json", "npm-shrinkwrap.json", "bun.lock", "bun.lockb",
    "yarn.lock", "pnpm-lock.yaml", "pnpm-lock.yml", "cargo.lock", "go.sum",
    "poetry.lock", "uv.lock", "pdm.lock", "pipfile.lock", "gemfile.lock",
    "composer.lock", "flake.lock", "mise.lock", "deno.lock",
    "packages.lock.json", "gradle.lockfile", "package.resolved",
    ".terraform.lock.hcl",
}


def is_lockfile(path):
    """依存解決・tool pin の生成 lockfile か。workflow の *.lock.yml は含めない。"""
    return _basename(path.lower()) in LOCKFILE_BASENAMES


def is_dependency_file(path):
    """依存 manifest・tool pin・生成 lockfile の既知の path か。"""
    low = path.lower()
    # config.toml 全体を許可すると、無関係な設定も bot 依存枠に入ってしまう。
    return is_lockfile(low) or _basename(low) in DEP_MANIFEST_BASENAMES or \
        low in MISE_CONFIG_PATHS


def _in_workflows_dir(segs):
    """`.github/workflows/` 直下の file か。subdir 配下は GitHub が
    workflow として実行しないので workflows 扱いしない。"""
    return len(segs) == 3 and segs[:2] == [".github", "workflows"]


def is_actions_workflow(path):
    """GitHub Actions の workflow 定義か。dependabot の github-actions
    ecosystem が更新する依存の置き場なので、bot_dep の whitelist 集合には
    これを加える。生成物の `*.lock.yml`（skillctrl.lock.yml 等）は含めない
    — 生成元との整合が path だけでは保てず hold 側に残す。
    dep-CI repair の `is_dependency_file` には含めない: workflow 自体の変更が
    CI 失敗の原因になりうるため。"""
    segs = _segments(path.lower())
    return _in_workflows_dir(segs) and \
        _suffix(segs[-1]) in (".yml", ".yaml") and \
        not segs[-1].endswith((".lock.yml", ".lock.yaml"))


def _segments(path):
    return [s for s in path.split("/") if s]


def _basename(path):
    return path.rsplit("/", 1)[-1]


def _suffix(base):
    """拡張子。`.env` や `.zshrc` のような leading-dot file では ""。"""
    stem, dot, suf = base.rpartition(".")
    return "." + suf if dot and stem else ""


def classify_path(path):
    """1 file path の分類。戻り値は "hold" | "review"。
    hold は Lead のレビューがあっても lane では merge しない（人の判断）。
    review は Lead のレビューと通常のゲート（CI・thread）で merge される。"""
    if not path or "\x00" in path:
        return "review"
    low = path.strip().lower()
    segs = _segments(low)
    base = segs[-1] if segs else low
    suffix = _suffix(base)
    test_path = is_test_path(low)

    # 依存 manifest・lockfile は置き場所（apps/api/・.agents/ 等の hold path
    # 配下）ではなく file 種別で判定する。path で hold すると Dependabot の
    # minor/patch が置き場所だけで永久に止まる。renovate.json は依存ではなく
    # bot 設定なので path の hold を外さない
    if is_dependency_file(low) and base != "renovate.json":
        return "review"

    # .github/workflows/ 直下（*.lock.yml を除く）は `.github` セグメントの
    # hold からだけ外す。auth 等の substring・basename による hold は引き続き適用する
    in_workflows = _in_workflows_dir(segs) and \
        not base.endswith((".lock.yml", ".lock.yaml"))
    if any(s in HOLD_SEGMENTS for s in segs
           if not (in_workflows and s == ".github")):
        return "hold"
    if any(s.startswith(HOLD_SEGMENT_PREFIXES) for s in segs):
        return "hold"
    # plugin の skill（wwwyo/skills の plugins/<plugin>/skills/）も .agents 配下と
    # 同じく agent の振る舞いを変える。`skills` の segment だけで hold にすると、
    # skill 集そのものの repo（marketingskills 等）の PR が全部止まるので形で見る
    if len(segs) >= 4 and segs[0] == "plugins" and segs[2] == "skills":
        return "hold"
    if base in HOLD_BASENAMES or base.startswith(HOLD_BASENAME_PREFIXES):
        return "hold"
    if suffix in HOLD_SUFFIXES or low.endswith(".terraform.lock.hcl"):
        return "hold"
    if not test_path and any(s in HOLD_API_SEGMENTS for s in segs):
        return "hold"
    # workflow 名に test convention（*.test.* 等）が付いていても substring の
    # hold は外さない — `auth.test.yml` は test file ではなく workflow 名
    if (in_workflows or not test_path) and \
            any(k in low for k in HOLD_SUBSTRINGS):
        return "hold"
    return "review"


def _is_bot(a):
    login = (a or {}).get("login") or ""
    return bool((a or {}).get("is_bot")) or \
        login.endswith("[bot]") or login in BOTS


def _is_team_agent(a):
    return ((a or {}).get("login") or "") in TEAM_AGENT_AUTHORS


# wwwyo/skills の週次 upstream 更新（skillctrl-update workflow）。skill 本体
# （plugins/<plugin>/skills/<name>/）は always-hold 領域だが、この PR は保存済み intent に照らした AI 審査と
# repo テストを通った後に専用 App が出すもので、hold にすると誰も merge せず
# 更新が届かない（2026-11 に 2 週間止まった）。author・head branch・repo・
# 変更 path の全部が一致するときだけ hold から外して Lead のレビューに回す。人の skill 編集や
# 他の file を混ぜた PR は従来どおり hold。対象 skill は base の
# `.agents/skillctrl/lock.json` の upstreams に載る skill だけ — 手書き skill
# （この merge gate 自身を含む）を engine が書き換えても hold から外さない。
# 許可した path は segment に加えて名前（auth 等）による hold も外す。
# upstream の script 名で恒久的に止まるのを避け、内容は Lead が見る。
SKILLCTRL_UPDATE_REPO = "wwwyo/skills"
SKILLCTRL_UPDATE_HEAD = "automation/skillctrl-update"
SKILLCTRL_UPDATE_AUTHORS = {"app/wwwyo-skillctrl-update",
                            "wwwyo-skillctrl-update[bot]",
                            "wwwyo-skillctrl-update"}
SKILLCTRL_UPDATE_FILES = {".agents/skillctrl/lock.json", "skills-lock.json"}


def _pr_repo(meta):
    m = re.match(r"https://github\.com/([^/]+/[^/]+)/pull/",
                 (meta or {}).get("url") or "")
    return m.group(1).lower() if m else ""


def _skillctrl_update_head(meta):
    """author・head branch・repo が週次 upstream 更新 PR のものか。"""
    login = ((meta or {}).get("author") or {}).get("login") or ""
    return login in SKILLCTRL_UPDATE_AUTHORS and _is_bot(meta.get("author")) \
        and (meta.get("headRefName") or "") == SKILLCTRL_UPDATE_HEAD \
        and _pr_repo(meta) == SKILLCTRL_UPDATE_REPO


def skillctrl_managed_skills(repo, base_sha):
    """base commit の lock にある upstream 管理 skill。取れなければ空（hold 側）。"""
    try:
        raw = gh(["api", "-H", "Accept: application/vnd.github.raw",
                  f"repos/{repo}/contents/.agents/skillctrl/lock.json"
                  f"?ref={base_sha}"]).stdout
        return sorted((json.loads(raw or "{}").get("upstreams") or {}).keys())
    except Exception:  # noqa: BLE001 — 取れないときは例外を使わず hold に倒す
        return []


def is_skillctrl_update(touched, meta):
    """週次 upstream 更新 PR で、upstream 管理 skill の本体と lock だけを
    変えているか。meta["skillctrl_managed"] は ensure_facts が base の lock から
    入れる（無ければ何も許可しない）。"""
    if not _skillctrl_update_head(meta):
        return False
    managed = set(meta.get("skillctrl_managed") or ())

    def allowed(path):
        if path in SKILLCTRL_UPDATE_FILES:
            return True
        segs = _segments(path)
        # plugin manifest（.codex-plugin 等）は生成物で、更新 PR が触る理由が無い
        return len(segs) >= 5 and segs[0] == "plugins" and \
            segs[2] == "skills" and segs[3] in managed and \
            not any(s.startswith(".") for s in segs[1:]) and \
            ".." not in segs
    return bool(touched) and all(allowed(f) for f in touched)


def classify_pr(files, meta, renamed_from=()):
    """PR 単位の lane 分類。

    files は現存 path、renamed_from は rename で消えた旧 path
    （pr_files の戻り値）。hold の path 分類と bot_dep の whitelist は
    両方の union に掛ける — rename 元の hold path を見ないと rename で
    ポリシー領域を抜ける PR を通す。

    戻り値: {"lane": "hold"|"review", "reasons": [...],
             "classes": {path: class}, "bot_dep_only": bool}
    """
    touched = list(files) + list(renamed_from)
    classes = {f: classify_path(f) for f in touched}
    holds = [f for f, c in classes.items() if c == "hold"]

    if holds and is_skillctrl_update(touched, meta):
        return {"lane": "review", "reasons":
                ["skillctrl upstream refresh: skill bodies and lock only"],
                "classes": classes, "bot_dep_only": False,
                "skillctrl_update": True}

    # 常に hold の path が1つでも、または team の agent の PR → lane では merge しない
    team = _is_team_agent(meta.get("author"))
    if holds or team:
        return {"lane": "hold", "reasons":
                [f"always-hold path: {f}" for f in holds[:10]] +
                ([f"team agent author: {meta['author']['login']}"] if team else []),
                "classes": classes, "bot_dep_only": False}

    # github-actions ecosystem の更新先（.github/workflows/）も依存置き場
    # として whitelist に含める
    bot_dep_only = _is_bot(meta.get("author")) and bool(touched) and all(
        is_dependency_file(f) or is_actions_workflow(f) for f in touched)
    return {"lane": "review", "reasons": [], "classes": classes,
            "bot_dep_only": bot_dep_only}


# ---------- bot 依存更新の script 自動 ok ----------

# mise の [tools] は開発用依存として扱う。他の設定変更は自動 ok にしない。
DEP_SECTIONS = ("dependencies", "devDependencies",
                "peerDependencies", "optionalDependencies")
DEV_DEP_SECTIONS = ("devDependencies",)
# peerDependencies の変更は利用者側の依存解決に影響するため、minor/patch
# でも自動 ok にはせず Lead のレビューに回す。optionalDependencies は optional
# なので dependencies と同じ扱い（minor/patch のみ自動 ok）
NO_AUTO_OK_SECTIONS = ("peerDependencies",)
# package.json の写像として扱える npm 系 lockfile。対応する mise manifest
# の mise.lock も除外する。それ以外は「未マッピング」として Lead のレビューに回す。
NPM_LOCKFILE_BASENAMES = {"package-lock.json", "npm-shrinkwrap.json",
                          "bun.lock", "bun.lockb", "yarn.lock",
                          "pnpm-lock.yaml", "pnpm-lock.yml"}
DEP_SPEC_RE = re.compile(
    r"^([~^]?)v?(\d+)\.(\d+)\.(\d+)((?:[-+][0-9A-Za-z.\-]+)?)$")
TOOL_PIN_RE = re.compile(
    r"^v?(\d+)\.(\d+)\.(\d+)"
    r"(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?"
    r"(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$")


def is_mise_manifest(path):
    low = path.lower()
    return low in MISE_CONFIG_PATHS or _basename(low) in {"mise.toml", ".mise.toml"}


def tool_pin_order(spec):
    """固定 semver pin の比較キー。range・alias・commit pin は判定不能。"""
    m = TOOL_PIN_RE.fullmatch(spec) if isinstance(spec, str) else None
    if not m:
        return None
    version = tuple(int(m[i]) for i in (1, 2, 3))
    pre = m[4]
    identifiers = tuple((0, int(x)) if x.isdigit() else (1, x)
                        for x in pre.split(".")) if pre else ()
    return version, pre is None, identifiers


def mise_tool_updates(base_text, head_text):
    """[tools] の pin 更新だけを devDependencies 相当として全件返す。"""
    try:
        base, head = tomllib.loads(base_text), tomllib.loads(head_text)
    except (tomllib.TOMLDecodeError, TypeError):
        return None
    if any(base.get(k) != head.get(k)
           for k in (set(base) | set(head)) - {"tools"}):
        return None
    b, h = base.get("tools"), head.get("tools")
    if not isinstance(b, dict) or not isinstance(h, dict) or set(b) != set(h):
        return None
    updates = []
    for name in sorted(b):
        old, new = b[name], h[name]
        if old == new:
            continue
        if isinstance(old, dict) and isinstance(new, dict):
            old, new = dict(old), dict(new)
            old_pin, new_pin = old.pop("version", None), new.pop("version", None)
            if old != new:
                return None
            old, new = old_pin, new_pin
        elif not isinstance(old, str) or not isinstance(new, str):
            return None
        o, n = tool_pin_order(old), tool_pin_order(new)
        kind = "unknown"
        if o is not None and n is not None and n > o:
            kind = dep_bump_kind(".".join(map(str, o[0])),
                                 ".".join(map(str, n[0]))) if n[0] != o[0] else "prerelease"
        updates.append({"name": name, "section": "devDependencies",
                        "from": old, "to": new, "kind": kind})
    return updates


def file_at_ref(repo, path, ref):
    """repo の ref 時点の file 内容を raw で取る。無ければ ApiError。"""
    return gh(["api", "-X", "GET", "-H", "Accept: application/vnd.github.raw",
               f"repos/{repo}/contents/{path}",
               "-f", f"ref={ref}"], timeout=60).stdout


def _parse_dep_spec(spec):
    """`^1.2.3`・`1.2.3` 形式の単純 semver spec を (prefix, (a,b,c), suffix)
    に分解する。range・protocol・タグなど確定できない形は None。"""
    if not isinstance(spec, str):
        return None
    m = DEP_SPEC_RE.match(spec.strip())
    if not m:
        return None
    return (m.group(1),
            (int(m.group(2)), int(m.group(3)), int(m.group(4))),
            m.group(5))


def dep_bump_kind(old, new):
    """依存 spec の更新を major/minor/patch に分類する。prefix（^/~）の
    変更・suffix 変更・downgrade・range/protocol/タグ等の確定できない
    形は "unknown" — タイトルの自己申告ではなく実 spec の差だけを見る。
    0.x 台の minor・0.0.x 台の patch 更新は semver/caret 上
    breaking change を含みうるので
    "major" に格上げする（runtime 依存は Lead のレビューに回る）。"""
    o, n = _parse_dep_spec(old), _parse_dep_spec(new)
    if o is None or n is None or o[0] != n[0] or o[2] != n[2]:
        return "unknown"
    if n[1] <= o[1]:
        return "unknown"  # 同 version の記法差・downgrade は確定不能
    if n[1][0] != o[1][0]:
        return "major"
    if n[1][1] != o[1][1]:
        return "major" if o[1][0] == 0 else "minor"
    if o[1][0] == 0 and o[1][1] == 0:
        # ^0.0.x は npm semver 上 =0.0.x と同値で、patch 更新も互換境界を
        # 跨ぐため major 扱い
        return "major"
    return "patch"


def package_json_updates(base_text, head_text):
    """base/head の package.json の実差分から依存更新を全件出す。

    戻り値: [{"name","section","from","to","kind"}, ...] または None。
    None = 判定不能（parse 失敗・依存 section 以外の top-level key の
    変更・依存の追加/削除・section が dict でない）。依存以外の差分を
    含む PR を自動 ok にしないため、dep section 以外の変更も None にする。"""
    try:
        base, head = json.loads(base_text), json.loads(head_text)
    except (json.JSONDecodeError, TypeError):
        return None
    if not isinstance(base, dict) or not isinstance(head, dict):
        return None
    changed = [k for k in set(base) | set(head)
               if base.get(k) != head.get(k)]
    if any(k not in DEP_SECTIONS for k in changed):
        return None
    updates = []
    for sec in DEP_SECTIONS:
        b, h = base.get(sec) or {}, head.get(sec) or {}
        if not isinstance(b, dict) or not isinstance(h, dict) or \
                set(b) != set(h):
            return None
        for name in sorted(b):
            if b[name] == h[name]:
                continue
            updates.append({"name": name, "section": sec,
                            "from": b[name], "to": h[name],
                            "kind": dep_bump_kind(b[name], h[name])})
    return updates


def dep_auto_ok(repo, facts):
    """bot 依存更新のみの PR が script 側の自動 ok 対象かを、base/head の
    実 manifest 差分から判定する。Lead のレビューを待たず ok とみなせるのは
    全更新が minor/patch または devDependencies（major 含む）と確定できた
    場合だけ — runtime major（0.x 台の minor・0.0.x 台の patch を含む）・peerDependencies
    の更新・確定不能・依存以外の差分を含むものは
    eligible=False で Lead のレビューに残す。grouped PR は manifest の
    直接更新を全件見る（1件でも対象外なら全体が対象外）。
    mise の固定 tool pin 更新は devDependencies 相当として扱う。

    戻り値: {"eligible": bool, "updates": [...], "reasons": [...]}"""
    out = {"eligible": False, "updates": [], "reasons": []}
    v = facts["view"]
    if facts.get("renamed_from"):
        # rename 元と head 側 path の対応が取れないと base の正しい参照を
        # 組めないので判定不能
        out["reasons"].append("dependency file renamed")
        return out
    files = facts.get("files") or []
    pkg_dirs = {path.rsplit("/", 1)[0] if "/" in path else ""
                for path in files
                if _basename(path.lower()) == "package.json"}
    mise_dirs = {str(Path(path).parent) for path in files if is_mise_manifest(path)}
    # file 集合の静的チェックを先に済ませる — package.json 取得の API call
    # を挟んでから後続 file で弾くと結果が file 順に依存する
    manifests = []
    for path in files:
        fname = _basename(path.lower())
        if is_lockfile(path):
            # npm/mise の lockfile は同じ dir の対応 manifest の写像として
            # skip する。対応のない lockfile は未マッピング。
            pdir = path.rsplit("/", 1)[0] if "/" in path else ""
            if fname in NPM_LOCKFILE_BASENAMES and pdir in pkg_dirs:
                continue
            if fname == "mise.lock" and str(Path(path).parent) in mise_dirs:
                continue
            out["reasons"].append(f"unmapped lockfile: {path}")
            return out
        if fname != "package.json" and not is_mise_manifest(path):
            out["reasons"].append(f"unclassifiable manifest: {path}")
            return out
        manifests.append(path)
    updates = []
    for path in manifests:
        try:
            base_text = file_at_ref(repo, path, v.get("baseRefOid"))
            head_text = file_at_ref(repo, path, v.get("headRefOid"))
        except ApiError as e:
            out["reasons"].append(f"manifest unreadable: {path} ({e})")
            return out
        ups = (mise_tool_updates(base_text, head_text) if is_mise_manifest(path)
               else package_json_updates(base_text, head_text))
        if ups is None:
            out["reasons"].append(
                f"non-dependency or unparsable change: {path}")
            return out
        updates += [dict(u, file=path) for u in ups]
    if not updates:
        # lockfile のみ等、更新種別を確定できる manifest が無い
        out["reasons"].append("no dependency updates found")
        return out
    out["updates"] = updates
    for u in updates:
        spec = f"{u['name']} {u['from']} -> {u['to']}"
        if u["kind"] == "unknown":
            out["reasons"].append(f"unresolved version spec: {spec}")
        elif u["section"] in NO_AUTO_OK_SECTIONS:
            out["reasons"].append(f"peerDependencies update: {spec}")
        elif u["kind"] == "major" and u["section"] not in DEV_DEP_SECTIONS:
            out["reasons"].append(f"runtime major update: {spec}")
    out["eligible"] = not out["reasons"]
    return out


# ---------- unaddressed review ----------

def author_last_activity(pr):
    """author の最終活動（push・返信）。thread resolve の時刻は API から
    取れないので、head commit の committedDate と author の
    comment/review の最新を使う。"""
    author = (pr.get("author") or {}).get("login")
    latest = None
    for c in (pr.get("commits") or []):
        t = _ts(c.get("committedDate"))
        if t and (latest is None or t > latest):
            latest = t
    for c in (pr.get("comments") or []):
        if (c.get("author") or {}).get("login") != author:
            continue
        t = _ts(c.get("createdAt"))
        if t and (latest is None or t > latest):
            latest = t
    for rv in (pr.get("reviews") or []):
        if (rv.get("author") or {}).get("login") != author:
            continue
        t = _ts(rv.get("submittedAt"))
        if t and (latest is None or t > latest):
            latest = t
    return latest


def unaddressed_items(pr, threads):
    """未解消 thread + 最終活動より新しい CHANGES_REQUESTED。
    返り値は dispatch メッセージと dedup 署名に使う item dict の list。
    thread dict 全体が署名に入るので、未解消 thread への返信追加や
    isOutdated の反転は新しい署名 = 再 dispatch 対象になる（isOutdated は
    未解消として残す側に倒す — 古い diff 上の指摘でも未解消なら安全側）。"""
    items = []
    for t in threads:
        if t.get("isResolved"):
            continue
        cs = ((t.get("comments") or {}).get("nodes")) or []
        first = cs[0] if cs else {}
        items.append({
            "kind": "thread",
            "author": ((first.get("author") or {}).get("login")),
            "path": first.get("path") or "",
            "line": first.get("line"),
            "body": (first.get("body") or "")[:600],
            "sig": "t:" + hashlib.sha1(json.dumps(
                _thread_sig_view(t), sort_keys=True).encode()).hexdigest()[:12],
        })
    last_act = author_last_activity(pr)
    for rv in (pr.get("reviews") or []):
        if rv.get("state") != "CHANGES_REQUESTED":
            continue
        sub = _ts(rv.get("submittedAt"))
        if sub and last_act and sub <= last_act:
            continue  # 既に author の活動で応答済み
        items.append({
            "kind": "changes_requested",
            "author": ((rv.get("author") or {}).get("login")),
            "path": "", "line": None,
            "body": (rv.get("body") or "")[:600],
            "sig": "r:" + str(rv.get("id") or hashlib.sha1(
                json.dumps(rv, sort_keys=True,
                           default=str).encode()).hexdigest()[:12]),
            "submittedAt": rv.get("submittedAt"),
        })
    return items


def unaddressed_sig(items):
    return hashlib.sha1("|".join(sorted(i["sig"] for i in items))
                        .encode()).hexdigest()[:16]


def dispatch_items(repo, number, facts, state=None):
    """レビュー指摘と、author session で調査・修正する障害をまとめる。"""
    v = facts["view"]
    if (v.get("state") or "").upper() != "OPEN":
        return []
    items = unaddressed_items(v, facts["threads"])
    if (v.get("mergeable") or "").upper() == "CONFLICTING":
        items.append({"kind": "conflict", "body":
                      "PR の base との機械的な競合解消を試みる。",
                      "sig": "conflict:" + str(v.get("baseRefOid") or "")})
    chk = required_check_state(check_rollup(v), facts["required"])
    failing = sorted(set(chk["failing"] + chk["nonrequired_failing"]))
    if failing and _is_bot(v.get("author")):
        if facts.get("files") is None:
            facts["files"], facts["renamed_from"] = pr_files(repo, number)
        # bot が触った CI 全般ではなく、依存 manifest の更新だけを対象にする。
        # rename 元も含める（dep 以外が rename に関わるなら dep-only ではない）
        files = (facts["files"] or []) + (facts.get("renamed_from") or [])
        if files and all(is_dependency_file(p) for p in files):
            items.append({"kind": "dependency_ci", "body":
                          "依存更新の CI 失敗を調査する: " + ", ".join(failing),
                          "sig": "dependency_ci:" + "|".join(failing)})
    return items


# ---------- checks ----------

def check_rollup(pr):
    """statusCheckRollup を均一な check dict に正規化する。
    statusCheckRollup は head commit スコープなので、この集合は
    「現在 head の check 群」として扱える。"""
    checks = []
    for c in (pr.get("statusCheckRollup") or []):
        if c.get("__typename") == "CheckRun":
            checks.append({
                "name": c.get("name"), "kind": "CheckRun",
                "status": (c.get("status") or "").upper(),
                "conclusion": (c.get("conclusion") or "").upper(),
                "required": c.get("isRequired"),
                "url": c.get("detailsUrl"),
            })
        elif c.get("__typename") == "StatusContext":
            checks.append({
                "name": c.get("context"), "kind": "StatusContext",
                "status": (c.get("state") or "").upper(),
                "conclusion": (c.get("state") or "").upper(),
                "required": c.get("isRequired"),
                "url": c.get("targetUrl"),
            })
    return checks


def required_check_state(checks, required):
    """required context の状態集約。missing = protection にあるのに
    head に check が無い（pending 相当=安全側）。nonrequired_failing は
    ブロックしないが merge record に残す（PRD §CI）。"""
    by_name = {c["name"]: c for c in checks}
    failing, pending, missing, ok = [], [], [], []
    for ctx in required:
        c = by_name.get(ctx)
        if c is None:
            missing.append(ctx)
            continue
        st = c["status"]
        conc = c["conclusion"]
        if st == "COMPLETED":
            if conc in ("SUCCESS", "NEUTRAL", "SKIPPED"):
                ok.append(ctx)
            else:
                failing.append(ctx)
        elif st in ("SUCCESS", "NEUTRAL", "SKIPPED"):
            ok.append(ctx)
        elif st in ("FAILURE", "ERROR", "CANCELLED", "ACTION_REQUIRED",
                    "STARTUP_FAILURE", "TIMED_OUT"):
            failing.append(ctx)
        else:  # PENDING/QUEUED/IN_PROGRESS/EXPECTED/WAITING
            pending.append(ctx)
    req = set(required)
    nonreq_fail = [c["name"] for c in checks
                   if c["name"] not in req
                   and c["conclusion"] in
                   ("FAILURE", "ERROR", "CANCELLED", "TIMED_OUT",
                    "STARTUP_FAILURE", "ACTION_REQUIRED")]
    return {"failing": failing, "pending": pending, "missing": missing,
            "ok": ok, "nonrequired_failing": nonreq_fail}


# ---------- hard gate ----------

def review_bound(review, head):
    """現在の head を Lead がレビュー済みか（draft としてのレビューは数えない）。"""
    return bool(head) and (review or {}).get("sha") == head and \
        (review or {}).get("verdict") in ("lgtm", "changes")


def hard_gate(facts, review=None, via="lane", expect_sha=None):
    """merge 発行直前の再検証。全件を fresh facts から判定する。

    facts: {"view": pr_view, "files": [...], "renamed_from": [...],
            "threads": [...], "required": [...]}
    review: load_review() の記録（Lead のレビュー結果）
    via: "lane" のみ。

    戻り値: (ok, reasons)。reasons は NG 理由（ok 時は空）。"""
    if via != "lane":
        return False, ["unsupported merge route: " + str(via)]
    pr = facts["view"]
    r = []
    if (pr.get("state") or "").upper() != "OPEN":
        return False, [f"state is {pr.get('state')}"]
    # draft は author が未完成と明示した PR。plan の hold だけに頼らず、
    # merge 直前のこの gate でも弾く — plan 後に author が draft 化した場合も merge しない。
    if pr.get("isDraft"):
        return False, ["draft (author ready 待ち)"]
    head = pr.get("headRefOid")
    if expect_sha and head and head != expect_sha:
        return False, [f"head moved: expected {expect_sha[:8]}, "
                       f"now {head[:8]}"]
    mergeable = (pr.get("mergeable") or "").upper()
    if mergeable != "MERGEABLE":
        r.append(f"mergeable={mergeable or 'UNKNOWN'}")
    rd = (pr.get("reviewDecision") or "").upper()
    if rd == "CHANGES_REQUESTED":
        r.append("reviewDecision=CHANGES_REQUESTED")
    items = unaddressed_items(pr, facts["threads"])
    if items:
        r.append(f"unaddressed reviews: {len(items)}")
    roll = check_rollup(pr)
    chk = required_check_state(roll, facts["required"])
    if chk["failing"]:
        r.append(f"required check failing: {','.join(chk['failing'])}")
    if chk["pending"] or chk["missing"]:
        r.append(f"required check pending/missing: "
                 f"{','.join(chk['pending'] + chk['missing'])}")
    if not _author_eligible(pr):
        r.append("author not eligible for lane")
    ensure_facts(facts.get("repo") or "", pr.get("number"), facts)
    cls = classify_pr(facts["files"], pr, facts.get("renamed_from") or ())
    facts["cls"] = cls  # merge 側の event 記録が同じ分類を再利用する
    if cls["lane"] == "hold":
        r += ["lane=hold: " + x for x in cls["reasons"]]
    # script 自動 ok は gate と同じ基準を merge 直前の live facts から引き直す
    dep_auto = dep_auto_ok(facts.get("repo") or "", facts) \
        if cls.get("bot_dep_only") else None
    facts["dep_auto_ok"] = dep_auto  # merge の event 記録が再利用する
    if not (dep_auto and dep_auto["eligible"]):
        rv = review or {}
        if not review_bound(rv, head):
            r.append("no Lead review bound to current head" if not rv.get("sha")
                     else f"Lead review stale: {str(rv.get('sha'))[:8]} "
                          f"({rv.get('verdict')}) != head {(head or '')[:8]}")
        elif lead_recheck(facts["threads"], rv):
            r.append("Lead thread has replies or was resolved after the last review")
        if live_claim(rv):
            r.append("Lead review in progress")
    # review bot の approval は merge 条件にしない。指摘は unaddressed reviews で止める。
    return (not r), r


# ---------- Orca ----------

def github_repo(path):
    remote = sh(["git", "-C", str(path), "remote", "get-url", "origin"]).stdout.strip()
    match = re.fullmatch(r"(?:https?://github\.com/|git@github\.com:|"
                         r"ssh://git@github\.com(?::22)?/)([^/]+/[^/]+?)(?:\.git)?/?", remote)
    return match.group(1) if match else None


def worktree_ps(only=None):
    res = orca_json(["worktree", "ps"])
    if res.get("truncated"):
        raise ApiError("Orca worktree inventory incomplete")
    worktrees = (res or {}).get("worktrees") or []
    for w in worktrees:
        if only and w.get("worktreeId") != only:
            continue
        if w.get("hostId", "local") == "local" and w.get("path"):
            try:
                w["githubRepo"] = github_repo(w["path"])
            except ApiError:
                w["githubRepo"] = None
    return worktrees


def terminal_list(wtid):
    res = orca_json(["terminal", "list", "--worktree", wtid])
    if res.get("truncated"):
        raise ApiError("Orca terminal inventory incomplete")
    return (res or {}).get("terminals") or []


def _short_branch(b):
    return b.removeprefix("refs/heads/") if b else b


def find_worktree(worktrees, repo, number, head_ref):
    """dispatch routing: linkedPR.number → branch == headRef の順。
    戻り値 (worktree, how)。見つからなければ (None, None)。"""
    cands = [w for w in worktrees if w.get("githubRepo") == repo]
    for w in cands:
        lp = w.get("linkedPR") or {}
        if lp.get("number") == number and (lp.get("state") or "") == "open":
            return w, "linkedPR"
    if head_ref:
        for w in cands:
            if _short_branch(w.get("branch")) == head_ref:
                return w, "branch"
    return None, None


def agent_busy(worktree, terminals):
    """status だけでは subagent を観測できない。live/不明 terminal も占有。"""
    if worktree.get("status") == "working":
        return True
    if any(a.get("state") == "working"
           for a in (worktree.get("agents") or [])):
        return True
    return bool(worktree.get("liveTerminalCount") or
                worktree.get("unverifiableTerminalCount") or
                any(t.get("connected") is not False for t in terminals))


def dispatch_quiet_reason(pr):
    # updatedAt は push 以外の活動でも進むが、commit 時刻だけでは古い commit の
    # push を見逃す。安全側に PR 全体の更新を使い、head commit 時刻も併用する。
    times = [_ts(pr.get(k)) for k in ("updatedAt", "createdAt")]
    times.extend(_ts(c.get("committedDate")) for c in pr.get("commits", [])
                 if c.get("oid") == pr.get("headRefOid"))
    times = [t for t in times if t is not None]
    if not times:
        return "PR activity timestamp unavailable"
    until = max(times) + timedelta(seconds=DISPATCH_QUIET_S)
    if _now() < until:
        return f"PR recently updated; defer until {_iso(until)}"
    return None


def dispatch_worktree_reason(worktree):
    """git の index・tracked/untracked を読むだけ。取得不能も延期する。"""
    path = worktree.get("path")
    if not path or worktree.get("hostId", "local") != "local":
        return "worktree cleanliness unavailable"
    try:
        dirty = sh(["git", "--no-optional-locks", "-C", path, "status",
                    "--porcelain", "--untracked-files=all"], timeout=30).stdout
    except ApiError:
        return "worktree cleanliness unavailable"
    return "dirty worktree" if dirty else None


def _dispatch_eligible(pr):
    """dispatch/spawn の author 条件: wwwyo または bot のみ。"""
    a = pr.get("author") or {}
    return (a.get("login") or "") == OWNER or _is_bot(a)


def _author_eligible(pr):
    """見回りの対象にする author: dispatch の対象と team の agent。
    team の agent の PR は classify_pr が lane=hold にするので、merge はオーナーの承認だけで進む。"""
    return _dispatch_eligible(pr) or _is_team_agent(pr.get("author"))


def route_dispatch(worktrees, terminals_by_wt, repo, pr):
    """dispatch のルーティング決定（純粋判定部）。pr は pr_view の dict
    （author・number・headRefName を使う）。

    戻り値: {"route": "revive"|"spawn"|"defer"|"none",
             "worktree": w|None, "handle": h|None, "reason": str}
    """
    if not _dispatch_eligible(pr):
        return {"route": "none", "worktree": None, "handle": None,
                "reason": "author not eligible for dispatch/spawn"}

    reason = dispatch_quiet_reason(pr)
    if reason:
        return {"route": "defer", "worktree": None, "handle": None,
                "reason": reason}

    head = pr.get("headRefName")
    if any(w.get("repo") == repo.split("/")[-1] and not w.get("githubRepo")
           for w in worktrees):
        return {"route": "defer", "worktree": None, "handle": None,
                "reason": "worktree repository identity unavailable"}
    w, how = find_worktree(worktrees, repo, pr.get("number"), head)
    if w is None:
        # head branch を checkout 済みの worktree は branch fallback で
        # 上で拾えているはず — ここに来た時点で同 repo に head branch 占有は
        # 無いので spawn してよい
        return {"route": "spawn", "worktree": None, "handle": None,
                "reason": "no session; author eligible for spawn"}

    terms = terminals_by_wt.get(w.get("worktreeId"), [])
    if agent_busy(w, terms):
        return {"route": "defer", "worktree": w, "handle": None,
                "reason": "agent working or terminal live/unverifiable"}

    return {"route": "revive", "worktree": w, "handle": None,
            "reason": f"matched via {how}; no agent terminal"}


def checked_dispatch_route(worktrees, terminals_by_wt, repo, pr):
    """gate と dispatch は同じ安全条件を使う。dispatch は毎回再取得する。"""
    route = route_dispatch(worktrees, terminals_by_wt, repo, pr)
    if route["route"] == "revive":
        reason = dispatch_worktree_reason(route["worktree"])
        if reason:
            return dict(route, route="defer", handle=None, reason=reason)
    return route


# ---------- dispatch state ----------

def pr_key(repo, number):
    return f"{repo}#{number}"


def dispatch_state(state, repo, number):
    """write path 用: entry を作って返す。"""
    prs = state.setdefault("prs", {})
    return prs.setdefault(pr_key(repo, number),
                          {"dispatches": [], "rounds": [], "escalated": False})


def get_dispatch_state(state, repo, number):
    """read path 用: entry が無ければ default を返すが state には書かない
    （setdefault すると列挙した全 PR の空 entry が state.json に残り続ける）。"""
    return (state.get("prs") or {}).get(pr_key(repo, number)) or \
        {"dispatches": [], "rounds": [], "escalated": False}


def dispatch_allows(ds, head):
    """上限判定。戻り値 (allowed, reason, escalate)。
    同一 (PR, head) への送信は DISPATCH_MAX_PER_HEAD 回まで。
    dispatch を送った異なる head の数（往復ラウンド）が
    DISPATCH_MAX_ROUNDS に達したら打ち切り。上限到達は「機械的往復で
    解消しない」サインなので escalation で人間に回す。"""
    if ds.get("escalated"):
        return False, "escalated", False
    pending = ds.get("delivery_pending") or {}
    if pending.get("sha") == head:
        return False, "delivery unverified; inspect terminal before retry", True
    failure = ds.get("dispatch_failure") or {}
    if failure.get("sha") == head and failure.get("count", 0) >= DISPATCH_MAX_FAILURES:
        return False, f"repeated dispatch failure ({failure['count']}): {failure['error']}", True
    same_head = [d for d in ds.get("dispatches", []) if d.get("sha") == head]
    if len(same_head) >= DISPATCH_MAX_PER_HEAD:
        return False, f"dispatch cap per head ({DISPATCH_MAX_PER_HEAD})", True
    rounds = ds.get("rounds") or []
    if head in rounds or len(rounds) < DISPATCH_MAX_ROUNDS:
        return True, "", False
    return False, f"dispatch rounds cap ({DISPATCH_MAX_ROUNDS})", True


def dispatch_already_sent(ds, head, sig):
    return any(d.get("sha") == head and d.get("sig") == sig
               for d in ds.get("dispatches", []))


def mark_dispatch_sent(state, repo, number, head, sig, handle=None):
    ds = dispatch_state(state, repo, number)
    # handle も残す — escalate 時に「どの terminal を実査するか」を
    # report へ出せるようにする（delivery_pending は成功時に消えるため、
    # 上限到達による escalate ではここが唯一の手掛かりになる）。
    ds.setdefault("dispatches", []).append(
        {"sha": head, "sig": sig, "at": _iso(_now()), "handle": handle})
    ds["stale_ticks"] = 0  # 新しい指摘へ送ったので滞留カウントは戻す
    rounds = ds.setdefault("rounds", [])
    if head and head not in rounds:
        rounds.append(head)


# ---------- 実装者の対応待ち（bot 以外の PR） ----------
# bot 以外の PR は実装者（Duet・オーナー）が自分で判断して直すので、見回りは
# dispatch しない。待ちが始まってから 1 時間、PR も動かず、Lead の worker も
# 直していない PR だけ Slack でオーナーに知らせる。

def author_waits(view, items, required):
    """実装者が対応するまで merge できない理由の一覧（空なら待っていない）。"""
    waits = []
    threads = sum(1 for it in items if it["kind"] == "thread")
    if threads:
        waits.append(f"未解消の thread {threads} 件")
    if any(it["kind"] == "conflict" for it in items):
        waits.append("base との競合")
    if (view.get("reviewDecision") or "").upper() == "CHANGES_REQUESTED":
        waits.append("変更依頼のレビュー")
    failing = required_check_state(check_rollup(view), required)["failing"]
    if failing:
        waits.append("required check の失敗: " + ", ".join(sorted(failing)))
    return waits


def notify_token(head, items, waits):
    return (head or "") + "|" + hashlib.sha1(
        "\n".join(waits + sorted(i["sig"] for i in items)).encode()
    ).hexdigest()[:16]


def slack_channel(repo):
    if repo.startswith("fudoki-hensansitu/"):
        return SLACK_FUDOKI
    return SLACK_CHANNELS.get(repo, SLACK_ME)


def wait_since(state, repo, num, token, now=None):
    """この待ち（token）を見回りが最初に見た時刻。競合・check の失敗は PR を
    更新しないので、PR の updatedAt では待ちの長さを測れない。"""
    rec = state.setdefault("author_waits", {})
    key = pr_key(repo, num)
    if (rec.get(key) or {}).get("token") != token or not _ts(rec[key].get("since")):
        rec[key] = {"token": token, "since": _iso(now or _now())}
    return _ts(rec[key]["since"])


@functools.cache
def bot_workers():
    """Orca の bot が始めた worker（`orca bot work list` の item）。読めない bot
    （paired server の bot など）は飛ばす。bot の一覧を読めなければ ApiError。"""
    out = []
    for bot in orca_json(["bot", "list"]).get("bots") or []:
        try:
            out += orca_json(["bot", "work", "list", "--bot", bot["name"]]).get("items") or []
        except ApiError as e:
            print(f"pr_triage: skip bot {bot['name']}: {e}", file=sys.stderr)
    return out


def pr_worker(workers, repo, num, url):
    """PR を直している worker（working で idle でない）。idle の worker は入力待ちで
    止まっているので数えない（数えると通知が出ないままになる）。dispatch の worktree が
    detached だと pr は空なので、title の PR の URL・`owner/name#N`・`name#N` でも見る。"""
    owner, name = repo.split("/", 1)
    ref = re.compile(rf"(?<![\w./-])(?:{re.escape(owner)}/)?{re.escape(name)}#{num}(?!\d)"
                     + (rf"|{re.escape(url)}(?!\d)" if url else ""))
    for w in workers:
        if w.get("state") != "working" or w.get("idle"):
            continue
        if (url and (w.get("pr") or {}).get("url") == url) or ref.search(w.get("title") or ""):
            return w
    return None


def notify_decision(state, repo, num, view, token, waits, now=None):
    """通知を出すか。戻り値は plan の action。"""
    now = now or _now()
    why = "実装者の対応待ち（" + "、".join(waits) + "）"
    waited = int((now - wait_since(state, repo, num, token, now)).total_seconds() // 60)
    quiet = dispatch_quiet_reason(view)
    if quiet:
        return {"type": "hold", "reason": f"{why}: {quiet}"}
    if waited * 60 < DISPATCH_QUIET_S:
        return {"type": "hold", "reason": f"{why}: 待ちが始まって {waited} 分"}
    sent = (state.get("notified") or {}).get(pr_key(repo, num)) or {}
    # Board の頃の entry（via が無い）はオーナーに届いていないので、Slack に 1 度出し直す
    if sent.get("token") == token and sent.get("via") == "slack":
        return {"type": "hold", "reason": "実装者の対応待ち（Slack で通知済み）"}
    try:
        worker = pr_worker(bot_workers(), repo, num, view.get("url"))
    except ApiError as e:
        # Orca を読めないだけで gate 全体（merge を含む）を止めない。通知は次 tick に回す
        return {"type": "hold", "reason": f"{why}: Lead の worker を確かめられない: {e}"}
    if worker:
        return {"type": "hold", "reason": f"{why}: Lead の worker が対応中"
                                          f"（{worker.get('dispatchId') or worker.get('id')}）"}
    return {"type": "notify", "waits": waits, "token": token}


def owner_merge_decision(state, repo, num, head):
    """merge できる状態の always-hold の PR を、オーナーに Slack で聞くか。"""
    asked = (state.get("owner_merge") or {}).get(pr_key(repo, num)) or {}
    # message が Slack の投稿でない entry（Board の頃の分）は聞いていないものとして聞き直す
    if asked.get("sha") == head and slack_thread(asked.get("message")):
        return {"type": "hold", "reason": "オーナーの merge 待ち（Slack に投稿済み）"}
    return {"type": "owner-merge", "head": head}


def owner_merge_ready(facts, review):
    """hard gate で残る理由が always-hold の path だけで、Lead の lgtm が今の head にあるか。"""
    ok, reasons = hard_gate(facts, review=review)
    held = [x for x in reasons if x.startswith("lane=hold: ")]
    if ok or not held:
        return False, reasons or ["always-hold の PR ではない"]
    rest = [x for x in reasons if x not in held]
    if (review or {}).get("verdict") != "lgtm":
        rest.append(f"Lead verdict {(review or {}).get('verdict')}")
    return not rest, rest


def slack_pr_link(repo, view):
    """Slack の自動リンクは URL の後ろを空白まで取り込むので、URL を裸で置かず <url|label> にする。"""
    return f"<{view.get('url')}|{repo}#{view.get('number')}>"


def build_owner_merge_message(repo, view, head):
    return "\n".join([
        f"{NOTIFY_MENTION} 【相談】{view.get('title') or ''} PR の merge 判断",
        f"- {slack_pr_link(repo, view)}",
        f"- Lead の LGTM: {head[:7]}",
        "- CI green・未解消の thread 0・conflict なし",
        f"- team の agent（{view['author']['login']}）の PR なので、見回りは merge しない"
        if _is_team_agent(view.get("author"))
        else "- 見回りが merge しない path を触るので、見回りは merge しない",
        "- この thread で Lead を mention して「merge して」と返せば Lead が merge する",
    ])


# merge・close は見れば分かるので、merge 待ちの投稿に reaction だけを付け、投稿はしない
OWNER_MERGE_DONE_EMOJI = {"MERGED": "white_check_mark", "CLOSED": "x"}


# orca slack は rate limit の Retry-After を最長 180 秒待って再試行するので、それより長く待つ
ORCA_SLACK_TIMEOUT_S = 240


def _orca_slack(args, text=None):
    try:
        r = subprocess.run([ORCA, "slack", *args, "--json"], input=text,
                           stdin=None if text is not None else subprocess.DEVNULL,
                           capture_output=True, text=True, timeout=ORCA_SLACK_TIMEOUT_S)
    except subprocess.TimeoutExpired:
        raise ApiError(f"orca slack {args[0]} timed out after {ORCA_SLACK_TIMEOUT_S}s")
    try:
        d = json.loads(r.stdout or "{}")
    except json.JSONDecodeError:
        d = {}
    if not isinstance(d, dict):
        d = {}
    if r.returncode != 0 or d.get("ok") is False:
        raise ApiError(f"orca slack {args[0]} failed({r.returncode}): "
                       f"{(r.stderr.strip() or str(d.get('error') or ''))[:400]}")
    return d.get("result") or {}


def slack_post(target, text):
    """target は channel か thread の ref。投稿の ref を返す（無ければ None）。
    orca slack post に idempotency key は無いので、呼び手は投稿の直後に state を書く。"""
    return (_orca_slack(["post", target, "--text-file", "-"], text).get("target") or {}).get("ref")


def slack_react(message, emoji):
    _orca_slack(["react", message, emoji])


def slack_thread(ref):
    """投稿の ref（slack:<team>:<channel>:<thread ts>:<ts>。channel 直下の投稿は thread ts が空）から、
    その投稿を親にした thread の ref（slack:<team>:<channel>:<ts>）を返す。形が違えば None。"""
    parts = str(ref or "").split(":")
    if len(parts) != 5 or parts[0] != "slack" or not parts[4] or parts[3] not in ("", parts[4]):
        return None
    return ":".join(parts[:3] + [parts[4]])


def is_unsent_ref(ref):
    """orca slack post が Slack に送る前に返す仮の ref（slack:<team>:<channel>::post-<uuid>）か。"""
    return str(ref or "").rsplit(":", 1)[-1].startswith("post-")


def sent_ref(ref):
    """仮の ref を、送られた投稿の本物の ref（ts を持つ形）に解く。orca slack read は仮の ref を
    受けると、その投稿を target に返す。まだ送られていなければ仮の ref のまま返す。"""
    if not is_unsent_ref(ref):
        return ref
    return (_orca_slack(["read", ref, "--limit", "1"]).get("target") or {}).get("ref") or ref


def owner_approval(asked, message_ref):
    """message_ref が merge 待ちの投稿の thread にある、人の返答か。(返答, 拒む理由) を返す。
    orca slack read は書き手を表示名でしか返さず、本人を確かめられない。script は bot・app の
    投稿だけを弾き、書き手がオーナーかは、オーナーの mention で起きた Lead が Slack の出来事の
    書き手で確かめてから --owner-approved を付ける。"""
    try:
        posted = sent_ref(asked.get("message"))
    except ApiError as e:
        return None, f"merge 待ちの投稿（{asked.get('message')}）を Slack で引けない: {e}"
    if is_unsent_ref(posted):
        return None, f"merge 待ちの投稿（{asked.get('message')}）が Slack にまだ届いていない"
    thread = slack_thread(posted)
    if not thread:
        return None, "merge 待ちの Slack の投稿の ref が state に無い"
    if not message_ref.startswith(thread + ":") or message_ref == thread + ":" + thread.rsplit(":", 1)[1]:
        return None, f"{message_ref} は merge 待ちの投稿（{asked['message']}）の thread の返答ではない"
    try:
        messages = _orca_slack(["read", thread, "--limit", "100"]).get("messages") or []
    except ApiError as e:
        return None, f"Slack の thread を読めない: {e}"
    reply = next((m for m in messages if m.get("ref") == message_ref), None)
    if not reply:
        return None, f"{message_ref} が merge 待ちの投稿（{asked['message']}）の thread に無い"
    if reply.get("app"):
        return reply, f"{message_ref} は bot の投稿（{reply.get('author')}）で、オーナーの返答ではない"
    return reply, None


def build_notify_message(repo, view, waits):
    author = (view.get("author") or {}).get("login") or "?"
    return "\n".join([
        f"{NOTIFY_MENTION} 【連絡】{view.get('title') or ''} PR が実装者の対応待ちで止まっている",
        f"- {slack_pr_link(repo, view)}（作成者 {author}）",
        "- 待っているもの: " + "、".join(waits),
        "- 実装者が対応するまで merge できない。待ちが始まってから 1 時間、PR も動いていない",
    ])


def _jst_hm(ts):
    t = _ts(ts or "")
    return t.astimezone(JST).strftime("%m/%d %H:%M") if t else "?"


def lead_posts_since(view, since):
    """since より後に Lead（orca-bots）が PR に書いた comment・review の数。"""
    t0 = _ts(since or "")
    if not t0:
        return 0
    posts = [(c, "createdAt") for c in view.get("comments") or ()] + \
            [(r, "submittedAt") for r in view.get("reviews") or ()]
    return sum(1 for p, key in posts
               if (p.get("author") or {}).get("login") in LEAD_LOGINS
               and (_ts(p.get(key) or "") or t0) > t0)


def build_lead_stall_message(repo, view, decision):
    since = _jst_hm(decision.get("since"))
    posts = decision.get("lead_posts") or 0
    if posts:
        # 返信はしたが記録が無い: 会話は動いていて、手順（review-start・review-result）を飛ばした
        lines = [
            f"{NOTIFY_MENTION} 【連絡】{view.get('title') or ''} PR は Lead が返信したがレビューの記録が無い",
            f"- {slack_pr_link(repo, view)}",
            f"- {since} からの再レビューの依頼 {decision.get('requests')} 回に、Lead は PR に "
            f"{posts} 回返信したが、review-result の記録が無い（pr-review skill の手順を飛ばした）",
        ]
    else:
        lines = [
            f"{NOTIFY_MENTION} 【連絡】{view.get('title') or ''} PR のレビューで Lead が止まっている",
            f"- {slack_pr_link(repo, view)}",
            f"- {since} からの再レビューの依頼 {decision.get('requests')} 回に、"
            "Lead のレビュー結果が無い",
        ]
    if decision.get("dead_claims"):
        lines.append(f"- 始めたまま結果を返さずに切れたレビュー: {decision['dead_claims']} 回")
    chat = decision.get("chat")
    lines.append(f"- 止まっていそうな Lead の会話: {chat}" if chat
                 else "- Lead の会話は分からない（`orca bot chats --bot Lead` で探す）")
    lines.append("- 見回りはこの PR に再レビューを頼まない。Lead がレビュー結果を返すと再開する")
    return "\n".join(lines)


# ---------- dispatch message ----------

def build_dispatch_message(repo, pr, items, review=None):
    lines = [
        "[pr-merge-lane] PR の対応を依頼します: "
        f"{pr.get('url')}",
        f"repo: {repo} PR #{pr.get('number')} "
        f"「{pr.get('title') or ''}」",
        "",
        "まず各指摘が妥当かを判断し、すべての thread に返答してください"
        "（直した・見送る理由）。返答の無い thread は未解消として merge を止めます。"
        "直した thread は返答して自分で resolve する。見送るとき、"
        "Lead の nit は「対応しない」と書けば自分で resolve してよい。Lead の must・should と"
        "CodeRabbit 等の bot の thread を見送るときは自分で resolve せず、Lead の再レビューを待つ。"
        "人が始めた thread はその人が resolve する。merge はこちらで行うので不要です。",
        "",
        "push 後は CI を監視し、指摘対応が終わったら draft なら ready にしてください。"
        "再レビューの依頼はこちらで出すので不要です。",
        "",
    ]
    body = re.sub(r"\s+", " ", (review or {}).get("body") or "").strip()
    if body:
        lines += ["Lead の最新のレビュー（見送りを認めない理由を含む）:",
                  body[:800], ""]
    lines.append("未対応の指摘・障害:")
    if any(it["kind"] in ("conflict", "dependency_ci") for it in items):
        lines += [
            "競合・依存更新の CI 失敗は "
            "~/src/github.com/wwwyo/skills/plugins/local/skills/pr-auto-merge/references/repair.md を読んで処理する。",
            "該当 PR・base・失敗ログだけを調べる。機械的な追従以外は hold。"
            "cooldown は rerun・回避しない。push 前に OPEN と head を再確認する。"
            "修正後は PR に根拠を書き、merge せず次 tick に返す。", "",
        ]
    for i, it in enumerate(items, 1):
        loc = f" {it['path']}:{it['line']}" if it.get("path") else ""
        who = f" ({it['author']})" if it.get("author") else ""
        body = re.sub(r"\s+", " ", it.get("body") or "").strip()[:400]
        lines.append(f"{i}. [{it['kind']}]{loc}{who} {body}")
    msg = "\n".join(lines)
    if len(msg) > DISPATCH_MSG_MAX:
        msg = msg[:DISPATCH_MSG_MAX - 60] + \
            "\n... (省略 — 残りは PR の review thread を参照)"
    return msg


# ---------- send / spawn ----------

def pi_delivery_evidence(cwd, text, since):
    """対象 cwd の新しい user input と後続 generation だけを確認する。"""
    safe_path = "--" + re.sub(r"[/\\:]", "-", re.sub(r"^[/\\]", "", cwd)) + "--"
    agent_dir = Path(os.environ.get("PI_CODING_AGENT_DIR", Path.home() / ".pi/agent"))
    for path in (agent_dir / "sessions" / safe_path).glob("*.jsonl"):
        try:
            if path.stat().st_mtime < since.timestamp():
                continue
            with path.open(encoding="utf-8") as f:
                header = json.loads(next(f))
                if header.get("type") != "session" or header.get("cwd") != cwd:
                    continue
                matched = False
                for line in f:
                    try:
                        event = json.loads(line)
                    except json.JSONDecodeError:
                        continue  # 書き込み途中の末尾行は次回確認する
                    message = event.get("message") or {}
                    if event.get("type") != "message":
                        continue
                    if message.get("role") == "user":
                        content = message.get("content") or []
                        body = "".join(c.get("text", "") for c in content
                                       if isinstance(c, dict) and c.get("type") == "text")
                        ts = _ts(event.get("timestamp"))
                        matched = body == text and ts is not None and ts >= since
                    elif matched and message.get("role") == "assistant":
                        if message.get("stopReason") in ("error", "aborted"):
                            continue
                        content = message.get("content") or []
                        generated = any(isinstance(c, dict) and (
                            (c.get("type") == "text" and c.get("text")) or
                            (c.get("type") == "thinking" and c.get("thinking")) or
                            (c.get("type") == "toolCall" and c.get("name")))
                            for c in content)
                        if not generated:
                            continue
                        return {"kind": "pi_session", "session_id": header.get("id"),
                                "message_id": event.get("id"),
                                "provider": message.get("provider"),
                                "model": message.get("model")}
        except (OSError, StopIteration, ValueError, TypeError):
            continue
    return None


def _unsent_dispatch_error(handle, detail):
    """入力未送信の dispatch 失敗を ApiError のメッセージにする。同じ結果
    （close 成功／失敗）なら同じ文字列になるので、`dispatch_failure` の
    連続回数が理由の表記ゆれでリセットされない。"""
    closed = close_unsent_terminal(handle)
    tail = "terminal closed" if closed else "terminal close failed (残置)"
    return f"tui-idle not satisfied: {detail}; {tail}"


def send_prompt(handle, text, fallback_cwds=()):
    """Orca の turn_started、または local pi の新しい generation で確認する。
    未確認なら入力を再送しない。呼び出し側が pending を永続化している。

    terminal の worktreePath が欠落・不一致でも、呼び出し元が知っている
    対象 worktree の path を fallback_cwds に渡すと session JSONL を探せる —
    metadata 欠落だけで「未確認→escalate」に倒れるのを避ける。
    """
    since = _now()
    terminal = orca_json(["terminal", "show", "--terminal", handle]).get("terminal") or {}
    local_pi = terminal.get("agentIdentity") == "pi" and terminal.get("executionHostId") == "local"
    cwds = []
    if local_pi:
        for cwd in [terminal.get("worktreePath"), *fallback_cwds]:
            if cwd and cwd not in cwds:
                cwds.append(cwd)
    try:
        res = orca_json(["terminal", "send", "--terminal", handle,
                         "--text", text, "--enter",
                         "--wait-submit", str(SEND_WAIT_S)], timeout=90)
    except ApiError as e:
        return False, {"error": str(e)}
    if "turn_started" in json.dumps(res or {}, ensure_ascii=False):
        return True, res
    if cwds:
        deadline = time.monotonic() + SEND_WAIT_S
        while True:
            for cwd in cwds:
                evidence = pi_delivery_evidence(cwd, text, since)
                if evidence:
                    return True, {"receipt": res, "evidence": evidence}
            if time.monotonic() >= deadline:
                break
            time.sleep(1)
    return False, res


def pi_worker_command():
    """個人 repo の repair worker は delegate の worker/personal を使う。"""
    policy = Path(__file__).resolve().parents[2] / "delegate" / "SKILL.md"
    try:
        rows = policy.read_text(encoding="utf-8").splitlines()
    except OSError as e:
        raise ApiError(f"delegate policy unreadable: {e}") from e
    # pi の catalog に無い UID は delegate の次候補へ進む。認証/API 障害は
    # generation が確認できなければ escalate し、受理済みかもしれない入力を再送しない。
    catalog = sh(["mise", "x", "--", "pi", "--offline", "--list-models"], timeout=30)
    available = {f"{parts[0]}/{parts[1]}" for line in catalog.stdout.splitlines()
                 if len(parts := line.split()) == 6}
    for line in rows:
        cells = [cell.strip() for cell in line.strip("|").split("|")]
        if cells[0] == "worker" and len(cells) == 4:
            for candidate in cells[2].split(","):
                match = re.fullmatch(r"\d+\. pi:([\w./-]+):(off|minimal|low|medium|high|xhigh|max)", candidate.strip())
                if match:
                    model, thinking = match.groups()
                    if model in available:
                        return shlex.join(["mise", "x", "--", "pi",
                                           "--model", model, "--thinking", thinking])
            break
    raise ApiError("delegate worker/personal has no available pi candidate")


def repo_inventory():
    """Orca に登録済みの repo 一覧。切り詰め・取得不能は ApiError（fail-closed）。"""
    inventory = orca_json(["repo", "list"])
    if inventory.get("truncated"):
        raise ApiError("Orca repo inventory incomplete")
    return inventory.get("repos") or []


def canonical_checkout(repo, repos):
    """spawn の前提になる canonical checkout を1つに定める。

    gate と dispatch が同じ解決を使う — gate がここで失敗する repo に
    dispatch を出すと、spawn が毎 tick 失敗して head ごとに上限到達の
    escalate コメントが積まれる（ローカル環境の不足を PR の障害として
    扱ってしまう）。
    """
    repo_name = repo.split("/")[-1]
    candidates = [Path(r["path"]) for r in repos
                  if r.get("path") and r.get("executionHostId", "local") == "local"
                  and (r.get("displayName") == repo_name or
                       (r.get("gitRemoteIdentity") or {}).get("canonicalKey") ==
                       f"github.com/{repo}")]
    candidates.extend(Path.home() / "src" / "github.com" / owner / repo_name
                      for owner in REPO_OWNERS)
    matching = []
    unavailable = []
    for path in dict.fromkeys(candidates):
        if not path.is_dir():
            continue
        try:
            identity = github_repo(path)
        except ApiError as e:
            unavailable.append(str(e))
            continue
        if identity and identity != repo:
            # transferred repo は remote と canonicalKey が食い違うので API で
            # 引き直す。解決できない候補は「対象か不明」なので、dispatch 全体を
            # 落とさず候補から外す（他の候補が 1 つに定まればよい）
            try:
                identity = (gh_json(["api", f"repos/{identity}"]) or {}).get("full_name")
            except (ApiError, AttributeError, ValueError) as e:
                unavailable.append(f"{path}: {e}")
                continue
        if identity == repo:
            matching.append(path)
    if len(matching) != 1:
        detail = f"; candidate errors: {'; '.join(unavailable)}" if unavailable else ""
        raise ApiError(f"canonical checkout ambiguous or unavailable for {repo}{detail}")
    return matching[0]


def dispatch_checkout_reason(repo, repos):
    """spawn 経路の dispatch を出してよいか。出せないときは hold 理由を返す。

    repo 単位で毎 tick 見直すので、checkout を置けば次 tick から dispatch に戻る。
    """
    try:
        canonical_checkout(repo, repos)
    except ApiError as e:
        return str(e)
    return None


def spawn_worktree(repo, number, head_ref):
    """専用 worktree に pi を起動し (handle, path, wtid) を返す。
    pi は ready 前の prompt を保持しないので起動後に wait/send する。
    head branch は agent 起動前に作成した worktree 内で checkout する。"""
    command = pi_worker_command()
    name = f"pr{number}-review"
    canonical = canonical_checkout(repo, repo_inventory())
    try:
        res = orca_json(["worktree", "create", "--repo", f"path:{canonical}",
                         "--name", name, "--no-parent"], timeout=300)
    except ApiError as e:
        # repo 未登録 (repo_not_found) のときだけ登録して再試行する
        # timeout 等の非回復エラーで再試行すると原因を覆い隠すので絞る
        if "repo_not_found" not in str(e):
            raise
        orca_json(["repo", "add", "--path", str(canonical)], timeout=60)
        res = orca_json(["worktree", "create", "--repo",
                         f"path:{canonical}", "--name", name,
                         "--no-parent"], timeout=300)
    wt = (res or {}).get("worktree") or {}
    wtid = wt.get("id") or wt.get("worktreeId")
    path = wt.get("path") or (wtid or "").split("::", 1)[-1]
    if not wtid or not path:
        raise ApiError(f"worktree create returned no path: {res}")

    # head branch を checkout（他 worktree で checkout 済みでないことは
    # gate 側で確認済み。ここでの失敗は spawn 失敗として上位へ）
    sh(["git", "-C", path, "fetch", "origin", head_ref], timeout=120)
    # 非ゼロは fallback で拾うので check=False。timeout は ApiError に変換され、
    # 送信前失敗として dispatch_failure の記録に載る（素の TimeoutExpired は
    # _cmd_dispatch の ApiError 捕捉を素通りする）。
    r = sh(["git", "-C", path, "checkout", head_ref], timeout=60, check=False)
    if r.returncode != 0:
        # local branch が無い/既存で拾えないなら FETCH_HEAD から作る
        r = sh(["git", "-C", path, "checkout", "-b", head_ref, "FETCH_HEAD"],
               timeout=60, check=False)
        if r.returncode != 0:
            raise ApiError(f"checkout {head_ref} failed: "
                           f"{r.stderr.strip()[:300]}")
    # remote 側が進んでいるなら fast-forward だけ追従する（merge commit は
    # 作らない — local 実体が残っている場合の分岐は動かさない）
    sh(["git", "-C", path, "merge", "--ff-only", "FETCH_HEAD"],
       timeout=60, check=False)
    res = orca_json(["terminal", "create", "--worktree", "id:" + wtid,
                     "--command", command], timeout=120)
    handle = ((res or {}).get("terminal") or {}).get("handle") or \
        (res or {}).get("handle")
    if not handle:
        raise ApiError(f"terminal create returned no handle: {res}")
    return handle, path, wtid


def close_unsent_terminal(handle):
    """入力未送信で中断した dispatch が作った terminal を閉じる。

    `wait_tui_idle` の失敗（`terminal_handle_stale` 等）は「まだ1文字も
    送っていない」状態なので安全に閉じられる。閉じないと対象 worktree に
    live terminal が残り、次 tick の dispatch ガード（`agent_busy` は
    `liveTerminalCount` を占有とみなす）が同じ PR を永久に defer する —
    失敗が1 tick の遅延ではなく、人間が terminal を閉じるまで続く詰まりに
    変わる。閉じられたかを返す（失敗は dispatch 失敗の理由に残す）。
    """
    try:
        orca_json(["terminal", "close", "--terminal", handle], timeout=60)
        return True
    except ApiError:
        return False


def wait_tui_idle(handle):
    try:
        res = orca_json(["terminal", "wait", "--terminal", handle,
                         "--for", "tui-idle",
                         "--timeout-ms", str(TUI_IDLE_TIMEOUT_MS)],
                        timeout=TUI_IDLE_TIMEOUT_MS / 1000 + 60)
    except ApiError as e:
        return False, {"error": str(e)}
    w = (res or {}).get("wait") or res or {}
    return bool(w.get("satisfied")), res


# ---------- plan / tick ----------

def pr_facts(repo, number, base_cache):
    """gate/merge 共通の事実収集。files は遅延 — unaddressed
    や早期 hold で classify に届かない PR 分の API call を省く（None = 未取得。
    ensure_facts が使用直前に埋める）。required はほぼ全経路で必要なので
    ここで取る。"""
    v = pr_view(repo, number)
    v["reviews"] = pr_reviews(repo, number)
    base = v.get("baseRefName") or "main"
    if (repo, base) not in base_cache:
        base_cache[(repo, base)] = required_contexts(repo, base)
    return {
        "repo": repo,
        "view": v,
        "files": None,
        "renamed_from": None,
        "threads": pr_threads(repo, number),
        "required": base_cache[(repo, base)],
    }


def ensure_facts(repo, number, facts):
    """files の遅延取得。classify が要る経路に進んだ PR で
    だけ呼ぶ。None = 未取得として取得する（注入済みの値はそのまま使う）。
    取得失敗はそのまま ApiError — gate/merge の fail-closed に載せる。"""
    if facts.get("files") is None:
        facts["files"], facts["renamed_from"] = pr_files(repo, number)
    view = facts.get("view") or {}
    if _skillctrl_update_head(view) and "skillctrl_managed" not in view:
        view["skillctrl_managed"] = skillctrl_managed_skills(
            repo, view.get("baseRefOid") or view.get("baseRefName") or "main")


def review_request_token(head, replied):
    return head + "|" + ",".join(sorted(replied))


def lead_silent(req, review):
    """前の再レビュー依頼（req）の後に、Lead がレビューの結果を記録していないか。"""
    asked = _ts(req.get("at"))
    if not asked:
        return False
    done = _ts(review.get("at")) if review.get("verdict") else None
    return not done or done < asked


def dead_claims_since(state, repo, num, since):
    """since より後に始まり、結果を返さずに切れた Lead の claim（turn が死んだ）。"""
    return [d for d in (state.get("lead_dead_claims") or {}).get(pr_key(repo, num)) or ()
            if since is None or (_ts(d.get("at")) or since) >= since]


def note_dead_claim(state, repo, num, review, now=None):
    """切れた claim を記録する。review-result は claim の無い記録で上書きするので、
    記録に claim が残っていて生きていなければ、その会話は結果を返さずに止まった。
    次の gate より先に review-start が取り直した分は、review-start が expired_claims に残す。"""
    cs = list(review.get("expired_claims") or ())
    if (review.get("claim") or {}).get("id") and not live_claim(review, now):
        cs.append(review["claim"])
    dead = state.setdefault("lead_dead_claims", {}).setdefault(pr_key(repo, num), [])
    for c in cs:
        if not c.get("id") or any(d.get("id") == c["id"] for d in dead):
            continue
        dead.append({"id": c["id"], "sha": c.get("sha"), "at": c.get("at"), "chat": c.get("chat")})
        append_event("review_claim_expired", repo=repo, pr=num, sha=c.get("sha"),
                     claim=c["id"], claimed_at=c.get("at"), chat=c.get("chat"))


def review_request_decision(state, repo, num, head, replied, review, now=None):
    """再レビュー依頼を出すか、Lead が応えないのをオーナーに知らせるか。戻り値は plan の action。

    依頼の回数は、Lead が結果を返すまで head が進んでも数え続ける。token（head と返答）ごとに
    数えると、Lead の会話が止まったまま head が進むたびに 1 回目に戻り、止まった会話へ依頼を
    送り続けるだけで誰にも知らせないため。結果を返さずに切れた claim も 1 回に数える。"""
    now = now or _now()
    if live_claim(review, now):
        return {"type": "hold", "reason": "Lead がレビュー中"}
    req = (state.get("review_requests") or {}).get(pr_key(repo, num)) or {}
    fresh = req.get("token") != review_request_token(head, replied)
    at = _ts(req.get("at"))
    waiting = bool(at and (now - at).total_seconds() < REVIEW_REQUEST_WAIT_S)
    if lead_silent(req, review):
        if req.get("notified"):
            return {"type": "hold", "reason": "Lead が再レビューを返さない（Slack で通知済み）"}
        since = req.get("first_at") or req.get("at")
        dead = dead_claims_since(state, repo, num, _ts(since))
        tries = int(req.get("count") or 0) + len(dead)
        if tries >= REVIEW_REQUEST_MAX and (fresh or not waiting):
            chat = next((d.get("chat") for d in reversed(dead) if d.get("chat")), None) \
                or (review.get("claim") or {}).get("chat") or review.get("chat")
            return {"type": "notify", "kind": "lead", "requests": int(req.get("count") or 0),
                    "dead_claims": len(dead), "since": since, "chat": chat}
    if waiting and not fresh:
        return {"type": "hold", "reason": "再レビュー依頼済み（Lead の結果待ち）"}
    return {"type": "request-review", "head": head, "replied": replied}


def compute_pr_decision(pr, facts, worktrees, terms_cache, state):
    """1 PR 分の action 決定（gate の中核）。戻り値は plan の1エントリ分。

    順番: 対象外（draft・author）→ 再レビュー依頼（head が進んだ・
    Lead の thread に返答がある）→ bot 以外は対応待ちの通知、bot は dispatch（未解消の thread・競合・依存 CI）
    → CI・mergeable → merge。always-hold の path を含む PR は merge の代わりに hold を返す。再レビューを dispatch より先に置くのは、author が
    直して push した直後に、Lead がまだ見ていない thread で dispatch を送り直さないため。"""
    repo, num = pr["repo"], pr["number"]
    v = facts["view"]
    head = v.get("headRefOid")
    entry = {"repo": repo, "number": num, "title": v.get("title"),
             "url": v.get("url"), "head": head,
             "author": (v.get("author") or {}).get("login"),
             "actions": []}
    if (v.get("state") or "").upper() != "OPEN":
        entry["note"] = f"state {v.get('state')} (raced with enumeration)"
        return entry

    def hold(reason):
        entry["actions"].append({"type": "hold", "reason": reason})
        return entry

    # draft は author が「未完成」と明示した PR。ready 化されるまで再レビュー・
    # merge の対象にしない。hard_gate も同じ draft を弾く（race 対策）。
    if v.get("isDraft"):
        return hold("draft (author ready 待ち)")
    if not _author_eligible(v):
        return hold(f"author {v.get('author', {}).get('login')}"
                    " ineligible for lane")
    ensure_facts(repo, num, facts)
    cls = classify_pr(facts["files"], v, facts.get("renamed_from") or ())
    entry["lane"] = cls["lane"]
    entry["lane_reasons"] = cls["reasons"]
    entry["bot_dep_only"] = cls["bot_dep_only"]

    # --- Lead のレビュー ---
    # bot 依存更新のみの PR: 実 manifest 差分から全更新が minor/patch・
    # devDependencies（major 含む）と確定できるものは Lead のレビューを待たない。
    dep_auto = dep_auto_ok(repo, facts) if cls["bot_dep_only"] else None
    auto_ok = bool(dep_auto and dep_auto["eligible"])
    if dep_auto is not None:
        entry["dep_auto_ok"] = auto_ok
    review = load_review(repo, num)
    entry["review"] = {k: review.get(k) for k in ("sha", "verdict", "at")} \
        if review.get("sha") else None
    if not auto_ok:
        # Lead がこの PR を読んでいる間は、記録の新旧にかかわらず dispatch も merge も出さない。
        # 前の head の lgtm が残っていても、読み直しの結果を待つ
        note_dead_claim(state, repo, num, review)
        if live_claim(review):
            return hold("Lead がレビュー中")
        replied = lead_recheck(facts["threads"], review)
        if not review_bound(review, head) or replied:
            entry["actions"].append(review_request_decision(
                state, repo, num, head, replied, review))
            return entry

    items = dispatch_items(repo, num, facts, state)

    # --- bot 以外の PR: 直さず、待ちのまま 1 時間止まっていたら Slack で知らせる ---
    if not _is_bot(v.get("author")):
        waits = author_waits(v, items, facts["required"])
        if waits and _is_team_agent(v.get("author")):
            return hold("作者の対応待ち（" + "、".join(waits) + "）: team の agent は"
                        " GitHub のレビューの thread で直す")
        if waits:
            entry["actions"].append(notify_decision(
                state, repo, num, v, notify_token(head, items, waits), waits))
            return entry
        (state.get("author_waits") or {}).pop(pr_key(repo, num), None)
        items = []

    sig = unaddressed_sig(items) if items else ""
    ds = get_dispatch_state(state, repo, num)

    # --- dispatch（未解消の thread・競合・依存 CI の対応を merge 判定より先に行う） ---
    if items:
        entry["dispatch_kinds"] = sorted({it["kind"] for it in items})
        allowed, why, escalate = dispatch_allows(ds, head)
        if ds.get("escalated"):
            return hold("escalated previously; resume after inspection")
        if escalate:
            entry["actions"].append({"type": "escalate", "reason": why,
                                     "items": len(items)})
            return entry
        if not allowed:
            return hold(why)
        if dispatch_already_sent(ds, head, sig):
            # 同じ指摘が残ったままの滞留も往復の一種 — session が
            # 応答しない場合に限りなく hold し続けないよう tick を数えて
            # 上限で escalate する
            dsm = dispatch_state(state, repo, num)
            dsm["stale_ticks"] = int(dsm.get("stale_ticks") or 0) + 1
            if dsm["stale_ticks"] >= DISPATCH_STALE_TICKS:
                entry["actions"].append({
                    "type": "escalate",
                    "reason": "dispatch items persist "
                              f"{dsm['stale_ticks']} ticks after dispatch",
                    "items": len(items)})
                return entry
            return hold("already dispatched for this head+items "
                        f"(stale {dsm['stale_ticks']}/{DISPATCH_STALE_TICKS})")
        w, _how = find_worktree(worktrees, repo, num, v.get("headRefName"))
        if w and w.get("worktreeId") not in terms_cache:
            terms_cache[w["worktreeId"]] = terminal_list(w["worktreeId"])
        route = checked_dispatch_route(worktrees, terms_cache, repo, v)
        if route["route"] in ("none", "defer"):
            # none（author 非対象）は永続、defer（作業中）は次 tick で
            # 再評価 — どちらも dispatch subcommand が no-op で終わる
            # だけなので、session 起動コストを払わず hold にする
            return hold(route["reason"])
        entry["actions"].append({
            "type": "dispatch", "route": route["route"],
            "reason": route["reason"],
            "worktree": (route["worktree"] or {}).get("worktreeId"),
            "handle": route.get("handle"),
            "items": len(items), "sig": sig})
        return entry

    # --- merge 候補判定 ---
    rd = (v.get("reviewDecision") or "").upper()
    if rd == "CHANGES_REQUESTED":
        return hold("reviewDecision=CHANGES_REQUESTED")
    mergeable = (v.get("mergeable") or "").upper()
    if mergeable != "MERGEABLE":
        return hold(f"mergeable={mergeable or '?'}")
    chk = required_check_state(check_rollup(v), facts["required"])
    if chk["failing"]:
        return hold(f"required check failing: {','.join(chk['failing'])}")
    if chk["pending"] or chk["missing"]:
        return hold("required check pending/missing: "
                    f"{','.join(chk['pending'] + chk['missing'])}")

    # always-hold の PR も Lead のレビューと対応までは同じに回し、merge だけを人に残す
    if cls["lane"] == "hold":
        if review.get("verdict") != "lgtm":
            return hold("人の判断: " + "; ".join(cls["reasons"]))
        entry["actions"].append(owner_merge_decision(state, repo, num, head))
        return entry

    action = {"type": "merge", "via": "lane", "head": head,
              "bot_dep_only": cls["bot_dep_only"],
              "dep_auto_ok": auto_ok,
              "nonrequired_failing": chk["nonrequired_failing"]}
    if auto_ok:
        action["dep_updates"] = dep_auto["updates"]
    entry["actions"].append(action)
    return entry


def cmd_gate(a):
    # --no-lock でも STATE_DIR は要る（lock を飛ばすと _lock_acquire 内の
    # mkdir も走らず、plan/state の書き込み先が無い path になる）
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    run_id = None
    try:
        if not a.no_lock:
            run_id = _lock_acquire(LOCK_TTL_S)
            if not run_id:
                # 前回 run が残っている → この tick は起動しない
                emit({"ok": True, "run": False, "reason": "locked"})
                sys.exit(1)
        # lock 取得後に読む — 前の run が release 直前に save_state した
        # 最終書き込み（merged/escalated/dispatch 回数）を取りこぼして
        # 古い snapshot で save_state → 上書き消失させないため
        st = load_state()
        _gate(a, st, run_id)
    except Exception as e:
        # fail-closed: API 失敗の tick では merge・削除を実行しない。
        # run_id が無い = 自分の lock を持っていないので release もしない
        # （他人の lock を消さない）
        if run_id:
            _lock_release(run_id)
        msg = str(e) if isinstance(e, ApiError) else \
            f"{type(e).__name__}: {e}"
        append_event("tick_error", error=msg)
        fail(msg, code=2)


def _merge_events(dates):
    """reconcile 用: 指定日の merge record を (repo, pr, sha) の集合で
    まとめて読む（intent 件数分だけ jsonl を読み直さない）。"""
    out = set()
    for d in dates:
        for ev in read_events(d):
            if ev.get("event") == "merge":
                out.add((ev.get("repo"), ev.get("pr"), ev.get("sha")))
    return out


def prune_state(st, days=30):
    """state.json の無制限成長を止める — 再レビュー依頼・dispatch の記録は
    jsonl が監査用の正本なので、動作に要る分（直近期間）だけ残す。"""
    cutoff = _now() - timedelta(days=days)

    def old(ts):
        t = _ts(ts or "")
        return t is not None and t < cutoff

    # 旧 lane（judge・sweep）の記録は読む所が無い
    st.pop("merged", None)
    st.pop("judge", None)
    for k, q in list((st.get("review_requests") or {}).items()):
        if old(q.get("at")):
            st["review_requests"].pop(k)
    for k, q in list((st.get("lead_dead_claims") or {}).items()):
        if all(old(d.get("at")) for d in q):
            st["lead_dead_claims"].pop(k)
    for k, q in list((st.get("notified") or {}).items()):
        if old(q.get("at")):
            st["notified"].pop(k)
    for k, q in list((st.get("author_waits") or {}).items()):
        if old(q.get("since")):
            st["author_waits"].pop(k)
    for k, d in list((st.get("prs") or {}).items()):
        if d.get("delivery_pending"):
            continue  # 未確認入力は日数・dispatch 実績によらず実査まで残す
        # 失敗記録も at で期限を切る。timestamp の無い旧 record も捨てる —
        # 残すと失敗だけの entry が prune されず state.json が伸び続ける。
        failure = d.get("dispatch_failure") or {}
        if failure and (not failure.get("at") or old(failure["at"])):
            d.pop("dispatch_failure", None)
            failure = {}
        acts = [x.get("at") for x in d.get("dispatches", []) if x.get("at")]
        if not acts:
            # dispatch 実績が無い entry は read path で作られた空殻
            # （escalated だけ立っているものは往復の記録なので残す）
            if not d.get("escalated") and not d.get("stale_ticks") and not failure:
                st["prs"].pop(k)
        elif all(old(x) for x in acts) and not failure:
            # 失敗記録が新しいうちは上限判定に要るので entry を残す
            st["prs"].pop(k)


def _block_spawn_without_checkout(plan_entries, st):
    """spawn 経路の dispatch を、canonical checkout が定まる repo にだけ出す。

    checkout が無い・一意でない repo へ dispatch を出すと、spawn が毎 tick
    失敗し、head ごとに上限到達の escalate コメントが積まれる — ローカル
    環境の不足が PR 側の障害として記録され、report の Hold も原因を
    表さない。repo 単位で判定して hold にし、checkout が置かれれば次 tick
    から自動で dispatch に戻す（state の記録もそこで消す）。
    """
    repos_needed = sorted({e["repo"] for e in plan_entries
                           for a in e["actions"]
                           if a["type"] == "dispatch"
                           and a.get("route") == "spawn"})
    if not repos_needed:
        return
    try:
        repos = repo_inventory()
    except ApiError as e:
        # inventory を読めない間は spawn を出さない（fail-closed）。
        # 次 tick に再確認するので、復旧すれば dispatch に戻る
        reasons = {r: f"repo inventory unavailable: {e}" for r in repos_needed}
    else:
        reasons = {r: dispatch_checkout_reason(r, repos) for r in repos_needed}
    blocked = st.setdefault("dispatch_unavailable", {})
    for repo in repos_needed:
        reason = reasons[repo]
        if not reason:
            blocked.pop(repo, None)
            continue
        if (blocked.get(repo) or {}).get("reason") != reason:
            append_event("dispatch_unavailable", repo=repo, reason=reason)
        blocked[repo] = {"reason": reason, "at": _iso(_now())}
    if not blocked:
        st.pop("dispatch_unavailable", None)
    for entry in plan_entries:
        reason = reasons.get(entry["repo"])
        if not reason:
            continue
        entry["actions"] = [
            {"type": "hold", "reason": reason}
            if (a["type"] == "dispatch" and a.get("route") == "spawn") else a
            for a in entry["actions"]]


def action_counts(plan_entries):
    """plan の action 種別件数。既知の種別は 0 でも入れて、tick-summary の
    各項と plan_generated の記録をそのまま突き合わせられるようにする。"""
    counts = {t: 0 for t in PLAN_ACTION_TYPES}
    for entry in plan_entries:
        for action in entry.get("actions") or []:
            t = action.get("type")
            counts[t] = counts.get(t, 0) + 1
    return counts


def _gate(a, st, run_id):
    # intent reconcile: 前回 crash 等で record が欠落した merge を拾い直す。
    # merge 発行前に intent を書いているので、API が受理した直後に
    # process が死んでもここで MERGED を確認して record を補完する
    recorded = _merge_events(
        {_today_jst(),
         (datetime.now(JST) - timedelta(days=1)).strftime("%Y-%m-%d")})
    for key, it in list((st.get("merge_intents") or {}).items()):
        try:
            v = gh_json(["pr", "view", str(it["number"]), "--repo",
                         it["repo"], "--json", "state,headRefOid"])
        except ApiError:
            continue  # reconcile 失敗は次 tick に回す（intent は残す）
        if (v.get("state") or "").upper() == "MERGED":
            sha = it.get("sha") or v.get("headRefOid")
            if (it["repo"], it["number"], sha) not in recorded:
                append_event("merge", repo=it["repo"], pr=it["number"],
                             sha=sha, via=it.get("via", "?"),
                             reconciled=True)
            st.get("merge_intents", {}).pop(key, None)
        else:
            # MERGED 以外（OPEN=受理前に死んだ・CLOSED=拒否された）=
            # merge は成立していないので intent を落とす
            st.get("merge_intents", {}).pop(key, None)
    prune_state(st)
    save_state(st)

    prs = list_open_prs()
    worktrees = worktree_ps()
    base_cache, terms_cache = {}, {}
    entries = [(p, pr_facts(p["repo"], p["number"], base_cache))
               for p in prs]

    plan_entries = [compute_pr_decision(p, facts, worktrees, terms_cache, st)
                    for p, facts in entries]
    _block_spawn_without_checkout(plan_entries, st)
    open_keys = {pr_key(p["repo"], p["number"]) for p in prs}
    for asked in (st.get("owner_merge") or {}).values():
        repo, num = asked["repo"], asked["number"]
        if pr_key(repo, num) not in open_keys:
            plan_entries.append({"repo": repo, "number": num, "actions": [
                {"type": "owner-merge-done"}]})

    counts = action_counts(plan_entries)
    has_work = any(counts[t] for t in PLAN_WORK_ACTIONS)

    plan = {"generated_at": _iso(_now()), "date": _today_jst(),
            "run_id": run_id,
            "prs": plan_entries,
            "report": {"md": str(ME_REPO / "daily" / _today_jst() /
                                 "pr-watch.md"),
                       "jsonl": str(jsonl_path())}}
    PLAN_FILE.write_text(json.dumps(plan, ensure_ascii=False, indent=1),
                         encoding="utf-8")
    # plan artifact は次 tick で上書きされるため、tick 単位の復元・窓確定の
    # 監査用に jsonl へ plan 生成の記録を残す（evaluator は plan の generated_at
    # と次 tick の generated_at で窓を確定する）。action 種別の件数も残す —
    # tick-summary の request-review/dispatch/hold 等は plan の action 件数であり、
    # plan が上書きされた後に照合できるのはこの event だけになる。
    try:
        append_event("plan_generated",
                     run_id=run_id,
                     generated_at=plan["generated_at"],
                     date=plan["date"],
                     pr_count=len(plan_entries),
                     action_count=sum(counts.values()),
                     actions_by_type=counts,
                     has_work=has_work)
    except Exception as e:
        print(f"pr_triage: plan_generated append failed: {e}",
              file=sys.stderr)
    save_state(st)
    if not has_work:
        if run_id:
            _lock_release(run_id)
        emit({"ok": True, "run": False, "reason": "no actions",
              "prs": len(prs)})
        sys.exit(1)
    emit({"ok": True, "run": True, "plan": str(PLAN_FILE), "run_id": run_id,
          "actions": sum(counts.values()),
          "actions_by_type": counts})


def cmd_plan(a):
    try:
        emit({"ok": True,
              **json.loads(PLAN_FILE.read_text(encoding="utf-8"))})
    except (FileNotFoundError, json.JSONDecodeError):
        emit({"ok": True, "run": False, "reason": "no plan"})


# ---------- dispatch ----------

def cmd_dispatch(a):
    try:
        # 直接 CLI を並行実行しても、最新 state の確認から送信結果の保存まで直列化する。
        STATE_DIR.mkdir(parents=True, exist_ok=True)
        with (STATE_DIR / "dispatch.lock").open("w") as lock:
            fcntl.flock(lock.fileno(), fcntl.LOCK_EX)
            return _cmd_dispatch(a)
    except ApiError as e:
        append_event("dispatch_failed", repo=a.repo, pr=a.number,
                     error=str(e))
        fail(str(e))


def _cmd_dispatch(a):
    st = load_state()
    facts = pr_facts(a.repo, a.number, {})
    try:
        return _dispatch(a, st, facts)
    except ApiError as e:
        ds = dispatch_state(st, a.repo, a.number)
        head = facts["view"].get("headRefOid")
        previous = ds.get("dispatch_failure") or {}
        count = previous.get("count", 0) + 1 if (
            previous.get("sha") == head and previous.get("error") == str(e)) else 1
        ds["dispatch_failure"] = {"sha": head, "error": str(e), "count": count,
                                  "at": _iso(_now())}
        save_state(st)
        if count < DISPATCH_MAX_FAILURES:
            raise
        append_event("dispatch_failed", repo=a.repo, pr=a.number, error=str(e))
        emit({"ok": True, "dispatched": False, "needs_escalate": True,
              "reason": f"repeated dispatch failure ({count}): {e}"})


def _dispatch(a, st, facts):
    v = facts["view"]
    head = v.get("headRefOid")
    items = dispatch_items(a.repo, a.number, facts, st)
    if not items:
        emit({"ok": True, "dispatched": False,
              "reason": "no dispatch items (stale plan)"})
        return
    sig = unaddressed_sig(items)
    ds = get_dispatch_state(st, a.repo, a.number)
    allowed, why, escalate = dispatch_allows(ds, head)
    if escalate:
        emit({"ok": True, "dispatched": False, "needs_escalate": True,
              "reason": why})
        return
    if not allowed:
        emit({"ok": True, "dispatched": False, "reason": why})
        return
    if dispatch_already_sent(ds, head, sig):
        emit({"ok": True, "dispatched": False,
              "reason": "already sent for head+items"})
        return

    msg = build_dispatch_message(a.repo, v, items)
    worktrees = worktree_ps()
    w, _how = find_worktree(worktrees, a.repo, a.number,
                            v.get("headRefName"))
    terms = {}
    if w:
        terms = {w["worktreeId"]: terminal_list(w["worktreeId"])}
    route = checked_dispatch_route(worktrees, terms, a.repo, v)
    if route["route"] in ("defer", "none"):
        emit({"ok": True, "dispatched": False, "reason": route["reason"],
              "defer": route["route"] == "defer"})
        return

    fallback_cwds = []
    if route["route"] == "revive":
        res = orca_json(["terminal", "create", "--worktree",
                         route["worktree"]["worktreeId"],
                         "--command", pi_worker_command()], timeout=120)
        handle = ((res or {}).get("terminal") or {}).get("handle") or \
            (res or {}).get("handle")
        if not handle:
            raise ApiError(f"terminal create returned no handle: {res}")
        fallback_cwds = [(route.get("worktree") or {}).get("path")]
        ok, detail = wait_tui_idle(handle)
        if not ok:
            raise ApiError(_unsent_dispatch_error(handle, detail))
    else:  # spawn
        handle, wpath, _wtid = spawn_worktree(
            a.repo, a.number, v.get("headRefName"))
        fallback_cwds = [wpath]
        ok, detail = wait_tui_idle(handle)
        if not ok:
            raise ApiError(_unsent_dispatch_error(handle, detail))

    # 呼び出しが中断しても次 tick が同じ入力を再送しないよう、送信前に保存する。
    pending = dispatch_state(st, a.repo, a.number)
    pending.pop("dispatch_failure", None)
    pending["delivery_pending"] = {"sha": head, "sig": sig, "handle": handle,
                                   "at": _iso(_now())}
    save_state(st)
    msg += "\n[pr-merge-lane delivery " + str(uuid.uuid4()) + "]"
    delivered, detail = send_prompt(handle, msg, fallback_cwds)
    if not delivered:
        # 入力が受理された可能性があるため、次 tick でも再送しない。
        append_event("dispatch_failed", repo=a.repo, pr=a.number,
                     error="turn_started not observed")
        emit({"ok": True, "dispatched": False,
              "reason": "turn_started not observed", "detail": detail,
              "needs_escalate": True})
        return
    pending.pop("delivery_pending", None)
    mark_dispatch_sent(st, a.repo, a.number, head, sig, handle)
    save_state(st)
    append_event("dispatch", repo=a.repo, pr=a.number, sha=head,
                 route=route["route"], items=len(items),
                 kinds=sorted({it["kind"] for it in items}))
    emit({"ok": True, "dispatched": True,
          "route": route["route"], "items": len(items)})


def cmd_escalate(a):
    try:
        return _cmd_escalate(a)
    except ApiError as e:
        fail(str(e))


def _cmd_escalate(a):
    st = load_state()
    ds = dispatch_state(st, a.repo, a.number)
    if ds.get("escalated"):
        emit({"ok": True, "escalated": False, "reason": "already"})
        return
    # 実査する terminal を report へ出せるようにする。dispatch_failed 直後は
    # delivery_pending に、成功済み dispatch では最後の dispatch 記録に handle が残る。
    handle = (ds.get("delivery_pending") or {}).get("handle")
    if not handle:
        dispatches = ds.get("dispatches") or []
        handle = dispatches[-1].get("handle") if dispatches else None
    body = (a.reason or "") or \
        "レビュー指摘・PR 修正の対応が上限に達したため、自動応答を打ち切りました。" \
        "以降は人間の判断が必要です（pr-merge-lane）。"
    gh(["pr", "comment", str(a.number), "--repo", a.repo,
        "--body", body])
    ds["escalated"] = True
    save_state(st)
    append_event("escalate", repo=a.repo, pr=a.number, reason=body[:200],
                 handle=handle)
    emit({"ok": True, "escalated": True, "handle": handle,
          "state_file": str(STATE_FILE)})


def cmd_resume(a):
    try:
        return _cmd_resume(a)
    except ApiError as e:
        fail(str(e))


def _cmd_resume(a):
    """人間が実査した後に escalation を解除し、routine の対象へ戻す。

    escalate は escalated を立てるだけで解除する経路が無く、実査して未送達を
    確認しても plan は hold（escalated previously）を返し続ける — 人手で
    state.json を編集するまで PR が routine から外れる。送信回数・往復ラウンドも
    数え直すのは、解除しても同じ head の cap に当たって即 escalate し直すだけに
    なるため（旧値は resume event に残す）。送達済みの PR に使うと二重送信に
    なるので、未達を実査で確認したときだけ呼ぶ。"""
    reason = (a.reason or "").strip()
    if not reason:
        fail("resume requires --reason (実査結果と、もう一度送ってよい根拠)")
    st = load_state()
    before = get_dispatch_state(st, a.repo, a.number)
    if not (before.get("escalated") or before.get("delivery_pending") or
            before.get("dispatch_failure")):
        emit({"ok": True, "resumed": False, "reason": "nothing to reset",
              "state_file": str(STATE_FILE)})
        return
    # 実査した terminal を report・event に残す（escalate と同じ解決順）。
    handle = (before.get("delivery_pending") or {}).get("handle")
    if not handle:
        dispatches = before.get("dispatches") or []
        handle = dispatches[-1].get("handle") if dispatches else None
    prior = {"escalated": bool(before.get("escalated")),
             "dispatches": len(before.get("dispatches") or []),
             "rounds": list(before.get("rounds") or []),
             "pending_sha": (before.get("delivery_pending") or {}).get("sha"),
             "failure_count": (before.get("dispatch_failure") or {}).get("count")}
    ds = dispatch_state(st, a.repo, a.number)
    for key in ("escalated", "delivery_pending", "dispatch_failure"):
        ds.pop(key, None)
    ds["dispatches"] = []
    ds["rounds"] = []
    ds["stale_ticks"] = 0
    save_state(st)
    rec = append_event("resume", repo=a.repo, pr=a.number,
                       reason=reason[:200], handle=handle, prior=prior)
    emit({"ok": True, "resumed": True, "handle": handle,
          "state_file": str(STATE_FILE), "record": rec})


# ---------- request-review ----------

def cmd_request_review(a):
    try:
        return _cmd_request_review(a)
    except ApiError as e:
        fail(str(e))


def cmd_notify(a):
    try:
        return _cmd_notify(a)
    except ApiError as e:
        fail(str(e))


def _cmd_notify(a):
    """plan の後に状態が変わっていれば知らせない（実装者・Lead が動いた・閉じた・通知済み）。"""
    facts = pr_facts(a.repo, a.number, {})
    v = facts["view"]
    head = v.get("headRefOid")
    if (v.get("state") or "").upper() != "OPEN" or v.get("isDraft"):
        emit({"ok": True, "notified": False, "sha": head,
              "reason": f"state {v.get('state')} draft={bool(v.get('isDraft'))}"})
        return
    review = load_review(a.repo, a.number)
    replied = lead_recheck(facts["threads"], review)
    if not review_bound(review, head) or replied:
        _notify_lead_stall(a, v, head, replied, review)
        return
    if _is_bot(v.get("author")):
        emit({"ok": True, "notified": False, "sha": head,
              "reason": "bot PR は dispatch で直す"})
        return
    if _is_team_agent(v.get("author")):
        emit({"ok": True, "notified": False, "sha": head,
              "reason": "team の agent は GitHub のレビューの thread で直す"})
        return
    items = dispatch_items(a.repo, a.number, facts)
    waits = author_waits(v, items, facts["required"])
    if not waits:
        emit({"ok": True, "notified": False, "sha": head,
              "reason": "実装者の対応待ちではない"})
        return
    st = load_state()
    token = notify_token(head, items, waits)
    decision = notify_decision(st, a.repo, a.number, v, token, waits)
    if decision["type"] != "notify":
        emit({"ok": True, "notified": False, "sha": head,
              "reason": decision["reason"]})
        return
    channel = slack_channel(a.repo)
    slack_post(channel, build_notify_message(a.repo, v, waits))
    st.setdefault("notified", {})[pr_key(a.repo, a.number)] = {
        "token": token, "sha": head, "at": _iso(_now()), "via": "slack", "channel": channel}
    save_state(st)
    append_event("owner_notified", repo=a.repo, pr=a.number, sha=head,
                 channel=channel, waits=waits)
    emit({"ok": True, "notified": True, "sha": head, "channel": channel,
          "waits": waits})


def _notify_lead_stall(a, v, head, replied, review):
    st = load_state()
    decision = review_request_decision(st, a.repo, a.number, head, replied, review)
    if decision["type"] != "notify":
        emit({"ok": True, "notified": False, "sha": head,
              "reason": decision.get("reason") or "Lead のレビュー待ち（まだ知らせない）"})
        return
    decision["lead_posts"] = lead_posts_since(v, decision["since"])
    channel = slack_channel(a.repo)
    slack_post(channel, build_lead_stall_message(a.repo, v, decision))
    st["review_requests"][pr_key(a.repo, a.number)]["notified"] = _iso(_now())
    save_state(st)
    append_event("lead_stall_notified", repo=a.repo, pr=a.number, sha=head, channel=channel,
                 requests=decision["requests"], dead_claims=decision["dead_claims"],
                 chat=decision["chat"], lead_posts=decision["lead_posts"])
    emit({"ok": True, "notified": True, "sha": head, "channel": channel, "kind": "lead",
          "chat": decision["chat"], "lead_posts": decision["lead_posts"]})


def cmd_owner_merge(a):
    try:
        return _cmd_owner_merge(a)
    except ApiError as e:
        fail(str(e))


def _cmd_owner_merge(a):
    """plan の後に状態が変わっていれば頼まない（head が進んだ・閉じた・依頼済み）。"""
    facts = pr_facts(a.repo, a.number, {})
    v = facts["view"]
    head = v.get("headRefOid")
    review = load_review(a.repo, a.number)
    ready, why = owner_merge_ready(facts, review)
    if not ready:
        emit({"ok": True, "asked": False, "sha": head, "reason": "; ".join(why)})
        return
    st = load_state()
    decision = owner_merge_decision(st, a.repo, a.number, head)
    if decision["type"] != "owner-merge":
        emit({"ok": True, "asked": False, "sha": head, "reason": decision["reason"]})
        return
    key = pr_key(a.repo, a.number)
    channel = slack_channel(a.repo)
    message = slack_post(channel, build_owner_merge_message(a.repo, v, head))
    if not message:
        # ref が無いと承認の照合と閉じたときの reaction ができない
        raise ApiError("orca slack post: no ref in the output")
    st.setdefault("owner_merge", {})[key] = {
        "repo": a.repo, "number": a.number, "sha": head, "at": _iso(_now()),
        "channel": channel, "message": message}
    save_state(st)
    append_event("owner_merge_asked", repo=a.repo, pr=a.number, sha=head,
                 channel=channel, message=message)
    emit({"ok": True, "asked": True, "sha": head, "channel": channel,
          "message": message})


def cmd_owner_merge_done(a):
    try:
        return _cmd_owner_merge_done(a)
    except ApiError as e:
        fail(str(e))


def _cmd_owner_merge_done(a):
    """merge・close された PR の merge 待ちの投稿に、閉じたことを reaction で付ける。"""
    key = pr_key(a.repo, a.number)
    st = load_state()
    if key not in (st.get("owner_merge") or {}):
        emit({"ok": True, "done": False, "reason": "merge 待ちを頼んでいない"})
        return
    v = gh_json(["pr", "view", str(a.number), "--repo", a.repo,
                 "--json", "number,state,url,title"]) or {}
    state = (v.get("state") or "").upper()
    if state == "OPEN":
        emit({"ok": True, "done": False, "reason": "PR はまだ open"})
        return
    asked = st["owner_merge"][key]
    # Slack の投稿の ref が無い entry（Board の頃の投稿を含む）には付け先が無い。state だけ落とす
    if str(asked.get("message") or "").startswith("slack:") and state in OWNER_MERGE_DONE_EMOJI:
        slack_react(asked["message"], OWNER_MERGE_DONE_EMOJI[state])
    st["owner_merge"].pop(key)
    save_state(st)
    append_event("owner_merge_done", repo=a.repo, pr=a.number, state=state)
    emit({"ok": True, "done": True, "state": state})


def review_request_body(head, why):
    """依頼の本文。mention で新しく起きた Lead の会話は automation の prompt を持たず、
    この本文だけを受け取るので、記録まで含む手順の在り処をここで名指す。"""
    return (f"@orca-bots 再レビュー: {head[:7]}（見回り: {why}）\n\n"
            "pr-review skill の手順で、review-start から review-result の記録まで行う。")


def _cmd_request_review(a):
    """plan の後に状態が変わっていれば依頼しない（Lead が先にレビューした・閉じた）。"""
    v = pr_view(a.repo, a.number)
    head = v.get("headRefOid")
    if (v.get("state") or "").upper() != "OPEN" or v.get("isDraft"):
        emit({"ok": True, "requested": False, "sha": head,
              "reason": f"state {v.get('state')} draft={bool(v.get('isDraft'))}"})
        return
    review = load_review(a.repo, a.number)
    replied = lead_recheck(pr_threads(a.repo, a.number), review)
    if review_bound(review, head) and not replied:
        emit({"ok": True, "requested": False, "sha": head,
              "reason": "Lead already reviewed this head"})
        return
    st = load_state()
    decision = review_request_decision(st, a.repo, a.number, head, replied, review)
    if decision["type"] != "request-review":
        emit({"ok": True, "requested": False, "sha": head,
              "reason": decision.get("reason") or "Lead が依頼に応えない（notify で知らせる）"})
        return
    key = pr_key(a.repo, a.number)
    token = review_request_token(head, replied)
    prev = (st.get("review_requests") or {}).get(key) or {}
    silent = lead_silent(prev, review)
    count = int(prev.get("count") or 0) + 1 if silent else 1
    now = _iso(_now())
    why = "Lead の thread に返答があった・resolve された" if replied else "head が進んだ"
    gh(["pr", "comment", str(a.number), "--repo", a.repo, "--body",
        review_request_body(head, why)])
    st.setdefault("review_requests", {})[key] = {
        "token": token, "sha": head, "at": now, "count": count,
        "first_at": (prev.get("first_at") or prev.get("at")) if silent else now}
    save_state(st)
    append_event("review_requested", repo=a.repo, pr=a.number, sha=head,
                 replied=replied or None, count=count)
    emit({"ok": True, "requested": True, "sha": head, "count": count})


# ---------- review ----------
# Lead のレビュー記録。PR ごとに 1 ファイルで、書くのは Lead の会話
# （review-start / review-result）だけ。見回りの state.json と書き手を分け、
# 同じファイルを 2 つの process が同時に書かないようにする。

def review_path(repo, number):
    return REVIEW_DIR / f"{repo.replace('/', '__')}__{int(number)}.json"


@contextmanager
def review_lock(repo, number):
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    with review_path(repo, number).with_suffix(".lock").open("w") as lf:
        fcntl.flock(lf.fileno(), fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(lf.fileno(), fcntl.LOCK_UN)


def load_review(repo, number):
    """無いファイルは {}（レビューしていない）。破損は fail-closed。"""
    try:
        return json.loads(review_path(repo, number).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    except (json.JSONDecodeError, OSError) as e:
        raise ApiError(f"review record unreadable: {e}")


def save_review(repo, number, rec):
    path = review_path(repo, number)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(rec, ensure_ascii=False, indent=1),
                   encoding="utf-8")
    os.replace(tmp, path)


def live_claim(rec, now=None):
    c = rec.get("claim") or {}
    at = _ts(c.get("at"))
    if not at:
        return None
    age = ((now or _now()) - at).total_seconds()
    return c if age < REVIEW_CLAIM_TTL_S else None


def _comment_author(c):
    return ((c or {}).get("author") or {}).get("login") or ""


def _comment_is_bot(c):
    """review thread の comment の author が bot か。PR の author 用の _is_bot とは
    渡す形が違う（GraphQL の author は __typename を持つ）ので別の名前にする。"""
    a = (c or {}).get("author") or {}
    return a.get("__typename") == "Bot" or a.get("login") in LEAD_LOGINS or _is_bot(a)


def lead_threads(threads, resolved=False):
    """Lead が受け持つ thread: Lead か review bot（CodeRabbit 等）が始めたもの。
    resolved=False で未解消のもの、True で resolve 済みのもの（再レビューで直ったかを
    確かめ直す）。人が始めた thread はその人が resolve する。"""
    out = []
    for t in threads:
        cs = ((t.get("comments") or {}).get("nodes")) or []
        if bool(t.get("isResolved")) != resolved or not cs \
                or not _comment_is_bot(cs[0]):
            continue
        out.append({"id": t.get("id"), "path": cs[0].get("path") or "",
                    "line": cs[0].get("line"),
                    "outdated": bool(t.get("isOutdated")),
                    "comments": [{"author": _comment_author(c),
                                  "bot": _comment_is_bot(c),
                                  "body": c.get("body") or "",
                                  "createdAt": c.get("createdAt")}
                                 for c in cs]})
    return out


def replied_since(threads, since):
    """bot 以外（実装者・人）が since より後に返答した thread の id。
    CodeRabbit が自分の thread に書く追記は返答に数えない。"""
    out = []
    for t in threads:
        for c in t["comments"][1:]:
            at = _ts(c.get("createdAt"))
            if not c.get("bot") and at and (since is None or at > since):
                out.append(t["id"])
                break
    return out


def lead_recheck(threads, rec):
    """Lead が確かめ直す thread の id。返答のある Lead の thread と、Lead が前回の
    レビューで残した thread のうち、その後に resolve されたもの（実装者の resolve）。
    resolve には返答が付かないこともあるので、返答だけを見ると確かめ直されない。"""
    mine = lead_threads(threads)
    out = replied_since(mine, review_seen_at(rec))
    still = {t["id"] for t in mine}
    out += sorted(set(rec.get("open_threads") or ()) - still - set(out))
    return out


def review_seen_at(rec):
    """返答を見た境界。レビュー中に来た返答を次回に拾うよう、結果の時刻ではなく
    レビューを始めた時刻（claim）を使う。"""
    return _ts(rec.get("seen_at") or rec.get("at"))


def cmd_review_start(a):
    try:
        return _cmd_review_start(a)
    except ApiError as e:
        fail(str(e))


def _cmd_review_start(a):
    v = pr_view(a.repo, a.number)
    head = v.get("headRefOid")
    state = (v.get("state") or "").upper()
    if state != "OPEN":
        emit({"ok": True, "start": False, "reason": f"state is {state}",
              "sha": head})
        return
    threads = pr_threads(a.repo, a.number)
    mine = lead_threads(threads)
    now = _now()
    with review_lock(a.repo, a.number):
        rec = load_review(a.repo, a.number)
        held = live_claim(rec, now)
        if held and held.get("id") != a.claim:
            emit({"ok": True, "start": False, "sha": head,
                  "reason": f"review in progress since {held.get('at')}"})
            return
        replied = lead_recheck(threads, rec)
        if rec.get("sha") == head and rec.get("verdict") in ("lgtm", "changes") \
                and not replied and not a.force and not held:
            emit({"ok": True, "start": False, "sha": head,
                  "reason": "already reviewed this head and no reply since"})
            return
        # 切れた claim を取り直すときは、見回りが記録する前に消えないよう残す
        if (rec.get("claim") or {}).get("id") and not held:
            rec["expired_claims"] = ((rec.get("expired_claims") or []) + [rec["claim"]])[-5:]
        # 会話の id（Orca の chat の id）を残し、止まったときにオーナーへどの会話かを示す
        claim = {"id": a.claim if held else uuid.uuid4().hex[:12],
                 "sha": head, "at": _iso(now),
                 "chat": os.environ.get("ORCA_AGENT_SESSION_ID") or None}
        rec["claim"] = claim
        save_review(a.repo, a.number, rec)
    emit({"ok": True, "start": True, "claim": claim["id"], "sha": head,
          "draft": bool(v.get("isDraft")),
          "previous": {k: rec.get(k) for k in ("sha", "verdict", "at")}
          if rec.get("sha") else None,
          "replied": replied, "threads": mine,
          "resolved": lead_threads(threads, resolved=True)})


def _require_claim(rec, claim_id):
    held = live_claim(rec)
    if not held or held.get("id") != claim_id:
        fail("claim is not live; run review-start again",
             claim=(rec.get("claim") or {}).get("id"))
    return held


def cmd_review_result(a):
    try:
        return _cmd_review_result(a)
    except ApiError as e:
        fail(str(e))


def _cmd_review_result(a):
    if a.verdict not in REVIEW_VERDICTS:
        fail("--verdict must be " + "|".join(REVIEW_VERDICTS))
    body = ""
    if a.body_file:
        body = Path(a.body_file).read_text(encoding="utf-8")[:REVIEW_BODY_MAX]
    with review_lock(a.repo, a.number):
        rec = load_review(a.repo, a.number)
        claim = _require_claim(rec, a.claim)
        # 記録する sha は claim した head だけ。読んでいない head を
        # レビュー済みにしない（head が動いたら review-start --claim で取り直す）
        if a.sha != claim.get("sha"):
            fail("--sha differs from the claimed head; run review-start --claim again",
                 claimed=claim.get("sha"))
        # 残した thread を控え、後で実装者が resolve したら再レビューを頼む（lead_recheck）
        left = lead_threads(pr_threads(a.repo, a.number))
        if a.verdict == "lgtm":
            # lgtm は「この head で Lead の未解消 thread が無い」。残したまま
            # lgtm を記録すると、見回りが thread の残る PR を merge 候補に数える
            if left:
                fail("lgtm requires no unresolved Lead threads",
                     threads=[t["id"] for t in left])
        # 退避した切れた claim は、見回りが数える前に結果が来ても残す（監査の履歴）
        rec = {"repo": a.repo, "number": a.number, "sha": a.sha,
               "verdict": a.verdict, "at": _iso(_now()),
               "seen_at": claim.get("at"), "chat": claim.get("chat"), "body": body,
               "open_threads": [t["id"] for t in left],
               **({"expired_claims": rec["expired_claims"]} if rec.get("expired_claims") else {})}
        save_review(a.repo, a.number, rec)
    append_event("review", repo=a.repo, pr=a.number, sha=a.sha,
                 verdict=a.verdict)
    emit({"ok": True, "recorded": rec})


RESOLVE_LOOKUP = """\
query($ids:[ID!]!){nodes(ids:$ids){... on PullRequestReviewThread{
id isResolved pullRequest{number repository{nameWithOwner}}
comments(first:1){nodes{author{__typename login}}}}}}"""
RESOLVE_MUTATION = """\
mutation($id:ID!){resolveReviewThread(input:{threadId:$id}){thread{id isResolved}}}"""


def cmd_resolve_threads(a):
    try:
        return _cmd_resolve_threads(a)
    except ApiError as e:
        fail(str(e))


def _cmd_resolve_threads(a):
    """Lead か review bot が始めた thread だけを resolve する。人の thread は拒む。
    呼ぶ順は review-start → resolve-threads → review-result（result が claim を閉じる）。
    claim の確認から resolve までを PR の lock の中で行い、claim が別の
    レビューに移った後に古い会話が resolve しないようにする。"""
    with review_lock(a.repo, a.number):
        _resolve_threads_locked(a)


def _resolve_threads_locked(a):
    rec = load_review(a.repo, a.number)
    _require_claim(rec, a.claim)
    args = ["api", "graphql", "-f", f"query={RESOLVE_LOOKUP}"]
    for i in a.id:
        args += ["-f", f"ids[]={i}"]
    nodes = ((gh_json(args) or {}).get("data") or {}).get("nodes") or []
    found = {n.get("id"): n for n in nodes if n}
    resolved, skipped = [], []
    for i in a.id:
        n = found.get(i)
        pr = (n or {}).get("pullRequest") or {}
        first = (((n or {}).get("comments") or {}).get("nodes") or [{}])[0]
        if not n:
            skipped.append({"id": i, "reason": "not a review thread"})
        elif (pr.get("repository") or {}).get("nameWithOwner") != a.repo or \
                pr.get("number") != a.number:
            skipped.append({"id": i, "reason": "thread belongs to another PR"})
        elif not _comment_is_bot(first):
            skipped.append({"id": i, "reason": "started by a person; they resolve it"})
        elif n.get("isResolved"):
            skipped.append({"id": i, "reason": "already resolved"})
        else:
            # lookup や前の resolve の間に 30 分を越えたら、残りは触らない
            _require_claim(rec, a.claim)
            gh(["api", "graphql", "-f", f"query={RESOLVE_MUTATION}",
                "-f", f"id={i}"])
            resolved.append(i)
    if resolved:
        append_event("threads_resolved", repo=a.repo, pr=a.number,
                     threads=resolved)
    emit({"ok": True, "resolved": resolved, "skipped": skipped})


# ---------- merge ----------

def cmd_merge(a):
    try:
        return _cmd_merge(a)
    except ApiError as e:
        append_event("merge_failed", repo=a.repo, pr=a.number,
                     error=str(e))
        fail(str(e))


def _cmd_merge(a):
    if a.via != "lane":
        fail("--via must be lane")
    st = load_state()
    key = pr_key(a.repo, a.number)
    # 直前に state・mergeable・unaddressed・required check・
    # path 分類・Lead のレビューを全件引き直す
    facts = pr_facts(a.repo, a.number, {})
    ok, reasons = hard_gate(facts, review=load_review(a.repo, a.number),
                            via=a.via, expect_sha=a.sha or None)
    reply = None
    if a.owner_approved:
        # オーナーが Slack で merge を決めた always-hold の PR。外すのは lane=hold だけで、
        # 聞いた head が今の head と同じときに限る（聞いた後に積まれた commit は承認していない）
        asked = (st.get("owner_merge") or {}).get(key) or {}
        head = facts["view"].get("headRefOid")
        reply, approval = owner_approval(asked, a.owner_approved)
        if asked.get("sha") != head:
            reasons = reasons + [f"オーナーに聞いた head（{str(asked.get('sha'))[:8]}）が今の head "
                                 f"（{(head or '')[:8]}）と違う"]
        elif approval:
            reasons = reasons + [approval]
        else:
            reasons = [x for x in reasons if not x.startswith("lane=hold: ")]
        ok = not reasons
    if not ok:
        append_event("merge_blocked", repo=a.repo, pr=a.number,
                     reasons=reasons)
        emit({"ok": True, "merged": False, "blocked": reasons})
        return
    v = facts["view"]
    head = v.get("headRefOid")

    # intent を先に永続化: API が merge を受理した直後に process が死んでも
    # 次 tick の reconcile が record を補完する
    st.setdefault("merge_intents", {})[key] = {
        "repo": a.repo, "number": a.number, "sha": head,
        "via": a.via, "at": _iso(_now())}
    save_state(st)

    # draft は hard_gate が弾くので、ここに来る PR は ready 済み。lane が
    # author に代わって `gh pr ready` することはない。
    # --match-head-commit: gate 検証と発行の間に head が動いたら GitHub 側
    # で拒否される（判定した head 以外が merge されないことを API レベルで
    # 保証する — expect_sha のアプリ側照合だけでは race 窓が残る）
    r = subprocess.run(["gh", "pr", "merge", str(a.number), "--repo",
                        a.repo, "--squash", "--delete-branch",
                        "--match-head-commit", head],
                       capture_output=True, text=True, timeout=120)
    st2 = gh_json(["pr", "view", str(a.number), "--repo", a.repo,
                   "--json", "state"])
    merged = (st2.get("state") or "").upper() == "MERGED"
    if not merged:
        # API が受理する前に失敗したと確定できるときだけ intent を落とす
        if r.returncode != 0:
            st.get("merge_intents", {}).pop(key, None)
            save_state(st)
            raise ApiError(f"gh pr merge failed: "
                           f"{r.stderr.strip()[:300]}")
        raise ApiError("merge command succeeded but state != MERGED")
    st.get("merge_intents", {}).pop(key, None)
    st.get("review_requests", {}).pop(key, None)
    st.get("lead_dead_claims", {}).pop(key, None)
    # merge 済み PR の dispatch 状態（失敗記録・往復履歴）は以後使わない
    st.get("prs", {}).pop(key, None)
    chk = required_check_state(check_rollup(v), facts["required"])
    save_state(st)
    # cls は hard_gate の分類を再利用する
    cls = facts.get("cls") or {}
    dep_auto = facts.get("dep_auto_ok") or {}
    append_event("merge", repo=a.repo, pr=a.number, sha=head, via=a.via,
                 owner_approved=a.owner_approved or None,
                 approved_by=(reply or {}).get("author"),
                 bot_dep_only=cls.get("bot_dep_only"),
                 dep_auto_ok=dep_auto.get("eligible") or None,
                 dep_updates=[u["name"] for u in dep_auto.get("updates", [])]
                 or None,
                 nonrequired_failing=chk["nonrequired_failing"])
    emit({"ok": True, "merged": True, "sha": head})


# ---------- lock / events ----------
def _lock_info():
    try:
        return json.loads((LOCK_DIR / "info.json").read_text())
    except Exception:
        return {}


def _write_lock_info():
    info = {"pid": os.getpid(), "run_id": uuid.uuid4().hex,
            "ts": time.time(), "ts_iso": _iso(_now())}
    (LOCK_DIR / "info.json").write_text(json.dumps(info))
    return info["run_id"]


def _lock_acquire(ttl):
    """mkdir lock。取得できたらその run の run_id、lock が残っていれば
    None。run_id は release 時の所有者照合に使う — TTL 超で stale 回収
    された後に旧 run が release すると新しい run の lock を消してしまう
    のを防ぐ。stale は info.json の ts が TTL 超のときだけ回収する。"""
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    try:
        os.mkdir(LOCK_DIR)
    except FileExistsError:
        pass
    else:
        try:
            return _write_lock_info()
        except OSError:
            # mkdir と info 書き込みの間に stale 回収で消された — 競合として
            # 未取得扱いにする（dir だけ残ると mtime では即回収されないため）
            return None
    info = _lock_info()
    try:
        age = time.time() - float(info.get("ts")
                                  or os.stat(LOCK_DIR).st_mtime)
    except OSError:
        return None  # stat が通らない = 並走中。保守的に locked 扱い
    if age < ttl:
        return None
    # stale 回収は reclaim.lock の flock で直列化する。検証→rmtree→mkdir
    # の間に別の回収者が fresh lock を建てると、それを rmtree してしまう
    # — run lock 自体は process を跨ぐので flock では保持できないが、
    # 回収のクリティカルセクションは process 内で閉じるので flock が効く
    # （flock を取れない = 他の回収者が作業中 → 今回は諦める）
    rf = (STATE_DIR / "reclaim.lock").open("w")
    try:
        fcntl.flock(rf.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        rf.close()
        return None
    try:
        # 取得直前に世代を再照合し、差し替わっていたら他人の fresh lock
        if _lock_info().get("ts") != info.get("ts"):
            return None
        prev_run_id = info.get("run_id")
        prev_ts = info.get("ts")
        try:
            if prev_ts:
                prev_age = time.time() - float(prev_ts)
            else:
                # ts 未記録（info.json 書き込み前に gate が死んだ等）の場合は
                # stale 判定で計算済みの lock dir の経過時間（mtime ベース）を
                # 再利用する。0 を引いて年代単位の値になるのを避ける。
                prev_age = age
        except (TypeError, ValueError):
            prev_age = None
        shutil.rmtree(LOCK_DIR)
        # 回収は rmtree 済みで確定している。mkdir が競合で負けても
        # (別 acquirer が fresh lock を建てた) tick_abandoned は記録する。
        won = False
        try:
            os.mkdir(LOCK_DIR)  # atomic — 間に他人が取れば FileExistsError
            won = True
        except FileExistsError:
            won = False
        new_run_id = None
        if won:
            try:
                new_run_id = _write_lock_info()
            except OSError:
                new_run_id = None
        try:
            append_event("tick_abandoned",
                         previous_run_id=prev_run_id,
                         previous_ts=prev_ts,
                         age_seconds=prev_age,
                         reason="stale lock reclaimed (no release within TTL)")
        except Exception as e:
            print(f"pr_triage: tick_abandoned append failed: {e}",
                  file=sys.stderr)
        return new_run_id
    except (FileExistsError, OSError):
        return None
    finally:
        fcntl.flock(rf.fileno(), fcntl.LOCK_UN)
        rf.close()


def _lock_release(run_id=None):
    """run_id 指定時は info.json の run_id と一致するときだけ消す。
    照合しない呼び出し（run_id=None）は手動運用用に消す。
    照合→削除は reclaim.lock 下で行う — stale 回収の検証→rmtree と
    交差すると「回収者が stale 判定 → owner が release → 第三者が
    fresh lock → 回収者がそれを rmtree」の順で新しい lock を消しうる。"""
    if not STATE_DIR.exists():
        return True
    rf = (STATE_DIR / "reclaim.lock").open("w")
    try:
        fcntl.flock(rf.fileno(), fcntl.LOCK_EX)
        info = _lock_info()
        if info.get("run_id") and run_id and info["run_id"] != run_id:
            return False
        try:
            shutil.rmtree(LOCK_DIR)
        except FileNotFoundError:
            pass
        return True
    finally:
        fcntl.flock(rf.fileno(), fcntl.LOCK_UN)
        rf.close()


def cmd_lock(a):
    if a.action == "status":
        emit({"ok": True, "locked": LOCK_DIR.exists(),
              "holder": _lock_info()})
        return
    if a.action == "release":
        if not _lock_release(a.run_id):
            emit({"ok": False, "released": False,
                  "reason": "run_id mismatch (lock held by another run)"})
            return
        emit({"ok": True, "released": True})
        return
    run_id = _lock_acquire(LOCK_TTL_S)
    emit({"ok": bool(run_id), "acquired": bool(run_id),
          "run_id": run_id})


def cmd_log(a):
    """補足記録を note event として日次ログへ追記する。

    短い補足は --message 等の個別指定で渡す（JSON を組む独自 helper を書かない）。
    長文・改行・URL が多い補足は --input の JSON ファイルで渡す。
    """
    fields = (a.message, a.repo, a.pr, a.sha, a.source, a.details)
    if a.input and any(f is not None for f in fields):
        fail("log takes either --input or --message/--repo/--pr/--sha/"
             "--source/--details, not both")
    if a.input:
        try:
            note = json.loads(Path(a.input).read_text(encoding="utf-8"))
        except (OSError, ValueError) as e:
            fail(f"invalid log input: {e}")
    else:
        if not a.message:
            fail("log requires --input or --message")
        note = {"message": a.message}
        for key in ("repo", "sha"):
            value = getattr(a, key)
            if value is not None:
                note[key] = value
        if a.pr is not None:
            note["pr"] = a.pr
        if a.source:
            note["sources"] = a.source
        if a.details:
            try:
                note["details"] = json.loads(a.details)
            except ValueError as e:
                fail(f"log --details must be JSON: {e}")
    allowed = {"message", "repo", "pr", "sha", "sources", "details"}
    if not isinstance(note, dict) or set(note) - allowed:
        fail("log input must be an object with message, repo, pr, sha, sources, details only")
    if not isinstance(note.get("message"), str) or not note["message"].strip():
        fail("log input requires a non-empty message")
    for key in ("repo", "sha"):
        if key in note and not isinstance(note[key], str):
            fail(f"log {key} must be a string")
    if "pr" in note and (type(note["pr"]) is not int or note["pr"] < 1):
        fail("log pr must be a positive integer")
    if "sources" in note and (not isinstance(note["sources"], list) or
                              any(not isinstance(x, str) for x in note["sources"])):
        fail("log sources must be an array of strings")
    if "details" in note and not isinstance(note["details"], dict):
        fail("log details must be an object")
    # 補足から実績 event や時刻を偽装させない。note は gate/state を変えない。
    rec = append_event("note", **note)
    emit({"ok": True, "record": rec, "path": str(jsonl_path())})


def cmd_events(a):
    events = read_events(a.date)
    if a.event:
        events = [e for e in events if e.get("event") in a.event]
    if a.repo:
        events = [e for e in events if e.get("repo") == a.repo]
    if a.number is not None:
        events = [e for e in events if e.get("pr") == a.number]
    if a.limit is not None:
        if a.limit < 1:
            fail("--limit must be positive")
        events = events[-a.limit:]
    emit({"ok": True, "events": events, "path": str(jsonl_path(a.date))})


SCHEMA = {
    "gate": {"out": "{run, plan?, reason?, actions_by_type?}", "exit":
             "0=session必要 1=skip(変化なし/locked) 2=API失敗(fail-closed)"},
    "plan": {"out": "current tick plan"},
    "dispatch": {"args": "--repo R --number N",
                 "out": "{dispatched, route?, reason?, defer?, needs_escalate?}"},
    "escalate": {"args": "--repo R --number N [--reason T]",
                 "out": "{escalated, handle?}",
                 "effect": "tick では解除されない。実査後の再開は resume"},
    "resume": {"args": "--repo R --number N --reason T",
               "out": "{resumed, handle?, reason?}",
               "effect": "escalated・delivery_pending・dispatch_failure を消し、"
                         "送信回数と往復ラウンドを数え直す（旧値は resume event）。"
                         "未達を実査で確認したときだけ使う（送達済みなら二重送信）"},
    "review-start": {"args": "--repo R --number N [--force] [--claim C]",
                     "out": "{start, claim?, sha, draft?, previous?, replied?, threads?, resolved?, reason?}",
                     "effect": "30 分の claim を記録。claim が生きている、または同じ head を"
                               "レビュー済みで返答も無いときは start:false。--claim で自分の claim を"
                               "新しい head で取り直す"},
    "review-result": {"args": "--repo R --number N --sha S --verdict lgtm|changes|draft "
                              "--claim C [--body-file F]",
                      "out": "{recorded}",
                      "effect": "lgtm は Lead の未解消 thread が無いときだけ受け付ける"},
    "resolve-threads": {"args": "--repo R --number N --claim C --id T [--id T ...]",
                        "out": "{resolved[], skipped[]}",
                        "effect": "Lead か review bot が始めた thread だけを resolve する。claim が要るので review-start の後・review-result の前に呼ぶ"},
    "request-review": {"args": "--repo R --number N",
                       "out": "{requested, reason?, sha?}",
                       "effect": "PR に `@orca-bots 再レビュー: <sha>` を書き、依頼を state に記録"},
    "notify": {"args": "--repo R --number N",
               "out": "{notified, reason?, sha?, channel?, waits?, kind?, chat?}",
               "effect": "bot・team の agent 以外の PR が実装者の対応待ちになってから 1 時間止まり、Lead の worker も"
                         "直していなければ、repo の "
                         "Slack channel にオーナーを mention して投稿し、"
                         "(head, 待ち理由) ごとに 1 回だけ state に記録。Lead のレビュー待ちの PR では、"
                         "再レビューの依頼 2 回（結果を返さずに切れた claim を含む）に Lead が"
                         "結果を返していなければ、Lead の会話の id を添えて 1 回だけ知らせる（kind: lead）"},
    "owner-merge": {"args": "--repo R --number N",
                    "out": "{asked, reason?, sha?, channel?, message?}",
                    "effect": "merge できる always-hold の PR について、repo の Slack channel に "
                              "オーナーを mention して merge するか聞き、投稿の ref を "
                              "state に残す。(PR, head) ごとに 1 回だけ"},
    "owner-merge-done": {"args": "--repo R --number N",
                         "out": "{done, reason?, state?}",
                         "effect": "merge・close された PR の merge 待ちの投稿に reaction（merge は white_check_mark、close は x）を付ける"},
    "merge": {"args": "--repo R --number N [--via lane] [--sha S] [--owner-approved SLACK_REF]",
              "out": "{merged, blocked?}",
              "effect": "hard gate を全件引き直して merge する。--owner-approved は、オーナーが Slack の "
                        "merge 待ちの投稿に「merge して」と返したとき Lead がその返答の ref を付ける。Slack で "
                        "その thread のオーナーの返答だと確かめ、聞いた head が今の head なら lane=hold だけを外す"},
    "lock": {"args": "acquire|release [--run-id S]|status",
             "out": "{acquired, run_id?} | {released}"},
    "log": {"args": "--input JSON_FILE | --message S [--repo R] [--pr N] "
                    "[--sha S] [--source URL ...] [--details JSON]",
            "input": {"message": "required non-empty string",
                      "repo": "optional string", "pr": "optional positive integer",
                      "sha": "optional string", "sources": "optional string[]",
                      "details": "optional object"},
            "out": "{record:{ts,event:note,...},path}",
            "effect": "append-only note; no action or state changes"},
    "events": {"args": "[--date YYYY-MM-DD] [--event E ...] "
                       "[--repo R] [--number N] [--limit N]",
               "out": "{events[],path}"},
    "schema": {"out": "this document"},
}


def cmd_schema(a):
    emit({"ok": True, "commands": SCHEMA,
          "state_dir": str(STATE_DIR), "me_repo": str(ME_REPO)})


def main():
    p = argparse.ArgumentParser(
        prog="pr_triage", description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    g = sub.add_parser("gate", help="triage + plan 生成（automation precheck）")
    g.add_argument("--no-lock", action="store_true",
                   help="lock を取らず試す（手動検証用）")
    g.set_defaults(fn=cmd_gate)

    pl = sub.add_parser("plan", help="現在の tick plan を返す")
    pl.set_defaults(fn=cmd_plan)

    d = sub.add_parser("dispatch", help="1 PR の dispatch を実行")
    d.add_argument("--repo", required=True)
    d.add_argument("--number", type=int, required=True)
    d.set_defaults(fn=cmd_dispatch)

    e = sub.add_parser("escalate", help="上限到達 PR へ escalation コメント")
    e.add_argument("--repo", required=True)
    e.add_argument("--number", type=int, required=True)
    e.add_argument("--reason")
    e.set_defaults(fn=cmd_escalate)

    rs = sub.add_parser("resume", help="人間の実査後に escalation を解除して再開")
    rs.add_argument("--repo", required=True)
    rs.add_argument("--number", type=int, required=True)
    rs.add_argument("--reason", required=True)
    rs.set_defaults(fn=cmd_resume)

    rq = sub.add_parser("request-review", help="Lead に再レビューを依頼")
    rq.add_argument("--repo", required=True)
    rq.add_argument("--number", type=int, required=True)
    rq.set_defaults(fn=cmd_request_review)

    nt = sub.add_parser("notify", help="止まった PR を Slack でオーナーに知らせる")
    nt.add_argument("--repo", required=True)
    nt.add_argument("--number", type=int, required=True)
    nt.set_defaults(fn=cmd_notify)

    om = sub.add_parser("owner-merge", help="merge 待ちの always-hold の PR をオーナーに聞く")
    om.add_argument("--repo", required=True)
    om.add_argument("--number", type=int, required=True)
    om.set_defaults(fn=cmd_owner_merge)

    od = sub.add_parser("owner-merge-done", help="閉じた PR の merge 待ちの投稿に閉じたことを reaction で付ける")
    od.add_argument("--repo", required=True)
    od.add_argument("--number", type=int, required=True)
    od.set_defaults(fn=cmd_owner_merge_done)

    rv = sub.add_parser("review-start", help="Lead のレビュー開始（claim）")
    rv.add_argument("--repo", required=True)
    rv.add_argument("--number", type=int, required=True)
    rv.add_argument("--force", action="store_true",
                    help="同じ head でも始める（人が再レビューを頼んだとき）")
    rv.add_argument("--claim", help="自分の claim を取り直す（読んでいる間に head が動いたとき）")
    rv.set_defaults(fn=cmd_review_start)

    rr = sub.add_parser("review-result", help="Lead のレビュー結果を head に記録")
    rr.add_argument("--repo", required=True)
    rr.add_argument("--number", type=int, required=True)
    rr.add_argument("--sha", required=True)
    rr.add_argument("--verdict", required=True)
    rr.add_argument("--claim", required=True)
    rr.add_argument("--body-file", help="PR に送ったレビュー本文")
    rr.set_defaults(fn=cmd_review_result)

    rt = sub.add_parser("resolve-threads", help="Lead か review bot が始めた thread を resolve（review-result の前に呼ぶ）")
    rt.add_argument("--repo", required=True)
    rt.add_argument("--number", type=int, required=True)
    rt.add_argument("--claim", required=True)
    rt.add_argument("--id", action="append", required=True)
    rt.set_defaults(fn=cmd_resolve_threads)

    m = sub.add_parser("merge", help="merge の唯一の発行経路（hard gate 再検証）")
    m.add_argument("--repo", required=True)
    m.add_argument("--number", type=int, required=True)
    m.add_argument("--via", choices=["lane"], default="lane")
    m.add_argument("--sha", help="判定した head SHA")
    m.add_argument("--owner-approved", metavar="SLACK_REF",
                   help="オーナーが merge 待ちの投稿に「merge して」と返した Slack の message の ref。"
                        "その thread のオーナーの返答で、聞いた head が今の head なら lane=hold だけを外す")
    m.set_defaults(fn=cmd_merge)

    lk = sub.add_parser("lock", help="run lock")
    lk.add_argument("action", choices=["acquire", "release", "status"])
    lk.add_argument("--run-id", help="release 時の所有者照合"
                                     "（plan.run_id を渡す）")
    lk.set_defaults(fn=cmd_lock)

    lg = sub.add_parser("log", help="根拠・確認・引き継ぎを jsonl に追記")
    lg.add_argument("--input", help="note の JSON ファイル（schema 参照。個別指定とは排他）")
    lg.add_argument("--message", help="補足本文（--input の代わりに個別指定する）")
    lg.add_argument("--repo", help="対象 repo（owner/name）")
    lg.add_argument("--pr", type=int, help="対象 PR 番号")
    lg.add_argument("--sha", help="確認した head")
    lg.add_argument("--source", action="append",
                    help="根拠 URL（複数指定可）")
    lg.add_argument("--details", help="追加情報の JSON object")
    lg.set_defaults(fn=cmd_log)

    ev = sub.add_parser("events", help="jsonl イベントを返す")
    ev.add_argument("--date", help="YYYY-MM-DD（既定: 今日 JST）")
    ev.add_argument("--event", action="append", help="event を絞る（複数指定可）")
    ev.add_argument("--repo", help="repo を絞る")
    ev.add_argument("--number", type=int, help="PR 番号を絞る")
    ev.add_argument("--limit", type=int, help="絞り込み後の最新 N 件を返す")
    ev.set_defaults(fn=cmd_events)

    sc = sub.add_parser("schema", help="subcommand スキーマを返す")
    sc.set_defaults(fn=cmd_schema)

    args = p.parse_args()
    args.fn(args)


if __name__ == "__main__":
    main()
