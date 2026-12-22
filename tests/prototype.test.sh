#!/usr/bin/env bash
# prototype skill の CLI の回帰テスト。規約どおりのファイルが1つの HTML になり、ずれを知らせ、画面を撮れることを確かめる。
# Chrome か Chromium が無い環境では、ブラウザを使う所だけを飛ばす。
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
node --input-type=module - <<'NODE'
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const SKILL = resolve("plugins/core/skills/prototype");
const work = mkdtempSync(join(tmpdir(), "prototype-test-"));
const run = (dir, ...args) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(SKILL, "scripts/prototype.mjs"), ...args], { cwd: dir, encoding: "utf8" });
  return { status, out: stdout + stderr };
};
const ok = (dir, ...args) => {
  const { status, out } = run(dir, ...args);
  assert.equal(status, 0, `${args.join(" ")}\n${out}`);
  return out;
};

try {
  // init と add だけで、登録なしに1ページになる
  const fresh = join(work, "fresh");
  ok(work, "init", fresh, "--title", "試し");
  assert.notEqual(run(work, "init", fresh).status, 0, "もうある置き場を上書きしない");
  ok(fresh, "add", "first", "--title", "最初の機能");
  for (const id of ["first", "Bad Id"]) assert.notEqual(run(fresh, "add", id).status, 0, `add ${id} は断る`);
  const html = readFileSync(ok(fresh, "build").trim(), "utf8");
  assert.match(html, /"id":"first","title":"最初の機能"/);
  assert.match(html, /TODO が残っています/);
  assert.notEqual(run(work, "build").status, 0, "置き場でない所では断る");

  // 文の中の </script> や $& で HTML が壊れない
  const odd = "# 変な名前 $& </script>\n\n困る\n\n## 要件\n\n- first: 押せる\n";
  writeFileSync(join(fresh, "screens/first/requirements.md"), odd);
  const safe = readFileSync(ok(fresh, "build").trim(), "utf8");
  assert.ok(safe.includes("変な名前 $& \\u003c/script>"));

  const probe = run(fresh, "tree");
  if (/Chrome か Chromium が見つかりません/.test(probe.out)) {
    console.log("Chrome が無いので、ブラウザを使う確認は飛ばします");
  } else {
    assert.match(ok(fresh, "diagnostics"), /問題はありません/);

    const sample = join(work, "sample");
    cpSync(join(SKILL, "assets/sample"), sample, { recursive: true });
    assert.match(ok(sample, "diagnostics"), /問題はありません/);
    const { prototypes } = JSON.parse(ok(sample, "tree", "--json"));
    assert.deepEqual(prototypes.map((p) => p.id), ["offline", "strike"]);

    const size = (file) => { const png = readFileSync(file); return [png.readUInt32BE(16), png.readUInt32BE(20)]; };
    const shot = (...args) => { const file = join(work, "shot.png"); rmSync(file, { force: true }); ok(sample, "render", ...args, "-o", file); return size(file); };
    assert.deepEqual(shot("strike/wrong/2/undo=B", "--scale", "2"), [780, 1560]);
    assert.deepEqual(shot("strike/wrong/2", "--context", "width=small"), [320, 568]);
    assert.ok(shot('strike/wrong/2?theme=dark [data-do="undo"]')[0] < 200, "要素だけを撮る");
    assert.ok(shot("strike")[0] > 1000, "流れの図を撮る");
    for (const args of [["strike/wrong/9"], ["none"], ["strike", "--context", "theme=none"]]) assert.equal(run(sample, "render", ...args).status, 1);

    // 要件と画面のずれを知らせる
    const change = (file, from, to) => {
      const path = join(sample, file);
      const text = readFileSync(path, "utf8");
      assert.ok(text.includes(from), `${file} に ${from} が無い`);
      writeFileSync(path, text.replace(from, () => to));
      const { status, out } = run(sample, "diagnostics");
      writeFileSync(path, text);
      assert.equal(status, 1, `${to} を見逃した`);
      return out;
    };
    assert.match(change("screens/strike/requirements.md", "- tidy:", "- neat:"), /要件「消した物をまとめて片付けられる」を満たす要素[^]*「tidy」が requirements にありません/);
    assert.match(change("screens/strike/requirements.md", "- tap: ", "- "), /requirements\.md: 7行目/);
    assert.match(change("screens/strike/screen.js", 'do: "undo", as', 'do: "undone", as'), /undone/);
    assert.match(change("screens/strike/screen.js", ', as: "一覧を開く"', ""), /見出し（as）の無い画面/);
    assert.match(change("screens/strike/screen.js", 'do: "cancel", as: "「やめる」を押す"', 'do: "cancel"'), /見出し（as）の無い画面/);
    assert.match(change("screens/offline/screen.js", "prototype({", "prototype({ ("), /offline\/screen\.js/);
  }
} finally {
  if (existsSync(work)) rmSync(work, { recursive: true, force: true });
}
NODE
echo "ok: prototype"
