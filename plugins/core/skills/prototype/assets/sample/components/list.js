// 一覧の画面。over にはその上に重ねる物、meets には部品ごとの data-meets を渡す
const listScreen = (s, { notice, row, over, meets = {} } = {}) => html`
  <main class="screen">
    <header>
      <h1>買い物リスト</h1>
      <p data-meets="${meets.left}">${s.items.length ? `のこり ${s.items.filter((i) => !i.done).length}つ` : "今日の買い物"}</p>
    </header>
    ${notice}
    ${s.items.length
      ? html`<ul data-key="list">${s.items.map((i) => itemRow(i, { meets: meets.row, extra: row?.(i) }))}</ul>`
      : html`<div class="empty" data-key="empty"><b>まだ何もありません</b><span>足すと、家族のスマホにも出ます</span></div>`}
    ${over}
  </main>`;
