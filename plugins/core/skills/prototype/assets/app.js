// いまのアプリ。どの prototype も使う画面の部品をここに置き、prototype を足したら prototypes に並べる。
window.APP = {
  title: "買い物リスト",
  size: [390, 780],
  prototypes: ["strike", "offline"],
};

const item = (name, more) => ({ id: name, name, done: false, waiting: false, ...more });

// 一覧の画面。over には、その上に重ねる物を渡す
const listScreen = (s, { notice, row, over } = {}) => html`
  <main class="screen">
    <header>
      <h1>買い物リスト</h1>
      <p>${s.items.length ? `のこり ${s.items.filter((i) => !i.done).length}つ` : "今日の買い物"}</p>
    </header>
    ${notice}
    ${s.items.length
      ? html`<ul data-key="list">${s.items.map((i) => html`
          <li data-key="${i.id}" class="${i.done ? "done" : ""} ${i.waiting ? "waiting" : ""}">
            <button data-do="toggle" data-arg="${i.id}" aria-pressed="${String(i.done)}"><span class="box"></span><span class="name">${i.name}</span>${row?.(i)}</button>
          </li>`)}</ul>`
      : html`<div class="empty" data-key="empty"><b>まだ何もありません</b><span>足すと、家族のスマホにも出ます</span></div>`}
    ${over}
  </main>`;
