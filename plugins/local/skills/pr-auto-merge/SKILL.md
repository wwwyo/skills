---
name: pr-auto-merge
description: "wwwyo/*・fudoki-hensansitu/* の open PR を見回り、Lead のレビュー結果・未解消の thread・CI・hard gate を確かめて、再レビューの依頼・bot の PR の修正依頼・止まった PR の Slack 通知・merge を出す routine。Orca automation または /pr-auto-merge で実行する。通常の単一 PR 作成・レビューには使わない。"
---

# pr-auto-merge (pr-merge-lane)

Lead の bot automation `pr-auto-merge`（15分間隔）が駆動する見回り。オーナーへの知らせを
`orca slack` で Lead として出すので、bot の外（project automation や手元の terminal）からは
notify・owner-merge・owner-merge-done が Slack に書けない。実装は `tools/pr_triage.py`。

役割分担:

- **`tools/pr_triage.py`（script）** — 全 open PR の事実収集と、機械的に判定できる条件を担当する
  （path の hold 分類・unaddressed 判定・再レビュー依頼の要否・競合/依存 CI・dispatch routing・
  hard gate・送信上限）。`gate` が次の action を plan に出し、merge の発行直前にも条件を再検証する。
  action が無い tick では executor session を起こさない
- **executor session（これを読んでいる agent）** — plan の action を順に実行する。
  script の判定を覆さず、plan にない action を足さない。内容の判断はしない
- **Lead（orca-bots の名義）** — PR の内容を [pr-review](../pr-review/SKILL.md) の手順でレビューする。
  PR が開いたときは Orca の GitHub トリガー（dotfiles の `pr-review` automation）で、それ以降は見回りの
  `request-review` が書く `@orca-bots 再レビュー: <sha>` で起きる。mention は PR の automation の会話が
  残っていなければ automation の prompt を持たない新しい会話で起きるので、依頼の本文に pr-review skill の
  手順で記録まで行うことを書く。結果を `review-result` で head SHA に紐付けて記録し、
  返答を見て自分の thread を `resolve-threads` で resolve する。merge はしない
- **実装者（Duet・オーナー・bot の PR を直す session）** — 指摘への対応を自分で判断して直す。
  見回りが直しに行くのは bot の PR だけで、Duet やオーナーの PR は対応待ちのまま 1 時間止まり、Lead の worker も直していなければ
  Slack でオーナーに知らせるだけにする（実装した人が判断して直すほうが良いため）

## レビューと thread の規則

merge には、現在の head を Lead がレビュー済み（`lgtm` か `changes` の記録）で、未解消の
review thread が 1 つも無いことが要る。thread は Lead・CodeRabbit・人のどれが始めたものも数える。

- Lead は指摘を must・should・nit のすべて thread にする
- 実装者は nit を含むすべての thread に返答する（直した・見送る理由）。返答の無い thread は、
  コードが直っていても未解消として merge を止める
- 直した thread は、Lead・review bot のどちらが始めたものでも直した実装者が自分で resolve する。
  実装者が閉じていなければ、Lead が再レビューで直ったことを確かめて resolve する
- 見送る thread は、Lead の nit なら実装者が「対応しない」と書いて自分で resolve してよい。Lead の
  must・should と CodeRabbit 等の review bot の thread を見送るときは、実装者は resolve せず
  Lead の再レビューを待つ（bot の thread は重さの区別が揃わないので must・should と同じに扱う）
- 人が始めた thread は、その人が resolve する。Lead は人の判断を代わりに閉じない
  （`resolve-threads` も人の thread を拒む）
- Lead は再レビューで、自分と review bot の thread を resolve 済みも含めてすべて確かめ、直っていなければ
  指摘し直す。未解消の thread は「返答があるか」「その返答で良いか」を見て、良ければ resolve する。
  見送りを認めないときは thread を残し、再レビューの本文（bot の名義）にリンクと理由を書く。
  thread への返信は gh しか手段が無く、オーナーの名義になるため
- 再レビューの依頼は見回りが出す。head が記録より進んだとき、または記録の後に Lead・review bot の
  thread へ実装者の返答があったとき（bot が自分の thread に書く追記は返答に数えない）、Lead が前回のレビューで残した thread を
  実装者が resolve したとき（resolve には返答が付かないことがあり、Lead が changes と言った head をそのまま merge しないため）。
  同じ head・返答への依頼は 60 分待つ。依頼の回数は、Lead がレビュー結果を返すまで head が進んでも
  数え続け、結果を返さずに切れた claim（会話の turn が止まった）も 1 回に数える。2 回に達したら
  再レビューを頼むのをやめ、`notify` でオーナーに Slack で 1 度知らせる。回数を head ごとに数えると、
  Lead の会話が止まったまま head が進むたびに 1 回目に戻り、止まった会話へ依頼を送り続けるだけで
  誰も気づかないため（止まった会話への `@orca-bots` は Orca に溜まり、Lead に届かない）。
  依頼の後に Lead が PR に返信（orca-bots の comment・review）しているのに記録が無いときは、止まったのではなく
  手順（`review-start`・`review-result`）を飛ばしたので、通知の見出しを「Lead が返信したがレビューの記録が無い」に
  書き分ける。返信から記録を補うことはしない（thread の確認・resolve を済ませたかが見回りには分からないため）
