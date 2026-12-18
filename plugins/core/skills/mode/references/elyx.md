# Elyx

UI は Elyx で考える。画面の案も、合意した画面も、token も repo の `.elyx` に残し、実装とレビューはそれを正本にする。`.elyx` の読み書き・render・検査は **elyx** skill に従い、ここには置き場所と流れでの使いどころだけを書く。

`elyx` CLI は repo の `mise.toml` に `"npm:@elyx-design/cli"` を exact pin（cooldown 7 日）で入れる。CLI が無い環境（cloud を含む）でも HTML に逃がさず、入れてから作業する。

## repo の置き方

```text
elyx.json             repo root に置く。files.include: ["design"]
design/tokens/        色・余白・角丸・文字・文言
design/tokens.css     design/tokens から生成した CSS 変数。手で直さない
design/controls/      button・input などの小さい部品
design/blocks/        controls を組んだ card・form・panel
design/screens/       1 画面 1 ファイル。合意した画面
design/flows/         画面をつないだ流れ
design/explorations/  比べている最中の案
```

import は同じ層か下の層にだけ向ける。UI のある repo に `elyx.json` が無ければ、最初の UI の作業で入れる。repo の構成が変わるので、入れる前にオーナーに一言確認する。既存の `design.md` に値があれば `design/tokens/` に移す。

## token

値の正本は `design/tokens/*.elyx`。`design.md` は方向性と値を選んだ理由だけを持つ。コードへは **design-md** の `elyx-tokens-css.py` で生成した `design/tokens.css` で渡し、token を変えた commit に再生成した CSS も入れる。名前の付け方と check・lint も design-md に従う。

## 案を比べる

見た目・layout・密度・画面の流れの案は、[UI prototype](ui-prototype.md) の手順で Elyx に作る。

- 1 つの判断につき `design/explorations/<判断>.elyx` を 1 ファイル作り、案を top-level の frame で並べる。frame の名前は方向を表す語にし、`doc:` に違いの軸を 1 行で書く
- 既存の controls・blocks を組んで作り、案のために部品を作り直さない
- 手元ではオーナーにアプリで開いてもらう。アプリが無い環境では render した PNG を Artifact に並べる。`elyx share` は外部へのアップロードなので、オーナーが頼んだときだけ使う
- 選ばれた案は `design/screens/` に移し、残りの案は消す

動き・触ったときの感じ・挙動のタイミングは、[UI prototype](ui-prototype.md) のとおり HTML や script で比べる。

## 実装と確認

- 合意した `design/screens/*.elyx` を見本に実装する。React の repo では、出荷する component を code component として `.elyx` に置き、見本と実装を同じ component にする
- 実装中に画面を変えたくなったら、先に `.elyx` を直してから実装を直す
- 実装の画面は、同じ画面の render と並べて比べる。違いがあれば、どちらが正しいかを決めて揃える
