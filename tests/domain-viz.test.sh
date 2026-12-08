#!/usr/bin/env bash
# domain-modeling の可視化生成器が例の入力を読み、4部のデータと HTML を出すことを検査する。
set -euo pipefail
cd "$(dirname "$0")/.."
SKILL=plugins/core/skills/domain-modeling
TOOL=$SKILL/tools/domain_viz.py
EX=$SKILL/assets/domain-viz-example
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

python3 "$TOOL" --types "$EX/model.txt" --spec "$EX/viz.json" --dump >"$tmp/data.json"
python3 - "$tmp/data.json" <<'EOF'
import json, sys
d = json.load(open(sys.argv[1]))
aggs = {a["name"]: a for a in d["aggregates"]}
assert list(aggs) == ["顧客", "注文", "返品"], list(aggs)
assert [b["name"] for b in aggs["注文"]["boxes"]] == ["注文", "明細", "支払い", "カード払い", "振込"]
assert aggs["返品"]["proposed"] and not aggs["注文"]["proposed"]
assert aggs["注文"]["rule"] == "明細は1件以上。キャンセル後は明細を変えない"
rows = {r[0]: r for r in aggs["注文"]["boxes"][0]["rows"]}
assert rows["注文ID"][4] == "PK" and rows["注文ID"][5] == "id"
assert rows["顧客"][4] == "FK" and rows["状態"][5] == "enum" and rows["明細"][5] == "arr"
assert aggs["返品"]["boxes"][0]["rows"][0][4] == "PK・FK"
assert rows["支払い"][5] == "obj"
pay = {r[0]: r for r in aggs["注文"]["boxes"][4]["rows"]}
assert pay["入金日"][1] is True  # optional
# 都道府県 has 13 literals (> inline limit) so it becomes its own box
assert "都道府県" in [b["name"] for b in aggs["顧客"]["boxes"]]
ov = {a["name"]: a for a in d["overview"]["aggregates"]}
assert ov["注文"]["invariant"] == "明細は1件以上"            # spec override
assert ov["顧客"]["responsibility"] == "注文する人"          # from title
assert {"from": "返品", "to": "注文", "label": ""} in d["overview"]["refs"]  # auto refs
assert len(d["db"]["domains"]) == 3
groups = {g["name"]: g for g in d["api"]["groups"]}
orders = groups["注文（/orders）"]
eps = {(e["method"], e["path"]): e for e in orders["endpoints"]}
create = eps[("POST", "/orders")]
assert create["reads"] == ["顧客"] and create["writes"] == ["注文"]       # explicit reads, default writes
assert eps[("GET", "/orders/{注文ID}")]["reads"] == ["注文"]              # GET reads the group's aggregate
assert [r[0] for r in create["rows"]] == ["リクエスト", "レスポンス", "400", "404"]
assert create["rows"][0][5] == "obj" and create["rows"][2][5] is None
assert orders["aggregate"] == "注文" and orders["intro"] == "注文の集約を1リソースで扱う"
assert [b["name"] for b in orders["boxes"]][:3] == ["注文する入力", "注文", "明細"]    # reachable from request/response
assert "取り消す" not in [b["name"] for b in orders["boxes"]]                          # endpoints are not boxes
assert eps[("POST", "/orders/{注文ID}/cancel")]["note"].startswith("取り消した後は")
ret = groups["返品（/orders/{注文ID}/returns）"]
assert ret["proposed"] and ret["aggregate"] == "返品"
assert ret["endpoints"][0]["reads"] == ["注文"] and ret["endpoints"][0]["writes"] == ["返品"]
EOF

python3 "$TOOL" --types "$EX/model.txt" --spec "$EX/viz.json" --out "$tmp/out.html" >/dev/null
grep -q '"title": "通販のドメイン（例）"' "$tmp/out.html"
if grep -q '__DATA__\|__ICONS__\|__TITLE__' "$tmp/out.html"; then echo "placeholder left in output" >&2; exit 1; fi

