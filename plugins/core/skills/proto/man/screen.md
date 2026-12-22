# screen — screens/<id>/screen.js

`screen-<id>` という Lit の要素を 1 つ定義する。import は要らず、`LitElement` `html` `css` `svg` `nothing` `repeat` `when` `classMap` `styleMap` `after` `image` がそのまま使える。

```js
customElements.define("screen-strike", class extends LitElement {
  static properties = { undo: {}, items: {}, done: {} };

  render() {
    return html`${repeat(this.items, (i) => i.id, (i) => html`
      <button id=${i.id} data-meets="tap" data-doc="もう一度押すと戻る" @click=${() => this.toggle(i.id)}>${i.name}</button>`)}`;
  }
  toggle(id) { this.done = this.done.includes(id) ? this.done.filter((d) => d !== id) : [...this.done, id]; }

  static styles = css`button { min-height: 48px; }`;
});
```

## 決まり

- どの姿も、プロパティだけから `render()` で描く。画面ごと・案ごとに要素を分けず、値で描き分ける
- プロパティは `static properties` に全部並べる。初期値は書かない。`flow.js` の `state` が入る
- 配列や object は中を書き換えず、新しい値を代入する。中だけ替えると描き直されない
- 見た目は `static styles` に書く。`tokens/` の値と `components/*.css` は初めから入っている
- `flow.js` から操作する要素と、並びや開閉で動く要素には `id` を付ける
- 2 つ以上の画面で使う部品は、`components/` に同じ書き方で置く
- `ui-` と `proto-` で始まるタグ名は、見る側の画面が使うので付けない

## 要素に書く

| 属性 | 意味 |
| --- | --- |
| `data-meets` | この要素が満たす要件の名前。空白で区切って並べる。押して確かめる要件は押す要素に、見て確かめる要件は見える要素に付ける |
| `data-doc` | 見ただけでは分からない決まり（いつ出るか、いつ消えるか、上限、続けて押した時）。見れば分かることは書かない |

## 時間で変わる所

`setTimeout` は使わない。要素に `after` を付ける。その要素が出ている間だけ数え、3 つ目の値が変わると数え直す。

```js
html`<div ${after(4000, () => { this.toast = false; }, this.last)}>…</div>`
```

図の中では時間は進まない。`diagnostics` は、`flow.js` の `wait` に合わせて時間を進める。
