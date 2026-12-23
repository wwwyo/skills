// プロトタイプの置き場を作り、流れを確かめ、画面を撮る。Node 22 以上か Bun と、手元の Chrome か Chromium で動く
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { SKILL, TYPES, bundle, read, sealed } from "./bundle.ts";
import { browse } from "./chrome.ts";
import { Refusal, fail } from "./fail.ts";
import { finish, ignore, notesOf, reply } from "./notes.ts";
import { serve } from "./serve.ts";
import { FLOW_JS, PROJECT_JS, REQUIREMENTS_MD, SCREEN_JS, TOKENS_CSS } from "./templates.ts";

const HELP = `Usage: proto.mjs <command> [options]

  man [topic]         Read how to write things. Without a topic: the overview and the topics

  create app [dir]    Create a prototype (default: design)
                        --title <app name>
                        --breakpoints <name=width x height,...> (default: sp=390x780,tablet=768x1024,pc=1280x800)
                          the first is the usual one; sp, tablet and pc can be given by name alone, like pc,sp
                        --icon <image file or emoji> (the app icon, shown in the browser tab too)
  create feature <id> Create a feature in screens/<id>/ of the prototype (1 folder = 1 feature)
                        --title <feature name>

  tree [id]           List the items in the documents and the ref of each screen
                        --json
  diagnostics         Run every step in the flows under each condition and check the result. Exits 1 if there is a problem
  render <ref>        Take a PNG
                        -o, --output <file>  --context <condition or choice>=<value> (repeatable)  --scale <number> (default: 1)
  build               Write one HTML file
                        -o, --output <file> (default: .build/index.html)
  serve               Print a local URL and run until stopped. Open pages follow file changes, and comments are saved in the project
                        --port <number> (default: 4680, or a free port if it is taken)
  comments            List open comments: id, anchor, text and replies
                        --json
  comments reply <id> "<text>"
                      Reply to a comment. It stays open
  comments done <id>  Resolve comments (one or more ids)
  brief <id>          Print what is needed to build and check a feature, with the agreed choices only

  A ref is strike for the flow, strike/struck for a screen, strike/struck?undo=B for a screen of another choice.
  Add a selector for one element: 'strike/struck #restore' (the same form as a comment anchor)

  Every command but create app uses the current directory, or design under it. Use --dir <dir> for another one.
  If Chrome is not found, set CHROME_PATH to the executable.`;

const { values: opt, positionals: [command, target, ...rest] } = (() => {
  try {
    return parseArgs({ allowPositionals: true, options: {
      dir: { type: "string" }, title: { type: "string" }, icon: { type: "string" }, breakpoints: { type: "string", default: "sp,tablet,pc" },
      output: { type: "string", short: "o" }, context: { type: "string", multiple: true, default: [] }, scale: { type: "string", default: "1" }, port: { type: "string" },
      json: { type: "boolean" }, help: { type: "boolean", short: "h" },
    } });
  } catch (error) { console.error(error instanceof Error ? error.message : error); process.exit(2); }
})();

const place = () => [opt.dir ?? ".", ...(opt.dir ? [] : ["design"])].map((d) => resolve(d)).find((d) => existsSync(join(d, "proto.js")))
  ?? fail(`${resolve(opt.dir ?? ".")} has no prototype (proto.js). Run create app first`);
const save = (file: string, body: string | Uint8Array) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, body);
  console.log(file);
};

