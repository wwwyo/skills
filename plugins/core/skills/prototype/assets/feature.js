// 見本: 買い物リスト。feature ごとに、このファイルと app.css だけを書き換える。
window.FEATURE = {
  title: "買い物リスト",
  note: "画面を押すと、その状態から触れます。青い枠は次に押す所です。",
  size: [390, 780],

  // 1つのコード。どの画面も、ここに状態を入れて描く
  view: (s) => html`
    <main class="screen">
      <header>
        <h1>買い物リスト</h1>
        <p>${s.items.length ? `のこり ${s.items.filter((i) => !i.done).length}つ` : "今日の買い物"}</p>
      </header>
      ${s.offline && s.items.some((i) => i.waiting) &&
        html`<div class="notice" data-key="notice"><span>電波が無いので、まだ家族に届いていません</span><button data-do="retry">送り直す</button></div>`}
      ${s.items.length
        ? html`<ul data-key="list">${s.items.map((i) => html`
            <li data-key="${i.id}" class="${i.done ? "done" : ""} ${i.waiting ? "waiting" : ""}">
              <button data-do="toggle" data-arg="${i.id}" aria-pressed="${String(i.done)}"><span class="box"></span><span class="name">${i.name}</span></button>
            </li>`)}</ul>`
        : html`<div class="empty" data-key="empty"><b>まだ何もありません</b><span>足すと、家族のスマホにも出ます</span></div>`}
      ${s.items.some((i) => i.done) && html`<button class="clear" data-key="clear" data-do="clear">買った物を片付ける</button>`}
      <button class="add" data-key="add" data-do="open">足す</button>
      <div class="shade ${s.sheet ? "open" : ""}" data-key="shade" data-do="close"></div>
      <form class="sheet ${s.sheet ? "open" : ""}" data-key="sheet" data-do="save">
        <label for="draft">何を買う？</label>
        <input id="draft" data-bind="draft" value="${s.draft}" placeholder="牛乳" autocomplete="off">
        <button type="submit">入れる</button>
      </form>
      <div class="toast ${s.toast.open ? "open" : ""}" data-key="toast"><span>「${s.toast.name}」を買った</span><button data-do="undo">元に戻す</button></div>
    </main>`,

  // 押した時に状態がどう変わるか。s は写しなので直接書き換えてよい
  act: {
    open: (s) => { s.sheet = true; },
    close: (s) => { s.sheet = false; },
    save: (s) => {
      const name = s.draft.trim();
      if (!name) return;
      s.items.push({ id: `i${s.items.length + 1}-${name}`, name, done: false, waiting: s.offline });
      s.draft = "";
      s.sheet = false;
    },
    toggle: (s, id, later) => {
      const item = s.items.find((i) => i.id === id);
      item.done = !item.done;
      s.toast = { open: item.done, name: item.name, id };
      if (item.done) later(4000, "hideToast");
    },
    undo: (s) => { s.items.find((i) => i.id === s.toast.id).done = false; s.toast.open = false; },
    hideToast: (s) => { s.toast.open = false; },
    clear: (s) => { s.items = s.items.filter((i) => !i.done); s.toast.open = false; },
    retry: (s) => { s.offline = false; s.items.forEach((i) => { i.waiting = false; }); },
  },

  // 流れ。start から順に act を当てて、俯瞰の画面を全部作る
  flows: [
    {
      id: "add", title: "はじめて足す", note: "何も無い所から、1つ入るまで",
      start: { items: [], sheet: false, draft: "", toast: { open: false }, offline: false },
      steps: [
        { do: "open", as: "「足す」を押す" },
        { set: { draft: "牛乳" }, as: "牛乳と打つ" },
        { do: "save", as: "「入れる」を押す" },
      ],
    },
    {
      id: "buy", title: "買ったら消す", note: "店の中で、片手で消していく",
      start: {
        items: ["牛乳", "卵", "食パン", "玉ねぎ"].map((name, n) => ({ id: `b${n}`, name, done: n === 3, waiting: false })),
        sheet: false, draft: "", toast: { open: false }, offline: false,
      },
      steps: [
        { do: "toggle", arg: "b1", as: "「卵」を押す" },
        { do: "undo", as: "押し間違いを元に戻す" },
      ],
    },
    {
      id: "clear", title: "元に戻さずに片付ける", from: "buy/2",
      steps: [
        { do: "hideToast", auto: true, as: "4秒たつ" },
        { do: "clear", as: "「買った物を片付ける」を押す" },
      ],
    },
    {
      id: "offline", title: "電波が無い店で足す", note: "書いた物は消えず、後で届く",
      start: {
        items: [{ id: "o0", name: "牛乳", done: false, waiting: false }],
        sheet: true, draft: "ごみ袋", toast: { open: false }, offline: true,
      },
      steps: [
        { do: "save", as: "「入れる」を押す" },
        { do: "retry", as: "「送り直す」を押す" },
      ],
    },
  ],
};
