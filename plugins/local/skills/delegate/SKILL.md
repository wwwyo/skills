---
name: delegate
description: "別 agent への委譲・相談・レビューで harness・model・effort と fallback を選び、起動・再開する共通手順。「Claude にレビューさせて」「pi でやって」や、別 repo・独立したセッションへの Orca 経由の委譲で使う。通常の分担方法は agent の判断に任せる。"
---
# 別 agent の選択と委譲

## Agent・モデルの共通設定

別の agent session（harness）を起動するときは、役割とデータ区分から次の表で選ぶ。ユーザーが agent を指定した場合はその指定に従う。他の skill に個別のモデル選択ルールを持たせない。


| 役割       | public                                                                                                         | personal                                                                   | work |
| -------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---- |
| Operator | 1. claude:opus:xhigh, 2. pi:opencode-go/deepseek-v4.1-flash:high                                               | 同じ                                                                         | 同じ   |
| worker   | 1. pi:opencode-go/deepseek-v4.1-flash:high, 2. pi:opencode-go/muse-spark-1.3-contributor:high                  | 1. pi:opencode-go/deepseek-v4.1-flash:high                                 | 同左   |
| review   | 1. claude:opus:high, 2. pi:opencode-go/deepseek-v4.1-flash:high, 3. pi:opencode-go/muse-spark-1.3-contributor:high | 1. claude:opus:high, 2. pi:opencode-go/deepseek-v4.1-flash:high            | 同左   |


- personal / work: 個人の責任範囲で扱うデータ / 仕事として組織・案件の利用条件に従うデータ
- 記法は `harness:model:effort`。先頭を優先し、使えなければ次へ fallback する。選んだ値は起動時に明示し、既定モデルや委譲先の選択に任せない
- automation（実値は各 `automation.toml` の `provider`）と、プロダクトが使う LLM モデルは対象外
- `opencode-go` の free/contributor 枠は upstream が予告なく消すので、差し替える前提で選ぶ
- 無料・格安枠を personal / work で使うときは、「非学習」「ZDR」の表記ではなく、契約期間・学習の可否・ホストの裏付けを確かめる

## 起動時の権限モード

新規・再開・fallback のすべてで bypass mode にする。委譲先だけ承認待ちで止まるのを防ぐためで、harness の deny / ask ルールは変えない。

- **pi**: 指定は不要（sandbox extension を再導入した場合は [pi の手順](references/pi.md)）
- **Claude Code**: `--dangerously-skip-permissions`
- **他の harness**: `--help` で対応する指定を確かめる。通常の権限モードへ黙って切り替えない

`worktree create --agent` は Orca の保存済みランチャーを使う。Orca Settings の Agents にある起動引数が、選んだ model・effort・bypass に合わないか確かめられなければ、`terminal create --command` で引数を明示する。

## 起動・連携は Orca 経由

別 repo での作業や独立したセッションが要るときに使う。それ以外の分担は agent の判断に任せる。harness の手順は [Claude Code](references/claude.md)・[pi](references/pi.md)、設定・認証・起動不調は [dev-env](https://github.com/wwwyo/dotfiles/blob/main/.agents/skills/dev-env/SKILL.md) を読む。

- **監督・結果待ち・並列作業の統合**: `orchestration` skill（Orca が配る）を使う
- **別 repo / agent / worktree への handoff**: `orca-cli` skill の Full Handoffs を使う。引き継ぎ先と送信確認を報告したら親は終了し、完了まで監督しない

Orca を使えない場合は、エラーを報告して別経路へ切り替えない。

1. 対話 session（TUI）を開く。同じ checkout なら `terminal create --worktree <selector> --command '<起動コマンド>'`、別 checkout が要るなら `worktree create --agent <harness>`。command 内の変数は委譲先の shell で展開されるので、値を埋め込む。`pi -p`・`claude -p` は、ユーザーが非対話実行を明示した場合だけ使う
2. `terminal wait --for tui-idle` の `satisfied: true` を確かめてから prompt を送る。turn の開始を確かめられなくても、同じ prompt を重複送信しない
3. 追加指示は同じ session に送り、回答後も残す。process が終了したときだけ、session ID を指定して対話モードで再開する

## 必ず入れる4項目

委譲先は親の会話を見ていない。欠けた前提は、別の worktree での作業、範囲外の変更、推測、未検証の報告になる。

1. **作業ディレクトリ（絶対パス）と、そこから出ないこと**
2. **触ってよい範囲と、触らないもの**。commit / push / PR 作成・merge・branch 削除を任せるか、手順が必須とする付随ファイル（意図ファイル・lock・生成物）も書く
3. **それだけで読めるタスク記述**。エラー文・テスト名・ファイルパス・既に決まったことを貼る
4. **検証可能な完了条件**と、自分で検証を回すこと。**報告形式**

## テンプレート

```
作業ディレクトリ: <絶対パス>
このディレクトリの中だけで作業する。他の worktree・他の repo には出ない。
触ってよいのは <ファイル / ディレクトリ>（手順が要求する付随ファイル — 意図ファイル・lock・生成物 — があればそれも含める）。<触らないもの> は変更しない。
commit / push / PR 作成 / merge / branch 削除は <委譲する操作を列挙する | すべて親がやる>。

やること:
<タスク。あなたはこの会話を見ていないので、必要なものはここに全部書く>
<エラー文・テスト名・該当ファイルのパスをそのまま貼る>
<既に決まっていること、試して駄目だった方法があれば書く>

完了条件:
- <検証可能な条件。テストが通る / コマンドが期待の出力を返す / 差分が意図どおり>
- 上の条件を自分で実行して確認し、満たすまで直し続ける

報告:
- 変更したファイル（絶対パス）と、何をどう変えたか
- 完了条件をどう確認したか（実行したコマンドと結果）
- <PR を作成した場合: PR URL と、CI・レビュー・draft/ready の状態>
- できなかったこと・判断を保留したこと
```

## 補足

- **強い境界は設定で作る。** prompt の禁止は、委譲先 session へのユーザーの指示で上書きされうる。再委譲も、深さや tool の allowlist を絞れるならそちらで封じる
- **親が PR を merge するなら、委譲先の停止条件を「ready 化まで」と書く。** bot の指摘に委譲先が push し続けると、親の merge と head が競合する
- **分割・起動と、repo 作成・初回 push・wiki 登録などの setup は、委譲の前に親が終える。**
- **personal のデータでは、認証操作（ログイン・窓口・署名）を人間に残し**、生成物は `.local.` 命名で git の外に置くと brief に書く。login・署名を tool に持つ harness では設定でも閉じる