const man = () => {
  const pages = join(SKILL, "man");
  const topics = readdirSync(pages).map((file) => file.replace(/\.md$/, "")).sort();
  const topic = target ?? "index";
  if (!topics.includes(topic)) fail(`No man page for ${topic}. Topics: ${topics.filter((t) => t !== "index").join(", ")}`);
  console.log(readFileSync(join(pages, `${topic}.md`), "utf8").trim());
};
/** 画像なら images/ に写して、その名前を返す。ファイルの名前に見えない物は、絵文字としてそのまま使う */
const iconFor = (dir: string, icon: string) => {
  const from = resolve(icon);
  if (!existsSync(from)) return /[./\\]/.test(icon) ? fail(`${icon} does not exist`) : icon;
  const ext = extname(from).slice(1).toLowerCase();
  if (!Object.hasOwn(TYPES, ext)) fail(`--icon must be an emoji or one of ${Object.keys(TYPES).join(", ")}`);
  const name = `icon.${ext}`;
  const to = join(dir, "images", name);
  if (existsSync(to) && to !== from) fail(`${to} already exists`);
  mkdirSync(dirname(to), { recursive: true });
  if (to !== from) copyFileSync(from, to);
  return name;
};
const SIZES: Record<string, [number, number]> = { sp: [390, 780], tablet: [768, 1024], pc: [1280, 800] };
const createApp = () => {
  const dir = resolve(rest[0] ?? opt.dir ?? "design");
  const sizes = opt.breakpoints.split(",").map((one) => {
    const [, name = "", w, h] = one.trim().match(/^([a-z][a-z0-9]*)(?:=(\d+)x(\d+))?$/) ?? [];
    const [width, height] = w && h ? [Number(w), Number(h)] : SIZES[name] ?? fail(`--breakpoints: cannot read "${one}". Write it like sp=390x780,pc=1280x800`);
    return [name, width, height] as const;
  });
  if (new Set(sizes.map(([name]) => name)).size < sizes.length) fail("--breakpoints: a name appears twice");
  if (existsSync(join(dir, "proto.js"))) fail(`${dir} is already a prototype`);
  const icon = opt.icon ? iconFor(dir, opt.icon) : undefined;
  mkdirSync(join(dir, "tokens"), { recursive: true });
  writeFileSync(join(dir, "proto.js"), PROJECT_JS(opt.title ?? "Prototype", sizes, icon));
  if (!existsSync(join(dir, "tokens/colors.css"))) writeFileSync(join(dir, "tokens/colors.css"), TOKENS_CSS);
  ignore(dir, [".build/", ".comments.json"]);
  console.log(`Created ${dir}\nNext: create feature <id> --title "<feature name>"`);
};
const createFeature = () => {
  const id = rest[0] ?? "";
  if (!/^[a-z][a-z0-9-]*$/.test(id)) fail("Use lowercase letters, digits and hyphens for the id");
  const dir = join(place(), "screens", id);
  if (existsSync(dir)) fail(`${dir} already exists`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "requirements.md"), REQUIREMENTS_MD);
  writeFileSync(join(dir, "flow.js"), FLOW_JS(opt.title ?? id));
  writeFileSync(join(dir, "screen.js"), SCREEN_JS(id));
  console.log(`Created ${dir}`);
};
const create = () => (target === "app" ? createApp() : target === "feature" ? createFeature() : fail("Say what to create: create app [dir] or create feature <id>"));
const build = () => save(resolve(opt.output ?? join(place(), ".build/index.html")), bundle(place()));
const comments = () => {
  if (target === "done") return finish(place(), rest);
  if (target === "reply") return reply(place(), rest[0], rest.slice(1).join(" "));
  if (target) fail(`Unknown: comments ${target}. Use comments, comments reply <id> "<text>" or comments done <id>`);
  const left = notesOf(place()).filter((n) => !n.done);
  if (opt.json) return console.log(JSON.stringify(left, null, 2));
  console.log(left.map((n) => `${n.id}  ${n.anchor}\n${[n.text, ...(n.replies ?? []).map((r) => `${r.by}: ${r.text}`)].map((text) => text.replace(/^/gm, "  ")).join("\n")}`).join("\n\n") || "No open comments");
};

