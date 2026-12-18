# Elyx

UI は Elyx（`.elyx` のテキストで画面・component・token・画面の流れを持つ design tool）で考える。画面の案も、合意した画面も、token も repo の `.elyx` に残し、実装とレビューはそれを正本にする。正本がテキストなので、agent も CLI で人間と同じものを読み書きできる。

## 環境を揃える

- CLI は npm の `@elyx-design/cli`（macOS・Linux・Windows の binary を同梱、Node 24 以上）。repo の `mise.toml` に `"npm:@elyx-design/cli"` を最新版の exact pin（cooldown 7 日）で書き、`mise install` で入れる。`elyx --version` が通らない環境（cloud の session を含む）では、作業の前に入れる。入れられないときは止まって、何が足りないかを報告する
- `.elyx` の読み書き・render・検査の手順は **elyx** skill（Elyx の plugin）に従う。その skill が無い環境では、`elyx man`（文法・概念・property）と `elyx --help` が同じ内容の正本になる
- アプリ（Elyx.app）はオーナーが手元で開くためのもの。agent は CLI だけで作業を完結させる

## repo の置き方

repo root に `elyx.json` を置き、`.elyx` は `design/` の下に層ごとに分ける。import は同じ層か下の層にだけ向ける。

```text
elyx.json             files.include: ["design"]。React の component を置くなら code.include も書く
design/tokens/        色・余白・角丸・文字・文言。ダークモードや言語の差は @variants と @context で持つ
design/tokens.css     design/tokens から生成した CSS 変数。手で直さない
design/controls/      button・input などの小さい部品
design/blocks/        controls を組んだ card・form・panel
design/screens/       1 画面 1 ファイル。合意した画面
design/flows/         画面をつないだ流れ
design/explorations/  比べている最中の案。選ばれたら screens へ移し、残りは消す
```

UI のある repo に `elyx.json` が無ければ、最初の UI の作業で入れる。repo の構成が変わるので、入れる前にオーナーに一言確認する。既存の `design.md` に値があれば、`design/tokens/` に移してから使う。

## token

色・文字・余白・角丸の値は `design/tokens/*.elyx` が正本。`design.md` には方向性と値を選んだ理由だけを書き、値を複製しない。token に無い値を画面やコードに直接書かない。

コードへは **design-md** の `elyx-tokens-css.py` で `design/tokens.css`（CSS 変数）を生成して渡し、手で写さない。token の名前の付け方、生成した CSS を使った check と lint もそこに従う。token を変えた変更では `design/tokens.css` も再生成して同じ commit に入れる。

## 案を比べる

[UI prototype](ui-prototype.md) の手順のうち、見た目・layout・密度・画面の流れの判断は Elyx で作る。

- 1 つの判断につき `design/explorations/<判断>.elyx` を 1 ファイル作り、各案を top-level の frame として横に並べる。frame の名前は方向を表す語（`quiet`・`dense` など）にし、`doc:` に何の軸で違うかを 1 行で書く
- 既存の controls・blocks を import して組む。案のために部品を作り直さない
- 各案を `elyx render --ref <案>` で PNG にし、目で見て確かめる。ダークモードや言語の切り替えがある画面は `--context` で両方見る
- 手元ではオーナーに `elyx <repo>` でアプリを開いてもらう。cloud などアプリが無い環境では、render した PNG を Artifact に並べて URL を渡す。`elyx share` は外部へのアップロードなので、オーナーが頼んだときだけ使う
- 選ばれた案は `design/screens/` に移し、残りの案のファイルは消す（履歴は git に残る）

動き・触ったときの感じ・挙動のタイミングは Elyx では試せない。これらは [UI prototype](ui-prototype.md) のとおり HTML や script で比べる。

## 実装する

- 合意した `design/screens/*.elyx` を見本にする。style は `elyx css --ref <layer>` から始め、`tree` の出力から再現しない
- React の repo では、出荷する component を code component として `.elyx` に置く（`elyx man code`）。デザインが実装と同じ component を表示するので、見本と実装がずれない
- 実装中に画面を変えたくなったら、先に `.elyx` を直してから実装を直す。実装だけを変えて、`.elyx` を古いまま残さない

## 確かめる

- `.elyx` を変えたら `elyx normalize -w <file>` をかけ、`elyx diagnostics` で project 全体の新しい警告を 0 にする。最初の編集の前にも一度実行して、元からある警告を把握しておく
- 実装の画面は、同じ画面の `elyx render` と並べて比べる。違いがあれば、`.elyx` と実装のどちらが正しいかを決めて揃える
