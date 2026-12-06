# Prototype

実装の前に、画面・流れの案を Pen（pen.dev）の canvas で複数作って見比べ、オーナーに選んでもらう。案は `pencil` MCP で .pen ファイルに描く。コードは書かない。.pen は判断のための使い捨てで、仕上げの品質より、正しい案を安く選ぶことに手間をかける。頼まれていない方向の案も出してよい。

`pencil` は手元の Pen.app につなぐ MCP で、Claude Code の手元でだけ動く。Pen.app が起動していないと全 tool が接続失敗になるので、そのときはオーナーに起動を頼み、claude.ai など Pen.app の無い環境ではこの playbook を使わず `new-surface.md` に進む。

## pencil の扱い

手順の正本は pencil 自身の案内。この playbook はそれを並べる順だけを決める。

- .pen は暗号化されている。Read・Grep で開かず、pencil の tool だけで読み書きする
- 描く前に `read_skill()` で pen-dev skill の SKILL.md を、`read_skill({ path: "execute.md" })` で execute の書き方を読む。SKILL.md が案内する guide（例: `guide/web-app.md`）も場面に合うものを読む
- `execute` は JavaScript の snippet で canvas を操作する。失敗したら snippet を送り直さず、失敗時に出る `editId` と `edits` で直す。`description` には何をするかを短い命令形で書く
- 描き終えたら `save` で .pen を保存する
- `comments` で返信・resolve するのはオーナーに頼まれたときだけ。自分で決められない問いがあるときだけ、node ごとに 1 つ短い thread を立てる

## 手順

1. **決める判断を絞る。** この prototype で何を決めるのか（layout・密度・情報の並び・画面の流れなど）を 1 文で書く。決める判断が無ければ prototype は作らず `new-surface.md` に進む。「ダッシュボード全体」のように広いときは、一番効く 1 画面を選び、残りは次の回に回す
2. **token を読む。** repo root の `design.md` を読み、色・文字・余白・角丸を案に使う値として控える。無ければ **design-md** で作る。`get_style()` の style は参考値で、変数として保存されず `design.md` の代わりにならない。token が無い段階で方向の当たりをつけたいときだけ使う
3. **document を開く。** `get_app_state` で開いている .pen と uri を確かめる。参考にしたい実サイトや既存の画面があれば、`browser` の `load-page` で開き、`import-to-canvas` で編集できる layer として取り込む（範囲は `target: "query"` で絞る）
4. **方向を決める。** 案は既定 3 つ（多くても 5）。作る前に、各案の名前（「Quiet」「Dense」など方向を表す語。「案 A」にしない）と、何の軸で違うか（layout・密度・性格・操作モデルなど）を 1 句で書く。色や文言だけが違う 2 案は 1 案にまとめ、別の方向に差し替える。どの案も `design.md` の token の範囲で、方向そのものを判断できる水準まで描く。実在しそうな文言・名前・数字を入れ、lorem ipsum を使わない
5. **描く。** 案ごとに frame を分けて `execute` で描き、`save` する。**unslop** の「プロダクトから方向を見つける」で、紫のグラデーション・glow・絵文字ラベルなどの AI っぽい定番に寄っていないかを見る
6. **見比べる。** 各案の画面を pen-dev skill の手順で目で見て、崩れ・token 外の値・案どうしの似すぎを直す。読んだだけで「できた」としない
7. **オーナーに選んでもらう。** 案ごとに名前・軸・良い点・弱い点を 1〜2 行で並べ、推す案とその理由を添えて .pen の uri と一緒に渡す。決めるのはオーナー。オーナーが pen.dev に comment を残したら `comments` の `list` で読む
8. **実装へ渡す。** 選ばれた案の名前・軸・frame と、他の案から借りる要素があればそれを書き残し、`new-surface.md`（既存 UI の作り直しなら `polish.md`）の「方向を決める」の入力にする。.pen は使い捨てとして扱い、production のコードに案を写さない。報告には .pen が使い捨てであることを書く
