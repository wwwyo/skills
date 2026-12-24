# lint と format

`tools/setup.sh lint` が置くものと、設定の変え方。

- `bunfig.toml`、markdown の文字数の検査（`package.json` の `lint:md` script）、CI（`.github/workflows/lint.yml`）を置く。既にあるものは変えず `skipped` で返すので、中身を読んで要るものを手で足す
- `bun lint` が JS/TS を、`bun run lint:md` が markdown を検査する。README.md・AGENTS.md・`wiki/` の markdown は 1 ファイル 2,000 字まで（code block・URL・表の罫線などの記号は数えない）
- JS/TS は既定の rule で始め、変えるときは `bunfig.toml` の `[lint]` に書く。`eslint.config.js` を置くと既定の rule が外れるため、markdown 用の config は `tools/markdown.lint.config.ts` に分けて `-c` で渡している
- `eslint` と `@eslint/markdown` は `bun lint` が markdown を読むための依存で、`eslint` コマンドは使わない
- format の設定を変えるときは `bun fmt --init` で `bunfig.toml` に `[fmt]` の節を足す
- `package.json` に `fmt`・`lint` という script を置くと、`bun fmt`・`bun lint` はその script を実行する。素のコマンドを正にするため、この名前の script は作らない
