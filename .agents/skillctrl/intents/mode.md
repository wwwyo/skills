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
- UI の見た目・動き・3D・画像音声動画も mode の入口で拾う。playbook は作る（Feature・3D）・整える（Polish・Motion・Refactoring・Perf issue）・直す・確かめる・出す・長く回す・素材（Media）に分けて並べる。Feature は PRD のあと、画面に触れるときだけ UI の設計（design system・方向・案の比較・画面と流れ・状態・動き・文言）を実装の設計の前に置き、成果物は Design Doc と同じ Artifact に入れる。Review は UI の変更も同じ playbook で見る。設計が走らないまま実装に入るのを防ぐため
- Opening a PR を終えたら Babysit を `drive` で続けて起動する（原本の「Opening a PR does not start a babysit.」を置き換える）。ユーザーが別のモードや不要と言ったらそれに従う。stack は下段から babysit し、下段の修正で上段の base が古くなったら PR を開いた側が restack する（Babysit は rebase しないため）。Autopilot-full・Autopilot-stack は owner がすでに babysit を回すので二重に起動しない。babysit はマージしないので、マージは pr-auto-merge かユーザーに残る
- stack は GitHub の stack 拡張を使わず、親 PR の branch から切って `--base` で開き、restack は `git rebase --onto` と `--force-with-lease` で行う（stack 拡張の skill を削除）。stack を扱う playbook（Shipping・Babysit・Autopilot-stack）と watch-pr の stack 監視は原本どおり残す
- pr-review skill の観点のうち 2 つを Review playbook の repository rules に取り込む。ログ・エラーメッセージへの header・token・cookie・request body の書き出しを must、見慣れない publisher の依存や install script を足す依存を should にする
- Review playbook の repository rules で読むのは AGENTS.md と CLAUDE.md だけにする（判断の理由は commit と PR から辿る）
- 設計だけを頼まれたら、設計は document の Design Doc の形式で Artifact に出す。形式は document へのリンクで渡し、mode に書き写さない。図と TS 風の擬似コードも同じ 1 つの Artifact に入れる
- 本人に見せる設計・計画（PRD・Design Doc・ドメインモデル・multi-PR plan）は、見せる前に新しい subagent にレビューさせ、妥当な指摘を直してから見せる。Non-negotiables に置き、Feature の設計だけの流れと Multi-phase plan からそこを指す
- skill にテストを持たせない。原本の watch-pr のテスト（`*.test.ts`・`fakes.test-helper.ts`・`types.compile.ts`）と package.json の test script は外す
- 設計が要る作業は、Feature の step 3 の下に sub-bullet で gate を置き、依頼者に設計を Artifact（Artifact の無い harness では返答）で見せ、合意を待ってから step 4 へ進む。対象は後から変えると高くつく設計（ユーザーの見えるもの・データモデル・新しい interface）に限る。Slack の thread で来た依頼ならその thread で依頼した人に見せ、承認は人間から取る（Lead などの bot の合意は数えないので、見せる相手は who asked と書き、承認者は human と書く）。合意が来ないままなら、設計を出して待っていると伝えて止まる。bot が方針を合意しないまま実装して PR まで作るのを止めるため。依頼を 2 段に分ける仕組みは作らず、この一文で制御する。Autonomy と Never Block on the Human より、この一文を優先し、両方の名前を一文の中に書く。Slack でのやり取りの手順は team plugin 側に残し、ここに書かない
- review thread は直した実装側が返信して resolve する（review-triage の fix・dismiss）。実装側が閉じていなければ、レビュアーが Review の再レビューで直ったことを確かめて resolve する。再レビューは前回の指摘を resolve 済みも含めてすべて head で確かめ、直っていなければ指摘し直す。誰が閉じたかではなく、レビュアーが直ったかを確かめることで指摘の取りこぼしを防ぐため
- Feature の throughput checkpoint を毎回 4 項目で書かせない。作業が分かれるときだけ、先に走らせる段・独立した作業・共有する状態を書き、1 ファイルの変更では省く。実装の subagent への委譲は、独立して走らせられる大きさの塊があるときに限る。今のモデルは並列化と委譲の判断を必要なときに自分でするので、儀式としての n/a 行と常時の委譲は手数を増やすだけになる。読み取り専用の playbook（Investigation・Runtime forensics・Trace forensics）の checkpoint 行も持たない
- Eval の transcript は、実行中の harness がこの workspace のために残す場所から読む。原本の `agent-transcripts/` は Cursor の system prompt が渡す path で、Claude Code では渡されない
- UI prototype で Artifact の tool が無い agent は、手元の HTML をブラウザで開いて撮る。どのブラウザを使うかは書かない（ブラウザの選択は環境側のブラウザ skill が自分の description で拾う）
- UI は Elyx で考える。Elyx の使い方と project の構成は elyx skill と `elyx man` に任せ、mode には流れでの使いどころだけを書く。画面・component・token を repo の `design/` の Elyx project に持ち、合意した画面を実装とレビューの正本にする。見た目・layout・密度・流れの案は Elyx の canvas で比べ、案はその画面の `design/screens/*.elyx` に並べ、選ばれた案だけを残す。HTML の Artifact と script は、Elyx で試せない動き・触ったときの感じ・挙動の判断だけに使う。token の正本は `design/tokens/*.elyx`、方向と理由は `design/README.md` で、repo root の design.md は持たない。`elyx` CLI が無い環境（cloud を含む）でも HTML へ逃がさず、CLI を入れてから作業する。案を使い捨ての HTML にすると、合意した見た目が repo に残らず、実装・レビューが照らす正本が無くなるため
- 要件定義は Requirements playbook に置く。何を作るかと手触りは人が決め、コードの設計は agent が持つので、合意を要件の段階の 1 回に集める。要件・画面・流れを proto で 1 つにまとめて見せ、オーナーが直接見るので、見せる前の subagent のレビューは挟まない。状態は home repo の Issue のラベルで持ち、要件の正本は 1 か所（画面があれば proto のフォルダ、無ければ Issue）にする
