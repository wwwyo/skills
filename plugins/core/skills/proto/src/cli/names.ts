// CSS の変数の名前の書き間違い。名前が違っても CSS は黙って別の色や大きさになるので、ここで見つける
import jsTokens from "js-tokens";

const NAME = "--[^\\s:;,(){}\"'`$]+";
const lineOf = (text: string, at: number) => text.slice(0, at).split("\n").length;
/** 1文字の足す・消す・替えるを何回すれば同じになるか */
const apart = (a: string, b: string) => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (const [i, x] of [...a].entries()) row = [...b].reduce((next, y, j) => [...next, Math.min(next[j]! + 1, row[j + 1]! + 1, row[j]! + Number(x !== y))], [i + 1]);
  return row.at(-1)!;
};
/** コメントを、行の数を変えずに空ける。"image/*" や https:// のような、文字の中の物は残す */
const blank = (text: string) => text.replace(/[^\n]/g, " ");
const uncommented = (file: string, text: string) => (file.endsWith(".css")
  ? text.replace(/"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|\/\*[\s\S]*?\*\//g, (part) => (part.startsWith("/*") ? blank(part) : part))
  // css`…` と html`…` の中のコメントは、JS ではなく CSS と HTML の書き方になる
  : [...jsTokens(text)].map(({ type, value }) => (type.endsWith("Comment") ? blank(value) : type.includes("Template") ? value.replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, blank) : value)).join(""));
/** 名前を決めている所。CSS のほか、setProperty("--x", …) や styleMap({ "--x": … })、--tone-${n} の形も数える。.button--wide:hover のような、class の名前の続きは数えない */
const defined = (text: string) => ({
  names: [...text.matchAll(new RegExp(`(?<!var\\(\\s*|[\\w.#}-])(${NAME})["'\`]?\\s*[:,]|@property\\s+(${NAME})`, "g"))].map((m) => m[1] ?? m[2]!),
  starts: [...text.matchAll(/(?<!var\(\s*|[\w.#}-])(--[\w-]*)\$\{/g)].map((m) => m[1]!),
});

/** どこでも決めていない変数を使っている所。tokens/ と components/ の名前はどの画面でも、screens/<id>/ の名前はその機能の中だけで使える */
export const strays = (sources: Record<string, string | null>) => {
  const all = Object.entries(sources).flatMap(([file, text]) => {
    if (!text || !/\.(css|js)$/.test(file)) return [];
    const code = uncommented(file, text);
    return [{ file, code, home: file.match(/^screens\/[^/]+\//)?.[0], ...defined(code) }];
  });
  return all.flatMap(({ file, code, home }) => {
    const near = all.filter((one) => !one.home || one.home === home);
    const names = [...new Set(near.flatMap((one) => one.names))];
    const starts = near.flatMap((one) => one.starts);
    const told = new Set<string>();
    // 代わりの値がある var(--x, …) は、無くてよいと書いてあるので見ない
    return [...code.matchAll(new RegExp(`var\\(\\s*(${NAME})\\s*\\)`, "g"))].flatMap((m) => {
      const name = m[1]!;
      if (names.includes(name) || starts.some((start) => name.startsWith(start)) || told.has(name)) return [];
      told.add(name);
      const [best] = names.map((other) => ({ other, far: apart(name, other) })).filter(({ far }) => far <= Math.max(1, Math.floor((name.length - 2) / 3))).sort((a, b) => a.far - b.far);
      return [`${file}: line ${lineOf(code, m.index)}: ${name} is not defined${best ? `. Did you mean ${best.other}?` : ""}`];
    });
  });
};
