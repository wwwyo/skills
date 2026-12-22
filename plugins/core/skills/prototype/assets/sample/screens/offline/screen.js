prototype({
  title: "電波が無くても足せる",

  view: (s) => listScreen(s, {
    notice: s.items.some((i) => i.waiting) && html`
      <div class="notice" data-key="notice" data-meets="tell" data-doc="ボタンは、待てない人のため"><span>まだ家族に届いていません</span><button data-do="resend">送り直す</button></div>`,
    row: (i) => (i.waiting ? html`<span class="state" data-meets="keep">まだ</span>` : i.sent && html`<span class="state" data-meets="resend">届いた</span>`),
    over: html`
      <button class="add" data-key="add" data-do="open" data-meets="add" data-doc="片手の親指が届く右下に、いつも出す">足す</button>
      <div class="shade ${s.sheet ? "open" : ""}" data-key="shade" data-do="close"></div>
      <form class="sheet ${s.sheet ? "open" : ""}" data-key="sheet" data-do="save">
        <label for="draft">何を買う？</label>
        <input id="draft" data-bind="draft" value="${s.draft}" placeholder="牛乳" autocomplete="off" data-doc="閉じても、書きかけは残す">
        <button type="submit">入れる</button>
      </form>`,
  }),

  act: {
    open: (s) => { s.sheet = true; },
    close: (s) => { s.sheet = false; },
    save: (s) => {
      const name = s.draft.trim();
      if (!name) return;
      s.items.push(item(name, { id: `${s.items.length}-${name}`, waiting: s.offline }));
      s.draft = "";
      s.sheet = false;
    },
    toggle: (s, id) => { const hit = s.items.find((i) => i.id === id); hit.done = !hit.done; },
    resend: (s) => { s.offline = false; s.items.forEach((i) => { i.sent = i.waiting; i.waiting = false; }); },
  },

  flows: [
    {
      id: "first", title: "はじめて足す", as: "はじめて開く",
      start: { items: [], sheet: false, draft: "", offline: false },
      steps: [
        { do: "open", as: "「足す」を押す" },
        { set: { draft: "牛乳" }, as: "牛乳と打つ" },
        { do: "save", as: "「入れる」を押す", id: "added" },
      ],
    },
    {
      id: "nosignal", title: "電波が無い店で足す", as: "ごみ袋と打ったところ",
      start: { items: [item("牛乳")], sheet: true, draft: "ごみ袋", offline: true },
      steps: [
        { do: "save", as: "「入れる」を押す", id: "waiting" },
        { do: "resend", auto: true, as: "電波が戻る" },
      ],
    },
    {
      id: "retry", title: "待たずに送る", from: "nosignal/waiting",
      steps: [{ do: "resend", as: "「送り直す」を押す" }],
    },
  ],

  css: `
    .waiting .box { border-style: dashed; }
    .notice { display: flex; align-items: center; gap: 12px; margin: 0 24px 12px; padding: 12px 14px; border-radius: 12px; background: var(--butter); font-size: 15px; }
    .notice button { flex: none; min-height: 44px; padding: 0 12px; font-weight: 700; color: var(--tomato); }
    .add { position: absolute; right: 24px; bottom: 32px; min-width: 96px; height: 60px; border-radius: 30px; background: var(--tomato); color: #fff; font-weight: 700; font-size: 19px; transition: transform .12s; }
    .add:active { transform: scale(.94); }
    li .state { flex: none; margin-left: auto; color: var(--quiet); font-size: 14px; }
    .sheet label { grid-column: 1 / -1; font-weight: 700; }
    .sheet input { min-width: 0; height: 54px; padding: 0 16px; border-radius: 14px; background: var(--field); }
  `,
});
