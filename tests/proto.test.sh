#!/usr/bin/env bash
# proto skill の CLI の回帰テスト。規約どおりのファイルが1つの HTML になり、ずれを知らせ、画面を撮れることを確かめる。
# install 無しで動く。Chrome か Chromium が無い環境では、ブラウザを使う所だけを飛ばす。
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
node --input-type=module - <<'NODE'
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const SKILL = resolve("plugins/core/skills/proto");
const work = mkdtempSync(join(tmpdir(), "proto-test-"));
const text = (file) => readFileSync(file, "utf8");
const run = (dir, ...args) => new Promise((done, failed) => {
  const child = spawn(process.execPath, [join(SKILL, "scripts/proto.mjs"), ...args], { cwd: dir });
  let out = "";
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding("utf8").on("data", (part) => { out += part; });
  child.on("error", failed).on("close", (status) => done({ status, out }));
});
const ok = async (dir, ...args) => {
  const { status, out } = await run(dir, ...args);
  assert.equal(status, 0, `${args.join(" ")}\n${out}`);
  return out;
};
const built = async (dir) => text((await ok(dir, "build")).trim());
/** Chrome を開きすぎないように、同時に走らせる数を絞る */
const together = async (jobs, width = 4) => {
  const left = [...jobs];
  await Promise.all(Array.from({ length: width }, async () => { for (let job; (job = left.shift());) await job(); }));
};

