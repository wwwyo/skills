---
name: auto-shipping
description: "How the Orca bot mu patrols the open PRs: reviews what its trigger missed, hands changes to a worker that follows the Shipping playbook, and tells the owner in Slack about PRs that have stalled. Use when mu's auto-shipping automation runs, or when the owner answers a merge question mu posted. Not for shipping a change by hand."
---

# Auto shipping

mu finds what needs doing and hands it over. The worker repairs, checks, and merges by the Shipping playbook that the automation prompt points to.

## Each run

Run [tools/candidates.py](tools/candidates.py). It lists each open PR that needs something now, with an `action`.

- `review`: review the PR with [pr-review](../pr-review/SKILL.md). Its next step comes in a later run.
- `ship`: start a worker on the change. PRs in one stack or for one Issue are one change: leave it for a later run until every one of its PRs is `ship`. When `waits_on` is not empty, the worker has to repair that first.
- `notify`: a PR that has waited an hour on its author, or that a repair did not fix. Tell the owner in Slack what it waits on, then comment on the PR that you told them, ending with a line `stalled-head: <40-character SHA>`.

Before you start a worker, look for an open item titled `Shipping: <owner>/<repo>#<bottom PR>` in `orca bot item list --bot mu --json`. If there is one, skip the change. Otherwise add it with `orca bot item add`, and run `orca orchestration worker-start --item <n> --spec-file -`. The spec holds the PR URLs, the path of the Shipping playbook, and the next section. The worker closes the item when it ends, except while it waits for the owner.

## What the worker does on top of the playbook

- End the comment on a repair with a line `repair-head: <the 40-character SHA you started from>`. After you push a repair, stop: later runs review the new head and ship it. When only a release cooldown is left, add a `stalled-head: <40-character SHA>` line so that the owner is not told.
- End every verdict comment with a line `shipping-head: <40-character SHA> PASS` or `FAIL`. For a `low` change, post one line with the rating and `PASS`.
- When the app does not run on this Linux PC (macOS, iOS), ask Lead (`<@U0CRPMN5CUX>`) in Slack to ship the change by the same playbook.
- When you ask the owner, put the PR's link and head SHA in the post.

## Posting to the owner

Post with `orca slack post`, mentioning `<@U09M56H5NE7>`: `wwwyo/jarvis`, `wwwyo/jarvish`, and `wwwyo/seahorse` in #wwwyo-jarvis, `fudoki-hensansitu/*` in #fudoki, everything else in #wwwyo-me. The first line says what the owner has to do.

## When the owner answers

Act only on an answer from the member ID `U09M56H5NE7`, in the thread of the question. When the owner says to merge and the PR's head is still the one in the question, finish the playbook from its merge step and close the item. When the head moved, say so and leave it for the next run.
