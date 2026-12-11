# LLM judge — QA と Blast Radius による merge 判定

plan に `judge` action があるときは、executor session 自身がこの役割を担当する。
script は材料取得・結果登録・merge 条件の再検証を行うが、`ok` / `ng` / `repair` の
内容判断は行わない。材料取得後に以下の基準で verdict を選び、`judge-result` まで実行する。
確認しても判断できない場合は、未確認事項を理由に `ng` を登録する。

merge 候補のうち script の自動 ok 対象（bot の依存更新のみで、全更新が
minor/patch または devDependencies（major 含む）と実 manifest 差分から
確定できるもの。runtime の 0.x 台の minor・0.0.x 台の patch と peerDependencies の更新は対象外）と
常に hold の path を除く PR を判定する。PR 本文の `Blast Radius` と
`QA` を差分・CI・必要な利用箇所と照合し、リスク判定の根拠が確かかを確認する。
verdict は head SHA と判定時の本文・base・check 結果に紐付けて記録する。

```bash
# 1. 判定材料を取る（diff・files・PR 本文・head の check 群・現在 head SHA）
python3 ~/src/github.com/wwwyo/skills/plugins/local/skills/pr-auto-merge/tools/pr_triage.py judge-input \
  --repo <r> --number <n>

# 2. sha と context_hash は judge-input の値をそのまま使う
python3 ~/src/github.com/wwwyo/skills/plugins/local/skills/pr-auto-merge/tools/pr_triage.py judge-result \
  --repo <r> --number <n> --sha <sha> --context-hash <context_hash> \
  --verdict ok|ng|repair --reason "1行の理由"
```

- verdict は **head SHA と判定材料に紐付く**。本文・base・check 結果が変わっても無効で、次 tick の
  gate が再度 `judge` action を出す
- **`judge-input` の `skipped` は判定に進まない**: plan 取得後に他アクターが
  マージ・クローズすると、`judge-input` は材料を取らずに
  `{"skipped": "state is MERGED"|"state is CLOSED", "sha": ..., "url": ...}`
  を返す。verdict は登録せず、state と sha を note に残して次の action へ進む
  （merge・sweep も呼ばない）。手動 merge は定常的に起きるので、これは手順ミス
  でも Error でもない — report の Hold からは外し、Merge 節にも載せない
  （その日の routine の merge 実績ではない）。plan の一覧は `generated_at`
  直後でも実 state より数十秒遅れうるので、plan 生成直前に merge された PR も
  ここで捕まる（plan に載ったことは現在 open の証拠にしない）
