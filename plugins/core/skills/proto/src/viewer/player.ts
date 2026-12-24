// 触る画面。図の画面から、その state のまま始める
import { html, nothing, render } from "lit";
import { settle, wake } from "./author.ts";
import { callouts, el, type Shown } from "./board.ts";
import { Camera, type Pose } from "./camera.ts";
import { notesOn } from "./look.ts";
import { device, dress, give, same, take, type Studio } from "./studio.ts";
import type { Condition, Model, Node } from "./types.ts";
import { choose, tool } from "./ui.ts";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const SPRING = "cubic-bezier(.22, 1, .36, 1)";
export const homeOf = ({ id, condition: { chosen } }: Model) => `#${id}${chosen && `?${chosen}`}`;

interface Live extends Shown { /** 条件か案を替える。続けて替えても1つずつ、その時の条件から替える */ turn(change: (now: Condition) => Condition): Promise<void>; fit: HTMLElement; side: HTMLElement; model: Model; node: Node; path: Node[]; now: Node }
/** 窓が狭くても、画面をこれより小さくはしない。入りきらない分は、動かして見る */
const SMALLEST = { z: 0.6, width: 320 };
const MARGIN = 24;
interface Hooks { moved: () => void; /** 倍率か、全面に出しているかが変わった */ posed: () => void; grips: () => boolean; from: (place: string) => DOMRect | undefined; commentable: () => boolean; /** 狭い画面では、条件のボタンも見出しの横に出す */ conditions: () => unknown }

export class Player {
  live?: Live;
  /** スマホで、実機と同じように全面に出しているか。その間は図のようには動かさない */
  full = false;
  readonly host: HTMLElement;
  readonly camera: Camera;
  readonly #stage = el("div", { className: "stage" });
  readonly #figure = el("figure");
  /** 初めに置いた所。ここから動かしていなければ、窓の幅に合わせて置き直す */
  #home?: Pose;
  #size = "";
  readonly #studio: Studio;
  readonly #hooks: Hooks;

  constructor(host: HTMLElement, studio: Studio, hooks: Hooks) {
    this.host = host;
    this.#studio = studio;
    this.#hooks = hooks;
    this.#stage.append(this.#figure);
    host.append(this.#stage);
    this.camera = new Camera(this.#stage, this.#figure, { min: 0.25, max: 2 }, {
      moved: () => { hooks.moved(); hooks.posed(); }, still: () => !this.live || this.full, grips: hooks.grips,
      leaves: (target) => target.closest(".fit") !== null,
    });
    this.#stage.addEventListener("focusin", (e) => { if (e.target instanceof Element && e.target.matches(":focus-visible")) this.reveal((e.composedPath()[0] as Element | undefined) ?? e.target, false); });
    // パネルを出し入れする間も、空いた幅に合わせ続ける
    new ResizeObserver(() => this.layout()).observe(host);
  }

