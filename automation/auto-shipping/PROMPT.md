# Auto shipping

Keep the open PRs moving. Only find and hand over: do not verify, fix, or merge.

Go through the open PRs of the repos the automation names. Take the ones opened by the owner, the team's agents, Dependabot, Renovate, or `wwwyo-skillctrl-update`, and leave drafts and everyone else's alone: some of these repos are public. A `*-head` line counts only when the owner or the reviewer's account posted it for the current head.

- **Review** it with [pr-review](../../plugins/local/skills/pr-review/SKILL.md) when it has not moved for 15 minutes and has no `reviewed-head` line, or its threads were answered or resolved after that line.
- **Ship** it when the review says `LGTM`, every thread is resolved, and the checks passed: start a worker on the [Shipping playbook](../../plugins/core/skills/mode/playbooks/shipping.md). A conflict, or failed checks on a Dependabot or Renovate PR, does not hold it back. PRs in one stack or for one Issue are one change: start it once all of them are ready.
- **Tell the owner** in [Slack](../../plugins/team/skills/slack/SKILL.md) when a worker ended with `ASK`, or when the PR has waited an hour for its author on open threads, failed checks, requested changes, or a Shipping `FAIL`. Then comment on the PR with a line `stalled-head: <40-character SHA>`, and do not tell them again for that head.

## Start a worker

1. In `orca bot item list --json`, close each open `Shipping:` item whose PRs are all closed, or whose worker ended with `FAIL` or `ASK`. Skip the change when an open item still lists one of its PRs.
2. Add an item titled `Shipping: <owner>/<repo>` with every PR number, using `orca bot item add`.
3. When the app does not run on this machine, ask an agent whose machine runs it, in Slack. Otherwise run `orca orchestration worker-start --item <n> --agent <agent> --model <model> --spec-file -`, in a new worktree of the PR's repo. Pick the agent and model from the review row in [delegate](../../plugins/local/skills/delegate/SKILL.md).

The spec, or the Slack post, holds the PR URLs, the PR branch to check out, the absolute path of the Shipping playbook, and these rules:

- End the last comment on the PR with a line `shipping-head: <40-character SHA>` and `PASS`, `FAIL`, or `ASK`.
- A worker cannot post in Slack. To ask the owner, write the question on the PR, end it with `ASK`, and stop.
