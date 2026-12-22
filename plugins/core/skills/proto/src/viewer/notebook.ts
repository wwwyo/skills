// proto が自分で持つコメント。どのブラウザで開いても書け、そのブラウザに残る。まとめてコピーして、作る人や agent に渡す。
// claude.ai のコメントと同じ口（CommentsShell）にしてあるので、宛先を選ぶ comments.ts は、どちらにつないでいるかを知らない
import { LitElement, html, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";
import type { Comments, CommentsShell, Point, Thread } from "./types.ts";

interface Note extends Thread { text: string }
type Handlers = Parameters<CommentsShell["customAnchors"]>[0];
const COMPOSER = "composer";
const CARD = { width: 288, height: 168 };

export class Notebook extends LitElement implements CommentsShell {
  static override properties = { notes: { state: true }, points: { state: true }, open: { state: true }, listed: { state: true }, copied: { state: true } };
  declare notes: Note[];
  declare points: Record<string, Point | null>;
  /** 開いているカード。書きかけなら id は composer */
  declare open?: { id: string; anchor: string; at: Point };
  declare listed: boolean;
  declare copied: boolean;
  #on?: Handlers;
  #draft = "";
  readonly #title: string;
  readonly #key = `proto-comments:${location.pathname}`;

  constructor(title: string) {
    super();
    this.#title = title;
    Object.assign(this, { notes: this.#load(), points: {}, listed: false, copied: false });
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
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(this.#key) ?? "[]");
      return Array.isArray(saved) ? saved.filter((n): n is Note => [n?.id, n?.anchor, n?.text].every((v) => typeof v === "string")) : [];
    } catch { return []; }
  }
  #keep(notes: Note[]) {
    this.notes = notes;
    try { localStorage.setItem(this.#key, JSON.stringify(notes)); } catch { /* 残せないブラウザでも、開いている間は使える */ }
    this.#on?.threads(notes);
  }
  #save() {
    const { open } = this;
    const text = this.#draft.trim();
    if (!open || !text) return;
    this.#keep(open.id === COMPOSER
      ? [...this.notes, { id: `${Date.now()}-${this.notes.length}`, anchor: open.anchor, text }]
      : this.notes.map((n) => (n.id === open.id ? { ...n, text } : n)));
    this.#close();
  }
  #drop(id: string) { this.#keep(this.notes.filter((n) => n.id !== id)); this.#close(); }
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
  get #letter() { return [`# コメント: ${this.#title}`, "", ...this.notes.map((n) => `- \`${n.anchor}\`: ${n.text.replace(/\s*\n\s*/g, "\n  ")}`), ""].join("\n"); }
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
  override render() {
    const { notes, open, listed } = this;
    const stacked = new Map<string, number>();
    return html`
      ${repeat(notes, (n) => n.id, (n, i) => {
        const at = this.points[n.id];
        if (!at) return nothing;
        const nth = stacked.get(n.anchor) ?? 0;
        stacked.set(n.anchor, nth + 1);
        return html`<button type="button" class="pin" style="left:${at.x - nth * 14}px;top:${at.y}px" aria-label="コメント ${i + 1}: ${n.text}" aria-expanded=${open?.id === n.id ? "true" : "false"} @click=${() => this.#show(n)}>${i + 1}</button>`;
      })}
      ${open ? this.#card(open) : nothing}
      ${listed && notes.length ? html`<section id="notebook" class="float" aria-label="コメントの一覧" @keydown=${(e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); this.listed = false; } }}>
        <ol>${notes.map((n) => html`<li><button type="button" @click=${async () => { this.listed = false; await this.#on?.reveal(n.id); }}><span>${n.text}</span><small>${n.anchor}</small></button></li>`)}</ol>
        <footer><small>このブラウザにだけ残ります</small><button type="button" class="solid" @click=${this.#copy}>${this.copied ? "コピーしました" : "全部コピー"}</button></footer>
      </section>` : nothing}`;
  }
  #card({ id, anchor, at }: { id: string; anchor: string; at: Point }) {
    const now = this.points[id] ?? at;
    const left = Math.max(10, Math.min(now.x + 14, innerWidth - CARD.width - 10));
    const top = Math.max(10, Math.min(now.y, innerHeight - CARD.height - 10));
    const written = id !== COMPOSER;
    return html`<form class="card float" style="left:${left}px;top:${top}px" aria-label="コメント"
      @submit=${(e: Event) => { e.preventDefault(); this.#save(); }}
      @keydown=${(e: KeyboardEvent) => {
        if (e.key === "Escape") { e.stopPropagation(); this.#close(); }
        // 日本語の変換を確定する Enter では送らない
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.isComposing) { e.preventDefault(); this.#save(); }
      }}>
      <textarea aria-label="コメントの文" placeholder="気になったこと" .value=${this.#draft} @input=${(e: Event) => { this.#draft = (e.target as HTMLTextAreaElement).value; this.requestUpdate(); }}></textarea>
      <small>${anchor}</small>
      <footer>${written ? html`<button type="button" @click=${() => this.#drop(id)}>消す</button>` : nothing}<i></i><button type="button" @click=${this.#close}>やめる</button><button class="solid" ?disabled=${!this.#draft.trim()}>残す</button></footer>
    </form>`;
  }
}
customElements.define("proto-notebook", Notebook);
