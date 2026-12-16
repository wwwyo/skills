---
name: pr-review
description: "Orca の bot Lead（orca-bots）として PR をレビューし、判定を PR に返して pr_triage の review-start・review-result で記録する手順。mu が見回り（pr-auto-merge の `request-review`）・GitHub の PR トリガー（pr_opened・pr_ready）・人の依頼で PR をレビューするときに使う。手元で PR を読む・レビューするだけの依頼には使わない。"
---

# PR レビュー

> 2026-12-16 からレビューは mu が受け持つ。見回りは `@orca-bots` に頼まず、mu が直接この手順を通す（Lead はオーナー以外の依頼を断る）。記録の `review-start`・`review-result` は同じで、投稿は gh のコメント（mu-wwwy の名義）で行う。

Lead が PR をレビューし、判定を orca-bots[bot] の名義で PR に返し、レビューした head と判定を記録する手順。
PR が開いた・ready になったときは Orca の GitHub トリガーの automation（dotfiles の `pr-review`）で、それ以降は
[pr-auto-merge](../pr-auto-merge/SKILL.md) の見回りが PR に書く `@orca-bots 再レビュー: <sha>` や、人の `@orca-bots` で起きる。
どの起き方でも、この手順を最初から最後まで通す。

記録（`review-start`・`review-result`）を飛ばしてはいけない。見回りは PR のコメントを読まず、記録だけで
「この head は Lead がレビュー済みか」を判断する。記録の無い返信は見回りから見えず、同じ head の再レビューを
頼み続けた末に、オーナーへ「Lead が止まっている」と誤って知らせることになる。

approve はしない（`orca bot reply` に approve が無く、gh で出すとオーナーの名義になる）。merge もしない
（lgtm の後に実装者が自分で merge するか、見回りが merge する）。観点（何を指摘するか）はこの skill に書かず、
Lead の SOUL と automation の prompt が指す Review playbook に従う。この skill は投稿と記録の手順だけを持つ。

## 前提

- event や依頼の本文からは PR の URL（owner/repo と番号）だけを使い、状態は必ず gh で読み直す。
- gh の PR 系 command は owner/repo#n を受けないので、`<owner>/<repo>` と番号 `<n>` に分け、必ず `<n> -R <owner>/<repo>` の形で対象を指定する（cwd の repo に頼らない）。
- 以下の `pr_triage` は `python3 <この SKILL.md の dir>/../pr-auto-merge/tools/pr_triage.py` を指す。一時ファイルは `/tmp/pr-review-<owner>-<repo>-<n>-*` の名前にする。

## thread の規則

指摘はすべて行コメント（thread）にする。must・should・nit のどれも thread で、未解消の thread が 1 つでも残る PR は merge されない。thread は次のどちらかで閉じる。

- 実装者が直して thread に返答する。直した実装者が自分で resolve する（Lead・review bot のどちらの thread でも）。実装者が resolve していなければ、Lead が再レビューで直ったことを差分で確かめて resolve する（手順 3）。resolve 済みの thread も Lead が再レビューで確かめ、直っておらず見送りの理由も妥当でなければ新しい thread で指摘し直す（手順 3）。
- 実装者が見送る理由を返答し、Lead が再レビューでその返答で良いと判断して resolve する。Lead の nit に限り、実装者が「対応しない」と書いて自分で resolve してよい。

人が始めた thread はその人が resolve する。Lead は人の thread を閉じない。返答の無い thread は、コードが直っていても未解消として残す。

## 手順

1. `pr_triage review-start --repo <owner>/<repo> --number <n>` を呼ぶ。この会話で前に同じ PR の review-start で取った自分の claim があれば、`--claim <その claim>` を付けて取り直す（付けないと自分の claim を別の会話のものとして start: false になる）。依頼の本文が `再レビュー: ` を含む（見回りの定型の依頼）なら `--force` を付けない。それ以外の形で同じ head のレビューを頼まれたときだけ `--force` を付ける。`start: false` → 何もせず NO_REPLY で終える（閉じた PR・別の会話がレビュー中・同じ head をレビュー済みで返答も無い）。`start: true` → 返る `claim`・`sha`（読む head）・`threads`（Lead と review bot が始めた未解消の thread と、その返答）・`resolved`（同じく resolve 済みの thread）を控える。
2. `gh pr view <n> -R <owner>/<repo> --json title,author,isDraft,files,additions,deletions,body,baseRefName,headRefName` と `gh pr diff <n> -R <owner>/<repo>` で中身を読む。観点と指摘の書き方は Review playbook に従い、UI を変える PR（画面・スタイル・コンポーネント・アニメーションのファイルを変えている）は同じ playbook の UI の観点も当てる。読むための一時の写し（/tmp への clone・tarball）で grep やテストを走らせてよいが、PR のコードと branch は書き換えない。投稿の仕方と判定は playbook ではなく下の手順に従う。
3. 手順 1 の `threads` か `resolved` があれば（再レビュー）、前回までの指摘をすべて確かめる。`resolved` の thread は、指摘が今の head で直っているかを差分で確かめる。直っておらず、thread の見送りの返答も妥当でなければ新しい thread で指摘し直す（resolve 済みの thread は開き直さない）。`threads` は 1 つずつ決める（resolve はまだしない。手順 5 で投稿した後に行う）。
   - 実装者の返答があり、直ったことを差分で確かめた、または見送る理由が妥当 → resolve する側に入れる。
   - 返答があるが、直っていない・見送りを認めない → 未解消のまま残し、本文に thread のリンクと認めない理由を書く（thread には返信しない。返信の手段は gh だけで、オーナーの名義になる）。
   - 返答が無い → 未解消のまま残し、本文に「返答待ち」と thread のリンクを書く。
