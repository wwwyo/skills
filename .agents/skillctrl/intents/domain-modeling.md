# domain-modeling の適応意図

判断の理由は、最初の実装 PR の本文と commit message に書く（2026-12-08、ユーザー判断）。commit と PR から辿れ、別の文書に分けると書くこと自体が目的になり形骸化していた。upstream にある、判断を別の文書に記録させる節と、その置き場のディレクトリ構成は外す。
用語を詰める役割は domain-modeling に残す。

ドメインモデルは tsc --strict を通る厳密な TS の型で書き、1枚の HTML で「集約の概要・model の詳細・table 設計」を可視化できるようにする。
型で決まる形（集約・root・PK/FK・任意・union・enum）は型ブロックを正とし、型で書けない責務・概要図の内部ノード・DB の表・案は別の JSON spec に置く。
生成器は python3 標準ライブラリだけで動き、入力・出力のパスを引数で受ける。特定プロダクトの名前・表・データは template と生成器に持たせない。
SKILL.md には「いつ可視化するか・型の書き方の要点・生成コマンド」だけを置き、入力形式の詳細は reference に置く。

API 設計も同じ skill で書く（2026-11-30、ユーザー判断）。集約から API を起こし（集約 root ごとに1リソース、状態の変更は不変条件を守る1操作ごとに1つ）、型ブロックに TS の構文（`// >>>>>` の節に method・path・request・response・errors を持つ object type）で書き、文章ではなく同じ HTML の4部目「API 設計」に図で出す。どの API がどの集約を読む・変えるかの図と、API ごとのリクエスト・レスポンス・エラーの箱で見せる。完全に書くことより読みやすさを優先し、主要な API と読み手に要る形だけを書く。

- 自動で読まれる skill を減らすため（2026-11-28、ユーザー判断）、`disable-model-invocation: true` を付けて command only にする。mode の Feature playbook と document からリンクで辿られる

- repo に `docs/` を作らない（2026-12-08、ユーザー判断）。可視化した HTML は Design Doc と並べて Artifact に出し、型ブロックは Design Doc に入れる。形式と置き場は document の design-doc と置き場の節へリンクする
