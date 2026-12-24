// 置き場と viewer を1つの HTML にする。tokens・components・screens の順に読み、screens/ の1フォルダが1機能になる
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { markdown, titled } from "./markdown.ts";
import { misplaced, strays } from "./names.ts";

/** この skill のフォルダ。配布される scripts/proto.mjs から見た場所 */
export const SKILL = join(dirname(fileURLToPath(import.meta.url)), "..");
export const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : "");
/** images/ に置ける画像 */
export const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", ico: "image/x-icon" };
const json = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");
const script = (code: string, name: string) => `<script>${code.replace(/<\/script/gi, "<\\/script")}\n//# sourceURL=${name}</script>`;

/** 手元で開く時は、画面のコードにも外と通信させない。build した物に付けないのは、置く先が自分の script を足すことがあるため */
const SEALED = (own: string) => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src ${own}">`;
/** 自分だけで見る時の形。served は、serve で開いた時の、置き場とその版の印 */
export const sealed = (dir: string, served?: { project: string; version: string }) => bundle(dir, served).replace('<meta charset="utf-8">', (head) => `${head}\n${SEALED(served ? "'self'" : "'none'")}`);
export const bundle = (dir: string, served?: { project: string; version: string }) => {
  const problems: string[] = [];
  /** 置き場の外を指すリンクは読まない。HTML に入って、そのまま人に渡るため */
  const inside = (file: string) => {
    const path = join(dir, file);
    if (!existsSync(path) || realpathSync(path).startsWith(realpathSync(dir) + sep)) return true;
    const problem = `${file}: not read (a link to outside the folder)`;
    if (!problems.includes(problem)) problems.push(problem);
    return false;
  };
  const at = (file: string) => (inside(file) ? read(join(dir, file)) : "");
  const list = (path: string) => (existsSync(join(dir, path)) ? readdirSync(join(dir, path), { withFileTypes: true }).filter((d) => !/^[._]/.test(d.name)).sort((a, b) => (a.name < b.name ? -1 : 1)) : []);
  const files = (path: string, ext: string) => list(path).filter((d) => d.isFile() && d.name.endsWith(ext)).map((d) => `${path}/${d.name}`);
  const images = Object.fromEntries(list("images").flatMap(({ name }) => {
    const type = TYPES[name.split(".").at(-1)?.toLowerCase() ?? ""];
    return type && inside(`images/${name}`) ? [[name, `data:${type};base64,${readFileSync(join(dir, "images", name)).toString("base64")}`]] : [];
  }));

  const features = list("screens").filter((d) => d.isDirectory()).map((d) => d.name);
  const featureOf = (id: string) => {
    const names = list(`screens/${id}`).map((d) => d.name).filter((name) => !["screen.js", "flow.js"].includes(name));
    problems.push(...names.filter((name) => !name.endsWith(".md")).map((name) => `screens/${id}/${name}: not read (only screen.js, flow.js and *.md go here; put styles in static styles in screen.js)`));
    const items: Record<string, string> = {};
    const docs = names.filter((name) => name.endsWith(".md")).map((name) => {
      const file = `screens/${id}/${name}`;
      const text = at(file);
      text.split("\n").forEach((line, i) => { if (line.includes("TODO")) problems.push(`${file}: line ${i + 1}: TODO left`); });
      const [title, rest] = titled(text);
      const body = markdown(rest);
      for (const [, item = "", words = ""] of body.join("").matchAll(/<li data-item="([^"]+)">(.*?)<\/li>/g)) {
        if (Object.hasOwn(items, item)) problems.push(`${file}: item "${item}:" appears twice in screens/${id}/`);
        items[item] = words.replace(/<[^>]+>/g, "").replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code));
      }
      return { name, title: title || name.replace(/\.md$/, ""), headed: Boolean(title), body };
    });
    return [
      script(`protoDocs(${json({ id, items, docs })})`, `screens/${id}/*.md`),
      ...["flow.js", "screen.js"].map((file) => script(`{${at(`screens/${id}/${file}`)}\n}`, `screens/${id}/${file}`)),
    ];
  };
  const scripts = features.flatMap(featureOf);

  // ファイルの並びから中身を開けるように、読んだファイルだけを添える
  const used = ["proto.js", ...["tokens", "components"].flatMap((path) => files(path, ".css")), ...files("components", ".js"),
    ...features.flatMap((id) => list(`screens/${id}`).filter((d) => /^(screen\.js|flow\.js|.+\.md)$/.test(d.name)).map((d) => `screens/${id}/${d.name}`))];
  const sources = { ...Object.fromEntries(used.map((file) => [file, at(file)])), ...Object.fromEntries(Object.keys(images).map((file) => [`images/${file}`, null])) };
  problems.push(...strays(sources), ...misplaced(sources));
  const css = (path: string) => files(path, ".css").map(at).join("\n");
  const viewer = (file: string) => read(join(SKILL, "assets", file));
  return viewer("index.html").replace("/* viewer.css */", () => viewer("viewer.css")).replace("<!-- scripts -->", () => [
    script(`window.protoProblems = ${json(problems)}; window.protoCss = ${json({ tokens: css("tokens"), shared: css("components") })}; window.protoImages = ${json(images)}; window.protoFiles = ${json(sources)};${served === undefined ? "" : ` window.protoServed = ${json(served)};`}`, "proto.mjs"),
    script(viewer("viewer.js"), "viewer.js"),
    ...["proto.js", ...files("components", ".js")].map((file) => script(at(file), file)),
    ...scripts,
  ].join("\n"));
};
