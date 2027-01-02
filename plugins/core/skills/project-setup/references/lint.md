# lint と format

`tools/setup.sh lint` が置くものと、設定の変え方。

- `bunfig.toml`、code のコメントを止める rule（`tools/lint.plugin.ts`）、markdown の文字数の検査（`package.json` の `lint:md` script）、CI（`.github/workflows/lint.yml`）を置く。既にあるものは変えず `skipped` で返すので、中身を読んで要るものを手で足す
- `bun lint` が JS/TS を、`bun run lint:md` が markdown を検査する。README.md・AGENTS.md・`wiki/` の markdown は 1 ファイル 2,000 字まで（code block・URL・表の罫線などの記号は数えない）
- `code/no-comments` は code のコメントを error にする。残すのは tool への指示・license・出典の URL を持つコメントで、基準は [comment-sicko](../../no-comments/references/comment-sicko.md)。公開 API の doc comment は、その file を `api` に挙げて残す（`"code/no-comments" = ["error", { api = ["types/**"] }]`）
- 報告されたコメントは `bun lint --fix-suggestions` で消える。他の rule の提案も一緒に当たるので、diff を読む
- JS/TS は既定の rule で始め、変えるときは `bunfig.toml` の `[lint]` に書く。`eslint.config.js` を置くと既定の rule が外れるため、markdown 用の config は `tools/markdown.lint.config.ts` に分けて `-c` で渡している
- `eslint` と `@eslint/markdown` は `bun lint` が markdown を読むための依存で、`eslint` コマンドは使わない
- format の設定を変えるときは `bun fmt --init` で `bunfig.toml` に `[fmt]` の節を足す
- `package.json` に `fmt`・`lint` という script を置くと、`bun fmt`・`bun lint` はその script を実行する。素のコマンドを正にするため、この名前の script は作らない
