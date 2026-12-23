### Shipping

**You did not write this code. Prove it does what the owner agreed to, then land it.**

Only what affects the app's behavior needs steps 1 to 3. Tests, docs, and lint config do not.

1. Before running the app, update the feature map of the `verify-<app>` skill in the home repo to what this change should do. Extend a feature's existing file, and keep every expectation this change does not replace. When there is no such skill, make one with [create-verification-skill](../../create-verification-skill/SKILL.md).
   - With agreed requirements: write them and the end state that proves each, from the requirements and the prototype at the version the owner agreed to.
   - Without: write the behavior the PR says it changes, and leave the `Requirements` sections alone.
2. Run the app with every PR of the change in it, drive it by that map, and judge each expectation `PASS` or `FAIL` with evidence. What you could not check is a `FAIL`. Correct how the map drives the app when it is wrong, never what it expects.
3. On a `FAIL`, post the verdicts on the PR and stop. Do not fix the code. When the requirements leave that behavior undecided, or the same requirement failed before, ask the owner.
4. Rate the change's [blast radius](../../blast-radius/SKILL.md) yourself. When you disagree with the PR's rating, comment on the PR with your rating and why. When it is `high`, stop and ask the owner.
5. Whenever you ask the owner, say what changes for the user and what they have to decide.
6. When everything passes, land the feature map with the change. When the change adds or redefines a core concept of the [domain model](../../domain-modeling/SKILL.md), update the Glossary in the home repo's AGENTS.md with it.
7. Post the verdicts on the PR with the head SHA. They cover that diff: when its `git patch-id` changes in a way that affects what the app does, start over.
8. Merge from the bottom PR up, each once its current head is reviewed, its checks are green, and its review threads are resolved. Confirm it reached trunk, then point the next PR at trunk. After the last one, close the [Issue](../../issue/SKILL.md).

**Reply:** the verdict and evidence for each expectation, what the owner has to decide, what merged, and what changed in the feature map.
