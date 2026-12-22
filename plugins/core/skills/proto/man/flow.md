# flow — screens/<id>/flow.js

```js
flow({
  title: "買った物を消す",
  choices: { undo: { A: "下に「元に戻す」を出す", C: "消す前に聞く" } },
  nodes: {
    open: { flow: "押し間違えて、戻す", as: "一覧を開く", state: { items: […], done: [], asking: false } },
    struck: {
      from: "open", click: "#卵", as: "「卵」を押す",
      "undo=A": { state: { done: ["卵"] } },
      "undo=C": [
        { state: { asking: true } },
        { click: "#confirm", as: "「消す」を押す", state: { done: ["卵"], asking: false } },
      ],
    },
  },
});
```

## nodes

1 つが 1 枚の画面。名前は ref になる（`strike/struck`）。

| 項目 | 意味 |
| --- | --- |
| `as` | 画面の見出し。見る人が読む言葉で、必ず書く |
| `doc` | 画面そのものの説明。どんな時の画面か |
| `state` | 画面に渡すプロパティ。`from` のある画面は、前の画面から変わる所だけを書く |
| `from` | 前の画面。続きは右に並ぶ。2 つ以上あれば、線が交差しないように、押す所が上にある物から順に上に置かれる |
| `flow` | `from` の無い画面から新しい流れが始まり、これがその名前になる |

前の画面で何をしたかは、どれか 1 つを書く。

- `click: "#id"`: 押す
- `type: "#id"` と `text: "牛乳"`: 打つ
- `wait: 4000`: 待つ。画面の `after` と同じミリ秒

通信の結果のように、画面の外から起きることには書かない。書いた操作は `diagnostics` が本当に行い、結果が `state` と同じかを見る。

## choices

見る人に選んでもらう案。無くてもよい。先頭が推し。選ばれた案は、同じ名前のプロパティ（上の例なら `this.undo`）に入る。

- 案で違う所だけを `"undo=C": {…}` で重ねる
- 何枚か続く案は配列で書く。その案に無い画面は `null` にする
- 案で違う画面は 1 つの枠に縦に積まれる。枠の見出しは `as`、段の見出しは案の名前
- 続きの `from: "struck"` は最後の 1 枚、`from: "struck/1"` は 1 枚目につながる

決まったら、`choices` の下に足す。

```js
agreed: { undo: "A" },
```
