// 外枠。左のパネル（一覧・要件）、右のファイル、道具の帯を描き、URL の # で図・触る画面・ファイルを行き来する
import { LitElement, html, nothing, type PropertyValues } from "lit";
import { problems } from "./author.ts";
import { Board, type Shown } from "./board.ts";
import { Comments } from "./comments.ts";
import { Notebook } from "./notebook.ts";
import { Player, homeOf } from "./player.ts";
import type { Studio } from "./studio.ts";
import { isTokens, samples } from "./tokens.ts";
import type { Doc, Model } from "./types.ts";
import { icon, tool } from "./ui.ts";

const narrow = () => innerWidth <= 760;
const FILES = window.protoFiles ?? {};
interface Branch { name: string; path: string; children?: Branch[] }
const branchOf = (paths: string[], at = ""): Branch[] => {
  const names = [...new Set(paths.map((path) => path.slice(at.length).split("/")[0] ?? ""))];
  const folders = names.filter((name) => paths.some((path) => path.startsWith(`${at}${name}/`)));
  return [
    ...folders.map((name) => { const path = `${at}${name}/`; return { name, path, children: branchOf(paths.filter((one) => one.startsWith(path)), path) }; }),
    ...names.filter((name) => !folders.includes(name)).map((name) => ({ name, path: at + name })),
  ];
};
const tree = branchOf(Object.keys(FILES).sort());
const folders = (branches: Branch[]): string[] => branches.flatMap(({ path, children }) => (children ? [path, ...folders(children)] : []));
const spotted = new WeakMap<Doc, Element[]>();
/** コメントの宛先にするため、塊には「ファイル名/順番」、名前の付いた項目には「#名前」を付ける */
const bodyOf = (doc: Doc) => {
  const known = spotted.get(doc);
  if (known) return known;
  const parts = doc.body.map((markup, i) => {
    const t = document.createElement("template");
    t.innerHTML = markup;
    const part = t.content.firstElementChild as HTMLElement;
    part.dataset.spot = `${doc.name}/${i + 1}`;
    for (const item of part.querySelectorAll<HTMLElement>("[data-item]")) item.dataset.spot = `#${item.dataset.item}`;
    return part;
  });
  spotted.set(doc, parts);
  return parts;
};

export class ProtoApp extends LitElement {
  static override properties = { model: { state: true }, pane: { state: true }, filing: { state: true }, tab: { state: true }, folded: { state: true }, file: { state: true }, zoom: { state: true }, playing: { state: true }, commenting: { state: true }, commentable: { state: true }, wrong: { state: true } };
  declare model?: Model;
  declare pane: "list" | "spec";
  /** 右のファイルを開いているか */
  declare filing: boolean;
  declare tab: string;
  declare folded: boolean;
  declare file: string;
  declare zoom: number;
  declare playing: boolean;
  declare commenting: boolean;
  declare commentable: boolean;
  declare wrong: string[];
  board!: Board;
  #player!: Player;
  #comments!: Comments;
  #notebook?: Notebook;
  #asked = 0;
  /** ファイルの並びから開いた文書。図が変わっても、そのタブを開く */
  #wanted?: { id: string; name: string };
  readonly studio: Studio;

  constructor(studio: Studio) {
    super();
    this.studio = studio;
    Object.assign(this, { pane: "list", filing: false, tab: "", folded: narrow(), file: "", zoom: 0, playing: false, commenting: false, commentable: false, wrong: [] });
  }
  // UI SDK の部品と同じ CSS を使うので、shadow root を作らない
  protected override createRenderRoot() { return this; }

