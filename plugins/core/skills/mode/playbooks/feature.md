### Feature

**You own the design and the implementation. Plan, build, review, verify.**

Before step 1, settle what to build when it is unclear: **grill-with-docs** for an ambiguous ask and the PRD guide of **document** for the requirements. When the user asked for the design only, stop after step 3 and write the design as a Design Doc in the format of [document](../../document/references/design-doc.md), published as one Artifact that also holds its diagrams and its TS-like pseudocode ([placement](../../document/SKILL.md#置き場)), and have it reviewed per the Non-negotiables in [SKILL.md](../SKILL.md) before you show it. When the work implements a PRD, set its status to `in-progress` at the start and `done` once its acceptance criteria pass.

1. Trace the affected subsystem.
2. **Follow the agreed screens** when the change touches a screen; skip otherwise.
   - Read them with [proto](../../proto/SKILL.md)'s `brief <id>`, and look at `render`. When the screens and flow are not agreed yet, run [Requirements](requirements.md) first.
   - Values come from `design/tokens/*.css`, motion from [Motion](motion.md). Check **pick-ui-library** before hand-building a primitive. When the project uses `@ui-sdk/*`, read [ui-sdk](../../ui-sdk/SKILL.md) first.
3. `architect` for the shape. When the shape includes a domain model or an agent-facing CLI, read **domain-modeling** or **agent-friendly-cli** first.
   - When the design is expensive to change later (what the user sees, a data model, a new interface), show it as an Artifact (in your reply where there is no Artifact tool) to whoever asked, for a request made in a Slack thread in that thread, and wait for a human's agreement before step 4, even where Autonomy or Never Block on the Human says to proceed. If the agreement does not come, stop with the design and say it is waiting.
4. Implement it yourself, in surgical edits. Before writing logic, choose the data shape and its organizing structure per **principle-model-the-domain**: a state machine over scattered booleans, a table/registry over branching, a typed model over repeated shape assumptions. For upstream-derived files, re-ground against the source. Port shared-primitive improvements to all consumers and verify each. Commit liberally.
5. Verify on the matching surface. "Inconclusive" or wrong-surface is not a pass. Flag it. Pick tests in the order E2E, API, unit, at the entry point users touch, and run only the E2E the change affects. Run a database migration on a throwaway database, never on a production or shared one. For UI, run **break-ui** and compare desktop and mobile screenshots with proto's `render` of the agreed screens from step 2.
6. Rebase into small, ordered commits. Stack follow-ups.
   Use the **sequence-verifiable-units** principle skill, building, verifying, and committing each small unit before the next.
7. If the design is contested, `interrogate` before shipping.
8. Run **Opening a PR**.

**Reply:** what you built, what you chose and why, open decisions. Tables for design alternatives.