# bad references fail with a message instead of drawing a broken page
sed 's/"ref": "product"/"ref": "nope"/' "$EX/viz.json" >"$tmp/bad.json"
if python3 "$TOOL" --types "$EX/model.txt" --spec "$tmp/bad.json" --out "$tmp/bad.html" 2>"$tmp/err"; then
  echo "expected failure for unknown ref" >&2; exit 1
fi
grep -q "unknown table 'nope'" "$tmp/err"
grep -q 'API 設計' "$tmp/out.html"

# API endpoints must name types and aggregates that exist
sed "s/method: 'GET'; path: '\/orders\/{注文ID}'/method: 'GOT'; path: '\/orders\/{注文ID}'/" "$EX/model.txt" >"$tmp/badapi.ts"
if python3 "$TOOL" --types "$tmp/badapi.ts" --dump >/dev/null 2>"$tmp/err"; then
  echo "expected failure for unknown method" >&2; exit 1
fi
grep -q "注文を見る: method must be" "$tmp/err"
sed 's/  reads: 顧客/  reads: 明細/' "$EX/model.txt" >"$tmp/badapi.ts"
if python3 "$TOOL" --types "$tmp/badapi.ts" --dump >/dev/null 2>"$tmp/err"; then
  echo "expected failure for reads naming a non-root" >&2; exit 1
fi
grep -q "reads '明細' is not an aggregate root" "$tmp/err"
cat >"$tmp/api.ts" <<'TS'
// ===== A（root）
type A = { id: string }
// >>>>> A（/a）
type 消す = { method: 'DELETE'; path: '/a/{id}' }
TS
python3 "$TOOL" --types "$tmp/api.ts" --dump >"$tmp/api.json"
python3 - "$tmp/api.json" <<'PY'
import json, sys
e = json.load(open(sys.argv[1]))["api"]["groups"][0]["endpoints"][0]
assert e["rows"] == [] and e["writes"] == ["A"], e   # no body: header only
PY
cat >"$tmp/api2.ts" <<'TS'
// ===== A（root）
type A = { id: string }
type 一覧の型 = { method: 'GET'; path: '/a' }
// >>>>> A（/a）
type 上げる入力 = { path: string }
type 上げる = { method: 'POST'; path: '/a/files'; request: 上げる入力 }
type 一覧 = 一覧の型 & { response: A[] }
TS
python3 "$TOOL" --types "$tmp/api2.ts" --dump >"$tmp/api2.json"
python3 - "$tmp/api2.json" <<'PY'
import json, sys
eps = json.load(open(sys.argv[1]))["api"]["groups"][0]["endpoints"]
assert [(e["method"], e["path"]) for e in eps] == [("POST", "/a/files"), ("GET", "/a")], eps  # helper with path skipped, inherited method/path read
PY
api_fails() {  # <expected message> <endpoint lines…>
  local msg=$1; shift
  { echo '// ===== A（root）'; echo 'type A = { id: string }'; echo '// >>>>> A（/a）'; printf '%s\n' "$@"; } >"$tmp/badapi.ts"
  if python3 "$TOOL" --types "$tmp/badapi.ts" --dump >/dev/null 2>"$tmp/err"; then
    echo "expected failure: $msg" >&2; exit 1
  fi
  grep -q "$msg" "$tmp/err"
}
api_fails "unknown field" "type x = { method: 'GET'; path: '/a'; body: A }"
api_fails "path must be" "type x = { method: 'GET'; path: 'a' }"
api_fails "path must be" "type x = { method: 'GET'; path: string }"
api_fails "defined twice" "type x = { method: 'GET'; path: '/a' }" "type y = { method: 'GET'; path: '/a' }"
api_fails "has no endpoint" "type x = { id: string }"

