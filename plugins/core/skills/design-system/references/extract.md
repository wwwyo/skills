# 既存の値を取り込む

## ライブURL・ローカルのコード・Figma から抽出する

- 値は**実数値**を取る（computed style・`:root` の CSS 変数・tailwind config・Figma の variable defs）。スクショの目測で色や余白を決めない — `rgba(0,0,0,.12)` のような不透明度設計は実数値でしか見えない
- `.dark` 等のテーマブロックを検査するとき、ブロック内で使われる `var()` はそのブロックの token 定義を優先して解決する — `:root` の値で判定すると、ブロック側の override を見落として誤判定する
- 出力は 0 から設計するときと同じ: `design/tokens/*.css` の token と `design/README.md`。テーマの差は token の側に書く
- `design/README.md` に出所（URL / ファイル / Figma node・日付）を記録する
- font・icons・logo も拾う: font stack は computed style から、icon library は `package.json` の依存から、logo は header markup / 既存 asset から。抽出では logomark / wordmark / Usage を項目ごとに確認し、確認できない項目は「未制定」、参照範囲で不在・不使用を確認できた項目は「なし」と根拠・確認範囲を書く。抽出のために新しい logo を作らない

## 外部の design system を素材にする場合

第三者が配布する design system（DESIGN.md・`theme.css`・token JSON・UI kit 等）を素材にするときは、**値だけを取る**。配布物の構成や語彙を project に持ち込まず、この project の token の名前に写す。素材に無い役割（前景と背景の組の片方など）は写さずに放置せず、設計して埋める。1 つの視覚システムにつき素材は 1 回選び、画面ごとに差し替えない。出所は `design/README.md` に記録する。
