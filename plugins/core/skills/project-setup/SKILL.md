---
name: project-setup
description: "新しいプロジェクトやリポジトリの作成・初期化、複数 repo を束ねる home repo の構築を依頼されたときに使う。「project setup」「プロジェクトを作って」「新しいリポジトリを作成」「home repo を作って」など。"
argument-hint: <project-name>
---
# Project Setup

新しい repo を初期化し、Claude Code・Codex・pi で開発する前提の基盤ファイルを置く。外部 OSS を fork する依頼は、以下ではなく [fork の手順](references/fork.md) に従う。

全ステップの todo list を作ってから始める。引数 `$ARGUMENTS` をプロジェクト名にし、未指定ならユーザーに確認する。決定的な手順は [tools/setup.sh](tools/setup.sh)（使い方は `--help`）が持つので、同じ処理を手で再現しない。新規 repo を cwd にして、絶対 path で呼ぶ。以下の `<skill-dir>` は、この SKILL.md がある dir。

### 1. リポジトリ作成

home repo の依頼なら、先に [home repo の手順](references/home-repo.md) の棚卸しと計画の合意を済ませる。合意前は下のコマンドも実行しない。

```bash
<skill-dir>/tools/setup.sh init "$ARGUMENTS"
```

ghq 管理下に repo を作り、`git init`・CLAUDE.md・最小の `.gitignore` まで置く。owner の既定は `wwwyo` で、`owner/repo` 形式ならそちらを使う。以降は出力 JSON の `path` を cwd にする。

CLAUDE.md は `read @AGENTS.md` の 1 行だけにし、規約は `AGENTS.md` に書く。

### 2. 技術スタックと種別の確認

依頼や repo 名から読み取れないものだけ聞く。

- 言語・ランタイム・パッケージマネージャ・主要なライブラリ。**JS/TS は常に Bun** なので聞かない。package の実行も `bun x` にする
- 読む人の言語。海外向けなら README・AGENTS.md を英語で書く
- 種別
  - **product**: 1 つのプロダクトを育てる repo
  - **playground**: API・model・ライブラリを試す PoC を複数置く repo
  - **home**: 他の repo への pointer・共有 doc・wiki を持ち、agent session の起点にする repo。個人の home は `wwwyo/me` なので、新しく作るのはチーム・org の分だけ

### 3. mise.toml 生成

ツールはすべて mise で管理する。JS/TS は `bun` だけを渡す。script は、公開から 7 日以上経った最新版を exact pin する。

```bash
<skill-dir>/tools/setup.sh tools bun
```

### 4. パッケージマネージャと lint

exact ピン留めと 7 日の cooldown を、パッケージマネージャの設定に書く。JS/TS と home repo では、次の script が `bunfig.toml`・lint・CI をまとめて置く。

```bash
<skill-dir>/tools/setup.sh lint
```

lint は `bun lint`（Bun 1.5.0 以上）、format は `bun fmt`、markdown の文字数は `bun run lint:md` で検査する。ESLint・Prettier・Biome 等の設定は新しく置かない。既存 repo にある設定は、消すとルールが黙って外れるので残して報告する。変え方は [lint と format](references/lint.md) を読む。

### 5. .gitignore 追記

スタックに合わせたエントリを足す。

### 6. AGENTS.md 生成

`document` skill の `assets/agents-md.md` と `references/agents-md.md` に従って書く。

playground では Story 節を省き、何を試す場所か、何が分かれば採否を決められるか、PoC ごとに root 直下へ `<poc>/` を切ることを書く。確かめた結果と判断は PR 本文と home の wiki に残す。public なら、手元のデータは tracked に入れず実行時に path を env で受け、それを含む生成物は gitignore する。

### 7. README.md 生成

`document` skill の `assets/readme.md` と `references/readme.md` に従って書く。英語基準の日本語版や、AI agent に導入を任せる製品（`references/readme-agent-install.md`）の `docs/start.md` もここで作る。

product・公開 PJ では、**ロゴ・ワードマークを独立した完了項目**にする。symbol を数案作って人間が選び、wordmark、字間の調整へ進む。

### 8. skill の追加

[導入手順](references/project-skills.md) に従ってスタックの skill を探し、ユーザーが承認したものだけを置く。

### 9. GitHub リポジトリ作成

public / private を確認する。public なら LICENSE を入れるかと種類も聞く（迷ったら MIT。key は `gh api licenses --jq '.[].key'`）。入れるなら初回 commit の前に作り、`placeholders_remaining` が空でなければ手で埋める。README の License 節とバッジも結果に合わせる。

```bash
<skill-dir>/tools/setup.sh license mit
```

初回 commit の前に `bun fmt --no-script`・`bun lint --max-warnings=0`・`bun run lint:md`（ステップ 4 で置いた場合）を通し、setup で作ったファイルを path 指定で stage して `init: project setup` で commit する。publish は repo 作成・push・head branch の自動削除・visibility に応じたセキュリティ設定を行う。`gh-secure` は[導入済み](https://github.com/wwwyo/dotfiles#github-cli-拡張)を前提にする。

```bash
<skill-dir>/tools/setup.sh publish --visibility public --owner <owner>
mise exec -- gh secure status --repo <owner>/<repo>
```

public では続けて次の順に行う。

1. [Dependabot の定期更新](references/dependabot.md) を設定して push する。JS/TS は [lockfile を自動修復する workflow](references/dependabot-lockfile.md) も置く
2. review thread の ruleset を付ける。dotfiles の worktree で `python3 .agents/github/tools/sync_rulesets.py add <owner>/<repo>` と `apply <owner>/<repo>` を実行し、宣言の変更を dotfiles の PR にする。default branch への直接 push も止まるので、1 の push の後に付ける

チームの home があれば、その「他 repo」節に pointer を 1 行足す（[home repo](references/home-repo.md#新しい-pj-を立てたとき)）。

### 10. wiki に PJ を登録（owner が `wwwyo` で、継続して育てる PJ だけ）

`wwwyo/me` の [pj-domain.md](https://github.com/wwwyo/me/blob/main/.agents/skills/wiki-lint/references/pj-domain.md) の「作る」に従い、`wiki/AGENTS.md` の書き込み後チェックを通す。変更したファイルだけを commit し、**push の成功までを完了条件とする**。playground は repo 単位で 1 つ登録し、中の PoC は登録しない。

## 完了報告

成果物の状態を「merge 済み / PR 作成中 / ローカル（未 push）」で区別して書く。
