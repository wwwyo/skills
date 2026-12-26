# mode の適応意図

pstack の poteto-mode を `mode` の名前で取り込み、コード作業の入口にする。原本の Non-negotiables・Principles・playbook の骨格は保つ。

- 自動起動する。入口なので `disable-model-invocation` は付けない（自動起動は mode と typescript-best-practices だけ）
- Cursor 固有の前提を外す。`poteto-agent`・`/setup-pstack`・model の slug 表・Fable/Gemini の扱い・`cursor-team-kit` の deslop/control-ui を参照しない。subagent は親と同じ model で、`model` を渡さない。core から local の delegate を参照しない
- pstack で取り込まなかった skill（arena・swarm・show-me-your-work・why・how・bro・principle-guard-the-context-window など）を参照しない。arena は代替の手順を足さず、指定を消すだけにする。N 体並べる手順は入れない
- 文章は unslop-writing
- playbook から worktree-cleanup（と worktree-audit.sh）・session-pickup を外す。環境ごとの手順はこの repo の他 skill が持つ
- Feature は原本の手順の並びを保つ。原本と違うのは、誰が・なぜ・何をできるようになるかを理解する所から始めること（条件の一覧として読むだけだと、書いていない所の判断が目的からずれるため）、実装を subagent に渡す手順を持たないこと、commit を小さく並べ直す手順を持たないこと（squash merge で 1 つになり、並べ直しても main に残らないため）の 3 つ。Feature から呼ぶ Opening a PR も、並べ直す手順を持たない。コードの設計・データモデル・API は agent が決め、人の合意を待つ手順を持たない。何を作るかと画面は Requirements で決める。試作があれば、要件は proto の機能のフォルダを直接読んで理解する。ファイルを読むだけなので、ブラウザの無い環境でも始められるため。テストの種類や順番は決めない。mock を使うテストは書かない。mock は実物とのずれを隠すため。単体テストは、CI の時間に見合う所にだけ書く。全部に書くと、CI が遅くなる割に見つかる不具合が少ないため。画面は、proto の試作と同じ見た目かを agent が目で見比べる。合意した見た目とのずれは、動作のテストでは見つからないため
- 原本の Prototype playbook と、Non-negotiables の「走らせれば決まる分岐は prototype で決める」の行は持たない。見た目・流れ・手触りの案は Requirements playbook から proto で比べる。multi-phase-plan・Principles の Exhaust the Design Space も prototype を前提にしない書き方にする
- review-triage は bot と人間の両方のレビューコメントを同じ基準で裁く（原本の bugbot-triage を一般化）
- PR は draft で開き、作った agent が CI と衝突を直し切ってから ready にする。レビューは ready で始まるので、直している途中の head に使われない。Babysit の `drive` は ready の後も続き、レビューが今の head を見て、指摘が片付いた所で merge-ready とする。衝突で止まったら、PR を開いた側が解いて続ける。解かないと draft のまま残り、レビューにも merge にも進まないため
- watch-pr の bootstrap は原本どおり frozen な bun.lock を使う。dev 依存は `latest` ではなく lock が解決した版を exact で書く（repo の exact ピンの規約）
- playbook から watcher を指す path は `../scripts/watch-pr/watch-pr` と playbook からの相対で書く
- wwwyo 独自の Review playbook（`playbooks/review.md`）を持つ。PR を head の内容で判定する側の手順で、受けたレビューを捌く review-triage とは逆向き。観点は Principles の leaf と blast-radius に結び付け、wwwyo の must（平文の秘密・`*.local.*` の commit・依存の範囲指定）を持つ。投稿の仕方と approve の条件は呼び出し側（dotfiles の auto-review）に残す。Non-negotiables と playbook 一覧、description に Review を足す
- Review playbook で書くレビューは、Non-negotiables の「返答で原則を名指しする」の例外にする（指摘は結果の重さで書く）
- mode と playbook が指す skill は、全部相対 path のリンクにする。原本は太字の名前で指すが、command only の skill は名前だけでは開けないため。principle は略さず `principle-<title>` の名前で書く
- UI の見た目・動き・3D・画像音声動画も mode の入口で拾う。playbook は作る（Feature・3D・Authoring a skill）・整える（Polish・Motion・Refactoring・Perf issue）・直す・確かめる・出す・長く回す・素材（Media）に分けて並べる。Review は UI の変更も同じ playbook で見る
- 3D playbook では、シーンのコードの外でアセットを作る・直す・描画する作業を baku skill に委ね、threejs の skill はシーンのコードに使う。baku は headless で動くので、エージェントだけで形を作って絵で確かめられる
- Opening a PR を終えたら Babysit を `drive` で続けて起動する（原本の「Opening a PR does not start a babysit.」を置き換える）。ユーザーが別のモードや不要と言ったらそれに従う。stack は下段から babysit し、下段の修正で上段の base が古くなったら PR を開いた側が restack する（Babysit は rebase しないため）。Autopilot-full・Autopilot-stack は owner がすでに babysit を回すので二重に起動しない。babysit はマージしないので、マージは Shipping かユーザーに残る
- stack は GitHub の stack 拡張を使わず、親 PR の branch から切って `--base` で開き、restack は `git rebase --onto` と `--force-with-lease` で行う（stack 拡張の skill を削除）。stack を扱う playbook（Babysit・Autopilot-stack）と watch-pr の stack 監視は原本どおり残す
- Review playbook の repository rules は次の 2 つも持つ。ログ・エラーメッセージへの header・token・cookie・request body の書き出しは must、見慣れない publisher の依存や install script を足す依存は should
- Review playbook の repository rules で読むのは AGENTS.md だけにする（判断の理由は commit と PR から辿る）
- 設計だけの依頼は document skill で受ける。形式と置き場を document が持つので、mode には設計だけで止まる分岐を置かない
- 本人に見せる設計・計画（Design Doc・ドメインモデル・multi-PR plan）は、見せる前に新しい subagent にレビューさせ、妥当な指摘を直してから見せる。Non-negotiables に置き、Multi-phase plan からそこを指す
- skill にテストを持たせない。原本の watch-pr のテスト（`*.test.ts`・`fakes.test-helper.ts`・`types.compile.ts`）と package.json の test script は外す
- Feature は単体で成り立つ形にする。どの機能をいつ始めるか、Issue の選び方とラベル、同時に進める数、リリースした後の片付けは書かない。それらは起動する側（定期実行など）が指示する。Feature に書くと、Issue の無い依頼で使えなくなるため。feature map と Glossary を直す手順も持たない。それは Shipping でするため
- review thread は直した実装側が返信して resolve する（review-triage の fix・dismiss）。実装側が閉じていなければ、レビュアーが Review の再レビューで直ったことを確かめて resolve する。再レビューは前回の指摘を resolve 済みも含めてすべて head で確かめ、直っていなければ指摘し直す。誰が閉じたかではなく、レビュアーが直ったかを確かめることで指摘の取りこぼしを防ぐため
- Feature は、1 つの機能を 1 つの agent が最初から最後まで実装する。実装を subagent に分ける手順も、分担を先に書く手順も持たない。今のモデルは並列化と委譲の要否を必要なときに自分で判断するので、手順に書くと、分ける必要の無い作業まで分けて手数が増える。読み取り専用の playbook（Investigation・Runtime forensics・Trace forensics）の checkpoint 行も持たない
- Eval の transcript は、実行中の harness がこの workspace のために残す場所から読む。原本の `agent-transcripts/` は Cursor の system prompt が渡す path で、Claude Code では渡されない
- UI の合意は proto に集める。画面・流れ・案を `design/screens/` に持ち、合意した画面を実装とレビューが従うものにする。token の正本は `design/tokens/*.css`、方向と理由は `design/README.md` で、repo root の design.md は持たない。proto とアプリが同じ CSS を読むので、合意した見た目と実物の値がずれない
- 要件定義は Requirements playbook に置く。何を作るかと手触りは人が決め、コードの設計は agent が持つので、合意を要件の段階の 1 回に集める。要件・画面・流れを proto で 1 つにまとめ、オーナーが直接見る。曖昧な依頼は、案を作る前に grilling で詰める。何を作るかの判断に人の時間を使うため。用語は AGENTS.md の Glossary を参照するだけにする。状態は home repo の Issue のラベルで持つ。Issue の置き場所・本文・ラベルの意味は issue skill だけに書き、playbook には付けるラベルだけを書く。Issue は合意の後に作り、`ready` は実装を始めてよい印にする。未決の点が残っている時と、合意した要件を変えている間は `draft` にし、決まっていない要件や古い要件で実装が始まらないようにする。合意した内容は、画面の有無によらず全部 home repo の `design/` に入れて PR にする。Issue は path・状態・優先度だけを持ち、PR と紐付ける。状態は Issue だけが持ち、要件の文書には書かない。両方に書くと、片方の更新が漏れる。要件を決めた機能の優先度は `high` にする。オーナーが時間を使って決めた機能を先に作るため。`medium` と `low` は、要件を決めずに作った Issue に使う。要件を 2 か所に書くと食い違い、PR と紐付けておけば、合意した時の版をたどれる。参照する skill（grilling・document・proto・unslop）に書いてあることは playbook に写さず、いつ使うかと、この流れだけの決まりを書く。写すと、片方を直した時に食い違う
- playbook は全部英語で書く。原本と言語がそろい、1 つの playbook の中で言葉が混ざらないため
- playbook には、Non-negotiables や他の skill の規則をその playbook だけ外す文を書かない。食い違う時は元の規則を直す。外す文があると、どちらに従うかを読む agent が毎回判断することになる
- Authoring a skill playbook は原本の文を保ち、Cursor 内蔵の create-skill の代わりに repo の AGENTS.md に従わせる。道具の使い方は道具の skill に書く、skill は単体で成り立たせる、例外を書かない、の 3 つを足す。同じ説明が複数の skill に散ると、片方だけ直って食い違うため
- Opening a PR は、作業に Issue があれば PR と紐付ける。合意した要件から実装までを Issue でたどれるようにするため
- Shipping は、機能の確認・オーナーへの確認・feature map と Glossary の更新・試作の削除・merge を 1 つの playbook にまとめる（原本は PR ごとの確認と stack の merge だけ）。Review とは分け、Review は PR ごとにコードを見て、Shipping は機能の PR を全部入れた実物が要件を満たすかを見る。機能は複数の PR に分かれるので、PR ごとでは要件を満たしたか決められない。合意した試作との見比べは Feature で実装するときにするので、Review にも Shipping にも書かない。確かめるのは、コードを書いていない agent にする。書いた agent は、作ったつもりのものを確かめてしまうため。要件は合意した時の版で読む。feature map は、確かめる agent が、アプリを動かす前に合意した期待値に直し、それに沿って確かめる。動かした後に書くと、期待値が実装に寄ってしまうため。確かめている間に直してよいのは動かし方だけ。確かめる場所は PR の preview 環境にする。利用者が触れるものに近いのは、手元の dev より、本番と同じ仕組みで deploy された preview のため。preview の無いもの（Mac アプリ・CLI など）は、`verify-<app>` の Launch の節に従う。`verify-<app>` が無ければ、作らずに確認を飛ばす。PoC の段階では確かめる意義が小さく、要るときにオーナーが作るため。飛ばしても、オーナーへの確認と Glossary は残す。試作も消さない。内容を移す feature map が無く、消すと合意した内容が残らないため。最初に blast radius を判定し、`low` は動かして確かめず、feature map にも書かない。利用者に影響が無く、書くほどのことではないため。main に入れるのは全部通った後。trunk との衝突は、どの PR でも Shipping をする agent が解く。依存更新の bot の PR は、CI の失敗も直す。衝突は中身の間違いではなく、bot の PR には CI を直す実装者が居ないため。rebase と修復は自明な変更なので、レビューをやり直さない。レビューの指摘と Shipping の `FAIL` は、どの PR でも実装者が直す。直し方は `references/pr-repair.md` に置く。Glossary に足すのは主要なドメインモデルの用語だけにする。機能ごとに用語を足すと、増え続けて読まれなくなるため。オーナーに聞くのは、要件に決まっていない所があるとき、同じ要件が 2 回落ちたとき、blast radius が `high` のときだけ。判定の基準は blast-radius skill だけに書き、PR 本文の Blast Radius の節と Shipping の両方がそれを使う。PR の判定は書いた agent の自己申告なので、Shipping でも確かめた agent が判定し、違えば PR にコメントする。使うのは GitHub だけなので、原本の Origin と forge の選び方は持たない
