---
name: prototype
description: 合意の前に、要件と画面の流れを同じ画面で見て、触って確かめる HTML のプロトタイプを、毎回同じ形で作る。1フォルダが1機能のページになり、要件・画面を線でつないだ流れ・A・B・C の案を並べる。CLI で置き場の作成・検査・スクリーンショットができる。
disable-model-invocation: true
---

# prototype

オーナーが実装の前に、要件・流れ・手触りに合意するためのプロトタイプを作る。書くのは規約どおりのファイルだけで、一覧・要件のパネル・流れの図・触る画面は [CLI](scripts/prototype.mjs) が土台と合わせて 1 つの HTML にする。土台は repo に写さない。足りないものがあれば、この skill の `assets/kit/` を直す。

実装が merge されたら、その機能の `screens/<id>/` を消す。コードは production に写さない。

## 規約

フォルダ名と分け方は Elyx の project に揃える。

```
design/                        無ければ作る。呼び出した playbook が別の場所を決めたらそこ
├── prototype.js               アプリの名前・画面の大きさ・条件（window.APP）
├── tokens/                    色・文字・余白の値（*.css）
├── components/                部品（*.js と *.css）
├── blocks/                    部品を組み合わせたまとまり（*.js と *.css）
├── images/                    画像。画面では image("milk.jpg") で使う
└── screens/<id>/              1フォルダ = 1機能 = 1ページ = パネルの1項目。id は URL と ref にもなる
    ├── requirements.md        なぜ・要件・決める所
    ├── screen.js              prototype({ view, act, flows })
    └── screen.css             この機能だけの見た目（任意）
```

`tokens/`・`components/`・`blocks/` のファイルは名前の順に全部読まれ、どの画面からも使える。import も登録も要らない。手本は [assets/sample/](assets/sample/)（`strike` は決める所がある機能、`offline` は無い機能）。

### requirements.md

```md
# 買った物を消す

店の中では片手がふさがっていて、画面を見る時間も短い。

## 要件

- tap: 片手で1回押すだけで消せる

## 決める所

### undo: 押し間違えた時の戻し方

- A: 下に「元に戻す」を出す
  止まらずに次を押せる。4秒で消える。
- B: 行の中に「戻す」を出す
  ずっと残る。一覧がにぎやかになる。
```

| 書く所 | 出る所 |
| --- | --- |
| `#` と、その下の文（誰がどんな時に困っているか） | パネルの見出しとなぜ |
| `- <要件の id>: <文>` | パネルの要件。同じ id を `data-meets` に書いた要素の横にも出る |
| `### <id>: <何を決めるか>` | パネルの決める所。選ばれた案は、状態の `s.<id>` に入る |
| `- A: <案>` と、字下げした文（得るものと失うもの） | A・B・C の案。先頭が推し |

要件は、オーナーが「はい・いいえ」で答えられる 1 文にする。ほかの `##` は画面に出ない。

### screen.js

- `view(s)`: 状態 `s` を受け取り、画面の HTML を返す 1 つの関数。画面ごと・案ごとに分けず、違いは `s` で描き分ける
- `act`: 押した時などに状態がどう変わるか。時間で進むものは `later(ミリ秒, 名前, 引数)`
- `flows`: `start` の状態から手順を並べる。枝分かれは `from: "<流れの id>/<手順の id>"`。手順には、何を（`do` か `set`）どの要素に（`arg`）するかを書く。画面には必ず見出しが要るので、流れ（最初の画面の分）とどの手順にも、オーナーが読む言葉で `as` を書く。時間や通信の結果のように押す要素が無いものだけ `auto: true`。案で手順が違う所は `{ choice: "undo", A: {…}, B: {…} }`
- `mount(root, { act, state })`: drag などの操作（任意）

| 要素に書く | 意味 |
| --- | --- |
| `data-do` `data-arg` | 押すと動く `act` の名前と引数 |
| `data-bind` | 入力欄が書き換える状態の名前 |
| `data-meets` | この要素が満たす要件の id。空白で区切って並べる |
| `data-doc` | 見ただけでは分からない決まり（いつ出るか、いつ消えるか、上限）。見れば分かることは書かない |
| `data-key` | 並びや開閉で動く要素の目印。隠す時は `visibility: hidden` も付ける |

画面そのものの説明は、流れか手順の `doc` に書く。

### prototype.js と CSS

`size` はスマホ `[390, 780]`、PC `[1280, 800]`。`conditions` は画面ごとに切り替えて見る姿で、先頭がふだん。明るさは CSS の `:host([data-theme="dark"])` で、幅は `size`、文字の長さのように中身が変わるものは `start(s)` で書く。`tokens/` はアプリの値を写し、`:root` は `:host` に直す。幅で変わる layout は `@container` で書く。

## 進める

CLI はこの skill の `scripts/prototype.mjs`。Node 22 以上と Chrome か Chromium で動く。使い方は `--help`。

1. `design/prototype.js` が無ければ `init --title <アプリの名前>` で作り、`tokens/` と `components/` をアプリの今の姿に合わせる
2. `add <id> --title <機能の名前>` で足し、`requirements.md`、`screen.js` の順に書く。流れには、うまくいく道に加えて、その機能で起こる空・読み込み中・失敗・権限なしを入れる。文言・名前・数字は実際にありそうなものにする。決める所は、決め手が本当に分かれる所にだけ作る
3. `diagnostics` を「問題はありません」にする。要件と画面のずれ、見出しの無い画面、画面に無い要素を使う手順、押しても動かない所、推しと見分けが付かない案を知らせる
4. `render <id>` で流れの図を、`render <id>/<流れ>/<番号>` で画面を撮って目で見る。ref は `tree` で出る。`--context theme=dark` のように条件も替えて見る
5. `build` した HTML をブラウザで開き、動きを実際に操作して見る

## 見せる

`build` した `index.html` を Artifact として publish し、リンクを渡す。直す時は同じ Artifact に新しい版を出す。publish する tool が capability の宣言を受け取るなら `{ "comments": { "customAnchors": true } }` を渡す。オーナーが要素を押して書いたコメントが `strike/wrong/2?theme=dark [data-do="undo"]` の形の宛先つきで届き、そのまま `render` の ref に渡せる。Artifact の tool が無ければ、HTML の path とスクリーンショットを渡す。

オーナーには、触ってほしい流れと、決めてほしい所だけを伝える。
