---
name: design-mode
description: "UI の見た目・動き・モバイルの触り心地・3D（three.js・React Three Fiber）を作る、直す、レビューするときの入口。新しい画面やサイト、実装前の画面案の比較、AI っぽい UI の手直し、アニメーション、スワイプやシート、スマホ対応、3D シーン、UI のレビュー、画像・音声・動画の生成と編集で使う。場面に合う playbook を開き、そこから design 系の skill を読む。"
---

# design-mode

design plugin の入口。design 系の skill（unslop・design-md・emil 系・threejs-*・画像・音声・動画の生成など）は command only で、ここから辿る。各 skill はこのファイルから見て `../<name>/SKILL.md` にある。playbook で名前を太字にした skill は、その path を開いて読む。

## 常に守ること

- 画像・音声・動画だけを作る依頼には、この節の UI の規則（`design.md`・スクリーンショット・動きの判断）を当てず `media.md` に従う
- 色・文字・余白・角丸の正本は repo root の `design.md`。無ければ **design-md** で作ってから描く。token に無い値を直書きしない
- 見た目はスクリーンショットで確かめてから終える。コードを読んだだけで「直った」と言わない。動きは録画か、複数フレームのスクリーンショットで見る
- 動きは「そもそも動かすべきか」から決める。`prefers-reduced-motion` を必ず扱う
- ライブラリを足す前に **pick-ui-library** を見る
- オーナーとすり合わせる画面案・試作は Artifact で出す（作り方と Artifact の tool が無いときは `prototype.md`）。pencil は .pen を扱うときだけ使い、使う前に `claude mcp list` で `plugin:design:pencil` の接続を確かめる（繋がらなければオーナーに再開を頼む）
- オーナーに見せる案と計画（試作の案、動きの改善計画）は、見せる前に新しい subagent にレビューさせる。元の依頼と成果物（Artifact の URL かスクリーンショット、計画）だけを渡し、自分の推しと理由は渡さない。妥当な指摘を直してから、直した点を 1 行添えて見せる

## playbook

場面に合う playbook を `playbooks/<name>.md` から開き、手順を todo に写してから進める。

| 場面 | playbook |
| --- | --- |
| 実装の前に画面・流れ・動き・挙動の案を使い捨てで作って見比べる | `prototype.md` |
| 新しい画面・サイト・視覚システムを作る | `new-surface.md` |
| 既存 UI の手直し、AI っぽさを消す | `polish.md` |
| 動きをつける・直す | `motion.md` |
| 既存の動きを棚卸しする（足す・削る・直す計画） | `motion-audit.md` |
| スマホで触ったときの感じを整える | `mobile-feel.md` |
| 3D シーンを作る・直す | `3d.md` |
| UI の変更をレビューする | `ui-review.md` |
| 画像・音声・動画を生成・編集する | `media.md` |

どれにも当たらないときは、近い playbook の手順から必要なものだけ使い、何を省いたかを報告に書く。
