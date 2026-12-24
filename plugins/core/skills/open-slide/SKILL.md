---
name: open-slide
description: "Open Slide（open-slide、`npx @open-slide/cli init`）でスライドのデッキを作る・直す・確かめる・書き出す・公開する。Open Slide を指定されたとき、対象 repo に open-slide.config.ts があるとき、既存のデッキ（slidex など）を Open Slide に移すときに使う。PowerPoint・Google Slides・Keynote を直接作る依頼には使わない。"
---

# Open Slide

[Open Slide](https://github.com/open-slide/open-slide) は、1 ページ = 1 つの React component を 1920×1080 の固定キャンバスに描くスライドの framework。

この skill は workspace の外側（置き場所・init・確認・書き出し・公開）を受け持つ。ページの書き方は Open Slide 自身が workspace に配る skill に任せる。

## 公式の skill を正本にする

`init` は workspace の `.agents/skills/` に 5 つの skill を入れ、`.claude/skills/` から symlink を張る。版は `@open-slide/core` と揃っていて、`sync:skills` で更新される。この repo に写すと古い版と二重に読まれるので、写さずに workspace のものを読む。

| やること | 読む SKILL.md（workspace root から） |
| --- | --- |
| 新しいデッキを作る | `.agents/skills/create-slide/SKILL.md` |
| ページを書く・直す（キャンバス・文字の大きさ・design 定数・notes・アニメーション） | `.agents/skills/slide-authoring/SKILL.md` と、使う primitive の `references/*.md` |
| inspector の `@slide-comment` を反映する | `.agents/skills/apply-comments/SKILL.md` |
| テーマを作る・既存の資料から抜き出す | `.agents/skills/create-theme/SKILL.md` |
| 「このページ」「これ」が指すものを特定する | `.agents/skills/current-slide/SKILL.md` |

skill の自動検出に頼らず、path を指定して Read する。workspace が repo の subdir にあると、repo root で起動した agent は workspace の `.claude/skills/` を見つけない。workspace root の `AGENTS.md` にある hard rules（`slides/<id>/` の外を触らない、依存を足さない）もページを書く前に読む。

`create-slide` は `AskUserQuestion` で 4 つ（見た目の方向・ページ数・文字量・動き）を先に決めさせる。その tool が無い環境では同じ問いを 1 つのメッセージにまとめて聞く。依頼の文面で決まっている項目は聞かずに、置いた前提を書いてから進める。

## workspace を用意する

既存の workspace（`open-slide.config.ts` がある dir）があればそれを使い、新しく作らない。

新しく作るときは、置き場所を先に決める。基本は、そのデッキが扱う PJ の repo の中に置く（デッキと元の資料・コードが同じ PR で動き、repo ごとに独立する）。

- 各 repo の subdir（例: `slides/`）に workspace を作り、`--no-git` で入れ子の git を作らない。workspace は自分の `package.json`・lockfile・`.gitignore`（`node_modules`・`dist`）を持つので、repo 側の設定は触らなくてよい
- デッキは workspace の中の `slides/<id>/index.tsx` に置かれる。workspace を `slides/` に作ると `slides/slides/<id>/` になる
- repo root が JS の monorepo（root の `package.json` に `workspaces` がある）なら、install が root に巻き上げられないかを init の後に確かめる
- どの PJ にも属さないデッキ集だけ、新しい dir（または repo）に作る

```bash
# TTY が無くても対話なしで終わる。bun が無ければ --use-npm
npx -y @open-slide/cli@latest init <dir> --use-bun --no-git
```

`--no-install` を付けなければ依存も入る。`.agents/skills/` は依存が入った後に配られるので、`--no-install` で作ったら `<pm> install` と `<pm> run sync:skills` を走らせてから上の skill を読む。できるのは `slides/getting-started/`（見本）・`themes/`・`assets/`・`AGENTS.md`（`CLAUDE.md` は symlink）・`vercel.json`・`netlify.toml`。見本のデッキは要らなければ消してよい。

Open Slide を更新したら `@open-slide/core` を上げ、`<pm> run sync:skills` で workspace の skill を揃える。workspace の skill を手で直さない。

## 確かめる

`build` は型を検査しない。型の誤りがあっても `build` は通るので、ページを書いたら必ず両方を走らせる。

```bash
npx -y -p typescript tsc --noEmit -p .   # typescript は template の依存に無いので npx で借りる。workspace の依存は増えない
<pm> run build                           # dist/ に静的サイト
```

見た目は dev server の preview route で 1 ページずつ撮る（手順の詳細は `slide-authoring` の「Previewing a page visually」）。

1. dev server が動いていなければ background で起動する: `<pm> run dev -- --port <port>`（npm・bun とも `--` 付きで通る）。TTY が無いと skill の drift 確認は警告を出すだけで止まらない
2. `node_modules/.open-slide/server.json` の `url` を読む
3. `<url>s/<slideId>/preview?p=<n>`（1 始まり）を 1920×1080 の viewport で開き、`[data-osd-preview="ready"]` を待って撮る。`[data-osd-preview="error"]` になったら `[data-osd-preview-error]` の文言を読んで直す
4. 画像を見て、はみ出し・折り返し・色の衝突を直す。確認のために起動した dev server は終わったら止める

browser（Playwright の Chromium、Chrome MCP など）が無い環境では、`tsc` と `build` までしか確かめられない。描画時の例外・はみ出しは確かめていないことを報告に書き、本人の手元で `<pm> run dev` を開いてもらう。browser を入れる操作が塞がれている環境で、別の経路から取りに行かない。

## 書き出す・公開する

HTML・PDF・PPTX への書き出しと、静的サイトとしての公開は [references/export-and-publish.md](references/export-and-publish.md) に従う。公開してよい内容か（社外秘・未発表の数字が無いか）は、置く前に本人に確かめる。
