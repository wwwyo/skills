#!/usr/bin/env node
// プロトタイプの置き場を作り、流れを確かめ、画面を撮る。依存は Node 22 以上と、手元の Chrome か Chromium だけ。
import { spawn } from "node:child_process";
import { accessSync, appendFileSync, constants, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const HELP = `使い方: prototype.mjs <command> [options]

  init [dir]          置き場を作る（既定 design）
                        --title <アプリの名前>  --size <幅x高さ>（既定 390x780）
  add <id>            機能を screens/<id>/ に足す（1フォルダ = 1ページ）
                        --title <機能の名前>
  tree [id]           文書の項目と、画面の ref を出す
                        --json
  brief <id>          決まった案だけの、実装と評価に要ることを1つの文にする
  diagnostics         flow に書いた操作を条件を替えながら行い、書いた state になるかなどを見る。問題があれば exit 1
  render <ref>        PNG を撮る
                        -o, --output <file>  --context <条件か案>=<値>（何度でも）  --scale <倍率>（既定 1）
  build               1つの HTML にする
                        -o, --output <file>（既定 .build/index.html）

  ref は、流れの図なら strike、画面なら strike/struck、別の案の画面なら strike/struck?undo=B。
  要素だけなら後ろに selector を足す: 'strike/struck #restore'（コメントの宛先と同じ形）

  init 以外は、今いる dir か、その下の design を置き場として使う。ほかなら --dir <dir>。
  Chrome が見つからない時は CHROME_PATH に実行ファイルを渡す。`;

const ASSETS = join(dirname(fileURLToPath(import.meta.url)), "../assets");
const fail = (message) => { throw Object.assign(new Error(message), { plain: true }); };

const { values: opt, positionals: [command, target] } = (() => {
  try {
    return parseArgs({ allowPositionals: true, options: {
      dir: { type: "string" }, title: { type: "string" }, size: { type: "string", default: "390x780" },
      output: { type: "string", short: "o" }, context: { type: "string", multiple: true, default: [] }, scale: { type: "string", default: "1" },
      json: { type: "boolean" }, help: { type: "boolean", short: "h" },
    } });
  } catch (error) { console.error(error.message); process.exit(2); }
})();

const PROJECT_JS = (title, [w, h]) => `// アプリの名前・画面の大きさ・条件
window.APP = {
  title: ${JSON.stringify(title)},
  size: [${w}, ${h}],

  // 画面ごとに切り替えられる条件。先頭がふだんの姿。選んだ名前は :host([data-theme="dark"]) のように CSS からも見える
  conditions: {
    theme: { light: { title: "ライト" }, dark: { title: "ダーク" } },
  },
};
`;
const TOKENS_CSS = `/* アプリの token の CSS をそのまま写す（:root は :host に直す） */
:host { color-scheme: light; --ground: #fff; --ink: #1a1a1a; background: var(--ground); color: var(--ink); font: 16px/1.6 system-ui, sans-serif; }
:host([data-theme="dark"]) { color-scheme: dark; --ground: #161616; --ink: #f2f2f2; }
`;
const REQUIREMENTS_MD = `# 要件

TODO: 誰がどんな時に困っているか

- first: TODO はい・いいえで答えられる1文
`;
const FLOW_JS = (title) => `flow({
  title: ${JSON.stringify(title)},
  nodes: {
    open: { as: "画面を開く", state: { pressed: false } },
    pressed: { from: "open", click: "#press", as: "「押す」を押す", state: { pressed: true } },
  },
});
`;
const SCREEN_JS = (id) => `customElements.define("screen-${id}", class extends LitElement {
  static properties = { pressed: {} };

  render() {
    return html\`
      <main>
        <button id="press" data-meets="first" @click=\${() => { this.pressed = true; }}>\${this.pressed ? "押した" : "押す"}</button>
      </main>\`;
  }

  static styles = css\`
    main { padding: 24px; }
  \`;
});
`;

const place = () => {
  const dir = [opt.dir ?? ".", ...(opt.dir ? [] : ["design"])].map((d) => resolve(d)).find((d) => existsSync(join(d, "prototype.js")));
  return dir ?? fail(`${resolve(opt.dir ?? ".")} にプロトタイプの置き場（prototype.js）がありません。先に init を実行してください`);
};
const read = (file) => (existsSync(file) ? readFileSync(file, "utf8") : "");

// ---- Markdown をパネルに出す HTML にする。扱うのは、見出し・段落・箇条書き・表・引用・コード・太字・リンク
// 「- tap: 文」のように頭に名前を付けた項目は、画面の要素から data-meets="tap" で指せる
const ITEM = /^([a-z][\w-]*):\s+(.+)$/;
const markdown = (text) => {
  const inline = (v) => v.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
    .replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/\[([^\]]+)\]\((https?:[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  // 行の端が日本語なら、つなぐ時に空白を入れない
  const join = (lines) => lines.map((l) => l.trim()).reduce((a, b) => a + (/[\x21-\x7e]$/.test(a) && /^[\x21-\x7e]/.test(b) ? " " : "") + b, "");
  const cells = (line) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => inline(c.trim()));
  const KINDS = [
    ["code", /^```/], ["heading", /^#{1,6}\s/], ["table", /^\s*\|/], ["quote", /^>/], ["ol", /^\d+[.)]\s/], ["ul", /^[-*]\s/],
  ];
  const lines = text.split(/\r?\n/);
  const out = [];
  while (lines.length) {
    const line = lines[0];
    if (!line.trim()) { lines.shift(); continue; }
    const kind = KINDS.find(([, test]) => test.test(line))?.[0] ?? "p";
    const take = (more) => { const got = [lines.shift()]; while (lines.length && more(lines[0])) got.push(lines.shift()); return got; };
    const same = (l) => l.trim() && (KINDS.find(([, test]) => test.test(l))?.[0] ?? "p") === kind;
    if (kind === "code") {
      const body = take((l) => !/^```/.test(l)).slice(1);
      lines.shift();
      out.push(`<pre>${body.join("\n").replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)}</pre>`);
    } else if (kind === "heading") {
      out.push(`<h3>${inline(lines.shift().replace(/^#+\s+/, "").trim())}</h3>`);
    } else if (kind === "table") {
      const [head, ...rows] = take(same).filter((l) => !/^[\s|:-]+$/.test(l)).map(cells);
      out.push(`<table><tr>${head.map((c) => `<th>${c}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`);
    } else if (kind === "quote") {
      out.push(`<blockquote>${inline(join(take(same).map((l) => l.replace(/^>\s?/, ""))))}</blockquote>`);
    } else if (kind === "p") {
      out.push(`<p>${inline(join(take(same)))}</p>`);
    } else {
      const mark = KINDS.find(([name]) => name === kind)[1];
      const items = [];
      for (const l of take((l) => same(l) || /^\s+\S/.test(l))) mark.test(l) ? items.push([l.replace(mark, "")]) : items.at(-1).push(l.replace(/^\s+([-*]|\d+[.)])\s/, "・"));
      out.push(`<${kind}>${items.map((i) => {
        const [, id, body] = join(i).match(ITEM) ?? [, "", join(i)];
        return `<li${id ? ` data-item="${id}"` : ""}>${inline(body)}</li>`;
      }).join("")}</${kind}>`);
    }
  }
  return out;
};

// ---- 置き場と土台を1つの HTML にする。tokens・components・screens の順に読み、screens/ の1フォルダが1ページになる
const TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml" };
const bundle = (dir) => {
  const problems = [];
  const json = (value) => JSON.stringify(value).replace(/</g, "\\u003c");
  const script = (code, name) => `<script>${code.replace(/<\/script/gi, "<\\/script")}\n//# sourceURL=${name}</script>`;
  const list = (path) => (existsSync(join(dir, path)) ? readdirSync(join(dir, path), { withFileTypes: true }).filter((d) => !/^[._]/.test(d.name)).sort((a, b) => (a.name < b.name ? -1 : 1)) : []);
  const files = (path, ext) => list(path).filter((d) => d.isFile() && d.name.endsWith(ext)).map((d) => `${path}/${d.name}`);
  const images = Object.fromEntries(list("images").flatMap(({ name: file }) => {
    const type = TYPES[file.split(".").at(-1).toLowerCase()];
    return type ? [[file, `data:${type};base64,${readFileSync(join(dir, "images", file)).toString("base64")}`]] : [];
  }));
  const pages = list("screens").filter((d) => d.isDirectory()).map((d) => d.name);
  const scripts = pages.flatMap((id) => {
    const at = (file) => `screens/${id}/${file}`;
    const names = list(`screens/${id}`).map((d) => d.name).filter((name) => !["screen.js", "flow.js"].includes(name));
    problems.push(...names.filter((name) => !name.endsWith(".md")).map((name) => `${at(name)}: 読まれません（置けるのは screen.js・flow.js・*.md。見た目は screen.js の static styles に書く）`));
    const items = {};
    const docs = names.filter((name) => name.endsWith(".md")).map((name) => {
      const text = read(join(dir, at(name)));
      text.split("\n").forEach((line, i) => { if (line.includes("TODO")) problems.push(`${at(name)}: ${i + 1}行目: TODO が残っています`); });
      const [, title, rest] = text.match(/^\s*#\s+(.+?)[ \t]*(?:\r?\n([^]*))?$/) ?? [, "", text];
      const body = markdown(rest ?? "");
      for (const [, item, words] of body.join("").matchAll(/<li data-item="([^"]+)">(.*?)<\/li>/g)) {
        if (items[item]) problems.push(`${at(name)}: 「${item}:」という項目が、screens/${id}/ に2つあります`);
        items[item] = words.replace(/<[^>]+>/g, "").replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code));
      }
      return { name, title: title || name.replace(/\.md$/, ""), headed: Boolean(title), body };
    });
    return [
      script(`prototypeDocs(${json({ id, items, docs })})`, `screens/${id}/*.md`),
      ...["flow.js", "screen.js"].map((file) => script(`{${read(join(dir, at(file)))}\n}`, at(file))),
    ];
  });
  // ファイルの並びから中身を開けるように、読んだファイルだけを添える
  const used = ["prototype.js", ...["tokens", "components"].flatMap((path) => files(path, ".css")), ...files("components", ".js"),
    ...pages.flatMap((id) => list(`screens/${id}`).filter((d) => /^(screen\.js|flow\.js|.+\.md)$/.test(d.name)).map((d) => `screens/${id}/${d.name}`))];
  const sources = { ...Object.fromEntries(used.map((file) => [file, read(join(dir, file))])), ...Object.fromEntries(Object.keys(images).map((file) => [`images/${file}`, null])) };
  const kit = (file) => read(join(ASSETS, "kit", file));
  const css = (path) => files(path, ".css").map((file) => read(join(dir, file))).join("\n");
  return kit("index.html").replace("/* kit.css */", () => kit("kit.css")).replace("<!-- scripts -->", () => [
    script(`window.prototypeProblems = ${json(problems)}; window.prototypeCss = ${json({ tokens: css("tokens"), shared: css("components") })}; window.prototypeImages = ${json(images)}; window.prototypeFiles = ${json(sources)};`, "prototype.mjs"),
    script(kit("lit.js"), "lit.js"),
    script(kit("kit.js"), "kit.js"),
    ...["prototype.js", ...files("components", ".js")].map((file) => script(read(join(dir, file)), file)),
    ...scripts,
  ].join("\n"));
};

const init = () => {
  const dir = resolve(target ?? opt.dir ?? "design");
  const size = opt.size.match(/^(\d+)x(\d+)$/)?.slice(1) ?? fail("--size は 390x780 のように書いてください");
  if (existsSync(join(dir, "prototype.js"))) fail(`${dir} はもうプロトタイプの置き場です`);
  mkdirSync(join(dir, "tokens"), { recursive: true });
  writeFileSync(join(dir, "prototype.js"), PROJECT_JS(opt.title ?? "プロトタイプ", size));
  if (!existsSync(join(dir, "tokens/colors.css"))) writeFileSync(join(dir, "tokens/colors.css"), TOKENS_CSS);
  if (!read(join(dir, ".gitignore")).split("\n").includes(".build/")) appendFileSync(join(dir, ".gitignore"), ".build/\n");
  console.log(`作りました: ${dir}\n次は: add <id> --title "<機能の名前>"`);
};

const add = () => {
  if (!/^[a-z][a-z0-9-]*$/.test(target ?? "")) fail("id は小文字の英数字とハイフンで書いてください");
  const dir = join(place(), "screens", target);
  if (existsSync(dir)) fail(`${dir} はもうあります`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "requirements.md"), REQUIREMENTS_MD);
  writeFileSync(join(dir, "flow.js"), FLOW_JS(opt.title ?? target));
  writeFileSync(join(dir, "screen.js"), SCREEN_JS(target));
  console.log(`足しました: ${dir}`);
};

const build = () => {
  const file = resolve(opt.output ?? join(place(), ".build/index.html"));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bundle(place()));
  console.log(file);
};

