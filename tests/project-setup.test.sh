#!/usr/bin/env bash
# project-setup の `setup.sh lint` の回帰テスト。置く file と、既存の設定を変えないこと、markdown の文字数の数え方、残すコメントの種類を確かめる。
# mise と bun は PATH の先頭に置いた代役で動かし、network を使わない。
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
skill="$PWD/plugins/core/skills/project-setup"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fail() { echo "FAIL: $1" >&2; exit 1; }

mkdir -p "$work/bin" "$work/new" "$work/existing"
printf '#!/bin/sh\n[ "$1" = exec ] && shift 2\nexec "$@"\n' >"$work/bin/mise"
printf '#!/bin/sh\n[ "$1" != --version ] || echo "$BUN_VERSION"\n' >"$work/bin/bun"
chmod +x "$work/bin/mise" "$work/bin/bun"
export PATH="$work/bin:$PATH" BUN_VERSION=1.10.0

cd "$work/new"
BUN_VERSION=1.4.5 bash "$skill/tools/setup.sh" lint >/dev/null 2>&1 && fail "bun lint の無い bun で止まらない"
[ -z "$(ls -A)" ] || fail "止まったのに file を置いた"
[ "$(bash "$skill/tools/setup.sh" lint | jq -c .skipped)" = '[]' ] || fail "空の repo で skipped が出た"
for f in bunfig.toml tools/lint.plugin.ts tools/markdown.lint.config.ts .github/workflows/lint.yml; do [ -f "$f" ] || fail "$f が無い"; done
jq -e '.private and (.scripts["lint:md"] | contains("tools/markdown.lint.config.ts")) and (.scripts | has("lint") | not)' package.json >/dev/null || fail "script が違う"

cd "$work/existing"
printf '{"name":"x","scripts":{"lint:md":"mdlint"}}' >package.json
echo '[install]' >bunfig.toml
bash "$skill/tools/setup.sh" lint | jq -e '.skipped == ["bunfig.toml", "package.json#scripts.lint:md"]' >/dev/null || fail "skipped が違う"
[ "$(cat bunfig.toml)" = '[install]' ] || fail "既存の bunfig.toml を変えた"
[ "$(jq -r '.scripts["lint:md"]' package.json)" = 'mdlint' ] || fail "既存の lint:md script を変えた"

cd "$work/new"
mkdir -p node_modules/@eslint/markdown
echo '{"type":"module","exports":"./index.js"}' >node_modules/@eslint/markdown/package.json
echo 'export default {};' >node_modules/@eslint/markdown/index.js
cp tools/markdown.lint.config.ts rule.mts
node --input-type=module - <<'NODE'
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const { default: config } = await import(pathToFileURL("rule.mts").href);

/** 本文 1 段落と、足した node を検査に渡し、上限を超えたかを返す */
const over = (length, ...nodes) => {
  const found = [];
  const rule = config[0].plugins.local.rules["max-chars"].create({ report: (r) => found.push(r) });
  rule.paragraph({ type: "paragraph", children: [{ type: "text", value: "あ".repeat(length) }] });
  for (const node of nodes) rule.paragraph(node);
  rule["root:exit"]();
  return found.length > 0;
};
const paragraph = (value) => ({ type: "paragraph", children: [{ type: "text", value }] });
assert.equal(over(2000), false);
assert.equal(over(2001), true);
assert.equal(over(1999, paragraph("a b")), false);
assert.equal(over(1999, paragraph("a b c")), true);
assert.equal(over(2000, paragraph("https://example.com/a")), false);
assert.equal(over(2000, paragraph("[source: ../daily/a.md; added: 2026-12-24]")), false);
assert.equal(over(2000, { type: "paragraph", children: [{ type: "html", value: "<br>" }] }), false);
NODE
cp tools/lint.plugin.ts comments.mts
node --input-type=module - <<'NODE'
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const { default: plugin } = await import(pathToFileURL("comments.mts").href);

/** file の中身を検査に渡し、報告されたコメントを消した後の中身を返す */
const swept = (text, filename = "/repo/src/a.ts", options = []) => {
  const comments = [...text.matchAll(/\/\/.*|\/\*[\s\S]*?\*\//g)].map((m) => ({
    type: m[0].startsWith("//") ? "Line" : "Block",
    value: m[0].startsWith("//") ? m[0].slice(2) : m[0].slice(2, -2),
    range: [m.index, m.index + m[0].length],
  }));
  const cuts = [];
  const sourceCode = { text, getAllComments: () => comments, getLocFromIndex: () => ({ line: 1, column: 0 }) };
  plugin.rules["no-comments"]
    .create({ options, cwd: "/repo", filename, sourceCode, report: (r) => cuts.push(r.suggest[0].fix({ replaceTextRange: (range, text) => ({ range, text }) })) })
    .Program();
  return cuts.reduceRight((rest, { range: [start, end], text: to }) => rest.slice(0, start) + to + rest.slice(end), text);
};
const kept = (text, ...rest) => assert.equal(swept(text, ...rest), text);
assert.equal(swept("// why\nconst a = 1; // and\n/* b */ const b = 2;\n"), "const a = 1;\nconst b = 2;\n");
assert.equal(swept("/** doc */\nexport const a = 1;\n"), "export const a = 1;\n");
kept("/** doc */\nexport const a = 1;\n", "/repo/types/a.d.ts", [{ api: ["types/**"] }]);
assert.equal(swept("// why\n", "/repo/types/a.d.ts", [{ api: ["types/**"] }]), "");
assert.equal(swept("return/* why */42;\n"), "return 42;\n");
assert.equal(swept("return /* why\n */ 42;\n"), "return \n 42;\n");
kept("// eslint-disable-next-line no-console\n");
kept("/* eslint no-debugger: off */\n");
kept("// oxlint-disable-next-line no-debugger\n");
kept("/* istanbul ignore next */\n");
kept('import(/* webpackChunkName: "x" */ "./x");\n');
kept("/** @jsx h */\n");
assert.equal(swept("/** @param a why */\n"), "");
kept("// @ts-expect-error wrong on purpose\n");
kept('/// <reference types="bun" />\n');
kept("// prettier-ignore\n");
kept("const a = /* @__PURE__ */ f();\n");
kept("/*! MIT, (c) someone */\n");
kept("// SPDX-License-Identifier: MIT\n");
kept("// the minifier drops it: https://example.com/issues/1\n");
NODE
echo "ok project-setup"