# one-line objects, several fields per line, and a PK type (`string`) that identifies no root
cat >"$tmp/edge.ts" <<'TS'
// ===== A（root）
type A = { id: string; pay: Pay }
type Pay = Card | Wire
type Card = { kind: 'card'; no: string }
type Wire = {
  kind: 'wire'; on?: string
}
// ===== B（root）
type B = {
  id: string // PK
  a: string  // FK
}
TS
python3 "$TOOL" --types "$tmp/edge.ts" --dump >"$tmp/edge.json"
python3 - "$tmp/edge.json" <<'EOF'
import json, sys
d = json.load(open(sys.argv[1]))
a = d["aggregates"][0]
assert [b["name"] for b in a["boxes"]] == ["A", "Pay", "Card", "Wire"], [b["name"] for b in a["boxes"]]
assert [r[0] for r in a["boxes"][0]["rows"]] == ["id", "pay"]
assert [(r[0], r[1]) for r in a["boxes"][3]["rows"]] == [("kind", False), ("on", True)]
assert d["overview"]["refs"] == [], d["overview"]["refs"]
EOF

# broken specs fail with a message, not a traceback or a phantom node
echo '{"overview":{"aggregates":[{"name":"A","children":[{"name":"x","parent":"nope"}]}]}}' >"$tmp/badov.json"
if python3 "$TOOL" --types "$tmp/edge.ts" --spec "$tmp/badov.json" --dump >/dev/null 2>"$tmp/err"; then
  echo "expected failure for unknown parent" >&2; exit 1
fi
grep -q "unknown parent 'nope'" "$tmp/err"
echo '{"overview":{"aggregates":[{"name":"A","children":null}]}}' >"$tmp/nullov.json"
if python3 "$TOOL" --types "$tmp/edge.ts" --spec "$tmp/nullov.json" --dump >/dev/null 2>"$tmp/err"; then
  echo "expected failure for null children" >&2; exit 1
fi
grep -q '^domain_viz: ' "$tmp/err"

# --doc makes the page the Design Doc itself: the model goes where the marker line is
python3 "$TOOL" --types "$EX/model.txt" --doc "$EX/design-doc.md" --dump >"$tmp/doc.json"
python3 - "$tmp/doc.json" "$EX/model.txt" <<'EOF'
import json, sys
d = json.load(open(sys.argv[1]))
doc = d["doc"]
assert d["title"] == doc["title"] == "通販の注文を返品できるようにする（例）"   # no spec title: the doc's h1
assert "<h2>Design</h2>" in doc["before"] and '<pre class="mermaid">' in doc["before"]
assert doc["after"].startswith("<h2>Alternatives Considered</h2>") and "<table" in doc["after"]
assert "<!--" not in doc["before"] + doc["after"]
assert d["source"] == open(sys.argv[2]).read()                    # the pseudocode itself rides along
EOF
python3 "$TOOL" --types "$EX/model.txt" --doc "$EX/design-doc.md" --out "$tmp/doc.html" >/dev/null
grep -q '型と API の擬似コード' "$tmp/doc.html"
printf '# T\n\n本文\n' >"$tmp/nomarker.md"
if python3 "$TOOL" --types "$EX/model.txt" --doc "$tmp/nomarker.md" --dump >/dev/null 2>"$tmp/err"; then
  echo "expected failure for a doc without the marker" >&2; exit 1
fi
grep -q 'doc needs exactly one <!-- domain-model --> line' "$tmp/err"
printf '# T\n\n<b>x</b> [a](javascript:alert(1)) [b](https://example.com)\n\n<!-- domain-model -->\n' >"$tmp/esc.md"
python3 "$TOOL" --types "$EX/model.txt" --doc "$tmp/esc.md" --dump >"$tmp/esc.json"
python3 - "$tmp/esc.json" <<'EOF'
import json, sys
before = json.load(open(sys.argv[1]))["doc"]["before"]
assert "&lt;b&gt;x&lt;/b&gt;" in before and "javascript:" not in before, before   # raw HTML and odd links stay text
assert '<a href="https://example.com">b</a>' in before
EOF

echo "domain-viz: ok"
