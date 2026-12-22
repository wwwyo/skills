customElements.define("screen-strike", class extends LitElement {
  static properties = { undo: {}, items: {}, done: {}, last: {}, toast: {}, asking: {} };

  render() {
    const { undo, items, done, toast, asking } = this;
    const last = items.find((i) => i.id === this.last)?.name;
    return html`
      <list-page id="page" note="のこり ${items.length - done.length}つ" data-meets="left">
        ${repeat(items, (i) => i.id, (i) => html`
          <item-row id=${i.id} name=${i.name} ?done=${done.includes(i.id)} @click=${() => this.toggle(i.id)}
            data-meets=${undo === "C" ? nothing : "tap"} data-doc="行のどこを押しても効く。もう一度押すと、聞かずに戻る">${undo === "B" && done.includes(i.id)
              ? html`<span class="back" data-meets="back">戻す</span>` : nothing}</item-row>`)}

        ${items.length ? nothing : html`<p id="empty">ぜんぶ買えました</p>`}

        ${done.length ? html`<button id="clear" @click=${this.clear} data-meets="tidy" data-doc="消した物が1つでもある時だけ出る">買った物を片付ける</button>` : nothing}

        ${undo === "A" ? html`
          <div slot="over" id="toast" class=${toast ? "open" : ""} ${toast ? after(4000, () => { this.toast = false; }, this.last) : nothing}
            data-doc="4秒で消える。続けて別の物を消したら中身が替わり、4秒を数え直す。戻せるのは最後に消した1つ">
            <span>「${last}」を買った</span><button id="restore" @click=${() => this.toggle(this.last)} data-meets="back">元に戻す</button>
          </div>` : nothing}

        ${undo === "C" ? html`
          <bottom-sheet slot="over" id="ask" ?open=${asking} @dismiss=${this.cancel}>
            <b>「${last}」を消しますか？</b>
            <button id="confirm" class="primary" @click=${this.confirm}>消す</button>
            <button id="cancel" class="plain" @click=${this.cancel} data-meets="back">やめる</button>
          </bottom-sheet>` : nothing}
      </list-page>`;
  }

  toggle(id) {
    if (this.done.includes(id)) {
      this.done = this.done.filter((other) => other !== id);
      if (id === this.last) this.toast = false;
      return;
    }
    this.last = id;
    if (this.undo === "C") {
      this.asking = true;
    } else {
      this.done = [...this.done, id];
      this.toast = this.undo === "A";
    }
  }
  confirm() {
    // 閉じる動きの間に、もう一度押しても増やさない
    if (!this.asking) return;
    this.done = [...this.done, this.last];
    this.asking = false;
  }
  cancel() { this.asking = false; }
  clear() {
    this.items = this.items.filter((i) => !this.done.includes(i.id));
    this.done = [];
    this.toast = false;
  }

  static styles = css`
    #empty { padding: 120px var(--side); text-align: center; font-size: var(--text-head); }
    #clear { display: block; min-height: 48px; margin: 8px 24px; padding: 0; color: var(--leaf); font-weight: 700; }
    .back { display: block; padding: 6px 12px; border-radius: 10px; background: var(--mint); color: var(--leaf); font-size: var(--text-note); font-weight: 700; }
    #toast { position: absolute; inset: auto 24px 108px; display: flex; align-items: center; justify-content: space-between; padding: 6px 8px 6px 18px; border-radius: var(--round); background: var(--bar); color: #fff; opacity: 0; visibility: hidden; transform: translateY(12px); transition: opacity .2s, transform .2s, visibility .2s; }
    #toast.open { opacity: 1; visibility: visible; transform: none; }
    #toast span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #toast button { flex: none; min-height: 44px; padding: 0 12px; color: #ffc9a8; font-weight: 700; }
    #ask b { display: block; font-size: 19px; }
    #ask button { width: 100%; margin-top: 10px; }
  `;
});
