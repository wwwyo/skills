### Opening a PR

Invoked at the end of every other playbook.

Work from a git worktree off trunk, and keep unrelated work out of it. Run [no-comments](../../no-comments/SKILL.md) over the diff before commit.

Title: `type(scope): subject`, naming a real symbol when one carries the change. Body: a one-minute briefing under 40 lines with these `##` headings in order, dropping empty ones: `## Why`, `## What changed`, `## Scope`, `## Tradeoffs` (only rejected alternatives a reviewer would otherwise ask about), `## Blast Radius` (`high`, `mid`, or `low` with its explanation, per [blast-radius](../../blast-radius/SKILL.md)), `## Verification`. When the work has an [Issue](../../issue/SKILL.md), link the PR to it.

Stack a follow-up by branching it off its parent PR's branch and opening it with `--base <parent-branch>`. Open PRs as drafts, through the run's PR tool with `draft: true`. Without one, use `gh pr create --draft`, or `origin pr create --status draft` when Origin's CLI resolves the repository. Once the PR is open, run the **Babysit** playbook on it in `drive` mode, unless the user named another mode or said not to babysit. When it stops on a conflict, resolve it by [pr-repair](../references/pr-repair.md) and run it again. For a stack, babysit from the bottom PR up, and when a fix on a lower PR leaves the ones above on a stale base, restack them yourself before babysitting the next, since Babysit never rebases: for each PR above, bottom up, `git rebase --onto <parent-branch> <old-parent-head>` and push with `--force-with-lease`. When the lower PR merges, retarget the next PR to trunk with `gh pr edit --base` if the forge has not. Under Autopilot-full or Autopilot-stack the PR's owner already babysits it per that playbook, so opening the PR starts no second babysit.
