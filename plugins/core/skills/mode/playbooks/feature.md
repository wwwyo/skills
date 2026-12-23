### Feature

**You own the design and the implementation. Plan, build, review, verify.**

1. **Take an agreed feature.** Start as soon as the owner agrees to the requirements. Otherwise pick the `ready` GitHub Issue with the highest priority in the home repo. Switch its label to `in progress` before you write code, and keep at most three Issues `in progress`.
   - A small change the owner asks for directly is already agreed, and needs no Issue.
   - When the requirements are not agreed yet, run [Requirements](requirements.md) first.
2. **Read the requirements.** Read the folder the Issue names with [proto](../../proto/SKILL.md), then trace the affected subsystem. When the requirements leave open something the user would notice, switch the Issue back to `draft` and settle it in Requirements.
3. **Design it.** `architect` for the shape. When the shape includes a domain model or an agent-facing CLI, read [domain-modeling](../../domain-modeling/SKILL.md) or [agent-friendly-cli](../../agent-friendly-cli/SKILL.md) first.
4. **Implement it yourself, in surgical edits.** Before writing logic, choose the data shape and its organizing structure per **principle-model-the-domain**. Build, verify, and commit one small unit at a time per **principle-sequence-verifiable-units**. For upstream-derived files, re-ground against the source. Port shared-primitive improvements to all consumers and verify each. For UI, follow [Motion](motion.md), and read [ui-sdk](../../ui-sdk/SKILL.md) when the project uses `@ui-sdk/*`.
5. **Verify every requirement on the matching surface.** "Inconclusive" or wrong-surface is not a pass. Flag it. Pick tests in the order E2E, API, unit, at the entry point users touch, and run only the E2E the change affects. Run a database migration on a throwaway database, never on a production or shared one. For UI, run **break-ui** and compare desktop and mobile screenshots with proto's `render` of the agreed screens.
6. **Update the feature map in the same PR.** In the app repo's feature map, write why the feature exists, its current requirements, and how to drive it. When the app has no feature map, make one with [create-verification-skill](../../create-verification-skill/SKILL.md). Add the terms the requirements introduced to the Glossary in AGENTS.md.
7. **Open the PR.** Run [Opening a PR](opening-a-pr.md) and link the PR to the Issue. In a public repo, neither the PR nor the feature map points to a private home repo.
8. **Close the feature.** When its last PR merges, close the Issue and delete the feature's folder from the home repo's prototype.

**Reply:** after release, one line on what the user can do now.
