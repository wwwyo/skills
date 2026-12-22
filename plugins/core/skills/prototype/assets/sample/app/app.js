// いまのアプリ。どの機能も使う画面の部品をここに置く。
window.APP = {
  title: "買い物リスト",
  size: [390, 780],

  // 画面ごとに切り替えられる条件。先頭がふだんの姿。選んだ名前は :host([data-theme="dark"]) のように CSS からも見える
  conditions: {
    theme: { light: { title: "ライト" }, dark: { title: "ダーク" } },
    width: { phone: { title: "スマホ" }, small: { title: "小さいスマホ", size: [320, 568] }, tablet: { title: "タブレット", size: [768, 1024] } },
    text: {
      usual: { title: "ふつうの文字" },
      long: {
        title: "長い文字",
        start: (s) => {
          s.items = s.items.map((i) => ({ ...i, name: { 牛乳: "低脂肪の牛乳（赤いパックのほう、1リットルを2本）", 卵: "卵 10個入り、割れていないか見てから" }[i.name] ?? i.name }));
        },
      },
    },
  },
};

const item = (name, more) => ({ id: name, name, done: false, waiting: false, ...more });

// 一覧の画面。over にはその上に重ねる物、meets には部品ごとの要件を渡す
const listScreen = (s, { notice, row, over, meets = {} } = {}) => html`
  <main class="screen">
    <header>
      <h1>買い物リスト</h1>
      <p data-meets="${meets.left}">${s.items.length ? `のこり ${s.items.filter((i) => !i.done).length}つ` : "今日の買い物"}</p>
    </header>
    ${notice}
    ${s.items.length
      ? html`<ul data-key="list">${s.items.map((i) => html`
          <li data-key="${i.id}" class="${i.done ? "done" : ""} ${i.waiting ? "waiting" : ""}">
            <button data-do="toggle" data-arg="${i.id}" data-meets="${meets.row}" aria-pressed="${String(i.done)}"><span class="box"></span><span class="name">${i.name}</span>${row?.(i)}</button>
          </li>`)}</ul>`
      : html`<div class="empty" data-key="empty"><b>まだ何もありません</b><span>足すと、家族のスマホにも出ます</span></div>`}
    ${over}
  </main>`;
