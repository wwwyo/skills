# Auto shipping

Keep the open PRs moving. Only find and hand over: do not verify, fix, or merge.

Run [candidates.py](candidates.py) with the repos the automation names, and act on the `action` of each PR it lists:

- `review`: the PR waits for a review. Review it with [pr-review](../../plugins/local/skills/pr-review/SKILL.md).
- `ship`: the review is done. Start a worker on the [Shipping playbook](../../plugins/core/skills/mode/playbooks/shipping.md). PRs in one stack or for one Issue are one change: start it once all of them are `ship`.
- `notify`: the PR has waited on its author for an hour, or waits on the owner. In [Slack](../../plugins/team/skills/slack/SKILL.md), tell the owner what `waits_on` says, or ask what the worker's comment on the PR asks. Then comment on the PR with a line `stalled-head: <40-character SHA>`.

## Start a worker

1. In `orca bot item list --json`, close each open `Shipping:` item whose PRs are all closed, or whose worker ended with `FAIL` or `ASK`. Skip the change when an open item still lists one of its PRs.
2. Add an item titled `Shipping: <owner>/<repo>` with every PR number, using `orca bot item add`.
3. When the app does not run on this machine, ask an agent whose machine runs it, in Slack. Otherwise run `orca orchestration worker-start --item <n> --agent <agent> --model <model> --spec-file -`, in a new worktree of the PR's repo. Pick the agent and model from the review row in [delegate](../../plugins/local/skills/delegate/SKILL.md).

The spec, or the Slack post, holds the PR URLs, the PR branch to check out, the absolute path of the Shipping playbook, and these rules:

- After pushing a repair or a rebase, comment on the PR with a line `shipping-head: <40-character SHA> REPAIRED`. That head needs no new review.
- End the last comment on the PR with the same line, with `PASS`, `FAIL`, or `ASK` in place of `REPAIRED`.
- A worker cannot post in Slack. To ask the owner, write the question on the PR, end it with `ASK`, and stop.
