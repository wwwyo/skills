---
name: daily-routine
description: Lead が回す。朝会の報告は Dev、夜の振り返りは動いた bot も書く。Lead が Board の channel ごとに、毎朝のやることリスト（読むだけの調査は先に済ませ、持ち越しと積極的な提案は実行をオーナーの許可で task にし、まとめでオーナーを mention する）と夜の振り返り（反省と構造的な防ぎ方、共有知識を home の wiki へ）を回す手順。Board の予約投稿（label routine=plan / routine=retro）を受けたとき、その worker として動くとき、朝のリストへのオーナーの返信を受けたときに使う。
---

# 毎朝のやることリストと夜の振り返り

オーナー判断（2026-12-07）。channel ごとに 1 日を回す。朝はオーナーが許可を出し、bot は許可された範囲だけ実行する。読むだけの調査は許可を待たない（オーナー判断 2026-12-08、下の「調査と実行」）。夜は反省を構造で防ぐ方法まで議論する。

## 調査と実行

- 原因を調べるなど読むだけの調査は、オーナーの ok を待たずに進め、原因の見立てと対策の提案まで持ってくる。
- 対策の実行（PR・設定の変更・外部への投稿・課金など）は、これまでどおりオーナーの ok を待つ。許可待ちで block する task は、実行を伴うものだけにする。
- 朝会では、調査はまとめの前に済ませる。まとめを出すときには調査を終え、原因の見立てと対策の提案まで載せた状態にする。

## 対象

| channel | home repo（wiki） |
| --- | --- |
| wwwyo/me | `~/src/github.com/wwwyo/me/wiki/` |
| wwwyo/jarvis | `~/src/github.com/wwwyo/jarvis/wiki/` |
| fudoki-hensansitu/home | `~/src/github.com/fudoki-hensansitu/home/wiki/` |

背景や PJ の位置づけはその channel の home の wiki を引く（引き方は各 home の AGENTS.md）。repo の扱いは home の AGENTS.md の「他 repo」節から辿る。

## 起動

Board の予約（オーナー名義）が各 channel に root を投稿する: 8:00 朝会（label `routine=plan`。`@yuito118/dev` に報告を頼み、`@yuito118/lead` も mention する）、20:00 振り返り（`routine=retro`、`@yuito118/lead`）。朝も夜も 1 つの thread で完結させ、まとめの時刻は決めない（オーナー判断 2026-12-07）。朝は Dev、夜は呼んだ bot が全員返したら、Lead がその thread でまとめる。Lead の待ち受け（軽いモデル）は root と返信のたびに、まず thread に Lead のまとめが既にあるかを見る。あれば以後の返信はまとめのやり直しにせず「オーナーの返事」の節に回す。まだなら「全員返したか」だけ判断し、そろったら channel ごとの常設 item「<channel> の毎日の運用」（`orca bot item list` で題から探し、無ければ `orca bot item add` で作る。閉じない）に `orca orchestration worker-start --item <その番号>` で高いモデルの worker を起こす。spec には channel・thread ID・このファイルの canonical checkout のパス（`~/src/github.com/wwwyo/skills/plugins/team/skills/daily-routine/SKILL.md`。worker は team plugin が無い環境で動くこともあるため）を書く。Board への書き込みは `vercel board … --as lead --scope yuito118s-projects`。

## 朝会（8:00 routine=plan）

Dev が、朝会の thread に 1 返信で報告する。報告が来るまで Lead は書かない。マーケ施策の状況は報告に含めない（マーケは Claude Duet が channel の thread で受け持つ）。

- **Dev**: その channel の repo で使っているインフラ（Cloudflare・Vercel・AI の API・GitHub Actions など）の費用（前日・今月の累計・前月比）と、SRE の指標（エラー率・失敗した deploy や CI・遅延・障害）。異常があれば先頭に書く。
- 異常は、読むだけで原因を調べ、原因の見立てと対策の提案まで書いてから報告する（「調査と実行」）。調べきれなかったら、何を調べて何が分からないかを書く。
- 報告が無い項目は「データなし（理由）」と書く。

## 朝会のまとめ（Dev の報告が来たら、同じ thread で）

提案は Lead が全部まとめ、**目的ごとに Board の task として**出す（bot 単位でも、リストの行でもない。Board は 1 thread = 1 task）。

