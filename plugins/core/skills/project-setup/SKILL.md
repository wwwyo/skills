---
name: project-setup
description: "新しいプロジェクトやリポジトリの作成・初期化、複数 repo を束ねる home repo の構築を依頼されたときに使う。「project setup」「プロジェクトを作って」「新しいリポジトリを作成」「home repo を作って」など。"
argument-hint: <project-name>
---
# Project Setup

新しいプロジェクトを初期化し、開発に必要な基盤ファイルを生成する。AI エージェントは Claude Code・Codex・pi を使う前提で構成する。

## 外部 OSS を fork する場合

外部 OSS の fork では、upstream へ contribute する差分に個人用の setup が混ざらないよう、**main を upstream の対応ブランチと同じ commit に保つ**。setup 用の commit は作らず、開発・contribution は main から別ブランチを切って行う。

upstream を維持するだけで自分では開発しない fork（mirror・参照用）は、このワークフロー自体を適用しない — ローカル設定さえ不要なら setup なしで終える判断も正しい。

この場合は、以下の通常ワークフローより本節を優先し、**setup は Git の差分に出ないローカル設定だけ**に限定する。

- upstream の構成・開発手順をそのまま使い、既存の tracked file を変更しない。`AGENTS.md`・`CLAUDE.md`・README・`mise.toml`・`.gitignore`・workflow の生成や上書き、依存関係・lockfile の変更は行わない。
- 個人用の設定が必要なら、既存の ignore 対象のローカル設定、`.git/info/exclude`、repo 外の設定を使う。tracked file の変更を `assume-unchanged` / `skip-worktree` で隠す方法は使わない。
- tracked file の追加・変更や commit が必要なステップはスキップし、理由を完了報告に記す。fork に新規 repo 向けの初期化・設定を一律に適用しない。
- 完了時に main と upstream の対応ブランチの commit が一致し、setup による tracked file の差分や未追跡ファイルが `git status --short` に出ていないことを確認する。作業開始前からあるユーザーの変更は保持する。

## ワークフロー

開始時に、以下の全ステップを含む todo list を作る。agent にタスク管理ツールがあればそれを使い、なければチェックリストで示す。進行に合わせて更新し、条件付きのステップは適用の有無が決まった時点で反映する。完了時に未完了項目がないか確認する。

引数 `$ARGUMENTS` をプロジェクト名として使用する。未指定ならユーザーに確認する。

決定的な手順は [tools/setup.sh](tools/setup.sh) が持つ（使い方は `--help`。新規 repo を cwd にして呼ぶので、この SKILL.md がある dir（以下 `<skill-dir>`）の `tools/setup.sh` を絶対 path で実行する）。agent はヒアリング・文書生成・commit 対象の判断を担い、script と同じ処理を手で再現しない。

### 1. リポジトリ作成

home repo の依頼なら、このステップの前にステップ 2 で種別を確定し、[home repo の手順](references/home-repo.md) の棚卸しと計画の合意を済ませる。合意前はこのステップのコマンドも実行しない。

ghq 管理下に repo を作り、`git init`・CLAUDE.md・最小の `.gitignore` まで置く。既存の dir・file は変更しない。owner の既定は `wwwyo` で、`owner/repo` 形式ならそちらを使う。以降は出力 JSON の `path` を cwd にする。

```bash
<skill-dir>/tools/setup.sh init "$ARGUMENTS"
```

CLAUDE.md は `read @AGENTS.md` の 1 行だけを持つ。起動時 index は `AGENTS.md` が正本で、CLAUDE.md はそれを読まない agent（Claude Code 等）への転送役に留め、規約を重複させない。

### 2. 技術スタック確認

以降の `mise.toml` / `.gitignore` / `AGENTS.md` を整合させるため、最初にユーザーへ技術スタックを確認する。

- 言語・ランタイム（例: Bun（JS/TS）, Go, Python, Rust）
- パッケージマネージャ（例: uv）。**JS/TS ならランタイムもパッケージマネージャも常に Bun** なので聞かない。Node.js・npm・pnpm・yarn を入れず、package の実行も `npx`・`pnpm dlx` ではなく `bun x` にする
- 主要FW・ライブラリ（任意）
- **対象オーディエンス・言語**（海外向け・英語圏も対象にするなら README・AGENTS.md などの公開向けドキュメントは英語で書く。日本国内向け・個人用途なら日本語でよい。ステップ 7・8 の生成言語をここで決める）
- **Langfuse に agent session の trace を収集するか**（yes ならステップ 4 で全 agent 分を opt-in。プロンプトと tool 入出力 = コード内容が外部 SaaS に送られるため、機密を扱う repo では no のままにする）

