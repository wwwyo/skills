# Video A（生成AI）

料金・schema・制約は変わるので、送信の前に使う model の公式ページで確かめる（下の値は 2026-10-08 に確認）。

## 経路

| 経路 | key | 尺 | 縦横比 | 使いどころ |
| --- | --- | --- | --- | --- |
| **fal**（既定） | `FAL_KEY`（登録済み） | H3 Max は 5–15秒、Veo 3.1 fast は 4/6/8秒 | i2v は開始画像に追従。H3 Max の t2v は `9:16` などを指定できる | 短い実写系カット、静止画→動画 |
| **Google Veo API** | `GEMINI_API_KEY`（登録済み） | 4/6/8秒。1080p・4k・参照画像は 8秒だけ | `16:9` / `9:16` を指定 | Google の課金・尺に置きたいとき |
| **WaveSpeed** | console で使う（API は未確認） | 3–15秒 | 開始画像に追従 | open-weights 版の H3 |
| **MiniMax 公式** | MiniMax の key | H3 は 4–15秒 | i2v は開始画像に追従 | 2K |

同じ「H3」でも、fal の H3 Max（`minimax/h3-max/*`）、fal の `minimax/h3`、WaveSpeed の H3 はモデル・解像度・単価が違う。

公式: [fal H3 Max](https://fal.ai/models/minimax/h3-max/image-to-video/api)、[Veo](https://ai.google.dev/gemini-api/docs/veo)、[WaveSpeed](https://wavespeed.ai/models/wavespeed-ai/minimax-h3/image-to-video)

## 送信の前

- [ ] 使う model の単価と尺を公式ページで見て、予算に収まる。動画編集系は入力と出力の秒数を合算して課金することがある
- [ ] 無料枠と API の課金を混ぜていない。fal の無料枠（5本/日）はブラウザだけで、API は常に課金。Veo に無料枠は無い
- [ ] i2v で 9:16 を作るなら、9:16 の開始画像を用意した。fal の Veo は 16:9 / 9:16 以外の入力を切り落とす
- [ ] 最初は最短の尺で1本だけ作る。直すのは prompt から
- [ ] prompt は動きだけに絞り、文字・金額・看板の文言を書いていない。実写を元にするなら、写真どおりに保つよう書いた
- [ ] 音声が要らないなら、そう書いた。H3 系と Veo は音声も作る

prompt の例:

```
Slow, subtle push-in on the storefront in this photo. A pedestrian passes,
the awning moves slightly, reflections shift on the window glass.
Keep the signage, colors, proportions, and people exactly as in the photo.
No text changes, no new objects. Natural daylight. Ambient street sound only.
```

fal の送信:

```js
import { fal } from "@fal-ai/client";
const result = await fal.subscribe("minimax/h3-max/image-to-video", {
  input: { prompt: "…", image_url: "https://…/first-frame.jpg", duration: 5, resolution: "768P" },
});
console.log(result.data.video.url);
```

Veo の動画は 2日でサーバーから消える。取得するとき、リダイレクト先の別ホストへ API key を送らない。

## 受け取った後

- [ ] 縦横比と尺が意図どおり。fal の H3 は要求より最大 0.7秒長くなり、課金もその分増える
- [ ] 実物の写真と並べて、建物・物・人物・配色が一致する
- [ ] 文字・看板が壊れておらず、実在の場所が変わっていない（あれば不採用）
- [ ] 課金の実績が予算に収まっている

現物を保てないなら、生成をやめて実写・原写真の編集に戻る。文字・金額・図表・字幕と長い構成は HyperFrames（Video B）で作る。
