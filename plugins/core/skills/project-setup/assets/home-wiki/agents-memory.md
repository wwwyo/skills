## wiki（共有ナレッジ）

wiki は人や agent が共有するナレッジで、横断的な知識・PJ の位置づけ・経験を持つ（[LLM Wiki](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f) 型。原本は `raw/`）。repo の決定は対象 repo の commit と PR、手順は skill、repo の制約は各 AGENTS.md が正本で、wiki には写さずリンクする。

- 引くのは、過去の判断や PJ の文脈が要るとき、対象 repo だけでは背景が足りないときだけ。通常の実装では事前に読まない
- 引き方・書き方・検査（`bun tools/okf-check.ts wiki`）は [wiki/AGENTS.md](./wiki/AGENTS.md) に従う
