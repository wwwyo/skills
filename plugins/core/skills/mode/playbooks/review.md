### Review

**Judge one PR at its head. Find what breaks, for whom, and when. Taste is not a finding.**

Review triage (`../references/review-triage.md`) is the other direction: it handles comments a PR received. This playbook writes them.

1. **Pin the head and read in order.** Record the head SHA and judge only that content. Read the whole diff first, then the callers, the tests, and anything the diff reaches indirectly, then the repository's AGENTS.md and CLAUDE.md. A claim in the PR body is something to check, not evidence. On a re-review, check every earlier finding against the head, resolved threads included, and raise again any that is not fixed. Resolve a thread the author left open once the head confirms its fix.
2. **Apply the lenses that fit the diff.** Read the leaf skill for each principle you apply, at `../../<name>/SKILL.md` from this file.
   - Behavior change and edge cases: **principle-fix-root-causes** (is a guard covering a state that should not exist?), **principle-boundary-discipline**, **principle-model-the-domain**.
   - Size and shape: **principle-laziness-protocol**, **principle-subtract-before-you-add**, **principle-minimize-reader-load**. A change bigger than its goal, or a new layer with one caller, is a finding only when you can name its cost: code a reader must trace, a branch that can drift, or work a later change has to undo.
   - Tests: **principle-test-behavior-not-implementation**, **principle-prove-it-works**. Check that the QA the PR claims actually exercises the changed behavior.
   - Types and reruns: **principle-type-system-discipline**, **principle-make-operations-idempotent**.
   - Risky surfaces (migrations, permissions, public APIs, CI workflows, shared config): run the **blast-radius** skill and follow the breakage past the diff.
   - Leftovers: debug output, dead code, commented-out code, stray files.
   - UI: before and after screenshots (or say the review was read-only) next to the prototype's render of the same screens, a UI change with no matching change in `design/`, values off the `design/tokens/*.css` tokens, and the AI tells **unslop** lists, **break-ui**'s worst data, **review-animations** for motion, **mobile-native** for a phone UI. A look you would merely prefer is not a finding.
3. **Hold the repository rules.** Each item carries its own severity.
   - must: a plaintext secret, credential, or a committed `*.local.*` file.
   - must: a header, token, cookie, or request body written to a log or an error message.
   - must: a dependency added with a version range instead of an exact pin.
   - should: a dependency from an unfamiliar publisher, or one that adds an install script.
   - should: a release younger than the seven-day cooldown. A security fix is exempt from the cooldown, still pinned exactly, and the PR body states when the exemption can be lifted; flag only a missing date.
   - must: injection, missing access control, or an unsafe default.
   - should: a hand-written implementation of something a standard library already does.
4. **Verify as deep as the environment allows.** Reading is the default. With a checkout of the head, run the change the way a user would, as the Shipping playbook's verifier does: the **e2e** skill for UI, the command itself for a CLI, the tests for a library. Report `PASS` or `FAIL` with what you ran. Without a checkout, say the review was read-only.
5. **Write each finding with a severity and a consequence.** Start with `must`, `should`, or `nit`. Say what breaks, for whom, and when, and anchor it to `path:line`. `must` means it breaks behavior, data, or security for someone, or breaks a must rule from step 3. Do not pad. "No findings" is a valid review.
6. **End with one verdict line.** Order the findings by weight, then close with either "safe to merge" or "fix first" and the must items. The review is the reply, so skip restating the goal and naming principles.

How to post (inline notes, `gh pr review`, or a bot command) and when to approve belong to the caller. Never push, edit code, request changes, or merge from this playbook.
