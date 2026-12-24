// 描いた画面を読む。見えている物・見た目の比較・言葉の行・要素の名前・要件と説明
import type { Docs, Feature, Screen } from "./types.ts";

export const PRESSABLE = "button, a, input, select, textarea";
export const seen = (n: Element) => n.checkVisibility({ visibilityProperty: true, opacityProperty: true });
export const itemsOf = (n: Element | null) => (n instanceof HTMLElement ? n.dataset.meets ?? "" : "").split(" ").filter(Boolean);
const isElement = (n: globalThis.Node): n is HTMLElement => n.nodeType === 1;
const isText = (n: globalThis.Node): n is Text => n.nodeType === 3;

/** 見た目は、隠れている要素を除いた中身で比べる */
const read = (n: globalThis.Node): string => {
  if (isText(n)) return n.data.replace(/\s+/g, " ").trim();
  if (!isElement(n) || !seen(n)) return "";
  const told = [...n.attributes].filter(({ name }) => name !== "data-meets").map(({ name, value }) => ` ${name}="${value}"`);
  // 欄に入っている値は、属性にも中身にも出ない
  if (n instanceof HTMLInputElement || n instanceof HTMLTextAreaElement || n instanceof HTMLSelectElement) told.push(` value=${JSON.stringify(n instanceof HTMLSelectElement ? [...n.selectedOptions].map((o) => o.value) : n.value)}${n instanceof HTMLInputElement && n.checked ? " checked" : ""}`);
  return `<${n.localName}${told.join("")}>${[...(n.shadowRoot?.childNodes ?? []), ...n.childNodes].map(read).join("")}</>`;
};
export const lookOf = (screen: Screen) => [...screen.shadowRoot.childNodes].map(read).join("");

const INTO = ">>>";
/** 要素に付いた説明の名前は「要素の名前::doc」か「要素の名前::<項目>」 */
const ABOUT = /::[\w-]+$/;
export const isNote = (name: string) => ABOUT.test(name);
/** 「:host>:nth-child(2)…」は、上から数えてたどる。querySelector の :host は、shadow root のすぐ下の要素に届かない */
const counted = (root: ShadowRoot, part: string) => [...part.matchAll(/:nth-child\((\d+)\)/g)].reduce<ParentNode | undefined>((at, [, nth]) => at?.children[Number(nth) - 1], root) as Element | undefined;
/** nameOf の名前から、要素を探す。説明の名前なら、説明が付いた要素 */
export const elementOf = (screen: Element, name: string) => name.replace(ABOUT, "").split(INTO).reduce<Element | null>((at, part) => {
  const root = at?.shadowRoot;
  return part === ":host" ? at : root ? (part.startsWith(":host>") ? counted(root, part) : root.querySelector(part)) ?? null : null;
}, screen);
/** 説明を書いた要素。画面に無いか、見えていなければ undefined */
export const toldOf = (screen: Screen, name: string) => {
  let node: Element | null = null;
  try { node = elementOf(screen, name); } catch { /* selector として読めない名前 */ }
  return node && seen(node) ? node : undefined;
};
/** その場所で選ぶ要素。行のような部品は丸ごと、中身を入れる枠の部品なら、枠が自分で持つ文字・絵・押せる物まで選ぶ */
export const pick = (screen: Element, x: number, y: number): Element => {
  let at = screen;
  for (;;) {
    const root: ShadowRoot | null = at.shadowRoot;
    const hit = root?.elementFromPoint(x, y);
    if (!root || !hit || !root.contains(hit)) return at;
    const own = at === screen ? hit : hit.closest(`${PRESSABLE}, img, svg`) ?? ([...hit.childNodes].some((n) => isText(n) && n.data.trim()) || hit.shadowRoot ? hit : undefined);
    if (!own) return at;
    at = own;
    if (!at.shadowRoot || !at.children.length) return at;
  }
};

/** 要素の名前。コメントの宛先に使う */
export const nameOf = (target: Element, screen: Element): string => {
  // 枠の部品の中の要素は、「部品の名前>>>中での名前」にする。中に1つしか無いタグなら、タグの名前で指す
  const root = target.getRootNode();
  if (root instanceof ShadowRoot && root.host !== screen) return `${nameOf(root.host, screen)}${INTO}${root.querySelectorAll(target.localName).length === 1 ? target.localName : nameOf(target, root.host)}`;
  const path: string[] = [];
  for (let n: Element | null = target; n && n !== screen; n = n.parentElement) {
    if (n.id) return [`#${CSS.escape(n.id)}`, ...path].join(">");
    path.unshift(`:nth-child(${[...(n.parentNode?.children ?? [])].indexOf(n) + 1})`);
  }
  return [":host", ...path].join(">");
};

export interface Note { node?: Element; text: string; /** 選ぶ時とコメントの宛先に使う名前 */ name: string; /** 要件なら、その項目 */ item?: string }
/** 見えている要素の、要件（data-meets）と説明（flow.js の doc）。同じ要件は、最初の要素にだけ付ける */
export const notesOn = (F: Feature, screen: Screen, docs: Docs): Note[] => {
  const met = [...screen.shadowRoot.querySelectorAll("[data-meets]")].filter(seen).flatMap((node) =>
    itemsOf(node).flatMap((item) => (F.items[item] ? [{ node, item, text: F.items[item], name: `${nameOf(node, screen)}::${item}` }] : [])));
  return [...met.filter((note, i) => met.findIndex(({ item }) => item === note.item) === i), ...Object.entries(docs).flatMap(([name, text]) => {
    const node = toldOf(screen, name);
    return node && text ? [{ node: node === screen ? undefined : node, text, name: `${nameOf(node, screen)}::doc` }] : [];
  })];
};