- **ok を出しても merge は自分では発行しない** — judge は lane への推薦で
  あって発行権は持たない。`judge-result` の応答が `merge_ready: true` なら
  残りの hard gate が現在 head で通っているサインなので、**次 tick を
  待たず同じ実行内で `pr_triage.py merge` を呼んでよい**。`merge` が発行
  直前に hard gate を全件再検証するため、判定後に状態が変わっていれば
  blocked で弾かれる。`merge_ready: false` なら merge せず、`blocked` の
  理由を report に残す。`merge` が `merged: true` を返したら、開始時の
  `plan.sweep` が空でも直後に `pr_triage.py sweep` を呼ぶ（[tick の手順](../SKILL.md#tick-の手順executor-session)）。
  `merged: false` / `blocked`・失敗・成功未確認では merge 後の sweep を呼ばない
- ng でも PR は close しない（hold が続くだけ。判断材料を report に書く）。
  依存更新への対応が具体的に必要なら `repair` を記録し、次 tick の script dispatch に渡す。
- **file 分類を先に適用し、diff サイズを条件にしない**。`judge-input` は
  lockfile を除いた全差分を返す。大きい場合はファイル単位で読む。
- **依存・tool の lockfile は無視する**。`ignored_files` の内容・間接依存の更新・
  差分量を ng の理由にしない。manifest とそれ以外の file を見る。
  GitHub Actions の `*.lock.yml` は実行する workflow なので除外しない。
- verdict は head SHA・判定材料の `context_hash`・`policy_version` に紐付く。判定規則を変更するときは
  `tools/pr_triage.py` の `JUDGE_POLICY_VERSION` も更新する。旧 verdict は
  再利用せず、同じ head でも次 tick の plan で再判定する。head の変更時も再判定する。

mise の `[tools]` は開発用依存（devDependencies 相当）として扱う。Renovate と Dependabot に同じ規則を適用し、`mise.toml`・`.mise.toml`・`.config/mise/config.toml`・`home/dot_config/mise/config.toml` の固定 semver pin 更新だけなら、major・0.x minor・prerelease の更新を含め script が自動 ok とする。同じ dir の `mise.lock` は対応 manifest の写像として除外する。tool の追加/削除・downgrade・range/alias・installer option・`[settings]`/`[env]` 等の変更が混ざるものは judge に残す。CI・review・always-hold・merge 直前の再検証は維持する。

## skillctrl の週次 upstream 更新

lane が `skillctrl upstream refresh` として judge に回した PR は、upstream の
skill 原本を保存済み intent に合わせて取り込んだもの。本文の QA（workflow 内の
`skillctrl check` と repo テスト）は CI の結果と突き合わせる。差分は
`.agents/skillctrl/intents/<skill>.md` と照らし、intent が保ちたい振る舞い
（言語・起動条件・やらないこと）を崩していなければ `ok`。upstream の機能追加・
修正そのものは ng の理由にしない。intent に反する変更、scripts の外部送信や
認証情報の扱いの追加など判断しきれない変更があれば理由付きで `ng`。

## merge_ready が false のとき（blocked の読み方）

`ok` を登録しても `merge_ready: false` が返るのは正常経路（judge の ok は
lane への推薦で、merge の発行は script が hard gate の再検証後に行う）。
`blocked` の理由で次 tick の扱いが変わる:

- `judge ok stale: ...` — 記録済み verdict はあるが、live の head/本文/base/
  check rollup が判定時と一致しない。`judge-input` の後に CI check が
  進むと起きる。次 tick に新しい材料で再判定する
  （エラーや手順ミスではない）。head が動いたなら新しい差分を判定する。
  何が変わったか分からないときは `judge-input` 時点の `checks` と merge 直前の
  live checks を比べる — `context_hash` は checks を含むので、check の遷移だけでも
  stale になる（設計どおりで不具合ではない）。
- `no judge ok ...` — 現在 head に紐付く ok verdict が無い。judge action を
  まだ処理していないか、ng/repair が記録されている。
- `state is MERGED (...)`・`head moved: ...` — merge 直前に別のアクターが
  merge した、または head が動いた race。判定の誤りでも規約違反でもないので
  `ng` / `repair` を登録しない。MERGED を観測した PR は Hold から外して
  Merge 節にも載せず（当日の routine の merge 実績は jsonl で数える）、head が
  動いた PR は新しい head を次 tick で判定し直す。verdict 未登録のままでよい。
- `draft (author ready 待ち)` — draft は author が未完成と明示した PR で、
  plan の hold と hard gate の両方が弾く。lane は author に代わって
  ready 化しないため judge を回しても解けない — 判定せず hold にし、author の
  ready 化を待つ。

## QA と Blast Radius

PR の自己申告をそのまま採用せず、影響の深刻さ・検証状況・復旧可能性から
高 / 中 / 低が妥当か判断する。QA の結果が現在の head の影響範囲を覆っているか、
記載された根拠と実際の差分・実行結果が一致しているかを確認する。

- **高**: hold（`ng`）。検証済みでも自動 merge しない。
- **中**: 影響に対応する検証が済んでいれば `ok`。未検証や根拠不足なら hold（`ng`）。
- **低**: `ok`。QA 未実施でも、低と判断できる理由があればよい。

記載がない場合も、差分と確認できる検証結果から判断する。特に bot PR には
このセクションがないことがある。低とする根拠や、中の検証結果を確認できなければ
hold にする。テストファイルの追加や CI green だけを、影響範囲の検証完了とは扱わない。
`ok` は merge 候補への推薦であり、CI・review 等の通常の gate は script が確認する。

## CI と検証の根拠が取れないとき

赤い check や PR 本文の成功報告を、更新由来の失敗・十分な検証と読み違えないための切り分け。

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
- **build 後の step だけが落ちる**: build 自体は成功し、その後の deploy・
  post-build step だけが失敗している（例: Vercel の `STATIC_BUILD_NO_OUT_DIR`）
  なら、同時刻の別環境の deploy でも同じ code が同じ理由で落ちていないかを
  確認する。同一 code が他所でも同じ失敗なら PR 起因ではない — `nonrequired_failing`
  と突き合わせた根拠を `--reason` に書き、`ng` / `repair` にしない。失敗が
  build 内（型エラー・test）で起きているならこの扱いを適用しない
- **代替根拠**: 対象 job を実行できない場合も、公式 release / migration guide / compare との照合、
  bump した action の outputs・token の永続化・trigger/permissions の差分有無、その action の id を
  workflow が参照しているか、既存成果物の sha・代表値の一致、revert 手順で影響を判定できる。
  何を確認して何が非該当かを `--reason` に列挙する
- **検証が未了のまま判定しない**: 差分を検証する check（required でない
  refresh・統合 test を含む）がまだ実行中のときは `ok` にしない。理由の先頭に
  `未了:` を付け（`未了: refresh-check running`）、差分・根拠の不足による `ng`
  と区別する — `ng` は同じ head の判定材料が変わるまで hold に固定されるので、
  「待てば判定できる」状態を「差分が不十分」と同じ文言で残さない。
- **差分から影響範囲を確定する**: 共有コード（変換器・共通設定）を変える PR は、
  変更が「どの key / 関数に限定されたか」を列挙し、影響しないはずの側の差分が
  指紋・整形のみであることを機械走査する。独立な集計値（合計・件数）は base と
  head の両方で突き合わせる。PR 本文の成功報告（「different 0」「PASS n」）は、
  この突き合わせが取れてはじめて根拠になる
- **CI が実行しない検証**: 既存 CI が該当 test を回さない repo では、judge-input の
  head を executor の作業 worktree ではなく一時 worktree に checkout して
  install + test を回し、実行したコマンドと結果を `--reason` / note に残す
  （作業 worktree を汚すと他の action を壊す）。実行しないときはその旨と採った
  代替根拠を `--reason` に書く
- **該当 suite が repo に無い**: repo の `AGENTS.md` が「画面挙動は local e2e」等と
  定めていても、その suite が repo に無い・CI で回らないなら executor は代替実行
  できない。走査して suite の不在を確認した事実と、採った代替根拠（型検査・
  差分の内部整合・preview の状態）を note に分けて書き、画面挙動が影響範囲に
  入るなら `ng`（人手確認待ち）にする。同じ head・同じ材料なら再判定しても
  結論は変わらない旨も note に残す
- **依存 bump を CI 無しで確かめる**: CI に該当 test が無い repo の runtime 依存更新は、
  consumer 側の実行 entry を旧新の依存でそれぞれ回して出力を比べる。
  `/tmp/<name>-<旧 version>`・`/tmp/<name>-<新 version>` に entry と各バージョンの
  manifest を置き、手元にある fixture・データを指して新規ダウンロードを発生させない。
  出力は数値・時刻などの該当列だけを diff する。Python なら PyPI の wheel を展開し、
  追加・変更された module を列挙して公開 API と必須依存の差分の有無、GPU/CPU 経路の
  どちらが変わったかを確認する — manifest の 1 行差分だけでは互換性の根拠にならない
- **画像・OGP の差分**: diff から実ファイルを取り出して開き、解像度・byte 数・描画内容を確認する。
  `gh` の raw 取得が差分の base64 を返して失敗する経路では、head の commit から取り出すか、
  diff の hunk の base64 を復元する
- **docs・参照整合の差分**: 削除 file・README・設計文書を含む差分は、head を
  `/tmp` に shallow clone（`git clone --depth 1`）するか `git archive` で取り出し、
  実 tree を走査する。削除した file への参照が 0 件、文書が指す path の実在、
  文書中の定数・model 名・channel 名と code の一致を確認し、結果を `--reason` に
  書く。install が要る test は既存 `node_modules` を symlink して回せるが、
  lockfile が動く PR では前提が崩れるので使わない。差分の外にある環境状態
  （connector の接続有無など）は repo から検証できないので、未確認と明記して
  merge 可否から切り離す（差分の影響範囲が未検証な場合とは区別する）
- **本文の成功報告を根拠にしたとき**: build・再生など実行可能な検証を再実行せず PR 本文の報告を
  根拠にしたら、再実行していない事実と代替根拠を `--reason` に明記する。本文の記述と現 head の
  差分が食い違えば差分を正とし、食い違い自体も note に残す
- **CI green が互換性の証拠にならない変更**: model/provider pin・設定・認証境界の変更は、
  CI がその経路を実行していなければ green でも互換性の証拠にならない。実 endpoint・実権限での
  確認記録か、公式資料と利用箇所の照合を根拠にし、無ければ `ng`。認証境界を緩める変更
  （権限追加・allowlist 拡大）は CI で代替できず、何が新たに可能になるかを `--reason` に書く
- **再実行を省くときの代替根拠**: 同値の定数抽出・移動のように差分から等価性を示せる変更は、
  テスト再実行の代わりに値の一致を根拠にできる。何を再実行しなかったかと採った代替根拠を
  `--reason` に並べ、黙って省かない
- **記録する sha**: `judge-result`・`log --sha` に渡す sha は取得レスポンスの値をそのまま渡し、
  transcript から転記しない
- **原因が確定したときの verdict**: 課金・上限・runner 不足は PR 側の欠陥ではないので、
  その失敗だけを理由に `ng` にしないし `repair` にもしない（PR を直しても job は起動しない）。
  `ng` にするのは検証未実施・根拠不足など他の理由による。verdict は下の
  「変更内容の確認」節（`whitelist_hint` の個別基準）と QA・Blast Radius の基準で決める。
  既存の判定結果は変わらない（新たな verdict 規則を足していない）ので
  `JUDGE_POLICY_VERSION` は上げない

## 変更内容の確認

plan の action にある `whitelist_hint` で判定の軸が決まる。
以下の個別基準でも、上記の QA・Blast Radius の基準を満たしたときにだけ `ok` とする。

### `bot_dep`（bot の依存 manifest・lockfile・GitHub Actions workflow 更新のみ）

この hint が来るのは、実 manifest 差分から全更新が minor/patch・
devDependencies（major 含む）と確定できなかった PR だけ — 確定できるものは
script が judge を介さず自動 ok 済みで plan に judge action を出さない。
つまりここに来る PR は **runtime dependency の major（0.x 台の minor・
0.0.x 台の patch を含む）、peerDependencies の更新、種別を確定できない
spec（range・タグ・downgrade・依存の追加削除・mise の固定 tool pin 更新以外の非 package.json manifest）、
workflow 変更、rename を含むもの**のいずれかで、action の `reasons` に
その理由が出ている。

file 一覧が依存 manifest / lockfile / `.github/workflows/`（github-actions
ecosystem の依存置き場）に閉じることを確認し、lockfile を除いた manifest・
workflow を判定する:

- 触っているのが manifest・lockfile・`.github/workflows/` だけ（script の
  path 分類でも確認済みだが lockfile 以外の内容を自分でも見る — workflows
  以外の code・secrets が紛れていたら ng。生成物の `*.lock.yml` は常に
  hold でここには来ない）。ただし `bot_dep_repair` は後述の追従差分を含めて判定する。
- workflow の変更は manifest と同じ軸で見る — action の version bump なら
  release note・breaking・利用箇所を照合し、workflow 定義そのものの
  意味変更（トリガー・権限・手順の差し替え）が紛れていたら ng
- **action の version bump を ok にするときの確認手順**（release note を総当たり
  しないために固定）:
  1. release note / migration guide で、bump した action の outputs・後続 step への
     注入（token の永続化、cache/artifact 名 等）が変わりうる箇所を洗う
  2. その機能を使っている workflow / 後続 step が実際にどれかを workflow tree で
     突き合わせる（使っていなければ非該当）。release note の修正が特定の OS・
     platform・option・入力だけに効くなら、その条件を自 repo の job が使うかも
     同じ突き合わせで示す（例: Windows 限定の install 修正 × `runs-on:
     ubuntu-latest`・該当 env の未使用 = 非該当）。「patch だから安全」ではなく
     条件の一致で非該当を言う
  3. current head に対象 workflow/job の CI run があれば、その run URL を根拠に挙げる
     （run が無い・未実行・skip の場合はその旨を書き、それだけで ng にはしない — 下の基準どおり）
     run の trigger と実際に使った workflow revision も確認する。`pull_request_target` は
     base 側、`workflow_run` は既定 branch 側の workflow なので、緑でも PR head で
     更新した action の実行証明にはしない。既定 branch push 専用 job は未実行と明記し、
     静的な照合と revert 可能性を根拠に判定する。
  4. 非該当と判断した outputs/token のどれが非該当かと revert 可能性を `--reason` に書く
- **major という理由・release note の breaking 記述だけで ng にしない**。
  公式 release/migration guide と PR head の設定・利用箇所を照合し、runtime・peer
  dependency の条件も確認する。利用していない削除 API/option は対応不要とする。
- **公式の変更内容が実際の利用箇所に明らかに非該当なら、追加の実行検証は不要**。
  runtime・peer dependency の条件も満たし、追従不要と確認できれば、
  公式資料と PR head の利用箇所を根拠に ok とする。CI が無い・対象 workflow/job が
  未実行・skip というだけで ng にしない。例えば checkout の fork 制限が
  特定 trigger のみを対象とし、その trigger を使っていなければ制限は非該当。
  ただし head の check が fail している場合は（required 以外も対象）、その失敗が
  更新と無関係かを確認してから ok にし、根拠を reason に書く。更新由来なら
  repair、無関係か判断できなければ ng — required が無い repo では赤い check を
  止められるのはこの判定だけ。
- 実行検証は、変更が利用箇所に影響する場合や、公式仕様と設定だけでは互換性を
  判断できない場合に行う。影響する操作を覆う PR head の CI/test/build を確認し、
  既存 CI で不足する場合だけ追加検証する。required check 等の script の hard gate は維持する。
- 対応が必要なら、該当 file・利用 API・必要な追従・検証方法を reason に書いて
  `repair`。次 tick の script が author session に渡す。修正後の新 head は全差分を
  再判定し、必要な CI/test/build が成功すれば ok。互換性を確認できないものは
  残る不明点を示して ng。設計の選択が必要なら具体的な選択肢を本人に返す。
- grouped dependabot PR は manifest の直接更新を全件見る。一部だけ merge はできない
  ので、1件でも要対応なら PR ごと repair、確認不能なら PR ごと ng
- lockfile だけの PR は lockfile の内容判定を省く。影響は上記の基準で判断する。
- この経路は bot 依存更新の whitelist 枠なので、ここで厳しめに
  見る。迷ったら ng として理由を report に書く

### `bot_dep_repair`（依存更新のために修正された bot PR）

script が元の依存-only PR の `repair` 判定を記録したものだけが対象。
manifest と **追従コード・設定・test を含む全差分** を確認する。
元の機能・挙動を保つための必要な追従だけで、影響箇所の検証と current head の CI が
成功し、上記のリスク基準を満たしていれば ok とする。未修正箇所があれば再度 repair、無関係な変更・未確認の
互換性があれば ng。always-hold path・required check・未解消 review は維持する。
新しい head には旧 head の ok を流用しない。merge は script のみが発行する。

### `risk_review`（通常の変更）

通常コード・docs・tests・設定を含め、全差分の影響を上記の基準で判断する。
nits や codemod という説明も実際の差分と照合する。

### 要判定 path 一般

- **破壊的シグナル**: 不可逆マイグレーション（DROP / DELETE / カラム削
  除）、rollback の無い deploy 設定変更、prod 向けのバージョン固定解除
- **見えない側への影響**: schema 変更が読み取り側・書き込み側を壊さないか、
  tool version bump がその tool の非互換を踏まないか
- **スクロールコンテナの移動**: window 依存のスクロール（`window.scrollY`・
  `pageYOffset`・`scrollTo`・`scroll` listener）を内側の要素へ移す変更は、
  hide-on-scroll・scroll depth 計測・back-to-top・戻るボタンの副作用を無言で
  無効化する。query 側だけ置き換えた差分では参照側が残っていないか grep し、
  結果を `--reason` に書く
- **script が分類不能にしたファイル**（未知の拡張子・basename）: 中身が
  無害かどうかここで決める
- **agent の runtime 設定**: hold segment（`.agents` `.claude` `.codex` `.pi`
  `.github`）の外にも agentic 設定はある — dotfiles では
  `home/dot_codex`・`home/dot_pi`・`home/dot_claude` のような chezmoi
  source が deployed 設定の正本になる。model pin・権限・hook・sandbox・
  automation を変える差分は「誰が・どの権限で・何を自動実行するか」の
  変更として見る — 権限拡大・model の上位化・既定 reviewer/approver の
  差し替えが紛れていれば ng、単なる値の整理・追加の権限抑制なら通常の
  基準で ok

## 判定の書き方

`--reason` にリスク区分・判定の根拠・QA の充足状況を簡潔に書く
（「中: 検索結果に影響、current head の関連 E2E 成功、revert で復旧可能」等）。judge verdict は
 `pr-watch.jsonl` に省略せずイベントとして残り、report と監査の材料になる。
 参照URL・検証手順・長い根拠は `pr_triage.py log --input <JSON_FILE>` の
 `note` event へ同じ repo/pr/sha とともに記録する。別の Markdown log は作らない。

判断が付かないものは ng。**ng のコストは lane に乗らないだけ**で、
理由を report に残し、本人の判断に回す。誤 ok のコストは
気づかないまま merge されること。
