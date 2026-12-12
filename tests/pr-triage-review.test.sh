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
    if "resolveReviewThread" in q:
        tid = next(a for a in args if a.startswith("id=")).split("=", 1)[1]
        open(os.path.join(fake, "resolved"), "a").write(tid + "\n")
        print(json.dumps({"data": {"resolveReviewThread": {"thread": {"id": tid, "isResolved": True}}}}))
    elif "nodes(ids" in q:
        out("nodes.json")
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
other_thread='{"id":"T2","isResolved":false,"isOutdated":false,"comments":{"nodes":[{"author":{"login":"coderabbitai"},"body":"y","createdAt":"2026-01-01T00:00:00Z","path":"b.py","line":1}]}}'
threads() { printf '{"data":{"repository":{"pullRequest":{"reviewThreads":{"nodes":[%s],"pageInfo":{"hasNextPage":false}}}}}}' "$1" >"$work/threads.json"; }
threads "$lead_thread,$other_thread"

# 1. 始めると claim が付き、Lead の thread だけが返る
r="$(python3 "$tool" review-start --repo o/r --number 7)"
[ "$(field 'd["start"]' <<<"$r")" = True ] || fail "first start: $r"
[ "$(field '[t["id"] for t in d["threads"]]' <<<"$r")" = "['T1']" ] || fail "lead threads: $r"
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

# 4. 他人の thread は resolve せず、Lead の thread は resolve する
printf '{"data":{"nodes":[%s,%s]}}' \
  '{"id":"T1","isResolved":false,"pullRequest":{"number":7,"repository":{"nameWithOwner":"o/r"}},"comments":{"nodes":[{"author":{"login":"orca-bots"}}]}}' \
  '{"id":"T2","isResolved":false,"pullRequest":{"number":7,"repository":{"nameWithOwner":"o/r"}},"comments":{"nodes":[{"author":{"login":"coderabbitai"}}]}}' \
  >"$work/nodes.json"
r="$(python3 "$tool" resolve-threads --repo o/r --number 7 --claim "$claim" --id T1 --id T2)"
[ "$(field 'd["resolved"]' <<<"$r")" = "['T1']" ] || fail "resolve: $r"
[ "$(cat "$work/resolved")" = "T1" ] || fail "mutation called for: $(cat "$work/resolved")"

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

# 7b. レビュー中（start と result の間）に来た返答は、次の start で拾う
threads "$lead_thread"
r="$(python3 "$tool" review-start --repo o/r --number 7 --force)"
claim="$(field 'd["claim"]' <<<"$r")"
sleep 1
during="$(python3 -c 'from datetime import datetime,timezone;print(datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))')"
sleep 1
python3 "$tool" review-result --repo o/r --number 7 --sha aaa111 --verdict changes --claim "$claim" >/dev/null
threads "$(sed "s/\"createdAt\":\"2026-01-01T00:00:00Z\",\"path\":\"a.py\",\"line\":3}]}/&,\"latest\":{\"nodes\":[{\"author\":{\"login\":\"wwwyo\"},\"createdAt\":\"$during\"}]}/" <<<"$lead_thread")"
r="$(python3 "$tool" review-start --repo o/r --number 7)"
[ "$(field 'd["start"]' <<<"$r")" = True ] || fail "reply during review (seen via latest) was missed: $r"

# 8. claim の無い resolve は拒む
if python3 "$tool" resolve-threads --repo o/r --number 7 --claim nope --id T1 >/dev/null; then
  fail "resolve without a live claim"
fi

echo "ok: pr-triage-review"
