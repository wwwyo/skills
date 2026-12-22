# project — proto.js と tokens/

```js
window.APP = {
  title: "買い物リスト",
  size: [390, 780],
  conditions: {
    theme: { light: { title: "ライト" }, dark: { title: "ダーク" } },
    width: { phone: { title: "スマホ" }, small: { title: "小さいスマホ", size: [320, 568] } },
    text: { usual: { title: "ふつうの文字" }, long: { title: "長い文字", state: (s) => { s.name = "とても長い名前"; } } },
  },
};
```

- `size`: 画面の大きさ。スマホは `[390, 780]`、PC は `[1280, 800]`
- `conditions`: 画面ごとに切り替えて見る姿。それぞれ先頭がふだん。無くてもよい

条件で変わる所の書き方は 3 つ。

- 色など: 選んだ名前が画面の `data-*` に付く。CSS の `:host([data-theme="dark"])` で受ける
- 幅: `size` を書く。幅で変わる layout は `@media` でなく `@container` で書く
- 中身: `state(s)` で、`flow.js` の `state` を書き換える

## tokens/*.css

アプリの token の値を写す。`:root` は `:host` に直す。全部の画面と部品に入るので、直す所は 1 つで済む。

```css
:host { --ground: #fff; --ink: #1a1a1a; background: var(--ground); color: var(--ink); }
:host([data-theme="dark"]) { --ground: #161616; --ink: #f2f2f2; }
```

外の font は読めない。OS にある font を書く。
