// 流れの図。1つの流れを左から右へ、枝分かれをその下に置き、押す所から次の画面へ線を引く
import { html, render } from "lit";
import { settle } from "./author.ts";
import { Camera } from "./camera.ts";
import { nameOf, notesOn, type Note } from "./look.ts";
import { device, dress, give, type Studio } from "./studio.ts";
import type { Chain, Choice, Condition, Model, Node, Screen, Step } from "./types.ts";
import { conditions, icon, option, picked } from "./ui.ts";

const GAP = 80;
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
  const placed = notes.map((note) => ({ ...note, y: note.node ? Math.max(0, (note.node.getBoundingClientRect().top - box.top) / scaled) : 0 }));
  for (const { node, text, y } of placed.sort((a, b) => a.y - b.y)) {
    const note = el("p", { className: "note" }, text);
    note.onpointerenter = () => node?.setAttribute("data-lit", "");
    note.onpointerleave = () => node?.removeAttribute("data-lit");
    side.append(note);
    let top = Math.max(floor, y);
    for (const line of [...taken].sort((a, b) => a - b)) if (line > top - 8 && line < top + note.offsetHeight + 8) top = line + 10;
    note.style.top = `${top}px`;
    floor = top + note.offsetHeight + 12;
  }
  side.style.minHeight = `${floor}px`;
};

/** コメントを付けられる、いま見えている画面 */
export interface Shown { screen: Screen; place: string; condition: Condition; query(): string; turn(next: Condition): Promise<void> }
interface Group { box: HTMLElement; frames: Frame[] }
export interface Frame extends Shown { root: HTMLElement; node: Node; model: Model; shot: HTMLElement; side: HTMLElement; cause: HTMLElement; title?: HTMLElement; column: number; group?: Group }
interface Edge { from: Frame; to: Frame; step: Step; source?: Element | null; path?: SVGElement; head?: SVGElement; reach?: SVGElement }
interface Flow { grid: HTMLElement; svg: SVGElement; edges: Edge[]; frames: Frame[]; again: (() => Promise<void>)[] }

export class Board {
  frames: Frame[] = [];
  readonly camera: Camera;
  /** 実寸を1とした、図の中の画面の大きさ */
  readonly k: number;
  readonly host: HTMLElement;
  readonly #world: HTMLElement;
  readonly #studio: Studio;
  readonly #moved: () => void;
  #flows: Flow[] = [];
  #noted = false;
  #waiting = 0;
  #commenting = false;
  // 画面ごとに替えた条件。別の機能を見て戻っても、案を替えても残す
  readonly #turned = new Map<string, string>();

