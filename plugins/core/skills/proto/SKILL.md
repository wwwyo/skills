---
name: proto
description: 合意の前に、要件と画面の流れを同じ画面で見て、触って確かめる HTML のプロトタイプを、毎回同じ形で作る。1フォルダが1機能のページになり、要件と、画面を線でつないだ流れを並べ、A・B・C の案をその場で選べる。画面は Lit で書く。CLI で置き場の作成・検査・スクリーンショットと、実装する agent に渡す要約ができる。
disable-model-invocation: true
---

# proto

オーナーが実装の前に、要件・流れ・手触りに合意するためのプロトタイプを作る。書くのは規約どおりのファイルだけで、一覧・要件のパネル・流れの図・触る画面は [CLI](scripts/proto.mjs) が土台と合わせて 1 つの HTML にする。土台は repo に写さない。足りないものがあれば、この skill の `assets/kit/` を直す。

実装が merge されたら、その機能の `screens/<id>/` を消す。コードは production に写さない。

## 規約

置き場は repo の直下の `design/` 1 つで、home repo がある project では home repo に置く。複数のアプリがあってもアプリごとに分けず、`tokens/` と `components/` を全部のアプリで共有する。フォルダ名は Elyx の project に揃える。

```
design/                        repo の直下に1つだけ
├── proto.js               アプリの名前・画面の大きさ・条件（window.APP）
├── tokens/                    色・文字・余白の値（*.css）
├── components/                部品（*.js）と、どの画面・部品にも入る CSS（*.css）
├── images/                    画像。画面では image("milk.jpg") で使う
└── screens/<id>/              1フォルダ = 1機能 = 1ページ = パネルの1項目。id は URL と ref にもなる
    ├── *.md                   要件など、パネルに出す文書。名前も中身も自由
    ├── flow.js                どんな画面があり、何をすると次の画面になるか
    └── screen.js              画面。<screen-<id>> という Lit の要素を1つ定義する
```

`tokens/`・`components/` のファイルは名前の順に全部読まれ、どの画面からも使える。import も登録も要らない。オーナーは、パネルのフォルダのボタンからこの並びを開き、どのファイルの中身も見られる。手本は [assets/sample/](assets/sample/)（`strike` は A・B・C の案がある機能、`offline` は無い機能）。

### *.md

拡張子が `.md` のファイルは、ファイル名の順に全部パネルへそのまま出る。2 つ以上あれば 1 ファイルが 1 つのタブになり、`#` の見出し（無ければファイル名）がタブの名前になる。見出しや並べ方に決まりは無い。

特別なのは、頭に名前を付けた箇条書きだけ。

```md
- tap: 片手で1回押すだけで消せる
```

画面の要素に `data-meets="tap"` と書くと、この文が要素の横に出る。名前は小文字の英数字で、機能の中で重ねない。指す要素が無い項目と、項目の無い名前は `diagnostics` が知らせるので、要件はこの形で、オーナーが「はい・いいえ」で答えられる 1 文ずつに書く。誰がどんな時に困っているかと、案ごとに得るもの・失うものも、どこかの `.md` に書く。

### screen.js

Lit の要素を 1 つ、`customElements.define("screen-<id>", class extends LitElement {…})` で定義する。import は要らず、`html` `css` `svg` `nothing` `repeat` `when` `classMap` `styleMap` がそのまま使える。

- どの姿も、プロパティだけから `render()` で描く。画面ごと・案ごとに分けず、値で描き分ける。プロパティは `static properties` に全部並べ、初期値は書かない（`flow.js` の `state` が入る）
- 配列や object は中を書き換えず、新しい値を代入する
- 見た目は `static styles` に書く。`tokens/` の値と `components/*.css` は初めから入っている
- `flow.js` から操作する要素と、並びや開閉で動く要素には `id` を付ける
- 時間で変わる所は `setTimeout` を使わず、要素に `${after(4000, () => { this.toast = false; }, this.last)}` と付ける。その要素が出ている間だけ数え、3 つ目の値が変わると数え直す

2 つ以上の画面で使う部品は、`components/` に同じ書き方で置く。

| 要素に書く | 意味 |
| --- | --- |
| `data-meets` | この要素が満たす、`.md` の項目の名前。空白で区切って並べる。押して確かめる項目は押す要素に、見て確かめる項目は見える要素に付ける |
| `data-doc` | 見ただけでは分からない決まり（いつ出るか、いつ消えるか、上限、続けて押した時）。見れば分かることは書かない |

