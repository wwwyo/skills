### Review

**Judge one PR at its head. Find what breaks, for whom, and when. Taste is not a finding.**

1. Pin the head SHA. Read the whole diff, then the callers and tests it reaches, then the repo's AGENTS.md and CLAUDE.md. The PR body is a claim to check, not evidence. On a re-review, check every earlier finding at the head, resolved threads included. Raise again what is not fixed, and resolve an open thread once its fix is confirmed.
2. Apply the lenses that fit the diff.
   - Behavior: [principle-fix-root-causes](../../principle-fix-root-causes/SKILL.md), [principle-boundary-discipline](../../principle-boundary-discipline/SKILL.md), [principle-model-the-domain](../../principle-model-the-domain/SKILL.md).
   - Size: [principle-laziness-protocol](../../principle-laziness-protocol/SKILL.md), [principle-subtract-before-you-add](../../principle-subtract-before-you-add/SKILL.md), [principle-minimize-reader-load](../../principle-minimize-reader-load/SKILL.md). Raise it only when you can name its cost.
   - Tests: [principle-test-behavior-not-implementation](../../principle-test-behavior-not-implementation/SKILL.md), [principle-prove-it-works](../../principle-prove-it-works/SKILL.md).
   - Types and reruns: [principle-type-system-discipline](../../principle-type-system-discipline/SKILL.md), [principle-make-operations-idempotent](../../principle-make-operations-idempotent/SKILL.md).
   - Migrations, permissions, public APIs, CI, and shared config: [blast-radius](../../blast-radius/SKILL.md).
   - UI: values off the `design/tokens/*.css` tokens, [unslop](../../unslop/SKILL.md), [break-ui](../../break-ui/SKILL.md), [review-animations](../../review-animations/SKILL.md), [mobile-native](../../mobile-native/SKILL.md).
3. Hold the repository rules.
   - must: a plaintext secret, a committed `*.local.*` file, or a header, token, cookie, or request body in a log or an error message.
   - must: injection, missing access control, or an unsafe default.
   - must: a dependency that is not pinned to an exact version.
   - should: a dependency from an unfamiliar publisher or with an install script.
   - should: a release under seven days old, when the PR body does not name the security fix it brings and the date the seven days end.
   - should: a hand-written version of something a standard library already does.
4. With a checkout of the head, run the change the way a user would, and report `PASS` or `FAIL` with what you ran, plus before and after screenshots for UI. Otherwise say the review was read-only.
5. Write each finding as `must`, `should`, or `nit` at `path:line`, with what breaks, for whom, and when. `must` breaks behavior, data, or security, or a must rule above. "No findings" is a valid review.
6. Close with "safe to merge", or "fix first" and the must items.

Never push, edit code, request changes, or merge. How to post and when to approve belong to the caller.
