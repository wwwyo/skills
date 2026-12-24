# Video generation — Video A（生成AI）

料金・schema は変動するので、実行前に公式の出典を再確認する（確認日 2026-10-08）。fal 以外の経路の送信と取得は [generative-ai-alternatives.md](generative-ai-alternatives.md)。

## 利用経路の選び方

| 経路 | key | 主なモデル | 使いどころ |
| --- | --- | --- | --- |
| **fal（主）** | `FAL_KEY`（登録済み） | `minimax/h3-max/{text,image,reference}-to-video`、`fal-ai/veo3.1/fast/*` 等 | 既定。短い実写系カット、静止画→動画 |
| **WaveSpeed（代替）** | `WAVESPEED_API_KEY`（利用時に登録） | `wavespeed-ai/minimax-h3/{text,image}-to-video` 等 | open-weights 版 H3 の自社ホスト。利用は console（Web）のみ確認済み |
| **Google Veo API（代替）** | `GEMINI_API_KEY`（登録済み） | `veo-3.1-generate-preview` / `-fast` / `-lite` | Google の課金・尺制約に置きたいとき |
| MiniMax 公式 API（参考） | MiniMax 側の key | `MiniMax-H3` / `MiniMax-H3-Max` | 2K や video editing が必要なとき。価格は公式で要確認 |

**同じ「H3」の名前でも、モデル・解像度・単価・尺の制約が違う。** fal の H3 Max（`minimax/h3-max/*`）は fal が post-training した固有の variant、fal の `minimax/h3` は 2K・reference・video editing を持つ別 endpoint、WaveSpeed の H3 は open-weights 版の自社ホスト。

## 無料枠と課金を混同しない

- **fal のブラウザ（sandbox / playground）**: サインインで **5本/日まで無料**、1本最大15秒、音声付き、24時間ローリングリセット（[H3 Max ページ](https://fal.ai/minimax-h3-max)）。**API 呼び出しは常に課金で、無料枠は無い。**
- **Gemini API の Veo 3.1**: Free Tier は「Not available」（[Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing)）。
- **WaveSpeed**: 無料枠の額・適用は未確認。公式で確かめる。
- 料金はプロモ価格と通常価格が混在し、動画編集系（例: `bytedance/seedance-2.0/video-edit`）は**入力秒+出力秒の合算で課金**されることがあるため、実行前に該当 model page で確認する。

## 手順

### 1. 入力と設定を決める

- **9:16 で作る場合、開始画像の縦横比に依存する経路が多い**: fal H3 Max i2v・MiniMax 公式 i2v・WaveSpeed i2v は**出力キャンバスが開始画像の縦横比を踏襲**する。9:16 の開始画像（現物写真を縦にトリミングするか、Image 経路で生成）を先に用意する。
- text-to-video など縦横比を指定できる経路では、明示する（下の表）。
- **尺は最初は最短クラス（4〜5秒）で1本**。うまくいかないなら prompt を直してから次の1本。

### 2. prompt を書く（コピー例）

実写真を基準フレームにした短いカット:

```
Slow, subtle push-in on the storefront in this photo. A pedestrian passes,
the awning moves slightly, reflections shift on the window glass.
Keep the signage, colors, proportions, and people exactly as in the photo.
No text changes, no new objects. Natural daylight. Ambient street sound only.
```

- 指示は「動き」に絞り、**文字・金額・看板の文言は書かない**（生成が壊す。載せるなら HyperFrames 側）
- 場所の固有描写は現物どおりと明示する
- H3 系・Veo は音声も生成する。不要ならその旨を書く

### 3. 送信 → 待機 → 取得

**fal（主経路）** — JS client（[公式 API ドキュメント](https://fal.ai/models/minimax/h3-max/image-to-video/api) の例に基づく）:

```js
import { fal } from "@fal-ai/client";
// FAL_KEY は環境変数から自動で読まれる。subscribe は完了まで待って結果を返す
const result = await fal.subscribe("minimax/h3-max/image-to-video", {
  input: {
    prompt: "…上の prompt…",
    image_url: "https://…/first-frame.jpg", // 開始画像（縦横比が出力に踏襲される）
    duration: 5,                            // 既定 5（秒）
    resolution: "768P",                     // 既定 768P。480P / 768P / 1080P
    prompt_expansion_mode: "balanced",      // disabled / balanced(既定) / quality
  },
  logs: true,
});
console.log(result.data.video.url);   // ここで取得
```

- 非同期で回したいときは `fal.queue.submit` → `fal.queue.status` → `fal.queue.result`（公式ドキュメントの Queue 節）

- `duration` の出力は要求より最大 ~0.7秒長くなることがある（課金は実際の出力秒数基準）
- `image_url` を省略すると text-to-video として扱われ 16:9 になる
- 最終フレームを固定したい場合は `end_image_url`、参照素材で人物・スタイルを揃えたい場合は `minimax/h3-max/reference-to-video`（`reference_image_urls` / `reference_video_urls` / `reference_audio_urls`、合計12ファイル・合計15秒まで）

### 4. 確認（実物と照合）

- [ ] 出力のアスペクトが意図どおりか（9:16 経路で開始画像の縦横比が効いているか）
- [ ] 実物写真と並べて、建物・物・人物・配色が一致するか。崩れていたら prompt で絞る
- [ ] 文字・金額・看板が壊れていないか、実在場所が変わっていないか（あれば不採用）
- [ ] 課金実績が予算内に収まっているか（送信前に確認した料金と実績を比べる）

## 尺・縦横比の制約（確認日 2026-10-08）

| 経路 | 尺 | 縦横比 | 備考 |
| --- | --- | --- | --- |
| fal `minimax/h3-max/image-to-video` | 5–15秒（既定5、+~0.7秒まで） | 出力は開始画像に追従 | 480P/768P/1080P（既定 768P） |
| fal `minimax/h3-max/text-to-video` | 5–15秒 | `21:9/16:9/4:3/1:1/3:4/9:16` | 画像なしなら 16:9 |
| fal `minimax/h3-max/reference-to-video` | 5–15秒 | `adaptive` 他 | 参照は合計12ファイル・15秒まで |
| WaveSpeed `minimax-h3/*`（自社ホスト） | 3–15秒（フレームグリッドで ~5.2秒等に丸め） | 出力は開始画像に追従 | 480p/540p/768p/1080p（既定 480p） |
| fal `fal-ai/veo3.1/fast/image-to-video` | `4s/6s/8s`（既定 8s） | `auto/16:9/9:16` のみ | 入力画像は 16:9/9:16・720p+、それ以外は切り落とし |
| Gemini `veo-3.1-*` | 4/6/8秒。**1080p・4k・参照画像・拡張を使うと 8秒のみ** | `16:9`(既定) / `9:16` | 720p 既定、24fps、音声常時生成 |
| MiniMax 公式 `MiniMax-H3` | 4–15秒 | i2v は常に adaptive（**入力画像が決める、ratio 指定は無視**） | 768P / 2K |
| MiniMax 公式 `MiniMax-H3-Max` | 5–15秒（4秒は不可） | 同上 | 480P / 768P（2K 不可） |

## 戻り先

- 現物が保てない・実在場所の改変が出る → **実写・原写真の編集**に戻る（生成を使わない）
- 文字・金額・図表・字幕、再現できる編集・合成、長い構成 → **HyperFrames（Video B）**
- 有料が合わない → fal ブラウザの無料枠、下位解像度、別経路の料金を確認する
