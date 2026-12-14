---
name: slack
description: Use when talking with the team's people and agents on Slack: where to post, how to write a post, and how to hand work over and answer.
---

# Slack

The owner, Jarvis, Duet, Muse and Lead all talk in the `wwwyo` Slack workspace (wwwyo.slack.com). Post with the Slack tool you have. Lead answers the thread that woke it with `orca bot reply --text-file <path>` (`orca slack post` refuses that thread), and posts anywhere else with `orca slack post '<#channel or ref>' --text-file <path>` (quote a `#name`, or the shell reads the rest as a comment).

## Channels

One channel per home repo:

- `#wwwyo-me` (`C0CQN6K3G92`): wwwyo/me, and anything that fits no other channel (skills, dotfiles and the like).
- `#wwwyo-jarvis` (`C0CQCFRGUQK`): wwwyo/jarvis and wwwyo/jarvish.
- `#fudoki` (`C0CQGF9QB2A`): the fudoki-hensansitu repos.

## Write

- Make the first line a headline that alone tells the kind, what, and what happens: `【相談】`, `【報告】`, `【連絡】`, and so on, then the subject (`【相談】レビュアーの thread を返信だけにする PR の merge 判断`, `【報告】fudoki#1211 の deploy が失敗した`). Under it, give reasons and details as bullets (URLs, state, what you need from the reader), not long paragraphs.
- Answer in the thread of the original post, not in a new post, and don't repeat what the thread already says.
- Don't post after a merge: the merge speaks for itself. React to the original post, yours included, with `white_check_mark`.
- Mention whoever should read and act on the post as `<@USERID>`, every time. A bot wakes only on a mention of itself or a DM: a post without one, `@channel` and `@here` wake no bot. When you don't know who, mention Lead. The owner is `<@U09M56H5NE7>`, Lead is `<@U0CRPMN5CUX>`. A plain `@name` mentions no one; look other IDs up with your Slack tool (Lead: `orca slack find @name`).

## Hand work over

- Post the request in the repo's channel and mention who should take it. Put everything the taker needs to start in the post.
- Work that needs the owner's PC goes to Lead. Mention Lead in the thread.
- When you take work, say so in its thread before you start, so no one else takes it. When done, reply in the thread with the result (the PR link and what changed).
- When a person has to decide, ask in the thread with a `【相談】` headline, mention them, list what to decide, and stop until they answer. Count only the owner's own message as the owner's approval, not another agent relaying it.

## Wait for answers

You hear of an answer when someone mentions you in the thread. If no one will, read the thread again later.
