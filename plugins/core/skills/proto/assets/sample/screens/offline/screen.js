customElements.define("screen-offline", class extends LitElement {
  static properties = { items: {}, done: {}, waiting: {}, sent: {}, adding: {}, draft: {}, offline: {} };

  render() {
    const { items, done, waiting, sent, adding, draft } = this;
    return html`
      <list-page id="page" note=${items.length ? `のこり ${items.length - done.length}つ` : "今日の買い物"}>
        ${waiting.length ? html`
          <div id="notice" data-meets="tell" data-doc="ボタンは、待てない人のため">
            <span>まだ家族に届いていません</span><button id="resend" @click=${this.resend}>送り直す</button>
          </div>` : nothing}

        ${repeat(items, (i) => i.id, (i) => html`
          <item-row id=${i.id} name=${i.name} ?done=${done.includes(i.id)} ?waiting=${waiting.includes(i.id)} @click=${() => this.toggle(i.id)}>
            ${waiting.includes(i.id) ? html`<span class="state" data-meets="keep">まだ</span>`
              : sent.includes(i.id) ? html`<span class="state" data-meets="resend">届いた</span>` : nothing}
          </item-row>`)}
        ${items.length ? nothing : html`<p id="empty"><b>まだ何もありません</b><br>足すと、家族のスマホにも出ます</p>`}

        <button slot="over" id="add" @click=${() => { this.adding = true; }} data-meets="add" data-doc="片手の親指が届く右下に、いつも出す">足す</button>
        <bottom-sheet slot="over" id="sheet" ?open=${adding} @dismiss=${() => { this.adding = false; }}>
          <form @submit=${this.save}>
            <label for="draft">何を買う？</label>
            <input id="draft" .value=${draft} @input=${(e) => { this.draft = e.target.value; }} placeholder="牛乳" autocomplete="off" data-doc="閉じても、書きかけは残す">
            <button id="save" class="primary">入れる</button>
          </form>
        </bottom-sheet>
      </list-page>`;
  }

  save(e) {
    e.preventDefault();
    const name = this.draft.trim();
    if (!name) return;
    // もう並んでいる物は増やさず、買い直す物に戻す
    if (this.items.some((i) => i.id === name)) this.done = this.done.filter((id) => id !== name);
    else {
      this.items = [...this.items, item(name)];
      if (this.offline) this.waiting = [...this.waiting, name];
    }
    this.draft = "";
    this.adding = false;
  }
  toggle(id) { this.done = this.done.includes(id) ? this.done.filter((other) => other !== id) : [...this.done, id]; }
  resend() {
    this.offline = false;
    this.sent = [...this.sent, ...this.waiting];
    this.waiting = [];
  }

  static styles = css`
    #notice { display: flex; align-items: center; gap: 12px; margin: 0 24px 12px; padding: 12px 14px; border-radius: 12px; background: var(--butter); font-size: var(--text-note); }
    #notice button { flex: none; min-height: 44px; padding: 0 12px; font-weight: 700; color: var(--tomato); }
    .state { color: var(--quiet); }
    #empty { padding: 120px var(--side); text-align: center; color: var(--quiet); }
    #empty b { color: var(--ink); font-size: var(--text-head); }
    #add { position: absolute; right: 24px; bottom: 32px; min-width: 96px; height: 60px; border-radius: 30px; background: var(--tomato); color: #fff; font-weight: 700; font-size: 19px; transition: transform .12s; }
    #add:active { transform: scale(.94); }
    form { display: grid; grid-template-columns: 1fr auto; gap: 10px; }
    label { grid-column: 1 / -1; font-weight: 700; }
    input { min-width: 0; height: 54px; padding: 0 16px; border-radius: var(--round); background: var(--field); }
  `;
});
