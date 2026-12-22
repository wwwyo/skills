// src/ から、配布する scripts/proto.mjs と assets/ の viewer を作る。使う側は install も build もしない
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = import.meta.dir;
const out = join(root, "..");

// 元の src/ と配布物がそろっているかを、install 無しで確かめるための印。tests/proto.test.sh が同じ計算をする
const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((file) => !file.startsWith("node_modules") && /\.(ts|css|html|json|lock)$/.test(file)).sort();
const hash = createHash("sha256");
for (const file of files) hash.update(`${file}\0`).update(readFileSync(join(root, file))).update("\0");
const stamp = `src sha256: ${hash.digest("hex")}`;

const bundle = async (entry: string, options: Partial<Bun.BuildConfig>) => {
  const made = await Bun.build({ entrypoints: [join(root, entry)], define: { "process.env.NODE_ENV": '"production"' }, ...options });
  const [first] = made.outputs;
  if (!made.success || !first) throw new AggregateError(made.logs, `${entry} をまとめられません`);
  return first.text();
};
const version = (name: string): string => JSON.parse(readFileSync(join(root, "node_modules", name, "package.json"), "utf8")).version;
const license = (name: string) => readFileSync(join(root, "node_modules", name, "LICENSE"), "utf8").trim();

const cli = await bundle("cli/main.ts", { target: "node", format: "esm" });
writeFileSync(join(out, "scripts/proto.mjs"), `#!/usr/bin/env node\n// src/ から作った物。直す時は src/ を直して bun run build。${stamp}\n/*! js-tokens ${version("js-tokens")} (https://github.com/lydell/js-tokens)\n${license("js-tokens")}\n*/\n${cli.replace(/^#!.*\n/, "").replace(/^\/\/ @bun\n/, "")}`);

const viewer = await bundle("viewer/main.ts", { target: "browser", format: "iife", minify: true });
const notice = `/*! src/ から作った物。直す時は src/ を直して bun run build。${stamp}

lit ${version("lit")} (https://lit.dev)
${license("lit")}

Phosphor Icons ${version("@phosphor-icons/core")} (https://phosphoricons.com)
${license("@phosphor-icons/core")}

@ui-sdk/web と @ui-sdk/core ${version("@ui-sdk/web")} (https://ui-sdk.dev)
${license("@ui-sdk/web")}
*/`;
writeFileSync(join(out, "assets/viewer.js"), `${notice}\n${viewer}`);
writeFileSync(join(out, "assets/viewer.css"), readFileSync(join(root, "viewer/viewer.css")));
writeFileSync(join(out, "assets/index.html"), readFileSync(join(root, "viewer/index.html")));
console.log(`scripts/proto.mjs ${(cli.length / 1024).toFixed(0)}KB, assets/viewer.js ${(viewer.length / 1024).toFixed(0)}KB`);
