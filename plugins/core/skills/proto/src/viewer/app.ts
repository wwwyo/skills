// 外枠。左のパネル（一覧・要件）、右のファイル、道具の帯を描き、URL の # で図・触る画面・ファイルを行き来する
import { LitElement, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { problems } from "./author.ts";
import { Board, type Shown } from "./board.ts";
import { Comments } from "./comments.ts";
import { Notebook } from "./notebook.ts";
import { Player, homeOf } from "./player.ts";
import { flat, type Row, type Studio } from "./studio.ts";
import { isTokens, samples } from "./tokens.ts";
import type { Doc, Model, View } from "./types.ts";
import { faceOf, icon, type IconName } from "./icons.ts";
import { conditions, tool } from "./ui.ts";

const narrow = () => innerWidth <= 760;
const FILES = window.protoFiles ?? {};
// パネルの開き方。serve がファイルの変更で開き直しても、見ていた形に戻す
const KEPT = `proto-panel:${location.pathname}`;
const kept = (): { pane?: unknown; opened?: unknown; view?: unknown } => { try { return JSON.parse(sessionStorage.getItem(KEPT) ?? "{}"); } catch { return {}; } };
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
/** 出た時の動きを逆にたどって消える */
const leave = async (node: Element | null) => {
  if (node && !matchMedia("(prefers-reduced-motion: reduce)").matches) await node.animate({ opacity: 0, transform: "translateY(6px)" }, { duration: 160, easing: "ease-in", fill: "forwards" }).finished;
};
/** 1行に入らず省いた名前だけ、指した時に全文を出す */
let naming = 0;
const whole = (e: Event) => {
  const name = e.target instanceof Element ? e.target.closest<HTMLElement>("h1 span, .list a, .list .go span:last-child") : null;
  const told = document.querySelector<HTMLElement>("#named");
  if (!told) return;
  clearTimeout(naming);
  if (told.matches(":popover-open")) told.hidePopover();
  if (!name || name.scrollWidth <= name.clientWidth) return;
  naming = window.setTimeout(() => {
    const box = name.getBoundingClientRect();
    if (!box.width) return;
    told.textContent = name.textContent.trim();
    told.style.cssText = `left:${box.left - 9}px;top:${box.bottom + 6}px`;
    told.showPopover();
  }, 400);
};
/** 種類ごとのファイルのアイコン */
const kindOf = (name: string): IconName => {
  const end = name.split(".").at(-1)?.toLowerCase() ?? "";
  return end === "css" || end === "js" || end === "md" ? end : /^(png|jpe?g|gif|webp|avif|svg|ico)$/.test(end) ? "image" : "page";
};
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
  static override properties = { model: { state: true }, pane: { state: true }, filing: { state: true }, opened: { state: true }, chosen: { state: true }, view: { state: true }, tuning: { state: true }, full: { state: true }, tab: { state: true }, folded: { state: true }, file: { state: true }, zoom: { state: true }, playing: { state: true }, commenting: { state: true }, gripping: { state: true }, commentable: { state: true }, wrong: { state: true } };
  declare model?: Model;
  declare pane: "list" | "spec";
  /** 一覧で下を開いた行。大きい試作でも機能を見渡せるように、全部畳んで始まる */
  declare opened: string[];
  /** 選んでいる画面。触っている間は、いま触っている画面 */
  declare chosen: string;
  /** 全部の画面を見る条件 */
  declare view: View;
  declare tuning: boolean;
  /** 右のファイルを開いているか */
  declare filing: boolean;
  declare tab: string;
  declare folded: boolean;
  declare file: string;
  declare zoom: number;
  declare playing: boolean;
  declare commenting: boolean;
  /** つかんで図を動かす道具か。コメントの間も、ドラッグでは図が動く */
  declare gripping: boolean;
  declare commentable: boolean;
  /** 再生画面を、実機のように全面に出しているか */
  declare full: boolean;
  declare wrong: string[];
  board!: Board;
  #player!: Player;
  #comments!: Comments;
  #notebook?: Notebook;
  #asked = 0;
  /** いま図に描いてある条件 */
  #drawn = "";
  /** ファイルの並びから開いた文書。図が変わっても、そのタブを開く */
  #wanted?: { id: string; name: string };
  readonly studio: Studio;
  readonly #face: string;

  constructor(studio: Studio) {
    super();
    this.studio = studio;
    this.#face = faceOf(studio.APP.icon);
    const { pane, opened, view } = kept();
    Object.assign(this, { pane: pane === "spec" ? "spec" : "list", opened: Array.isArray(opened) ? opened : [], chosen: "", view: Object(view), tuning: false, filing: false, tab: "", folded: narrow(), file: "", zoom: 0, playing: false, commenting: false, gripping: false, full: false, commentable: false, wrong: [] });
  }
  // UI SDK の部品と同じ CSS を使うので、shadow root を作らない
  protected override createRenderRoot() { return this; }

  protected override firstUpdated() {
    const [board, player] = ["board", "player"].map((id) => this.querySelector<HTMLElement>(`#${id}`));
    const side = this.querySelector<HTMLElement>("#side > ui-resizable-panel");
    if (!board || !player || !side) return;
    // Panel widthは ui-resizable が決める。図・触る画面・下の帯は、この値で場所を合わせる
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
      this.#posed();
      this.#comments?.pins();
    }, () => this.gripping || this.commenting, (key) => { this.chosen = key; });
    this.#player = new Player(player, this.studio, {
      moved: () => {
        this.#comments.pins();
        const { live } = this.#player;
        if (live) this.board.choose(this.studio.keyOf(live.model, live.now));
      },
      posed: () => this.#posed(),
      grips: () => this.gripping || this.commenting,
      from: (place) => this.board.frames.find((f) => f.place === place)?.shot.getBoundingClientRect(),
      commentable: () => this.commentable,
      conditions: () => (narrow() ? this.#conditions() : nothing),
    });
    this.#comments = new Comments({
      own: () => {
        this.#notebook = document.body.appendChild(new Notebook(this.studio.APP.title));
        this.#notebook.addEventListener("change", () => this.requestUpdate());
        return this.#notebook;
      },
      screens: (): Shown[] => (this.#player.live ? [this.#player.live] : this.file ? [] : this.board.shown),
      model: () => this.model,
      dragged: () => (this.#player.live ? this.#player : this.board).camera.dragged,
      mode: (on) => { this.commenting = on; if (on) this.gripping = false; },
      ready: () => { this.commentable = true; this.updateComplete.then(() => this.#player.layout()); },
      open: (anchor) => this.#show(anchor),
      took: (target, at) => { if (!this.#player.live && target.closest("#board")) this.board.take(target, at); },
      bring: (node) => { if (node.closest("#panel")) node.scrollIntoView({ block: "center" }); else (this.#player.live ? this.#player : this.board).reveal(node, true); },
    });
    window.addEventListener("hashchange", () => { this.route(); });
    window.addEventListener("resize", () => { this.requestUpdate(); this.#player.paint(); this.#player.layout(); this.board.redraw(); });
    window.addEventListener("keydown", (e) => this.#key(e));
    this.board.home();
  }
  protected override updated(changed: PropertyValues<this>) {
    document.body.classList.toggle("folded", this.folded);
    document.body.classList.toggle("commenting", this.commenting);
    document.body.classList.toggle("gripping", this.gripping);
    if (this.board) this.board.host.inert = this.playing || Boolean(this.file);
    document.body.classList.toggle("filing", this.filing);
    if (changed.get("pane")) document.body.classList.add("turned");
    if (this.playing && (changed.has("view") || changed.has("tuning"))) this.#player?.paint();
    if (changed.has("pane") || changed.has("opened") || changed.has("view")) try { sessionStorage.setItem(KEPT, JSON.stringify({ pane: this.pane, opened: this.opened, view: this.view })); } catch { /* 残せないブラウザでは、一覧から始まる */ }
    this.#comments?.pins();
    if (changed.has("chosen") || changed.has("pane")) this.querySelector(".list .on")?.scrollIntoView({ block: "nearest" });
  }

  /** いま見ている、動かせる物 */
  get #seen() { return this.#player.live ? this.#player : this.board; }
  /** 下の道具を持ち替える */
  #hold(name: "select" | "hand" | "comment") {
    if (name === "comment") { if (this.commentable) this.#comments.turn(!this.commenting); return; }
    this.#comments.turn(false);
    // 狭い再生画面には Select が無いので、もう一度押すと戻る
    this.gripping = name === "hand" && !this.full && !(this.gripping && this.playing && narrow());
  }
  /** 倍率は、いま見ている方の物。再生画面を全面に出している間は、つかめない */
  #posed() {
    const { live, full = false, camera } = this.#player ?? {};
    this.full = Boolean(live) && full;
    if (this.full) this.gripping = false;
    this.zoom = Math.round((live && camera ? camera.pose.z : (this.board?.camera.pose.z ?? 0) * (this.board?.k ?? 0)) * 100);
  }
  #key(e: KeyboardEvent) {
    const typing = e.composedPath().some((n) => n instanceof HTMLElement && (n.isContentEditable || /^(input|textarea|select)$/.test(n.localName)));
    if (e.defaultPrevented || typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape") {
      if (this.commenting) this.#comments.turn(false);
      else if (this.gripping) this.gripping = false;
      else if ((this.playing || this.file) && this.model) location.hash = homeOf(this.model);
      else this.board.choose("");
      return;
    }
    const tools: Record<string, "select" | "hand" | "comment"> = { v: "select", h: "hand", c: "comment" };
    const held = tools[e.key.toLowerCase()];
    if (held && !this.file && !e.repeat) return this.#hold(held);
    // 触っている画面の中のキーは、画面の物
    const { live } = this.#player;
    if (this.full || (live && e.composedPath().includes(live.screen))) return;
    // Space を押している間だけ、図をつかむ
    if (e.key === " " && !this.file && !(e.target instanceof Element && e.target.closest("a, button, summary, [tabindex]:not([tabindex='-1'])"))) {
      e.preventDefault();
      if (e.repeat || this.gripping || this.commenting) return;
      this.gripping = true;
      const back = new AbortController();
      const drop = (up: Event) => { if (up instanceof KeyboardEvent && up.key !== " ") return; back.abort(); this.gripping = false; };
      for (const type of ["keyup", "blur"]) window.addEventListener(type, drop, { signal: back.signal });
      return;
    }
    const does: Record<string, () => void> = { "+": () => this.#seen.zoom(1.25), "=": () => this.#seen.zoom(1.25), "-": () => this.#seen.zoom(0.8), "0": () => this.#seen.whole() };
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
    const condition = studio.conditionOf(query, id);
    const plays = !file && asks === id && rest.length > 0;
    // 図の URL に条件があれば、全体の条件にする。触る画面の URL の条件は、その画面だけのもの
    const asked = new URLSearchParams(query);
    const told = studio.axes.flatMap(({ id: axis, options }) => { const key = asked.get(axis); return key !== null && Object.hasOwn(options, key) ? [[axis, [key]]] : []; });
    if (!plays && !file && told.length) {
      this.view = { ...this.view, ...Object.fromEntries(told) };
      history.replaceState(null, "", `#${id}${condition.chosen && `?${condition.chosen}`}`);
    }
    const { view } = this;
    const looks = studio.combos(view);
    const model = (file && this.model) || await studio.make(id, studio.dressed(condition, looks[0] ?? "", id));
    const live = plays ? await studio.make(id, condition) : undefined;
    await Promise.all([model, ...(live && live !== model ? [live] : [])].map(studio.compare));
    if (mine !== this.#asked) return;
    this.report();
    if (this.model !== model || this.#drawn !== looks.join("|")) {
      const moved = this.model?.id !== id;
      this.model = model;
      document.title = `${model.F.title} | ${studio.APP.title}`;
      // 一覧を開いている間はそのまま。要件を開いている間は、図の機能の要件にする
      if (moved) this.tab = "";
      this.#drawn = looks.join("|");
      void this.board.draw(model, view);
      if (moved) this.board.home();
    }
    if (this.#wanted?.id === id) { this.pane = "spec"; this.tab = this.#wanted.name; }
    this.#wanted = undefined;
    if (this.file && !file) await leave(this.querySelector("#file"));
    if (mine !== this.#asked) return;
    this.file = file;
    // その案に無い画面なら、手前の画面から始める
    const node = live?.at(rest.join("/"));
    // 触るために開くので、つかむ道具は置く
    if (node && !this.playing) this.gripping = false;
    this.playing = Boolean(node);
    await this.updateComplete;
    if (live && node) this.#player.play(live, node);
    else this.#player.stop();
  }
  report() { this.wrong = [...new Set(problems)]; }

  /** コメントの宛先が見えるように、機能・案・条件・文書のタブを替える */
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
    if (this.#comments.standing(path, query)?.condition.looks === wanted.looks) return;
    // 書いた時の条件を出す。図では、いま選んでいる物に足す
    const { live } = this.#player;
    this.view = Object.fromEntries(wanted.picked.map(({ id, key }) => [id, live ? [key] : [...studio.chosenOf(this.view, id), key]]));
    if (live) await live.turn((now) => studio.dressed(now, wanted.looks, owner));
    else { await this.route(); await this.board.drawn(); }
  }

  // ---- 見た目
  override render() {
    const { commenting, file, playing, wrong } = this;
    const noted = this.#notebook?.notes.length ?? 0;
    const left = this.#notebook?.left.length ?? 0;
    return html`
      <main>
        <!-- 中身の言葉は置き場ごとに違う。決めずに読み上げ側に任せ、中にある道具だけを英語にする -->
        <div id="board" lang=""></div>
        <div id="player" lang="" hidden></div>
        ${file ? this.#sheet(file) : nothing}
      </main>
      <ui-resizable id="side" auto-save-id="proto-side">
        <ui-resizable-panel id="side-panel" default-size="304px" min-size="240px" max-size="100">${this.#panel()}</ui-resizable-panel>
        <ui-resizable-handle aria-label="Panel width"></ui-resizable-handle>
        <ui-resizable-panel id="side-rest"></ui-resizable-panel>
      </ui-resizable>
      <div id="folded" class="bar float">
        ${tool("panel", "Show panel", { go: () => { this.folded = false; }, side: "right", expanded: false })}
        <button type="button" class="now" @click=${() => { this.folded = false; }}>${this.model?.F.title ?? this.studio.APP.title}</button>
      </div>
      <div id="tools" class="bar float">
        ${tool("folder", "Files", { go: () => { this.filing = !this.filing; }, pressed: this.filing })}
        ${file || (playing && narrow()) ? nothing : this.#conditions()}
        ${noted ? html`<button type="button" id="noted" aria-label="Comments (${left} open)" aria-expanded=${this.#notebook?.listed ? "true" : "false"} @click=${() => this.#notebook?.list()}>${icon("comment")}${left || icon("check")}</button>` : nothing}
      </div>
      <div id="named" data-slot="tooltip-content" popover="manual" aria-hidden="true"></div>
      <aside id="files" class="float" aria-label="Files"><h2>Files</h2><div class="body">${this.#files()}</div></aside>
      <div id="zoom" class="bar float" role="group" aria-label="Zoom" ?hidden=${(playing && this.full) || Boolean(file)}>
        ${tool("less", "Zoom out", { go: () => this.#seen.zoom(0.8), side: "top", hint: "−" })}
        <output aria-label="Zoom level">${this.zoom}%</output>
        ${tool("more", "Zoom in", { go: () => this.#seen.zoom(1.25), side: "top", hint: "+" })}
        ${tool("whole", "Fit to view", { go: () => this.#seen.whole(), side: "top", hint: "0" })}
      </div>
      <div id="modes" class="bar float" role="group" aria-label="Mode" ?hidden=${Boolean(file) || (playing && this.full && !this.commentable)}>
        ${tool("cursor", "Select", { go: () => this.#hold("select"), side: "top", hint: "V", pressed: !commenting && !this.gripping })}
        ${playing && this.full ? nothing : tool("hand", "Hand", { go: () => this.#hold("hand"), side: "top", hint: "H", pressed: this.gripping })}
        ${this.commentable ? tool("comment", "Comment", { go: () => this.#hold("comment"), side: "top", hint: "C", pressed: commenting }) : nothing}
      </div>
      ${wrong.length ? html`<details id="problems" class="float" role="alert"><summary>${wrong.length} ${wrong.length === 1 ? "problem" : "problems"}</summary><ul>${wrong.map((text) => html`<li>${text}</li>`)}</ul></details>` : nothing}`;
  }

  #conditions() {
    const { live } = this.#player ?? {};
    return conditions(this.studio, {
      view: live ? Object.fromEntries(live.condition.picked.map(({ id, key }) => [id, [key]])) : this.view,
      many: !live, open: this.tuning, reopen: (open) => { this.tuning = open; }, pick: (id, key) => { void this.#look(id, key); },
    });
  }
  /** 図では足し引きし、触っている間はその1つに替える。どの軸も、1つは残す */
  async #look(id: string, key: string) {
    const { live } = this.#player;
    const now = this.studio.chosenOf(this.view, id);
    const next = live ? [key] : now.includes(key) ? now.filter((one) => one !== key) : [...now, key];
    if (!next.length) return this.requestUpdate();
    this.view = { ...this.view, [id]: next };
    if (live) await live.turn((now) => now.next(id, key));
    else await this.route();
    this.requestUpdate();
  }

  #panel() {
    const { model, pane } = this;
    const head = pane === "spec" && model ? html`<h1><button type="button" class="up" aria-label="${model.F.title}: back to features" @click=${() => { this.pane = "list"; }}>${icon("back")}<span>${model.F.title}</span></button></h1>`
      : html`<h1 class="app">${this.#face ? html`<img src=${this.#face} alt="">` : nothing}<span>${this.studio.APP.title}</span></h1>`;
    return html`<aside id="panel" class="float" lang="" aria-label="Features and requirements" @pointerover=${whole} @pointerleave=${whole} @focusin=${whole}>
      <header>${head}
        ${tool("panel", "Hide panel", { go: () => { this.folded = true; }, expanded: true })}
      </header>
      ${pane === "spec" && model ? this.#spec(model) : html`<div class="body">${this.#list()}</div>`}
    </aside>`;
  }
  #list() {
    // 行は図を替えるだけにし、パネルの中身は、隣のボタンを押した時だけ要件に替える
    return html`<nav class="list" aria-label="Features">${[...this.studio.models.values()].map((usual) => {
      const { id, F } = usual;
      const here = id === this.model?.id;
      // 図に出ている機能では、選んでいる案の画面を並べる
      const model = here && this.model ? this.model : usual;
      const { flows } = model;
      const rowsIn = flows.map(({ first }) => [...this.studio.rowsOf(model, first)]);
      const shut = !this.opened.includes(id);
      // 畳んでいる間は、中の画面を選んでいることを、畳んだ行で示す
      const holds = shut && flat(rowsIn.flat()).some(({ key }) => key === this.chosen);
      return this.#folds(id, html`<div class="row ${here ? "here" : ""} ${holds ? "on" : ""}">${this.#fold(`${flows.some((f) => f.title) ? "Flows" : "Screens"}: ${F.title}`, "feature")}<a href="#${id}" aria-current=${here ? "page" : nothing} @click=${(e: MouseEvent) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        // いま図に出ている機能なら、図はそのままにする
        if (here && !this.file && !this.playing) e.preventDefault();
        if (narrow()) this.folded = true;
      }}>${F.title}</a>${F.docs.length ? tool("page", `Requirements: ${F.title}`, { go: () => {
        this.pane = "spec";
        if (!here) location.hash = id;
      }, side: "right" }) : nothing}</div>`, html`<ul aria-label=${F.title ?? id}>${flows.map(({ title, first }, nth) => {
        const rows = rowsIn[nth] ?? [];
        const screens = this.#rows(model, rows);
        // 名前の無い流れは、画面をそのまま機能の下に並べる
        if (!title) return screens;
        const key = `${id}/${first.id}`;
        const on = !this.opened.includes(key) && flat(rows).some((one) => one.key === this.chosen);
        return html`<li>${this.#folds(key, html`<div class="row ${on ? "on" : ""}">${this.#fold(`Screens: ${title}`, "flow")}<button type="button" class="go" @click=${() => this.#visit(model, () => this.board.flow(nth))}><span>${title}</span></button></div>`, html`<ul aria-label=${title}>${screens}</ul>`)}</li>`;
      })}</ul>`);
    })}</nav>`;
  }
  /** 画面の行。案で分かれる画面は、案の flow、その画面の順に下へ入れる。分かれる画面と案の行は、その1枚目を選ぶ */
  #rows(model: Pick<Model, "id" | "condition">, rows: Row[]): unknown[] {
    const line = (key: string, no: string, as: string, on = false, its = model) => html`<button type="button" class="go ${on ? "on" : ""}" aria-current=${on ? "true" : nothing} @click=${() => this.#visit(its, () => this.board.choose(key, true))}>${no && html`<span class="no">${no} </span>`}<span>${as}</span></button>`;
    // 畳んだ行の中の画面を選んでいる時は、その行で示す
    const holds = (key: string, inside: Row[]) => (!this.opened.includes(key) && flat(inside).some((one) => one.key === this.chosen) ? "on" : "");
    return rows.map((row) => {
      const { key, no, as, options } = row;
      if (!options) return html`<li>${line(key, no, as, key === this.chosen)}</li>`;
      // 案を替えても開いたままにするので、案の付かない名前で覚える
      const own = `${key.split("?")[0]}?`;
      return html`<li>${this.#folds(own, html`<div class="row ${holds(own, [row])}">${this.#fold(`Alternatives: ${no} ${as}`, html`<span class="no">${no} </span>`)}${line(key, "", as)}</div>`, html`<ul class="deep" aria-label=${as}>${options.map(({ o, title, condition, rows: inside }, nth) => {
        const [one, its] = [`${own}${nth}`, { id: model.id, condition }];
        return html`<li>${this.#folds(one, html`<div class="row ${holds(one, inside)}">${this.#fold(`Screens: ${o}. ${title}`, html`<span class="no">${o}. </span>`)}${line(inside[0]?.key ?? key, "", title, false, its)}</div>`, html`<ul aria-label=${title}>${this.#rows(its, inside)}</ul>`)}</li>`;
      })}</ul>`)}</li>`;
    });
  }
  /** 行と、その下に畳める物 */
  #folds(key: string, row: unknown, inside: unknown) {
    return html`<ui-collapsible .open=${this.opened.includes(key)} @openchange=${(e: CustomEvent<{ value: boolean }>) => {
      e.stopPropagation();
      this.opened = e.detail.value ? [...this.opened, key] : this.opened.filter((one) => one !== key);
    }}>${row}<ui-collapsible-panel>${inside}</ui-collapsible-panel></ui-collapsible>`;
  }
  /** 行の先頭のアイコン。押すと、その下を開け閉めする。案では A. が、案で分かれる画面では番号が、アイコンの代わりになる */
  #fold(label: string, name: IconName | TemplateResult) {
    return html`<ui-collapsible-trigger><button type="button" class="mark" aria-label=${label}>${typeof name === "string" ? icon(name) : name}${icon("next")}</button></ui-collapsible-trigger>`;
  }
  /** その機能の図を出してから、見せたい所へ動かす */
  async #visit({ id, condition }: Pick<Model, "id" | "condition">, to: () => void) {
    if (narrow()) this.folded = true;
    if (this.model?.id !== id || this.model.condition.chosen !== condition.chosen || this.file || this.playing) {
      history.pushState(null, "", `#${id}${condition.chosen && `?${condition.chosen}`}`);
      await this.route();
    }
    await this.updateComplete;
    await this.board.drawn();
    if (this.model?.id === id) to();
  }
  #spec({ F }: Model) {
    const [only] = F.docs;
    if (F.docs.length < 2) return html`<div class="body prose">${only?.headed ? html`<h2>${only.title}</h2>` : nothing}${only ? bodyOf(only) : nothing}</div>`;
    const open = F.docs.find((d) => d.name === this.tab) ?? only;
    return html`<ui-tabs .value=${open?.name} @valuechange=${(e: CustomEvent<{ value: string }>) => { this.tab = e.detail.value; }}>
      <ui-tabs-list aria-label="Documents"><ui-tabs-indicator></ui-tabs-indicator>${F.docs.map((d) => html`<ui-tabs-tab value=${d.name}><button type="button">${d.title}</button></ui-tabs-tab>`)}</ui-tabs-list>
      ${F.docs.map((d) => html`<ui-tabs-panel class="body prose" value=${d.name}>${d === open ? bodyOf(d) : nothing}</ui-tabs-panel>`)}
    </ui-tabs>`;
  }

  // 機能のフォルダは図、.md はパネルの文書、ほかは中身を開く
  #files() {
    const { model } = this;
    const current = this.file || (model ? `screens/${model.id}/` : "");
    const row = ({ name, path, children }: Branch): unknown => html`<ui-tree-item value=${path}>
      <ui-tree-item-label>${children ? html`<ui-tree-item-indicator>${icon("next")}</ui-tree-item-indicator>` : html`<i></i>`}${icon(children ? (/^screens\/[^/]+\/$/.test(path) ? "feature" : isTokens(path) ? "swatch" : "folder") : kindOf(name))}<span>${name}</span></ui-tree-item-label>
      ${children ? html`<ui-tree-group>${children.map(row)}</ui-tree-group>` : nothing}
    </ui-tree-item>`;
    return html`<ui-tree aria-label="Files" mode="none" expand-on-press="false" .current=${current} default-expanded=${folders(tree).join(",")} @action=${(e: CustomEvent<{ value: string }>) => this.#pick(e.detail.value)}>${tree.map(row)}</ui-tree>`;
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
      <ui-tabs-list aria-label="View"><ui-tabs-indicator></ui-tabs-indicator><ui-tabs-tab value="look"><button type="button">Preview</button></ui-tabs-tab><ui-tabs-tab value="css"><button type="button">CSS</button></ui-tabs-tab></ui-tabs-list>
      <ui-tabs-panel value="look">${samples(path, this.studio)}</ui-tabs-panel>
      <ui-tabs-panel value="css"><pre tabindex="0">${FILES[path]}</pre></ui-tabs-panel>
    </ui-tabs>`;
  }
  #sheet(path: string) {
    const image = path.startsWith("images/") ? window.protoImages?.[path.slice(7)] : undefined;
    return html`<article id="file" lang=""><header>${tool("back", "Back to flow", { go: this.model ? homeOf(this.model) : "#", hint: "Esc" })}<h2>${path}</h2></header>
      ${isTokens(path) ? this.#tokens(path) : image ? html`<img src=${image} alt=${path}>` : html`<pre tabindex="0">${FILES[path]}</pre>`}</article>`;
  }
}
customElements.define("proto-app", ProtoApp);
