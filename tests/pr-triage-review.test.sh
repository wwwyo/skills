#!/usr/bin/env bash
# pr_triage.py の review-start / review-result / resolve-threads を偽の gh で確かめる。
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
tool="$root/plugins/local/skills/pr-auto-merge/tools/pr_triage.py"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

mkdir -p "$work/bin" "$work/state" "$work/me"
export PR_WATCH_STATE_DIR="$work/state" PR_WATCH_ME_REPO="$work/me" FAKE="$work"
export PATH="$work/bin:$PATH"

# 偽の gh。PR の状態は $FAKE/*.json を読み、resolve の呼び出しは $FAKE/resolved に追記する
cat >"$work/bin/gh" <<'PY'
#!/usr/bin/env python3
import json, os, sys
fake = os.environ["FAKE"]
args = sys.argv[1:]
def out(name):
    print(open(os.path.join(fake, name)).read())
if args[:2] == ["pr", "view"]:
    out("view.json")
elif args[:2] == ["api", "graphql"]:
    q = next(a for a in args if a.startswith("query="))
    if "unresolveReviewThread" in q:
        tid = next(a for a in args if a.startswith("id=")).split("=", 1)[1]
        open(os.path.join(fake, "reopened"), "a").write(tid + "\n")
        print(json.dumps({"data": {"unresolveReviewThread": {"thread": {"id": tid, "isResolved": False}}}}))
    elif "resolveReviewThread" in q:
        tid = next(a for a in args if a.startswith("id=")).split("=", 1)[1]
        open(os.path.join(fake, "resolved"), "a").write(tid + "\n")
        print(json.dumps({"data": {"resolveReviewThread": {"thread": {"id": tid, "isResolved": True}}}}))
    elif "nodes(ids" in q:
        out("nodes.json")
    elif "node(id" in q:
        out("comments.json")
    else:
        out("threads.json")
else:
    sys.exit("unexpected gh call: " + " ".join(args))
PY
chmod +x "$work/bin/gh"

fail() { echo "FAIL: $*" >&2; exit 1; }
field() { python3 -c "import json,sys; d=json.load(sys.stdin); print(eval(sys.argv[1]))" "$1"; }

cat >"$work/view.json" <<'JSON'
{"number":7,"state":"OPEN","isDraft":false,"mergeable":"MERGEABLE","headRefOid":"aaa111"}
JSON
lead_thread='{"id":"T1","isResolved":false,"isOutdated":false,"comments":{"nodes":[{"author":{"login":"orca-bots"},"body":"nit: x","createdAt":"2026-01-01T00:00:00Z","path":"a.py","line":3}]}}'
other_thread='{"id":"T2","isResolved":false,"isOutdated":false,"comments":{"nodes":[{"author":{"__typename":"User","login":"someone"},"body":"y","createdAt":"2026-01-01T00:00:00Z","path":"b.py","line":1}]}}'
cr_thread='{"id":"T3","isResolved":false,"isOutdated":false,"comments":{"nodes":[{"author":{"__typename":"Bot","login":"coderabbitai"},"body":"z","createdAt":"2026-01-01T00:00:00Z","path":"c.py","line":1},{"author":{"__typename":"Bot","login":"coderabbitai"},"body":"still open","createdAt":"2999-01-01T00:00:00Z"}]}}'
threads() { printf '{"data":{"repository":{"pullRequest":{"reviewThreads":{"nodes":[%s],"pageInfo":{"hasNextPage":false}}}}}}' "$1" >"$work/threads.json"; }
threads "$lead_thread,$other_thread,$cr_thread"

# 1. 始めると claim が付き、Lead と review bot の thread が返る（人の thread は返さない）。
#    CodeRabbit が自分の thread に書いた追記は返答に数えない
r="$(python3 "$tool" review-start --repo o/r --number 7)"
[ "$(field 'd["start"]' <<<"$r")" = True ] || fail "first start: $r"
[ "$(field '[t["id"] for t in d["threads"]]' <<<"$r")" = "['T1', 'T3']" ] || fail "lead threads: $r"
[ "$(field 'd["replied"]' <<<"$r")" = "[]" ] || fail "bot follow-up counted as a reply: $r"
claim="$(field 'd["claim"]' <<<"$r")"

# 2. claim が生きている間は二本目を始めない
r="$(python3 "$tool" review-start --repo o/r --number 7)"
[ "$(field 'd["start"]' <<<"$r")" = False ] || fail "second start while claimed: $r"

# 2b. 自分の claim なら取り直せる（読んでいる間に head が動いた）
r="$(python3 "$tool" review-start --repo o/r --number 7 --claim "$claim")"
[ "$(field 'd["start"]' <<<"$r") $(field 'd["claim"]' <<<"$r")" = "True $claim" ] || fail "renew own claim: $r"