  constructor(host: HTMLElement, studio: Studio, moved: () => void) {
    this.host = host;
    this.#studio = studio;
    this.#moved = moved;
    this.#world = host.appendChild(el("div", { className: "world" }));
    this.k = Math.min(320, studio.APP.size[0] * 0.4513) / studio.APP.size[0];
    host.style.setProperty("--k", String(this.k));
    host.style.setProperty("--gap", `${GAP}px`);
    host.style.setProperty("--edge", `${EDGE}px`);
    this.camera = new Camera(host, this.#world, { min: 0.15, max: 1 / this.k }, { moved, still: () => host.inert });
    host.addEventListener("focusin", (e) => { if (e.target instanceof Element && e.target.matches(":focus-visible")) this.reveal(e.target, false); });
  }

  /** パネルに隠れない所 */
  room() {
    const panel = document.querySelector<HTMLElement>("#panel:not([hidden])");
    const left = panel && innerWidth > 760 ? panel.getBoundingClientRect().right : 0;
    return { left, width: this.host.clientWidth - left, height: this.host.clientHeight };
  }
  /** 見え始めの位置 */
  home() {
    const { left } = this.room();
    this.camera.set({ x: left + (innerWidth > 760 ? 40 : 4), y: innerWidth > 760 ? 28 : 68, z: 1 });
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
  comment(on: boolean) {
    this.#commenting = on;
    for (const { screen } of this.frames) screen.inert = !on;
  }

  async draw(model: Model) {
    this.#flows = [];
    this.frames = [];
    this.#noted = false;
    const held = document.activeElement?.closest("ui-radio-group")?.getAttribute("data-choice");
    this.#world.replaceChildren(...model.chains.filter((c) => !c.parent).map((root) => this.#flow(model, root)));
    // 案を替えて描き直しても、押したラジオにいたままにする
    if (held) requestAnimationFrame(() => this.#world.querySelector<HTMLElement>(`[data-choice="${held}"] [data-slot="radio"][data-checked]`)?.focus({ preventScroll: true }));
    const mine = this.frames;
    for (const { screen, node } of mine) give(screen, node.state);
    await Promise.all(mine.map(({ screen }) => settle(screen)));
    if (mine !== this.frames) return;
    for (const { edges, again } of this.#flows) {
      for (const e of edges) this.#aim(e);
      for (const run of again) await run();
    }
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

  #flow(model: Model, root: Chain) {
    const grid = el("div", { className: "grid" });
    const flow: Flow = { grid, svg: drawn("svg", "edges", grid), edges: [], frames: [], again: [] };
    flow.svg.setAttribute("aria-hidden", "true");
    const placed = new Map<Node | string, Frame>();
    // その画面の続きを置く列。枠の中の画面なら、枠の右
    const ends = new Map<Node, number>();
    const taken = new Set<string>();
    const link = (from: Frame | undefined, to: Frame | undefined, step: Step) => { if (from && to) flow.edges.push({ from, to, step }); };
    type Run = { name: string; at: number; wide: number; n: Node; rows?: { c: Choice; o: string; own: Model; frames: Node[] }[] };

    // 1つの流れを1段に置く。案で違う画面は枠にまとめ、案ごとの画面を縦に積む。空いている所があれば、段を詰める
    const lay = (chain: Chain, above: number) => {
      const parent = chain.nodes[0]?.parent;
      const start = (parent && ends.get(parent)) ?? 0;
      const runs: Run[] = [];
      for (const n of chain.nodes) {
        const last = runs.at(-1);
        if (last?.rows && last.name === n.name) continue;
        const at = last ? last.at + last.wide : start;
        const rows = n.id === n.name ? (model.stacks.get(n.name) ?? []).map(({ c, o, model: own }) => ({ c, o, own, frames: [...own.nodes.values()].filter((x) => x.name === n.name) })).filter(({ frames }) => frames.length) : [];
        runs.push(rows.length ? { name: n.name, n, at, rows, wide: Math.max(...rows.map(({ frames }) => frames.length)) } : { name: n.name, n, at, wide: 1 });
      }
      const cells = runs.flatMap(({ at, wide, rows }) => Array.from({ length: wide * (rows?.length ?? 1) }, (_, i) => [Math.floor(i / wide), at + i % wide] as const));
      let row = above + 1;
      while (cells.some(([down, across]) => taken.has(`${row + down},${across}`))) row += 1;
      for (const [down, across] of cells) taken.add(`${row + down},${across}`);
      for (const { n, at, rows, wide, name } of runs) {
        if (!rows) {
          placed.set(n, this.#frame(flow, grid, model, n, row, at));
          ends.set(n, at + 1);
          continue;
        }
        const group: Group = { box: grid.appendChild(el("div", { className: "group" })), frames: [] };
        let holder: HTMLElement | undefined;
        for (const [down, { c, o, own, frames }] of rows.entries()) {
          if (holder?.dataset.choice !== `${name}/${c.id}`) holder = this.#radios(grid, model, c, name, n.as);
          for (const [i, x] of frames.entries()) {
            const frame = this.#frame(flow, holder, model, x, row + down, at + i, { c, o, own, group, first: i === 0, top: down === 0 && i === 0 });
            const before = group.frames.at(-1);
            group.frames.push(frame);
            // 続きの流れは、選んでいる案の画面から出る
            const mine = own.condition.set[c.id] === model.condition.set[c.id] ? model.nodes.get(x.id) : undefined;
            if (mine) { placed.set(mine, frame); ends.set(mine, at + wide); }
            if (i) link(before, frame, x.step);
          }
        }
        const [first] = group.frames;
        if (first) placed.set(name, first);
      }
      for (const { n, rows, name } of runs) if (n.parent) link(placed.get(n.parent), placed.get(rows ? name : n), n.step);
      for (const c of model.chains) if (c.parent === chain) lay(c, row);
    };
    lay(root, 0);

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
    return el("section", { className: "flow" }, ...(root.title ? [el("h2", {}, root.title)] : []), grid);
  }

  /** 案ごとの画面を入れる ui-radio-group。どこで選んでも、続きの流れがその案になる */
  #radios(grid: HTMLElement, model: Model, c: Choice, name: string, label: string) {
    const group = document.createElement("ui-radio-group");
    group.className = "row";
    group.dataset.choice = `${name}/${c.id}`;
    group.setAttribute("aria-label", label);
    group.setAttribute("default-value", model.condition.set[c.id] ?? "");
    group.addEventListener("valuechange", (e) => { location.hash = `#${model.id}${model.condition.next(c.id, picked(e)).query}`; });
    grid.append(group);
    return group;
  }

  #frame(flow: Flow, holder: HTMLElement, model: Model, n: Node, row: number, column: number, inside?: { c: Choice; o: string; own: Model; group: Group; first: boolean; top: boolean }): Frame {
    const studio = this.#studio;
    const own = inside?.own ?? model;
    const place = studio.placeOf(model, n);
    const key = inside ? `${place}?${inside.c.id}=${inside.o}` : place;
    const kept = this.#turned.get(key);
    const mine = kept === undefined ? own.condition : studio.conditionOf([own.condition.chosen, kept].filter(Boolean).join("&"), model.id);

    const screen = device(model.id, own.condition);
    screen.inert = !this.#commenting;
    const shot = el("div", { className: "shot" }, screen);
    shot.setAttribute("role", "img");
    shot.setAttribute("aria-label", n.as);
    const side = el("div", { className: "notes" });
    const cause = el("div", { className: "cause" });
    const title = inside?.top ? el("h3", {}, n.as) : undefined;
    const root = el("div", { className: "node" }, el("div", { className: "lead" }, ...(title ? [title] : []), cause), el("div", { className: "hold" }, side, shot));
    let open = false;
    const paint = () => {
      const { W, H } = frame.condition;
      root.style.setProperty("--w", `${W}px`);
      root.style.setProperty("--h", `${H}px`);
      render(html`<div class="name">${inside?.first ? option(inside.c, inside.o) : n.as}</div>
        <div class="tail"><a class="turn" href="#${place}${frame.condition.query}" aria-label="ここから触る: ${n.as}" title="ここから触る">${icon("play")}</a>${conditions(studio, {
          condition: frame.condition, open, turn: (next) => { frame.turn(next); }, reopen: (now) => { open = now; paint(); },
        })}</div>`, cause);
    };
    const turn = async (next: Condition) => {
      const other = (await studio.make(model.id, next)).nodes.get(n.id);
      if (!other) return;
      this.#turned.set(key, next.looks);
      frame.condition = next;
      dress(screen, next);
      give(screen, other.state);
      await settle(screen);
      paint();
      for (const e of flow.edges) if (e.from === frame) this.#aim(e);
      this.#noted = false;
      this.redraw();
    };
    const frame: Frame = { root, node: n, model, screen, place, shot, side, cause, title, column, group: inside?.group, condition: own.condition, query: () => studio.queryOf(model, n, frame.condition), turn };
    paint();
    if (mine !== own.condition) flow.again.push(() => turn(mine));
    root.style.gridColumn = String(column + 1);
    root.style.gridRow = `${row * 2 - 1} / span 2`;
    flow.frames.push(frame);
    this.frames.push(frame);
    holder.append(root);
    return frame;
  }

  // 線の高さ。画面の上の端から測る。同じ段の画面へはまっすぐ、上下の段へは縦の真ん中へ入る
  #leaves(e: Edge) {
    const a = e.from.shot.getBoundingClientRect();
    const s = e.source?.getBoundingClientRect() ?? a;
    return (Math.min(Math.max((s.top + s.bottom) / 2, a.top + 8), a.bottom - 8) - a.top) / this.camera.pose.z;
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
        side.replaceChildren();
        side.classList.toggle("some", fresh.length > 0);
        callouts(side, fresh, edges.filter((e) => e.to === frame).map((e) => this.#enters(e)));
      }
    }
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
      const [top, from] = [first.cause.getBoundingClientRect().top, first.shot.getBoundingClientRect().left];
      const boxes = inside.map((f) => f.shot.getBoundingClientRect());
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
      const mid = x2 - (wide[e.to.column] ?? 0) - GAP / 2;
      const bend = Math.sign(y2 - y1) * 12;
      const path = this.#straight(e) ? `M${x1} ${y1}H${x2 - 1}` : `M${x1} ${y1}H${mid - 12}Q${mid} ${y1} ${mid} ${y1 + bend}V${y2 - bend}Q${mid} ${y2} ${mid + 12} ${y2}H${x2 - 1}`;
      e.path?.setAttribute("d", path);
      e.reach?.setAttribute("d", path);
      e.head?.setAttribute("d", `M${x2 - 5.5} ${y2 - 4.5}L${x2} ${y2}L${x2 - 5.5} ${y2 + 4.5}`);
    }
  }
}
