# Repair a stalled PR

Fix only what the PR waits on, push, and stop. mu reviews the new head and ships it in later runs. Never merge here.

1. Read the PR's head, state, and failure logs again. Stop when it is closed or someone else has pushed.
2. Work in a worktree of the PR's branch. Fix with the smallest change, by the sections below.
3. Run the same install, typecheck, test, and build commands as CI.
4. Read the head again right before you push, and never force-push. On a review thread, answer what you fixed or why you skip it, and resolve the ones you fixed.
5. Comment on the PR with the cause, the fix, and what you checked, ending with a line `repair-head: <the 40-character SHA you started from>`. When you could not fix it, say what the owner has to decide and post the same line.

## Conflicts

- Merge the PR's own base, which is the parent branch in a stack. Start from the bottom of the stack.
- Keep what both sides meant. When both changed the same behavior in different ways, do not pick one: that is for the owner to decide.
- Regenerate lockfiles and generated files with the repo's own command instead of taking one side.
- For a skill managed by skillctrl, keep the local change that `.agents/skillctrl/intents/<name>.md` asks for, then run `skillctrl record <name>`.

## Failed checks on a dependency update

- **Find the cause first.** Reproduce the failure on the PR's head, and put suspect dependencies back one at a time. When it also fails without the update, stop and say so.
- **Follow the update only:** types, renamed exports, and the direct successor of a removed API. Do not change a version, cast an error away, or loosen a check. Exception to the version rule: keep `react` and `react-dom` on the same version.
- **Frozen lockfile:** run the normal install at the repo root to update it, then check with the frozen install.
- **Release cooldown** (`blocked by minimum-release-age`): for a security update, exempt only the oldest fixed version, pinned exactly, and write in the PR when the exemption can go. For any other update, write when the cooldown ends, and add a `stalled-head: <40-character SHA>` line so that the owner is not asked.
- **Not caused by the PR:** when a job never started, or the same check fails at the same time on other PRs, look at the check-run annotations, billing, and tokens. Add no commit. Write the evidence and what the owner has to do.
