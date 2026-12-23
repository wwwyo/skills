### Feature

**You own the design and the implementation. Plan, build, review, verify.**

1. Understand the requirements: who needs this, why, and what they can do once it ships. When there is a prototype, understand them by reading the feature's folder, laid out as [proto](../../proto/SKILL.md) describes. Then trace the affected subsystem.
2. [architect](../../architect/SKILL.md) for the shape. When the shape includes a domain model or an agent-facing CLI, read [domain-modeling](../../domain-modeling/SKILL.md) or [agent-friendly-cli](../../agent-friendly-cli/SKILL.md) first.
3. Implement in surgical edits. Before writing logic, choose the data shape and its organizing structure per [principle-model-the-domain](../../principle-model-the-domain/SKILL.md): a state machine over scattered booleans, a table/registry over branching, a typed model over repeated shape assumptions. For upstream-derived files, re-ground against the source. Port shared-primitive improvements to all consumers and verify each. For UI, follow [Motion](motion.md). Commit liberally.
4. Verify every requirement on the matching surface. "Inconclusive" or wrong-surface is not a pass. Flag it. Never write tests with mocks. Write unit tests only where they are worth the CI time they cost. Run a database migration on a throwaway database, never on a production or shared one. For UI, run [break-ui](../../break-ui/SKILL.md) and look at desktop and mobile screenshots yourself. When there is a prototype, render its screens with [proto](../../proto/SKILL.md) and confirm by eye that the design matches.
5. Rebase into small, ordered commits. Stack follow-ups.
   Use [principle-sequence-verifiable-units](../../principle-sequence-verifiable-units/SKILL.md), building, verifying, and committing each small unit before the next.
6. If the design is contested, run [interrogate](../../interrogate/SKILL.md) before shipping.
7. Run [Opening a PR](opening-a-pr.md).

**Reply:** what you built, what you chose and why, open decisions. Tables for design alternatives.
