### Motion

動きをつける・直す・棚卸しする。

1. **要否と中身を決める。** [animate](../../animate/SKILL.md) の順番（動かすべきか → 目的 → 道具 → property → 曲線と長さ → 中断 → 退場）で決める。キーボード操作・頻繁に出る面・数値データは動かさない側に倒す
2. **複数の要素が動くなら** [choreograph](../../choreograph/SKILL.md) で順番・重なり・止めておくものを決める
3. **指で触る動きなら** [gestures](../../gestures/SKILL.md) で 1:1 の追従と中断可能性を作る。iOS 的な物理感が要るなら [apple-design](../../apple-design/SKILL.md) も読む
4. **カクつくなら** [animation-performance](../../animation-performance/SKILL.md) で composite のみの property に寄せ、main thread から外す
5. **見て確かめる。** 録画か複数フレームで見る。`prefers-reduced-motion` のときの挙動も確かめる

**棚卸し。** 既存の動きを見直すだけの依頼は、上の手順の前に目的に合う skill を 1 つ選び、混ぜない。計画だけを出す skill の結果は、オーナーに見せる前に [SKILL.md](../SKILL.md) の Non-negotiables のとおりレビューさせる。実装するときは上の手順に移る。

- 動きが足りない、どこを動かせるか知りたい → [find-animation-opportunities](../../find-animation-opportunities/SKILL.md)（読むだけ。値まで提案する）
- 動きが多すぎる、遅く感じる → [remove-animations](../../remove-animations/SKILL.md)（削るだけ。足さない）
- 全体を直したい、計画が欲しい → [improve-animations](../../improve-animations/SKILL.md)（読むだけ。優先順位つきの計画を出す）
- 特定の動きの出来を判定したい → [review-animations](../../review-animations/SKILL.md)
