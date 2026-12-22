# AGENTS.md ガイドライン

AGENTS.md は、agent が起動時に読む repo の案内である。
規約と参照先を中心に書き、詳細な知見や手順は参照先に置く。
文章は [共通方針](../SKILL.md#簡潔で明確に書く) に従う。

## 構成

テンプレートは `assets/agents-md.md`。

- Story — 書き方と要否の判定は [story-format](story-format.md) に従う。プロダクトの story が無い段階（ライブラリ・ツール・PoC 等）なら節ごと省いてよい
- セットアップ — mise + 起動・ビルド・テスト・lint コマンド
- 技術スタック — 言語・フレームワーク・主要ライブラリ
- Skills — `.agents/skills/` への参照を「いつ load するか」の trigger として 1 行ずつ

PRD・設計書は Artifact に書く（[SKILL.md の置き場](../SKILL.md#置き場)）。

## index としての規約

- 詳細（知見・ハマりどころ・手順書）を本文に溜めない。手順・ハマりどころは `.agents/skills/<topic>/`、repo の外にも効く前提は home の wiki に置き、AGENTS.md には load trigger の 1 行だけ書く
- skill を新設・追記して自動発火しないものは、ここに trigger を足す。description の発火語で自動発火する skill には index 不要
- ディレクトリ構造の節やツリーは書かない。配置は repo を見れば分かり、書いても変わるたびに古くなる。置き場所の規約や禁止事項のように repo を見ても分からない決まりだけを、関係する節に書く
- コマンド・技術スタックが変わったら、AGENTS.md も同時に更新する。

## CLAUDE.md

```markdown
read @AGENTS.md
```

この1行のみ。AGENTS.md が正本で、CLAUDE.md はそれを読まない agent（Claude Code 等）への転送役。転送先と内容を重複させない。