try {
  // 配布物は、いまの src/ から作った物（build.ts と同じ計算）
  const src = join(SKILL, "src");
  const hash = createHash("sha256");
  for (const file of readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => !f.startsWith("node_modules") && /\.(ts|css|html|json|lock)$/.test(f)).sort()) hash.update(`${file}\0`).update(readFileSync(join(src, file))).update("\0");
  const stamp = `src sha256: ${hash.digest("hex")}`;
  for (const file of ["scripts/proto.mjs", "assets/viewer.js"]) assert.ok(text(join(SKILL, file)).slice(0, 4000).includes(stamp), `${file} が src/ と合っていない。src/ で bun install && bun run build`);
  for (const [from, to] of [["viewer.css", "viewer.css"], ["index.html", "index.html"]]) assert.equal(text(join(SKILL, "assets", to)), text(join(src, "viewer", from)));

  // man は、索引にある topic を全部引ける
  const index = await ok(work, "man");
  const topics = [...index.matchAll(/^- `(\w+)`:/gm)].map(([, topic]) => topic);
  assert.deepEqual([...topics].sort(), readdirSync(join(SKILL, "man")).map((f) => f.replace(".md", "")).filter((t) => t !== "index").sort());
  for (const topic of topics) assert.match(await ok(work, "man", topic), new RegExp(`^# ${topic}`));
  assert.equal((await run(work, "man", "none")).status, 1);

  // create app と create feature だけで、登録なしに1機能が出る
  const fresh = join(work, "fresh");
  await ok(work, "create", "app", fresh, "--title", "試し");
  assert.notEqual((await run(work, "create", "app", fresh)).status, 0, "もうある置き場を上書きしない");
  await ok(fresh, "create", "feature", "first", "--title", "最初の機能");
  for (const id of ["first", "Bad Id"]) assert.notEqual((await run(fresh, "create", "feature", id)).status, 0, `create feature ${id} は断る`);
  const html = await built(fresh);
  assert.match(html, /title: "最初の機能"/);
  assert.match(html, /define\("screen-first"/);
  assert.match(html, /TODO left/);
  assert.doesNotMatch(html, /<(script|link|img)[^>]+(src|href)="https?:/, "外から何も読まない");
  assert.notEqual((await run(work, "build")).status, 0, "置き場でない所では断る");

  // タブの絵は、画像なら images/ に写し、絵文字ならそのまま書く。読めない物は、何も作らずに断る
  writeFileSync(join(work, "logo.svg"), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  for (const [dir, icon, expected] of [["pictured", "logo.svg", "icon.svg"], ["emoji", "🛒", "🛒"]]) {
    await ok(work, "create", "app", dir, "--icon", icon);
    assert.ok(text(join(work, dir, "proto.js")).includes(`icon: "${expected}"`));
  }
  assert.ok((await built(join(work, "pictured"))).includes('"icon.svg":"data:image/svg+xml;base64,'));
  for (const icon of ["none.png", "proto.test"]) { assert.equal((await run(work, "create", "app", "refused", "--icon", icon)).status, 1); assert.ok(!readdirSync(work).includes("refused")); }

  // breakpoint は、名前だけでも大きさ付きでも書け、書いた順に並ぶ
  assert.ok(text(join(fresh, "proto.js")).includes("breakpoints: { sp: [390, 780], tablet: [768, 1024], pc: [1280, 800] }"));
  await ok(work, "create", "app", "desktop", "--breakpoints", "pc,narrow=320x568");
  assert.ok(text(join(work, "desktop/proto.js")).includes("breakpoints: { pc: [1280, 800], narrow: [320, 568] }"));
  for (const wrong of ["watch", "sp=390", "sp,sp"]) assert.equal((await run(work, "create", "app", "refused", "--breakpoints", wrong)).status, 1);

  // serve で書いたコメントを comments で読み、対応済みにできる。ほかのサイトからは書けない
  const server = spawn(process.execPath, [join(SKILL, "scripts/proto.mjs"), "serve", "--port", "0"], { cwd: fresh });
  try {
    const url = await new Promise((done, failed) => { server.stdout.setEncoding("utf8").once("data", (line) => done(line.trim())); server.once("exit", () => failed(new Error("serve が終わった"))); });
    const served = await (await fetch(url)).text();
    const { project } = JSON.parse(served.match(/window\.protoServed = (\{.*?\});/)[1]);
    const own = { "x-proto-project": project };
    const send = (body, headers = { "content-type": "application/json" }) => fetch(`${url}comments`, { method: "POST", headers: { ...own, ...headers }, body: JSON.stringify(body) });
    const state = async () => (await fetch(`${url}comments`, { headers: own })).json();
    const plain = await built(fresh);
    assert.doesNotMatch(plain, /window\.protoServed = \{/);
    // 手元で開く時だけ、外との通信を止める
    assert.match(served, /Content-Security-Policy/);
    assert.doesNotMatch(plain, /Content-Security-Policy/);
    // 別の置き場のページからは、読めも書けもしない
    for (const headers of [{}, { "x-proto-project": "another" }]) assert.equal((await fetch(`${url}comments`, { headers })).status, 409);
    assert.equal((await send({ id: "x1", anchor: "", text: "x" }, { "content-type": "application/json", "x-proto-project": "another" })).status, 409);
    const { version } = await state();
    for (const id of ["a1", "b2", "c3"]) assert.equal((await send({ id, anchor: "first/start #go", text: `${id} が小さい` })).status, 200);
    await send({ id: "c3", anchor: "", text: "" });
    assert.equal((await send({ id: "d4" })).status, 400);
    assert.equal((await send({ id: "d4", anchor: "", text: "x" }, { "content-type": "text/plain" })).status, 415);
    const status = await new Promise((done) => request(`${url}comments`, { headers: { host: "evil.example" } }, (res) => { res.resume(); done(res.statusCode); }).end());
    assert.equal(status, 403);
    assert.equal(await ok(fresh, "comments"), "a1  first/start #go\n  a1 が小さい\n\nb2  first/start #go\n  b2 が小さい\n");
    // agent と人が、同じコメントに返信し合える
    await ok(fresh, "comments", "reply", "b2", "どれくらいにしますか？");
    const back = { id: "b2", anchor: "first/start #go", text: "b2 が小さい", reply: { id: "r1", by: "person", text: "44px" } };
    for (const one of [back, back]) await send(one);
    assert.equal((await send({ ...back, reply: { id: "r2" } })).status, 400);
    assert.match(await ok(fresh, "comments"), /b2  first\/start #go\n  b2 が小さい\n  agent: どれくらいにしますか？\n  person: 44px\n$/);
    for (const wrong of [["zz", "x"], ["b2"]]) assert.equal((await run(fresh, "comments", "reply", ...wrong)).status, 1);
    await ok(fresh, "comments", "done", "a1");
    await ok(fresh, "comments", "reply", "a1", "直しました");
    assert.equal((await state()).notes[0].done, true, "agent の返信では戻さない");
    assert.notEqual((await run(fresh, "comments", "done", "zz")).status, 0);
    assert.deepEqual(JSON.parse(await ok(fresh, "comments", "--json")).map((n) => n.id), ["b2"]);
    assert.equal((await state()).notes[0].done, true);
    await send({ id: "a1", anchor: "", text: "a1 が小さい", reply: { id: "r3", by: "person", text: "まだ小さい" } });
    assert.equal((await state()).notes[0].done, undefined, "人が返信したら、対応済みから戻す");
    await send({ id: "a1", anchor: "first/start #go", text: "a1 が大きい" });
    assert.equal((await state()).notes[0].replies.length, 2, "文を直しても、返信は残る");
    // ページからの返信は、名乗りに関わらず人の返信。消されたコメントへの返信は、コメントごと戻す
    await send({ id: "gone", anchor: "first/start", text: "消えた", reply: { id: "r4", by: "agent", text: "まだ要る" } });
    assert.deepEqual((await state()).notes.at(-1), { id: "gone", anchor: "first/start", text: "消えた", replies: [{ id: "r4", by: "person", text: "まだ要る" }] });
    await send({ id: "gone", anchor: "", text: "" });
    // 同じ時刻の返信も、別の返信として残る
    for (const text of ["同じ時刻 1", "同じ時刻 2"]) execFileSync(process.execPath, ["--import", "data:text/javascript,Date.now=()=>1", join(SKILL, "scripts/proto.mjs"), "comments", "reply", "b2", text], { cwd: fresh });
    assert.equal((await state()).notes.find((n) => n.id === "b2").replies.filter((r) => r.text.startsWith("同じ時刻")).length, 2);
    // serve と comments が同時に書いても、どれも消えない
    const many = Array.from({ length: 6 }, (_, i) => i);
    await Promise.all(many.flatMap((i) => [ok(fresh, "comments", "reply", "b2", `手元 ${i}`), send({ id: `m${i}`, anchor: "first/start", text: `同時 ${i}` })]));
    const { notes } = await state();
    assert.equal(notes.filter((n) => n.text.startsWith("同時")).length, many.length);
    assert.equal(notes.find((n) => n.id === "b2").replies.filter((r) => r.text.startsWith("手元")).length, many.length);
    assert.ok(!readdirSync(fresh).some((file) => /\.(lock|tmp)$/.test(file)));
    assert.equal((await state()).version, version, "コメントだけでは開き直さない");
    writeFileSync(join(fresh, "tokens/more.css"), "");
    assert.notEqual((await state()).version, version);
    rmSync(join(fresh, "tokens/more.css"));
    renameSync(join(fresh, "screens/first"), join(fresh, "screens/second"));
    assert.notEqual((await state()).version, version, "フォルダの名前だけが変わっても開き直す");
    renameSync(join(fresh, "screens/second"), join(fresh, "screens/first"));
  } finally { server.kill(); }

  // 文の中の </script> や $& で HTML が壊れない
  writeFileSync(join(fresh, "screens/first/requirements.md"), "# 変な名前 $& </script>\n\n困る\n\n- first: 押せる\n");
  assert.ok((await built(fresh)).includes("変な名前 $& \\u003c/script>"));

  // 題は最初の # で、前に文があってもよい。長い ``` の中の ``` や項目は、コードのまま。Object が持つ名前も項目にできる
  writeFileSync(join(fresh, "screens/first/requirements.md"), "前置き\n\n````\n# 違う\n```\n- inner: 違う\n```\n````\n\n# 本当の題\n\n- first: 押せる\n- constructor: 作れる\n");
  const [told] = [...(await built(fresh)).matchAll(/protoDocs\((\{.*\})\)/g)].map(([, one]) => JSON.parse(one));
  assert.equal(told.docs[0].title, "本当の題");
  assert.deepEqual(told.items, { first: "押せる", constructor: "作れる" });
  assert.match(told.docs[0].body[1], /^<pre># 違う\n```\n- inner: 違う\n```<\/pre>$/);
  assert.doesNotMatch(await built(fresh), /appears twice/);
  writeFileSync(join(fresh, "screens/first/requirements.md"), "# 変な名前 $& </script>\n\n困る\n\n- first: 押せる\n");

  // 要素に書いた data-doc は出ないので、書く所を知らせる
  const written = text(join(fresh, "screens/first/screen.js"));
  writeFileSync(join(fresh, "screens/first/screen.js"), written.replace('id="press"', 'id="press" data-doc="何度でも押せる"'));
  assert.match(await built(fresh), /screens\/first\/screen\.js: line 7: data-doc is not shown\. Write it in flow\.js/);
  writeFileSync(join(fresh, "screens/first/screen.js"), written);
  assert.doesNotMatch(await built(fresh), /data-doc is not shown\. Write/);

  // 置き場の外を指すリンクは、HTML に入れずに知らせる
  mkdirSync(join(fresh, "images"), { recursive: true });
  writeFileSync(join(work, "secret.md"), "ひみつ");
  const links = [["secret.md", "screens/first/link.md"], ["logo.svg", "images/link.svg"]];
  for (const [from, to] of links) symlinkSync(join(work, from), join(fresh, to));
  const linked = await built(fresh);
  assert.doesNotMatch(linked, /ひみつ|"link\.svg":"data:/);
  for (const [, to] of links) { assert.ok(linked.includes(`${to}: not read (a link to outside the folder)`)); rmSync(join(fresh, to)); }

  // ほかの Markdown はタブになり、書いた HTML はそのまま動かない
  writeFileSync(join(fresh, "screens/first/notes.md"), '# 調べたこと\n\n**太字** と <img src=x onerror="alert(1)"> と [外](https://example.com/a) と [悪](javascript:alert)\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n- 一\n  続き\n- 二\n');
  // ファイルの並びに出すのは、読んだファイルだけ
  writeFileSync(join(fresh, "memo.txt"), "見せない");
  const page = await built(fresh);
  const docs = JSON.parse(page.match(/protoDocs\((\{.*\})\)/)[1]);
  assert.equal(docs.docs[0].title, "調べたこと");
  assert.equal(docs.docs[0].body.join(""), '<p><b>太字</b> と &#60;img src=x onerror=&#34;alert(1)&#34;&#62; と <a href="https://example.com/a" target="_blank" rel="noopener">外</a> と [悪](javascript:alert)</p><table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table><ul><li>一続き</li><li>二</li></ul>');
  // 拡張子だけで拾い、ファイル名の順に並ぶ。名前の付いた項目は、どの文書のどこにあっても拾う
  assert.deepEqual(docs.docs.map((d) => d.name), ["notes.md", "requirements.md"]);
  assert.deepEqual(docs.items, { first: "押せる" });
  const files = JSON.parse(page.match(/window\.protoFiles = (\{.*\});/)[1]);
  assert.deepEqual(Object.keys(files).sort(), ["proto.js", "screens/first/flow.js", "screens/first/notes.md", "screens/first/requirements.md", "screens/first/screen.js", "tokens/colors.css"]);

  const probe = await run(fresh, "diagnostics");
  if (/Chrome or Chromium not found/.test(probe.out)) {
    console.log("Chrome が無いので、ブラウザを使う確認は飛ばします");
  } else {
    let copies = 0;
    const sample = () => { const dir = join(work, `sample-${(copies += 1)}`); cpSync(join(SKILL, "assets/sample"), dir, { recursive: true }); return dir; };
    const edit = (dir, file, from, to) => {
      const path = join(dir, file);
      assert.ok(text(path).includes(from), `${file} に ${from} が無い`);
      writeFileSync(path, text(path).replace(from, () => to));
    };
    /** 見本を1か所変えると、diagnostics が知らせる */
    const caught = (file, from, to, expected) => async () => {
      const dir = sample();
      edit(dir, file, from, to);
      const { status, out } = await run(dir, "diagnostics");
      assert.equal(status, 1, `${to} を見逃した`);
      assert.match(out, expected);
    };
    /** 置き場を viewer で開き、app を使うコードをページの中で走らせる */
    const viewed = async (dir, work) => {
      const { browse } = await import(pathToFileURL(join(SKILL, "src/cli/chrome.ts")).href);
      await browse(await built(dir), ({ send }) => work(async (code) => {
        const { result, exceptionDetails } = await send("Runtime.evaluate", { expression: `(async () => { await protoKit; const app = document.querySelector("proto-app"); ${code} })()`, awaitPromise: true, returnByValue: true });
        assert.equal(exceptionDetails, undefined, exceptionDetails?.exception?.description);
        return result.value;
      }, send));
    };
    const [flow, screen, requirements] = ["flow.js", "screen.js", "requirements.md"].map((file) => `screens/strike/${file}`);
    const still = sample();
    const shot = async (...args) => { const file = join(work, `shot-${(copies += 1)}.png`); await ok(still, "render", ...args, "-o", file); const png = readFileSync(file); return [png.readUInt32BE(16), png.readUInt32BE(20)]; };

    await together([
      async () => {
        assert.match(await ok(fresh, "diagnostics"), /No problems/);
        // 配列の中を書き換えると、値は合っていても Lit は描き直さない
        for (const [file, from, to] of [["flow.js", "pressed: false", "pressed: []"], ["flow.js", "pressed: true", "pressed: [1]"], ["screen.js", "this.pressed = true", "this.pressed.push(1)"], ["screen.js", "this.pressed ?", "this.pressed.length ?"]]) edit(fresh, `screens/first/${file}`, from, to);
        assert.match((await run(fresh, "diagnostics")).out, /"pressed": the state matches but the screen did not change/);
      },
      async () => assert.match(await ok(still, "diagnostics"), /No problems/),
      async () => assert.deepEqual(await shot("strike/struck?undo=B", "--scale", "2"), [780, 1560]),
      async () => assert.deepEqual(await shot("strike/struck", "--context", "breakpoint=tablet"), [768, 1024]),
      async () => assert.ok((await shot("strike/struck?theme=dark #restore"))[0] < 200, "要素だけを撮る"),
      async () => assert.ok((await shot("strike/struck #page>>>h1"))[1] < 120, "部品の中の要素だけを撮る"),
      async () => assert.ok((await shot("strike"))[0] > 1000, "流れの図を撮る"),
      // 日本語のフォントが無い環境では漢字が同じ形になるので、英字の名前で比べる
      async () => {
        const pictured = async (title) => {
          const [dir, file] = [sample(), join(work, `titled-${title}.png`)];
          edit(dir, "proto.js", "買い物リスト", title);
          await ok(dir, "render", "strike", "-o", file);
          return readFileSync(file);
        };
        assert.ok((await pictured("one")).equals(await pictured("two")), "流れの図に、アプリの名前が出る一覧を写さない");
      },
      // 左の一覧は全部閉じて始まり、図で選んだ画面の場所は、閉じた行で示す。開いた行は、読み込み直しても開いている
      async () => {
        await viewed(sample(), async (ask, send) => {
          const [open, lit] = ['[...document.querySelectorAll(".list .mark[aria-expanded=true]")].map((mark) => mark.ariaLabel)', '[...document.querySelectorAll(".list .on")].filter((row) => row.checkVisibility()).map((row) => row.innerText.trim())'];
          await ask("await app.board.drawn()");
          assert.ok(await ask('return document.querySelectorAll(".list .mark[aria-expanded=false]").length') > 2);
          assert.deepEqual(await ask(`return ${open}`), []);
          assert.deepEqual(await ask(`app.board.choose(app.board.frames[0].key); await app.updateComplete; return ${lit}`), ["電波が無くても足せる"]);
          assert.deepEqual(await ask(`document.querySelector(".list .mark").click(); await app.updateComplete; return ${lit}`), ["はじめて足す"]);
          await ask("window.before = true");
          await send("Page.reload");
          for (let n = 0; n < 200 && !(await send("Runtime.evaluate", { expression: "!window.before && Boolean(window.protoKit)" })).result.value; n += 1) await new Promise((done) => setTimeout(done, 25));
          assert.deepEqual(await ask(`return ${open}`), ["Flows: 電波が無くても足せる"]);
        });
      },
      // 説明は書いた画面にだけ、要件は機能の中で最初に見える画面にだけ出す
      async () => {
        const dir = sample();
        edit(dir, "screens/offline/flow.js", 'as: "ごみ袋と打ったところ",', 'as: "ごみ袋と打ったところ", doc: { ":host": "地下の売り場", "#draft": "電波が無くても打てる" },');
        await viewed(dir, async (ask) => {
          const beside = (query) => ask(`location.hash = "#${query}"; await app.route(); await app.board.drawn(); return app.board.frames.map(({ place, side }) => [place, ...[...side.querySelectorAll(".note")].map((note) => note.textContent)]).filter((told) => told.length > 1)`);
          assert.deepEqual(await beside("offline"), [
            ["offline/start", "1つ足すのに、押すのは2回と文字だけ", "片手の親指が届く右下に、いつも出す"],
            ["offline/adding", "閉じても、書きかけは残す"],
            ["offline/nosignal", "地下の売り場", "電波が無くても打てる"],
            ["offline/waiting", "まだ家族に届いていないことが分かる", "ボタンは、待てない人のため", "電波が無くても、書いた物は消えない"],
            ["offline/delivered", "電波が戻ったら、何もしなくても届く"],
          ]);
          // どの案を選んでも、その案の画面で見える要件は1回ずつ出る
          const back = "押し間違えても、その場で戻せる";
          for (const [undo, toast] of [["A", 1], ["B", 0], ["C", 0]]) {
            const told = (await beside(`strike?undo=${undo}`)).flatMap(([, ...notes]) => notes);
            assert.equal(new Set(told).size, told.length, `undo=${undo} で、同じ文が2回出た`);
            assert.ok(told.includes(back));
            assert.equal(told.filter((one) => one.startsWith("4秒で消える")).length, toast);
          }
          // 1枚だけ開いた時は、その画面の要件を全部出す。操作して次の画面になれば、その画面の説明に替わる
          const until = (text) => ask(`const notes = () => [...document.querySelectorAll("figure .note")].map((note) => note.textContent); for (let n = 0; n < 200 && !notes().includes(${JSON.stringify(text)}); n += 1) await new Promise((done) => setTimeout(done, 25)); return notes()`);
          await ask('location.hash = "#offline/nosignal"; await app.route()');
          assert.deepEqual((await until("電波が無くても打てる")).sort(), ["1つ足すのに、押すのは2回と文字だけ", "電波が無くても打てる"].sort());
          await ask('document.querySelector("figure screen-offline").shadowRoot.querySelector("#save").click()');
          const after = await until("ボタンは、待てない人のため");
          assert.ok(after.includes("ボタンは、待てない人のため") && !after.includes("電波が無くても打てる"), after.join());
        });
      },
      // 案の何枚目かも指せる
      async () => assert.deepEqual(await shot("strike/struck/2?undo=C"), [390, 780]),
      // 名前の無い要素は、上から数えた宛先で指せる
      async () => assert.ok((await shot("strike/struck?undo=C :host>:nth-child(1)>:nth-child(2)"))[1] < 200, "数えた先の要素だけを撮る"),
      // 画面全体と、要素に付いた説明の宛先も、そのまま渡せる
      ...["strike/open :host", "strike/open :host::doc", "strike/open #牛乳::tap"].map((ref) => async () => { await shot(ref); }),
      ...[["strike/none"], ["none"], ["strike", "--context", "theme=none"], ["strike", "--context", "undo=D"], ["offline", "--context", "undo=B"]].map((args) => async () => assert.equal((await run(still, "render", ...args)).status, 1)),

      // 要件と画面のずれを知らせる
      caught(requirements, "- tidy:", "- neat:", /no screen has an element for "neat: 消した物をまとめて片付けられる"[^]*data-meets "tidy" is not an item in any \.md/),
      caught(requirements, "- tap: ", "- left: ", /item "left:" appears twice in screens\/strike\//),
      async () => {
        const dir = sample();
        writeFileSync(join(dir, "screens/strike/screen.css"), ".a {}");
        assert.match((await run(dir, "diagnostics")).out, /screens\/strike\/screen\.css: not read/);
      },

      // 書いた操作を本当に行い、書いた state と比べる
      caught(flow, 'click: "#restore"', 'click: "#none"', /"restored": the action failed: #none does not exist/),
      caught(flow, "wait: 4000", "wait: 3000", /"struck\/2": the action failed: nothing is waiting 3000 ms/),
      caught(flow, '{ state: { last: "卵", done: ["卵"] } }', '{ state: { last: "卵", done: ["牛乳"] } }', /"struck" \(undo=B\): the state in flow\.js differs from the result: done is \["牛乳"\] in flow\.js but \["卵"\] in the result/),
      caught(screen, ".back {", "#page::before { content: ''; position: absolute; inset: 0; z-index: 9; } .back {", /is covered by/),
      caught(screen, "last: {}, ", "", /state "last" is not in static properties/),

      // 押す所の真ん中が絵でも押せる。欄の中身だけの違いも、案の違いとして見つける
      async () => {
        const dir = sample();
        edit(dir, screen, ">買った物を片付ける</button>", '><svg width="200" height="40"><rect width="200" height="40"/></svg></button>');
        assert.match(await ok(dir, "diagnostics"), /No problems/);
      },
      async () => {
        const dir = join(work, "fields");
        await ok(work, "create", "app", dir);
        mkdirSync(join(dir, "screens/f"), { recursive: true });
        writeFileSync(join(dir, "screens/f/screen.js"), 'customElements.define("screen-f", class extends LitElement { static properties = { v: {} }; render() { return html`<input .value=${this.v === "A" ? "あ" : "い"}>`; } });');
        const nodes = (more) => `flow({ title: "f", choices: { v: { A: "a", B: "b" } }, nodes: { open: { as: "開く", state: {} }${more} } });`;
        writeFileSync(join(dir, "screens/f/flow.js"), nodes(""));
        assert.match(await ok(dir, "diagnostics"), /No problems/);
        // 複数選べる欄は、2つ目からの違いも見る
        writeFileSync(join(dir, "screens/f/screen.js"), 'customElements.define("screen-f", class extends LitElement { static properties = { v: {} }; render() { return html`<select multiple>${["あ", "い", "う"].map((o) => html`<option .selected=${o === "あ" || o === (this.v === "A" ? "い" : "う")}>${o}</option>`)}</select>`; } });');
        assert.match(await ok(dir, "diagnostics"), /No problems/);
        // 画面が有るか無いかだけの違いは、選ぶ所が無いので知らせる
        writeFileSync(join(dir, "screens/f/screen.js"), 'customElements.define("screen-f", class extends LitElement { static properties = { v: {} }; render() { return html`<p>同じ</p>`; } });');
        writeFileSync(join(dir, "screens/f/flow.js"), nodes(', next: { from: "open", as: "次", "v=A": null }'));
        assert.match((await run(dir, "diagnostics")).out, /choice "v" only adds or removes screens/);
      },
      // どこにも無い変数の名前を、行と近い名前を添えて知らせる
      caught("components/item-row.js", "var(--quiet)", "var(--quiett)", /components\/item-row\.js: line \d+: --quiett is not defined\. Did you mean --quiet\?/),
      // 無くてよいと書いた物・コードで決める物・コメントは知らせない。ほかの機能だけで決めた名前は、無い物として知らせる
      async () => {
        const dir = sample();
        writeFileSync(join(dir, "components/extra.css"), "/* var(--gone) */\n.x { color: var(--maybe, red); --tone: var(--by-code); top: var(--step-2); left: var(--tone); right: var(--held); bottom: var(--inline); }\n");
        writeFileSync(join(dir, "components/extra.js"), 'const paint = (n) => { n.style.setProperty("--by-code", "red"); n.style.cssText = `--step-${1 + 1}: 2px`; const held = "--held"; n.style.setProperty(held, "1px"); return html`<p style="--inline: 1px"></p>`; };');
        assert.match(await ok(dir, "diagnostics"), /No problems/);
        writeFileSync(join(dir, "components/extra.css"), "\n.x { color: var(--only-strike); }\n");
        edit(dir, screen, "static styles = css`", "static styles = css`:host { --only-strike: red; }");
        assert.match((await run(dir, "diagnostics")).out, /components\/extra\.css: line 2: --only-strike is not defined$/m);
      },
      // コメントの中と class の名前は、決めている所にも使っている所にも数えない。文字の中の /* や // は、コメントではない
      async () => {
        const dir = sample();
        writeFileSync(join(dir, "components/extra.css"), '/* --ghost: red; */\n.a { color: var(--ghost); content: "/*"; top: var(--late); }\n/* var(--no) */\n.b--wide:hover { color: var(--wide); }\n.c[data-kind="--kind: x"] { color: var(--kind); }\n.d[data-kind="x; --semi: x"] { color: var(--semi); }\n');
        writeFileSync(join(dir, "components/extra.js"), [
          "// var(--no) --late: 1px",
          "/* var(--no) --late: 1px */",
          'const kinds = "image/*", from = "https://example.com"; const real = css`:host { top: var(--real); }`;',
          "const inner = css`/* var(--no) --late: 1px */ p { left: var(--inner); }`; const page = html`<!-- var(--no) --><p class=b--${1}>don't</p>`;",
          "const picky = css`.e[data-kind=\"--first: x\"] { top: var(--first); } .f[data-kind='x; --second: x'] { top: var(--second); }`;",
        ].join("\n"));
        const { out } = await run(dir, "diagnostics");
        const found = [...out.matchAll(/^components\/(extra\.\w+): line (\d+): (--[\w-]+) is not defined/gm)].map((m) => m.slice(1).join(" "));
        assert.deepEqual(found, ["extra.css 2 --ghost", "extra.css 2 --late", "extra.css 4 --wide", "extra.css 5 --kind", "extra.css 6 --semi", "extra.js 3 --real", "extra.js 4 --inner", "extra.js 5 --first", "extra.js 5 --second"]);
      },
      // 外と通信しようとしたら知らせる
      caught(screen, "render() {", 'connectedCallback() { super.connectedCallback(); fetch("https://example.com/").catch(() => {}); }\n  render() {', /Content Security Policy|example\.com/),

      // flow.js の書き間違いを知らせる
      caught(flow, 'as: "一覧を開く",', "", /"open" has no heading \(as\)/),
      caught(flow, 'from: "struck",', 'from: "nowhere",', /from "nowhere" is not an earlier screen/),
      caught(flow, 'from: "struck", click: "#clear",', 'from: "struck",', /"tidy" is on a pressable element, but nothing in flow\.js presses it/),
      caught(flow, "wait: 4000", "waits: 4000", /waits is not allowed/),
      ...["#none", "#restore", "#1つ目"].map((name) => caught(flow, "{ wait: 4000,", `{ doc: { "${name}": "無い物" }, wait: 4000,`, new RegExp(`"struck/2": doc is about ${name}, which is not on this screen`))),
      // どれかの条件で見える物には、説明を書ける
      async () => {
        const dir = sample();
        edit(dir, screen, "<list-page", '<p id="wide">広い時だけ</p><p id="both">暗くて広い時だけ</p><list-page');
        edit(dir, screen, "static styles = css`", 'static styles = css`#wide, #both { display: none; } @container (min-width: 1000px) { #wide, :host([data-theme="dark"]) #both { display: block; } }');
        edit(dir, flow, '":host": ', '"#wide": "広い画面にだけ出す", "#both": "暗くて広い画面にだけ出す", ":host": ');
        assert.match(await ok(dir, "diagnostics"), /No problems/);
      },
      caught("screens/offline/screen.js", "render() {", "render( {", /offline\/screen\.js/),
    ]);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
NODE
echo "ok: proto"
