// コメントの宛先。押した要素に名前を付け、その名前から要素とピンの場所を探す。
// 書いた文を持つのは、つないだ先。ふだんは notebook.ts、claude.ai のコメントが使える所ではそちら（届いて、ほかの人とも話せる）
// 名前は「<機能>/<画面>?<案>&<条件> <要素の selector>」か「<機能> <文書の塊か項目>」で、そのまま render の ref になる
import type { Shown } from "./board.ts";
import { elementOf, isNote, nameOf, pick, seen } from "./look.ts";
import type { Comments as Shell, CommentsShell, Model, Point, Thread } from "./types.ts";

const LONGEST = 256;
interface Hooks {
  screens: () => Shown[];
  model: () => Model | undefined;
  /** 図を動かした後の click は、要素を選んだことにしない */
  dragged: () => boolean;
  mode: (on: boolean) => void;
  ready: () => void;
  /** その宛先が見えるように、機能・案・条件・文書のタブを替える */
  open: (anchor: string) => Promise<void>;
  bring: (node: Element) => void;
  /** 図の中の物にコメントする時は、それを選んだことにもする */
  took: (target: Element, at: MouseEvent) => void;
  /** claude.ai のコメントが無い所で使う、proto が持つコメント */
  own: () => CommentsShell;
}

export class Comments {
  on = false;
  #shell?: Shell;
  #threads: Thread[] = [];
  #composing: string | null = null;
  #aimed?: Element;
  #pinning = 0;
  readonly #hooks: Hooks;

