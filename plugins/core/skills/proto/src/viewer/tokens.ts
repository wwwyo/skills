// tokens/ の見本。CSS の文字の代わりに、色は色、大きさは長さ、文字は文字で並べる。条件で変わる値は並べて出す
import { html, nothing } from "lit";
import type { Studio } from "./studio.ts";

type Kind = "color" | "text" | "round" | "size" | "shadow" | "font" | "other";
interface Value { title: string; value: string; scheme: string }
interface Token { name: string; kind: Kind; alias?: string; values: Value[] }
/** 文字の見本は、そのアプリの言葉で見せる */
const specimen = () => `${window.APP?.title ?? ""} Aa 123`;
const HEADINGS: Record<Kind, string> = { color: "Colors", text: "Text sizes", font: "Fonts", round: "Corner radius", size: "Lengths", shadow: "Shadows", other: "Other" };

const FILES = window.protoFiles ?? {};
const under = (path: string) => (path.endsWith("/") ? Object.keys(FILES).filter((file) => file.startsWith(path)) : [path]);
export const isTokens = (path: string) => /^tokens\/(.+\.css)?$/.test(path) && under(path).some((file) => FILES[file]);

const kindOf = (name: string, value: string): Kind => {
  if (CSS.supports("color", value)) return "color";
  if (CSS.supports("width", value) && /\d/.test(value)) return /round|radius|corner/i.test(name) ? "round" : /text|font|type/i.test(name) ? "text" : "size";
  if (/font|family/i.test(name) && CSS.supports("font-family", value)) return "font";
  if (value !== "none" && CSS.supports("box-shadow", value)) return "shadow";
  return "other";
};
const rulesOf = (path: string) => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(under(path).map((file) => FILES[file]).join("\n"));
  return [...sheet.cssRules].filter((rule) => rule instanceof CSSStyleRule);
};
/** 画面と同じく tokens/ を全部重ねた要素で、実際の値を読む */
const measured = <T>(set: Record<string, string>, read: (style: CSSStyleDeclaration) => T): T => {
  const host = document.createElement("div");
  host.className = "probe";
  Object.assign(host.dataset, set);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(window.protoCss?.tokens ?? "");
  host.attachShadow({ mode: "open" }).adoptedStyleSheets = [sheet];
  document.body.append(host);
  try { return read(getComputedStyle(host)); } finally { host.remove(); }
};

const read = (path: string, { axes }: Studio) => {
  const rules = rulesOf(path);
  const written = new Map<string, string>();
  for (const { style } of rules) for (const name of style) if (name.startsWith("--") && !written.has(name)) written.set(name, style.getPropertyValue(name).trim());
  const usual = Object.fromEntries(axes.map(({ id, options }) => [id, Object.keys(options)[0] ?? ""]));
  const looks = [
    { title: "", set: usual },
    ...axes.flatMap(({ id, options }) => Object.entries(options).slice(1).map(([key, { title }]) => ({ id, title, set: { ...usual, [id]: key } }))),
  ].map((look) => ({ ...look, ...measured(look.set, (style) => ({ scheme: style.colorScheme, values: new Map([...written.keys()].map((name) => [name, style.getPropertyValue(name).trim()])) })) }));
  const [base, ...others] = looks;
  const tokens = [...written].map(([name, raw]): Token => {
    const value = base?.values.get(name) ?? raw;
    const changed = others.filter((look) => look.values.get(name) !== value);
    // 変わる値があれば、ふだんの方にも名前を付ける
    const axis = changed[0] && "id" in changed[0] ? axes.find(({ id }) => id === (changed[0] as { id: string }).id) : undefined;
    const first = Object.values(axis?.options ?? {})[0]?.title ?? "";
    return {
      name, kind: kindOf(name, value), alias: raw.match(/^var\((--[\w-]+)\)$/)?.[1],
      values: [{ title: first, value, scheme: base?.scheme ?? "" }, ...changed.map((look) => ({ title: look.title, value: look.values.get(name) ?? "", scheme: look.scheme }))],
    };
  });
  const faces = rules.filter(({ style }) => style.fontFamily).length ? measured(usual, (style) => [{ size: style.fontSize, line: style.lineHeight, weight: style.fontWeight, family: style.fontFamily }]) : [];
  return { tokens, faces, family: measured(usual, (style) => style.fontFamily) };
};

const shown = (kind: Kind, { value, scheme }: Value, family: string) => {
  const style = scheme && scheme !== "normal" ? `color-scheme:${scheme};` : "";
  switch (kind) {
    case "color": return html`<i style="${style}background:${value}"></i>`;
    case "round": return html`<i style="border-top-left-radius:${value}"></i>`;
    case "size": return html`<i style="width:${value}"></i>`;
    case "shadow": return html`<i style="${style}box-shadow:${value}"></i>`;
    case "text": return html`<span style="font-size:${value};font-family:${family}">${specimen()}</span>`;
    case "font": return html`<span style="font-family:${value}">${specimen()}</span>`;
    case "other": return nothing;
  }
};

export const samples = (path: string, studio: Studio) => {
  const { tokens, faces, family } = read(path, studio);
  const kinds = (Object.keys(HEADINGS) as Kind[]).map((kind) => ({ kind, all: tokens.filter((t) => t.kind === kind) })).filter(({ all }) => all.length);
  return html`<div class="samples" tabindex="0">
    ${faces.map((f) => html`<section class="face"><p style="font-family:${f.family};font-weight:${f.weight}">${specimen()}</p><small>${f.size} / ${f.line} · ${f.family}</small></section>`)}
    ${kinds.map(({ kind, all }) => html`<section class=${kind}><h3>${HEADINGS[kind]}</h3><ul>${all.map((t) => html`<li>
      ${kind === "other" ? nothing : html`<div class="shown">${t.values.map((v) => shown(kind, v, family))}</div>`}
      <b>${t.name.slice(2)}</b>
      ${t.values.map((v) => html`<small>${v.title ? html`<span>${v.title}</span>` : nothing}<code>${v.value}</code></small>`)}
      ${t.alias ? html`<small><code>= ${t.alias.slice(2)}</code></small>` : nothing}
    </li>`)}</ul></section>`)}
  </div>`;
};
