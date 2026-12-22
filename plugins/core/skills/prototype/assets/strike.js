// 見本1: 決める所（A・B・C）がある prototype
prototype("strike", {
  title: "買った物を消す",
  why: "店の中では片手がかごでふさがっていて、画面を見る時間も短い。消すのに迷ったり、押し間違えて買い忘れたりしたくない。",
  requirements: {
    tap: "片手で1回押すだけで消せる",
    left: "あと何を買うかが、いつもすぐ分かる",
    back: "押し間違えても、その場で戻せる",
    tidy: "消した物をまとめて片付けられる",
  },

  // 案ごとの違いは、状態の undo に入る A・B・C を見て描き分ける
  choices: [{
    id: "undo",
    title: "押し間違えた時の戻し方",
    pick: "A",
    options: {
      A: { title: "下に「元に戻す」を出す", note: "止まらずに次を押せる。4秒で消えるので、遅れて気付いた時は線の引かれた行をもう一度押す。" },
      B: { title: "行の中に「戻す」を出す", note: "押した所のすぐ横で戻せて、ずっと残る。買い終わる頃には一覧がにぎやかになる。" },
      C: { title: "消す前に聞く", note: "間違いは一番減る。1つ消すたびに2回押すので、「1回で消せる」は満たせない。" },
    },
  }],

  view: (s) => listScreen(s, {
    row: (i) => s.undo === "B" && i.done && html`<span class="back" data-doc="行のどこを押しても戻る。文字は押せると伝えるための物">戻す</span>`,
    over: html`
      ${s.items.some((i) => i.done) && html`<button class="clear" data-key="clear" data-do="clear" data-doc="消した物が1つでもある時だけ出る">買った物を片付ける</button>`}
      ${s.undo === "A" && html`
        <div class="toast ${s.toast ? "open" : ""}" data-key="toast" data-doc="4秒で消える。続けて別の物を消したら、中身が新しい物に変わる">
          <span>「${s.last}」を買った</span><button data-do="undo">元に戻す</button>
        </div>`}
      ${s.undo === "C" && html`
        <div class="shade ${s.asking ? "open" : ""}" data-key="shade" data-do="cancel"></div>
        <div class="sheet ${s.asking ? "open" : ""}" data-key="ask">
          <b>「${s.last}」を消しますか？</b>
          <button data-do="confirm">消す</button><button class="plain" data-do="cancel">やめる</button>
        </div>`}`,
  }),

  act: {
    toggle: (s, id, later) => {
      const hit = s.items.find((i) => i.id === id);
      s.last = hit.name;
      if (s.undo === "C" && !hit.done) { s.asking = true; return; }
      hit.done = !hit.done;
      s.toast = hit.done;
      if (hit.done) later(4000, "hideToast", id);
    },
    confirm: (s) => { s.items.find((i) => i.id === s.last).done = true; s.asking = false; },
    cancel: (s) => { s.asking = false; },
    undo: (s) => { s.items.find((i) => i.id === s.last).done = false; s.toast = false; },
    hideToast: (s, id) => { if (!id || id === s.last) s.toast = false; },
    clear: (s) => { s.items = s.items.filter((i) => !i.done); s.toast = false; },
  },

  flows: [
    {
      id: "wrong", title: "押し間違えて、戻す", note: "牛乳を取ったのに、隣の「卵」を押してしまった",
      start: { items: [item("牛乳"), item("卵"), item("食パン"), item("玉ねぎ")], last: "", toast: false, asking: false },
      meets: ["left"],
      steps: [
        // 案で手順や満たす要件が違う所は、choice と案ごとの手順を書く。C は2回押すので tap を満たさない
        {
          choice: "undo", id: "struck",
          A: { do: "toggle", arg: "卵", as: "「卵」を押す", meets: ["tap"] },
          B: { do: "toggle", arg: "卵", as: "「卵」を押す", meets: ["tap"] },
          C: { do: "toggle", arg: "卵", as: "「卵」を押す" },
        },
        {
          choice: "undo",
          A: { do: "undo", as: "「元に戻す」を押す", meets: ["back"] },
          B: { do: "toggle", arg: "卵", as: "もう一度「卵」を押す", meets: ["back"] },
          C: { do: "cancel", as: "「やめる」を押す", meets: ["back"] },
        },
      ],
    },
    {
      id: "right", title: "合っていたので、片付ける", from: "wrong/struck",
      steps: [
        { choice: "undo", A: { do: "hideToast", auto: true, as: "4秒たつ" }, C: { do: "confirm", as: "「消す」を押す" } },
        { do: "clear", as: "「買った物を片付ける」を押す", meets: ["tidy"] },
      ],
    },
  ],
});
