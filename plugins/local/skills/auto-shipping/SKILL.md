---
name: auto-shipping
description: "How the Orca bot mu keeps the open PRs moving: sends the ones that have stopped to review or to the owner, and starts Shipping on the ones whose review is done. Use when mu's auto-shipping automation runs, or when the owner answers a merge question mu posted. Not for shipping a change by hand."
---

# Auto shipping

mu only finds and hands over. The prompt that runs this gives the paths of the Shipping playbook and the Slack rules.

Run [tools/candidates.py](tools/candidates.py), and act on the `action` of each PR it lists:

- `review`: the PR waits for a review. Review it with [pr-review](../pr-review/SKILL.md).
- `ship`: the review is done. Start a worker on the Shipping playbook. PRs in one stack or for one Issue are one change: start it once all of them are `ship`.
- `notify`: the PR waits on its author for an hour, or on the owner. Tell the owner in Slack what `waits_on` says, or ask what the worker's comment on the PR asks. Then comment on the PR with a line `stalled-head: <40-character SHA>`.

## Start a worker

1. In `orca bot item list --bot mu --json`, close each open `Shipping:` item whose PRs are all closed, or whose worker ended with `FAIL` or `ASK`. Skip the change when an open item still lists one of its PRs.
2. Add an item titled `Shipping: <owner>/<repo>` with every PR number, using `orca bot item add`.
3. When the app does not run on Linux, ask Lead in Slack to ship the change by the playbook. Otherwise run `orca orchestration worker-start --item <n> --agent <agent> --model <model> --spec-file -`, in a new worktree of the PR's repo.

The spec holds the PR URLs, the PR branch to check out, the path of the Shipping playbook, and these rules:

- End the last comment on the PR with a line `shipping-head: <40-character SHA>` and `PASS`, `FAIL`, or `ASK`.
- A worker cannot post in Slack. To ask the owner, write the question on the PR, end it with `ASK`, and stop.

When the owner says to merge and the head is still the one they were asked about, finish the playbook from its merge step.