秒数や上限のような決まりは `data-doc` だけに書き、`.md` には選ぶ理由を書く。同じことを 2 か所に書くと、片方だけ直って食い違う。

### flow.js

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

`nodes` の 1 つが 1 枚の画面で、名前は ref になる。

- `as`: 画面の見出し。オーナーが読む言葉で、必ず書く。画面そのものの説明は `doc` に書く
- `state`: 画面に渡すプロパティ。`from` のある画面は、前の画面から変わる所だけを書く
- `from`: 前の画面。最初に書いた続きが右に並び、2 つ目からは下に枝分かれする。`from` の無い画面から新しい流れが始まり、`flow` がその名前になる
- 前の画面で何をしたか: `click: "#id"`、`type: "#id"` と `text`、`wait: 4000`（`after` の時間）のどれか。通信の結果のように外から起きることには書かない

`choices` は、オーナーに決めてもらう案（任意）。先頭が推しで、決まったら `agreed: { undo: "A" }` を `choices` の下に足す。選ばれた案は `undo` のような名前のプロパティにも入る。案で違う所だけを `"undo=C": {…}` で重ねる。案で違う画面は 1 つの枠に入り、案ごとに 1 段ずつ縦に積まれる。枠の見出しは `as`、段の見出しは案の名前で、ラジオで選んだ案の続きが枠の右に出る。何枚か続く案は配列で書き、その案に無い画面は `null` にする。続きの `from: "struck"` は最後の 1 枚、`from: "struck/1"` は 1 枚目につながる。

### proto.js と CSS

`size` はスマホ `[390, 780]`、PC `[1280, 800]`。`conditions` は画面ごとに切り替えて見る姿で、先頭がふだん。明るさは CSS の `:host([data-theme="dark"])` で、幅は `size`、文字の長さのように中身が変わるものは `state(s)` で書く。`tokens/` はアプリの値を写し、`:root` は `:host` に直す。幅で変わる layout は `@container` で書く。

## 進める

CLI はこの skill の `scripts/proto.mjs`。Node 22 以上と Chrome か Chromium で動く。使い方は `--help`。

1. `design/proto.js` が無ければ `init --title <アプリの名前>` で作り、`tokens/` と `components/` をアプリの今の姿に合わせる
2. `add <id> --title <機能の名前>` で足し、要件の `.md`、`flow.js`、`screen.js` の順に書く。流れには、うまくいく道に加えて、その機能で起こる空・読み込み中・失敗・権限なしを入れる。文言・名前・数字は実際にありそうなものにする。案は、決め手が本当に分かれる所にだけ作る
3. `diagnostics` を「問題はありません」にする。案と条件を替えながら、前の画面に `state` を渡して書いてある操作を本当に行い、次の画面に書いた `state` と同じになるかを見る。隠れていて押せない要素、`.md` の項目と画面のずれ、推しと見分けが付かない案も知らせる
4. `render <id>` で流れの図を、`render <id>/<画面>` で画面を撮って目で見る。ref は `tree` で出る。`--context undo=B`・`--context theme=dark` のように案と条件も替えて見る
5. `build` した HTML をブラウザで開き、動きを実際に操作して見る

## 見せる

`build` した `index.html` を Artifact として publish し、リンクを渡す。直す時は同じ Artifact に新しい版を出す。publish する tool が capability の宣言を受け取るなら `{ "comments": { "customAnchors": true } }` を渡す。オーナーは右上のコメントのボタンを押してから要素を選ぶ。コメントは `strike/struck?undo=A&theme=dark #restore` の形の宛先つきで届き、そのまま `render` の ref に渡せる。Artifact の tool が無ければ、HTML の path とスクリーンショットを渡す。

オーナーには、触ってほしい流れと、決めてほしい所だけを伝える。

## 渡す

決まった案を `agreed` に書き、`screens/<id>/` の場所を、実装する agent と、要件どおりかを評価する agent に渡す。受け取った agent は `brief <id>` で読む。要件と確かめる手順・決まり・決まった案の流れだけを、その場で元のファイルから組み立てて出すので、画面のコードは読まなくてよい。正本は `screens/<id>/` だけなので、出力はファイルや Issue に写さない。姿は `render`、動きの速さは `screen.js` の `static styles` で見る。

守るのは `.md` の項目と `data-doc`。`screen.js` にしか無い動きは仮なので、残したい動きは `data-doc` に、決めなかったことは `.md` に書いてから渡す。
