// 触る画面。図の画面から、その state のまま始める
import { html, nothing, render } from "lit";
import { settle, wake } from "./author.ts";
import { callouts, el, type Shown } from "./board.ts";
import { notesOn } from "./look.ts";
import { device, dress, give, same, take, type Studio } from "./studio.ts";
import type { Condition, Model, Node } from "./types.ts";
import { option, picked, tool } from "./ui.ts";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const SPRING = "cubic-bezier(.22, 1, .36, 1)";
export const homeOf = ({ id, condition: { chosen } }: Model) => `#${id}${chosen && `?${chosen}`}`;

interface Live extends Shown { turn(next: Condition): Promise<void>; fit: HTMLElement; side: HTMLElement; model: Model; node: Node; path: Node[]; now: Node }
interface Hooks { moved: () => void; from: (place: string) => DOMRect | undefined; commentable: () => boolean; /** 狭い画面では、条件のボタンも見出しの横に出す */ conditions: () => unknown }

export class Player {
  live?: Live;
  readonly host: HTMLElement;
  readonly #studio: Studio;
  readonly #hooks: Hooks;

  constructor(host: HTMLElement, studio: Studio, hooks: Hooks) {
    this.host = host;
    this.#studio = studio;
    this.#hooks = hooks;
    // パネルを出し入れする間も、空いた幅に合わせ続ける
    new ResizeObserver(() => this.layout()).observe(host);
  }

  play(model: Model, node: Node) {
    const studio = this.#studio;
    const entering = !this.live;
    // ここまでの道と、この先で最初に書いた続き
    const path: Node[] = [];
    for (let n: Node | undefined = node; n; n = n.parent) path.unshift(n);
    for (let n = node.children[0]; n; n = n.children[0]) path.push(n);

    const screen = device(model.id, model.condition);
    const fit = el("div", { className: "fit" }, screen);
    const side = el("div", { className: "notes" });
    const live: Live = {
      screen, fit, side, model, node, path, now: node, condition: model.condition,
      get place() { return studio.placeOf(this.model, here() ?? this.node); },
      query: () => studio.queryOf(live.model, here() ?? live.node, live.condition),
      turn: async (next) => {
        const turned = await studio.make(model.id, next);
        await studio.compare(turned);
        Object.assign(live, { model: turned, condition: next });
        dress(screen, next);
        this.paint();
        this.layout();
        await drawn();
      },
    };
    // いま見えているのが流れのどの画面か。流れに無い姿なら、始めた画面として扱う
    const here = () => path.find((n) => same(live.model.nodes.get(n.id)?.state, take(screen)));
    const begin = () => give(screen, live.model.nodes.get(node.id)?.state ?? node.state);
    const drawn = async () => {
      await settle(screen);
      if (this.live !== live) return;
      const n = here();
      if (n && n !== live.now) { live.now = n; this.paint(); }
      this.#explain();
    };

    this.live = live;
    this.host.hidden = false;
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
      await live.fit.animate([{ transform: "none" }, { transform: shrink(box, back) }], { duration: 260, easing: SPRING, fill: "forwards" }).finished;
      this.host.classList.remove("leaving");
    }
    if (this.live) return;
    this.host.hidden = true;
    render(nothing, this.host);
  }
  #grow(from?: DOMRect) {
    if (!from || calm.matches || !this.live) return;
    const { fit } = this.live;
    this.host.animate([{ backgroundColor: "transparent" }, {}], { duration: 200 });
    fit.animate([{ transform: shrink(fit.getBoundingClientRect(), from) }, { transform: "none" }], { duration: 380, easing: SPRING });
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
      <nav class="bar float" aria-label="Steps">
        ${tool("flow", "Back to flow", { go: homeOf(model), hint: "Esc" })}
        <i></i>
        ${tool("back", back ? `Previous: ${back.as}` : "No previous step", { go: back && to(back) })}
        <span class="where">${i + 1} / ${path.length}</span>
        ${tool("next", next ? `Next: ${next.as}` : "No next step", { go: next && to(next) })}
        <i></i>
        ${tool("again", "Restart", { go: () => { const { live } = this; if (live) { this.play(model, node); } } })}
      </nav>
      <div class="stage"><figure>
        <figcaption><span><span class="no">${studio.noOf(model, now)} </span>${now.as}</span>${this.#hooks.conditions()}</figcaption>
        <div class="hold">${live.side}${live.fit}${model.choices.length ? html`<div class="picks">${model.choices.map((c) => html`
          <ui-radio-group aria-label="Choices" .value=${model.condition.set[c.id]} @valuechange=${(e: Event) => { location.hash = to(live.now, model.condition.next(c.id, picked(e))); }}>${Object.keys(c.options).map((o) => option(c, o))}</ui-radio-group>`)}</div>` : nothing}</div>
      </figure></div>`, this.host);
  }

  // 触っている間も、いま見えている要素の要件と説明を横に出す
  #explain() {
    this.#hooks.moved();
    const { live } = this;
    if (!live || innerWidth <= 760) return;
    live.side.replaceChildren();
    callouts(live.side, notesOn(live.model.F, live.screen));
  }
  /** 狭い画面では実機として全面に出し、広い画面では実寸を上限に収める */
  layout() {
    const { live } = this;
    const stage = this.host.querySelector<HTMLElement>(".stage");
    const head = this.host.querySelector<HTMLElement>("figcaption");
    if (!live || !stage || !head) return;
    const { screen, fit, condition: { W, H, picked } } = live;
    const narrow = innerWidth <= 760;
    const full = narrow && W <= 600 && picked.every((p) => p.usual || !p.size);
    stage.classList.toggle("full", full);
    const { clientWidth, clientHeight } = stage;
    const beside = [...(fit.parentElement?.children ?? [])].filter((n) => n !== fit).map((n) => n as HTMLElement);
    const around = beside.reduce((sum, n) => sum + n.offsetWidth, 0);
    const above = beside.reduce((sum, n) => sum + n.offsetHeight, 0);
    const caption = head.offsetHeight;
    const [w, h] = full ? [clientWidth, clientHeight - caption - above] : [W, H];
    const below = this.#hooks.commentable() && !narrow ? 88 : 24;
    const scale = full ? 1 : Math.min(1, (clientWidth - (narrow ? 24 : 48 + around)) / W, (clientHeight - caption - below - (narrow ? above : 0)) / H);
    screen.style.cssText = `width:${w}px;height:${h}px;transform:scale(${scale})`;
    fit.style.cssText = `width:${w * scale}px;height:${h * scale}px`;
    head.style.width = full ? "" : `${w * scale}px`;
    this.#explain();
  }
}
const shrink = (box: DOMRect, to: DOMRect) => `translate(${(to.left + to.right - box.left - box.right) / 2}px, ${(to.top + to.bottom - box.top - box.bottom) / 2}px) scale(${to.width / box.width})`;
