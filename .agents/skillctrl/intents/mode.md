# mode の適応意図

pstack の poteto-mode を `mode` の名前で取り込み、コード作業の入口にする。原本の Non-negotiables・Principles・playbook の骨格は保つ。

- 自動起動する。入口なので `disable-model-invocation` は付けない（自動起動は mode と typescript-best-practices だけ）
- Cursor 固有の前提を外す。`poteto-agent`・`/setup-pstack`・model の slug 表・Fable/Gemini の扱い・`cursor-team-kit` の deslop/control-ui を参照しない。subagent は親と同じ model で、`model` を渡さない。core から local の delegate を参照しない
- pstack で取り込まなかった skill（arena・swarm・show-me-your-work・why・how・bro・principle-guard-the-context-window など）を参照しない。arena は代替の手順を足さず、指定を消すだけにする。N 体並べる手順は入れない
- 文章は unslop-writing、UI の確認は e2e skill
- playbook から authoring-a-skill・worktree-cleanup（と worktree-audit.sh）・session-pickup を外す。環境ごとの手順はこの repo の他 skill が持つ
- Feature は、合意した要件を受け取って、設計からリリースまでを 1 つの agent が持つ。何を作るかは Requirements で決め終わっているので、コードの設計・データモデル・API は agent が決め、人の合意を待つ手順を持たない。要件に、利用者が気付くことで決まっていない点が見つかった時だけ、Issue を `draft` に戻して Requirements で決める。テストは E2E・API・unit の順で選ぶ
- 原本の Prototype playbook と、Non-negotiables の「走らせれば決まる分岐は prototype で決める」の行は持たない。見た目・流れ・手触りの案は Requirements playbook から proto で比べる。multi-phase-plan・Principles の Exhaust the Design Space も prototype を前提にしない書き方にする
- review-triage は bot と人間の両方のレビューコメントを同じ基準で裁く（原本の bugbot-triage を一般化）
- PR は ready で開き、pr-auto-merge の対象にしてよい
- watch-pr の bootstrap は原本どおり frozen な bun.lock を使う。dev 依存は `latest` ではなく lock が解決した版を exact で書く（repo の exact ピンの規約）
- playbook から watcher を指す path は `../scripts/watch-pr/watch-pr` と playbook からの相対で書く
- wwwyo 独自の Review playbook（`playbooks/review.md`）を持つ。PR を head の内容で判定する側の手順で、受けたレビューを捌く review-triage とは逆向き。観点は Principles の leaf と blast-radius に結び付け、wwwyo の must（平文の秘密・`*.local.*` の commit・依存の範囲指定）を持つ。投稿の仕方と approve の条件は呼び出し側（Orca の Auto Approve bot の pr-review など）に残す。Non-negotiables と playbook 一覧、description に Review を足す
- Review playbook で書くレビューは、Non-negotiables の「返答で原則を名指しする」の例外にする（指摘は結果の重さで書く）
- 自動で読まれる skill を減らすため、command only にした skill へ playbook から相対 path のリンクで辿る。Feature からは proto・domain-modeling・agent-friendly-cli・ui-sdk・create-verification-skill へ
- UI の見た目・動き・3D・画像音声動画も mode の入口で拾う。playbook は作る（Feature・3D）・整える（Polish・Motion・Refactoring・Perf issue）・直す・確かめる・出す・長く回す・素材（Media）に分けて並べる。Review は UI の変更も同じ playbook で見る
- Opening a PR を終えたら Babysit を `drive` で続けて起動する（原本の「Opening a PR does not start a babysit.」を置き換える）。ユーザーが別のモードや不要と言ったらそれに従う。stack は下段から babysit し、下段の修正で上段の base が古くなったら PR を開いた側が restack する（Babysit は rebase しないため）。Autopilot-full・Autopilot-stack は owner がすでに babysit を回すので二重に起動しない。babysit はマージしないので、マージは pr-auto-merge かユーザーに残る
- stack は GitHub の stack 拡張を使わず、親 PR の branch から切って `--base` で開き、restack は `git rebase --onto` と `--force-with-lease` で行う（stack 拡張の skill を削除）。stack を扱う playbook（Shipping・Babysit・Autopilot-stack）と watch-pr の stack 監視は原本どおり残す
- pr-review skill の観点のうち 2 つを Review playbook の repository rules に取り込む。ログ・エラーメッセージへの header・token・cookie・request body の書き出しを must、見慣れない publisher の依存や install script を足す依存を should にする
- Review playbook の repository rules で読むのは AGENTS.md と CLAUDE.md だけにする（判断の理由は commit と PR から辿る）
- 設計だけを頼まれたら、設計は document の Design Doc の形式で Artifact に出す。形式は document へのリンクで渡し、mode に書き写さない。図と TS 風の擬似コードも同じ 1 つの Artifact に入れる
- 本人に見せる設計・計画（PRD・Design Doc・ドメインモデル・multi-PR plan）は、見せる前に新しい subagent にレビューさせ、妥当な指摘を直してから見せる。Non-negotiables に置き、Multi-phase plan からそこを指す
- skill にテストを持たせない。原本の watch-pr のテスト（`*.test.ts`・`fakes.test-helper.ts`・`types.compile.ts`）と package.json の test script は外す
- Feature は `ready` の Issue から始め、コードを書く前に `in progress` に替える。同じ機能を 2 つの agent が作らないようにするため。同時に進めるのは 3 件までにし、残りは優先度の順に待つ。オーナーが直接頼んだ小さな変更は、頼んだことを合意とみなす。最後の PR を merge したら Issue を閉じ、home repo の proto からその機能のフォルダを消す。リリースした後の要件の正本は、アプリの repo の feature map 1 つにする。古い試作が残ると、どちらが今の要件か分からなくなるため。feature map は、実装と同じ PR で直す
- review thread は直した実装側が返信して resolve する（review-triage の fix・dismiss）。実装側が閉じていなければ、レビュアーが Review の再レビューで直ったことを確かめて resolve する。再レビューは前回の指摘を resolve 済みも含めてすべて head で確かめ、直っていなければ指摘し直す。誰が閉じたかではなく、レビュアーが直ったかを確かめることで指摘の取りこぼしを防ぐため
- Feature は、1 つの機能を 1 つの agent が最初から最後まで実装する。実装を subagent に分ける手順も、分担を先に書く手順も持たない。今のモデルは並列化と委譲の要否を必要なときに自分で判断するので、手順に書くと、分ける必要の無い作業まで分けて手数が増える。読み取り専用の playbook（Investigation・Runtime forensics・Trace forensics）の checkpoint 行も持たない
- Eval の transcript は、実行中の harness がこの workspace のために残す場所から読む。原本の `agent-transcripts/` は Cursor の system prompt が渡す path で、Claude Code では渡されない
- UI の合意は proto に集める。画面・流れ・案を `design/screens/` に持ち、合意した画面を実装とレビューが従うものにする。token の正本は `design/tokens/*.css`、方向と理由は `design/README.md` で、repo root の design.md は持たない。proto とアプリが同じ CSS を読むので、合意した見た目と実物の値がずれない
- 要件定義は Requirements playbook に置く。何を作るかと手触りは人が決め、コードの設計は agent が持つので、合意を要件の段階の 1 回に集める。要件・画面・流れを proto で 1 つにまとめ、オーナーが直接見る。曖昧な依頼は、案を作る前に grilling で詰める。何を作るかの判断に人の時間を使うため。用語は AGENTS.md の Glossary を参照するだけにし、新しい用語は feature map を作る時に反映する。状態は home repo の Issue のラベルで持つ。Issue は合意の後に作り、`ready` は実装を始めてよい印にする。未決の点が残っている時と、合意した要件を変えている間は `draft` にし、決まっていない要件や古い要件で実装が始まらないようにする。合意した内容は、画面の有無によらず全部 home repo の `design/` に入れて PR にする。Issue は path・状態・優先度だけを持ち、PR と紐付ける。状態は Issue だけが持ち、要件の文書には書かない。両方に書くと、片方の更新が漏れる。要件を決めた機能の優先度は `high` にする。オーナーが時間を使って決めた機能を先に作るため。`medium` と `low` は、要件を決めずに作った Issue に使う。オーナーに見せる前に、agent が全部の画面を画像で見る。`diagnostics` は操作と要件のずれを見つけるが、見た目の崩れは見つけないため。要件を 2 か所に書くと食い違い、PR と紐付けておけば、合意した時の版をたどれる。参照する skill（grilling・document・proto・unslop）に書いてあることは playbook に写さず、いつ使うかと、この流れだけの決まりを書く。写すと、片方を直した時に食い違う
- playbook には、Non-negotiables や他の skill の規則をその playbook だけ外す文を書かない。食い違う時は元の規則を直す。外す文があると、どちらに従うかを読む agent が毎回判断することになる
- Feature の実装から、project が `@ui-sdk/*` を使う時に ui-sdk へ辿る。ui-sdk は command only で、名前を書いても起動できないため