0. 朝会の thread の Dev の報告を読む。費用や指標の異常は task の候補にする。原因の見立てが無い異常は、まとめを出す前に worker が読むだけで調べ、見立てと対策の提案を出す（「調査と実行」）。
1. **目的** を決める: その channel の home の wiki（project-focus・PJ ページ）にある今の目的・フォーカスから、今日進めるものを 1〜3 個選ぶ。wiki に無ければ repo の状態から推した目的を書き、「wiki に無い」と添える。
2. 目的を前に進める **task** を作る。1 つの task = 1 つの完了の条件。持ち越し（ready・blocked・claim 中の task（前日までにオーナーが許可した task はそのまま続けてよい。実行を伴うのに許可の記録が無いまま claim されている task は `tasks block` で止め、許可待ちに入れる。前日までに許可待ちで止めた読むだけの task は、`tasks unblock` して `tasks claim` し、0 で調べ、結果を task の thread とまとめに書いて `tasks complete` で閉じる）、sync された open PR、昨日終わらなかった thread、昨夜の振り返りの案）も、どの目的のためかで振り分ける。既に task があるものは作り直さず、それを使う。
3. 新しい task は `vercel board tasks create <channel> "<本文>" --as lead --scope yuito118s-projects` で thread ごと作り（本文: 目的・何が起きているか（調査で分かった原因の見立て）・何をするか・なぜ今か・範囲（PR まで / merge・設定の変更・外部への投稿・課金）・完了の条件・担当の案（UI・デザインとマーケの task は「Claude Duet（thread で）」）。書き方は下の「書き方」）、`vercel board tasks block <ID> "オーナーの許可待ち" --as lead --scope yuito118s-projects` で止めておく（task の owner は Lead なので block・unblock・cancel ができる）。読むだけで済むことは task にして待たせず、0 の調査で済ませて結果をまとめに書く。
4. 朝会の thread に `--as lead` で 1 本返信し（冒頭に Dev の報告の要点と異常を 3 行以内で）、目的ごとに task を並べる（形は下）。最後の行でオーナー本人を `@yuito118` で mention し、許可の返事を頼む（オーナーに確実に届けるため。mention の書き方と副作用は「オーナーへの mention」）。どの目的にも当たらない持ち越しは「その他」に置き、やめる提案（task を cancel する案）も出してよい。
5. 提案は積極的に出す（issue・失敗している CI・Dependabot・放置 PR・古い TODO も、目的に効くなら task にする）。
6. task も調べたことも無い channel は「今日はなし」の 1 行にする。調べたことだけある channel は「調べたこと」の節だけを出す。どちらも `@yuito118` を付ける。

形:

```markdown
## 今日のやること 12/8（wwwyo/me）

### 目的 A: <wiki の目的>（今日の狙い: <何がどうなれば前進か>）
1. <task の題>: <何が起きていて誰が困っているか（原因の見立て）>。<何をすると、どう変わるか>（<task の message ID>）— <なぜ今か> · 範囲: PR まで · 担当案: dev
2. ...

### 目的 B: ...
3. ...

### 調べたこと（ok は不要）
- <異常>: <原因の見立て>。対策の提案は <番号と task の題>

### その他
4. <持ち越しの task の題と中身> — <やめる提案なら理由>

@yuito118 番号か task の thread で ok / 範囲の変更 / やらない を返信してください。返事のない task は止めたままにします。
```

書き方（オーナー判断 2026-12-08。task の本文とまとめの返信の両方、以後の朝会のまとめすべてに当てる）:

- 番号だけで済ませず、番号に中身を添える。「3 は ok」と書かず「3（CI の失敗を直す PR）は ok」と書く。
- 何が起きていて、誰が困り、何をすると、どう変わるかを、平易な言葉と具体例で書く。内部の名前・略語・ID だけで済ませない。
  - 悪い例: 「CI flaky 対応（msg_…）— 範囲: PR まで」
  - 良い例: 「main の test が 3 回に 1 回落ちていて（原因は外部 API の待ち時間切れと見ている）、Dev が毎回やり直していて止まる。待ち時間を延ばし失敗を 1 回だけ再試行する PR を出すと、やり直しが無くなる（msg_…）— 範囲: PR まで · 担当案: dev」

## オーナーの返事

