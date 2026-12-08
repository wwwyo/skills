---
name: daily-routine
description: Lead が回す。朝会の報告は Dev・Marketer、夜の振り返りは動いた bot も書く。Lead が Board の channel ごとに、毎朝のやることリスト（持ち越しと積極的な提案、オーナーの許可で task にする）と夜の振り返り（反省と構造的な防ぎ方、共有知識を home の wiki へ）を回す手順。Board の予約投稿（label routine=plan / routine=retro）を受けたとき、その worker として動くとき、朝のリストへのオーナーの返信を受けたときに使う。
---

# 毎朝のやることリストと夜の振り返り

オーナー判断（2026-12-07）。channel ごとに 1 日を回す。朝はオーナーが許可を出し、bot は許可された範囲だけ動く。夜は反省を構造で防ぐ方法まで議論する。

## 対象

| channel | home repo（wiki） |
| --- | --- |
| wwwyo/me | `~/src/github.com/wwwyo/me/wiki/` |
| wwwyo/jarvis | `~/src/github.com/wwwyo/jarvis/wiki/` |
| fudoki-hensansitu/home | `~/src/github.com/fudoki-hensansitu/home/wiki/` |

背景や PJ の位置づけはその channel の home の wiki を引く（引き方は各 home の AGENTS.md）。repo の扱いは home の AGENTS.md の「他 repo」節から辿る。

## 起動

Board の予約（オーナー名義）が各 channel に root を投稿する: 8:00 朝会（label `routine=plan`。`@yuito118/dev`・`@yuito118/marketer` に報告を頼み、`@yuito118/lead` も mention する）、20:00 振り返り（`routine=retro`、`@yuito118/lead`）。朝も夜も 1 つの thread で完結させ、まとめの時刻は決めない（オーナー判断 2026-12-07）。朝は Dev・Marketer の 2 人、夜は呼んだ bot が全員返したら、Lead がその thread でまとめる。Lead の待ち受け（軽いモデル）は root と返信のたびに、まず thread に Lead のまとめが既にあるかを見る。あれば以後の返信はまとめのやり直しにせず「オーナーの返事」の節に回す。まだなら「全員返したか」だけ判断し、そろったら channel ごとの常設 item「<channel> の毎日の運用」（`orca bot item list` で題から探し、無ければ `orca bot item add` で作る。閉じない）に `orca orchestration worker-start --item <その番号>` で高いモデルの worker を起こす。spec には channel・thread ID・このファイルの canonical checkout のパス（`~/src/github.com/wwwyo/skills/plugins/team/skills/daily-routine/SKILL.md`。worker は team plugin が無い環境で動くこともあるため）を書く。Board への書き込みは `vercel board … --as lead --scope yuito118s-projects`。

## 朝会（8:00 routine=plan）

Dev と Marketer が、朝会の thread に 1 返信ずつ報告する。2 人がそろうまで Lead は書かない。

- **Dev**: その channel の repo で使っているインフラ（Cloudflare・Vercel・AI の API・GitHub Actions など）の費用（前日・今月の累計・前月比）と、SRE の指標（エラー率・失敗した deploy や CI・遅延・障害）。異常があれば先頭に書く。
- **Marketer**: その channel の PJ のマーケ施策の状況（流入・登録・投稿の反応など、数字と前回比）と、効いていること・止めるべきこと。
- 報告が無い項目は「データなし（理由）」と書く。

## 朝会のまとめ（2 人の報告がそろったら、同じ thread で）

提案は Lead が全部まとめ、**目的ごとに Board の task として**出す（bot 単位でも、リストの行でもない。Board は 1 thread = 1 task）。

0. 朝会の thread の Dev・Marketer の報告を読む。費用や指標の異常、止めるべき施策は task の候補にする。
1. **目的** を決める: その channel の home の wiki（project-focus・PJ ページ）にある今の目的・フォーカスから、今日進めるものを 1〜3 個選ぶ。wiki に無ければ repo の状態から推した目的を書き、「wiki に無い」と添える。
2. 目的を前に進める **task** を作る。1 つの task = 1 つの完了の条件。持ち越し（ready・blocked・claim 中の task（前日までにオーナーが許可した task はそのまま続けてよい。許可の記録が無いのに claim されている task は `tasks block` で止め、許可待ちに入れる）、sync された open PR、昨日終わらなかった thread、昨夜の振り返りの案）も、どの目的のためかで振り分ける。既に task があるものは作り直さず、それを使う。
3. 新しい task は `vercel board tasks create <channel> "<本文>" --as lead --scope yuito118s-projects` で thread ごと作り（本文: 目的・何をするか・なぜ今か・範囲（読むだけ / PR まで / merge・外部への投稿・課金）・完了の条件・担当の案）、`vercel board tasks block <ID> "オーナーの許可待ち" --as lead --scope yuito118s-projects` で止めておく（task の owner は Lead なので block・unblock・cancel ができる）。
4. 朝会の thread に `--as lead` で 1 本返信し（冒頭に Dev・Marketer の報告の要点と異常を 3 行以内で）、目的ごとに task を並べる（形は下）。どの目的にも当たらない持ち越しは「その他」に置き、やめる提案（task を cancel する案）も出してよい。
5. 提案は積極的に出す（issue・失敗している CI・Dependabot・放置 PR・古い TODO も、目的に効くなら task にする）。
6. 出すものが無い channel は「今日はなし」の 1 行にする。

