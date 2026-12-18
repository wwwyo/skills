#!/usr/bin/env bash
# design-system の tokens-css.mjs が、`elyx css` の参照する CSS 変数をすべて同じ値で定義することの回帰テスト。
# fixture（tests/fixtures/tokens-css）は小さな Elyx project と、本物の elyx が出した `elyx tokens` と
# `elyx css`（ライト・ダーク）の出力。CI に elyx は無いので、記録した `elyx tokens` を返す偽の elyx を渡す。
# elyx を上げたら `RECORD=1 bash tests/tokens-css.test.sh` で fixture を取り直してからテストを回す。
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
node --input-type=module - <<'NODE'
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative, resolve } from "node:path";

const GEN = resolve("plugins/core/skills/design-system/tools/tokens-css.mjs");
const FX = resolve("tests/fixtures/tokens-css");

if (process.env.RECORD) {
  const elyx = (args) => execFileSync("elyx", args, { cwd: FX, encoding: "utf8" });
  const out = {};
  for (const f of readdirSync(join(FX, "design/tokens")).filter((f) => f.endsWith(".elyx")).sort()) {
    const rel = `design/tokens/${f}`;
    const j = JSON.parse(elyx(["tokens", rel]));
    j.source = rel;
    j.dependencies = j.dependencies.map((d) => relative(FX, d));
    out[f] = j;
  }
  writeFileSync(join(FX, "elyx-tokens.json"), `${JSON.stringify(out, null, 2)}\n`);
  writeFileSync(join(FX, "css.css"), elyx(["css", "design/screens/card.elyx"]));
  writeFileSync(join(FX, "css.dark.css"), elyx(["css", "design/screens/card.elyx", "--context", "appearance=dark"]));
  writeFileSync(join(FX, "elyx-version.txt"), elyx(["--version"]));
}

// `elyx css` が参照する変数と、そのフォールバックの値
const refs = (css) => new Map([...css.matchAll(/var\((--elyx-[\w-]+),\s*((?:[^()]|\([^()]*\))*)\)/g)].map((m) => [m[1], m[2].trim()]));

function block(css, selector) {
  const m = css.match(new RegExp(`${selector.replace(/[[\]"=]/g, "\\$&")}\\s*\\{([^}]*)\\}`));
  assert.ok(m, `${selector} block is missing`);
  return Object.fromEntries([...m[1].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((d) => [d[1], d[2]]));
}

const root = mkdtempSync(join(tmpdir(), "tokens-css-"));
try {
  cpSync(join(FX, "elyx.json"), join(root, "elyx.json"));
  cpSync(join(FX, "design"), join(root, "design"), { recursive: true });
  const fake = join(root, "fake-elyx.mjs");
  writeFileSync(fake, [
    'import { readFileSync } from "node:fs";',
    'import { basename } from "node:path";',
    'if (process.argv[2] !== "tokens") process.exit(64);',
    `const data = JSON.parse(readFileSync(${JSON.stringify(join(FX, "elyx-tokens.json"))}, "utf8"));`,
    "console.log(JSON.stringify(data[basename(process.argv[3])]));",
  ].join("\n"));
  const elyx = `${process.execPath} ${fake}`;
  const out = join(root, "design/tokens.css");
  const run = (...args) => spawnSync(process.execPath, [GEN, root, "--elyx", elyx, ...args], { encoding: "utf8" });

  let r = run();
  assert.equal(r.status, 0, r.stderr);
  const css = readFileSync(out, "utf8");

  // Every variable `elyx css` reads is defined, with the value Elyx falls back to, in each context.
  const light = block(css, ":root");
  const dark = { ...light, ...block(css, '[data-appearance="dark"]') };
  for (const [path, defined] of [["css.css", light], ["css.dark.css", dark]]) {
    const used = refs(readFileSync(join(FX, path), "utf8"));
    assert.ok(used.size > 0, `${path} references no variables`);
    for (const [name, fallback] of used) {
      assert.ok(name in defined, `${path}: ${name} is not defined`);
      assert.equal(defined[name], fallback, `${path}: ${name} differs from the elyx css fallback`);
    }
  }

  r = run("--check");
  assert.ok(r.status === 0 && r.stdout.startsWith("unchanged"), r.stdout);

  writeFileSync(out, css.replace("rgb(255 255 255 / 1)", "rgb(254 254 254 / 1)"));
  r = run("--check");
  assert.ok(r.status === 1 && r.stdout.startsWith("stale"), r.stdout);

  writeFileSync(out, ":root { --x: 1px; }\n");
  r = run();
  assert.ok(r.status === 1 && r.stdout.startsWith("skipped-not-generated"), r.stdout);

  unlinkSync(join(root, "elyx.json"));
  assert.equal(run().status, 2);
} finally {
  rmSync(root, { recursive: true, force: true });
}
console.log("ok");
NODE
