flow({
  title: "買った物を消す",

  // 決めてもらう案。先頭が推し。選ばれた案は this.undo に入る
  choices: {
    undo: { A: "下に「元に戻す」を出す", B: "行の中に「戻す」を出す", C: "消す前に聞く" },
  },

  nodes: {
    open: {
      flow: "押し間違えて、戻す", as: "一覧を開く",
      // 要素の名前ごとに、見えない決まりを書く。":host" は画面全体
      doc: { ":host": "店の中で、1つ目を手に取ったところ", "#卵": "行のどこを押しても効く。もう一度押すと、聞かずに戻る" },
      state: { items: ["牛乳", "卵", "食パン", "玉ねぎ"].map(item), done: [], last: "", toast: false, asking: false },
    },
    // 案で違う画面。1つの案に何枚か続くなら、配列で書く
    struck: {
      from: "open", click: "#卵", as: "「卵」を押す",
      "undo=A": [
        {
          state: { last: "卵", done: ["卵"], toast: true },
          doc: { "#toast": "4秒で消える。続けて別の物を消したら中身が替わり、4秒を数え直す。戻せるのは最後に消した1つ" },
        },
        { wait: 4000, as: "4秒たつ", state: { toast: false } },
      ],
      "undo=B": { state: { last: "卵", done: ["卵"] } },
      "undo=C": [
        { state: { last: "卵", asking: true } },
        { click: "#confirm", as: "「消す」を押す", state: { done: ["卵"], asking: false } },
      ],
    },
    // null の案には、この画面が無い
    second: {
      from: "struck/1", click: "#牛乳", as: "続けて「牛乳」を押す", state: { last: "牛乳", done: ["卵", "牛乳"] },
      "undo=B": null, "undo=C": null,
    },
    cleared: {
      from: "struck", click: "#clear", as: "「買った物を片付ける」を押す", doc: "「買った物を片付ける」は、消した物が1つでもある時だけ出る",
      state: { items: ["牛乳", "食パン", "玉ねぎ"].map(item), done: [] },
    },
    // struck/1 は、枠の中の1枚目
    restored: {
      from: "struck/1", as: "元に戻す",
      "undo=A": { click: "#restore", state: { done: [], toast: false } },
      "undo=B": { click: "#卵", state: { done: [] } },
      "undo=C": { click: "#cancel", state: { asking: false } },
    },

    finished: {
      flow: "ぜんぶ買い終わる", as: "最後の1つまで片付けたところ",
      state: { items: [], done: [], last: "", toast: false, asking: false },
    },
  },
});