const tree = () => browse(sealed(place()), async ({ kit }) => {
  const { features, ...app } = await kit("tree");
  const shown = target ? features.filter((p) => p.id === target) : features;
  if (target && !shown.length) fail(`screens/${target} does not exist`);
  if (opt.json) return console.log(JSON.stringify({ ...app, features: shown }, null, 2));
  console.log(`${app.title}\nconditions: ${Object.entries(app.conditions).map(([axis, names]) => `${axis}=${names.join("|")}`).join("  ") || "none"}`);
  for (const p of shown) {
    console.log(`\n${p.id}  ${p.title}`);
    for (const [id, text] of Object.entries(p.items)) console.log(`  ${id}: ${text}  → ${(p.screens.find((s) => s.proves.includes(id)) ?? p.screens.find((s) => s.meets.includes(id)))?.ref ?? "no element"}`);
    for (const [id, options] of Object.entries(p.choices)) console.log(`  choice ${id}: ${Object.entries(options).map((one) => one.join(" ")).join(" | ")}${p.agreed[id] ? ` (agreed: ${p.agreed[id]})` : ""}`);
    for (const flow of new Set(p.screens.map((s) => s.flow))) {
      if (flow) console.log(`  flow: ${flow}`);
      let [group, option] = ["", ""];
      for (const s of p.screens) if (s.flow === flow) {
        // 案で分かれる所は、画面の一覧と同じ入れ子にする
        const { under } = s;
        const edge = flow ? "    " : "  ";
        if (under && under.no !== group) console.log(`${edge}${under.no} ${under.as}`);
        if (under && under.no + under.o !== option) console.log(`${edge}  ${under.o}. ${under.title}`);
        [group, option] = under ? [under.no, under.no + under.o] : ["", ""];
        console.log(`${edge}${under ? "    " : ""}${under ? s.no.replace(/^.*\./, "") + "." : s.no} ${s.ref}  ${s.as}${s.from ? ` (from ${s.from})` : ""}`);
      }
    }
  }
});
const brief = () => browse(sealed(place()), async ({ kit }) => {
  if (!target) return fail("Missing id. Run tree to list them");
  const { title, choices, items, rules, flow } = await kit("brief", target);
  const at = join(place(), "screens", target);
  // 項目は確かめる手順と並べて出すので、文書からは除く
  const docs = readdirSync(at).filter((file) => file.endsWith(".md")).sort()
    .map((file) => read(join(at, file)).split(/\r?\n/).filter((line) => !/^[-*]\s+[a-z][\w-]*:\s/.test(line)).join("\n").replace(/^(?=#+ )/gm, "##").replace(/\n{3,}/g, "\n\n").trim());
  const part = (heading: string, lines: string[]) => (lines.length ? `## ${heading}\n\n${lines.map((line) => `- ${line}`).join("\n")}` : "");
  console.log([`# ${title}`,
    `Keep to Requirements and Rules. Flow is a working example; its names and numbers are samples. Behavior, spacing and colors not listed here are placeholders, so follow how the product works today. If you hit a case that is not covered, write down what you decided.\nTo see a screen: node ${fileURLToPath(import.meta.url)} render ${target}/<screen> --dir ${place()} -o <file>.png`,
    part("Agreed choices", choices), part("Requirements and how to check them", items), part("Rules", rules),
    `## Flow\n\n[ ] can be pressed. + and - are what appeared and disappeared since the previous screen.\n\n${flow.join("\n")}`, ...(docs.length ? ["## Background\n\nWritten before the choices were made. Read it for the reasons and the situations of use.", ...docs] : [])].filter(Boolean).join("\n\n"));
});
const diagnostics = () => browse(sealed(place()), async ({ kit, errors }) => {
  const found = new Set([...await kit("check"), ...errors]);
  for (const problem of found) console.log(problem);
  if (found.size) process.exitCode = 1;
  else console.log("No problems");
});
const render = () => browse(sealed(place()), async ({ kit, send }) => {
  if (!target) return fail("Missing ref. Run tree to list them");
  const { features, ...app } = await kit("tree");
  const choices = features.find((p) => p.id === target.split(/[/? ]/)[0])?.choices ?? {};
  const conditions: Record<string, string[]> = { ...app.conditions, ...Object.fromEntries(Object.entries(choices).map(([id, options]) => [id, Object.keys(options)])) };
  for (const pair of opt.context) {
    const [axis = "", name = ""] = pair.split("=");
    if (!conditions[axis]?.includes(name)) fail(`Unknown --context ${pair}. Available: ${Object.entries(conditions).map(([a, names]) => `${a}=${names.join("|")}`).join("  ")}`);
  }
  const scale = Number(opt.scale);
  if (!(scale > 0 && scale <= 4)) fail("--scale must be a number up to 4");
  const box = await kit("show", target, opt.context.join("&"));
  await send("Emulation.setDeviceMetricsOverride", { width: Math.ceil(box.x + box.width), height: Math.ceil(box.y + box.height), deviceScaleFactor: 1, mobile: false });
  await kit("settled");
  const { data } = await send("Page.captureScreenshot", { clip: { ...box, scale }, captureBeyondViewport: true }) as { data: string };
  save(resolve(opt.output ?? join(tmpdir(), `${[target, ...opt.context].join("-").replace(/[^\w=-]+/g, "-")}.png`)), Buffer.from(data, "base64"));
});

const commands: Record<string, () => void | Promise<void>> = { man, create, tree, brief, diagnostics, render, build, comments, serve: () => serve(place(), opt.port) };
const run = command === undefined ? undefined : commands[command];
if (opt.help || !command) console.log(HELP);
else if (!run) { console.error(`Unknown command: ${command}\n\n${HELP}`); process.exitCode = 2; }
else try { await run(); } catch (error) {
  console.error(error instanceof Refusal ? error.message : error);
  process.exitCode = 1;
}