  play(model: Model, node: Node) {
    const studio = this.#studio;
    const entering = !this.live;

    const screen = device(model.id, model.condition);
    const fit = el("div", { className: "fit" }, screen);
    // 中で送れる所は、図を動かさずに中を送る
    fit.setAttribute("data-touched", "");
    const side = el("div", { className: "notes" });
    const live: Live = {
      screen, fit, side, model, node, path: pathOf(node), now: node, condition: model.condition,
      get place() { return studio.placeOf(this.model, here() ?? this.node); },
      query: () => studio.queryOf(live.model, here() ?? live.node, live.condition),
      turn: (change) => {
        const turned = turning.then(() => turn(change(live.condition)));
        turning = turned.catch(() => {});
        return turned;
      },
    };
    let turning = Promise.resolve();
    const turn = async (next: Condition) => {
      const turned = await studio.make(model.id, next);
      await studio.compare(turned);
      const own = (n: Node) => turned.nodes.get(n.id) ?? n;
      Object.assign(live, { model: turned, condition: next, node: own(live.node), path: live.path.map(own), now: own(live.now) });
      dress(screen, next);
      this.paint();
      this.layout();
      await drawn();
    };
    // いま見えているのが流れのどの画面か。来た道に無ければ、枝分かれした先も探す。どこにも無い姿なら、始めた画面として扱う
    const here = () => { const now = take(screen); return [...live.path, ...live.model.nodes.values()].find((n) => same(n.state, now)); };
    const begin = () => give(screen, live.node.state);
    const drawn = async () => {
      await settle(screen);
      if (this.live !== live) return;
      const n = here();
      if (n && n !== live.now) { if (!live.path.includes(n)) live.path = pathOf(n); live.now = n; this.paint(); }
      this.#explain();
    };

    this.live = live;
    this.host.hidden = false;
    if (entering) this.#home = undefined;
    this.paint();
    this.layout();
    begin();
    if (entering) this.#grow(this.#hooks.from(live.place));
    settle(screen).then(() => {
      if (this.live !== live) return;
      screen.shadowRoot.addEventListener("transitionend", () => this.#explain());
      screen.addController({ hostUpdated: () => { drawn(); } });
      requestAnimationFrame(() => { wake(screen); drawn(); });
    });
  }

  /** 来た道を戻るように、図の元の画面へ縮める */
  async stop() {
    const { live } = this;
    if (!live) return;
    this.live = undefined;
    const back = this.#hooks.from(this.#studio.placeOf(live.model, live.now));
    if (back && !calm.matches) {
      this.host.classList.add("leaving");
      const box = live.fit.getBoundingClientRect();
      await live.fit.animate([{ transform: "none" }, { transform: shrink(box, back, this.#scale) }], { duration: 260, easing: SPRING, fill: "forwards" }).finished;
      this.host.classList.remove("leaving");
    }
    if (this.live) return;
    this.host.hidden = true;
    render(nothing, this.host, { renderBefore: this.#stage });
    render(nothing, this.#figure);
    this.#hooks.posed();
  }
  #grow(from?: DOMRect) {
    if (!from || calm.matches || !this.live) return;
    const { fit } = this.live;
    this.host.animate([{ backgroundColor: "transparent" }, {}], { duration: 200 });
    fit.animate([{ transform: shrink(fit.getBoundingClientRect(), from, this.#scale) }, { transform: "none" }], { duration: 380, easing: SPRING });
    setTimeout(() => this.#explain(), 400);
  }

  paint() {
    const { live } = this;
    if (!live) return;
    const { model, node, path, now } = live;
    const studio = this.#studio;
    const i = path.indexOf(now);
    const [back, next] = [path[i - 1], path[i + 1]];
    const to = (n: Node, { query }: Condition = model.condition) => `#${studio.placeOf(model, n)}${query}`;
    render(html`
      <nav class="bar float" lang="en" aria-label="Steps">
        ${tool("flow", "Back to flow", { go: homeOf(model), hint: "Esc" })}
        <i></i>
        ${tool("back", back ? `Previous: ${back.as}` : "No previous step", { go: back && to(back) })}
        <span class="where">${i + 1} / ${path.length}</span>
        ${tool("next", next ? `Next: ${next.as}` : "No next step", { go: next && to(next) })}
        <i></i>
        ${tool("again", "Restart", { go: () => { const { live } = this; if (live) { this.play(model, node); } } })}
      </nav>`, this.host, { renderBefore: this.#stage });
    render(html`
        <figcaption><span><span class="no">${studio.noOf(model, now)} </span>${now.as}</span>${this.#hooks.conditions()}</figcaption>
        <div class="hold">${live.side}${live.fit}${model.choices.length ? html`<div class="picks">${model.choices.map((c) => choose(c, model.condition.set[c.id] ?? "", (o) => { location.hash = to(live.now, model.condition.next(c.id, o)); }))}</div>` : nothing}</div>`, this.#figure);
  }

  // 触っている間も、いま見えている要素の要件と説明を横に出す
  #explain() {
    this.#hooks.moved();
    const { live } = this;
    if (!live || innerWidth <= 760) return;
    live.side.replaceChildren();
    callouts(live.side, notesOn(live.model.F, live.screen, live.now.docs).filter(({ node }) => node));
  }
  get #scale() { return this.full ? 1 : this.camera.pose.z; }
  /** スマホでは実機として全面に出し、ほかは実寸の画面を、図と同じように動かして見る */
  layout() {
    const { live } = this;
    const head = this.#figure.querySelector<HTMLElement>("figcaption");
    if (!live || !head) return;
    const { screen, fit, condition: { W, H, picked } } = live;
    this.full = innerWidth <= 500 && innerWidth >= SMALLEST.width && W <= 600 && picked.every((p) => p.usual || !p.size);
    this.#stage.classList.toggle("full", this.full);
    const { clientWidth, clientHeight } = this.#stage;
    const above = [...(fit.parentElement?.children ?? [])].reduce((sum, n) => sum + (n !== fit && n instanceof HTMLElement ? n.offsetHeight : 0), 0);
    const [w, h] = this.full ? [clientWidth, clientHeight - parseFloat(getComputedStyle(this.#stage).paddingTop) - head.offsetHeight - above] : [W, H];
    screen.style.cssText = fit.style.cssText = `width:${w}px;height:${h}px`;
    head.style.width = this.full ? "" : `${w}px`;
    const size = `${w}x${h}`;
    const { pose } = this.camera;
    const still = !this.#home || size !== this.#size || (pose.x === this.#home.x && pose.y === this.#home.y && pose.z === this.#home.z);
    this.#size = size;
    if (!this.full && still) {
      this.camera.set(this.#fit(false));
      this.#home = this.camera.pose;
    }
    this.#hooks.posed();
    this.#explain();
  }
  /** 帯とパネルに隠れない所 */
  #room() {
    const { paddingLeft, paddingRight } = getComputedStyle(this.host);
    const [left, right] = [parseFloat(paddingLeft), parseFloat(paddingRight)];
    const bar = this.host.querySelector<HTMLElement>(":scope > .bar");
    const top = (bar ? bar.offsetTop + bar.offsetHeight : 0) + (innerWidth > 760 ? 20 : 6);
    return { left, top, width: this.host.clientWidth - left - right, height: this.host.clientHeight - top - (innerWidth > 760 && this.#hooks.commentable() ? 88 : MARGIN) };
  }
  /** 横の説明と案まで入る大きさ。小さくなりすぎる時は、all でなければ、画面を読める大きさで真ん中に置く */
  #fit(all: boolean): Pose {
    const { live } = this;
    if (!live) return this.camera.pose;
    const { W } = live.condition;
    const { left, top, width, height } = this.#room();
    // 開く動きの途中でも、動き終わった時の場所で測る
    const { offsetWidth: wide, offsetHeight: tall } = this.#figure;
    const at = live.fit.offsetLeft + (live.fit.parentElement?.offsetLeft ?? 0);
    const least = Math.max(SMALLEST.z, Math.min(1, SMALLEST.width / W));
    const whole = Math.min(1, (width - 2 * MARGIN) / wide, height / tall);
    const z = all || whole >= least ? whole : Math.min(1, Math.max(least, Math.min((width - 2 * MARGIN) / W, height / tall)));
    const middle = (from: number, size: number) => left + Math.max(MARGIN, (width - size * z) / 2) - from * z;
    return { x: wide * z <= width - 2 * MARGIN + 1 ? middle(0, wide) : middle(at, W), y: top, z };
  }
  whole() { this.camera.glide(this.#fit(true)); }
  zoom(by: number) {
    const { left, top, width, height } = this.#room();
    this.camera.glide(this.camera.zoomed(this.camera.pose.z * by, { x: left + width / 2, y: top + height / 2 }));
  }
  /** 見えていなければ動かす。center なら、いつも真ん中へ */
  reveal(target: Element, center: boolean) {
    if (center) target.scrollIntoView({ block: "center" });
    if (this.full) return;
    this.#stage.scrollTo(0, 0);
    const { left, top, width, height } = this.#room();
    const box = target.getBoundingClientRect();
    if (!center && box.left > left && box.right < left + width && box.top > top - 8 && box.bottom < top + height) return;
    const { x, y } = this.camera.pose;
    this.camera.glide({ x: x + left + width / 2 - (box.left + box.right) / 2, y: y + top + height / 2 - (box.top + box.bottom) / 2 });
  }
}
/** ここまでの道と、この先で最初に書いた続き */
const pathOf = (node: Node) => {
  const path: Node[] = [];
  for (let n: Node | undefined = node; n; n = n.parent) path.unshift(n);
  for (let n = node.children[0]; n; n = n.children[0]) path.push(n);
  return path;
};
/** z は、いまの倍率。動きは、縮めた図の中で測る */
const shrink = (box: DOMRect, to: DOMRect, z: number) => `translate(${(to.left + to.right - box.left - box.right) / 2 / z}px, ${(to.top + to.bottom - box.top - box.bottom) / 2 / z}px) scale(${to.width / box.width})`;
