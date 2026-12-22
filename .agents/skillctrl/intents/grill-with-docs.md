# grill-with-docs

## 文脈

pi・Claude Code で同じ skill を使い、文書作成からも呼び出す。特定 harness の Skill tool 名だけでは実行できない。

## 意図

grilling に、既にある用語集を読むことと、決まった用語を残すことを足した入口にする。質問の規約は重複させず、合意していない判断は記録しない。

domain-modeling は読ませない。要件を決める段階でも使うので、モデルの設計まで始めないようにする。モデルは Design Doc と Feature から domain-modeling を辿る。

記録するのは用語だけで、書いている文書の Glossary に置く。戻しにくい判断の理由は、最初の実装 PR の本文と commit message に書く（設計の段階では PR がまだ無いため）。

- 自動で読まれる skill を減らすため、`disable-model-invocation: true` を付けて command only にする。mode の Feature playbook と document からリンクで辿られる