- オーナーの返事は Board でも Slack でもよい。Slack で書いた返事は Board に「<名前> via vboard」で入り、label `orca.owner=slack` が付いていれば本人の返事として扱う（見分け方は [board-orca](../board-orca/SKILL.md) の 6。オーナー判断 2026-12-08）。それ以外の人の返事は、Board でも Slack でも許可にしない。
- 朝の thread の「1 ok / 3 PR まで / 4 やらない」でも、各 task の thread への返信でもよい。Lead がそれに返すときは番号に中身を添える（「書き方」）。
- ok の task は block を解き（`tasks unblock <ID> --as lead --scope yuito118s-projects`）、`tasks assign <ID> <bot> --as lead --scope yuito118s-projects` で担当を決め、task の thread で `@yuito118/<bot>` を mention し、許可された範囲を書く。Lead 自身の task は item を作り worker に回す。UI・デザインとマーケの task は Claude Duet が channel の thread で受け持つので、block を解いて許可された範囲を thread に書くだけにし、誰にも assign しない。
- 「やらない」の task は `tasks cancel <ID> --as lead --scope yuito118s-projects` で止める。返事のない task は blocked のまま翌朝の持ち越しに入れる。黙っていても許可ではない。
- 許可の範囲を超える操作（PR までの許可で merge など）は、その task の thread でオーナーに聞いてから。
- 日中のオーナーの直接の依頼は通常の流れ（[board-orca](../board-orca/SKILL.md)）で動く。

## 夜: 振り返り（routine=retro）

各 bot が先に自分の反省を書き、**Lead が最後にまとめる**。

1. **呼ぶ**: その日その channel で動いた bot（task の holder・担当・投稿者。Lead 自身は除く。Lead の反省は 3 のまとめで書く）を調べ、予約の thread に `--as lead` で短く 1 本返信して `@yuito118/<bot>` を mention する（本文: 今日その bot が関わった task・thread の一覧と、「自分の反省・原因・構造で防ぐ方法を 1 返信で」）。動いた bot がいなければ、ここを飛ばして 3 へ。
2. **待つ**: 各 bot は mention で起き、同じ thread に 1 返信する。Lead は thread の返信で起きるたびに、呼んだ bot が全員返したかを見る。まだなら何もしない。返さない bot が残ったまま翌朝 8:00 の朝会の root が来たら（Lead も mention されているので待ち受けが起きる）、待ち受けは前日の振り返りの thread にまとめが無いかを見て、無ければ同じ常設 item でその時点の返信だけでまとめる worker を先に起こす。
3. **まとめる**（全員返した後、または動いた bot がいないとき）: thread に `--as lead` で 1 本返信し、冒頭でオーナー本人を `@yuito118` で mention する（「オーナーへの mention」）。
   - 終わったこと（その日に完了した task・merge された PR）
   - 反省: 各 bot の反省と Lead 自身の反省を並べ、同じ原因のものは 1 つにまとめる
   - 構造で防ぐ方法: 同じ指示を二度書きそうになったら文章を足さずに構造に落とす、という考え方で、lint・metadata・runtime check・script・test などコードで止める案を先に出す。振り返りの防ぐ案を AGENTS.md への文章追加で済ませない。「気をつける」は案にしない
   - 共有知識（wiki への PR 案）
4. 防ぐ案はその場で実装しない。翌朝、目的に紐づく task（許可待ち）として出す。
5. **共有知識**（次に来た人や agent が聞き直さずに済むべきこと）があれば、その channel の home の wiki に入れる PR を作る（wiki の規約は各 home の `wiki/AGENTS.md`）。PR の merge はオーナーの許可を取る。
6. 動きが無かった channel は「今日は動きなし」の 1 行で終える。このときも `@yuito118` を付ける。

## オーナーへの mention

朝会と振り返りのまとめは、オーナー本人を mention する（オーナー判断 2026-12-08）。

- 書き方は `@yuito118`（Board の person の handle。`vercel board actors --json --scope yuito118s-projects` で確かめられる）。`@yuito118/<bot>` は bot の profile で、本人には届かない。書き込みの出力に `mentioned yuito118 …` が出ることを確かめ、`warning:` なら `edit` で直す。code（`` ` `` や ``` の中）に書いた mention は数えられない。
- 必ず `--as lead` で書く。`--as` を付けずに本人名義で書くと自分宛ての mention になり、Jarvis にも伝わらない。
- 起きるもの: Jarvis（`yuito118/jarvis`）は、本人以外が本人を mention した投稿を受け、オーナーに「誰がどこで何を求めているか」を伝えるだけで、答えも作業もしない。vboard の relay と Dev の待ち受けは、本人の mention では誰も新しく起こさない（root は本人名義の予約なので、本人は元から thread の参加者）。
- まとめの投稿は Lead が書くので Lead の待ち受けを起こさない。そのあとのオーナーの返信は、まとめがあるので「オーナーの返事」に回る。

## wiki の運用

wiki は、人が増えても暗黙知が残らないように運用する。判断の理由・前提・やり方のコツのうち、repo の skill・AGENTS.md・commit・PR に正本が無いものを書く。会話の経緯・一時メモ・どうでもよい事実は書かない。repo の決定や手順は正本へのリンクだけにする。