- resolve の表示は gh の名義（オーナー）になる。誰が確かめたかは Lead の本文と jsonl
  （`threads_resolved`）に残る
- 今の head に Lead の `lgtm` が出ていて、未解消の thread が無く、required check が green なら、
  実装者が自分で merge してよい。見回りの merge を待つと最大 15 分かかるため。条件は見回りの
  merge と同じで、always-hold の path を含む PR は実装者も merge しない

記録は `~/.local/state/pr-watch/reviews/<owner>__<repo>__<n>.json` に PR ごとに置き、書くのは
Lead の会話（`review-start`・`review-result`）だけにする。見回りの `state.json` と書き手を分け、
同じファイルを 2 つの process が同時に書かないようにする。`review-start` は 30 分の claim を取り、
claim が生きている間は別の会話も見回りも同じ PR のレビューを始めず、見回りは dispatch も
merge も出さない（前の head の lgtm が残っていても、読み直しの結果を待つ）。claim には会話の id
（`ORCA_AGENT_SESSION_ID`）を残し、Lead が止まったときの通知でどの会話かを示す。切れた claim を
`review-start` が取り直すときは、見回りが数える前に消えないよう記録の `expired_claims` に残す。

bot の依存更新のみの PR は、script が base/head の実 manifest 差分から全件の
更新種別を判定し、**全更新が minor/patch または devDependencies（major 含む）なら
Lead のレビューを待たず自動 ok** とする。runtime dependency の major、種別を確定
できない更新（range・タグ・downgrade・依存の追加削除・下記 mise を除く package.json 以外の
manifest、workflow 変更、rename を含むもの）、0.x 台の minor・0.0.x 台の patch 更新
（breaking の可能性があるため major 扱い）、peerDependencies の更新
（consumer の依存解決に影響）、依存以外の差分を含む PR は
Lead のレビューを待つ。判定の材料は PR タイトルの自己申告ではなく manifest の実差分。

mise の `[tools]` は開発用依存（devDependencies 相当）として扱う。Renovate と Dependabot に同じ規則を適用し、`mise.toml`・`.mise.toml`・`.config/mise/config.toml`・`home/dot_config/mise/config.toml` の固定 semver pin 更新だけなら、major・0.x minor・prerelease の更新を含め script が自動 ok とする。同じ dir の `mise.lock` は対応 manifest の写像として除外する。tool の追加/削除・downgrade・range/alias・installer option・`[settings]`/`[env]` 等の変更が混ざるものは Lead のレビューに残す。CI・thread・always-hold・merge 直前の再検証は維持する。

## tick の手順（executor session）

1. plan を取得する:

   ```bash
   python3 ~/src/github.com/wwwyo/skills/plugins/local/skills/pr-auto-merge/tools/pr_triage.py plan
   ```

   gate は plan 書き出し時に `plan_generated` event を当日の jsonl に追記する。
   plan artifact は次 tick で上書きされるので、tick ごとの action 種別件数を
   事後に知る手段はこの event だけになる — `plan_generated` は `pr_count`・
   `action_count`・`actions_by_type` を残す。
   tick を二重に起動した疑いがあるときは、`plan.run_id` と `lock status` の
   `holder.run_id` を比べる。違う（または lock が無い）なら gate が新しい plan を
   書いているので、`plan` を取り直して新しい `run_id` で続ける。
   前 tick の lock が TTL を超えても解放されなかった場合、次の gate が
   stale lock を回収して `tick_abandoned` event（previous_run_id / previous_ts /
   age_seconds / reason）を記録する — この event が示すのは lock が TTL 内に
   解放されなかった事実のみであり、executor が終了した／未完了だったことの
   証拠ではない。tick が JST 日付をまたぐ場合、`plan_generated` と `tick_abandoned` は
   別日の jsonl に分かれて記録されることがあるため、関連する両日の jsonl を読み、
   `previous_run_id` を `run_id` に突き合わせて窓を確定する。
   lock の TTL（25 分）は tick 間隔（15 分）より長い。前の executor が走っている間の tick は
   `locked` で飛ばされるだけで、二重には走らない。release せずに死んだ lock は、
   25 分を過ぎた次の tick が回収する。