const findChrome = () => {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const usable = (path) => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } };
  const downloaded = [join(homedir(), "Library/Caches/ms-playwright"), join(homedir(), ".cache/ms-playwright")].flatMap((root) =>
    existsSync(root) ? readdirSync(root).filter((d) => d.startsWith("chromium-")).sort().reverse().flatMap((d) => [
      join(root, d, "chrome-linux64/chrome"), join(root, d, "chrome-linux/chrome"),
      ...["arm64", "x64"].map((cpu) => join(root, d, `chrome-mac-${cpu}/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`)),
    ]) : []);
  return [
    ...["Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser"].map((name) => `/Applications/${name}.app/Contents/MacOS/${name}`),
    ...(process.env.PATH ?? "").split(delimiter).flatMap((dir) => ["google-chrome", "google-chrome-stable", "chromium"].map((name) => join(dir, name))),
    ...downloaded,
  ].find(usable) ?? fail("Chrome か Chromium が見つかりません。CHROME_PATH に実行ファイルを渡してください");
};

// ページを開き、kit の口と CDP を渡して work を走らせる
const browse = async (work) => {
  const source = bundle(place());
  const program = findChrome();
  const profile = mkdtempSync(join(tmpdir(), "prototype-"));
  const chrome = spawn(program, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars",
    ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []), "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const gone = new Promise((done) => { chrome.once("exit", done); chrome.once("error", done); });
  let socket;
  try {
    writeFileSync(join(profile, "index.html"), source);
    const endpoint = await new Promise((done, stop) => {
      let said = "";
      const refuse = (why) => stop(Object.assign(new Error(`Chrome を始められません: ${why}`), { plain: true }));
      chrome.stderr.on("data", (chunk) => {
        said += chunk;
        const found = said.match(/DevTools listening on (ws:\S+)/);
        if (found) done(found[1]);
      });
      chrome.once("error", (error) => refuse(error.message));
      chrome.once("exit", () => refuse(said.trim().split("\n").at(-1)));
      setTimeout(() => refuse("30秒待っても返事がありません"), 30_000).unref();
    });
    socket = new WebSocket(endpoint);
    await new Promise((done, stop) => { socket.onopen = done; socket.onerror = () => stop(new Error("Chrome につながりません")); });
    const waiting = new Map();
    const errors = [];
    let count = 0;
    socket.onmessage = ({ data }) => {
      const { id, result, error, method, params } = JSON.parse(data);
      if (id) waiting.get(id)[error ? 1 : 0](error ? new Error(error.message) : result);
      else if (method === "Runtime.exceptionThrown") {
        const { exception, text, url = "", lineNumber } = params.exceptionDetails;
        const from = /\.js$/.test(url) ? `${url} ${lineNumber + 1}行目: ` : "";
        errors.push(from + (exception?.description ?? text).split("\n")[0]);
      }
      else if (method === "Log.entryAdded" && params.entry.level === "error") errors.push(`${params.entry.text} ${params.entry.url ?? ""}`.trim());
    };
    const send = (method, params = {}, sessionId) => new Promise((done, stop) => {
      waiting.set((count += 1), [done, stop]);
      socket.send(JSON.stringify({ id: count, method, params, sessionId }));
    });
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const page = (method, params) => send(method, params, sessionId);
    const kit = async (name, ...args) => {
      const { result, exceptionDetails } = await page("Runtime.evaluate", {
        expression: `window.prototypeKit.then((kit) => kit.${name}(${args.map((a) => JSON.stringify(a)).join()}))`, awaitPromise: true, returnByValue: true,
      });
      if (exceptionDetails) fail([(exceptionDetails.exception?.description ?? exceptionDetails.text).replace(/^Error: /, "").replace(/\n\s+at [^]*$/, ""), ...errors].join("\n"));
      return result.value;
    };
    await Promise.all(["Runtime.enable", "Log.enable", "Page.enable"].map((method) => page(method)));
    await page("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await page("Page.navigate", { url: pathToFileURL(join(profile, "index.html")).href });
    // navigate の返事のすぐ後は、まだ kit.js が読まれていないことがある
    for (let n = 0; !(await page("Runtime.evaluate", { expression: "Boolean(window.prototypeKit)" })).result.value; n += 1) {
      if (n > 200) fail("kit.js を読めません");
      await new Promise((done) => setTimeout(done, 25));
    }
    return await work({ kit, page, errors });
  } finally {
    socket?.close();
    chrome.kill();
    await gone;
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
};

const tree = () => browse(async ({ kit }) => {
  const { prototypes, ...app } = await kit("tree");
  const shown = target ? prototypes.filter((p) => p.id === target) : prototypes;
  if (target && !shown.length) fail(`screens/${target} はありません`);
  if (opt.json) return console.log(JSON.stringify({ ...app, prototypes: shown }, null, 2));
  console.log(`${app.title}\n条件: ${Object.entries(app.conditions).map(([axis, names]) => `${axis}=${names.join("|")}`).join("  ") || "なし"}`);
  for (const p of shown) {
    console.log(`\n${p.id}  ${p.title}`);
    for (const [id, text] of Object.entries(p.items)) console.log(`  ${id}: ${text}  → ${(p.screens.find((s) => s.proves.includes(id)) ?? p.screens.find((s) => s.meets.includes(id)))?.ref ?? "要素が無い"}`);
    for (const [id, options] of Object.entries(p.choices)) console.log(`  案 ${id}: ${Object.entries(options).map((one) => one.join(" ")).join("・")}${p.agreed[id] ? `（${p.agreed[id]} に決定）` : ""}`);
    for (const screen of p.screens) console.log(`  ${screen.ref}  ${screen.as}${screen.from ? `（${screen.from} から）` : ""}`);
  }
});

const brief = () => browse(async ({ kit }) => {
  if (!target) fail("id がありません。tree で一覧を見てください");
  const { title, choices, items, rules, flow } = await kit("brief", target);
  const at = `screens/${target}`;
  // 項目は確かめる手順と並べて出すので、文書からは除く
  const docs = readdirSync(join(place(), at)).filter((file) => file.endsWith(".md")).sort()
    .map((file) => read(join(place(), at, file)).split(/\r?\n/).filter((line) => !/^[-*]\s+[a-z][\w-]*:\s/.test(line)).join("\n").replace(/^(?=#+ )/gm, "##").replace(/\n{3,}/g, "\n\n").trim());
  const part = (heading, lines) => (lines.length ? `## ${heading}\n\n${lines.map((line) => `- ${line}`).join("\n")}` : "");
  console.log([`# ${title}`,
    `守るのは「要件」と「決まり」。「流れ」は、その通りに動く例で、品名や数は見本。ここに無い動き・余白・色は仮なので、製品の今の作りに合わせる。ここに無い場合分けは、決めて PR に書く。\n姿を見るには: node ${fileURLToPath(import.meta.url)} render ${target}/<画面> --dir ${place()} -o <file>.png`,
    part("決まった案", choices), part("要件と、確かめる手順", items), part("決まり", rules),
    `## 流れ\n\n[ ] は押せる物。+ と - は、前の画面から増えた物と消えた物。\n\n${flow.join("\n")}`, docs.length > 0 && "## 背景\n\n案を決める前に書いた文書。理由と使う場面を知るために読む。", ...docs].filter(Boolean).join("\n\n"));
});

const diagnostics = () => browse(async ({ kit, errors }) => {
  const found = new Set([...await kit("check"), ...errors]);
  for (const problem of found) console.log(problem);
  if (found.size) process.exitCode = 1;
  else console.log("問題はありません");
});

const render = () => browse(async ({ kit, page }) => {
  if (!target) fail("撮る ref がありません。tree で一覧を見てください");
  const { prototypes, ...app } = await kit("tree");
  const choices = prototypes.find((p) => p.id === target.split(/[/? ]/)[0])?.choices ?? {};
  const conditions = { ...app.conditions, ...Object.fromEntries(Object.entries(choices).map(([id, options]) => [id, Object.keys(options)])) };
  for (const pair of opt.context) {
    const [axis, name] = pair.split("=");
    if (!conditions[axis]?.includes(name)) fail(`--context ${pair} はありません。使えるのは ${Object.entries(conditions).map(([a, names]) => `${a}=${names.join("|")}`).join("  ")}`);
  }
  const scale = Number(opt.scale);
  if (!(scale > 0 && scale <= 4)) fail("--scale は 4 までの数で書いてください");
  const box = await kit("show", target, opt.context.join("&"));
  const [width, height] = [box.x + box.width, box.y + box.height].map(Math.ceil);
  await page("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await kit("settled");
  const { data } = await page("Page.captureScreenshot", { clip: { ...box, scale }, captureBeyondViewport: true });
  const file = resolve(opt.output ?? join(tmpdir(), `${[target, ...opt.context].join("-").replace(/[^\w=-]+/g, "-")}.png`));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(data, "base64"));
  console.log(file);
});

const commands = { init, add, tree, brief, diagnostics, render, build };
if (opt.help || !command) console.log(HELP);
else if (!commands[command]) { console.error(`「${command}」という command はありません\n\n${HELP}`); process.exitCode = 2; }
else try { await commands[command](); } catch (error) {
  console.error(error.plain ? error.message : error.stack);
  process.exitCode = 1;
}
