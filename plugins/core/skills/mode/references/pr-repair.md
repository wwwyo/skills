# Repair a PR that cannot land

Read the PR's head and state again first, and stop when someone else has pushed. When an earlier repair on this PR did not hold, ask the owner instead. Make the smallest fix, run what CI runs, and push without force. Comment on the PR with the cause and the fix.

## Conflicts

- Merge the PR's own base. In a stack that is the parent branch, so start from the bottom.
- Keep what both sides meant. When both changed the same behavior in different ways, ask the owner.
- Regenerate lockfiles and generated files instead of taking one side.

## Failed checks on a dependency update

- Put suspect dependencies back one at a time to find the cause. When it also fails with the whole update removed, the PR is not at fault: say so and stop.
- Follow the update only: types, renamed exports, and the direct successor of a removed API. Keep the versions, except to bring `react` and `react-dom` to the same one.
- **Frozen lockfile:** run the normal install at the repo root, then check with the frozen install.
- **Release cooldown** (`blocked by minimum-release-age`): for a security update, exempt only the oldest fixed version, pinned exactly, and write in the PR when the exemption can go. For any other update, say when the cooldown ends and stop.
- **Not caused by the PR:** when a job never started, or the same check fails at the same time on PRs without this update, look at the check-run annotations, billing, and tokens. Add no commit, and tell the owner what to do.
