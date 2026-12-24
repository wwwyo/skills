---
name: video-generation
description: "動画を作る。流す場所（宣伝・解説・発表の中で流す）を先に決め、生成AIの短いカット（fal・WaveSpeed・Google Veo）か HyperFrames か、その併用を選ぶ。"
disable-model-invocation: true
---

# Video generation

実課金・素材アップロード・実生成は、オーナーが明示的に許可するまで行わない。それまでの検証は `--help`・dry-run・公開 schema の読解で行う。

| やりたいこと | 経路 |
| --- | --- |
| テキスト→動画、実写真を基準にした短いカット、必要時の実写編集 | **Video A** — 生成AI（[references/generative-ai.md](references/generative-ai.md)） |
| demo / product launch / motion graphic、図・字幕・数値、再現できる編集・合成 | **Video B** — HyperFrames（下節） |
| 生成したカットを1本に組み立てる | **併用** — A で撮影単位を作り、B で組み立てる |

ナレーションを付けるときは [audio-generation](../audio-generation/SKILL.md) を読む。

## 動画は流す場所から決める

台本・構成を書く前に**どこで流すか**（宣伝／解説／発表の中で流す）を決める。通りごとに場面の切り替えの基準・動き・音の扱いが逆になるため。依頼に流す場所が無ければ一度だけ聞く。三通りのどれにも当てはまらない動画は依頼者の目的に合わせて構成する。通りの決め方と通りごとの確認項目は [references/video-by-destination.md](references/video-by-destination.md)。

## Video A — 生成AI

**使いどころ**: 実写に見せる短いクリップ、実写真からの image-to-video、テキスト→動画、必要時の実写編集。

名前付きの利用経路は次の3つ。**同一モデル名でもホストが違えば別モデル・別単価として扱う**。key は global mise に age 暗号化で入っている（値は表示しない）:

1. **fal（主経路）** — `FAL_KEY`（登録済み）。MiniMax H3 / H3 Max（`minimax/h3-max/*`）、Veo 3.1（`fal-ai/veo3.1/*`）等。既定はこちら
2. **WaveSpeed（代替）** — `WAVESPEED_API_KEY`（**未登録**。選んだときに `mise set --age-encrypt` で登録する）。`wavespeed-ai/minimax-h3/*` は **open-weights 版 MiniMax H3 の WaveSpeed 自社ホスト**で、fal の H3 Max（fal が post-train した variant）とは**同一モデル・同一料金として扱わない**。**利用は console（Web）のみ確認済み — API 利用は未確認（reference の備考参照）**
3. **Google Veo API（代替）** — `GEMINI_API_KEY`（登録済み）。Gemini API の `veo-3.1-*`。Google の課金・尺制約に置きたいとき

進め方の原則:

- 実写真を基準フレームにして、**小さな動きを短いカット**で作る。1本を長く任せない
- 生成後は実物と照合する（場所・物・人物・配色が写真と一致するか）
- **文字・金額・固有の表示は生成映像に任せない**。必要なら HyperFrames（Video B）で重ねる
- **実在場所の架空改変を避ける**。現物が保てなければ**実写・原写真の編集へ戻す**
- 実行前に**料金・無料枠を公式で確認**する（プロモ価格と通常価格、動画編集系の入力課金に注意）。GUI/ブラウザの無料枠と API 課金を混同しない
- 無料枠は「確認できたもの」だけ使う。額や適用が未確認なら断定せず、公式で確認する
- 新しいモデル = 目的への最適ではない。無料/低コスト優先で、ユーザーの予算を厳守する（予算が厳しいときの例: 有料生成の合計上限を先に決めてから無料枠と短いカットで試す。この上限は案件ごとの例であって、この skill の固定手順ではない）

手順・コピペ可能な prompt/command 例・尺/縦横比の制約は [references/generative-ai.md](references/generative-ai.md)、fal 以外の経路は [references/generative-ai-alternatives.md](references/generative-ai-alternatives.md) を読む。**この repo に動画生成 CLI は無い** — reference のコピペ可能な例（curl / JS client）をそのまま使う。

## Video B — HyperFrames

key 不要。

1. cwd を `~/src/github.com/wwwyo/hyperframes`（HyperFrames の fork）にして `/hyperframes` skill から入る。checkout が無ければ `ghq get wwwyo/hyperframes` で clone する
2. `/hyperframes` のルーティング表に従って適切な workflow を選ぶ
3. 既存プロジェクトの inspect / preview / render も同じ入口

製品プロモーション動画の動き・構成の参考には [video-shotcraft](https://github.com/Vincentwei1021/video-shotcraft) のショットカード（`references/shots/`）と [ギャラリー](https://vincentwei1021.github.io/video-shotcraft/) を見る。実装は Remotion なので、HyperFrames で書き直して使う。

HyperFrames の実装・workflow の中身をこの skill に複製しない。必要な手順は都度 `/hyperframes` 側で読む。

## 併用

生成AIのカット（Video A）を素材として、HyperFrames（Video B）で組み立てる:

- A で撮影単位の短いクリップを複数作り、B の workflow に読み込んで図・字幕・数値・編集・音を載せる
- 文字や金額が絡む演出は B 側で行う（A に描かせない）
- 素材の sourcing / 生成の扱いは HyperFrames の `/media-use` 側の責務なので、B の案内に従う
