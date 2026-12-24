#!/usr/bin/env bash
# project-setup の `setup.sh lint` の回帰テスト。置く file と、既存の設定を変えないこと、markdown の文字数の数え方を確かめる。
# mise と bun は PATH の先頭に置いた代役で動かし、network を使わない。
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
skill="$PWD/plugins/core/skills/project-setup"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fail() { echo "FAIL: $1" >&2; exit 1; }

mkdir -p "$work/bin" "$work/new" "$work/existing"
printf '#!/bin/sh\n[ "$1" = exec ] && shift 2\nexec "$@"\n' >"$work/bin/mise"
printf '#!/bin/sh\n[ "$1" != lint ] || [ -z "$OLD_BUN" ]\n' >"$work/bin/bun"
chmod +x "$work/bin/mise" "$work/bin/bun"
export PATH="$work/bin:$PATH" OLD_BUN=

cd "$work/new"
OLD_BUN=1 bash "$skill/tools/setup.sh" lint >/dev/null 2>&1 && fail "bun lint の無い bun で止まらない"
[ -z "$(ls -A)" ] || fail "止まったのに file を置いた"
[ "$(bash "$skill/tools/setup.sh" lint | jq -c .skipped)" = '[]' ] || fail "空の repo で skipped が出た"
for f in bunfig.toml tools/markdown.lint.config.ts .github/workflows/lint.yml; do [ -f "$f" ] || fail "$f が無い"; done
jq -e '.private and (.scripts.lint | contains("tools/markdown.lint.config.ts"))' package.json >/dev/null || fail "lint script が無い"

cd "$work/existing"
printf '{"name":"x","scripts":{"lint":"eslint ."}}' >package.json
echo '[install]' >bunfig.toml
bash "$skill/tools/setup.sh" lint | jq -e '.skipped == ["bunfig.toml", "package.json#scripts.lint"]' >/dev/null || fail "skipped が違う"
[ "$(cat bunfig.toml)" = '[install]' ] || fail "既存の bunfig.toml を変えた"
[ "$(jq -r .scripts.lint package.json)" = 'eslint .' ] || fail "既存の lint script を変えた"

cd "$work/new"
mkdir -p node_modules/@eslint/markdown
echo '{"type":"module","exports":"./index.js"}' >node_modules/@eslint/markdown/package.json
echo 'export default {};' >node_modules/@eslint/markdown/index.js
cp tools/markdown.lint.config.ts rule.mts
node --input-type=module - <<'NODE'
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const { countChars, default: config } = await import(pathToFileURL("rule.mts").href);

assert.equal(countChars("あいab c\n\nう"), 4.5);
assert.equal(countChars("[設計](https://example.com/very/long/path.md)"), 3);
assert.equal(countChars("---\ntitle: 題\n---\n\n<!-- メモ -->\n本文"), 2);
assert.equal(countChars("前\n````md\n```\n中\n```\n````\n後"), 2);

const reports = (text) => {
  const found = [];
  config[0].plugins.local.rules["max-chars"].create({ sourceCode: { text }, report: (r) => found.push(r) }).root();
  return found.length;
};
assert.equal(reports("あ".repeat(2000)), 0);
assert.equal(reports("あ".repeat(2001)), 1);
NODE
echo "ok project-setup"
