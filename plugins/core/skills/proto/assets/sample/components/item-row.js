const item = (name) => ({ id: name, name });

// 一覧の1行。行の右端に足す物は中に入れる
customElements.define("item-row", class extends LitElement {
  static properties = { name: {}, done: { type: Boolean }, waiting: { type: Boolean } };

  render() {
    return html`<button aria-pressed=${String(Boolean(this.done))}><span class="box"></span><span class="name">${this.name}</span><slot></slot></button>`;
  }

  static styles = css`
    :host { margin: 0 24px; border-bottom: 1px solid var(--line); animation: arrive .28s ease-out; }
    button { display: flex; align-items: center; gap: 14px; width: 100%; min-height: 60px; padding: 8px 0; text-align: start; }
    .box { flex: none; width: 26px; height: 26px; border: 2px solid var(--quiet); border-radius: var(--round-small); transition: background .18s, border-color .18s, transform .18s; }
    .name { background: linear-gradient(currentColor, currentColor) 0 55% / 0 2px no-repeat; transition: background-size .28s ease-out, color .28s; }
    slot { display: block; flex: none; margin-left: auto; font-size: 14px; }
    :host([done]) .box { background: var(--leaf); border-color: var(--leaf); transform: scale(.86); }
    :host([done]) .name { color: var(--quiet); background-size: 100% 2px; }
    :host([waiting]) .box { border-style: dashed; }
    @keyframes arrive { from { opacity: 0; transform: translateY(10px); } }
  `;
});