# 2c. claim した head と違う sha は記録しない
if python3 "$tool" review-result --repo o/r --number 7 --sha bbb222 --verdict changes --claim "$claim" >/dev/null; then
  fail "recorded a head that was not claimed"
fi

# 3. Lead の thread が残ったまま lgtm は記録できない
if python3 "$tool" review-result --repo o/r --number 7 --sha aaa111 --verdict lgtm --claim "$claim" >/dev/null; then
  fail "lgtm accepted with an open Lead thread"
fi

# 4. 人の thread は resolve せず、Lead と review bot の thread は resolve する
printf '{"data":{"nodes":[%s,%s,%s]}}' \
  '{"id":"T1","isResolved":false,"pullRequest":{"number":7,"repository":{"nameWithOwner":"o/r"}},"comments":{"nodes":[{"author":{"login":"orca-bots"}}]}}' \
  '{"id":"T2","isResolved":false,"pullRequest":{"number":7,"repository":{"nameWithOwner":"o/r"}},"comments":{"nodes":[{"author":{"__typename":"User","login":"someone"}}]}}' \
  '{"id":"T3","isResolved":false,"pullRequest":{"number":7,"repository":{"nameWithOwner":"o/r"}},"comments":{"nodes":[{"author":{"__typename":"Bot","login":"coderabbitai"}}]}}' \
  >"$work/nodes.json"
r="$(python3 "$tool" resolve-threads --repo o/r --number 7 --claim "$claim" --id T1 --id T2 --id T3)"
[ "$(field 'd["resolved"]' <<<"$r")" = "['T1', 'T3']" ] || fail "resolve: $r"
[ "$(tr '\n' ' ' <"$work/resolved")" = "T1 T3 " ] || fail "mutation called for: $(cat "$work/resolved")"

# 5. thread が消えたら lgtm を記録でき、claim が外れる
threads "$other_thread"
r="$(python3 "$tool" review-result --repo o/r --number 7 --sha aaa111 --verdict lgtm --claim "$claim")"
[ "$(field 'd["recorded"]["verdict"]' <<<"$r")" = lgtm ] || fail "result: $r"

# 6. 同じ head で返答も無ければ始めない。--force なら始める
r="$(python3 "$tool" review-start --repo o/r --number 7)"
[ "$(field 'd["start"]' <<<"$r")" = False ] || fail "same head restart: $r"
r="$(python3 "$tool" review-start --repo o/r --number 7 --force)"
[ "$(field 'd["start"]' <<<"$r")" = True ] || fail "forced start: $r"
claim="$(field 'd["claim"]' <<<"$r")"
python3 "$tool" review-result --repo o/r --number 7 --sha aaa111 --verdict changes --claim "$claim" >/dev/null

# 7. 同じ head でも、記録の後に author が Lead の thread に返答したら始める
threads "$(sed 's/"createdAt":"2026-01-01T00:00:00Z","path":"a.py","line":3}/&,{"author":{"login":"wwwyo"},"body":"見送る: 理由","createdAt":"2999-01-01T00:00:00Z"}/' <<<"$lead_thread")"
r="$(python3 "$tool" review-start --repo o/r --number 7)"
[ "$(field 'd["start"]' <<<"$r")" = True ] || fail "start after reply: $r"
[ "$(field 'd["replied"]' <<<"$r")" = "['T1']" ] || fail "replied: $r"

claim="$(field 'd["claim"]' <<<"$r")"
python3 "$tool" review-result --repo o/r --number 7 --sha aaa111 --verdict changes --claim "$claim" >/dev/null

# 7a. 認めない thread は、Lead と review bot の resolve 済み thread だけを開き直す
r="$(python3 "$tool" review-start --repo o/r --number 7 --force)"
claim="$(field 'd["claim"]' <<<"$r")"
cp "$work/nodes.json" "$work/nodes.saved"
printf '{"data":{"nodes":[%s,%s,%s]}}' \
  '{"id":"T1","isResolved":true,"pullRequest":{"number":7,"repository":{"nameWithOwner":"o/r"}},"comments":{"nodes":[{"author":{"login":"orca-bots"}}]}}' \
  '{"id":"T2","isResolved":true,"pullRequest":{"number":7,"repository":{"nameWithOwner":"o/r"}},"comments":{"nodes":[{"author":{"__typename":"User","login":"someone"}}]}}' \
  '{"id":"T3","isResolved":false,"pullRequest":{"number":7,"repository":{"nameWithOwner":"o/r"}},"comments":{"nodes":[{"author":{"__typename":"Bot","login":"coderabbitai"}}]}}' \
  >"$work/nodes.json"
r="$(python3 "$tool" resolve-threads --repo o/r --number 7 --claim "$claim" --reopen --id T1 --id T2 --id T3)"
[ "$(field 'd["reopened"]' <<<"$r")" = "['T1']" ] || fail "reopen: $r"
[ "$(tr '\n' ' ' <"$work/reopened")" = "T1 " ] || fail "unresolve called for: $(cat "$work/reopened")"
mv "$work/nodes.saved" "$work/nodes.json"
python3 "$tool" review-result --repo o/r --number 7 --sha aaa111 --verdict changes --claim "$claim" >/dev/null

