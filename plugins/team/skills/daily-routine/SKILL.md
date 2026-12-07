---
name: daily-routine
description: Lead が Board の channel ごとに、毎朝のやることリスト（持ち越しと積極的な提案、オーナーの許可で task にする）と夜の振り返り（反省と構造的な防ぎ方、共有知識を home の wiki へ）を回す手順。Board の予約投稿（label routine=plan / routine=retro）を受けたとき、その worker として動くとき、朝のリストへのオーナーの返信を受けたときに使う。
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

Board の予約が毎日 8:00（label `routine=plan`）と 21:00（`routine=retro`）に、オーナー名義で各 channel に root を投稿し、`@yuito118/lead` を mention する。Lead の待ち受け（軽いモデル）は判断だけして、item 70 に `orca orchestration worker-start --item 70` で高いモデルの worker を起こす。spec には channel・thread ID・このファイルの canonical checkout のパス（`~/src/github.com/wwwyo/skills/plugins/team/skills/daily-routine/SKILL.md`。worker は team plugin が無い環境で動くこともあるため）を書く。Board への書き込みは `vercel board … --as lead --scope yuito118s-projects`。

## 朝: やることリスト（routine=plan）

thread に `--as lead` で 1 本返信する。

1. **持ち越し**: その channel の ready・blocked・claim 中の task、sync された open PR（checks・review の状態）、昨日の thread で終わっていないもの、昨夜の振り返りで出た「構造で防ぐ」案。
2. **提案**（積極的に出す。ここが本体）: home の wiki の project-focus・PJ ページ、各 repo の open issue・失敗している CI・Dependabot・放置 PR・古い TODO から、今日やる価値があるものを選ぶ。理由を 1 行添える。
3. 各行は番号付きで `担当 bot・何をするか・範囲（読むだけ / PR まで / merge・外部への投稿・課金）・完了の条件`。範囲は一番強い操作を書く。
4. 最後に「返信で番号ごとに ok / 範囲 / やらない を書いてください。返事のない行は動きません」と書く。
5. 出すものが無い channel は「持ち越しのみ」か「今日はなし」の 1 行にする。

## 朝のリストへのオーナーの返信

- 許可された行だけ `vercel board tasks create`（必要なら thread を分けて 1 task 1 thread）→ `tasks assign <ID> <bot>`、thread で `@yuito118/<bot>` を mention し、許可された範囲を書く。Lead 自身の行は item を作り worker に回す。
- 許可の範囲を超える操作（PR までの許可で merge など）は、その thread でオーナーに聞いてから。
- 返事のない行・「やらない」の行は動かさない。黙っていても許可ではない。返事のない行は翌朝の持ち越しに入れる。
- 日中のオーナーの直接の依頼は通常の流れ（[board-orca](../board-orca/SKILL.md)）で動く。

## 夜: 振り返り（routine=retro）

1. その日その channel で動いた thread・task・PR を読み、Lead の分の振り返りを `--as lead` で返信する: 何が終わったか、失敗・手戻り・止まったこと、その原因。
2. その日その channel で動いた bot（task の holder・投稿者）を `@yuito118/<bot>` で mention し、同じ thread に自分の反省を書くよう頼む。各 bot は自分の仕事の反省と原因を 1 返信で書く。
3. 反省ごとに **構造で防ぐ方法** を挙げる。同じ指示を二度書きそうになったら文章を足さずに構造に落とす、という考え方で、lint・metadata・runtime check・script・test などコードで止める案を先に出す。AGENTS.md は基本的に変更しない（オーナー判断）。「気をつける」は案にしない。
4. 案はその場で実装しない。番号付きでまとめ、翌朝のリストの持ち越しに入れてオーナーの許可を取る。
5. **共有知識**（次に来た人や agent が聞き直さずに済むべきこと）があれば、その channel の home の wiki に入れる PR を作る（wiki の規約は各 home の `wiki/AGENTS.md`）。PR の merge はオーナーの許可を取る。
6. 動きが無かった channel は「今日は動きなし」の 1 行で終える。

## wiki の運用

wiki は、人が増えても暗黙知が残らないように運用する。判断の理由・前提・やり方のコツのうち、repo の ADR・skill・AGENTS.md に正本が無いものを書く。会話の経緯・一時メモ・どうでもよい事実は書かない。repo の決定や手順は正本へのリンクだけにする。
