// proto が自分で持つコメント。どのブラウザで開いても書ける。proto serve で開いていれば置き場に残って agent が読み、
// HTML だけを開いていればそのブラウザに残るので、まとめてコピーして渡す。
// claude.ai のコメントと同じ口（CommentsShell）にしてあるので、宛先を選ぶ comments.ts は、どちらにつないでいるかを知らない
import { LitElement, html, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { icon } from "./icons.ts";
import type { Comments, CommentsShell, Point, Thread } from "./types.ts";

interface Note extends Thread { text: string; done?: boolean }
type Handlers = Parameters<CommentsShell["customAnchors"]>[0];
const COMPOSER = "composer";
const CARD = { width: 288, height: 168 };

export class Notebook extends LitElement implements CommentsShell {
  static override properties = { notes: { state: true }, points: { state: true }, open: { state: true }, listed: { state: true }, copied: { state: true }, waiting: { state: true } };
  declare notes: Note[];
  declare points: Record<string, Point | null>;
  /** 開いているカード。書きかけなら id は composer */
  declare open?: { id: string; anchor: string; at: Point };
  declare listed: boolean;
  declare copied: boolean;
  /** まだ置き場に届いていない変更。文が空なら消す */
  declare waiting: Note[];
  #on?: Handlers;
  #draft = "";
  readonly #title: string;
  readonly #key = `proto-comments:${location.pathname}`;

  constructor(title: string) {
    super();
    this.#title = title;
    Object.assign(this, { notes: this.#load(), points: {}, listed: false, copied: false, waiting: [] });
    if (window.protoServed !== undefined) void this.#follow(window.protoServed);
  }
  protected override createRenderRoot() { return this; }

  // ---- comments.ts から呼ばれる口
  async customAnchors(on: Handlers): Promise<Comments> {
    this.#on = on;
    on.threads(this.notes);
    return {
      placed: (points) => { this.points = points; },
      compose: async (anchor, at) => {
        // 書きかけのまま別の要素を選んだら、文はそのままで宛先だけを替える
        if (this.open?.id !== COMPOSER) this.#draft = "";
        this.open = { id: COMPOSER, anchor, at };
        this.listed = false;
        await this.updateComplete;
        this.querySelector("textarea")?.focus();
        return { opened: true };
      },
      exitMode: () => { if (this.open?.id === COMPOSER) this.#close(); },
    };
  }

  /** 右上の件数から、一覧を開け閉めする */
  list() { this.listed = !this.listed; this.open = undefined; }
  protected override updated() { this.dispatchEvent(new Event("change")); }

  // ---- 残す
  #load(): Note[] {
    if (window.protoServed !== undefined) return [];
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(this.#key) ?? "[]");
      return Array.isArray(saved) ? saved.filter((n): n is Note => [n?.id, n?.anchor, n?.text].every((v) => typeof v === "string")) : [];
    } catch { return []; }
  }
  #keep(notes: Note[], changed: Note) {
    this.notes = notes;
    if (window.protoServed !== undefined) {
      this.waiting = [...this.waiting.filter((n) => n.id !== changed.id), changed];
      void this.#send();
    } else try { localStorage.setItem(this.#key, JSON.stringify(notes)); } catch { /* 残せないブラウザでも、開いている間は使える */ }
    this.#on?.threads(notes);
  }
  /** 置き場とそろえる。止まっている間に書いた物は、つながった時に送る */
  async #send(): Promise<string | undefined> {
    try {
      let answer: { version: string; notes: Note[] } | undefined;
      const ask = async (body?: Note) => {
        const res = await fetch("/comments", body && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        if (!res.ok) throw new Error(await res.text());
        answer = await res.json();
      };
      for (const note of this.waiting) {
        await ask(note);
        this.waiting = this.waiting.filter((n) => n !== note);
      }
      const asked = this.notes;
      if (!answer) await ask();
      // 待っている間に書き足した物を消さない
      if (!answer || this.waiting.length || asked !== this.notes) return undefined;
      if (JSON.stringify(answer.notes) !== JSON.stringify(this.notes)) {
        this.notes = answer.notes;
        this.#on?.threads(this.notes);
      }
      return answer.version;
    } catch { return undefined; }
  }
  /** agent がファイルを直したら開き直す。書きかけの間は待つ */
  async #follow(version: string) {
    for (;;) {
      const now = document.hidden ? undefined : await this.#send();
      if (now !== undefined && now !== version && !this.open && !this.waiting.length) return location.reload();
      await new Promise((done) => setTimeout(done, 1500));
    }
  }
  #save() {
    const { open } = this;
    const text = this.#draft.trim();
    if (!open || !text) return;
    const fresh = open.id === COMPOSER;
    const note = { id: fresh ? Date.now().toString(36) : open.id, anchor: open.anchor, text };
    this.#keep(fresh ? [...this.notes, note] : this.notes.map((n) => (n.id === note.id ? note : n)), note);
    this.#close();
  }
  #drop(id: string) {
    this.#keep(this.notes.filter((n) => n.id !== id), { id, anchor: "", text: "" });
    this.#close();
  }
  /** まだ対応していない物 */
  get left() { return this.notes.filter((n) => !n.done); }
  #close() {
    const composing = this.open?.id === COMPOSER;
    this.open = undefined;
    this.#draft = "";
    if (composing) this.#on?.composing(false);
  }
  #show(note: Note) {
    this.#draft = note.text;
    this.listed = false;
    this.open = { id: note.id, anchor: note.anchor, at: this.points[note.id] ?? { x: innerWidth / 2, y: innerHeight / 3 } };
  }
  /** 渡す形。宛先は、そのまま render の ref になる */
  get #letter() { return [`# Comments: ${this.#title}`, "", ...this.left.map((n) => `- \`${n.anchor}\`: ${n.text.replace(/\s*\n\s*/g, "\n  ")}`), ""].join("\n"); }
  async #copy() {
    const text = this.#letter;
    try { await navigator.clipboard.writeText(text); } catch {
      const area = document.body.appendChild(Object.assign(document.createElement("textarea"), { value: text }));
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    this.copied = true;
    setTimeout(() => { this.copied = false; }, 1600);
  }

  // ---- 見た目
  protected override willUpdate() {
    // 閉じた物は写しを残して、出た時の動きを逆にたどって消す
    for (const [name, on] of [[".card", this.open], ["#notebook", this.listed && this.notes.length]] as const) {
      const node = on ? null : this.querySelector<HTMLElement>(name);
      if (!node || matchMedia("(prefers-reduced-motion: reduce)").matches) continue;
      const ghost = node.cloneNode(true) as HTMLElement;
      const [from, to] = [node, ghost].map((n) => n.querySelector("textarea"));
      if (from && to) to.value = from.value;
      ghost.inert = true;
      ghost.style.animation = "none";
      document.body.append(ghost);
      void ghost.animate({ opacity: 0, transform: "scale(.92)" }, { duration: 160, easing: "ease-in" }).finished.then(() => ghost.remove());
    }
  }
  override render() {
    const { notes, open, listed } = this;
    const stacked = new Map<string, number>();
    return html`
      ${repeat(notes, (n) => n.id, (n, i) => {
        const at = this.points[n.id];
        if (!at) return nothing;
        const nth = stacked.get(n.anchor) ?? 0;
        stacked.set(n.anchor, nth + 1);
        return html`<button type="button" class="pin ${n.done ? "done" : ""}" style="left:${at.x - nth * 14}px;top:${at.y}px" aria-label="${n.done ? "Resolved comment" : "Comment"} ${i + 1}: ${n.text}" aria-expanded=${open?.id === n.id ? "true" : "false"} @click=${() => this.#show(n)}>${n.done ? icon("check") : i + 1}</button>`;
      })}
      ${open ? this.#card(open) : nothing}
      ${listed && notes.length ? html`<section id="notebook" class="float" aria-label="Comments" @keydown=${(e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); this.listed = false; } }}>
        <ol>${notes.map((n) => html`<li class=${n.done ? "done" : ""}><button type="button" @click=${async () => { this.listed = false; await this.#on?.reveal(n.id); }}><span>${n.text}</span><small>${n.done ? "Resolved · " : ""}${n.anchor}</small></button></li>`)}</ol>
        <footer><small role="status">${this.waiting.length ? "serve is not running. Saves when it is back" : window.protoServed === undefined ? "Saved in this browser only" : "Saved to the project"}</small><button type="button" class="solid" ?disabled=${!this.left.length} @click=${this.#copy}>${this.copied ? "Copied" : "Copy all"}</button></footer>
      </section>` : nothing}`;
  }
  #card({ id, anchor, at }: { id: string; anchor: string; at: Point }) {
    const now = this.points[id] ?? at;
    const left = Math.max(10, Math.min(now.x + 14, innerWidth - CARD.width - 10));
    const top = Math.max(10, Math.min(now.y, innerHeight - CARD.height - 10));
    const written = id !== COMPOSER;
    return html`<form class="card float" style="left:${left}px;top:${top}px" aria-label="Comment"
      @submit=${(e: Event) => { e.preventDefault(); this.#save(); }}
      @keydown=${(e: KeyboardEvent) => {
        if (e.key === "Escape") { e.stopPropagation(); this.#close(); }
        // 日本語の変換を確定する Enter では送らない
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.isComposing) { e.preventDefault(); this.#save(); }
      }}>
      <textarea aria-label="Comment text" placeholder="Add a comment" .value=${this.#draft} @input=${(e: Event) => { this.#draft = (e.target as HTMLTextAreaElement).value; this.requestUpdate(); }}></textarea>
      <small>${anchor}</small>
      <footer>${written ? html`<button type="button" @click=${() => this.#drop(id)}>Delete</button>` : nothing}<i></i><button type="button" @click=${this.#close}>Cancel</button><button class="solid" ?disabled=${!this.#draft.trim()}>Save</button></footer>
    </form>`;
  }
}
customElements.define("proto-notebook", Notebook);
