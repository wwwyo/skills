# mode の適応意図

pstack の poteto-mode を `mode` の名前で取り込み、コード作業の入口にする。原本の Non-negotiables・Principles・playbook の骨格は保つ。

- 自動起動する。入口なので `disable-model-invocation` は付けない（自動起動は mode と typescript-best-practices だけ）
- Cursor 固有の前提を外す。`poteto-agent`・`/setup-pstack`・model の slug 表・Fable/Gemini の扱い・`cursor-team-kit` の deslop/control-ui を参照しない。subagent は親と同じ model で、`model` を渡さない。core から local の delegate を参照しない
- pstack で取り込まなかった skill（arena・swarm・show-me-your-work・why・how・bro・principle-guard-the-context-window など）を参照しない。arena は代替の手順を足さず、指定を消すだけにする。N 体並べる手順は入れない
- 文章は unslop-writing、UI の確認は e2e skill
- playbook から authoring-a-skill・worktree-cleanup（と worktree-audit.sh）・session-pickup を外す。環境ごとの手順はこの repo の他 skill が持つ
- feature playbook は機能設計も担う。不明確な依頼は grill-with-docs、要件は document の PRD で詰めてから architect へ進む。設計だけ頼まれたら architect で止める。PRD を実装するときは status を更新する。テストは E2E・API・unit の順で選ぶ
- 原本の Prototype playbook と、Non-negotiables の「走らせれば決まる分岐は prototype で決める」の行は持たない。試作で決める手順（見た目・動き・挙動の案を使い捨てで作って比べる）は Feature の UI の段階から辿る references/ui-prototype.md に置く。feature・multi-phase-plan・Principles の Exhaust the Design Space も prototype を前提にしない書き方にする
- review-triage は bot と人間の両方のレビューコメントを同じ基準で裁く（原本の bugbot-triage を一般化）
- PR は ready で開き、pr-auto-merge の対象にしてよい
- watch-pr の bootstrap は原本どおり frozen な bun.lock を使う。dev 依存は `latest` ではなく lock が解決した版を exact で書く（repo の exact ピンの規約）
- playbook から watcher を指す path は `../scripts/watch-pr/watch-pr` と playbook からの相対で書く
- wwwyo 独自の Review playbook（`playbooks/review.md`）を持つ。PR を head の内容で判定する側の手順で、受けたレビューを捌く review-triage とは逆向き。観点は Principles の leaf と blast-radius に結び付け、wwwyo の must（平文の秘密・`*.local.*` の commit・依存の範囲指定）を持つ。投稿の仕方と approve の条件は呼び出し側（Orca の Auto Approve bot の pr-review など）に残す。Non-negotiables と playbook 一覧、description に Review を足す
- Review playbook で書くレビューは、Non-negotiables の「返答で原則を名指しする」の例外にする（指摘は結果の重さで書く）
- 自動で読まれる skill を減らすため、command only にした skill へ playbook から辿る。Feature の step 3 から domain-modeling・database-design・agent-friendly-cli へ
- UI の見た目・動き・3D・画像音声動画も mode の入口で拾う。playbook は作る（Feature・3D）・整える（Polish・Motion・Refactoring・Perf issue）・直す・確かめる・出す・長く回す・素材（Media）に分けて並べる。Feature は PRD のあと、画面に触れるときだけ UI の設計（design.md・方向・案の比較・画面と流れ・状態・動き・文言）を実装の設計の前に置き、成果物は Design Doc と同じ Artifact に入れる。Review は UI の変更も同じ playbook で見る。設計が走らないまま実装に入るのを防ぐため
- Opening a PR を終えたら Babysit を `drive` で続けて起動する（原本の「Opening a PR does not start a babysit.」を置き換える）。ユーザーが別のモードや不要と言ったらそれに従う。stack は下段から babysit し、下段の修正で上段の base が古くなったら PR を開いた側が restack する（Babysit は rebase しないため）。Autopilot-full・Autopilot-stack は owner がすでに babysit を回すので二重に起動しない。babysit はマージしないので、マージは pr-auto-merge かユーザーに残る
- stack は GitHub の stack 拡張を使わず、親 PR の branch から切って `--base` で開き、restack は `git rebase --onto` と `--force-with-lease` で行う（stack 拡張の skill を削除）。stack を扱う playbook（Shipping・Babysit・Autopilot-stack）と watch-pr の stack 監視は原本どおり残す
- Lead の pr-review skill の観点のうち 2 つを Review playbook の repository rules に取り込む。ログ・エラーメッセージへの header・token・cookie・request body の書き出しを must、見慣れない publisher の依存や install script を足す依存を should にする
- Review playbook の repository rules で読むのは AGENTS.md と CLAUDE.md だけにする（判断の理由は commit と PR から辿る）
- 設計だけを頼まれたら、設計は document の Design Doc の形式で Artifact に出す。形式は document へのリンクで渡し、mode に書き写さない。図と TS 風の擬似コードも同じ 1 つの Artifact に入れる
- 本人に見せる設計・計画（PRD・Design Doc・ドメインモデル・multi-PR plan）は、見せる前に新しい subagent にレビューさせ、妥当な指摘を直してから見せる。Non-negotiables に置き、Feature の設計だけの流れと Multi-phase plan からそこを指す
- skill にテストを持たせない。原本の watch-pr のテスト（`*.test.ts`・`fakes.test-helper.ts`・`types.compile.ts`）と package.json の test script は外す
- 設計が要る作業は、Feature の step 3 の下に sub-bullet で gate を置き、依頼者に設計を Artifact（Artifact の無い harness では返答）で見せ、合意を待ってから step 4 へ進む。対象は後から変えると高くつく設計（ユーザーの見えるもの・データモデル・新しい interface）に限る。Board の task ならその thread で依頼した人に見せ、承認は人間から取る（Lead などの bot の合意は数えないので、見せる相手は who asked と書き、承認者は human と書く）。合意が来ないままなら、設計を出して待っていると伝えて止まる。bot が方針を合意しないまま実装して PR まで作るのを止めるため。Board の task を 2 段に分ける仕組みは作らず、この一文で制御する。Autonomy と Never Block on the Human より、この一文を優先し、両方の名前を一文の中に書く。Board の block・unblock の手順は team plugin 側に残し、ここに書かない
- レビュアーが立てた thread は、実装側が返信（直した commit の SHA か見送りの理由）だけを書き、resolve はレビュアーが再レビューで確かめてから行う。実装側が対応しないと返信した nit だけは実装側が resolve してよいが、repo の規則がそれもレビュアーに任せるならそちらに従う。人の thread はその人が resolve する。Babysit は review-triage を指し、規則を二重に書かない。review-triage の fix・dismiss と Babysit の返信の手順をこれに合わせる。実装側が自分で閉じると、レビュアーが直ったかを確かめないまま thread が消えるため
