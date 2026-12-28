# skills

wwwyo の共有 agent skill の正本。Claude Code・Codex・pi へは plugin / package として配り、claude.ai（cloud）には core plugin だけを届ける。開発環境の設定（各 tool への登録・hooks・chezmoi）と、その知見を持つ dev-env・langfuse skill は [wwwyo/dotfiles](https://github.com/wwwyo/dotfiles) が持つ。

## plugin の配布

| plugin | 置くもの | 届く先 |
| --- | --- | --- |
| `core` | 環境に依存しない汎用 skill（コード・UI・画像・動画・3D の生成）。入口は mode | cloud と local |
| `local` | Orca・dotfiles・mise・ローカル CLI・手元の path や secret を前提にする skill | local だけ |
| `team` | Slack で人や agent とやり取りする手順 | Orca の bot の home と手元の Claude Code の全体設定 |

marketplace 名は Claude・Codex とも `wwwyo`。Claude の marketplace には別 repo の `marketing`（[wwwyo/marketingskills](https://github.com/wwwyo/marketingskills) の fork、入口は marketing-mode）も載せる。skill と tool は fork に置き、この repo にはコピーしない。

- skill の所属は `plugins/<plugin>/skills/<name>/` の置き場所で決まる。足す・移すときは `git mv` し、`scripts/sync-plugin-manifests.py` で Claude・Codex・pi・skillctrl の定義を再生成する。手で書くのは `.claude-plugin/marketplace.json` の plugin の説明と MCP だけ。`tests/plugin-manifests.test.sh` が一致と skill 名の重複を検査する
- **plugin の横断参照は禁止**。plugin は自分の dir だけがコピーされ、別 plugin の skill に頼ると届かない環境で手順が切れる（名前での言及も含む。`tests/plugin-boundaries.test.sh` が検出する）。要る手順は自分の skill に書くか、その skill を同じ plugin に移す
- この repo の中だけで使う skill は `.agents/skills/<name>/` に置き、`.claude/skills/<name>` から相対 symlink を張る（今は `ui-sdk` だけ）。plugin に入れると、使わない所にも配られる
- plugin root に skill を symlink で集めない。Codex が cache へコピーするときに symlink を落とす
- plugin で配る MCP は marketplace の entry に `mcpServers` で inline に書き、credential は `userConfig`（sensitive）で受ける。marketing の MCP だけは fork の `.claude-plugin/plugin.json` に書く（fork では entry 側の `mcpServers` が読まれない）
- tool が自分で配って自動更新する skill（`orca-cli` 等）は置かない。tool が書く copy と二重に読まれる
- 同梱の tools は SKILL.md の dir からの相対 path で呼ぶ。hook など agent 以外は canonical checkout（`~/src/github.com/wwwyo/skills/plugins/<plugin>/skills/...`）を指す
- **main への merge は即本番**。pi・Devin と Claude Code の local は canonical checkout を直接読む。skill の rename・削除・plugin 間の移動は、それを読む consumer（dotfiles の hook・Devin の link、他 repo の orca.yaml）の切替と同時に merge する

tool ごとの読み込み方・編集の反映・確認コマンドは [dev-env の skill-plugins](https://github.com/wwwyo/dotfiles/blob/main/.agents/skills/dev-env/references/skill-plugins.md) を参照する。

## セットアップ

ツールは mise で管理している（CI は PR の base commit の `mise.toml`・`mise.lock` を信頼済みの pin として読む）。

```bash
mise install
skillctrl check                                  # 受理 hash の drift を offline で確認
python3 scripts/sync-plugin-manifests.py         # plugin 定義を再生成（--check で検査のみ）
for t in tests/*.test.sh .agents/skillctrl/*.test.sh; do bash "$t"; done
bun install && bun run lint:md                   # README・AGENTS.md・手書き skill の markdown は 1 ファイル 2,000 字まで
claude plugin validate .
```

## Skills 管理

skill の検索・追加・作成・改善・更新・削除は `skillctrl` に統一し、手順は [skillctrl skill](plugins/local/skills/skillctrl/SKILL.md) と [.agents/skillctrl/README.md](.agents/skillctrl/README.md) に従う。skill の追加・削除・移動をしたら `scripts/sync-plugin-manifests.py` の生成物も同じ変更に含める。

- upstream 管理 skill を意図的に変えるときは、保ちたい振る舞いの理由を `.agents/skillctrl/intents/<name>.md` に書き、検証後に `skillctrl record <name>` で受理する（同梱の tools を変えたときも）。手書き skill は受理 hash の対象外
- skill・reference・intent には今の規則と、それを守る理由だけを書く。誰がいつ決めたか・前はどうだったかは commit と PR に残す（`tests/no-decision-memos.test.sh` が検出する）
- skill が持つ tools の回帰テストは `tests/<tool>.test.sh` に置く（CI は skill の dir の中を回さない）。skill の手順・文章はテストの対象にしない
- 自動で読まれる skill（`disable-model-invocation` を付けない）は、入口と、コード・デザイン作業の外で話題が出たときに使う skill だけにする。作業の一手順になる skill は command only にする。名前では起動できないので、入口の playbook から相対 path のリンク（`../<name>/SKILL.md`）で辿る
- 独立 skill として残すかの基準は「その skill だけを目的に起動する場面があるか」。無ければ既存 skill の reference か節にする
- 運用ルールの根拠は発生源に、守る手順は適用時に読む skill に書く。両方に全文を書くと drift する
- rename・移動・削除では、path だけでなく link の表示名・anchor も repo 全体と dotfiles・wwwyo/me を grep して残存参照を消す
- gh-aw の `.md` を変えたら `gh aw compile` の生成物と、`uses:` が変われば `.github/workflows/actions.lock`（`gh-actions-lock --no-narrow`）も同じ変更に含める（[gh-aw](https://github.com/wwwyo/dotfiles/blob/main/.agents/skills/dev-env/references/gh-aw.md)）

## 他 repo・他セッションから触るとき

main から worktree を切って作業し、PR で入れる。canonical checkout は pi・Devin・Claude Code の local が直接読む本番なので、そこで branch を切り替えない・未 merge の変更を置かない。
