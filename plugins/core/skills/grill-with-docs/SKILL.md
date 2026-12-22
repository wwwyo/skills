---
name: grill-with-docs
description: "既にある用語集を読み、その言葉で設計・計画・要件を質問で詰める。決まった用語は、書いている文書に残す。「設計を詰めて」「要件を詰めて」「grill-with-docs」などの依頼で使う。"
disable-model-invocation: true
---

# Grill with Docs

[grilling](../grilling/SKILL.md) を読み、質問の順序・回答待ち・合意の確認はそれに従う。特定の harness の tool 名には依存しない。

- 質問の前に、対象の repo の AGENTS.md にある Glossary を読む。質問には、そこにある用語を使う
- ユーザーの言葉が Glossary の意味と食い違う時は、その場で伝え、どちらの意味かを聞く
- 意味が曖昧な語や、2 通りに読める語が出たら、用語を 1 つ提案して決める
- 決まった用語と意味は、書いている文書の Glossary に書く。書いている文書が無ければ、AGENTS.md の Glossary に書く
- 戻しにくい判断の理由は、最初の実装 PR の本文と commit message に書く
- まだ答えをもらっていないことは、決まったこととして書かない
