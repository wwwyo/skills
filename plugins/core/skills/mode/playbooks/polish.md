### Polish

既存 UI の手直し。AI が作ったような見た目を、性格のあるデザインにし、スマホで触ったときにネイティブのように感じさせる。

1. **方向を決める。** [unslop](../../unslop/SKILL.md) を読み、プロダクトから方向を決める
2. **unslop の順で直す。** 余白 → 色 → icon → 文言 → 文字 → layout → 細部 → 動き。前の段が決まる前に後ろの段をいじらない。色と文字は `design/tokens/*.css` の token に寄せる
3. **細部を詰める。** [emil-design-eng](../../emil-design-eng/SKILL.md) で押下・hover の状態、popover の起点、tooltip の間合い、transition と keyframe の使い分けを見る
4. **壊してみる。** [break-ui](../../break-ui/SKILL.md) で最悪のデータを流す
5. **前後を見比べる。** 直す前と後のスクリーンショットを並べて報告する
6. **スマホで触って確かめる。** スマホで使う UI なら、[mobile-native](../../mobile-native/SKILL.md) で sticky な hover、tap highlight、100vh、入力時のズーム、notch、長押しの選択、status bar を順に確かめる。シートやスワイプがあれば [gestures](../../gestures/SKILL.md)、物理的な動きや素材感は [apple-design](../../apple-design/SKILL.md)。エミュレータだけで終えず実機で確かめ、確かめられなかった項目は未確認として報告に残す