# 7b. レビュー中（start と result の間）に来た返答は、次の start で拾う
threads "$lead_thread"
r="$(python3 "$tool" review-start --repo o/r --number 7 --force)"
claim="$(field 'd["claim"]' <<<"$r")"
sleep 1
during="$(python3 -c 'from datetime import datetime,timezone;print(datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))')"
sleep 1
python3 "$tool" review-result --repo o/r --number 7 --sha aaa111 --verdict changes --claim "$claim" >/dev/null
# 返答は 51 件目以降（2 ページ目）にあり、その後に Lead のコメントが続く。全ページを読んで拾う
threads "$(sed 's/"line":3}]}/"line":3}],"pageInfo":{"hasNextPage":true,"endCursor":"c1"}}/' <<<"$lead_thread")"
printf '{"data":{"node":{"comments":{"nodes":[{"author":{"__typename":"User","login":"wwwyo"},"body":"見送る: 理由","createdAt":"%s"},{"author":{"__typename":"Bot","login":"orca-bots"},"body":"ok","createdAt":"%s"}],"pageInfo":{"hasNextPage":false}}}}}' "$during" "$during" >"$work/comments.json"
r="$(python3 "$tool" review-start --repo o/r --number 7)"
[ "$(field 'd["start"]' <<<"$r")" = True ] || fail "reply during review on page 2 was missed: $r"
[ "$(field 'd["replied"]' <<<"$r")" = "['T1']" ] || fail "replied on page 2: $r"
claim="$(field 'd["claim"]' <<<"$r")"

# 7c. resolve の途中で claim が 30 分を越えたら、残りの thread は resolve しない
: >"$work/resolved"
python3 - "$tool" "$claim" <<'PY2'
import importlib.util, sys
from datetime import timedelta
spec = importlib.util.spec_from_file_location("t", sys.argv[1])
t = importlib.util.module_from_spec(spec); spec.loader.exec_module(t)
real_now, real_gh, clock = t._now, t.gh, [0]
t._now = lambda: real_now() + timedelta(minutes=clock[0])
def gh(args, **kw):
    out = real_gh(args, **kw)
    if any("resolveReviewThread" in x for x in args):
        clock[0] = 31  # 1 件目の resolve の後に期限を越える
    return out
t.gh = gh
class A: repo, number, claim, id = "o/r", 7, sys.argv[2], ["T1", "T3"]
try:
    t._cmd_resolve_threads(A)
except SystemExit:
    pass
PY2
[ "$(tr '\n' ' ' <"$work/resolved")" = "T1 " ] || fail "resolved after the claim expired: $(cat "$work/resolved")"

# 8. claim の無い resolve は拒む
if python3 "$tool" resolve-threads --repo o/r --number 7 --claim nope --id T1 >/dev/null; then
  fail "resolve without a live claim"
fi

# 9. PR の author の bot 判定（pr view の形）が comment 用の判定に隠されない。
#    dispatch の署名は author の __typename を足しても変わらない（送った記録と一致させる）
python3 - "$tool" <<'PY2'
import copy, importlib.util, sys
spec = importlib.util.spec_from_file_location("t", sys.argv[1])
t = importlib.util.module_from_spec(spec); spec.loader.exec_module(t)
for a, want in [({"login": "dependabot[bot]", "is_bot": True}, True),
                ({"login": "renovate[bot]"}, True), ({"login": "wwwyo"}, False)]:
    assert t._is_bot(a) is want, (a, t._is_bot(a))
    assert t._author_eligible({"author": a}) or not want, a
th = {"id": "T1", "isResolved": False, "isOutdated": False, "comments": {"nodes": [
    {"author": {"login": "coderabbitai"}, "body": "x", "createdAt": "2026-01-01T00:00:00Z",
     "path": "a.py", "line": 3}]}}
typed = copy.deepcopy(th)
typed["comments"]["nodes"][0]["author"]["__typename"] = "Bot"
pr = {"reviews": [], "comments": [], "commits": []}
sig = lambda x: t.unaddressed_items(pr, [x])[0]["sig"]
assert sig(th) == sig(typed), "signature changed with __typename"
PY2

# 同じ名前の関数を 2 回定義すると後の定義が前を黙って隠すので、top-level の重複を拒む
python3 -c '
import ast, collections, sys
names = [n.name for n in ast.parse(open(sys.argv[1]).read()).body
         if isinstance(n, (ast.FunctionDef, ast.ClassDef))]
dup = [k for k, v in collections.Counter(names).items() if v > 1]
assert not dup, dup
' "$tool" || fail "duplicate top-level definitions in pr_triage.py"

echo "ok: pr-triage-review"