あわせて repo の種別を決める。依頼や repo 名から読み取れるなら聞かない。

- **product**: 1 つのプロダクトを育てる repo。以降は各ステップの既定どおり
- **playground**: API・model・ライブラリを試す PoC を複数置く repo。ステップ 7 で [playground の場合](#playground-の場合) の規約を入れる
- **home**: 他の repo への pointer・共有 doc・memory（LLM wiki）を持ち、agent session の起点にする repo。[home repo の手順](references/home-repo.md) を読み、その棚卸しと計画の合意を済ませてから以降のステップに入る。個人の home は既存の `wwwyo/me` なので、新しく作るのはチーム・org の home だけ

### 3. mise.toml 生成

ツールはすべて mise で管理する（グローバル方針）。ヒアリングしたランタイム / パッケージマネージャを渡す。script は `mise use --pin --before 7d` で、公開後 7 日以上経った最新版を exact pin する（`latest` の moving target と公開直後の版の両方を避ける）。

```bash
<skill-dir>/tools/setup.sh tools bun
```

JS/TS の repo は `bun` だけを渡す。

### 4. Langfuse telemetry opt-in（収集する場合のみ）

既存 repo の監査・修正では、`orca.yaml` の scripts・Langfuse 設定が新規 worktree へ伝播するかも完了条件に含める。既存の設定値を不具合と断定する前に意図的な設定でないか確認する（`--setup skip` の免除条件は [telemetry 手順](references/telemetry.md) が正本）。

ステップ 2 で収集を選んだ場合は、[導入手順](references/telemetry.md) を読み、3 agent の opt-in と Orca worktree への設定同期を行う。

### 5. パッケージマネージャーピン留め

グローバル方針（exact ピン留め + cooldown 7day）をパッケージマネージャ設定に反映する。JS/TS（Bun）は `bunfig.toml` に書く（uv など他の言語はそれぞれの設定ファイル）。

```toml
[install]
exact = true
minimumReleaseAge = 604800 # 7 日（秒）
```

#### 5.1. lint と format（JS/TS の場合）

format は Bun に標準で入っている `bun fmt`、lint は oxlint を既定にする（`bun lint` はまだリリースビルドに入っておらず canary にだけあるため）。ESLint・Prettier・Biome・oxfmt は入れず、それらの設定ファイル（`eslint.config.js`・`.prettierrc`・`biome.json` 等）も新しく置かない。既存 repo の監査・修正では、既存の設定を消すと今あるルールが黙って外れるので、残したまま報告に留める。

- oxlint は `bun add -d oxlint` で devDependency に入れる（`bunfig.toml` の exact pin と cooldown がそのまま効く）。`package.json` の script に `"lint": "oxlint"` を置き、`bun run lint` で回す
- 設定は既定で始める。変えるときは `bun x oxlint --init` で `.oxlintrc.json` を作って書く
- format の設定を変えるときは `bun fmt --init` で `bunfig.toml` に `[fmt]` の節を足して書き、別の設定ファイルを増やさない
- `package.json` に `fmt` という script を置くと、`bun fmt` はその script を実行する。素のコマンドを正にするため、`fmt` という script は作らない
- 確認は `bun fmt --no-script --check` と `bun run lint`。CI を置くときは `bun fmt --no-script --check` と `bun run lint --deny-warnings` を回す。既存 repo に `fmt` script が残っていても標準の formatter で確かめるため、`--no-script` を付ける
- 初回 commit の前に `bun fmt --no-script` と `bun run lint` を通しておく

### 6. .gitignore 追記

ステップ 1 が置いた最小の `.gitignore` に、ヒアリング済みスタックのエントリを追加する（例: Go なら `vendor/`、Python なら `__pycache__/` `*.pyc` `.venv/` など）。

### 7. AGENTS.md 生成

プロジェクトの概要と構造を記述する。テンプレートは `document` skill の `assets/agents-md.md`、書き方の規約は `references/agents-md.md` に従う（Story の要否判定は `document` skill の `references/story-format.md`）。ステップ 2 で確認したスタックをツリーに反映する。

コードが正で、判断の理由は PR 本文と commit message、PJ の位置づけと repo の外にも効く前提は home の wiki（個人 PJ は `wwwyo/me` の `wiki/<pj>/`、ステップ 11）に置く。重要な要件だけ `document` skill で PRD を Artifact に書く。

#### playground の場合

Story 節は省き、冒頭に「何を試す場所か」と「何が分かれば採否を決められるか」を 1〜2 文で書く。ディレクトリ構造には、PoC ごとに dir を切る規約を書く。PoC で何を確かめ、どう判断したかは PR 本文と home の wiki に残す。

```
<repo>/
└── <poc>/           PoC ごとのコード
```

repo を public にするなら、手元のデータ（他 repo の中身・個人データ）は tracked なファイルに入れず、実行時に path を env で受けて読む。そのデータを含む生成物は gitignore する。

### 8. README.md 生成

`document` skill の `assets/readme.md` と `references/readme.md` を読み、その構成と規約に従って簡潔に書く。ステップ 2 で決めた基準言語を反映し、英語基準なら日本語版の `docs/README.ja.md` と冒頭の相互リンクも作る。AI agent への導入委譲を想定する製品なら、`references/readme.md` の「AI agent に導入を任せる製品」に従って `docs/start.md` と README の導入 prompt もここで作る。

ライセンスが未確定なら License 節とバッジは下書きに留め、ステップ 10 で採用条件が決まってから仕上げる。

product・公開 PJ では**ロゴ・ワードマークを独立した完了項目**として扱う — README 規約への間接参照だけでは抜けやすい。作る場合は symbol を数案作って人間が選ぶ → wordmark を作る → 字間を調整する、の順で進める。

### 9. tech stack に合わせた skill 追加

[導入手順](references/project-skills.md) に従い、合意した技術スタックの skill を探す。ユーザーが承認したものだけを対象 repo に配置し、Claude 用の相対 symlink と取得元・commit SHA の記録を残す。

#### Elyx 初期化（UI がある場合）

UI は Elyx で考える（[mode の Elyx](../mode/references/elyx.md)）ので、UI のある product では雛形の段階で Elyx の project を置く。

- CLI を repo の mise に入れる: `<skill-dir>/tools/setup.sh tools npm:@elyx-design/cli`
- repo root に `elyx.json` を `{"files": {"include": ["design"]}}` で置き、`design/` の下に `tokens/`・`controls/`・`blocks/`・`screens/`・`flows/` を作る（空 dir は git に残らないので、各 dir の役割を 1 行で書いた `README.md` を置く）。`elyx --create` は空の dir にしか使えないので、既存の repo では使わない
- `.gitignore` に `/elyx_deps/` を足す
- 画面と token の中身はここでは作らない。最初の UI の作業で、mode の Feature から design-md と UI prototype の手順で作る
- `elyx diagnostics` が error 0 で通ることを確かめる

#### e2e 初期化（ブラウザ・モバイル UI がある場合）

[e2e skill](../e2e/SKILL.md) の導入手順（[OpenCode Go setup](../e2e/references/opencode-go.md)）に従う。`e2e init` は対話 terminal が必須で非対話 session では実行できず、`--yes` は Vercel 既定・共通 skill・MCP 登録を強制するため使わない。

[config template](../e2e/assets/e2e.config.ts) を repo root にコピーし、URL・起動コマンドを対象アプリに合わせる。依存関係は `bun add -d` で導入し、ステップ 5 の exact pin・cooldown に従う。Go など JS/TS 以外の repo でも、e2e を入れるなら Bun を mise の tool に加え（`setup.sh tools bun`）、`bunfig.toml` を置く。e2e skill の手順にある `npx`・`pnpm exec`・`pnpm dlx` は `bun x --bun` に読み替え、`test:e2e` script でも `--bun` を残す（PATH に別の Node.js があると、`--bun` 無しではそちらで動く）。`test:e2e` script と `.e2e/` の gitignore を加え、config・テストの雛形を初回 commit に含める。

### 10. GitHub リポジトリ作成

ユーザーに public / private を確認してから実行する。**public を選んだ場合は LICENSE を入れるかも確認する**（入れるなら license の種類も。迷ったら MIT。private なら不要）。入れる場合は初回 commit 前に生成する（`gh repo create --license` は `--source`/`--push` と併用できないため）。key 一覧は `gh api licenses --jq '.[].key'`。script は年と著作者の placeholder を埋め、残った placeholder を `placeholders_remaining` で返す。空でなければ手で埋める。

```bash
<skill-dir>/tools/setup.sh license mit
```

初回 commit 前に、確定したライセンスと生成した `LICENSE` に合わせて `README.md` と、あれば `docs/README.ja.md` の License 節・バッジを更新する。ライセンスを採用しない場合は節とバッジを省き、両版のリンクと未置換のプレースホルダーが残っていないことも確認する。

`git status --short` で生成物を確認し、setup で作ったファイルを path 指定で stage して `init: project setup` で commit する。その後 publish で GitHub repo 作成・push・head branch の自動削除・visibility に応じたセキュリティ設定（public は vulnerability-reporting・secret-scanning・dependabot・code-scanning、private は dependabot）を行う。`gh-secure` はグローバル導入済みを前提とする（[導入手順](https://github.com/wwwyo/dotfiles#github-cli-拡張)）。

```bash
<skill-dir>/tools/setup.sh publish --visibility public --owner <owner>
mise exec -- gh secure status --repo <owner>/<repo>
```

#### 10.1. Dependabot の定期更新（public の場合のみ）

`.github/dependabot.yml`（`version: 2`）を生成する。実際の manifest・lock file に合わせて `updates` の ecosystem・directory を選び、各対象に `schedule.interval: weekly` と `cooldown.default-days: 7` を設定する。GitHub Actions を使う場合は `github-actions`（`directory: "/"`）を加える。[対応する設定値](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference#package-ecosystem) を参照する。

各 `updates` 対象に `groups` を置き、version update をまとめる。group の分け方は `dependency-type` に対応する ecosystem かどうかで変わる。

- 対応する ecosystem（npm・uv・pip・bundler・composer・mix・maven）は2つの group を置く。`development` は `dependency-type: development` だけを付けて major も含める。`production` は `dependency-type: production` と `update-types: [minor, patch]` を付け、production の major は破壊的変更を個別に見るため package ごとの PR のままにする。uv では `[dependency-groups]` と `[build-system] requires` が development、`[project] dependencies` と `optional-dependencies` が production になる
- bun・cargo・github-actions など対応しない ecosystem は、`dependency-type` を付けず `update-types: [minor, patch]` だけの group を1つ置く。major は dev 依存も含めて package ごとの PR になる。`dependency-type` を付けると、Dependabot は実行のたびに「未対応なので無視する」と警告する（dependabot-core の `DependencyGroupEngine::PACKAGE_MANAGERS_SUPPORTING_DEPENDENCY_TYPE`）。今の実装は警告しつつ照合に使っているが、警告どおり無視される変更が入れば group が黙って変わるので、警告の内容に合わせる

security update は group の対象外とし、`applies-to` は既定値が `version-updates` なので書かない（[groups の仕様](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference#groups)）。uv と bun の例:

```yaml
version: 2
updates:
  - package-ecosystem: uv
    directory: "/"
    schedule:
      interval: weekly
    cooldown:
      default-days: 7
    groups:
      development:
        dependency-type: development
      production:
        dependency-type: production
        update-types: [minor, patch]
  - package-ecosystem: bun
    directory: "/"
    schedule:
      interval: weekly
    cooldown:
      default-days: 7
    groups:
      minor-and-patch:
        update-types: [minor, patch]
```

`update-types` は（cargo を除き）`x.y.z` の数字だけで判定するので、`2.0.0-rc.7` から `2.0.0-rc.10` や `2.0.0` のように数字の変わらない prerelease の更新はどれにも当たらず個別 PR になる。`update-types` を付けない `development` では漏れず、それ以外の group では rc を使う package だけが個別 PR で残る。

package ごとに PR を分けると、同じ lockfile の更新が merge のたびにずれて rebase 待ちになり、版を揃える必要のある `ai` と `@ai-sdk/*` 等が別 PR では型検査を通らないこともある。まとめることで、version update の open PR 上限（既定で ecosystem ごとに5件）に詰まって他の更新が出ない状況も減らす。

生成した設定をデフォルトブランチへ commit・push する。更新対象の manifest・workflow がまだなければ、初回追加時に `dependabot.yml` を作成・追記するようステップ 12 の handoff に含める。

JS/TS（`bun.lock` を commit する）の場合は、Dependabot が lockfile 未追従の PR を作ったときに自動修復する workflow も生成する。背景・`pull_request` で動かす理由・雛形は [references/dependabot-lockfile.md](references/dependabot-lockfile.md) に従う。

#### 10.2. review thread の ruleset（public の場合のみ）

public の repo は、未解消の review thread があると merge できない ruleset を付ける。宣言は dotfiles の `.agents/github/rulesets.toml` にあり、dotfiles の worktree で `python3 .agents/github/tools/sync_rulesets.py add <owner>/<repo>` と `apply <owner>/<repo>` を実行して、宣言の変更を dotfiles の PR にする（[rulesets.toml](https://github.com/wwwyo/dotfiles/blob/main/.agents/github/rulesets.toml)）。この rule は default branch への直接 push も止めるので、10.1 の push を済ませてから付ける。private は GitHub Free で ruleset が使えないので付けず、script も private を拒む。

#### 10.3. home への登録

この repo を扱うチームの home があれば、owner や継続性に関わらず、その home の「他 repo」節に pointer を 1 行足す（[home repo](references/home-repo.md#新しい-pj-を立てたとき)）。個人 PJ は `wwwyo/me` が home で、ステップ 11 で足す。

### 11. wiki に PJ domain を作成（継続して育てる PJ の場合のみ）

立ち上げた PJ は `wwwyo/me` の wiki に記憶を持たせる。**setup の必須完了項目**として抜けずに実施し、失敗したまま終わらせない。規約の SSOT は `~/src/github.com/wwwyo/me/wiki/AGENTS.md`（「PJ ページのメンテナンス規約」「プロジェクト記憶も wiki で管理する」の項）。これは PJ の台帳としての位置づけの同期にあたる。単発 task・playground 内の使い捨て PoC は PJ ではないので作らない — playground repo 自体を継続運用するなら repo 単位で 1 domain を作る。**対象は個人 PJ のみ** — ステップ 1 で確定した owner が `wwwyo` 以外（仕事の org repo 等）ならこの手順は対象外。

- `~/src/github.com/wwwyo/me/wiki/<pj>/` に dir + `index.md` + hub ページ `<pj>.md` を作る。OKF frontmatter は **hub ページだけ**に付ける（`tags` 先頭は PJ domain 名。`index.md` は予約 meta で frontmatter を持たず、付けても無視される）。`<pj>/index.md` には `* [title](<pj>.md) - description` 形式で hub のエントリを置き、hub ページには repo リンク・Phase・「何であるか」の1段落を書く
- `~/src/github.com/wwwyo/me/.agents/skills/wiki-lint/tools/okf-check.ts` の `ALLOWED_DOMAINS` に PJ domain を追記
- `wiki/index.md` の Map に domain index への link を足す
- `wiki/life/project-focus.md` の PJ 一覧・フォーカスに反映する
- `wwwyo/me` の root `AGENTS.md` の「他 repo」の個人 PJ 一覧に 1 行足す（`wwwyo/me` は個人の home。[home repo](references/home-repo.md)）
- `wwwyo/me` の `wiki/AGENTS.md` の書き込み後チェックで検証し、`wwwyo/me` の `AGENTS.md` の checkout 規約に従って、この PJ 登録で変更したファイルだけを stage・commit・push する。push の成功までをステップ 11 の完了条件とする

### 12. 最初の PRD へ handoff

setup 完了後、作成した repo を作業ディレクトリとする agent session へ handoff し、`document` skill で最初の PRD を書く。

- 引き継ぎ prompt に、対象 repo の絶対パス・GitHub URL・合意済みの目的と tech stack・setup の完了状況を含める。wiki の PJ ページを作成した場合はその参照先も渡す
- 対象 repo の `AGENTS.md` と `document` skill の PRD ガイドラインを読み、最初の機能のヒアリングから PRD 作成を進めるよう依頼する。最初に扱う機能が未定なら、その確認から始める。playground の場合は最初に取り組む PoC を対象にする
- handoff の送信と引き継ぎ先のターン開始を確認し、repo・session の参照先をユーザーへ報告する。todo list の最終項目は、この開始確認で完了にする

## 完了報告の表現

報告では成果物の状態を「merge 済み / PR 作成中 / ローカル（未 push）」で区別して書く。「できた」の一言に圧縮すると、未 merge の作業が完了済みに見えて引き継ぎ先が見落とす。
