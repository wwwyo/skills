flow({
  title: "電波が無くても足せる",

  nodes: {
    start: {
      flow: "はじめて足す", as: "はじめて開く", doc: { "#add": "片手の親指が届く右下に、いつも出す" },
      state: { items: [], done: [], waiting: [], sent: [], adding: false, draft: "", offline: false },
    },
    adding: { from: "start", click: "#add", as: "「足す」を押す", doc: { "#draft": "閉じても、書きかけは残す" }, state: { adding: true } },
    typed: { from: "adding", type: "#draft", text: "牛乳", as: "牛乳と打つ", state: { draft: "牛乳" } },
    added: { from: "typed", click: "#save", as: "「入れる」を押す", state: { items: [item("牛乳")], draft: "", adding: false } },

    nosignal: {
      flow: "電波が無い店で足す", as: "ごみ袋と打ったところ",
      state: { items: [item("牛乳")], done: [], waiting: [], sent: [], adding: true, draft: "ごみ袋", offline: true },
    },
    waiting: {
      from: "nosignal", click: "#save", as: "「入れる」を押す", doc: { "#notice": "ボタンは、待てない人のため" },
      state: { items: ["牛乳", "ごみ袋"].map(item), waiting: ["ごみ袋"], draft: "", adding: false },
    },
    // 外から起きることには、操作を書かない
    delivered: { from: "waiting", as: "電波が戻る", state: { offline: false, waiting: [], sent: ["ごみ袋"] } },
    resent: { from: "waiting", click: "#resend", as: "「送り直す」を押す", state: { offline: false, waiting: [], sent: ["ごみ袋"] } },

    // 崩れやすい中身も、1枚の画面として見せる
    long: {
      flow: "名前が長い", as: "1行に入らない名前を足したところ",
      state: {
        items: ["低脂肪の牛乳（赤いパックのほう、1リットルを2本）", "卵 10個入り、割れていないか見てから"].map(item), done: [],
        waiting: ["卵 10個入り、割れていないか見てから"], sent: [], adding: false, draft: "", offline: true,
      },
    },
  },
});