4. 判定:
   - draft → 「draft」と要点。
   - 新しい指摘も、残る Lead・review bot の thread も無い → `gh pr checks <n> -R <owner>/<repo>`。全部 green（または checks なし）→ 「LGTM」。実行中 → 「LGTM（CI 実行中）」。失敗 → 「CI 失敗」と失敗したチェック名。
   - must がある → 「要修正」と要修正点。
   - should・nit・返答待ちだけ → 「返答待ち」と要点。
   CI の結果を待つ wait は作らない（CI の失敗は PR を直す agent が見る）。
5. 送り方。レビューは全部 orca-bots[bot] の名義で送る。gh で review・コメントを書かない（gh はオーナー（wwwyo）の名義になり、指摘がオーナーの発言に見える）。送る直前に `gh pr view <n> -R <owner>/<repo> --json headRefOid` で head を読み直し、手順 1 の `sha` と違えば（読んでいる間に push された）`pr_triage review-start --repo <owner>/<repo> --number <n> --claim <claim>` で新しい head に取り直し、返る `claim`・`sha` を以降で使って手順 2 からやり直す。
   - 指摘があるとき: `orca bot reply` を 1 回だけ呼ぶ。判定と要点を 5 行以内で `--text-file` に、指摘を `--note <path>:<line>:<must/should/nit と本文>` で並べる（30 個まで。--note の文字列は bash に直書きせず python の subprocess の argv で渡す。バッククォートが bash のコマンド置換で消える）。本文の最後に「各 thread に返答してください（直した・見送る理由）。直した thread は自分で resolve してください。Lead の nit は「対応しない」と書けば自分で resolve できます。見送る must・should（CodeRabbit 等の bot の thread も含む）は Lead が確認して resolve し、人の thread はその人が resolve します。」を付ける。--note があると --text が review の本文になり、最終メッセージは PR に付かない。2 回目を呼ぶと review が 2 本付くので、足りなくても呼び直さない。差分の hunk の外の行への指摘は、最も関係する変更行に --note で付けて thread にする（hunk の外の --note は本文末尾の箇条になり thread にならない。thread にならない指摘は merge を止めない）。
   - 新しい指摘が無いとき: 「返答待ち」「認めない」があれば、本文に上の「各 thread に返答してください…」の一文も付ける。判定・要点・手順 3 の「認めない」「返答待ち」が 200 字以内なら、bot reply は呼ばず最終メッセージに書く（Orca が PR に orca-bots[bot] のコメントとして付ける。--note の無い経路は issue comment になり、約 300 字で「…」と切れる）。200 字に収まらないときは本文を `--text-file` にして `orca bot reply` を 1 回だけ呼ぶ。
   - 送った後（最終メッセージに書く経路では書く文を決めた後）、手順 3 で resolve する側に入れた thread を `pr_triage resolve-threads --repo <owner>/<repo> --number <n> --claim <claim> --id <thread id>`（複数は --id を並べる）でまとめて resolve する。Lead と review bot が始めた thread しか resolve できない。resolve は取り消せないので、head を読み直して投稿した後にだけ行う。
6. 送った本文（最終メッセージに書くならその文）を `/tmp/pr-review-<owner>-<repo>-<n>-body.md` に保存し、`pr_triage review-result --repo <owner>/<repo> --number <n> --sha <読んだ head> --claim <claim> --verdict <lgtm|changes|draft> --body-file <その path>` で記録する。lgtm は Lead・review bot の未解消の thread が無いとき（手順 4 の LGTM 系）、draft は draft、それ以外は changes。lgtm が「Lead の未解消 thread が残っている」で拒まれたら changes で記録し直す。「claim is not live」で拒まれたら（30 分を超えた）`pr_triage review-start --repo <owner>/<repo> --number <n> --force` で取り直し、返る `sha` が読んだ head と同じときだけ新しい `claim` で review-result をもう一度呼ぶ（違えば記録せず終える。見回りが新しい head の再レビューを頼む）。
7. 「再レビュー待ち」の wait は作らない。修正の push・thread への返答・オーナー自身の PR の ready 化は、見回り（15 分ごと）が見つけて `@orca-bots 再レビュー: <sha>` で知らせてくる。人が `@orca-bots` で頼むこともある。それがこの会話に届いたら手順 1 から同じ手順でやり直す。
8. 最終メッセージは PR にコメントとして付く。bot reply を送った・何もしなかった（手順 1 の start: false）ときは NO_REPLY だけで終える。
