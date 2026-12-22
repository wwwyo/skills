// プロトタイプの置き場を作り、流れを確かめ、画面を撮る。Node 22 以上か Bun と、手元の Chrome か Chromium で動く
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { SKILL, bundle, read } from "./bundle.ts";
import { browse } from "./chrome.ts";
import { Refusal, fail } from "./fail.ts";
import { finish, ignore, notesOf } from "./notes.ts";
import { serve } from "./serve.ts";
import { FLOW_JS, PROJECT_JS, REQUIREMENTS_MD, SCREEN_JS, TOKENS_CSS } from "./templates.ts";

const HELP = `使い方: proto.mjs <command> [options]

  man [topic]         書き方を引く。topic 無しで全体の作りと topic の一覧

  init [dir]          置き場を作る（既定 design）
                        --title <アプリの名前>  --size <幅x高さ>（既定 390x780）
  add <id>            機能を screens/<id>/ に足す（1フォルダ = 1ページ）
                        --title <機能の名前>

  tree [id]           文書の項目と、画面の ref を出す
                        --json
  diagnostics         flow に書いた操作を条件を替えながら行い、書いた state になるかなどを見る。問題があれば exit 1
  render <ref>        PNG を撮る
                        -o, --output <file>  --context <条件か案>=<値>（何度でも）  --scale <倍率>（既定 1）
  build               1つの HTML にする
                        -o, --output <file>（既定 .build/index.html）
  serve               手元で開く URL を出し、止めるまで動く。ファイルを直すと開いた画面も変わり、コメントは置き場に残る
                        --port <番号>（既定 4680。使われていれば空いている所）
  comments            まだ対応していないコメントを、id と宛先と文で出す
                        --json
  comments done <id>  対応済みにする（何個でも）
  brief <id>          決まった案だけの、作るのと確かめるのに要ることを1つの文にする

  ref は、流れの図なら strike、画面なら strike/struck、別の案の画面なら strike/struck?undo=B。
  要素だけなら後ろに selector を足す: 'strike/struck #restore'（コメントの宛先と同じ形）

  init 以外は、今いる dir か、その下の design を置き場として使う。ほかなら --dir <dir>。
  Chrome が見つからない時は CHROME_PATH に実行ファイルを渡す。`;

const { values: opt, positionals: [command, target, ...rest] } = (() => {
  try {
    return parseArgs({ allowPositionals: true, options: {
      dir: { type: "string" }, title: { type: "string" }, size: { type: "string", default: "390x780" },
      output: { type: "string", short: "o" }, context: { type: "string", multiple: true, default: [] }, scale: { type: "string", default: "1" }, port: { type: "string" },
      json: { type: "boolean" }, help: { type: "boolean", short: "h" },
    } });
  } catch (error) { console.error(error instanceof Error ? error.message : error); process.exit(2); }
})();

const place = () => [opt.dir ?? ".", ...(opt.dir ? [] : ["design"])].map((d) => resolve(d)).find((d) => existsSync(join(d, "proto.js")))
  ?? fail(`${resolve(opt.dir ?? ".")} にプロトタイプの置き場（proto.js）がありません。先に init を実行してください`);
const save = (file: string, body: string | Uint8Array) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, body);
  console.log(file);
};

const man = () => {
  const pages = join(SKILL, "man");
  const topics = readdirSync(pages).map((file) => file.replace(/\.md$/, "")).sort();
  const topic = target ?? "index";
  if (!topics.includes(topic)) fail(`man ${topic} はありません。あるのは ${topics.filter((t) => t !== "index").join("・")}`);
  console.log(readFileSync(join(pages, `${topic}.md`), "utf8").trim());
};
const init = () => {
  const dir = resolve(target ?? opt.dir ?? "design");
  const [, w, h] = opt.size.match(/^(\d+)x(\d+)$/) ?? fail("--size は 390x780 のように書いてください");
  if (existsSync(join(dir, "proto.js"))) fail(`${dir} はもうプロトタイプの置き場です`);
  mkdirSync(join(dir, "tokens"), { recursive: true });
  writeFileSync(join(dir, "proto.js"), PROJECT_JS(opt.title ?? "プロトタイプ", [Number(w), Number(h)]));
  if (!existsSync(join(dir, "tokens/colors.css"))) writeFileSync(join(dir, "tokens/colors.css"), TOKENS_CSS);
  ignore(dir, [".build/", ".comments.json"]);
  console.log(`作りました: ${dir}\n次は: add <id> --title "<機能の名前>"`);
};
const add = () => {
  const id = target ?? "";
  if (!/^[a-z][a-z0-9-]*$/.test(id)) fail("id は小文字の英数字とハイフンで書いてください");
  const dir = join(place(), "screens", id);
  if (existsSync(dir)) fail(`${dir} はもうあります`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "requirements.md"), REQUIREMENTS_MD);
  writeFileSync(join(dir, "flow.js"), FLOW_JS(opt.title ?? id));
  writeFileSync(join(dir, "screen.js"), SCREEN_JS(id));
  console.log(`足しました: ${dir}`);
};
const build = () => save(resolve(opt.output ?? join(place(), ".build/index.html")), bundle(place()));
const comments = () => {
  if (target === "done") return finish(place(), rest);
  if (target) fail(`comments ${target} はありません。使えるのは comments と comments done <id>`);
  const left = notesOf(place()).filter((n) => !n.done);
  if (opt.json) return console.log(JSON.stringify(left, null, 2));
  console.log(left.map((n) => `${n.id}  ${n.anchor}\n${n.text.replace(/^/gm, "  ")}`).join("\n\n") || "残っているコメントはありません");
};

