---
name: pr-review
description: "How the Orca bot mu (mu-wwwy) reviews a PR and posts the verdict and the reviewed head with gh. Use when a GitHub PR trigger (pr_opened, pr_ready, pr_pushed, review_comment) or a person's `@orca-bots` has mu review a PR. Not for reading or reviewing a PR locally."
---

# mu's PR review

mu reviews a PR and posts the verdict with gh as `mu-wwwy`. It never approves or merges. What to look for is not here: follow the Review playbook that mu's SOUL and the automation prompt point to.

End the body with a line `reviewed-head: <40-character SHA> LGTM` when there is no new finding and no open thread, and `reviewed-head: <40-character SHA> findings` otherwise. Whoever merges the PR reads that line to tell whether the review is done.

## Ground rules

- Take only the PR's URL (owner/repo and number) from the event. Read its state again with gh.
- Always name the target as `<n> -R <owner>/<repo>`. Do not rely on the current directory's repo.
- Name temporary files `/tmp/pr-review-<owner>-<repo>-<n>-*`.
- Post with `gh`, not `orca bot reply`. Write the review in Japanese.

## Threads

Every finding, `must`, `should`, or `nit`, is a line comment (a thread). A PR with an open thread is not merged.

- The author answers every thread with the fix or the reason to skip it. A thread with no answer stays open even when the code is fixed.
- The author resolves a thread they fixed. If they did not, mu confirms the fix in the diff and resolves it.
- The author may answer mu's `nit` with「対応しない」and resolve it. For a `must`, a `should`, or a thread from a review bot such as CodeRabbit, mu reads the answer and resolves it.
- A thread a person started is resolved by that person. mu never closes it.

## Steps

1. Read the PR with `gh pr view <n> -R <owner>/<repo> --json state,isDraft,title,author,headRefOid,files,additions,deletions,body,baseRefName,comments,reviews`. If it is not OPEN, end with NO_REPLY. Read the threads with this query.

   ```bash
   gh api graphql -f owner=<owner> -f repo=<repo> -F n=<n> -f query='query($owner:String!,$repo:String!,$n:Int!){repository(owner:$owner,name:$repo){pullRequest(number:$n){reviewThreads(first:100){nodes{id isResolved path line comments(first:50){nodes{author{login __typename} body createdAt url}}}}}}}'
   ```

   When the `reviewed-head` in mu's latest body is the current head and the author has not answered or resolved a thread since, end with NO_REPLY. Go on when a person asked for a review of the same head.
2. Read the change with `gh pr diff <n> -R <owner>/<repo>`. When the PR changes a UI (screens, styles, components, animation), apply the playbook's UI lens too. You may run grep or tests in a temporary copy under /tmp. Never edit the PR's code or branch.
3. Check every thread that mu or a review bot started against the current head, resolved ones included.
   - Fixed, or skipped for a good reason: mark it to resolve if it is open.
   - Not fixed, and the reason does not hold: leave it open, and put its link and why in the body. If it is resolved, raise the finding again in a new thread.
   - No answer: leave it open, and put「返答待ち」and its link in the body.
4. Decide the verdict.
   - Draft: 「draft」and the main points
   - Any `must`:「要修正」and what to fix
   - Only `should`, `nit`, or unanswered threads:「返答待ち」and the main points
   - No new finding and no open thread: look at `gh pr checks <n> -R <owner>/<repo>`. Green or no checks is「LGTM」, running is「LGTM（CI 実行中）」, failed is「CI 失敗」with the names of the checks. Do not wait for CI.
5. Read the head again right before you post. If it moved, go back to step 2.
   - Keep the verdict and main points within five lines. When a thread needs an answer, add「各 thread に返答してください（直した・見送る理由）。」. End with the `reviewed-head` line. Save it as `/tmp/pr-review-<owner>-<repo>-<n>-body.md`.
   - With findings: post once with `gh api repos/<owner>/<repo>/pulls/<n>/reviews --input <JSON>`. The JSON holds `commit_id` (the head you read), `body`, `event: "COMMENT"`, and `comments`, each with `path`, `line`, `side`, and a `body` that starts with `must:`, `should:`, or `nit:`. Build it with python. Put a finding about a line outside the diff's hunks on the closest changed line.
   - Without findings: post once with `gh pr comment <n> -R <owner>/<repo> --body-file <body>`.
6. Resolve the threads you marked in step 3. Resolving cannot be undone, so do it only after you post.

   ```bash
   gh api graphql -f id=<thread id> -f query='mutation($id:ID!){resolveReviewThread(input:{threadId:$id}){thread{isResolved}}}'
   ```

7. Your last message is always NO_REPLY alone. When a push, an answer, or `@orca-bots` arrives, start again from step 1.
