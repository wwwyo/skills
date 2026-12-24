---
name: document
description: README・PRD・設計書・提案書・技術仕様・事後分析を書く、直す、要約する、まとめ直すときの共同執筆の手順。repo の初期化は project-setup を使う。
---

# ドキュメント共同作成

## 基本方針

- 文書の構成は、この skill が指定するテンプレートとガイドラインに従う。
- 関連する既存文書は内容の参考にする。構成は上記のテンプレートとガイドラインを優先する。

## 置き場

コードが正で、判断の理由は PR 本文と commit message、PJ の位置づけと repo の外にも効く前提は home の wiki に置く。

Design Doc・提案書などの repo の外で読む文書は、claude.ai の Artifact に書く。文章と表だけなら編集できる Claude Doc、図や試作品を含むなら canvas（Artifact の Design 型）にする。Artifact は作った人だけに見える状態で始まる。

1 つの文書は 1 つの Artifact にまとめる。図・型・API・試作品を別の Artifact に分けると、読む人がページを行き来し、版もずれるため、同じ Artifact に入れる。

- オーナーに見せる前に、新しい subagent に元の依頼と文書だけを渡してレビューさせ、妥当な指摘を直す。見せるときは、レビューで直した点を 1 行添える
- レビュー後、Artifact のリンクをタスクのスレッドでオーナーに渡す
- 直すときは同じ Artifact に新しい版を出し、リンクを変えない
- リンクは、関係する PR 本文と home の wiki の PJ ページに残す
- Artifact を作る tool が無い環境では、gitignore された `.agent/<種類>/<topic>/`（Design Doc なら `.agent/design-doc/<topic>/design-doc.md`）に Markdown で書き、Artifact に移す必要があることを報告に書く
- repo に既にある PRD・設計書は、移す依頼が無い限りその場で直す

## ドキュメントガイドライン

以下は、文書全般に適用する。日本語の文章は `technical-writing` skill の [japanese.md](../technical-writing/references/japanese.md) も参照する。文書構造は本ファイルに従う。

### 簡潔で明確に書く

すべての文書で [ASD-STE100](https://www.asd-ste100.org/about.html) を80%程度意識する。
英語では簡潔な語彙と文構造を使う。日本語の明確さの原則は [technical-writing の japanese.md](../technical-writing/references/japanese.md) を正本とし、文書には特に次を適用する。

- 手順は1ステップにつき1つの操作を示す。条件は、その条件がかかる操作の前に書く。
- 資料にない実行者を補わない。
- 専門用語は初出で説明し、API 名やコマンド名は正確に保つ。

語彙制限や語数制限を機械的に当てはめず、正確さと自然な文章を優先する。

### 技術ドキュメントの書き方

- 見出しは、その節の目的や答える問いが分かる表現にする。技術用語だけを並べない。
  - Bad: 「Microsoft Graph Subscription 管理」「Webhook 受信処理」
  - Good: 「ユーザーがカレンダーを連携したときにWebhook監視を開始する」「Webhookの取りこぼしを定期的に補完する」
- 関数の中身や API リクエスト例など、具体的な実装コードは原則として書かない。形式ごとの例外は `references/` に従う。
- インターフェースやデータ構造など、コンポーネント間の契約は必要に応じて示す。型や API は TS 風の擬似コードで書く。コンパイルは通さないので、読む人が設計を追うのに要る形だけを書く。

### 図（mermaid）の扱い

- 複雑な概念・構造・フローは、詳細の前に mermaid 図で全体像を示す。
- フロー・状態遷移・依存関係・アーキテクチャなど、文章で追うより図が速い対象に mermaid を使ってよい

### table の扱い

- 表は、選択肢や属性を比較するときに使う。構造を示すだけなら箇条書きにする。
- セルが長文になる場合は、説明を本文へ移す。

## 進め方

### 1. 枠組みを決める

- どんな文書か
- 誰が読むか
- 読後に何を決める、理解する、実行するべきか
- 制約、締切、前提条件

テンプレートや既存文書があるなら読み込む。

### 2. フォーマットを選ぶ

定義済みの形式が合うなら使う。着手前に、対応するテンプレートとガイドラインを読む。
`assets/` と `references/` の両方を読む。
記憶や既存文書だけを基に構成を決めない。

- DesignDoc: テンプレート `assets/design-doc.md` ／ ガイドライン `references/design-doc.md`
- README: テンプレート `assets/readme.md` ／ ガイドライン `references/readme.md`（AI agent に導入を任せる製品は `references/readme-agent-install.md` も）
- PRD: テンプレート `assets/prd.md` ／ ガイドライン `references/prd.md`（Story は `references/story-format.md`）
- AGENTS.md（repo 起動時 index）: テンプレート `assets/agents-md.md` ／ ガイドライン `references/agents-md.md`
- それ以外はカスタム

フォーマットが合わないなら無理に当てはめない。

### 3. 必要な情報を集める

会話・対象 repo・資料から必要な情報を集める。
決まっていないことがあれば [grilling](../grilling/SKILL.md) で聞く。
材料が揃っている場合や軽微な修正では、ヒアリングを追加しない。

### 4. ドキュメント化する

2 で選んだテンプレートとガイドラインに沿って書き上げる。

### 5. レビューを起動する

書き上げたら、執筆の経緯を知らない別の agent（subagent など）に独立したレビューを頼む。

読者テストは、高リスクな文書や誤読コストが高い文書でのみ任意で行う。

### 6. レビュー指摘を反映する

レビューの指摘を文書に反映する。
反映しない項目がある場合は、その項目をユーザーに示す。
大規模な変更になった場合は、5 に戻って再レビューする。
