// 見本2: 決める所が無い prototype
prototype("offline", {
  title: "電波が無くても足せる",
  why: "地下のスーパーは電波が入らない。書いたはずの物が消えると、家族が買えずに帰ってくる。",
  requirements: {
    add: "1つ足すのに、押すのは2回と文字だけ",
    keep: "電波が無くても、書いた物は消えない",
    tell: "まだ家族に届いていないことが分かる",
    resend: "電波が戻ったら届く",
  },

  view: (s) => listScreen(s, {
    notice: s.items.some((i) => i.waiting) && html`
      <div class="notice" data-key="notice" data-doc="電波が戻れば勝手に送る。待てない時だけ押す"><span>まだ家族に届いていません</span><button data-do="resend">送り直す</button></div>`,
    over: html`
      <button class="add" data-key="add" data-do="open" data-doc="片手の親指が届く右下に、いつも出す">足す</button>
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
    resend: (s) => { s.offline = false; s.items.forEach((i) => { i.waiting = false; }); },
  },

  flows: [
    {
      id: "first", title: "はじめて足す", note: "何も無い所から、1つ入るまで",
      start: { items: [], sheet: false, draft: "", offline: false },
      steps: [
        { do: "open", as: "「足す」を押す" },
        { set: { draft: "牛乳" }, as: "牛乳と打つ" },
        { do: "save", as: "「入れる」を押す", id: "added", meets: ["add"] },
      ],
    },
    {
      id: "nosignal", title: "電波が無い店で足す", note: "地下の売り場に入ってから思い出した",
      start: { items: [item("牛乳")], sheet: true, draft: "ごみ袋", offline: true },
      steps: [
        { do: "save", as: "「入れる」を押す", id: "waiting", meets: ["keep", "tell"] },
        { do: "resend", auto: true, as: "電波が戻る", meets: ["resend"] },
      ],
    },
    {
      id: "retry", title: "待たずに送る", from: "nosignal/waiting",
      steps: [{ do: "resend", as: "「送り直す」を押す" }],
    },
  ],
});
