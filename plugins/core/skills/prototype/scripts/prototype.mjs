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
  tree [id]           要件・流れ・画面の ref を出す
                        --json
  diagnostics         条件を1つずつ替えながら全部の流れを辿り、問題を出す。あれば exit 1
  render <ref>        PNG を撮る
                        -o, --output <file>  --context <軸>=<値>（何度でも）  --scale <倍率>（既定 1）
  build               1つの HTML にする
                        -o, --output <file>（既定 .build/index.html）

  ref は、流れの図なら strike、画面なら strike/wrong/2、別案の画面なら strike/wrong/2/undo=B。
  要素だけなら後ろに selector を足す: 'strike/wrong/2 [data-do="undo"]'（コメントの宛先と同じ形）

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
const REQUIREMENTS_MD = (title) => `# ${title}

TODO: 誰がどんな時に困っているか

## 要件

- first: TODO はい・いいえで答えられる1文
`;
const SCREEN_JS = `prototype({
  view: (s) => html\`
    <main>
      <button data-do="press" data-meets="first">\${s.pressed ? "押した" : "押す"}</button>
    </main>\`,
  act: {
    press: (s) => { s.pressed = true; },
  },
  flows: [
    {
      id: "main", title: "TODO 流れの名前", as: "画面を開く",
      start: { pressed: false },
      steps: [{ do: "press", as: "「押す」を押す" }],
    },
  ],
});
`;

const place = () => {
  const dir = [opt.dir ?? ".", ...(opt.dir ? [] : ["design"])].map((d) => resolve(d)).find((d) => existsSync(join(d, "prototype.js")));
  return dir ?? fail(`${resolve(opt.dir ?? ".")} にプロトタイプの置き場（prototype.js）がありません。先に init を実行してください`);
};
const read = (file) => (existsSync(file) ? readFileSync(file, "utf8") : "");

// ---- requirements.md。見出しと箇条書きの形だけで決まる
const parseRequirements = (text) => {
  const docs = { title: "", why: "", requirements: {}, choices: [] };
  const problems = [];
  let section = "why";
  let last = null;
  const why = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const wrong = (message) => problems.push(`${i + 1}行目: ${message}`);
    if (line.includes("TODO")) wrong("TODO が残っています");
    const heading = line.match(/^(#{1,3})\s+(.*?)\s*$/);
    if (heading) {
      const [, { length: level }, name] = heading;
      last = null;
      if (level === 1) docs.title = name;
      else if (level === 2) section = { 要件: "requirements", 決める所: "choices" }[name] ?? "other";
      else if (section === "choices") {
        const [, id, title] = name.match(/^([\w-]+):\s*(.+)$/) ?? [];
        if (id) docs.choices.push({ id, title, options: {} });
        else wrong("「### <id>: <何を決めるか>」と書いてください");
      }
      return;
    }
    if (section === "why") return void why.push(line.trim());
    if (section === "other" || !line.trim()) return;
    if (/^\s/.test(line) && last) return last(line.trim());
    const [, id, body] = line.match(/^[-*]\s+([\w-]+):\s*(.+?)\s*$/) ?? [];
    if (!id) return wrong(section === "requirements" ? "「- <id>: <要件>」と書いてください" : "「- A: <案の名前>」と書いてください");
    if (section === "requirements") {
      if (docs.requirements[id]) wrong(`要件の id「${id}」が2つあります`);
      docs.requirements[id] = body;
      last = (more) => { docs.requirements[id] += more; };
    } else {
      const choice = docs.choices.at(-1);
      if (!choice) return wrong("案の前に「### <id>: <何を決めるか>」がありません");
      const option = (choice.options[id] = { title: body, note: "" });
      last = (more) => { option.note += more; };
    }
  });
  docs.why = why.filter(Boolean).join("");
  if (!docs.title) problems.push("「# <機能の名前>」がありません");
  if (!docs.why) problems.push("名前の下に、誰がどんな時に困っているかがありません");
  if (!Object.keys(docs.requirements).length) problems.push("「## 要件」に要件がありません");
  for (const c of docs.choices) if (Object.keys(c.options).length < 2) problems.push(`決める所「${c.title}」の案が2つ以上ありません`);
  return { docs, problems };
};

// ---- 置き場と土台を1つの HTML にする。tokens・components・blocks・screens の順に読み、screens/ の1フォルダが1ページになる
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
    const text = read(join(dir, at("requirements.md")));
    const { docs, problems: found } = parseRequirements(text);
    problems.push(...(text ? found : ["ありません"]).map((p) => `${at("requirements.md")}: ${p}`));
    return [
      script(`prototypeDocs(${json({ id, ...docs, title: docs.title || id, css: read(join(dir, at("screen.css"))) })})`, at("requirements.md")),
      script(`{${read(join(dir, at("screen.js")))}\n}`, at("screen.js")),
    ];
  });
  const kit = (file) => read(join(ASSETS, "kit", file));
  return kit("index.html").replace("/* kit.css */", () => kit("kit.css")).replace("<!-- scripts -->", () => [
    script(`window.prototypeProblems = ${json(problems)}; window.APP_CSS = ${json(["tokens", "components", "blocks"].flatMap((path) => files(path, ".css")).map((file) => read(join(dir, file))).join("\n"))}; window.prototypeImages = ${json(images)};`, "prototype.mjs"),
    script(kit("kit.js"), "kit.js"),
    ...["prototype.js", ...files("components", ".js"), ...files("blocks", ".js")].map((file) => script(read(join(dir, file)), file)),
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
  writeFileSync(join(dir, "requirements.md"), REQUIREMENTS_MD(opt.title ?? target));
  writeFileSync(join(dir, "screen.js"), SCREEN_JS);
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
    const screens = p.flows.flatMap((f) => f.screens);
    for (const [id, text] of Object.entries(p.requirements)) console.log(`  要件 ${id}: ${text}  → ${screens.find((s) => s.meets.includes(id))?.ref ?? "満たす要素が無い"}`);
    for (const [id, options] of Object.entries(p.choices)) console.log(`  決める所 ${id}: ${options.join("・")}`);
    for (const flow of p.flows) {
      console.log(`  流れ ${flow.id}: ${flow.title}${flow.from ? `（${flow.from} から）` : ""}`);
      for (const screen of flow.screens) console.log(`    ${screen.ref}  ${screen.as}`);
    }
  }
});

const diagnostics = () => browse(async ({ kit, errors }) => {
  const found = new Set([...await kit("check"), ...errors]);
  for (const problem of found) console.log(problem);
  if (found.size) process.exitCode = 1;
  else console.log("問題はありません");
});

const render = () => browse(async ({ kit, page }) => {
  if (!target) fail("撮る ref がありません。tree で一覧を見てください");
  const { conditions } = await kit("tree");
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

const commands = { init, add, tree, diagnostics, render, build };
if (opt.help || !command) console.log(HELP);
else if (!commands[command]) { console.error(`「${command}」という command はありません\n\n${HELP}`); process.exitCode = 2; }
else try { await commands[command](); } catch (error) {
  console.error(error.plain ? error.message : error.stack);
  process.exitCode = 1;
}
