# tick の修正対応 — author session 向け

script の dispatch が送った該当 PR だけを調べる。レビュー指摘の妥当性を
判断して thread に返答し、競合・依存更新の CI 失敗は以下の範囲で調査・修正する。
merge は author session で発行せず、修正後の次 tick で script に返す。

## 共通手順

- PR の head・base・状態を取得する。OPEN でなければ作業しない。
- 書き込み開始前に Orca の `worktree ps`・`terminal list --worktree <id>` と
  `git --no-optional-locks status --porcelain --untracked-files=all` を確認する。
  占有とみなすのは**対象 worktree の** terminal のうち、(a) `agentIdentity` を持つ
  もの（idle でも、別 cwd から動く subagent の書き込みを status からは見分けられない）、
  (b) 接続中/接続不明・working のもの、(c) 既存の dirty、のいずれか。
  `agentIdentity` の無い shell は、`terminal list` の `preview` に agent の作業中表示が
  無くシェル prompt に戻っていることと、dirty が無いことを確認できれば占有に数えない —
  数えると workspace に常設 shell が残っているだけで修復が原理的に止まる。判断と確認方法は
  PR コメントか jsonl note に残し、確認できなければ停止する。
  [dispatch の作業中ガード](../SKILL.md#dispatch-の作業中ガード) は外部からの観測で
  次 tick に回収できるため shell も占有扱いのまま — こちらは送信済みの dispatch を
  消費した後で、停止しても回収する tick が無い。
  自分の作業開始後の dirty と開始前からの変更を混同しない。
- script の [dispatch の作業中ガード](../SKILL.md#dispatch-の作業中ガード) を迂回して再送・別 worktree
  での同一 branch 修復を始めない。repo 固有の heavy.lock 等の作業ロックも尊重する。
  repo の AGENTS.md と delegate skill の設定に従う。
- push・コメント直前に state と head を再取得する。OPEN でなくなった、
  または他の session が head を更新した場合は push せず再確認する。
  通常 push を使い、他の変更を上書きする force push はしない。
- レビューの thread には、nit を含めてすべて返答する（直した・見送る理由）。返答の無い
  thread は未解消として merge を止める。直した thread は返答して自分で resolve する。見送るとき、
  mu の nit は「対応しない」と書けば自分で resolve してよい。mu の must・should と CodeRabbit 等の
  bot の thread を見送るときは自分で resolve せず、mu の再レビューを待つ（mu が返答を見て resolve するか、認めない理由を再レビューの本文に書く）。
  人が始めた thread はその人が resolve する。dispatch の文面に mu の最新のレビューが付いていれば、
  認めないとされた thread から対応する。
- 再レビューの依頼は書かない（修正後の push・返答は、見回りの次の tick が `review` action として拾う）。
- 変更は必要な最小限にする。ローカル検証の結果と未確認事項を区別して
  PR に原因・変更・理由を書く。ローカル green を hosted CI green としない。
- 判断や人間の対応が必要なら、修正せず PR に理由を書く。重複 PR の
  比較・統合・close、全 open PR の横断レビューはこの手順に含めない。

## 機械的な競合解消

1. `mergeable` を取り直す。bot の自動 rebase 等で解消済みなら何もしない。
2. **その PR の base** を取り込む。stacked PR の base は親ブランチであり、
   main 固定にしない。stack は親から処理する。
3. 位置ずれや同じ変更の重なりなど、意図を選ばずに解消できるものだけを
   修正する。production コードもこの条件なら対象。lockfile・生成物は
   repo の正規コマンドで再生成する — 片側の版を採ると、片側にしか無い
   文字・項目が静かに欠落する（フォントサブセット・codegen の出力も同様）。
   再生成後は生成物の検証コマンド（`*:check` 等）も通す。競合の一方が upstream 管理 skill の
   改変を含む場合は「原本へ戻す」で閉じず、ローカル差分が
   `.agents/skillctrl/intents/<name>.md` の意図でカバーされているかで
   分岐する — 意図内ならローカル側を保持して機械的解消、意図に無い
   upstream の欠陥なら upstream へ修正を返す、曖昧なら item 4 の hold。
   原本は root の `skills-lock.json`（alias/merge は `.agents/skillctrl/upstreams.json`）
   の `sourceUrl` + `skillPath` から git で照合できる。skill の tree を変えたら `skillctrl record <name>` で
   hash を再記録する（放置すると `Skill lock status` CI が fail する）。
4. 両側が同じ箇所を違う意図で変え、残す側で挙動・主張が変わる場合は
   hold。片側の変更・情報を捨てて通さない。ページの統合が必要な競合も hold。
   hold のコメントには (a) 機械的解消可能と判定した file と根拠（対象 PR の
   base に同等内容が landing 済みかの確認方法）、(b) 要判断 file ごとの消失
   リスクと移設先候補、(c) 解消後に残る差分の見通しと close の可否、を書く
   — 作者が判断材料を集め直さなくて済む形にする。
5. `git diff <base>...HEAD` を読み、想定外の差分がないことを確認する。
   repo の必要な検証を実行して push し、解消内容をコメントする。
6. この回は merge せず、次 tick の CI・レビュー・path 分類の再検証に返す。

## 依存更新に伴う CI 修正

対象は bot が依存 manifest・lockfile だけを更新した PR の失敗。
失敗ログを取得し、依存更新による機械的な追従で直せるか切り分ける。
pending・check 未起動を失敗と決めつけず、待たずに次 tick に返す。

### cooldown

セキュリティ修正（Dependabot の security update、または GitHub の advisory に対応する
修正版への更新）の PR が `blocked by minimum-release-age` 等の cooldown で落ちている場合に限り、
routine は severity に関わらず、修正を含む最も古い版だけを exact pin のまま cooldown の
例外に入れ、ユーザーに待つかどうかを確認せず通常の修正・検証へ進めてよい。
例外は修正版の公開から repo の cooldown 期間が過ぎたら外す。例外を入れたときは
公開時刻 + cooldown 期間で解除できる日時を計算し、PR 本文に書く。
例外の指定方法は各 repo の設定に従う。修正後も通常の CI・レビュー・merge gate を満たすこと。

それ以外の通常の version update は時間以外で解消しない。rerun、cooldown の解除・除外、
version の変更をしない。registry 等の publish 時刻 + repo の cooldown 期間で
解除日時を計算し、PR 本文に記載して返す。

### frozen lockfile

`lockfile had changes, but lockfile is frozen` は、workspace の manifest
bump に共有 lockfile が追従していない可能性がある。repo のルートで
通常の install（例: `bun install`）を実行し、lockfile を再生成する。
CI の frozen install を含む同じコマンドで検証する。CI 自体の frozen
設定や supply chain 対策を緩めて通さない。

### 依存ペアの不整合

`react` だけ上がって `react-dom` が追従しない bump では lockfile の版が割れ、
`Incompatible React versions` が import 時に投げられる。`react` と `react-dom`
は lockfile で同じ版に揃え（`@types/*` は peer が React major に合う版でよい）、
遅れている側を更新して lockfile を再生成する。この揃え直しは
`### version への追従` 手順 3「依存 version を変えない」の例外。

### version への追従

許可するのは型・シグネチャへの annotation の追従、rename された export
の参照修正、削除された API の同等な後継への置換。振る舞いの選択、
新機能への移行、bump 前から赤い既存不具合の修正は対象外。

1. PR の head で CI と同じコマンドを実行して再現する。
2. エラーに出た依存名を原因と決めず、疑わしい依存を一つずつ一時的に
   元へ戻して切り分ける。bump 前から赤いならその根拠を書いて hold。
3. 最小限の追従だけを修正する。依存 version を変えない（`### 依存ペアの
   不整合` で react / react-dom を揃える場合はこの限りでない）。キャストや
   検証の無効化でエラーを隠さない。切り分け用変更は戻す。
4. CI と同じ typecheck / test / build をローカルで通して push。
   grouped PR は全依存の追従を検証する。
5. 原因・変更・検証結果を PR にコメントし、次 tick に返す。hosted CI
   green になっても merge の条件を緩めず script の判定に従う。

課金・利用上限・外部サービス障害等の根拠があれば、人間対応の理由を
PR に書いて hold。失敗ログだけで根拠なく billing と断定しない。`log not found`
を未開始の根拠にするのは、対象 job が `skipped`・`completed` でない（別 job の失敗で
skip されていない）ことを確かめた後だけ。停止理由は check-run annotation か
API 応答・status page で裏付け、無ければ理由を未取得として書く
（切り分けは下の「job が開始していないとき」）。

### repo 外・共有インフラの失敗

同じ repo の複数 PR で、同時刻に同じ check だけが落ち、PR 側に共通の差分が
無いなら、repo の build 基盤・token・外部サービスを先に疑う。修正 commit を
積む前に次を揃える:

- 失敗した build の所要時間（数秒で終わっていれば build 自体が走っていない）と
  `cf builds logs get` の行数（0 行は step 未実行の傍証。`skipped` と混同しない）
- 同時刻に同じ check で落ちた他 PR の一覧 — 2 本目以降の調査を繰り返さないため、
  hold コメントにも必ず載せる
- 直近で同じ check が成功した日時と head
- Cloudflare Workers Builds なら `cf builds workers get` の build token・
  GitHub App 連携（参照 ID・作成日）— どちらも repo の workflow では変えられない

build command 未実行・同時刻の複数 PR で同じ check だけが失敗、が揃うなら
repo の差分が原因ではない。同一 head をローカルで build して無関係を示し、
修正 commit を積まずに hold と人間の対応（token 更新・App 再連携）を PR に書く。

### preview deploy のみ失敗（beta snapshot の env rename）

`@cloudflare/vite-plugin` 等の beta snapshot bump で、preview build の判定 env 名が
変わりうる（例: `CLOUDFLARE_VITE_PREVIEW_BUILD` → `CLOUDFLARE_PREVIEW_BUILD`）。
症状は build・test が green で deploy のみ失敗し、ログに
`Build Output was not created by a Preview build.` が出る。`.cloudflare/output/v0/config.json`
の `buildContext.isPreview` を新旧 env で比較すると再現できる。修正は Cloudflare
ダッシュボード（repo 外・共有インフラ）での env 設定変更になり、`cf builds workers get`
は 404 を返して Workers Builds の deploy command を CLI からは直せない。repo 内で
完結しないので、原因・再現・選択肢（新旧両 env の併記、`--prebuilt` を外す経路など）を
PR にコメントして push せず hold にする。

### job が開始していないとき

赤い check を更新由来の失敗と読み違えないための切り分け。

- **job が開始していない**: run が failure でも、対象 job に step が無く
  （`gh run view <run> --json jobs` の `steps=[]`）、`gh run view <run> --log-failed` は
  `log not found` を返す。ただし **`skipped`・`completed` を未開始として扱わない** —
  別 job の失敗で skip されただけのことがある。対象 job の `status`/`conclusion` と
  対応する check-run を確かめてから未開始と判定する。ログが無いこと自体は失敗の根拠にしない。
  停止理由は check-run の annotation から取る。対象 job の check-run は
  `gh run view <run> --attempt <N> --json jobs` の対象 job の `databaseId` で直接引ける
  （Actions の job id は check-run の id と同じ値）。

  ```bash
  gh api "repos/<owner>/<repo>/check-runs/<databaseId>/annotations"
  ```

  re-run した run は `--attempt` で対象 attempt を取り直す。`jobs[].name` は表示名
  （matrix は `test (ubuntu-latest)` 形）で job キーと一致しない。job の `databaseId` を
  特定できないときだけ `commits/<sha>/check-runs?per_page=100` を 1 ページで引く —
  この endpoint の応答は object なので `--paginate` の連結が壊れる。同じ SHA には
  同名の check-run が複数残りうる（re-run の旧 attempt・app 違い）ので、複数候補が
  残ったら「一意に決まらない（未取得）」と書く。
  対象 check-run が見つからない（未取得）・403（権限不足）・annotation が 0 件は区別して書き、
  どれも「annotation が無い」と同一視しない。
  annotation・API 応答・status page・billing の実測のいずれにも理由が無ければ「原因未取得」と書き、原因を断定しない
  （`SKILL.md` の report 規約と同じ水準）。
  billing の実測: private repo で Actions minutes が使えないと workflow 自体が走らず、run も error も残らない。
  run が無いときもこの確認を経てから「原因未取得」と書く。
  - Actions タブの billing warning か、`gh api users/<owner>/settings/billing/usage`（org は `organizations/<org>/settings/billing/usage`）で見る
  - usage は消費量で、止まった根拠ではない。budget の上限到達か明示的な billing error があって初めて billing を原因とする
  - billing API の 403・404 は権限不足（user scope・org admin が要る）で、「billing に理由が無い」とは扱わない
