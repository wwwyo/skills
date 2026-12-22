# proto を独立したスキルとして作り直す（引き継ぎ）

## 目的

Elyx（デザインツール）の代わりになる道具として、proto を独立したスキルに作り直す。機能は守り、Bun・Vercel の UI SDK・Lit で作る。UI SDK のスキルを skills repo に入れて参考にする。見た目は0から、Elyx の UI を参考に、スクリーンショットを撮って目で確かめながら作る。スキルの構成は Elyx の plugin のスキルを参考にする。

この文書は引き継ぎ用で、main に入れる前に消す。

## 場所

- リポジトリ: wwwyo/skills。今の版は branch `claude/project-thread-ga3s3u` の `443fc40`、`plugins/core/skills/proto/` と `tests/proto.test.sh`。PR はまだ無い
- skills の checkout は `~/src/github.com/wwwyo/skills`（pi・Devin などが直接読む本番なので、そこで branch を替えず worktree を切る）。先に me・skills の AGENTS.md を読む
- 今の見本: https://claude.ai/artifact/3H8GH37j99ZtfkzDmywkdW
- UI SDK は https://ui-sdk.dev/docs のもの（オーナーに確認済み）。GitHub は vercel-labs/ui、npm は `@ui-sdk/*`、Apache-2.0、ベータ
- スキルの元は `packages/core/skills/ui-sdk/`（SKILL.md と references）。公式の入れ方は `npx skills@latest add vercel-labs/ui --skill ui-sdk` だが、skills repo の決まりに合わせて `skillctrl` で取り込む。12/18 公開の 0.1.0-beta.26 が最新。依存は exact pin と公開から7日待つ決まりなので、12/25 までは beta.25
- 参考にする Elyx のスキルは、`elyx` plugin（Claude Code に入っている）のスキルのこと。`skills/elyx/SKILL.md` と `skills/elyx-code/SKILL.md` の2つを、作り始める前に全部読む。Elyx のアプリの話ではない（アプリは見た目と操作の参考）
  - `elyx`: 道具の使い方。最初に CLI の版を確かめ、find・tree で中を読み、Orient → Author → Render → Check の順に進む。文法はスキルに書かず `elyx man` で引く。場所や進め方の決まりは持たない
  - `elyx-code`: 設計とコードの行き来。対応表と、向きごとの注意だけを持つ

## 作り分けの読み（未確認）

- UI SDK には React のほかに Web Components 用の `@ui-sdk/web` がある。Lit も Web Components なので、道具の側も Lit + `@ui-sdk/web` で作れば React が要らず、HTML も軽い。まずこれを試し、足りない所があれば React 版（`@ui-sdk/react`、React 19 以上）を考える
- CLI とビルドは Bun
- 設計書の画面（screen.js・components）は Lit のまま

## 独立の決まり

proto は、それだけで成り立つ primitive なスキルにする。

- home repo・Issue・PRD・PR・合意の進め方・実装や評価の担当は、スキルの文章にも CLI にも出さない。それは proto を使う側（playbook など）が書く
- 他のスキルを読まなくても、このスキルだけで使える。別のスキルや plugin にも頼らない
- 今の SKILL.md からは home repo などの話を外した。戻さない

## 守る機能

- 置き場は `proto.js` のあるフォルダ1つ。どの repo のどこに置き、いつ消すかは使う側が決め、proto は知らない（上の「独立の決まり」）。中の `tokens/`・`components/` は、その置き場の全部の画面で共有する
- 1フォルダ = 1機能 = 1ページ。`screens/<id>/` に `*.md`（名前も中身も自由、ファイル名の順にタブ）、`flow.js`、`screen.js`。共有は `tokens/`・`components/`・`images/`、設定は `proto.js`
- 画面は Lit の要素1つ。見た目も同じファイルに書く。state はプロパティとして渡す（最初から操作をやり直さない）
- `flow.js`: 画面ごとの state と、前の画面からの操作（click / type / wait）。案は `choices`、決まった案は `agreed`、案の中は配列で何枚でも
- `data-meets`（満たす要件）と `data-doc`（決まり）を要素に書き、画面の横に出す
- 条件（明るさ・幅・文字の長さ）を画面ごとに切り替える
- 触る画面（再生ボタンから、その state で始まる）、前後の手順、やり直し
- コメント: Artifact の comments（customAnchors）。宛先は `strike/struck?undo=A #restore` の形で、そのまま render に渡せる
- ファイルの並びを開き、そこから図・文書・中身を開ける
- CLI: init / add / tree / brief / diagnostics / render / build。diagnostics は書いた操作を本当に行って state と比べる。brief は決まった案だけを、その場で正本から出す（ファイルに残さない。正本は screens/<id>/ だけ）
- 1つの HTML にまとまり、Artifact にそのまま出せる

