# UI prototype

実装の前に、決めたい判断のために案を複数作って比べ、推す案を添えてオーナーに選んでもらう。持ち主は判断で、コードではない。仕上げの品質やコードの綺麗さは問わず、正しい案を安く選ぶことに手間をかける。頼まれていない方向の案も出し、外れた案は捨てて別の案を試す。本番の実装は、選ばれた案を受けて [Feature](../playbooks/feature.md) の UI の段階（既存 UI の作り直しなら [Polish](../playbooks/polish.md)）で行う。

## 作る場所を選ぶ

判断の種類で作る場所を決める。

| 決めたいこと | 作る場所 |
| --- | --- |
| 見た目・layout・密度・画面の流れ | Elyx の canvas（[Elyx](elyx.md)） |
| 触ったときの感じ・動き | Artifact（HTML/CSS/JS の page） |
| 挙動・タイミング・どちらの方式が動くか | scratch dir の小さな script |

Elyx の案は repo の `design/explorations/` に作り、選ばれた案は `design/screens/` に残す。並べ方・見せ方・選ばれた後の扱いは [Elyx](elyx.md) に従う。HTML と script の案は使い捨てで、以下の Artifact と scratch dir の規則に従う。

Artifact は Claude Code では `claude-artifacts` MCP（claude.ai にログインした Claude Code が持つ組み込みの server）、claude.ai では Artifact の機能で作る。Claude Code では publish の前に `claude-artifacts` の `guide` で pages・design の topic を読み、その制約（外部依存の扱いなど）に合わせる。publish した Artifact は private で、URL をオーナーに渡す。

Artifact の tool が無い agent（Codex・pi・Devin など）は、scratch dir に同じ HTML/CSS/JS を作り、ブラウザで開いて撮る。オーナーには file path とスクリーンショットを渡す。

scratch dir は production のソースと分ける。HTML/CSS/JS は vanilla か描けるうちで一番軽い構成にし、手元で作るときは依存を CDN にして hot reload の dev server で見る。script は判断したい 1 点だけを動かす最小のものにする。どれも production の framework・test・抽象化を入れない。

## Artifact の扱い

- 直すときは同じ Artifact に新しい version を publish し、URL を変えない
- publish した Artifact は private で、agent 側からブラウザで開いて撮る経路が無い。見た目の確認は publish の前に、手元に書いた HTML をブラウザで開いて撮る
- オーナーが Artifact に comment を残したら、Claude Code では `claude-artifacts` の `read_comments` で読む。返信・resolve はオーナーに頼まれたときだけ

## 手順

1. **決める判断を絞る。** 何を決めるための prototype か（どの layout か、どの操作か、どの密度か、どちらの方式が動くか）を 1 文で書く。決める判断が無ければ prototype は作らず実装へ進む。「ダッシュボード全体」のように広いときは、一番効く 1 画面を選び、残りは次の回に回す
2. **参考を集める。** 方向が開いているときは先行例を探し、テーマ・配色・layout を短い moodboard にまとめ、オーナーに方向を選んでもらってから作る。方向が決まっていれば飛ばす。実サイトを素材にするときはスクリーンショットを撮って moodboard に入れる
3. **token を読む。** 見た目の案は `design/tokens/*.elyx` の色・文字・余白・角丸で作り、既存の controls・blocks を import して組む。token が無い段階で方向の当たりをつけるだけなら、案のファイルの中に仮の値で書き、その値を `design/tokens/` に写さない
4. **案の方向を決める。** 案は既定 3 つ（多くても 5）。作る前に、各案の名前（「Quiet」「Dense」など方向を表す語。「案 A」にしない）と、何の軸で違うかを 1 句で書く。色や文言だけが違う 2 案は 1 案にまとめ、別の方向に差し替える。実在しそうな文言・名前・数字を入れ、lorem ipsum を使わない
5. **作る。** 見た目の案は 1 つの `.elyx` に top-level の frame として並べ、frame の名前を案の名前にする。動きの案は 1 つの Artifact（無ければ scratch dir の HTML）の切り替え（ボタンかキー）の後ろに置き、各案に名前を出す。**unslop** の「プロダクトから方向を見つける」で、紫のグラデーション・glow・絵文字ラベルなどの AI っぽい定番に寄っていないかを見る
6. **作った場所で確かめる。** 見た目は各案を目で見る（Elyx は `elyx render` の PNG、Artifact は手元の HTML をブラウザで開いて撮ったスクリーンショット）。Elyx の案は `elyx diagnostics` で新しい警告が無いことも確かめる。見た目が決まってから Artifact を publish する。動きや操作を比べるときは、方向で選べるよう各案の動きを雑さが目立たない程度に整え、実際に操作する。挙動・タイミングは、決めたいもの自体をログ・出力・描画で観察する。ここでは観察が test の代わりで、読んだだけで「できた」としない
7. **別の agent にレビューさせる。** [SKILL.md](../SKILL.md) の Non-negotiables のとおり新しい subagent に案を見せ、妥当な指摘を直す
8. **推奨を添えて選んでもらう。** 案ごとに名前・軸・良い点・弱い点を 1〜2 行で並べ、証拠（スクリーンショット、観察した出力やタイミング）と、推す案とその理由を添える。決めるのはオーナー。Elyx の案は `.elyx` の path（手元ならアプリで開いてもらう。アプリが無ければ render を並べた Artifact の URL）、動きの案は Artifact の URL（無ければ HTML の path）を渡す
9. **実装へ渡す。** 選ばれた案の名前・軸と、他の案から借りる要素を書き残す。Elyx の案は選ばれたものを `design/screens/` に移して他の案を消し、Feature の UI の段階（既存 UI の作り直しなら Polish）の正本にする。HTML と script の案のコードは production に写さない

**報告:** 試した案、証拠、トレードオフ、レビューで直した点、推す案、`.elyx` の path と Artifact の URL（無ければ scratch dir の path）。Elyx の案は選ばれたものが正本として残り、HTML と script の案は使い捨てであることをはっきり書く。