2. `plan.prs[*].actions` を順に処理する。`dispatch` は bot の PR だけに出る。未解消の thread・
   `CHANGES_REQUESTED` に加え、`CONFLICTING` と依存 manifest・lockfile 更新に伴う CI 失敗も対象。
   bot 以外の PR（team の agent の PR を除く。[対象の author](#対象の-author)）が同じ理由（と required check の失敗）で対応待ちになり、その待ちが始まってから
   1 時間、PR も動かず、Lead の worker も直していないときは `notify` が出る。待ちの始まりは
   見回りがその待ち（head と待ち理由の組）を最初に見た時刻で、state の `author_waits` に残す。
   競合や check の失敗は PR を更新しないので、PR の `updatedAt` だけで測ると、base の merge
   直後に起きた競合を「1 時間動いていない」と知らせてしまうため。Lead の worker は
   `orca bot work list --bot <bot>` の `working` で `idle` でない item で、`pr` の URL か title の PR の URL・
   `owner/name#N`・`name#N` で PR に結びつける（dispatch の worktree が detached だと `pr` は空になる
   ため）。`idle` の worker は入力待ちで止まっているので数えない。bot の一覧を読めないときは通知を次 tick に回し、work list を読めない bot は飛ばす。
   修正する author session は **references/repair.md** に従い、該当 PR・
   base・失敗ログだけを調べる。executor は dispatch 要否を再判断しない:

   | action | やること |
   |--------|---------|
   | `request-review` | `pr_triage.py request-review --repo <r> --number <n>`。script が PR の状態と Lead の記録を取り直し、まだ要るときだけ `@orca-bots 再レビュー: <sha>` を書く。`requested: false` は失敗ではない（plan の後に Lead がレビューした・閉じた・依頼済み） |
   | `dispatch` | `pr_triage.py dispatch --repo <r> --number <n>` を呼ぶ。revive / spawn の解決・上限・dedup・delivery 検証は script がやる。結果が `needs_escalate: true` なら、返された `reason` を `--reason` に渡して続けて `escalate` を呼ぶ。`defer`/`none` なら何もしない。`dispatched: false` の `reason` が stale plan（plan 取得後に指摘が解消された）でも失敗ではない — 再送・独自回復せず次 tick に委ねる |
   | `notify` | `pr_triage.py notify --repo <r> --number <n>`。script が PR を取り直し、まだ対応待ちで、待ちが始まってから 1 時間 PR が動かず、Lead の worker も直していないときだけ、repo の Slack channel（wwwyo/me と下の 2 つに当たらない repo は #wwwyo-me、wwwyo/jarvis・jarvish は #wwwyo-jarvis、fudoki-hensansitu は #fudoki）に `orca slack post` でオーナーを mention して投稿する。同じ head・待ち理由へは 1 回だけ。Lead のレビュー待ちの PR では、再レビューの依頼 2 回（結果を返さずに切れた claim を含む）に Lead が結果を返していないときだけ、止まっていそうな Lead の会話の id を添えて同じ channel に 1 回だけ知らせる（`kind: lead`）。`notified: false` は失敗ではない |
   | `escalate` | `pr_triage.py escalate --repo <r> --number <n>`（上限到達の旨を PR にコメントして打ち切り）。戻り値の `handle`（実査する terminal）を report の該当行に書く。打ち切りは tick では解除されない — 実査後の再開は `resume`（[pi の送信確認](#pi-の送信確認)） |
   | `merge` | `pr_triage.py merge --repo <r> --number <n>`。`merged: true` を確認する。`merged: false` / `blocked`・失敗・成功未確認なら理由を記録する。`ok: true` だけでは merge 成功ではない。**同じ tick の先行 merge で `CONFLICTING` になった、または plan 後に `mergeable` が復帰した PR は、同じ tick で再試行しない** — plan にない再実行を足さず次 tick の plan に委ねる。`merge` が書く `merge_blocked` は jsonl に残る |
   | `owner-merge` | `pr_triage.py owner-merge --repo <r> --number <n>`。always-hold の PR（team の agent の PR を含む。[対象の author](#対象の-author)）が Lead の lgtm・thread 0・CI green・conflict なしになったとき、オーナーしか merge できないので、repo の Slack channel にオーナーを mention して merge するか聞く（その投稿の thread でオーナーが Lead を mention して「merge して」と返すと Lead が起き、`merge --owner-approved <その返答の ref>` で merge する）。投稿の ref を state に残し、同じ PR・head へは 1 回だけ。`asked: false` は失敗ではない |
   | `owner-merge-done` | `pr_triage.py owner-merge-done --repo <r> --number <n>`。merge・close された PR の merge 待ちの投稿に、reaction（merge は `white_check_mark`、close は `x`）を付ける。merge・close は見れば分かるので投稿はしない |
   | `hold` | 何もしない。理由は report に載せる |

   Slack の投稿（notify・owner-merge）の文面は script が組み立てる。1 行目は報連相の種別とオーナーにしてほしいことが分かる見出し（オーナーの member ID の mention（`NOTIFY_MENTION`）に続けて `【相談】<PR タイトル> PR の merge 判断` など）、その下は理由・補足の「- 」の箇条書きだけにし、長い地の文は書かない。オーナーが Slack の通知の 1 行目で、自分が何をすればよいかを判断できるようにするため。形は `tests/pr-triage-plan.test.sh` が固定している。

3. report を書く（下記）
4. 最後に必ず `pr_triage.py lock release --run-id <plan.run_id>`。
   `gate` が保持したまま渡した run lock を executor session が引き継ぐ
   形なので、正常終了・中断・エラーのどれでも release する。run_id で
   所有者を照合するため、TTL 超で stale 回収された後に release しても
   別 run の lock は消えない

途中で script がエラーを返したら、その action を自分で代替実装せず
report に記録して次へ進む。merge した PR の worktree は dotfiles の `cleanup` automation が片付ける（live terminal が残る worktree は消さないので、終わった session の terminal を閉じた後の回で消える）。

## dispatch の作業中ガード

`gate` と `dispatch` が同じ条件で延期を判定し、`dispatch` は実行時に PR・
Orca worktree/terminal 一覧・git status を取り直す。次のいずれかなら送信・復帰・新規起動をしない:

- PR の更新（`updatedAt`・作成時刻・head commit 時刻の最新）から1時間未満。
  古い commit の push も拾うため `updatedAt` を使うので、コメント・レビューでも待機が延びる。
  時刻を取得できない場合も延期する。
- 対象 worktree の agent が working、live/状態不明 terminal が存在する、または
  terminal 一覧に接続中/接続不明の terminal がある。agentIdentity・writable・idle 表示に
  依存せず、shell も占有扱いにする（別 cwd から動く Claude subagent は status だけでは見えない）。
- 対象 worktree の index・tracked/untracked に変更がある、または clean を確認できない。
  remote host の git status はこの script では確認できないので延期する。

この節は PRD の旧 routing（idle terminal への再送・即時 spawn）に優先する。
旧「指摘発生から45分未満」は、このガードの合否条件には使わない。

現行の jsonl の `dispatch` event は送信成功を記録するが、指摘ごとの識別子・
起点時刻・送信対象との対応を保存しない。`repo` / `pr` / `sha` と後続の送信時刻や、
種別の集合である `kinds` だけから、当時の対象を一意に復元することはできない。
GitHub の現在の resolved 状態や author の後続活動を当時の状態として代用せず、
指摘と dispatch を推定で対応付けて伝達時間を算出しない（待機込みの時間も含む）。
計測を再開するには、送信時に選別された起点の識別子・時刻と成功送信との対応を
監査可能に記録し、PRD と集計仕様を別途整える。この PR では計測機能を追加しない。

延期 event は jsonl に残らない。plan と日次 Hold 表には確認時点の理由と、
算出できる場合の PR 更新待機の期限を表示するが、更新される状態表示であり、
延期履歴や実際のガード解除時刻の記録としては扱わない。延期の状況は Hold 表で
定性的に追い、ガード解除後の伝達時間や待機時間だけを分離して算出しない。
往復上限は terminal 閉鎖後に新しく修復を起動する場合も含めて適用する。

延期は送信回数を消費しない。使い終えた terminal は利用者が閉じるまで占有として残る。
draft は再レビュー依頼・dispatch・merge のどれも出さず hold にする。repo 固有の heavy.lock は汎用ガードには使わない。
判定直後に別 session が起動する race を完全に防ぐ共有ロックではないため、修復側も
書き込み開始前に [repair](references/repair.md) の確認を行う。

## 対象の author

見回るのはオーナー（`wwwyo`）・GitHub の bot・team の agent（`pr_triage.py` の `TEAM_AGENT_AUTHORS`）の PR で、ほかの author の PR は `hold: author <login> ineligible for lane` にする。team の agent の PR では、head が進んだときなどの再レビューの依頼と、Lead の lgtm・CI green・thread 0・conflict なしになったときの `owner-merge`（Slack でオーナーに merge を聞く）だけを出す。lane が `hold`（`team agent author: <login>`）になるので機械 merge せず、オーナーの Slack の承認（`merge --owner-approved`）でだけ merge する。未解消の thread・競合・CI の失敗は agent が GitHub のレビューの thread で受け取って直すので、dispatch・spawn も作者待ちの `notify` もしない（手元で spawn すると他人の branch に push することになり、Slack での知らせは thread と二度手間になる）。Lead のレビューが止まったときの通知は、ほかの PR と同じに出す。

## always-hold の例外（skillctrl の週次 upstream 更新）

wwwyo/skills の週次 upstream 更新（skillctrl-update workflow の App が
`automation/skillctrl-update` から出す PR）は、upstream 管理 skill（base の
`.agents/skillctrl/lock.json` の upstreams にあるもの）の本体と
`.agents/skillctrl/lock.json`・`skills-lock.json` だけを変えるときに限り、
`.agents` の always-hold から外して Lead のレビューに回す。その配下では名前（auth 等）に
よる hold も外す（upstream の script 名で恒久的に止まらないよう、内容は Lead が見る）。intent 審査と repo テストを
通った後に出る PR で、hold にすると誰も merge せず更新が届かないため。
手書き skill（この pr-auto-merge を含む）や他の file（intent・workflow・plugin
manifest 等）を含む、または author・branch が違う PR は hold のまま。

## merge の発行経路（規約）

この routine の merge の発行経路は `pr_triage.py merge` のみ。script は
発行直前に hard gate（`state`・draft・`mergeable`・unaddressed・required check・
path 分類・Lead のレビュー@head と記録後の返答の有無 または script の
依存自動 ok・intent 永続化）を
全件引き直すので、`gh pr merge` 直叩きはこの再検証を迂回することになる。

実装者が Lead の `lgtm` の後に自分で merge するのは規約どおり（[レビューと thread の規則](#レビューと-thread-の規則)）。
always-hold の PR は、オーナーが Slack の merge 待ちの投稿の thread で Lead を mention して「merge して」と返したら、Lead が
`pr_triage.py merge --repo <r> --number <n> --owner-approved <返答の Slack の ref>` で merge する。
hard gate は全件引き直し、外すのは `lane=hold` だけで、返答の ref がその投稿の thread にあり（script が `orca slack read` で確かめる）、merge 待ちを聞いた head が今の head と同じときに限る。bot・app の投稿（`orca slack read` の `app: true`）は返答として受け付けない。返答の ref と書き手の表示名（`approved_by`）を merge の event に残すのは、後から誰が何を承認したかを追えるようにするため。返答の書き手がオーナーかは script では確かめられない（`orca slack read` は書き手を表示名でしか返さず、表示名は誰でも名乗れる）。オーナーの mention で起きた Lead が、Slack の出来事の書き手がオーナー（member ID `U09M56H5NE7`）であることを確かめてから `--owner-approved` を付ける。
承認の対象はその head の中身で、聞いた後に積まれた commit は承認されていないため。
それ以外で `gh pr merge` を直接使うのは規約外として扱う — 緊急時だけ、理由を PR に書く。**draft PR は lane では merge しない** — plan が draft を
hold し、hard gate も `isDraft` を弾く（plan 後に author が draft 化した
場合も含む）。author の ready 化後に
通常の判定へ回る。merge は squash 固定・branch 削除付き。

## report

`plan.report.md`（`wwwyo/me` の `daily/<date>/pr-watch.md`）は**人間が読む
日次レポート**で、PR の現在の決着と保留理由だけを書く。

Merge の掲載と merge 件数は、当日の jsonl に script の merge 成功実績が
ある PR だけを対象にする。本人による手動 merge は人間向けレポートに載せない。

`plan.report.jsonl`（同じ dir の `pr-watch.jsonl`）を**唯一のログ**とし、
script の action・review・エラー実績と executor の長い判定根拠・参照URL・
状態再取得・次回への引き継ぎをここに集約する。`pr-watch-log.md` は生成・追記しない。
script の実績 event を手書き・編集せず、補足は `note` event で残す:

```bash
# 短い補足は flag で直接流す（JSON を組み立てる helper を書かない）
python3 ~/src/github.com/wwwyo/skills/plugins/local/skills/pr-auto-merge/tools/pr_triage.py log \
  --message '再取得で head の変更を確認。次回は新しい head で再判定する。' \
  --repo wwwyo/example --pr 1 --sha '確認した head' \
  --source https://github.com/wwwyo/example/pull/1
# 長文・改行・URL を多く含む補足は JSON ファイル（message 必須）
python3 ~/src/github.com/wwwyo/skills/plugins/local/skills/pr-auto-merge/tools/pr_triage.py log --input /tmp/pr-watch-note.json
# 必要な補足だけを読む。--event は複数指定可、--limit は絞り込み後の最新件数。
python3 ~/src/github.com/wwwyo/skills/plugins/local/skills/pr-auto-merge/tools/pr_triage.py events --event note --limit 10
```

例: `{"message":"再取得で head の変更を確認。次回は新しい head で再判定する。",
"repo":"wwwyo/example","pr":1,"sha":"確認した head",
"sources":["https://github.com/wwwyo/example/pull/1"]}`。
`note` は補足ログであり action・verdict・送信成功・merge 実績を変更しない。
空振りや tick ごとの件数を重複記録せず、次回に必要な
情報（残存理由・判断の根拠）だけ補足する。
既存 `pr-watch-log.md` の移行時は、原文と元ファイルの日付・path を `note` に
保持して読み戻しを確認してから旧ファイルを削除する。過去の実績 event として再生成しない。
**note の JSON を組む独自 helper を書かない** — キーを取り違えた helper は
executor 自身の例外になり、tick の作業を巻き戻す（実例: `KeyError` を直して再実行）。
`--message` 等の flag か `--input` のファイルのどちらかで渡す — 余剰キー・型不正は
script が構造化エラーで弾く。

- **executor の最終 assistant 出力の末尾に、tick の結果を1行に要約した固定行を必ず置く**。
  jsonl の代替ではない — Langfuse の transcript だけを見る評価・監視が md・jsonl を
  開かずに tick の判断を再構成するための要約。`plan` と当日の jsonl から作り、次の形を守る:

  ```text
  tick-summary: date=<YYYY-MM-DD> run_id=<plan.run_id> request_review=<n> dispatch=<n> notify=<n> escalate=<n> merge=<n> owner_merge=<n> hold=<n> error=<n> blocked=[<理由>:<n>,...]
  ```

  `request_review`・`dispatch`・`notify`・`escalate`・`merge`・`owner_merge`・`hold` は plan のその action 件数で
  （`owner_merge` は `owner-merge` と `owner-merge-done` の和）、
  同じ値が `plan_generated` の `actions_by_type` に残る — plan は次 tick で
  上書きされるので、事後に照合できるのはこの event になる。
  `blocked` はこの tick の `merge` が返した `blocked`（jsonl の `merge_blocked`）を理由ごとに数える
  （`mergeable=CONFLICTING`・`head moved` など）。該当の無い
  field は 0・`[]` とし、行自体は省略しない。長い根拠は jsonl の `note` に残す。
  `pr-watch.md` の件数見出しは**当日累計**（merge・error は当日 jsonl 全体、hold は
  Hold 表の行数）、tick-summary は **per-tick** — 両者が一致しなくても不整合と
  読まない（後続 tick が同じ日次 file に追記する）。
  同じ理由で、md は後続 tick が Hold 行を書き換える（MERGED・他アクターの merge を外す）ため、
  ある時点の md に行が無いことを「未実施」の証拠にしない — 実施の有無は jsonl の
  `plan_generated`・action・`note` で確認する。
  action の無い tick（gate が `run: false` を返した tick）は md を書かないので、
  md の時刻・Hold 行は「最後に action があった tick」時点のもの — その間 merge・
  error は増えないが、他アクターの merge や author の対応で Hold の中身は変わりうる。
  在庫・実施の検証は md の見出しではなく、jsonl の `plan_generated`（`has_work`）と
  action event で行う。

dispatch ガードの延期も Hold に載せ、恒久的な保留と区別して日本語で理由を書く。
以下の表は dispatch ガード延期の `reason` だけを対象とし、返された理由以上の原因を
推測しない。送信上限・既送・author 非対象など、他の Hold 理由をこの表の待機理由へ置き換えない。

| `reason` | Hold に書く理由 |
|----------|----------------|
| `PR activity timestamp unavailable` | PR 活動時刻を確認できないため待機 |
| `PR recently updated; defer until <UTC>` | PR 更新後の待機（更新待機の期限 YYYY-MM-DD HH:mm JST） |
| `agent working or terminal live/unverifiable` | 作業中または terminal 占有・状態不明のため待機 |
| `worktree cleanliness unavailable` | worktree が clean か確認できないため待機 |
| `worktree repository identity unavailable` | worktree のリポジトリ識別を確認できないため待機 |
| `dirty worktree` | 未確定の変更があるため待機 |

`reason` 内の部分文字列 `defer until <UTC>` を JST に変換する。これは PR 更新待機の
期限であり、他のガードも含めた実際の解除時刻ではない。時刻のない理由に期限を
推測して付けず、worktree の確認不能だけから一時的・恒久的とも断定しない。

dispatch と notify は修正依頼・通知を送った中間状態で、PR の決着ではない。その
見出し・件数・成果一覧は md と最終返信に載せず、送信履歴は jsonl（`dispatch`・`owner_notified`）に残す。
修正待ちの open PR は Hold にまとめ、待っている理由を書く。Hold 表の行数が plan の hold 件数より多いのは正常（dispatch 済みで author 対応待ちの PR も Hold に載る）— tick-summary の `hold=` と突き合わせて不整合と読まない。

```markdown
# PR Watch — YYYY-MM-DD

当日累計: merge N 件 / hold K 件 / error E 件
（merge・error は当日 jsonl の merge / tick_error・失敗から数え、hold K は
 下の Hold 表の行数 — plan や前 tick の見出しの数字を写さない）

## Hold
（merge されなかった open PR を 時刻（JST）|repo|PR|理由 の表で。always-hold path（人の判断）・
Lead のレビュー待ち・thread の返答待ち・draft（author ready 待ち）・CI 待ち・dispatch 済みで author 対応待ちなど。
Lead がレビュー済みで残りの機械的条件（CI・mergeable 等）を待っている PR は
「Lead レビュー済み・<条件>待ち」と書き、「script判定待ち」のような曖昧な
説明にしない。同じ PR は1行に集約する — jsonl は日ごとのファイルなので、
日をまたいだ履歴は `daily/<date>/` を遡る。Lead のレビューが届かず打ち切った PR
（依頼 2 回）は理由にそれを明記する）

## Error
（tick_error・script 失敗・dispatch の revive/spawn 失敗があった日だけ。
時刻（JST）|内容 の表で。plan の action を処理しきった=送信成功ではない — 
失敗した dispatch はここに明記し、Hold の理由にも残す）

## 修正
（競合・依存 CI を実際に修正して push した PR を 時刻（JST）|repo|PR|内容・根拠 の表で）

## Merge
（その日 routine が merge した PR を 時刻（JST）|repo|PR|内容 の表で。Merge は常に
レポートの最下部に置く）
```

- 全ての表に独立した `時刻（JST）` 列を置き、時刻の降順（新しい順）で並べる。
  Hold は最後に状態・理由を確認した時刻、Merge は GitHub の `mergedAt`、
  Error はイベントの発生時刻、修正は修正を確認した時刻を使う。
  日付が当日と異なる時刻は日付も併記する。確認できない時刻は「未確認」として末尾に置く。
- **PR は必ずリンクで書く**。repo 列がある表（Hold・修正・Merge）は PR 列を
  `[#<n>](https://github.com/<repo>/pull/<n>)`、repo 列が無い本文（Error の内容など）は
  `[<repo>#<n>](https://github.com/<repo>/pull/<n>)` にする。URL は repo と番号から
  常に組み立てられるので、裸の `#<n>`・リンクでない `<repo>#<n>` を残さない。PR 列は
  リンクだけにし、PR タイトルは理由・内容の列の先頭に置く。
- head SHA は `pr-watch.md` に載せない。列・理由・内容への埋め込みも避け、
  判定と head の対応・長い根拠・引き継ぎは jsonl に残す。
- hold の理由が主役（1行で読めること）。該当の無い節は出さない
- escalate した PR の Hold 理由は「人間の実査待ち（handle <handle>）」と書き、
  「次 tick で実査」とは書かない — `escalated` は tick では解除されず、次の tick は
  hold を返すだけなので、routine が実行しない宿題を report に残さない
- report 更新直前に、plan の PR と既存 Hold の state・head・mergedAt を GitHub から
  取り直す。MERGED は Hold から外し、当日の routine の merge 実績がある場合だけ
  Merge に移す。CLOSED も Hold
  から外す。取り直しで plan 後に変わったと分かったものは TOCTOU として
  jsonl の note に記録し、md には書かない。action は追加しない。
  取り直し自体に失敗した PR は TOCTOU の一覧とは別に扱い、取得を試みた時刻つきで
  「未確認」を md の当該行に書く（時刻ごと md 側に残す）。現在 open と断定
  しない。過去の失敗は Error に残す。
- Hold の理由は1行で書き、長い根拠は jsonl の note に置く（md の節の外に段落をぶら下げない）
- 失敗の断定と未取得・未検証を混ぜない。API ・check が取れなかった、
  確認できなかったは「未取得」「未確認」と書く。billing 障害・infra 障害・
  upstream の不具合のような原因断定は、API 応答・status page・upstream の
  issue 等の根拠を引いたときだけ書く — 「動かなかった」だけの観測を
  原因の断定として書かない
- 競合・依存 CI を実際に修正して push したものは `## 修正` に根拠付きで載せる。
  修正依頼の送信だけではこの節に載せない。[セキュリティ修正の例外](references/repair.md#cooldown)で修正したものも `## 修正` に載せ、それ以外の cooldown 待ちは Hold に解除日時を書く
- `orca file open` で開くのは merge があった日だけでよい（hold だけの日は開かない）

file の分類は script が適用する。always-hold の path（お金・認証・agent の設定等）を含む PR も
Lead のレビュー・再レビュー依頼・対応（通知・dispatch）は他と同じに回し、merge だけを出さず人の判断として hold する。
レビューを止めると、指摘に返答があっても再レビューされず、人が merge を判断する材料が揃わないため。
merge できる状態になったら `owner-merge` でオーナーに聞く。依存・tool の manifest と lockfile は
置き場所ではなく file 種別で分類する（GitHub Actions の `*.lock.yml` は生成物で常に hold）。

## references

| ファイル | 読むタイミング |
|---------|---------------|
| `references/repair.md` | dispatch 先が thread への返答・競合・依存 CI を調査/修正するとき |
| `tools/pr_triage.py` の docstring / `schema` subcommand | script の挙動を確認したいとき |

## 運用上の前提

- archive 済み repo の open PR は列挙段階（`list_open_prs`）で除外する。
  archive 済み repo は read-only で push も merge もできないため、hold
  の対象にも報告にも載せない（毎 tick 判断待ちに積み続けない）
- spawn を要する dispatch は、対象 repo の canonical checkout（Orca の repo
  一覧と `~/src/github.com/<owner>/<repo>` から1つに定まるもの）があるときだけ
  gate が出す。無い・一意でない repo は dispatch ではなく hold
  （`canonical checkout ambiguous or unavailable for <repo>`）になり、PR への
  コメントも spawn の試行も起きない — ローカル環境の不足を PR 側の障害として
  escalate しない。`ghq get <owner>/<repo>` で checkout を置けば次 tick から
  spawn に戻る。gate が jsonl に残す `dispatch_unavailable` がその記録になる。
- `gh` はネットワーク/認証が要るので sandbox 外で実行する
- 読み取りの `gh` 呼び出しは一時的なネットワーク失敗（`can't assign requested
  address`・connection reset・5xx・timeout 等）を最大 3 回まで自動リトライする。
  書き込み（`pr comment`・`api` の POST/PATCH）は二重実行を避けるため再送しない。
  リトライ後も失敗した tick は従来どおり `tick_error` を残して fail-closed で
  終わり、plan も merge も残らない（単発の瞬断で tick 全体を落とさないための
  分離で、失敗を隠すものではない）
- review bot の approval は merge 条件にしない。Lead は approve を出さない（bot reply に approve が無く、
  gh で出すとオーナーの名義になる）。Lead のレビューは `review-result` の記録で、CodeRabbit 等の
  指摘は unaddressed reviews・CHANGES_REQUESTED として hard gate が止める
- script の失敗（API エラー）は fail-closed: その tick では merge しない。再試行は次の tick に任せる
- dispatch の送信前失敗は送信上限とは別に数え、同一 head・同一エラーが3回続くと
  script が `needs_escalate: true` を返す。返された理由で escalate し、ローカル環境の
  調査待ちとして Hold に残す。上限到達前は異なる head・エラーで連続回数が戻り、
  送信準備が完了したら失敗記録を消す。上限到達後は自動再試行しない。
  数えるのは送信準備の経路（Orca での worktree・terminal の確保から送信まで）に
  限り、GitHub の facts 取得は対象外 — 全 PR が同じ理由で同時に失敗する共有 API を
  上限に数えると、障害の復旧後も全 PR が実査待ちになる
- dispatch の delivery が未確認なら、入力が届いた可能性があるため pending を
  残し、自動再送せず reason 付き escalate とする。terminal を確認してから復旧する
- 送信前に失敗した dispatch（`tui-idle not satisfied` 等）が作った terminal は
  script が閉じる（理由に `terminal closed`）。閉じられなかったときは
  `terminal close failed (残置)` が付く — 残置した terminal は次 tick の
  dispatch ガードが占有とみなし、同じ PR を defer し続けるので、report の
  `handle` から実査して閉じる
- 依存 manifest・lockfile は置き場所ではなく file 種別で分類する。
  `apps/api/package.json` のように hold path 配下にあっても always-hold には
  ならず、bot の依存更新のみなら自動 ok 判定、それ以外は Lead のレビューに進む。
  manifest と同じ PR で hold path の非依存 file を触る場合は従来どおり hold
- 送信上限（同一 head 3回・往復 3 ラウンド）に達した PR は escalate 済み
  として扱い、routine はそれ以上 dispatch しない。解除するのは人間の実査後の
  `resume` だけで、tick は待たない

## pi の送信確認

修復 worker の新規・復帰起動は delegate の worker/personal からモデル・thinking を読み、mise 経由の pi 対話 session に指定する。Orca が `turn_started` を返さない local pi では、対象 cwd の session JSONL に今回の固有 delivery marker を持つ新しい user input と、その後のエラー・中断ではない、内容のある assistant generation があることを script が確認する。本文は報告に出さない。入力受付だけを成功とせず、直接 CLI の dispatch も lock で直列化し、送信前に pending を保存するため、中断・未確認時も同じ head へ自動再送しない。remote host・独自 session dir などで確認できない場合は reason 付き escalate とし、terminal を実査してから復旧する。`dispatch_failed`（名目 turn_started not observed）は未送信の確定ではない — `worktreePath` 欠落や観測窓より遅い generation でも起こる。escalate した PR の実査は、report の `handle` から terminal の `agentIdentity` / `worktreePath` と、対象 worktree の session JSONL に delivery marker 付き user input と後続 generation があるかを先に見る。

解除は `pr_triage.py resume --repo <r> --number <n> --reason '<実査結果と再送してよい根拠>'` — `escalated`・`delivery_pending`・失敗回数・送信回数を数え直す（旧値は `resume` event に残る）。`escalated` は tick では解除されないので、実査しない限り plan は hold（`escalated previously`）を返し続ける。送達済み（marker 付き user input と後続 generation あり）の PR に resume を使わない — 同じ head への二重送信になるので、worker の完了で head か指摘が変わるまで Hold に置く。
