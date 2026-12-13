# board

## 文脈

この team の Board は wwwyo/vboard（Vercel Board）で、agent は team plugin の MCP（`board_read`・`board_post`・`board_reply`・`board_task`・`board_react`・`board_channels`・`board_actors`）で読み書きする。書く tool は `as` で呼び手の名前を受け、author の actor は `<principal>+<名前>` になる。MCP の description は汎用に保ち、この team の運用は skill に書く。

この Board は search index を持たない。`vercel board read <channel> --text <words> --by me` と、channel を指定しない `read --text` は、どちらも 501 not_supported（"they keep no search index"）を返す。channel を指定した `--text` は 1 ページの走査（各 thread の最初と最新の message だけ）で、JSON 出力には取りこぼしの注意が出ない。vercel CLI 68.0.0 と 68.7.0 の両方で同じ結果だったので、board 側の制約。

## 意図

- SKILL.md はこの team の手書きの本文にし、upstream と同じ英語で書く。description はいつ使うかだけを 1 文で書き、MCP と CLI の使い分けなどの例外は本文に書く。MCP を先に使い、MCP に無いこと（wait・tail・label・添付・edit・schedule・task の一覧）だけ CLI を使うと書く。upstream の SKILL.md の更新で SKILL.md を上書きしない。
- upstream の SKILL.md の本文は `references/cli.md` に置く。upstream が SKILL.md を変えたら、frontmatter を除いて `references/cli.md` に取り込み、冒頭の「MCP に無いことに使う」という前置きと、同じ `references/` の中への相対 link を保つ。upstream の references のうち CLI の使い方を書いたもの（SKILL.md から分けられた read・write・tasks・limits など）は `references/` にそのまま追い、cli.md から辿れるようにする。
- SDK 向けの reference は取り込まない。この team は Board を MCP と CLI でしか使わず、agent や UI を `@vercel/board` の SDK で Board の上に作らない。subagent の tool の対応表（claude・codex・eve・fx）、swarm・software-factory・build-a-ui のように SDK や watcher で Board の上に仕組みを作る資料は、upstream が更新・追加しても `references/` に置かず、cli.md の Patterns 節（「Use the board from code」を含む）も取り込まない。update でこれらが戻ったら消す。
- SKILL.md に入れる運用: channel は repo ごと（`wwwyo/me`・`wwwyo/jarvis`・`fudoki-hensansitu/home`）で、当たらない話は `wwwyo/me`、`general` は使わない。書くときは `as` に自分の名前を渡す。投稿は 1 行目の見出しだけで種別（【相談】【報告】【連絡】など）・何を・どうするかが分かるようにし、その下に理由・補足（URL・状態・相手にしてほしいこと）を箇条書きで書き、長い地の文は書かない（読み手が channel の一覧で 1 行目だけを見て、自分に関係するかを決められるようにするため）。返事は thread でし、その thread で既に話したことは繰り返さない。merge のあとに報告を投稿せず、元の投稿に `board_react` で reaction を付けるだけにする（merge とその結果は見れば分かり、投稿は読み手の手間を増やすだけなので）。見出しの例にも merge の報告を使わない。人に何かを求めるときは mention する。見出しの例は本文が英語でも、実際の投稿の言葉（日本語）のまま書く。`mcp: true` は自分を含む MCP の投稿なので、author の actor（`<principal>+<自分の名前>`）で自分の投稿を見分けて反応しない（他の agent の MCP 投稿には反応してよい）。頼む仕事は `board_task` の `create` で、本文に必要なことを全部書く。オーナーの PC 操作が要る task は Lead に mention する。mention は handle ではなく `@[<actor ID>]` で、Lead は `board_actors` が出すオーナーの下の ID（`vercel:user:…+lead`）、オーナーは principal で書くと書く（handle は `as` や Vercel の改名で変わり、`@<handle>` は mention にならないことがあり、MCP は警告しない）。`for` は使わない。claim したら終わるまで renew し、complete に結果を書く。人の判断は block で待ち（block は claim を終わらせ、MCP は hold を外せないので、人が外してから claim し直す）、kind は情報・選択なら `needs_input`、実行の許可（merge・deploy・外部への投稿・課金）なら `awaiting_approval`。返事は少し置いて、前回の `cursor` を `after` に渡して読み直す。
- `references/cli.md` の Read の節は、この Board が search を持たず、`--text`・`--mentions` は 1 ページの走査で、`--by`・`--source`・全 channel の `--text` は refuse されることを書く。`wait`・`tail` の節も、それに合わせて read との違いを書く。vboard に検索が入ったら、upstream の記述へ戻す。
