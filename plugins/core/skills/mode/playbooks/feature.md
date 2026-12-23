### Feature

**You own the design and the implementation. Plan, build, review, verify.**

1. Understand the requirements: who needs this, why, and what they can do once it ships. When there is a prototype, use [proto](../../proto/SKILL.md) to understand it. Then trace the affected subsystem.
2. [architect](../../architect/SKILL.md) for the shape. When the shape includes a domain model or an agent-facing CLI, read [domain-modeling](../../domain-modeling/SKILL.md) or [agent-friendly-cli](../../agent-friendly-cli/SKILL.md) first.
3. Implement it yourself, in surgical edits. Before writing logic, choose the data shape and its organizing structure per [principle-model-the-domain](../../principle-model-the-domain/SKILL.md): a state machine over scattered booleans, a table/registry over branching, a typed model over repeated shape assumptions. For upstream-derived files, re-ground against the source. Port shared-primitive improvements to all consumers and verify each. For UI, follow [Motion](motion.md). Commit liberally.
4. Verify every requirement on the matching surface. "Inconclusive" or wrong-surface is not a pass. Flag it. Pick tests in the order E2E, API, unit, at the entry point users touch, and run only the E2E the change affects. Run a database migration on a throwaway database, never on a production or shared one. For UI, run [break-ui](../../break-ui/SKILL.md) and compare desktop and mobile screenshots with the agreed screens.
5. Update the app's feature map: why the feature exists, its current requirements, and how to drive it. When the app has no feature map, make one with [create-verification-skill](../../create-verification-skill/SKILL.md). Add the terms the requirements introduced to the Glossary in AGENTS.md.
6. Rebase into small, ordered commits. Stack follow-ups.
   Use [principle-sequence-verifiable-units](../../principle-sequence-verifiable-units/SKILL.md), building, verifying, and committing each small unit before the next.
7. If the design is contested, run [interrogate](../../interrogate/SKILL.md) before shipping.
8. Run [Opening a PR](opening-a-pr.md).

**Reply:** what you built, what you chose and why, open decisions. Tables for design alternatives.
