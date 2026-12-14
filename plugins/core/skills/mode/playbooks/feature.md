### Feature

**You own the design. Plan, review, verify.** Delegate implementation. Stay in the lead.

Before step 1, settle what to build when it is unclear: **grill-with-docs** for an ambiguous ask and the PRD guide of **document** for the requirements. When the user asked for the design only, stop after step 3 and write the design as a Design Doc in the format of [document](../../document/references/design-doc.md), published as one Artifact that also holds its diagrams and its TS-like pseudocode ([placement](../../document/SKILL.md#置き場)), and have it reviewed per the Non-negotiables in [SKILL.md](../SKILL.md) before you show it. When the work implements a PRD, set its status to `in-progress` at the start and `done` once its acceptance criteria pass.

1. Trace the affected subsystem.
2. **Design the UI** when the change touches a screen; skip otherwise.
   - Tokens come from root `design.md`. If it is missing, write it with **design-md** first.
   - Set the direction with **unslop** (find it from the product). When the direction or a screen is unclear, lay out throwaway options per [UI prototype](../references/ui-prototype.md) and let the owner pick.
   - Decide the screens and flow touched; each screen's states (empty, loading, error, no permission); the interactions and motion (per [Motion](motion.md)); and the copy.
   - Check **pick-ui-library** before hand-building a primitive.
   - Put the result in the same Artifact as the Design Doc. It is what the user sees, so the agreement gate in step 3 covers it.
3. `architect` for the shape. When the shape includes a domain model, a database schema, or an agent-facing CLI, read **domain-modeling**, **database-design**, or **agent-friendly-cli** first.
   - When the design is expensive to change later (what the user sees, a data model, a new interface), show it as an Artifact (in your reply where there is no Artifact tool) to whoever asked, for a request made in a Slack thread in that thread, and wait for a human's agreement before step 4, even where Autonomy or Never Block on the Human says to proceed. If the agreement does not come, stop with the design and say it is waiting.
4. Write the throughput checkpoint as four todo items. A dimension that genuinely does not apply (single file, no fan-out) keeps its item with `n/a: <reason>` rather than being dropped:
   - **Blocking first steps.** Gates run before fan-out.
   - **Independent workstreams.** Disjoint files, services, or layers parallelize. Shared writes serialize.
   - **Shared mutable state.** Default to splitting the target (the **separate-before-serializing-shared-state** principle skill). Serialize only for real invariants.
   - **Smallest safe decomposition.** If one worker is best, name why.
5. Delegate code-writing to a subagent with a specific scope (file paths, named data shape and its organizing structure per **principle-model-the-domain**, a state machine over scattered booleans, a table/registry over branching, a typed model over repeated shape assumptions, chosen before the delegate writes logic, and success criteria). Mandatory: no skip-with-reason escape, and Laziness Protocol does not override it (the gain is review separation, not lines saved). A subagent forbidden to spawn satisfies this by owning the diff directly with the same review separation. No "standing by" reply that waits on a nested agent. Surgical edits, re-ground against the source for upstream-derived files. Port shared-primitive improvements to all consumers and verify each. Commit liberally.
6. Verify on the matching surface. "Inconclusive" or wrong-surface is not a pass. Flag it. Pick tests in the order E2E, API, unit, at the entry point users touch, and run only the E2E the change affects. For UI, run **break-ui** and compare desktop and mobile screenshots with the direction from step 2.
7. Rebase into small, ordered commits. Stack follow-ups.
   Use the **sequence-verifiable-units** principle skill, building, verifying, and committing each small unit before the next.
8. If the design is contested, `interrogate` before shipping.
9. Run **Opening a PR**.

Code-coupled work (one feature, one migration) goes to a single owner with the checkpoint inline. That owner fans out internally after the blocking phase. Parent-level fan-out is for slices that produce independent artifacts (audits, cross-subsystem investigations, competing experiments). Rewrite the checkpoint at phase boundaries. Spawn a fresh owner rather than chaining interrupts.

**Reply:** what you built, what you chose and why, the throughput checkpoint, open decisions. Tables for design alternatives.
