// 流れの図。1つの流れを左から右へ、枝分かれを上下に置き、押す所から次の画面へ、交差しないように線を引く
import { html, nothing, render } from "lit";
import { settle, wake } from "./author.ts";
import { Camera } from "./camera.ts";
import { elementOf, nameOf, notesOn, type Note } from "./look.ts";
import { device, give, nextOf, stackOf, type Studio } from "./studio.ts";
import type { Choice, Condition, Model, Node, Screen, Step, View } from "./types.ts";
import { icon } from "./icons.ts";
import { picked, tip } from "./ui.ts";

const GAP = 80;
/** 同じ画面から上下へ分かれる線どうしの間 */
const LANE = 12;
/** 案を選ぶ枠の、中の画面からの余白 */
const EDGE = 14;
const SVG = "http://www.w3.org/2000/svg";

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (globalThis.Node | string)[]) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const drawn = (tag: string, className: string, parent: Element) => {
  const node = parent.appendChild(document.createElementNS(SVG, tag)) as SVGElement;
  node.setAttribute("class", className);
  return node;
};

/** 要件と説明を、要素と同じ高さで画面の左に出す。taken は、欄を横切る線の高さ */
export const callouts = (side: HTMLElement, notes: Note[], taken: number[] = []) => {
  const box = side.getBoundingClientRect();
  const scaled = box.height / side.offsetHeight || 1;
  let floor = 0;
  const placed = notes.map((told) => ({ told, y: told.node ? Math.max(0, (told.node.getBoundingClientRect().top - box.top) / scaled) : 0 }));
  for (const { told, y } of placed.sort((a, b) => a.y - b.y)) {
    const note = el("p", { className: "note" }, told.text);
    note.dataset.name = told.name;
    note.onpointerenter = () => told.node?.setAttribute("data-lit", "");
    note.onpointerleave = () => told.node?.removeAttribute("data-lit");
    side.append(note);
    let top = Math.max(floor, y);
    for (const line of [...taken].sort((a, b) => a - b)) if (line > top - 8 && line < top + note.offsetHeight + 8) top = line + 10;
    note.style.top = `${top}px`;
    floor = top + note.offsetHeight + 12;
  }
  side.style.minHeight = `${floor}px`;
};

/** コメントを付けられる、いま見えている画面 */
export interface Shown { screen: Screen; place: string; condition: Condition; query(): string }
interface Group { box: HTMLElement; frames: Frame[] }
export interface Frame extends Shown { key: string; root: HTMLElement; node: Node; model: Model; shot: HTMLElement; /** 条件ごとの画面を縦に積んだ物。shot はその1つ目で、線はここから出入りする */ stack: HTMLElement; side: HTMLElement; cause: HTMLElement; title?: HTMLElement; /** 案の切り替え */ bar?: HTMLElement; column: number; group?: Group; notes: { note: Note; name: string }[] }
/** out は、同じ所から分かれる線の全部 */
interface Edge { out: Edge[]; from: Frame; to: Frame; step: Step; source?: Element | null; /** 触る前の画面で測った、線の高さ */ leaves?: number; path?: SVGElement; head?: SVGElement; reach?: SVGElement }
interface Flow { grid: HTMLElement; svg: SVGElement; edges: Edge[]; frames: Frame[] }

export class Board {
  frames: Frame[] = [];
  /** 条件ごとに積んだ物も含めた、全部の画面 */
  shown: Shown[] = [];
  readonly camera: Camera;
  /** 実寸を1とした、図の中の画面の大きさ */
  readonly k: number;
  readonly host: HTMLElement;
  readonly #world: HTMLElement;
  readonly #studio: Studio;
  readonly #moved: () => void;
  /** 選んでいる画面 */
  #chosen = "";
  /** 選んでいる説明。画面そのものを選んでいれば空 */
  #doc = "";
  /** 選んでいる説明が指す、画面の中の要素 */
  #told?: Element;
  readonly #chose: (key: string) => void;
  #flows: Flow[] = [];
  #noted = false;
  #waiting = 0;
  /** 前に描いた時に選んでいた案。描き直しても、印が前の所から滑る */
  readonly #was = new Map<string, string>();
  #view: View = {};

