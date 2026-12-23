### Requirements

**The owner decides what to build. You investigate, give it shape, and get agreement.**

1. Look at the request, the home repo's GitHub Issues, the Story and Glossary in AGENTS.md, the feature map, and the running app. When agreed requirements change, switch the Issue's label to `draft`.
2. Follow the [PRD guidelines](../../document/references/prd.md) in [document](../../document/SKILL.md). Write the requirements and the repos to change in the home repo's [proto](../../proto/SKILL.md). Split out anything that is useful when released on its own as a separate feature.
3. When people touch a screen in the feature, build the screens and the flow in proto too. Write each screen's requirements into the screen as docs. Use [unslop](../../unslop/SKILL.md) for the look and [Motion](motion.md) for movement. Make variants only for points you can't decide yourself, with your pick first.
4. Walk through the whole flow at phone width and confirm it meets every requirement.
5. Show the owner the prototype link, the flow to try, and the points to decide with your picks. Do not continue until the owner agrees.
6. Run [Opening a PR](opening-a-pr.md) to put what was agreed into the home repo.
7. Create one GitHub Issue per feature in the home repo and link it to the PR. The body holds only the path of the feature's folder. Label it `ready` and `priority: high`. While a point is still undecided, use `draft` instead of `ready`.

**Reply:** before agreement, what step 5 shows. After agreement, the links to the PR and the Issues.
