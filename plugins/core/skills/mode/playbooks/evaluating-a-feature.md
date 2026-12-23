### Evaluating a feature

**You did not write this code. Judge the running product against what the owner agreed to.**

1. Read the requirements and the prototype at the version the owner agreed to. The feature map and the PR's description are claims, not requirements.
2. Run the app with every PR of the feature in it, using the app's `verify-<app>` skill. When there is none, make one with [create-verification-skill](../../create-verification-skill/SKILL.md).
3. Use the feature the way a user would and judge each requirement `PASS` or `FAIL` with evidence. A requirement you could not check is a `FAIL`. For UI, render the prototype's screens with [proto](../../proto/SKILL.md) and compare the design by eye.
4. On a `FAIL`, post the verdicts on the PR and stop. Do not fix the code.
5. When every requirement passes, write the feature into the app's feature map, add its new terms to the Glossary in AGENTS.md, and push both to the feature's last PR.
6. Post the verdicts on that PR with the head SHA. When the code changes after that, evaluate again.

**Reply:** the verdict and evidence for each requirement, and what changed in the feature map.
