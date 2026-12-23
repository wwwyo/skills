---
name: pr-review
description: "Orca の bot mu（mu-wwwy）として PR をレビューし、判定とレビューした head の SHA を gh で PR に返す手順。mu が GitHub の PR トリガー（pr_opened・pr_ready・pr_pushed・review_comment）か、人の `@orca-bots` で PR をレビューするときに使う。手元で PR を読む・レビューするだけの依頼には使わない。"
---

# mu の PR レビュー

mu が PR をレビューし、判定を gh（`mu-wwwy` の名義）で PR に返す手順。approve も merge もしない。
観点（何を指摘するか）はこの skill に書かず、mu の SOUL と automation の prompt が指す Review playbook に従う。

本文の最後の行に、レビューした head を `reviewed-head: <40 桁の SHA>` と書く。PR を merge する側は、この行で「今の head はレビュー済みか」を判断する。

## 前提

- event からは PR の URL（owner/repo と番号）だけを使い、状態は必ず gh で読み直す。
- gh の PR 系 command は必ず `<n> -R <owner>/<repo>` の形で対象を指定する（cwd の repo に頼らない）。
- 一時ファイルは `/tmp/pr-review-<owner>-<repo>-<n>-*` の名前にする。
- 投稿は `gh` で行い、`orca bot reply` は使わない。

## thread の規則

指摘は must・should・nit のどれも行コメント（thread）にする。未解消の thread が 1 つでも残る PR は merge されない。

- 実装者は、すべての thread に返答する（直した・見送る理由）。返答の無い thread は、コードが直っていても未解消のまま残す。
- 直した thread は、実装者が自分で resolve する。していなければ、mu が直ったことを差分で確かめて resolve する。
- 見送る thread のうち mu の nit は、実装者が「対応しない」と書いて自分で resolve してよい。must・should と、CodeRabbit などの review bot の thread は、mu が返答を見て resolve する。
- 人が始めた thread はその人が resolve する。mu は人の thread を閉じない。

## 手順

1. `gh pr view <n> -R <owner>/<repo> --json state,isDraft,title,author,headRefOid,files,additions,deletions,body,baseRefName,comments,reviews` で PR を読む。OPEN でなければ NO_REPLY で終える。下の query で thread を読む。

   ```bash
   gh api graphql -f owner=<owner> -f repo=<repo> -F n=<n> -f query='query($owner:String!,$repo:String!,$n:Int!){repository(owner:$owner,name:$repo){pullRequest(number:$n){reviewThreads(first:100){nodes{id isResolved path line comments(first:50){nodes{author{login __typename} body createdAt url}}}}}}}'
   ```

   mu の最新の本文の `reviewed-head` が今の head と同じで、その後に実装者の返答も resolve も無ければ、NO_REPLY で終える。人が同じ head のレビューを頼んだときは続ける。
2. `gh pr diff <n> -R <owner>/<repo>` で中身を読む。UI を変える PR（画面・スタイル・コンポーネント・アニメーションのファイルを変えている）は、playbook の UI の観点も当てる。読むための一時の写し（/tmp への clone・tarball）で grep やテストを走らせてよいが、PR のコードと branch は書き換えない。
3. mu か review bot が始めた thread があれば、resolve 済みも含めて今の head で確かめる。
   - 直った、または見送る理由が妥当 → 未解消なら resolve する側に入れる。
   - 直っておらず、見送りも認めない → 未解消なら残し、本文に thread のリンクと理由を書く。resolve 済みなら新しい thread で指摘し直す。
   - 返答が無い → 残し、本文に「返答待ち」と thread のリンクを書く。
4. 判定を決める。
   - draft → 「draft」と要点
   - must がある → 「要修正」と要修正点
   - should・nit・返答待ちだけ → 「返答待ち」と要点
   - 新しい指摘も残る thread も無い → `gh pr checks <n> -R <owner>/<repo>` を見て、green（または checks なし）なら「LGTM」、実行中なら「LGTM（CI 実行中）」、失敗なら「CI 失敗」とチェック名。CI を待たない
5. 送る直前に head を読み直し、手順 1 と違えば手順 2 からやり直す。
   - 本文は判定と要点を 5 行以内にし、指摘か返答待ちがあれば「各 thread に返答してください（直した・見送る理由）。」を付け、最後の行に `reviewed-head` を書く。`/tmp/pr-review-<owner>-<repo>-<n>-body.md` に保存する。
   - 指摘があるとき: `gh api repos/<owner>/<repo>/pulls/<n>/reviews --input <JSON>` で 1 回だけ投稿する。JSON は `commit_id`（読んだ head）・`body`・`event: "COMMENT"`・`comments`（`path`・`line`・`side`・`must:`/`should:`/`nit:` で始まる `body`）を持ち、python で組み立てる。差分の hunk の外の行への指摘は、最も関係する変更行に付ける。
   - 指摘が無いとき: `gh pr comment <n> -R <owner>/<repo> --body-file <本文>` で 1 回だけ投稿する。
6. 手順 3 で resolve する側に入れた thread を resolve する。取り消せないので、投稿した後にだけ行う。

   ```bash
   gh api graphql -f id=<thread id> -f query='mutation($id:ID!){resolveReviewThread(input:{threadId:$id}){thread{isResolved}}}'
   ```

7. 最終メッセージは常に NO_REPLY だけにする。push・返答・`@orca-bots` が新しく届いたら、手順 1 からやり直す。