## 見た目と動きの決まり

UI は全体を通して mode の design と Apple のデザインを意識し、0から作る。

作る時に読むもの: `plugins/core/skills/mode/`（UI は `playbooks/feature.md` と `playbooks/polish.md`、動きは `playbooks/motion.md`）、`plugins/core/skills/apple-design/`、`plugins/core/skills/design-system/`。これは作る人が読むもので、出来たスキルから参照はしない。

見た目は作り直してよい。下は触り方の決まりとして残す。

- パネルは図の上に浮き、縦は画面いっぱい、畳める。一覧は見出しだけで、選ぶと同じパネルの中が要件に替わる（右に開かない）。戻る所は「‹ 機能のタイトル」
- パネルと図は独立させる
- 要件と説明は要素の近くに出す。画面の間は広く取る。画面の中以外の説明の文は置かない
- 全部の画面（案の枠も）に見出し。目立たせず、線も見出しも黒
- 囲みは乗せた時だけ、赤。青は使わない
- 詳細は再生ボタンで開く（画面を押しても開かない）
- A・B・C は1つの枠の中に、開いたまま縦に積む。枠に背景色は付けない。流れの線は枠に入る。ラジオは続きの流れを選ぶ
- カーソルとコメントのボタンは下の真ん中、少し上。スクロールバーは隠す
- タッチパッドで拡大縮小

## 進め方

1. Mac で Elyx のアプリを見て撮り、画面の組み方と操作を参考にする。ロゴ・アイコン・画面をそのまま写さず、proto の見た目を作る
2. 作るたびにブラウザで開いて撮り、目で見て直す。スマホの幅と暗い画面も見る
3. 今の `tests/proto.test.sh` が見ている振る舞いを守る。ほかの repo のテストも通す
4. branch に push するまで。PR は頼まれてから。main への merge はそのまま本番になる

## 気を付ける点

- 新しいインストールは承認が要る。repo の依存を足す時も、何を入れるかを先に言う
- 前にクラウドで `@elyx-design/cli` を入れようとして止められた。入れ直さない。Mac のアプリに付いている CLI があればそれを使う
- 今の CLI は Node だけで動く。Bun にする時、cloud の Claude でも動くか（このスキルは core plugin で claude.ai にも届く）を確かめる
- 今の見本は1ファイルで約 147KB。UI SDK を足した後の大きさを見る。ビルドの無いページ向けに ui-sdk.dev から読む形もあるが、見本は外から何も読まずに開けるほうがよい
- `react` を使わない場合も、UI SDK の docs は `node_modules/@ui-sdk/web/docs/llms.txt` から要る所だけを読む

## Mac で確かめたいこと

- claude.ai と Mac アプリで見本を開き、下のコメントのボタンから要素を選んで書けるか。Claude に送ると宛先つきで届くか
- タッチパッドの拡大縮小（claude.ai のブラウザと Mac アプリの両方）
- 手元の Chrome で render と diagnostics が動くか

## 使ってみて見つかった、今の版の足りない所

要件定義の playbook から別の agent に1回使わせた（12/22）。作り直す時に直す。

- `diagnostics` が、定義の無い要素（`<day-thread>` のような部品の書き忘れ）を知らせず「問題はありません」になった
- 暗い画面で `:host` の背景が効かず、文字が読めないままでも通った
- `init` が `components/` を作らない
