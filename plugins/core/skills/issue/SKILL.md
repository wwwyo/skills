---
name: issue
description: "How a feature is tracked in GitHub Issues: where the Issue lives, what it holds, and the labels that carry its state, assignee, and priority. Use to open an Issue for a feature, pick the next one to build, or move one to its next state."
disable-model-invocation: true
---

# Issue

An Issue is where a feature's state lives. It says what comes next, and nothing else keeps a second copy of that.

- Keep Issues in the project's home repo, or in the repo itself when there is none. One Issue per feature.
- The body holds only the path of the feature's folder. The requirements stay in that folder.
- Link every PR for the feature to the Issue. From another repo, write `<owner>/<repo>#<number>`.

## State

An open Issue carries exactly one of these labels.

- `draft`: a requirement is undecided or being changed. Set it before you change agreed requirements. Do not build it.
- `ready`: the owner agreed to the requirements. Anyone may start.
- `in progress`: someone is building it. Set it before you write code, so no one else starts.

Close the Issue when the feature's last PR is merged.

## Assignee

An `in progress` Issue also carries exactly one `assignee: <name>` label, such as `assignee: duet`. It names the person or agent building the Issue.

- Set it together with `in progress`.
- When someone else takes over, replace it with theirs.
- When the Issue goes back to `ready` or `draft`, remove it.

## Priority

Each Issue carries one of `priority: high`, `priority: medium`, and `priority: low`. Pick the next feature from the `ready` ones, highest priority first, then oldest.

Create a missing label with `gh label create`.