  constructor(hooks: Hooks) {
    this.#hooks = hooks;
    this.#listen();
    void this.#join();
  }
  get ready() { return this.#shell !== undefined; }

  /** 下の帯からも、claude.ai の側からも、コメントを始められる */
  turn(on: boolean) {
    if (on === this.on || !this.#shell) return;
    this.#mode(on);
    if (!on) this.#shell.exitMode();
  }
  /** 図やパネルが動いた後に、ピンの場所を伝え直す */
  pins() {
    const shell = this.#shell;
    if (!shell) return;
    cancelAnimationFrame(this.#pinning);
    this.#pinning = requestAnimationFrame(() => {
      const map: Record<string, Point | null> = {};
      for (const { id, anchor } of this.#threads) {
        const at = pointOf(this.find(anchor));
        if (at) map[id] = at;
      }
      if (this.#composing) map.composer = pointOf(this.find(this.#composing));
      shell.placed(map);
    });
  }
  find(anchor: string): Element | null {
    const [place = "", ...rest] = anchor.split(" ");
    const name = rest.join(" ");
    const [path = "", query] = place.split("?");
    if (!path.includes("/")) return path === this.#hooks.model()?.id ? [...document.querySelectorAll<HTMLElement>("#panel [data-spot]")].find((n) => n.dataset.spot === name) ?? null : null;
    const at = this.standing(path, query);
    if (!at) return null;
    const note = isNote(name) && [...at.screen.closest(".hold")?.querySelectorAll<HTMLElement>(".note") ?? []].find((n) => n.dataset.name === name);
    if (note && seen(note)) return note;
    let hit: Element | null = null;
    try { hit = elementOf(at.screen, name); } catch { /* 昔の版の名前 */ }
    return hit && seen(hit) ? hit : at.screen;
  }
  /** 案の付いた宛先は、その案を選んでいる時だけ出す */
  standing(path: string, query = "") {
    const asked = new URLSearchParams(query);
    const fits = this.#hooks.screens().filter((s) => s.place === path && Object.entries(s.condition.set).every(([id, o]) => [null, o].includes(asked.get(id))));
    // 条件ごとに積んである時は、書いた時の条件の画面を指す
    return fits.find((s) => s.condition.picked.every((p) => (asked.get(p.id) ?? (p.usual ? p.key : "")) === p.key)) ?? fits[0];
  }

  #mode(on: boolean) {
    this.on = on;
    if (!on) this.#aim();
    this.#hooks.mode(on);
  }
  #aim(node?: Element) {
    if (this.#aimed === node) return;
    this.#aimed?.removeAttribute("data-aim");
    node?.setAttribute("data-aim", "");
    this.#aimed = node;
  }
  #hit(e: PointerEvent | MouseEvent) {
    const target = e.target instanceof Element ? e.target : null;
    const spot = target?.closest<HTMLElement>("#panel [data-spot]");
    if (spot) return { node: spot, anchor: `${this.#hooks.model()?.id} ${spot.dataset.spot}` };
    // 画面の横の説明はその説明に、見出しは画面全体に付ける
    const beside = target?.closest<HTMLElement>(".note, .cause, .lead h3, figcaption > span");
    const about = beside && this.#hooks.screens().find((s) => beside.closest(".node, figure")?.contains(s.screen));
    if (about) return { node: beside.matches(".note") ? beside : about.screen, anchor: `${about.place}${about.query()} ${beside.dataset.name ?? ":host"}` };
    if (!target || target.closest("#side, .pin, .float, .turn, .tool, .option")) return null;
    for (const s of this.#hooks.screens()) {
      const box = s.screen.getBoundingClientRect();
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) continue;
      const inside = pick(s.screen, e.clientX, e.clientY);
      return { node: inside, anchor: `${s.place}${s.query()} ${nameOf(inside, s.screen)}` };
    }
    return null;
  }
  #listen() {
    window.addEventListener("pointermove", (e) => { if (this.on) this.#aim(this.#hit(e)?.node); });
    // 触る画面の中の pointerdown は、画面には渡さない。図の上では、動かすのに使うので通す
    window.addEventListener("pointerdown", (e) => { if (this.on && e.target instanceof Element && e.target.closest(".fit")) e.stopPropagation(); }, true);
    window.addEventListener("click", (e) => {
      const shell = this.#shell;
      const hit = this.on && shell ? this.#hit(e) : null;
      if (!hit || !shell) return;
      e.preventDefault();
      e.stopPropagation();
      if (this.#hooks.dragged()) return;
      if (e.target instanceof Element) this.#hooks.took(e.target, e);
      const long = new TextEncoder().encode(hit.anchor).length > LONGEST;
      const anchor = long ? `${hit.anchor.split(" ")[0]} :host` : hit.anchor;
      this.#composing = anchor;
      const drop = () => { this.#composing = null; };
      shell.compose(anchor, { x: e.pageX, y: e.pageY }).then(({ opened }) => { if (!opened) drop(); }, drop);
    }, true);
    document.addEventListener("scroll", () => this.pins(), { capture: true, passive: true });
  }
  async #join() {
    const on: Parameters<CommentsShell["customAnchors"]>[0] = {
      mode: (on) => {
        if (!on) this.#threads = [];
        this.#mode(on);
      },
      threads: (all) => { this.#threads = all; this.pins(); },
      reveal: async (id) => {
        const anchor = this.#threads.find((t) => t.id === id)?.anchor;
        if (!anchor) return;
        await this.#hooks.open(anchor);
        const node = this.find(anchor);
        if (node) this.#hooks.bring(node);
        this.pins();
      },
      composing: (open) => { if (!open) this.#composing = null; this.#aim(); this.pins(); },
    };
    const claude = await window.claude?.use("comments").then((shell) => shell?.customAnchors(on)).catch(() => undefined);
    this.#shell = claude ?? await this.#hooks.own().customAnchors(on);
    this.#hooks.ready();
    this.pins();
  }
}

const pointOf = (node: Element | null): Point | null => {
  if (!node) return null;
  const at = node.getBoundingClientRect();
  const panel = document.querySelector("body:not(.folded) #panel");
  const inPanel = panel?.contains(node);
  const box = inPanel ? panel?.querySelector(".body")?.getBoundingClientRect() : new DOMRect(0, 0, innerWidth, innerHeight);
  if (!box) return null;
  const x = Math.min(at.right - 4, box.right - 12);
  const y = at.top + 4;
  const over = panel?.getBoundingClientRect();
  const covered = !inPanel && over && x < over.right && x > over.left && y < over.bottom && y > over.top;
  return covered || x < box.left || y < box.top || y > box.bottom ? null : { x: x + scrollX, y: y + scrollY };
};
