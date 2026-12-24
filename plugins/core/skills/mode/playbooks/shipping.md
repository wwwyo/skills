### Shipping

**You did not write this code. Prove it does what the owner agreed to, then land it.**

1. Repair what keeps a PR from landing, by [pr-repair](../references/pr-repair.md): a conflict on any PR, and failed checks on a dependency bot's PR (Dependabot, Renovate). The PR's author fixes the rest.
2. Rate the change's [blast radius](../../blast-radius/SKILL.md) yourself. When you disagree with the PR's rating, comment on the PR with your rating and why. When it is `low`, go to step 9.
3. Look in the home repo for the product's `verify-<app>` skill. When the product has none, say on the PR that the change was not verified, and go to step 8. Before opening the app, update the skill's feature map to what this change should do. Extend a feature's existing file, and keep every expectation this change does not replace.
   - With agreed requirements: write them and the end state that proves each, from the requirements and the prototype at the version the owner agreed to.
   - Without: write the behavior the PR says it changes, and leave the `Requirements` sections alone.
4. Open the preview environment that has every PR of the change in it (the top PR's for a stack), and wait until it serves the head SHA. Follow the skill's Launch section for signing in and for what must not write. A product without previews opens as that section says. Drive it by that map, and judge each expectation `PASS` or `FAIL` with evidence. What you could not check is a `FAIL`. Correct how the map drives the app when it is wrong, never what it expects.
5. Post the verdicts on the PR with the head SHA. They cover that diff: when its `git patch-id` changes by more than a `low` change, start over.
6. On a `FAIL`, stop. Do not fix the code. When the requirements leave that behavior undecided, or the same requirement failed before, ask the owner.
7. When everything passes, land the feature map with the change, and delete the feature's prototype in the same PR.
8. When the change adds or redefines a core concept of the [domain model](../../domain-modeling/SKILL.md), update the Glossary in the home repo's AGENTS.md with it. When the blast radius is `high`, ask the owner before you merge.
9. Merge from the bottom PR up, each once it is reviewed, its checks are green, and its review threads are resolved. A rebase or a repair needs no new review. Confirm it reached trunk, then rebase the next PR onto trunk and point it there. When the rebase conflicts, resolve it by the conflict rules in step 1 and continue. Push with `--force-with-lease`. After the last one, close the [Issue](../../issue/SKILL.md).

**Reply:** only what the owner has to decide, with what changes for the user.
