// flow.js・screen.js・components/*.js を書く人が使う物。window に置く
import { LitElement, css, html, nothing, svg, type CSSResultOrNative, type ElementPart } from "lit";
import { AsyncDirective, directive, type PartInfo } from "lit/async-directive.js";
import { classMap } from "lit/directives/class-map.js";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";
import { when } from "lit/directives/when.js";
import type { Feature, Screen } from "./types.ts";

export const problems: string[] = (window.protoProblems ??= []);
export const features = new Map<string, Feature>();

// .md から作った docs を先に受け取り、続く flow.js の flow({…}) と合わせる
let reading: Feature | undefined;
window.protoDocs = (docs) => { features.set(docs.id, (reading = docs as Feature)); };
window.flow = (told) => { Object.assign(reading ?? {}, told); };
window.image = (name) => window.protoImages?.[name] ?? (problems.push(`images/${name} does not exist`), "");

const sheet = (text: string) => { const made = new CSSStyleSheet(); made.replaceSync(text); return made; };
const { tokens = "", shared = "" } = window.protoCss ?? {};
const SHARED = sheet(`:host{display:block}*{box-sizing:border-box}${shared}`);
// 道具側の文字や色が画面に染み出さないように、ふだんの値へ戻してから tokens/ を重ねる
const TOKENS = sheet(`:host{position:relative;overflow:hidden;contain:layout paint;container-type:size;background:#fff;color:#000;font:16px/1.5 system-ui,sans-serif;letter-spacing:normal;text-align:start;cursor:auto}${tokens}`);
const MARKS = sheet(":is([data-lit],[data-aim],[data-chosen]){outline:var(--proto-ring-width) solid var(--proto-ring)!important;outline-offset:var(--proto-ring-width)!important;box-shadow:0 0 0 var(--proto-ring-width) var(--proto-paper)!important}[data-aim]{cursor:crosshair}");
const STILL = sheet(":host,*,*::before,*::after{transition:none!important;animation:none!important}");

const framed = new WeakSet<object>();
const stilled = new WeakSet<object>();

/** screen.js と components/*.js が継ぐ LitElement。components/ の CSS が入り、画面には tokens/ の CSS も入る */
class ProtoElement extends LitElement {
  override createRenderRoot() {
    const root = super.createRenderRoot() as ShadowRoot;
    const outer = this.getRootNode();
    if (outer instanceof ShadowRoot && stilled.has(outer.host)) stilled.add(this);
    const own = root.adoptedStyleSheets;
    const mine = framed.has(this) ? [TOKENS, SHARED, ...own, MARKS] : [SHARED, ...own, MARKS];
    root.adoptedStyleSheets = stilled.has(this) ? [...mine, STILL] : mine;
    return root;
  }
}
/** 図に置く画面。動きと時間を止めておく */
export const still = (screen: Element) => { framed.add(screen); stilled.add(screen); };

export const partsOf = (one: Element): LitElement[] => [...(one.shadowRoot?.querySelectorAll("*") ?? [])].filter((n) => n instanceof LitElement).flatMap((n) => [n, ...partsOf(n)]);
/** 部品の中の部品まで描き終わるのを待つ */
export const settle = async (screen: LitElement) => {
  do for (const one of [screen, ...partsOf(screen)]) await one.updateComplete;
  while ([screen, ...partsOf(screen)].some((one) => one.isUpdatePending));
};

/** ${after(4000, () => { this.toast = false; }, this.last)} を付けた要素が出ている間だけ待つ。3つ目が変わったら数え直す */
class After extends AsyncDirective {
  ms = 0;
  #about: unknown;
  #element?: Element;
  #host?: object;
  #run = () => {};
  #timer?: ReturnType<typeof setTimeout>;
  constructor(part: PartInfo) { super(part); }
  render(_ms: number, _run: () => void, _about?: unknown) { return nothing; }
  override update({ element, options }: ElementPart, [ms, run, about]: [number, () => void, unknown?]) {
    const again = !this.#element || ms !== this.ms || about !== this.#about;
    const host = options?.host;
    this.ms = ms;
    this.#about = about;
    this.#element = element;
    this.#host = host;
    this.#run = () => run.call(host);
    waits.set(element, this);
    if (again) this.reconnected();
    return nothing;
  }
  run() { this.#run(); }
  override reconnected() {
    clearTimeout(this.#timer);
    if (this.#element) waits.set(this.#element, this);
    if (!this.#host || !stilled.has(this.#host)) this.#timer = setTimeout(() => this.#run(), this.ms);
  }
  override disconnected() {
    clearTimeout(this.#timer);
    if (this.#element) waits.delete(this.#element);
  }
}
export const waits = new WeakMap<Element, After>();

/** 図では止めておいた画面を、触れるように動かす */
export const wake = (screen: Screen) => {
  for (const one of [screen, ...partsOf(screen)]) {
    stilled.delete(one);
    const root = one.shadowRoot;
    if (!root) continue;
    root.adoptedStyleSheets = root.adoptedStyleSheets.filter((s) => s !== STILL);
    for (const n of root.querySelectorAll("*")) waits.get(n)?.reconnected();
  }
};

Object.assign(window, { LitElement: ProtoElement, html, svg, css: css as (...args: Parameters<typeof css>) => CSSResultOrNative, nothing, repeat, when, classMap, styleMap, after: directive(After) });
