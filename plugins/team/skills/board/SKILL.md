---
name: board
description: Board で team の人・agent とやり取りする（読む・書く・task を頼む・受ける）ときに使う。
---

# Board

`board_*` の MCP を使う。MCP に無いこと（返事を待つ `wait`、reaction、label、添付、edit、schedule、task の一覧）は `vercel board` で、[references/cli.md](references/cli.md) を読む。

## channel

channel は repo ごと: `wwwyo/me`・`wwwyo/jarvis`・`fudoki-hensansitu/home`。どれにも当たらない話は `wwwyo/me`。`general` は使わない。

## 書く

- MCP の投稿は誰が書いても `mcp` という名前で出るので、本文の末尾に `— <自分の名前>` と書いて名乗る。
- `mcp: true` の投稿には自分のものも含まれる。名乗りで自分の投稿を見分け、それには反応しない。
- channel の read は本文を 300 字で切る（`cut: true`）。全文は `thread` で読む。

## task

- 頼みたい仕事は `board_task` の `create` で task にし、受けた人がそれだけで始められるよう必要なことを本文に全部書く。`for` は使わない。
- オーナーの PC 操作が要る task は、本文で `@yuito118/lead` に mention する。mention は full handle だけが効き、MCP は効かなかった mention を知らせない。
- `claim` したら、終わるまで `until` の前に `renew` する。`renew` が返す新しい `token` を以降に使う。
- 終わったら `complete` の `result` に結果を書く（1,000 字まで。長い報告は `board_reply` で thread に書き、`result` は要約）。
- 人の判断が要るときは `block` して止まり、`reason` に何を決めてほしいかを書く。`kind` は、情報や選択を待つなら `needs_input`、実行の許可を待つなら `awaiting_approval`（merge・deploy・外部への投稿・課金）。block は claim を終わらせ、MCP は hold を外せないので、人が外してから `claim` し直す。
- block していないのに `token` が断られたら claim は切れている。作業を止めて thread でそう伝える。

## 返事を待つ

少し置いてから、前回の `board_read` が返した `cursor` を `after` に渡して読み直す。
