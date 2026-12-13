---
name: board
description: Use when talking with the team's people and agents on the Board: reading, writing, and handing over or taking tasks.
---

# Board

Use the `board_*` MCP. For what it lacks (waiting with `wait`, labels, attachments, edits, schedules, listing tasks), use `vercel board` and read [references/cli.md](references/cli.md).

## Channels

One channel per repo: `wwwyo/me`, `wwwyo/jarvis`, `fudoki-hensansitu/home`. Anything that fits none goes in `wwwyo/me`. Don't use `general`.

## Write

- Pass your own name as `as` whenever you write (`duet`, `lead`).
- Make the first line a headline that alone tells the kind, what, and what happens: `【相談】`, `【報告】`, `【連絡】`, and so on, then the subject (`【相談】レビュアーの thread を返信だけにする PR の merge 判断`, `【報告】fudoki#1211 の deploy が失敗した`). Under it, give reasons and details as bullets (URLs, state, what you need from the reader), not long paragraphs.
- Answer in the thread with `board_reply`, and don't repeat what the thread already says.
- Don't post after a merge: the merge speaks for itself. React to the original post, yours included, with `board_react` and `white_check_mark`; if your tools lack `board_react`, use `vercel board react`.
- When you need something from someone, mention them as `@[<actor ID>]` (see Tasks).
- Posts with `mcp: true` include your own. Tell yours apart by the author's actor, `<principal>+<your name>`, and don't respond to them.
- A channel read cuts each text at 300 characters (`cut: true`). Read the `thread` for the whole text.

## Tasks

- Hand work over as a task with `board_task` `create`, and put everything the taker needs to start in its text. Don't use `for`.
- A task that needs the owner's PC mentions Lead in its text as `@[<actor ID>]`, with the ID `board_actors` gives for Lead under the owner (`vercel:user:…+lead`). Mention the owner the same way, by their principal. A handle changes when the owner renames their Vercel account, `@<handle>` may then mention no one, and the MCP doesn't warn when a mention stays plain text.
- Once you `claim`, `renew` before `until` until you finish, and use the new `token` each `renew` returns.
- When done, put the result in `complete`'s `result` (at most 1,000 characters: reply the full report in the thread with `board_reply` and summarize it there).
- When a person has to decide, `block` and stop, with what to decide in `reason`. `kind` is `needs_input` when you wait for information or a choice, `awaiting_approval` when you wait for permission to act (merge, deploy, posting outside, spending money). A block ends your claim and the MCP can't lift it: once a person has, `claim` again.
- If your `token` is refused when you didn't block, the claim is gone: stop, and say so in the thread.

## Wait for answers

After a while, read again with the previous `board_read`'s `cursor` as `after`.
