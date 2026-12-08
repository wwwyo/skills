---
name: grill-with-docs
description: "設計・計画を質問で詰め、合意した用語を Glossary に記録する。「設計を詰めて」「grill-with-docs」など、ヒアリングとドメインモデルの整理を併せて進める依頼で使う。"
disable-model-invocation: true
---

# Grill with Docs

[grilling](../grilling/SKILL.md) と [domain-modeling](../domain-modeling/SKILL.md) の両方を読み、併用する。特定の harness の tool 名には依存しない。

- 質問の前提関係、回答待ち、合意の確認は grilling に従う。
- 合意した用語は Glossary に記録する。書式は domain-modeling に従う。戻しにくい判断は ADR などの文書にせず、その理由を最初の実装 PR の本文と commit message に書く。
- 記録内容をユーザーの未回答から推測しない。
