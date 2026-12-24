# Skill quality evaluation

継続管理するのは、評価ケース・採点基準・runner。結果は tree に置かず、記録した commit を参照する。
通常実行は指定commitのskillだけを評価する。比較が必要な変更では `--before` を指定し、
baselineは一時workspaceで実行する。oldのrunはこのtreeに保存しない。

## 記録済みの結果

2026-10-02 に Pi 0.87.1、`opencode-go/space-bunny-free`、thinking `high` で実行した。結果の全文は [commit ec6093c の results](https://github.com/wwwyo/skills/tree/ec6093c0faaa92ab97ec10acdcb3a0945b6578c9/.agents/skillctrl/evals/skill-quality/results) にある。その後ケースと fixture を変えたので、現在のケースとは一致せず、新しい集合では再評価していない。

| 評価 | 結果 |
| --- | ---: |
| 発火判定の正解 | 77/82 |
| 発火すべき 41 依頼の読み込み | 39/41 |
| 紛らわしい 41 依頼の誤発火 | 3/41 |
| 代表 6 タスクの基準達成 | 35/36（落ちたのは CLI の `schema rename` の例外終了） |

旧版 `1ff5341` との比較では、両側を採点できた 81 依頼の正解が 75→77、代表タスクが 34→35/36 だった。比較の成果物は残っていない。**この実測から全 skill・全 harness での精度維持は断言できない。**

## 方法と限界

- 対象の skill を Git archive で固定し、Pi 自身の loader で読む。対象 snapshot の SKILL.md を実際に読めたことだけを発火の証拠にし、自己申告・失敗した tool 要求・別 tree の skill を読んだ実行は数えない
- 新しい session で context files・自動 extensions・prompt templates・default skill discovery を無効にする。認証・user-level のモデル設定は既存環境を使う
- 発火後は操作開始前に終了し、未発火は正常な agent_end を待つ。API エラー・timeout・不正参照は正解にせず、比較では両側が採点可能な組だけを使う。欠測は無作為とは限らないので、割合を全依頼や実利用へ外挿しない
- 代表タスクは skill 利用を明示し、fixture と file tools だけを渡す。実装 agent は追加ヒアリング・shell・browser・network を使えない
- 依頼・基準は agent が作り、人による妥当性確認は未実施。明示的な否定を含む near miss が多く、通常の依頼を代表する標本ではない
- 各タスク 1 完了回なので、時間/token は総費用や速度の改善を示さず、標準偏差は同一タスクの反復分散ではない

## 再実行

mise管理のPi・Node・Pythonと既存Pi認証を使う。commit済みのskillを評価する。
raw JSONLはlocal workspaceだけに保存し、公開結果にはtool証拠・artifact・hash・採点を残す。

```bash
mise exec -- python3 .agents/skillctrl/evals/skill-quality/run.py \
  --workspace /tmp/skill-quality-workspace/iteration-1 \
  --ref HEAD --model opencode-go/space-bunny-free --jobs 4 --timeout 180

mise exec -- python3 .agents/skillctrl/evals/skill-quality/tasks.py \
  --workspace /tmp/skill-quality-workspace/iteration-1 \
  --model opencode-go/space-bunny-free --jobs 2

bash .agents/skillctrl/eval.test.sh
```

一時的な前後比較は fresh workspace に `--ref <current-commit> --before <baseline-commit>` を指定する。baseline には現行ケースの target skill を含む commit を選ぶ。`image-generation` → `media-generation` の rename より前の commit は target 検証で拒否される。

ref・model・Pi version・datasetが変わったworkspaceの再利用は拒否する。
未完了は `--retry-incomplete` と `--ids` で、過去dirをattemptsへ移して元入力から再開する。
result.jsonだけの削除は途中成果物が残るため拒否する。
発火検査のidsはcase ID、タスクのidsはeval name。

`probe.py <run-dir>` は確認済みfixtureコードをコピーして実行する。
UIはpreviewをlocalのhttp serverで配信してブラウザで開き、viewport.js全文をそのページの中で評価する。file:// で開くとiframeの中を読めない。
採点は [grader](vendor/skill-creator/grader.md) に沿い、grading.jsonを各runへ置く。

## この harness への変更をレビューするとき

- 正規化の適用順: 比較・採点の前に正規化が効いているか。順序が変わると既存結果との比較が壊れる
- `python -O` で `assert` が消える — 入力検証・境界条件を assert に書かない
- subprocess・sandbox 実行への env リーク（評価対象に親の env・認証が漏れないか）
- run 間の fixture reset: 前回 run の残存 fixture・cache が結果を汚さないか
- 採点不能な cache・skip 結果を採点の分母・分子に混ぜない
- 欠測は MNAR になりうる — 条件付き割合を全体へ外挿しない（「方法と限界」の原則）

## 結果を見る

```bash
mise exec -- python3 .agents/skillctrl/evals/skill-quality/review.py \
  /tmp/skill-quality-workspace/iteration-1 \
  --output /tmp/skill-quality-review.html
```

生成した `/tmp/skill-quality-review.html` をブラウザで開く。

標準 viewer の Outputs で成果物・基準別判定を確認する。比較 workspace の場合だけ `--benchmark <benchmark.json>` を渡して Benchmark タブも表示する。記録済みの run は、commit ec6093c の `results/tasks` を `git archive` で取り出して渡す。

review.py は [評価専用に保存した viewer](vendor/skill-creator/README.md) を使い、artifact 中の HTML が script を閉じる問題を埋め込み JSON の escape で回避する。
