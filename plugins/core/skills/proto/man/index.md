# proto

`proto.js` のあるフォルダが 1 つの置き場。名前は何でもよい（`init` の既定は `design`）。

```
design/
├── proto.js            アプリの名前・画面の大きさ・条件        → man project
├── tokens/*.css        色・文字・余白の値                      → man project
├── components/         部品（*.js）と、全部の画面に入る CSS（*.css）
├── images/             画像。画面では image("milk.jpg") で使う
└── screens/<id>/       1フォルダ = 1機能 = 1ページ。id は URL と ref にもなる
    ├── *.md            要件など、パネルに出す文書               → man docs
    ├── flow.js         画面の並びと、次の画面へ進む操作         → man flow
    └── screen.js       画面を描く Lit の要素                    → man screen
```

`tokens/` と `components/` は、名前の順に全部読まれ、どの画面からも使える。import も登録も要らない。決まった場所に無いファイルは読まれず、置く場所を誤ったものは `diagnostics` が知らせる。

置き場の外の物は読まない。できた HTML も、外から何も読まない。

## 見る人の画面

- 左のパネル: 機能の一覧。選ぶと要件に替わる。フォルダのボタンで、上のファイルの並びと中身が見られる
- 流れの図: 画面を線でつないだ図。要件と決まりが、要素の横に出る。案は 1 つの枠に縦に並び、ラジオで選んだ案の続きが右に出る
- 画面の見出しの横: 再生ボタンで触る画面が開き、隣のボタンでその画面だけの条件を替えられる

## topic

- `docs`: 要件と文書
- `screen`: 画面と部品
- `flow`: 画面の並び・操作・案
- `project`: proto.js・条件・token
- `refs`: 画面と要素の指し方
