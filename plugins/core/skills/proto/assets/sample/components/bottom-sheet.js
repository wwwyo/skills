// 下から出る紙。後ろの暗い所を押すと dismiss を知らせる
customElements.define("bottom-sheet", class extends LitElement {
  static properties = { open: { type: Boolean } };

  render() {
    return html`
      <div class="shade" @click=${() => this.dispatchEvent(new Event("dismiss"))}></div>
      <div class="sheet"><slot></slot></div>`;
  }

  static styles = css`
    :host { position: absolute; inset: 0; overflow: hidden; visibility: hidden; transition: visibility .32s; }
    :host([open]) { visibility: visible; }
    .shade { position: absolute; inset: 0; background: rgb(43 29 22 / .45); opacity: 0; transition: opacity .24s; }
    :host([open]) .shade { opacity: 1; }
    .sheet { position: absolute; inset: auto 0 0; padding: 24px var(--side) 40px; border-radius: var(--round-sheet) var(--round-sheet) 0 0; background: var(--paper); transform: translateY(105%); transition: transform .32s cubic-bezier(.2, .9, .3, 1); }
    :host([open]) .sheet { transform: none; }
  `;
});