形:

```markdown
## 今日のやること 12/8（wwwyo/me）

### 目的 A: <wiki の目的>（今日の狙い: <何がどうなれば前進か>）
1. <task の題>（<task の message ID>）— <なぜ今か> · 範囲: PR まで · 担当案: dev
2. ...

### 目的 B: ...
3. ...

### その他
4. <持ち越しの task> — <やめる提案なら理由>

番号か task の thread で ok / 範囲の変更 / やらない を返信してください。返事のない task は止めたままにします。
```

## オーナーの返事

- 朝の thread の「1 ok / 3 PR まで / 4 やらない」でも、各 task の thread への返信でもよい。
- ok の task は block を解き（`tasks unblock <ID> --as lead --scope yuito118s-projects`）、`tasks assign <ID> <bot> --as lead --scope yuito118s-projects` で担当を決め、task の thread で `@yuito118/<bot>` を mention し、許可された範囲を書く。Lead 自身の task は item を作り worker に回す。
- 「やらない」の task は `tasks cancel <ID> --as lead --scope yuito118s-projects` で止める。返事のない task は blocked のまま翌朝の持ち越しに入れる。黙っていても許可ではない。
- 許可の範囲を超える操作（PR までの許可で merge など）は、その task の thread でオーナーに聞いてから。
- 日中のオーナーの直接の依頼は通常の流れ（[board-orca](../board-orca/SKILL.md)）で動く。

## 夜: 振り返り（routine=retro）

各 bot が先に自分の反省を書き、**Lead が最後にまとめる**。

1. **呼ぶ**: その日その channel で動いた bot（task の holder・担当・投稿者。Lead 自身は除く。Lead の反省は 3 のまとめで書く）を調べ、予約の thread に `--as lead` で短く 1 本返信して `@yuito118/<bot>` を mention する（本文: 今日その bot が関わった task・thread の一覧と、「自分の反省・原因・構造で防ぐ方法を 1 返信で」）。動いた bot がいなければ、ここを飛ばして 3 へ。
2. **待つ**: 各 bot は mention で起き、同じ thread に 1 返信する。Lead は thread の返信で起きるたびに、呼んだ bot が全員返したかを見る。まだなら何もしない。返さない bot が残ったまま翌朝 8:00 の朝会の root が来たら（Lead も mention されているので待ち受けが起きる）、待ち受けは前日の振り返りの thread にまとめが無いかを見て、無ければ同じ常設 item でその時点の返信だけでまとめる worker を先に起こす。
3. **まとめる**（全員返した後、または動いた bot がいないとき）: thread に `--as lead` で 1 本返信する。
   - 終わったこと（その日に完了した task・merge された PR）
   - 反省: 各 bot の反省と Lead 自身の反省を並べ、同じ原因のものは 1 つにまとめる
   - 構造で防ぐ方法: 同じ指示を二度書きそうになったら文章を足さずに構造に落とす、という考え方で、lint・metadata・runtime check・script・test などコードで止める案を先に出す。振り返りの防ぐ案を AGENTS.md への文章追加で済ませない。「気をつける」は案にしない
   - 共有知識（wiki への PR 案）
4. 防ぐ案はその場で実装しない。翌朝、目的に紐づく task（許可待ち）として出す。
5. **共有知識**（次に来た人や agent が聞き直さずに済むべきこと）があれば、その channel の home の wiki に入れる PR を作る（wiki の規約は各 home の `wiki/AGENTS.md`）。PR の merge はオーナーの許可を取る。
6. 動きが無かった channel は「今日は動きなし」の 1 行で終える。

## wiki の運用

wiki は、人が増えても暗黙知が残らないように運用する。判断の理由・前提・やり方のコツのうち、repo の skill・AGENTS.md・commit・PR に正本が無いものを書く。会話の経緯・一時メモ・どうでもよい事実は書かない。repo の決定や手順は正本へのリンクだけにする。
