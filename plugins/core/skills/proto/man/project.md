# project — proto.js と tokens/

```js
window.APP = {
  title: "買い物リスト",
  size: [390, 780],
  conditions: {
    theme: { light: { title: "ライト" }, dark: { title: "ダーク" } },
    width: { phone: { title: "スマホ" }, small: { title: "小さいスマホ", size: [320, 568] } },
  },
};
```

- `size`: 画面の大きさ。スマホは `[390, 780]`、PC は `[1280, 800]`
- `conditions`: 画面ごとに切り替えて見る姿。それぞれ先頭がふだん。無くてもよい。使う人の端末や設定で変わる物（明るさ・幅・言語）だけを書く。長い名前や 0 件のような中身の違いは、`flow.js` の画面にする

条件で変わる所の書き方は 2 つ。

- 色など: 選んだ名前が画面の `data-*` に付く。CSS の `:host([data-theme="dark"])` で受ける
- 幅: `size` を書く。幅で変わる layout は `@media` でなく `@container` で書く

## tokens/*.css

アプリの token の値を写す。`:root` は `:host` に直す。全部の画面と部品に入るので、直す所は 1 つで済む。

```css
:host { --ground: #fff; --ink: #1a1a1a; background: var(--ground); color: var(--ink); }
:host([data-theme="dark"]) { --ground: #161616; --ink: #f2f2f2; }
```

色・長さ・角丸・影・文字の大きさは custom property に名前を付けて書く。見る人は、ファイルの並びの `tokens/` から見本で見られ、条件で変わる値は並べて出る。文字の大きさは `--text-*`、角丸は `--round-*` か `--radius-*`、書体は `--font-*` にすると、その形の見本になる。

外の font は読めない。OS にある font を書く。
