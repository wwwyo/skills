---
name: design-system
description: "repo の `DESIGN.md` と `design/` に視覚システム（色・文字・余白・角丸・motion の token、icon、logo）を設計して置く。新しい視覚システムの設計、明示指定されたサイト・コード・Figma からの値の抽出、token をアプリのコードから読む設定に使う。"
disable-model-invocation: true
---

# design-system

対象 repo の `DESIGN.md` と `design/` に視覚システムを設計して置く。`design/` は画面の試作の置き場で、書き方は [proto](../proto/SKILL.md) に従う。

- **値**: 色・文字・余白・角丸・motion は repo の root の `DESIGN.md` が正本で、書き方は [designmd](../designmd/SKILL.md) に従う。ダークモードの差は `light`・`dark` の group で持つ。`design/tokens/tokens.css` の CSS 変数（token）は `DESIGN.md` から生成し、手で直さない
- **方向と理由**: `design/README.md` に書く。方向 brief・避ける生成パターン・font の選定理由とライセンス・icon library と例外・logo の規約・motion の方針・抽出の出所。値は複製しない
- **icon と logo の asset**: `design/images/` に SVG で置く

**既定は 0 から設計する**。ライブURL・ローカルのコード・Figma を明示指定されたとき、または第三者の design system を素材にするときは [references/extract.md](references/extract.md) に従う。どちらか判定しにくければ人間に確認する。

対象が日本語 UI なら [references/japanese-typography.md](references/japanese-typography.md) を設計・抽出のどちらでも読み、font・行間・字間・禁則・混植を token と `design/README.md` に反映する。

既存の `DESIGN.md` や `design/README.md` があるなら、先に読んで変える所だけを更新する。token 名を変えるときは、それを使う画面とコードが変わることを伝えて同意を取る。

## 0 から設計する

**prototype から値は抽出しない。** 人間が承認したのは構図・密度・雰囲気の方向で、書かれた色や font は発散のために適当に置かれたもの。

**候補はすべて実 UI に適用した状態で選ばせる。** font・logo・icon・palette も、見本帳や説明文ではなく、実際の画面に実文言・実サイズで適用した姿を全候補ぶん並べる。孤立した見本からの選択は、re-skin で齟齬として再浮上する。

1. **発散**: 実成果物（月次レポート、提案書、設定画面など）を3〜4案、[proto](../proto/SKILL.md) の alternative flow として作る。色や角丸の違いではなく、情報の並べ方と区切り方で分ける（例: 帳票様式 / dashboard 様式 / 通帳様式）
2. **選択**: 人間が1案選ぶ。選んだ理由・落とした案の「何が嫌か」・方向性（warm/cool、serif/sans、chroma 高低、密度）を `design/README.md` に書き、以降の brief にする
3. **設計**: brief に従い、値を一から設計して `DESIGN.md` に書き、token の CSS を生成する
   - **tokens**: palette の anchor から色 scale（oklch）・type scale・spacing scale・radius・motion（easing / duration / reveal 方針）を設計する。役割で名付け、前景と背景は組にする（`primary` と `primary-foreground` など）
   - **font**: ウェイト coverage・variable か・ライセンス（OFL / 商用・self-host 可否）・loading 戦略・fallback stack を決める
   - **icons**: library を1本に決める（例: lucide・24px grid・stroke 1.5）。混在は slop の典型なので、許す例外（外部サービスの公式 logo 等）も明記する
   - **logo**: [references/logo.md](references/logo.md) に従い、段階ごとに人間に選ばせる
4. **re-skin**: 選ばれた案を設計済みの token に差し替えて見せ、合意を取る。承認した見た目と ship される値のズレをここで潰す。前景と背景の組は、ダークモードを含む各条件で render して読めることを確かめる（WCAG AA 4.5:1 が目安）
5. **監査**: re-skin 済みの案を **unslop** の [checklist](../unslop/references/checklist.md) で1回点検する
6. **コードへ渡す**: アプリのコードがあれば、下のとおり token の CSS を読み込ませる
7. **loop**: product-design template の「固定シナリオの始め方」に渡す。この skill の担当は値までで、逸脱の判定と振り分けは人間が決め、承認前に encode や commit へ進まない

## コードへ渡す

`design/tokens/tokens.css` は `DESIGN.md` から生成する。試作の画面にも届くように、selector を `:root, :host` に置き換える。

```bash
css=$(npx @google/design.md export --format css-tailwind DESIGN.md) &&
  { echo '/* Generated from DESIGN.md. Edit DESIGN.md, not this file. */'
    echo "$css" | sed 's/^@theme {/:root, :host {/'
  } > design/tokens/tokens.css
```

- 生成した file は変数を並べるだけで、テーマを切り替えない。手書きの `design/tokens/theme.css` で、`:root, :host` と `:root[data-theme="dark"], :host([data-theme="dark"])` に、生成した変数を参照する変数を書く（`--surface: var(--color-dark-surface)` など）。アプリはルート要素の `data-theme` を切り替える
- 形式が落とす token（motion など）も `theme.css` に書き、`DESIGN.md` の値を変えたら合わせて直す
- アプリは `design/tokens/*.css` を entry でそのまま読み込む。同じファイルを試作の画面も読むので、写しは要らない
- アプリの仕組みで別の形（Tailwind の theme など）が要るときは、その形も `export` で生成するか、このファイルの変数を参照させ、値を書き写さない
- 既存のアプリに手書きの token の CSS があれば、どちらを正本にするかを人間に確認し、二重に持たない