  constructor(host: HTMLElement, studio: Studio, moved: () => void, grips: () => boolean, chose: (key: string) => void) {
    this.host = host;
    this.#studio = studio;
    this.#moved = moved;
    this.#chose = chose;
    this.#world = host.appendChild(el("div", { className: "world" }));
    const { W } = studio.conditionOf();
    this.k = Math.min(320, W * 0.4513) / W;
    host.style.setProperty("--k", String(this.k));
    host.style.setProperty("--gap", `${GAP}px`);
    host.style.setProperty("--edge", `${EDGE}px`);
    this.camera = new Camera(host, this.#world, { min: 0.15, max: 1 / this.k }, { moved, still: () => host.inert, grips });
    host.addEventListener("focusin", (e) => { if (e.target instanceof Element && e.target.matches(":focus-visible")) this.reveal((e.composedPath()[0] as Element | undefined) ?? e.target, false); });
    // 図を動かした後の click は、画面を押したことにしない。キーボードの click は detail が 0
    host.addEventListener("click", (e) => {
      if (!this.camera.dragged || !e.detail || !(e.target instanceof Element) || !e.target.closest(".face")) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
    // 画面か見出しを押すと選び、何も無い所を押すと外す。画面の中の操作は止めない
    host.addEventListener("click", (e) => {
      if (this.camera.dragged || grips() || !(e.target instanceof Element)) return;
      const { target } = e;
      if (target.closest("ui-segmented-control")) return;
      this.take(target);
    }, true);
  }

  /** パネルに隠れない所 */
  room() {
    // 出し入れの途中でも、動き終わった時の幅で測る
    const panel = document.querySelector<HTMLElement>("body:not(.folded) #panel");
    const left = panel && innerWidth > 760 ? panel.offsetLeft + panel.offsetWidth : 0;
    const files = document.querySelector<HTMLElement>(".filing #files");
    const right = files && innerWidth > 760 ? files.offsetWidth + 10 : 0;
    return { left, width: this.host.clientWidth - left - right, height: this.host.clientHeight };
  }
  /** 見え始めの位置 */
  #start() { return { x: this.room().left + (innerWidth > 760 ? 40 : 4), y: innerWidth > 760 ? 28 : 68 }; }
  home() { this.camera.set({ ...this.#start(), z: 1 }); }
  /** nth 番目の流れの見出しを、見え始めの位置に合わせる */
  flow(nth: number) {
    const top = this.#world.children[nth]?.getBoundingClientRect().top;
    if (top === undefined) return;
    const { x, y } = this.#start();
    this.camera.glide({ x, y: y - (top - this.#world.getBoundingClientRect().top) });
  }
  /** 押した物を選ぶ。画面・見出し・説明のどれでもなければ外す */
  take(target: Element) {
    const frame = target.closest(".face, .cause, .lead h3, .note") && this.frames.find(({ root }) => root.contains(target));
    this.choose(frame ? frame.key : "", false, target.closest<HTMLElement>(".note")?.dataset.name);
  }
  /** 説明を選んだ時は、その説明と、説明している要素だけに印を付ける */
  #mark() {
    this.#told?.removeAttribute("data-chosen");
    this.#told = undefined;
    for (const { root, key, side, screen } of this.frames) {
      const on = key === this.#chosen;
      root.toggleAttribute("data-chosen", on && !this.#doc);
      for (const note of side.querySelectorAll<HTMLElement>(".note")) note.toggleAttribute("data-chosen", on && note.dataset.name === this.#doc);
      if (!on || !this.#doc) continue;
      const node = elementOf(screen, this.#doc);
      if (node && node !== screen) this.#told = node;
    }
    this.#told?.setAttribute("data-chosen", "");
  }
  /** その画面か、画面に付いた説明を選ぶ。show なら、真ん中に出す */
  choose(key: string, show = false, doc = "") {
    this.#chosen = key;
    this.#doc = doc;
    this.#mark();
    const frame = this.frames.find((f) => f.key === key);
    if (show && frame) this.reveal(frame.shot, true);
    this.#chose(doc ? "" : key);
  }
  /** 全体を入れる */
  whole() {
    const { left, width, height } = this.room();
    const [w, h] = [this.#world.offsetWidth, this.#world.offsetHeight];
    const top = innerWidth > 760 ? 24 : 72;
    const z = Math.min(1, (width - 48) / w, (height - top - 88) / h);
    this.camera.glide({ x: left + Math.max(24, (width - w * z) / 2), y: top + Math.max(0, (height - top - 88 - h * z) / 2), z: Math.max(0.15, z) });
  }
  zoom(by: number) {
    const { left, width, height } = this.room();
    this.camera.glide(this.camera.zoomed(this.camera.pose.z * by, { x: left + width / 2, y: height / 2 }));
  }
  /** 見えていなければ動かす。center なら、いつも真ん中へ */
  reveal(target: Element, center: boolean) {
    const { left, width, height } = this.room();
    const box = target.getBoundingClientRect();
    if (!center && box.left > left + 16 && box.right < left + width - 16 && box.top > 16 && box.bottom < height - 16) return;
    const { x, y } = this.camera.pose;
    this.camera.glide({ x: x + left + width / 2 - (box.left + box.right) / 2, y: y + height / 2 - (box.top + box.bottom) / 2 });
  }
  async draw(model: Model, view: View) {
    this.#view = view;
    this.#flows = [];
    this.frames = [];
    this.shown = [];
    this.#noted = false;
    const held = document.activeElement?.closest("ui-segmented-control")?.getAttribute("data-choice") ?? "";
    const now = model.condition.set[held.split("/").at(-1) ?? ""];
    this.#world.replaceChildren(...model.flows.map(({ title, first }) => this.#flow(model, first, title)));
    // 案を替えて描き直しても、押した切り替えにいたままにする
    if (held) requestAnimationFrame(() => this.#world.querySelector<HTMLElement>(`[data-choice="${held}"] [data-slot="segmented-control-item"][value="${now}"]`)?.focus({ preventScroll: true }));
    const mine = this.frames;
    await Promise.all(this.shown.map(({ screen }) => settle(screen)));
    if (mine !== this.frames) return;
    // 描いている間は inert にして、autofocus などで画面が動かないようにする
    for (const { screen } of this.shown) screen.inert = false;
    for (const { edges } of this.#flows) for (const e of edges) this.#aim(e);
    this.redraw();
  }
  /** 要件と線を置き直す。測ってから書くので、次の描画の時にまとめて行う */
  redraw() {
    cancelAnimationFrame(this.#waiting);
    this.#waiting = requestAnimationFrame(() => {
      if (!this.#noted) this.#explain();
      this.#noted = true;
      for (const flow of this.#flows) this.#connect(flow);
      this.#moved();
    });
  }
  /** 撮る時に、描き終わるのを待つ */
  async drawn() {
    while (!this.#noted) await new Promise(requestAnimationFrame);
    return { width: this.#world.offsetWidth, height: this.#world.offsetHeight };
  }

  #aim(e: Edge) { const selector = e.step.click ?? e.step.type; e.source = selector ? e.from.screen.shadowRoot.querySelector(selector) : null; }

  #flow(model: Model, first: Node, heading?: string) {
    const grid = el("div", { className: "grid" });
    const flow: Flow = { grid, svg: drawn("svg", "edges", grid), edges: [], frames: [] };
    flow.svg.setAttribute("aria-hidden", "true");
    const placed = new Map<Node | string, Frame>();
    const link = (from: Frame | undefined, to: Frame | undefined, step: Step, out: Edge[] = []) => {
      if (!from || !to) return;
      const edge: Edge = { out, from, to, step };
      out.push(edge);
      flow.edges.push(edge);
    };
    /** 1か所に置く物。1枚の画面か、案で違う画面をまとめた枠 */
    interface Spot { name: string; n: Node; wide: number; rows?: { c: Choice; o: string; own: Model; frames: Node[] }[]; next: Spot[] }

    const spot = (n: Node): Spot => {
      const rows = stackOf(model, n);
      const inside = rows.length ? [...model.nodes.values()].filter((x) => x.name === n.name) : [n];
      return { name: n.name, n, next: nextOf(inside).map(spot), ...(rows.length ? { rows, wide: Math.max(...rows.map(({ frames }) => frames.length)) } : { wide: 1 }) };
    };
    const reach = ({ wide, next }: Spot, at: number): number => Math.max(at + wide - 1, ...next.map((s) => reach(s, at + wide)));

    // 上の続きを、その先まで全部置いてから、次の続きをその下に置く。使う列のどこにも、先に置いた物が下に残らない段まで
    // 下げるので、線が交差しない。列ごとに見るので、短い枝の下は空けずに詰まる
    const deepest: number[] = [];
    const lay = ({ name, n, rows, wide, next }: Spot, row: number, at: number) => {
      for (let i = at; i < at + wide; i += 1) deepest[i] = Math.max(deepest[i] ?? 0, row + (rows?.length ?? 1) - 1);
      if (rows) {
        const group: Group = { box: grid.appendChild(el("div", { className: "group" })), frames: [] };
        for (const [down, { c, o, own, frames }] of rows.entries()) {
          for (const [i, x] of frames.entries()) {
            const frame = this.#frame(flow, model, x, row + down, at + i, { c, o, own, group, first: i === 0, leads: i === 0 && rows[down - 1]?.c !== c, top: down === 0 && i === 0 });
            const before = group.frames.at(-1);
            group.frames.push(frame);
            // 続きの流れは、選んでいる案の画面から出る
            const mine = own.condition.set[c.id] === model.condition.set[c.id] ? model.nodes.get(x.id) : undefined;
            if (mine) placed.set(mine, frame);
            if (i) link(before, frame, x.step);
          }
        }
        const [top] = group.frames;
        if (top) placed.set(name, top);
      } else placed.set(n, this.#frame(flow, model, n, row, at));

      const out: Edge[] = [];
      for (const [i, s] of next.entries()) {
        const column = at + wide;
        lay(s, i ? Math.max(...Array.from({ length: reach(s, column) - column + 1 }, (_, c) => deepest[column + c] ?? 0)) + 1 : row, column);
        if (s.n.parent) link(placed.get(s.n.parent), placed.get(s.rows ? s.name : s.n), s.n.step, out);
      }
      // 縦に並んで通る線の分だけ、列の間を広げる
      lanes = Math.max(lanes, out.length - 1);
    };
    let lanes = 1;
    lay(spot(first), 1, 0);
    grid.style.setProperty("--gap", `${GAP + (lanes - 1) * LANE}px`);

    for (const e of flow.edges) {
      const line = drawn("g", "line", flow.svg);
      e.path = drawn("path", "edge", line);
      e.head = drawn("path", "head", line);
      // 細い線でも乗せられるように、見えない太い線を重ねる
      e.reach = drawn("path", "reach", line);
      const light = (on: boolean) => {
        line.classList.toggle("lit", on);
        e.source?.toggleAttribute("data-lit", on);
      };
      // 矢印と、その先の画面の見出しは、同じ出来事を指す
      for (const node of [e.reach, e.to.title ?? e.to.cause]) {
        node.addEventListener("pointerenter", () => light(true));
        node.addEventListener("pointerleave", () => light(false));
      }
    }
    this.#flows.push(flow);
    return el("section", { className: "flow" }, ...(heading ? [el("h2", {}, heading)] : []), grid);
  }

  /** 案の切り替え。どこで選んでも、続きの流れがその案になる */
  #segments(model: Model, c: Choice, n: Node) {
    const [key, now] = [`${model.id}/${n.name}/${c.id}`, model.condition.set[c.id] ?? ""];
    const bar = document.createElement("ui-segmented-control");
    bar.className = "segments";
    bar.dataset.choice = `${n.name}/${c.id}`;
    bar.setAttribute("aria-label", n.as);
    bar.setAttribute("default-value", this.#was.get(key) ?? now);
    render(html`<ui-segmented-control-indicator></ui-segmented-control-indicator>${Object.entries(c.options).map(([o, title]) => tip(html`<ui-segmented-control-item value=${o} aria-label="${o}: ${title}">${o}</ui-segmented-control-item>`, title, "top"))}`, bar);
    bar.addEventListener("valuechange", (e) => { const { chosen } = model.condition.next(c.id, picked(e)); location.hash = `#${model.id}${chosen && `?${chosen}`}`; });
    if ((this.#was.get(key) ?? now) !== now) requestAnimationFrame(() => requestAnimationFrame(() => { bar.value = now; }));
    this.#was.set(key, now);
    return bar;
  }

  #frame(flow: Flow, model: Model, n: Node, row: number, column: number, inside?: { c: Choice; o: string; own: Model; group: Group; first: boolean; leads: boolean; top: boolean }): Frame {
    const studio = this.#studio;
    const own = inside?.own ?? model;
    const place = studio.placeOf(model, n);
    const { axes, chosenOf, combos, dressed } = studio;
    const several = axes.filter(({ id }) => chosenOf(this.#view, id).length > 1).map(({ id }) => id);
    const all = combos(this.#view).map((look) => {
      const condition = dressed(own.condition, look, model.id);
      const fresh = () => {
        const screen = device(model.id, condition);
        screen.inert = true;
        return give(screen, n.state);
      };
      const screen = fresh();
      const shot = el("div", { className: "shot" }, screen);
      const title = condition.picked.filter(({ id }) => several.includes(id)).map((p) => p.title).join(", ");
      shot.setAttribute("role", "group");
      shot.setAttribute("aria-label", [n.as, title].filter(Boolean).join(", "));
      shot.style.cssText = `--w:${condition.W}px;--h:${condition.H}px`;
      const shown: Shown = { screen, place, condition, query: () => studio.queryOf(model, n, condition) };
      // 押すか書くかした画面だけ、止めておいた時間と動きを始める
      const touch = (e: Event) => {
        // 手の道具では、画面の中まで届かない
        if (e.target === shot) return;
        if (shot.hasAttribute("data-touched")) return;
        shot.setAttribute("data-touched", "");
        wake(shown.screen);
        shown.screen.addController({ hostUpdated: () => this.#moved() });
      };
      shot.addEventListener("click", touch, true);
      shot.addEventListener("input", touch, true);
      // 画面の中のキー操作は、道具の持ち替えのほかは、図に渡さない
      shot.addEventListener("keydown", (e) => { if (!/^[vhc]$/i.test(e.key)) e.stopPropagation(); });
      const reset = async () => {
        const next = fresh();
        shown.screen.replaceWith(next);
        shown.screen = next;
        shot.removeAttribute("data-touched");
        await settle(next);
        if (shown.screen !== next) return;
        next.inert = false;
        if (frame.shot === shot) {
          frame.screen = next;
          for (const e of flow.edges) if (e.from === frame) this.#aim(e);
          for (const { note, name } of frame.notes) note.node = elementOf(next, name) as HTMLElement ?? undefined;
        }
        this.#moved();
      };
      return { shot, title, shown, reset };
    });
    const [main] = all;
    if (!main) throw new Error("no condition to draw");
    // 並べて比べている時だけ、どの条件かを下に書く
    const stack = el("div", { className: "stack" });
    render(all.map(({ shot, title, shown, reset }) => html`<div class="face">${shot}<div class="acts">${tip(html`<a class="turn float" href="#${place}${shown.condition.query}" aria-label="Play from here: ${[n.as, title].filter(Boolean).join(", ")}">${icon("play")}</a>`, "Play from here", "top")}${tip(html`<button type="button" class="turn float" aria-label="Reset: ${[n.as, title].filter(Boolean).join(", ")}" @click=${reset}>${icon("again")}</button>`, "Reset", "top")}</div></div>${title ? html`<div class="which">${title}</div>` : nothing}`), stack);
    const side = el("div", { className: "notes" });
    const cause = el("div", { className: "cause" });
    const no = inside ? `${inside.o}.${n.no}` : studio.noOf(model, n);
    const title = inside?.top ? el("h3", {}, el("span", { className: "no" }, `${n.group}. `), n.as) : undefined;
    const bar = inside?.leads ? this.#segments(model, inside.c, n) : undefined;
    const root = el("div", { className: inside && inside.own.condition.set[inside.c.id] !== model.condition.set[inside.c.id] ? "node inside other" : inside ? "node inside" : "node" }, el("div", { className: "lead" }, ...(title ? [title] : []), ...(bar ? [bar] : []), cause), el("div", { className: "hold" }, side, stack));
    root.style.cssText = `--w:${main.shown.condition.W}px;--wide:${Math.max(...all.map(({ shown }) => shown.condition.W))}px`;
    render(html`<div class="name"><span class="no">${no} </span>${inside?.first ? inside.c.options[inside.o] : n.as}</div>`, cause);
    const key = studio.keyOf(model, n, own.condition);
    const frame: Frame = { ...main.shown, key, root, node: n, model, shot: main.shot, stack, side, cause, title, bar, column, group: inside?.group, notes: [] };
    this.shown.push(...all.map(({ shown }) => shown));
    root.style.gridColumn = String(column + 1);
    root.style.gridRow = `${row * 2 - 1} / span 2`;
    flow.frames.push(frame);
    this.frames.push(frame);
    flow.grid.append(root);
    return frame;
  }

  // 線の高さ。画面の上の端から測る。同じ段の画面へはまっすぐ、上下の段へは縦の真ん中へ入る
  #leaves(e: Edge) {
    if (e.leaves !== undefined && e.from.shot.hasAttribute("data-touched")) return e.leaves;
    return (e.leaves = this.#measured(e));
  }
  #measured(e: Edge) {
    const a = e.from.shot.getBoundingClientRect();
    const { z } = this.camera.pose;
    const inside = (y: number) => Math.min(Math.max(y, 8), a.height / z - 8);
    const middle = (n: Element) => { const s = n.getBoundingClientRect(); return inside(((s.top + s.bottom) / 2 - a.top) / z); };
    if (e.source) return middle(e.source);
    // 操作の無い線は、上の画面へ行く線より下、下の画面へ行く線より上から出す
    const at = e.out.indexOf(e);
    const heights = (edges: Edge[]) => edges.flatMap(({ source }) => (source ? [middle(source)] : []));
    return inside(Math.min(Math.max(a.height / z / 2, ...heights(e.out.slice(0, at)).map((y) => y + 20)), ...heights(e.out.slice(at + 1)).map((y) => y - 20)));
  }
  #straight(e: Edge) { return Math.abs(e.from.shot.getBoundingClientRect().top - e.to.shot.getBoundingClientRect().top) < 4; }
  #enters(e: Edge) { return this.#straight(e) ? this.#leaves(e) : e.to.shot.offsetHeight / 2; }

  /** 同じ要素の同じ文は、流れの中で最初に見える画面にだけ出す */
  #explain() {
    for (const { edges, frames } of this.#flows) {
      const told = new Set<string>();
      for (const frame of frames) {
        const { screen, side, model, node } = frame;
        const fresh = notesOn(model.F, screen, node.step.doc).filter((note) => {
          const same = `${note.node ? nameOf(note.node, screen) : frame.place} ${note.text}`;
          if (told.has(same) || told.has(note.text)) return false;
          told.add(same).add(note.text);
          return true;
        });
        frame.notes = fresh.flatMap((note) => (note.node ? [{ note, name: nameOf(note.node, screen) }] : []));
        side.replaceChildren();
        side.classList.toggle("some", fresh.length > 0);
        callouts(side, fresh, edges.filter((e) => e.to === frame).map((e) => this.#enters(e)));
      }
    }
    this.#mark();
  }
  #connect({ grid, svg, edges, frames }: Flow) {
    const { z } = this.camera.pose;
    const base = grid.getBoundingClientRect();
    svg.setAttribute("width", String(grid.offsetWidth));
    svg.setAttribute("height", String(grid.offsetHeight));
    const wide: number[] = [];
    for (const f of frames) wide[f.column] = Math.max(wide[f.column] ?? 0, f.side.offsetWidth);
    for (const { box, frames: inside } of new Set(frames.flatMap((f) => f.group ?? []))) {
      const [first] = inside;
      if (!first) continue;
      // 切り替えは倍率で伸び縮みするので、動かない下の端から測る
      const head = first.bar ?? first.cause;
      const [top, from] = [head.getBoundingClientRect().bottom - head.offsetHeight * z, first.shot.getBoundingClientRect().left];
      const boxes = inside.map((f) => f.stack.getBoundingClientRect());
      const [right, bottom] = [Math.max(...boxes.map((r) => r.right)), Math.max(...boxes.map((r) => r.bottom))];
      box.style.cssText = `left:${(from - base.left) / z - EDGE}px;top:${(top - base.top) / z - EDGE}px;width:${(right - from) / z + EDGE * 2}px;height:${(bottom - top) / z + EDGE * 2}px`;
    }
    for (const e of edges) {
      const [a, b] = [e.from.shot.getBoundingClientRect(), e.to.shot.getBoundingClientRect()];
      // 枠から出る線は枠の右の端から始まり、枠に入る線は枠の左の端で終わる
      const inner = e.from.group !== undefined && e.from.group === e.to.group;
      const x1 = ((e.from.group && !inner ? e.from.group.box.getBoundingClientRect() : a).right - base.left) / z;
      const y1 = (a.top - base.top) / z + this.#leaves(e);
      const x2 = (b.left - base.left) / z - 3 - (e.to.group && !inner ? EDGE : 0);
      const y2 = (b.top - base.top) / z + this.#enters(e);
      // 遠い段へ行く線ほど左を通す。近い段へ入る線をまたがない
      const way = (o: Edge) => o.to.shot.getBoundingClientRect().top - a.top;
      const lane = e.out.filter((o) => way(o) * way(e) > 0 && Math.abs(way(o)) > 4 && Math.abs(way(o)) < Math.abs(way(e)) - 4).length;
      const mid = x2 - (wide[e.to.column] ?? 0) - GAP / 2 - lane * LANE;
      const bend = Math.sign(y2 - y1) * 12;
      const path = this.#straight(e) ? `M${x1} ${y1}H${x2 - 1}` : `M${x1} ${y1}H${mid - 12}Q${mid} ${y1} ${mid} ${y1 + bend}V${y2 - bend}Q${mid} ${y2} ${mid + 12} ${y2}H${x2 - 1}`;
      e.path?.setAttribute("d", path);
      e.reach?.setAttribute("d", path);
      e.head?.setAttribute("d", `M${x2 - 5.5} ${y2 - 4.5}L${x2} ${y2}L${x2 - 5.5} ${y2 + 4.5}`);
    }
  }
}