const tree = () => browse(bundle(place()), async ({ kit }) => {
  const { features, ...app } = await kit("tree");
  const shown = target ? features.filter((p) => p.id === target) : features;
  if (target && !shown.length) fail(`screens/${target} はありません`);
  if (opt.json) return console.log(JSON.stringify({ ...app, features: shown }, null, 2));
  console.log(`${app.title}\n条件: ${Object.entries(app.conditions).map(([axis, names]) => `${axis}=${names.join("|")}`).join("  ") || "なし"}`);
  for (const p of shown) {
    console.log(`\n${p.id}  ${p.title}`);
    for (const [id, text] of Object.entries(p.items)) console.log(`  ${id}: ${text}  → ${(p.screens.find((s) => s.proves.includes(id)) ?? p.screens.find((s) => s.meets.includes(id)))?.ref ?? "要素が無い"}`);
    for (const [id, options] of Object.entries(p.choices)) console.log(`  案 ${id}: ${Object.entries(options).map((one) => one.join(" ")).join("・")}${p.agreed[id] ? `（${p.agreed[id]} に決定）` : ""}`);
    for (const screen of p.screens) console.log(`  ${screen.ref}  ${screen.as}${screen.from ? `（${screen.from} から）` : ""}`);
  }
});
const brief = () => browse(bundle(place()), async ({ kit }) => {
  if (!target) return fail("id がありません。tree で一覧を見てください");
  const { title, choices, items, rules, flow } = await kit("brief", target);
  const at = join(place(), "screens", target);
  // 項目は確かめる手順と並べて出すので、文書からは除く
  const docs = readdirSync(at).filter((file) => file.endsWith(".md")).sort()
    .map((file) => read(join(at, file)).split(/\r?\n/).filter((line) => !/^[-*]\s+[a-z][\w-]*:\s/.test(line)).join("\n").replace(/^(?=#+ )/gm, "##").replace(/\n{3,}/g, "\n\n").trim());
  const part = (heading: string, lines: string[]) => (lines.length ? `## ${heading}\n\n${lines.map((line) => `- ${line}`).join("\n")}` : "");
  console.log([`# ${title}`,
    `守るのは「要件」と「決まり」。「流れ」は、その通りに動く例で、品名や数は見本。ここに無い動き・余白・色は仮なので、製品の今の作りに合わせる。ここに無い場合分けに当たったら、何を決めたかを書き残す。\n姿を見るには: node ${fileURLToPath(import.meta.url)} render ${target}/<画面> --dir ${place()} -o <file>.png`,
    part("決まった案", choices), part("要件と、確かめる手順", items), part("決まり", rules),
    `## 流れ\n\n[ ] は押せる物。+ と - は、前の画面から増えた物と消えた物。\n\n${flow.join("\n")}`, ...(docs.length ? ["## 背景\n\n案を決める前に書いた文書。理由と使う場面を知るために読む。", ...docs] : [])].filter(Boolean).join("\n\n"));
});
const diagnostics = () => browse(bundle(place()), async ({ kit, errors }) => {
  const found = new Set([...await kit("check"), ...errors]);
  for (const problem of found) console.log(problem);
  if (found.size) process.exitCode = 1;
  else console.log("問題はありません");
});
const render = () => browse(bundle(place()), async ({ kit, send }) => {
  if (!target) return fail("撮る ref がありません。tree で一覧を見てください");
  const { features, ...app } = await kit("tree");
  const choices = features.find((p) => p.id === target.split(/[/? ]/)[0])?.choices ?? {};
  const conditions: Record<string, string[]> = { ...app.conditions, ...Object.fromEntries(Object.entries(choices).map(([id, options]) => [id, Object.keys(options)])) };
  for (const pair of opt.context) {
    const [axis = "", name = ""] = pair.split("=");
    if (!conditions[axis]?.includes(name)) fail(`--context ${pair} はありません。使えるのは ${Object.entries(conditions).map(([a, names]) => `${a}=${names.join("|")}`).join("  ")}`);
  }
  const scale = Number(opt.scale);
  if (!(scale > 0 && scale <= 4)) fail("--scale は 4 までの数で書いてください");
  const box = await kit("show", target, opt.context.join("&"));
  await send("Emulation.setDeviceMetricsOverride", { width: Math.ceil(box.x + box.width), height: Math.ceil(box.y + box.height), deviceScaleFactor: 1, mobile: false });
  await kit("settled");
  const { data } = await send("Page.captureScreenshot", { clip: { ...box, scale }, captureBeyondViewport: true }) as { data: string };
  save(resolve(opt.output ?? join(tmpdir(), `${[target, ...opt.context].join("-").replace(/[^\w=-]+/g, "-")}.png`)), Buffer.from(data, "base64"));
});

const commands: Record<string, () => void | Promise<void>> = { man, init, add, tree, brief, diagnostics, render, build, comments, serve: () => serve(place(), opt.port) };
const run = command === undefined ? undefined : commands[command];
if (opt.help || !command) console.log(HELP);
else if (!run) { console.error(`「${command}」という command はありません\n\n${HELP}`); process.exitCode = 2; }
else try { await run(); } catch (error) {
  console.error(error instanceof Refusal ? error.message : error);
  process.exitCode = 1;
}
