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
  assert.match(html, /title: "最初の機能"/);
  assert.match(html, /define\("screen-first"/);
  assert.match(html, /TODO が残っています/);
  assert.notEqual(run(work, "build").status, 0, "置き場でない所では断る");

  // 文の中の </script> や $& で HTML が壊れない
  const odd = "# 変な名前 $& </script>\n\n困る\n\n- first: 押せる\n";
  writeFileSync(join(fresh, "screens/first/requirements.md"), odd);
  const safe = readFileSync(ok(fresh, "build").trim(), "utf8");
  assert.ok(safe.includes("変な名前 $& \\u003c/script>"));

  // ほかの Markdown はタブになり、書いた HTML はそのまま動かない
  writeFileSync(join(fresh, "screens/first/notes.md"), '# 調べたこと\n\n**太字** と <img src=x onerror="alert(1)"> と [外](https://example.com/a) と [悪](javascript:alert)\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n- 一\n  続き\n- 二\n');
  const docs = JSON.parse(readFileSync(ok(fresh, "build").trim(), "utf8").match(/prototypeDocs\((\{.*\})\)/)[1]);
  assert.equal(docs.docs[0].title, "調べたこと");
  assert.equal(docs.docs[0].body.join(""), '<p><b>太字</b> と &#60;img src=x onerror=&#34;alert(1)&#34;&#62; と <a href="https://example.com/a" target="_blank" rel="noopener">外</a> と [悪](javascript:alert)</p><table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table><ul><li>一続き</li><li>二</li></ul>');

  // 拡張子だけで拾い、ファイル名の順に並ぶ。名前の付いた項目は、どの文書のどこにあっても拾う
  assert.deepEqual(docs.docs.map((d) => d.name), ["notes.md", "requirements.md"]);
  assert.deepEqual(docs.items, { first: "押せる" });

  // ファイルの並びに出すのは、読んだファイルだけ
  writeFileSync(join(fresh, "memo.txt"), "見せない");
  const files = JSON.parse(readFileSync(ok(fresh, "build").trim(), "utf8").match(/window\.prototypeFiles = (\{.*\});/)[1]);
  assert.deepEqual(Object.keys(files).sort(), ["prototype.js", "screens/first/flow.js", "screens/first/notes.md", "screens/first/requirements.md", "screens/first/screen.js", "tokens/colors.css"]);

  const probe = run(fresh, "tree");
  if (/Chrome か Chromium が見つかりません/.test(probe.out)) {
    console.log("Chrome が無いので、ブラウザを使う確認は飛ばします");
  } else {
    assert.match(ok(fresh, "diagnostics"), /問題はありません/);
    // 配列の中を書き換えると、値は合っていても Lit は描き直さない
    for (const [file, pairs] of [["flow.js", [["pressed: false", "pressed: []"], ["pressed: true", "pressed: [1]"]]], ["screen.js", [["this.pressed = true", "this.pressed.push(1)"], ["this.pressed ?", "this.pressed.length ?"]]]]) {
      const path = join(fresh, "screens/first", file);
      writeFileSync(path, pairs.reduce((text, [from, to]) => { assert.ok(text.includes(from), from); return text.replace(from, to); }, readFileSync(path, "utf8")));
    }
    assert.match(run(fresh, "diagnostics").out, /「pressed」は、state は合っているのに画面が変わっていません/);

    const sample = join(work, "sample");
    cpSync(join(SKILL, "assets/sample"), sample, { recursive: true });
    assert.match(ok(sample, "diagnostics"), /問題はありません/);
    const { prototypes } = JSON.parse(ok(sample, "tree", "--json"));
    assert.deepEqual(prototypes.map((p) => p.id), ["offline", "strike"]);
    // 案で違う画面だけが案の付いた ref になり、何枚か続く案は番号が付く
    assert.deepEqual(prototypes[1].screens.map((x) => x.ref), ["strike/open", "strike/struck", "strike/struck/2", "strike/struck?undo=B", "strike/struck?undo=C", "strike/struck/2?undo=C", "strike/second", "strike/cleared", "strike/restored", "strike/finished"]);

    const size = (file) => { const png = readFileSync(file); return [png.readUInt32BE(16), png.readUInt32BE(20)]; };
    const shot = (...args) => { const file = join(work, "shot.png"); rmSync(file, { force: true }); ok(sample, "render", ...args, "-o", file); return size(file); };
    assert.deepEqual(shot("strike/struck?undo=B", "--scale", "2"), [780, 1560]);
    assert.deepEqual(shot("strike/struck", "--context", "width=small"), [320, 568]);
    assert.ok(shot('strike/struck?theme=dark #restore')[0] < 200, "要素だけを撮る");
    assert.ok(shot("strike")[0] > 1000, "流れの図を撮る");
    for (const args of [["strike/none"], ["none"], ["strike", "--context", "theme=none"], ["strike", "--context", "undo=D"], ["offline", "--context", "undo=B"]]) assert.equal(run(sample, "render", ...args).status, 1);

    // brief は決まった案だけを出し、決まる前は断る
    assert.match(run(sample, "brief", "strike").out, /案が決まっていません/);
    const agreedFlow = join(sample, "screens/strike/flow.js");
    const undecided = readFileSync(agreedFlow, "utf8");
    writeFileSync(agreedFlow, undecided.replace("  nodes: {", '  agreed: { undo: "B" },\n  nodes: {'));
    const brief = ok(sample, "brief", "strike");
    for (const words of ["- 行の中に「戻す」を出す（見送り: ", "- back: 押し間違えても、その場で戻せる → struck で見える", "- tidy: 消した物をまとめて片付けられる → struck で #clear を押す → cleared", "  + [卵 戻す] #卵 pressed", "## 決めないこと"]) assert.ok(brief.includes(words), `brief に「${words}」が無い\n${brief}`);
    assert.ok(!brief.includes("#toast"), "見送った案の決まりは出さない");
    writeFileSync(agreedFlow, undecided);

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
    assert.match(change("screens/strike/requirements.md", "- tidy:", "- neat:"), /「neat: 消した物をまとめて片付けられる」を指す要素[^]*「tidy」が、どの \.md の項目にもありません/);
    assert.match(change("screens/strike/requirements.md", "- tap: ", "- left: "), /「left:」という項目が、screens\/strike\/ に2つあります/);
    writeFileSync(join(sample, "screens/strike/screen.css"), ".a {}");
    assert.match(run(sample, "diagnostics").out, /screens\/strike\/screen\.css: 読まれません/);
    rmSync(join(sample, "screens/strike/screen.css"));

    // 書いた操作を本当に行い、書いた state と比べる
    const flow = "screens/strike/flow.js";
    const screen = "screens/strike/screen.js";
    assert.match(change(flow, 'click: "#restore"', 'click: "#none"'), /「restored」の操作ができません: #none の要素がありません/);
    assert.match(change(flow, "wait: 4000", "wait: 3000"), /「struck\/2」の操作ができません: 3000 ミリ秒を待っている要素がありません/);
    assert.match(change(flow, '{ state: { last: "卵", done: ["卵"] } }', '{ state: { last: "卵", done: ["牛乳"] } }'), /「struck」（undo=B）に書いた state と、操作した結果が違います: done は、書いたのが \["牛乳"\]、結果が \["卵"\]/);
    assert.match(change(screen, ".back {", "#page::before { content: ''; position: absolute; inset: 0; z-index: 9; } .back {"), /重なっていて押せません|の上に/);
    assert.match(change(screen, "last: {}, ", ""), /「last」が static properties にありません/);

    assert.match(change(flow, 'as: "一覧を開く", ', ""), /「open」に、見出し（as）がありません/);
    assert.match(change(flow, 'from: "struck",', 'from: "nowhere",'), /from「nowhere」が、先に書いた画面にありません/);
    assert.match(change(flow, "  nodes: {", '  agreed: { undo: "D" },\n  nodes: {'), /agreed の undo: "D" が、choices にありません/);
    assert.match(change(flow, 'from: "struck", click: "#clear",', 'from: "struck",'), /「tidy」は押す要素に付いていますが、flow\.js のどこでも押していません/);
    assert.match(change(flow, "wait: 4000", "waits: 4000"), /waits は使えません/);
    assert.match(change("screens/offline/screen.js", "render() {", "render( {"), /offline\/screen\.js/);
  }
} finally {
  if (existsSync(work)) rmSync(work, { recursive: true, force: true });
}
NODE
echo "ok: prototype"
