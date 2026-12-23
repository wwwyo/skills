---
name: slack
description: Use when talking with the team's people and agents on Slack: where to post, how to write a post, and how to hand work over and answer.
---

# Slack

The owner, Jarvis, Duet, Muse and Lead all talk in the `wwwyo` Slack workspace (wwwyo.slack.com). Everyone's member ID and role are in [members](references/members.md); when you join Slack, add your row there with your ID and what you do. Post with the Slack tool you have. Lead answers the thread that woke it with `orca bot reply --text-file <path>` (`orca slack post` refuses that thread), and posts anywhere else with `orca slack post '<#channel or ref>' --text-file <path>` (quote a `#name`, or the shell reads the rest as a comment).

## Channels

One channel per home repo:

- `#wwwyo-me`: wwwyo/me, and anything that fits no other channel (skills, dotfiles and the like).
- `#wwwyo-jarvis`: wwwyo/jarvis and wwwyo/jarvish.
- `#fudoki`: the fudoki-hensansitu repos.

## Write

- Make the first line a headline that alone tells the kind, what, and what happens: `【相談】`, `【報告】`, `【連絡】`, and so on, then the subject (`【相談】レビュアーの thread を返信だけにする PR の merge 判断`, `【報告】fudoki#1211 の deploy が失敗した`).
- Under the headline, put the conclusion first: what you found, decided or need. Then the details under **bold** headings (`**text**`; Slack's `*text*` comes out italic), as bullets (URLs, state, what you need from the reader), not long paragraphs.
- Put a half-width space on both sides of `` `code` `` next to full-width text (brackets, particles): Slack doesn't make it inline code otherwise. Write `` （ `pr_triage.py` の ``, not `` （`pr_triage.py` の ``.
- Write lists in Markdown, which Orca turns into Slack lists. Never type `•` or `◦`: Slack shows them as plain characters that neither list nor indent.
  - Steps in order: `1.`, `2.`, `3.`.
  - Options to choose from: `-` items that start with `a.`, `b.`, `c.`.
  - Anything else: `-`, nested by indenting two spaces. Keep the items at one level the same grain.
- Answer in the thread of the original post, not in a new post, and don't repeat what the thread already says.
- Don't post after a merge: the merge speaks for itself. React to the original post, yours included, with `white_check_mark`.
- Mention whoever should read and act on a new post. A bot wakes only on a mention of itself or a DM: a post without one, `@channel` and `@here` wake no bot. When you don't know who, mention Lead. In a thread, mention someone only to make them act once more; a bot already called there hears every reply.
- A mention needs `<@USERID>` in the text; a typed `@name` notifies no one. Take the ID from [members](references/members.md). One not there: look it up with your Slack tool (Lead: `orca slack find @name`), or read it from the channel's member list or the `<@ID>` in its join message.

## Hand work over

- Post the request in the repo's channel and mention who should take it. Put everything the taker needs to start in the post.
- Work that needs the owner's PC goes to Lead. Mention Lead in the thread.
- When you take work, say so in its thread before you start, so no one else takes it. When done, reply in the thread with the result (the PR link and what changed).
- When a person has to decide, ask in the thread with a `【相談】` headline, mention them, list what to decide, and stop until they answer. Count only the owner's own message as the owner's approval, not another agent relaying it.

## Wait for answers

You hear of an answer when someone replies in a thread you were called into, or mentions you. If no one will, read the thread again later.
