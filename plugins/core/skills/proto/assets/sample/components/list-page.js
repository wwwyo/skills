// 一覧の画面の枠。行は中に、上に重ねる物は slot="over" に入れる
customElements.define("list-page", class extends LitElement {
  static properties = { note: {} };

  render() {
    return html`
      <div class="scroll">
        <header>
          <h1>買い物リスト</h1>
          <p>${this.note}</p>
        </header>
        <slot></slot>
      </div>
      <slot name="over"></slot>`;
  }

  static styles = css`
    :host { position: relative; height: 100%; overflow: hidden; background: var(--paper); }
    .scroll { height: 100%; overflow-y: auto; scrollbar-width: none; }
    header { padding: 44px var(--side) 16px; }
    h1 { font-size: var(--text-title); line-height: 1.2; }
    p { margin-top: 4px; color: var(--quiet); }
  `;
});
