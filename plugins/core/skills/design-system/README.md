# design-system スキル

手書きでカスタマイズ済み。upstream 更新の対象外（root の `skills-lock.json` に非記載）。

## Example Prompt

```text
このプロダクトのデザインシステムを起こして。色・文字・余白・icon・logo を決めて Elyx の token にして。
```

## Skill Structure

```text
design-system/
├── SKILL.md           — Core instructions & workflow
├── references/        — 日本語タイポグラフィ
├── tools/             — tokens-css.mjs（Elyx の token から、elyx css が参照する CSS 変数の定義を生成する）
└── README.md          — This file
```

## How it Works

1. Divergence: デフォルトは 0 から設計する — Elyx の canvas に構図・密度・雰囲気の違う案を3〜4つ出して人間が1つ選ぶ。案の値は抽出しない（方向の選択だけに使う）
2. Design: 選ばれた方向を brief に、token・font・icon library・logo 規約を一から設計する。値は `design/tokens/*.elyx`、方向と理由は `design/README.md` に書く。logo は symbol 候補 → 人間の選択 → wordmark 候補 → 人間の選択 → tracking / ペア別 kerning の調整、の順で進め、作者自身が実サイズと拡大表示で目視確認する。re-skin で合意を取った後 `unslop` で監査する。対象が日本語UIならフォールバックチェーン・行間・字間・禁則処理・OpenType機能も設計に含める
3. Extraction mode: ライブURL・ローカルのコード・Figma を明示指定されたときだけ、既存プロダクトから実数値を抽出して同じ token に落とす（目測禁止・出所を `design/README.md` に記録）
4. Code: `tools/tokens-css.mjs` で `design/tokens.css` を生成し、アプリは `elyx css` の style とこの変数の定義を読む。CI では `--check` で `.elyx` とのずれを止める