  protected override firstUpdated() {
    const [board, player] = ["board", "player"].map((id) => this.querySelector<HTMLElement>(`#${id}`));
    const side = this.querySelector<HTMLElement>("#side > ui-resizable-panel");
    if (!board || !player || !side) return;
    // パネルの幅は ui-resizable が決める。図・触る画面・下の帯は、この値で場所を合わせる
    const widen = () => {
      document.documentElement.style.setProperty("--proto-side", `${side.offsetWidth}px`);
      this.#player?.layout();
      this.#comments?.pins();
    };
    widen();
    // 幅が決まるのは、部品が初めて並んだ後。図の見え始めの位置も、そこで合わせ直す
    let first = true;
    new ResizeObserver(() => { widen(); if (first) this.board.home(); first = false; }).observe(side);
    this.board = new Board(board, this.studio, () => {
      this.zoom = Math.round(this.board?.camera.pose.z * this.board?.k * 100) || 0;
      this.#comments?.pins();
    });
    this.#player = new Player(player, this.studio, {
      moved: () => this.#comments.pins(),
      from: (place) => this.board.frames.find((f) => f.place === place)?.shot.getBoundingClientRect(),
      commentable: () => this.commentable,
    });
    this.#comments = new Comments({
      own: () => {
        this.#notebook = document.body.appendChild(new Notebook(this.studio.APP.title));
        this.#notebook.addEventListener("change", () => this.requestUpdate());
        return this.#notebook;
      },
      screens: (): Shown[] => (this.#player.live ? [this.#player.live] : this.file ? [] : this.board.frames),
      model: () => this.model,
      dragged: () => !this.#player.live && this.board.camera.dragged,
      mode: (on) => { this.commenting = on; this.board.comment(on); },
      ready: () => { this.commentable = true; this.updateComplete.then(() => this.#player.layout()); },
      open: (anchor) => this.#show(anchor),
      bring: (node) => { if (node.closest("#panel") || this.#player.live) node.scrollIntoView({ block: "center" }); else this.board.reveal(node, true); },
    });
    window.addEventListener("hashchange", () => { this.route(); });
    window.addEventListener("resize", () => { this.#player.layout(); this.board.redraw(); });
    window.addEventListener("keydown", (e) => this.#key(e));
    this.board.home();
  }
  protected override updated(changed: PropertyValues<this>) {
    document.body.classList.toggle("folded", this.folded);
    document.body.classList.toggle("commenting", this.commenting);
    if (this.board) this.board.host.inert = this.playing || Boolean(this.file);
    document.body.classList.toggle("filing", this.filing);
    if (changed.has("folded") || changed.has("filing")) this.#player?.layout();
    this.#comments?.pins();
  }

  #key(e: KeyboardEvent) {
    const typing = e.composedPath().some((n) => n instanceof HTMLElement && (n.isContentEditable || /^(input|textarea|select)$/.test(n.localName)));
    if (e.defaultPrevented || typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape") {
      if (this.commenting) this.#comments.turn(false);
      else if ((this.playing || this.file) && this.model) location.hash = homeOf(this.model);
      return;
    }
    if (this.#player.live) return;
    const does: Record<string, () => void> = { "+": () => this.board.zoom(1.25), "=": () => this.board.zoom(1.25), "-": () => this.board.zoom(0.8), "0": () => this.board.whole() };
    does[e.key]?.();
  }

  // ---- #<機能>/<画面>?<案>&<条件> か #/<ファイル>
  async route() {
    const mine = (this.#asked += 1);
    const { studio } = this;
    const [path = "", query = ""] = decodeURIComponent(location.hash.slice(1)).split("?");
    const [asks = "", ...rest] = path.split("/");
    const file = path.startsWith("/") && (Object.hasOwn(FILES, path.slice(1)) || isTokens(path.slice(1))) ? path.slice(1) : "";
    const id = studio.models.has(asks) ? asks : [...studio.models.keys()][0];
    if (!id) return;
    // ファイルを開いている間も、後ろの図とパネルはそのままにする
    const model = (file && this.model) || await studio.make(id, studio.conditionOf(query, id));
    await studio.compare(model);
    if (mine !== this.#asked) return;
    this.report();
    if (this.model !== model) {
      const moved = this.model?.id !== id;
      const first = !this.model;
      this.model = model;
      document.title = `${model.F.title} | ${studio.APP.title}`;
      // 一覧を開いている間はそのまま。要件を開いている間は、図のページの要件にする
      if (moved) this.tab = "";
      if (first && asks === id) this.pane = "spec";
      this.board.draw(model);
      if (moved) this.board.home();
    }
    if (this.#wanted?.id === id) { this.pane = "spec"; this.tab = this.#wanted.name; }
    this.#wanted = undefined;
    this.file = file;
    // その案に無い画面なら、手前の画面から始める
    const node = !file && asks === id && rest.length ? model.at(rest.join("/")) : undefined;
    this.playing = Boolean(node);
    await this.updateComplete;
    if (node) this.#player.play(model, node);
    else this.#player.stop();
  }
  report() { this.wrong = [...new Set(problems)]; }

  /** コメントの宛先が見えるように、ページ・案・条件・文書のタブを替える */
  async #show(anchor: string) {
    const { studio } = this;
    const [place = ""] = anchor.split(" ");
    const [path = "", query = ""] = place.split("?");
    const [owner = ""] = path.split("/");
    const home = studio.models.get(owner);
    if (!home) return;
    const wanted = studio.conditionOf(query, owner);
    if (!path.includes("/")) {
      const name = anchor.slice(path.length + 1).split("/")[0] ?? "";
      const doc = home.F.docs.find((d) => d.name === name || d.body.some((part) => part.includes(`data-item="${name.slice(1)}"`)));
      Object.assign(this, { folded: false, pane: "spec" });
      if (this.model?.id !== owner) { history.replaceState(null, "", `#${owner}`); await this.route(); }
      this.tab = doc?.name ?? "";
      await this.updateComplete;
      return;
    }
    if (!this.#comments.standing(path, query)) {
      history.replaceState(null, "", `#${owner}${wanted.chosen && `?${wanted.chosen}`}`);
      await this.route();
      await this.board.drawn();
    }
    const at = this.#comments.standing(path, query);
    if (at && at.condition.looks !== wanted.looks) await at.turn(studio.conditionOf([at.condition.chosen, wanted.looks].filter(Boolean).join("&"), owner));
  }

  // ---- 見た目
  override render() {
    const { commenting, folded, file, playing, wrong } = this;
    const noted = this.#notebook?.notes.length ?? 0;
    const left = this.#notebook?.left.length ?? 0;
    return html`
      <main>
        <div id="board"></div>
        <div id="player" hidden></div>
        ${file ? this.#sheet(file) : nothing}
      </main>
      <ui-resizable id="side" auto-save-id="proto-side">
        <ui-resizable-panel id="side-panel" default-size="304px" min-size="240px" max-size="100">${this.#panel()}</ui-resizable-panel>
        <ui-resizable-handle aria-label="パネルの幅"></ui-resizable-handle>
        <ui-resizable-panel id="side-rest"></ui-resizable-panel>
      </ui-resizable>
      <div id="folded" class="bar float" ?hidden=${!folded}>
        ${tool("panel", "パネルを開く", { go: () => { this.folded = false; }, side: "right", expanded: false })}
        <button type="button" class="now" @click=${() => { this.folded = false; if (this.pane === "list") this.pane = "spec"; }}>${this.model?.F.title ?? this.studio.APP.title}</button>
      </div>
      <div id="tools" class="bar float">
        ${tool("folder", "ファイル", { go: () => { this.filing = !this.filing; }, pressed: this.filing })}
        ${noted ? html`<button type="button" id="noted" aria-label="コメントの一覧（残り ${left} 件）" aria-expanded=${this.#notebook?.listed ? "true" : "false"} @click=${() => this.#notebook?.list()}>${icon("comment")}${left || icon("check")}</button>` : nothing}
      </div>
      ${this.filing ? html`<aside id="files" class="float" aria-label="ファイル"><h2>ファイル</h2><div class="body">${this.#files()}</div></aside>` : nothing}
      <div id="zoom" class="bar float" role="group" aria-label="図の大きさ" ?hidden=${playing || Boolean(file)}>
        ${tool("less", "小さくする", { go: () => this.board.zoom(0.8), side: "top", hint: "−" })}
        <output aria-label="実寸に対する大きさ">${this.zoom}%</output>
        ${tool("more", "大きくする", { go: () => this.board.zoom(1.25), side: "top", hint: "+" })}
        ${tool("whole", "全体を入れる", { go: () => this.board.whole(), side: "top", hint: "0" })}
      </div>
      <div id="modes" class="bar float" role="group" aria-label="触るかコメントするか" ?hidden=${!this.commentable || Boolean(file)}>
        ${tool("cursor", "選ぶ・触る", { go: () => this.#comments.turn(false), side: "top", pressed: !commenting })}
        ${tool("comment", "コメントする要素を選ぶ", { go: () => this.#comments.turn(!commenting), side: "top", pressed: commenting })}
      </div>
      ${wrong.length ? html`<details id="problems" class="float" role="alert"><summary>直す所が ${wrong.length} 件</summary><ul>${wrong.map((text) => html`<li>${text}</li>`)}</ul></details>` : nothing}`;
  }

  #panel() {
    const { model, pane, folded } = this;
    const head = pane === "spec" && model ? html`<h1><button type="button" class="up" aria-label="一覧に戻る（${model.F.title}）" @click=${() => { this.pane = "list"; }}>${icon("back")}<span>${model.F.title}</span></button></h1>`
      : html`<h1>${this.studio.APP.title}</h1>`;
    return html`<aside id="panel" class="float" aria-label="一覧と要件" ?hidden=${folded}>
      <header>${head}
        ${tool("panel", "パネルを畳む", { go: () => { this.folded = true; }, expanded: true })}
      </header>
      ${pane === "spec" && model ? this.#spec(model) : html`<div class="body">${this.#list()}</div>`}
    </aside>`;
  }
  #list() {
    return html`<nav class="list" aria-label="機能">${[...this.studio.models.values()].map(({ id, F }) => html`<a href="#${id}" aria-current=${id === this.model?.id ? "page" : nothing} @click=${(e: MouseEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      // いま図に出ているページなら、図はそのままにする
      if (id === this.model?.id) e.preventDefault();
      this.pane = "spec";
    }}>${F.title}</a>`)}</nav>`;
  }
  #spec({ F }: Model) {
    const [only] = F.docs;
    if (F.docs.length < 2) return html`<div class="body prose">${only?.headed ? html`<h2>${only.title}</h2>` : nothing}${only ? bodyOf(only) : nothing}</div>`;
    const open = F.docs.find((d) => d.name === this.tab) ?? only;
    return html`<ui-tabs .value=${open?.name} @valuechange=${(e: CustomEvent<{ value: string }>) => { this.tab = e.detail.value; }}>
      <ui-tabs-list aria-label="文書"><ui-tabs-indicator></ui-tabs-indicator>${F.docs.map((d) => html`<ui-tabs-tab value=${d.name}><button type="button">${d.title}</button></ui-tabs-tab>`)}</ui-tabs-list>
      ${F.docs.map((d) => html`<ui-tabs-panel class="body prose" value=${d.name}>${d === open ? bodyOf(d) : nothing}</ui-tabs-panel>`)}
    </ui-tabs>`;
  }

  // 機能のフォルダは図、.md はパネルの文書、ほかは中身を開く
  #files() {
    const { model } = this;
    const current = this.file || (model ? `screens/${model.id}/` : "");
    const row = ({ name, path, children }: Branch): unknown => html`<ui-tree-item value=${path}>
      <ui-tree-item-label>${children ? html`<ui-tree-item-indicator>${icon("next")}</ui-tree-item-indicator>` : html`<i></i>`}${icon(children ? (/^screens\/[^/]+\/$/.test(path) ? "flow" : isTokens(path) ? "swatch" : "folder") : "page")}<span>${name}</span></ui-tree-item-label>
      ${children ? html`<ui-tree-group>${children.map(row)}</ui-tree-group>` : nothing}
    </ui-tree-item>`;
    return html`<ui-tree aria-label="ファイル" mode="none" expand-on-press="false" .current=${current} default-expanded=${folders(tree).join(",")} @action=${(e: CustomEvent<{ value: string }>) => this.#pick(e.detail.value)}>${tree.map(row)}</ui-tree>`;
  }
  #pick(path: string) {
    const [, id, name] = path.match(/^screens\/([^/]+)\/(.*)$/) ?? [];
    const own = id && this.studio.models.has(id) ? id : undefined;
    if (path.endsWith("/") && !isTokens(path)) { if (own && !name) { if (narrow()) this.filing = false; this.#go(own); } return; }
    if (own && name?.endsWith(".md")) { this.#wanted = { id: own, name }; if (narrow()) this.filing = false; this.folded = false; this.#go(own); return; }
    if (narrow()) this.filing = false;
    location.hash = `#/${path}`;
  }
  #go(id: string) {
    const hash = this.model?.id === id ? homeOf(this.model) : `#${id}`;
    if (location.hash === hash || (!location.hash && this.model?.id === id)) this.route();
    else location.hash = hash;
  }
  /** フォルダなら全部の見本、ファイルなら、その見本と元の CSS */
  #tokens(path: string) {
    if (path.endsWith("/")) return samples(path, this.studio);
    return html`<ui-tabs default-value="look">
      <ui-tabs-list aria-label="見せ方"><ui-tabs-indicator></ui-tabs-indicator><ui-tabs-tab value="look"><button type="button">見本</button></ui-tabs-tab><ui-tabs-tab value="css"><button type="button">CSS</button></ui-tabs-tab></ui-tabs-list>
      <ui-tabs-panel value="look">${samples(path, this.studio)}</ui-tabs-panel>
      <ui-tabs-panel value="css"><pre tabindex="0">${FILES[path]}</pre></ui-tabs-panel>
    </ui-tabs>`;
  }
  #sheet(path: string) {
    const image = path.startsWith("images/") ? window.protoImages?.[path.slice(7)] : undefined;
    return html`<article id="file"><header>${tool("back", "流れに戻る", { go: this.model ? homeOf(this.model) : "#", hint: "Esc" })}<h2>${path}</h2></header>
      ${isTokens(path) ? this.#tokens(path) : image ? html`<img src=${image} alt=${path}>` : html`<pre tabindex="0">${FILES[path]}</pre>`}</article>`;
  }
}
customElements.define("proto-app", ProtoApp);
