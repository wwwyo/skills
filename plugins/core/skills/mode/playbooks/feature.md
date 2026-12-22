### Feature

**You own the design. Plan, review, verify.** Delegate independent slices. Stay in the lead.

Before step 1, settle what to build when it is unclear: **grill-with-docs** for an ambiguous ask and the PRD guide of **document** for the requirements. When the user asked for the design only, stop after step 3 and write the design as a Design Doc in the format of [document](../../document/references/design-doc.md), published as one Artifact that also holds its diagrams and its TS-like pseudocode ([placement](../../document/SKILL.md#置き場)), and have it reviewed per the Non-negotiables in [SKILL.md](../SKILL.md) before you show it. When the work implements a PRD, set its status to `in-progress` at the start and `done` once its acceptance criteria pass.

1. Trace the affected subsystem.
2. **Design the UI** when the change touches a screen; skip otherwise.
   - Design in the prototype under `design/` ([proto](../../proto/SKILL.md)). Tokens come from `design/tokens/*.css`; when the repo has no prototype yet, create one first.
   - Set the direction with **unslop** (find it from the product). When the direction or a screen is unclear, lay out options per [UI prototype](../references/ui-prototype.md) and let the owner pick.
   - Decide the screens and flow touched, and build them in `design/screens/`; each screen's states (empty, loading, error, no permission) as screens in a flow; the interactions and motion (per [Motion](motion.md)); and the copy.
   - Check **pick-ui-library** before hand-building a primitive. When the project uses `@ui-sdk/*`, read [ui-sdk](../../ui-sdk/SKILL.md) first.
   - Link the built prototype from the Design Doc, with renders of the screens it changes. It is what the user sees, so the agreement gate in step 3 covers it.
3. `architect` for the shape. When the shape includes a domain model, a database schema, or an agent-facing CLI, read **domain-modeling**, **database-design**, or **agent-friendly-cli** first.
   - When the design is expensive to change later (what the user sees, a data model, a new interface), show it as an Artifact (in your reply where there is no Artifact tool) to whoever asked, for a request made in a Slack thread in that thread, and wait for a human's agreement before step 4, even where Autonomy or Never Block on the Human says to proceed. If the agreement does not come, stop with the design and say it is waiting.
4. When the work splits, write down what runs first, which workstreams are independent, and what state they share (split the target per **separate-before-serializing-shared-state**). Skip this for single-file changes.
5. When a slice is independent and large enough to run on its own, delegate it to a subagent with a specific scope (file paths, named data shape and its organizing structure per **principle-model-the-domain**, a state machine over scattered booleans, a table/registry over branching, a typed model over repeated shape assumptions, chosen before the delegate writes logic, and success criteria). No "standing by" reply that waits on a nested agent. Surgical edits, re-ground against the source for upstream-derived files. Port shared-primitive improvements to all consumers and verify each. Commit liberally.
6. Verify on the matching surface. "Inconclusive" or wrong-surface is not a pass. Flag it. Pick tests in the order E2E, API, unit, at the entry point users touch, and run only the E2E the change affects. For UI, run **break-ui** and compare desktop and mobile screenshots with the prototype's render of the agreed screens from step 2.
7. Rebase into small, ordered commits. Stack follow-ups.
   Use the **sequence-verifiable-units** principle skill, building, verifying, and committing each small unit before the next.
8. If the design is contested, `interrogate` before shipping.
9. Run **Opening a PR**.

Code-coupled work (one feature, one migration) goes to a single owner with the split from step 4 inline. After the blocking phase, that owner fans out only the slices that step 5 would delegate. Parent-level fan-out is for slices that produce independent artifacts (audits, cross-subsystem investigations, competing experiments). Rewrite the split at phase boundaries. Spawn a fresh owner rather than chaining interrupts.

**Reply:** what you built, what you chose and why, open decisions. Tables for design alternatives.
