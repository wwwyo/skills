---
name: proto
description: 要件と画面の流れを同じ画面で見て、触って確かめる HTML のプロトタイプを作る。1フォルダが1機能のページになり、要件と、画面を線でつないだ流れの図を並べ、A・B・C の案をその場で選べる。画面は Lit で書き、CLI で作成・検査・スクリーンショット・1つの HTML への書き出しをする。
disable-model-invocation: true
---

# proto

要件・画面の流れ・手触りを、作る前に見て触って確かめるためのプロトタイプを作る。書くのは置き場の中の短いファイルだけで、一覧・要件のパネル・流れの図・触る画面・コメントは、CLI が 1 つの HTML にまとめて付ける。

CLI は [scripts/proto.mjs](scripts/proto.mjs)。Node 22 以上か Bun と、手元の Chrome か Chromium で動く。install は要らない。以下の `proto` は `node <この skill の dir>/scripts/proto.mjs` のこと。

```bash
proto --help            # command の一覧
proto man               # 全体の作り。まずこれを読む
proto man flow          # topic ごとの書き方（docs・screen・flow・project・refs）
```

知らない書き方を推測で書かない。使う前に `man` で引く。

## 1. つかむ

- 置き場（`proto.js` のあるフォルダ。既定は `design/`）があれば、`tree` で機能・要件・画面の ref を見て、`diagnostics` で元からある問題を知っておく。無ければ `init --title <アプリの名前>` で作る
- 対象のアプリがあれば、色・文字・余白の値を `tokens/` に、よく使う部品を `components/` に写し、いまの姿に合わせる。置き場にもうある物は作り直さずに使う
- 手本は [assets/sample/](assets/sample/)。`strike` は A・B・C の案がある機能、`offline` は案の無い機能

## 2. 書く

`add <id> --title <機能の名前>` で足し、次の順に書く。

1. **`*.md`**: 誰がどんな時に困っているかと、「はい・いいえ」で答えられる要件を 1 文ずつ（`man docs`）
2. **`flow.js`**: どんな画面があり、何をすると次の画面になるか（`man flow`）
3. **`screen.js`**: どの姿もプロパティだけから描く Lit の要素 1 つ（`man screen`）

- 流れには、うまくいく道に加えて、その機能で起こる空・読み込み中・失敗・権限なしを入れる
- 文言・名前・数字は、実際にありそうな物にする。長い名前や 0 件など、崩れやすい中身も `conditions` か画面で見せる
- 案は、決め手が本当に分かれる所にだけ作り、違いが一目で分かるものにする。案ごとに得るもの・失うものを `.md` に書く
- 見て分かることは説明しない。見えない決まり（いつ消えるか、上限、続けて押した時）だけを `data-doc` に書く

## 3. 目で見る

```bash
proto render strike -o <一時 dir>/flow.png                                # 流れの図
proto render strike/struck --context undo=B --context theme=dark -o …     # 1画面。案と条件を替えて
```

書いた物から見た目を想像しない。撮った PNG を開いて、重なり・はみ出し・文字の切れ・目立つ順番を見て直す。全部の案と、暗い画面・小さい幅・長い文字を見る。撮った画像は置き場に入れない。

## 4. 確かめる

- `diagnostics` を「問題はありません」にする。案と条件を替えながら、書いてある操作を本当に行い、次の画面に書いた `state` と同じになるかを見る。押せない要素、要件と画面のずれ、推しと見分けが付かない案も知らせる
- `build` した HTML をブラウザで開き、再生ボタンから触る。動きの速さ・割り込み・指の届く所は、撮った画像では分からない

## 見せる

`build` した `index.html` は外から何も読まないので、そのまま開ける。Artifact を作れるなら publish してリンクを渡し、直す時は同じ Artifact に新しい版を出す。publish する tool が capability の宣言を受け取るなら `{ "comments": { "customAnchors": true } }` を渡すと、見る人が要素を選んでコメントできる。コメントの宛先（`strike/struck?undo=A&theme=dark #restore`）は、そのまま `render` に渡せる。Artifact を作れなければ、HTML の path とスクリーンショットを渡す。

伝えるのは、触ってほしい流れと、決めてほしい所だけにする。

## 渡す

決まった案を `flow.js` の `agreed` に書く。作る人や agent には置き場の場所を伝え、`brief <id>` を読んでもらう。要件と確かめる手順・決まり・決まった案の流れを、その場で元のファイルから組み立てて出す。出力を別の所に写すと古くなるので写さない。

守ってもらうのは `.md` の要件と `data-doc`。`screen.js` にしか無い動きは仮なので、残したい動きは `data-doc` に、決めなかったことは `.md` に書いてから渡す。プロトタイプのコードは製品に写さない。
