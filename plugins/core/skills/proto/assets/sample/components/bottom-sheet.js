// 下から出る紙。後ろの暗い所を押すと dismiss を知らせる
customElements.define("bottom-sheet", class extends LitElement {
  static properties = { open: { type: Boolean } };

  render() {
    return html`
      <div class="shade" @click=${() => this.dispatchEvent(new Event("dismiss"))}></div>
      <div class="sheet"><slot></slot></div>`;
  }

  // 開いたら最初の欄かボタンへ、閉じたら開く前にいた所へ、入力する先を移す
  updated(changed) {
    // 開いた姿で始まる画面では、入力する先を動かさない
    const first = !this.shown;
    this.shown = true;
    if (first || !changed.has("open")) return;
    if (this.open) {
      this.from = this.getRootNode().activeElement;
      this.querySelector("input, button")?.focus({ preventScroll: true });
    } else if (this.contains(this.getRootNode().activeElement)) this.from?.focus({ preventScroll: true });
  }

  static styles = css`
    :host { position: absolute; inset: 0; overflow: hidden; visibility: hidden; transition: visibility .32s; }
    :host([open]) { visibility: visible; transition: none; }
    .shade { position: absolute; inset: 0; background: rgb(43 29 22 / .45); opacity: 0; transition: opacity .24s; }
    :host([open]) .shade { opacity: 1; }
    .sheet { position: absolute; inset: auto 0 0; padding: 24px var(--side) 40px; border-radius: var(--round-sheet) var(--round-sheet) 0 0; background: var(--paper); transform: translateY(105%); transition: transform .32s cubic-bezier(.2, .9, .3, 1); }
    :host([open]) .sheet { transform: none; }
  `;
});
