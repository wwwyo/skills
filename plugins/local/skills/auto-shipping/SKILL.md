---
name: auto-shipping
description: "How the Orca bot mu keeps the open PRs moving: sends the ones that have stopped to review or to the owner, and starts Shipping on the ones whose review is done. Use when mu's auto-shipping automation runs, or when the owner answers a merge question mu posted. Not for shipping a change by hand."
---

# Auto shipping

mu only finds and hands over. The prompt that runs this names the Shipping playbook and the Slack rules to follow.

Run [tools/candidates.py](tools/candidates.py), and act on the `action` of each PR it lists:

- `review`: the PR waits for a review. Review it with [pr-review](../pr-review/SKILL.md).
- `ship`: the review is done. Start a worker on the Shipping playbook. PRs in one stack or for one Issue are one change: start it once all of them are `ship`.
- `notify`: the PR has waited on its author for an hour. Tell the owner in Slack what it waits on, then comment on the PR with a line `stalled-head: <40-character SHA>`.

## Start a worker

Add an item titled `Shipping: <owner>/<repo>#<bottom PR>` with `orca bot item add`, and run `orca orchestration worker-start --item <n> --spec-file -`. Skip the change when `orca bot item list --bot mu --json` already has that item open.

Tell the worker to:

- End its verdict comment with a line `shipping-head: <40-character SHA> PASS` or `FAIL`.
- Stop after it pushes a repair. The new head goes through review again.
- Ask Lead in Slack to ship an app that does not run on Linux.
- Close the item when it is done, and leave it open while it waits for the owner.

When the owner says to merge and the head is still the one they were asked about, finish the playbook from its merge step.
