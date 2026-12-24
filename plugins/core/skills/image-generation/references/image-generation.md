# Image generation

画像生成・1枚の編集・複数画像の合成の詳細。入口は [SKILL.md](../SKILL.md)。

**優先順位付きの2経路**（いずれも新規生成・1枚の編集・複数画像の合成に対応）:

| 経路 | 使う場面 | key |
| --- | --- | --- |
| **A: ブラウザ ChatGPT** | 第一選択。ログイン済みアカウントの無料枠で生成する | 不要（認証は本人の既存ログイン） |
| **B: OpenRouter `generate_image.py`** | A が使えないとき（未ログイン・上限等） | `OPENROUTER_API_KEY`（global mise に age 暗号化で登録済み） |

## 経路 A — ブラウザ ChatGPT（第一選択・無料枠）

ブラウザの ChatGPT で画像を生成する。**ログイン済みアカウントの利用可能な無料枠・既存契約内の枠を使い、追加購入しない**。隠し API・認証情報は使わない。

- 編集・合成は、送信の前に参照画像を chat に添付する。添付できなければ経路 B へ
- 送信はボタンの click で行う。Enter だけでは送信されないことがある
- 完了は、「画像作成中」の表示が消えて画像が 1 枚増え、増えた画像の `naturalWidth` が 0 より大きいことで確かめる
- 保存は UI の download を使う。無ければ画像の `src`（blob URL）をページ内で fetch して保存し、base64 を会話に出さない
- 保存した画像を目で見て確かめ、prompt・provider・日付・生成イメージである旨を metadata に残す
- 未ログインや MFA は、本人がその場で操作できるなら認証だけを引き継ぐ。本人がいない、上限に達した、ブラウザにつながらないときは経路 B へ
- 実在の場所では、生成イメージと現地の写真を混同しない

## 経路 B — OpenRouter

```bash
uv run {baseDir}/scripts/generate_image.py \
  --prompt "Replace the sky with a dramatic aurora" \
  --input-image input.jpg \
  --filename aurora.png
```

新規生成は `--input-image` を省く。合成は `--input-image` を 3 枚まで重ねる。

### Model selection

Default to the cheapest model. Only step up when the user asks for quality or the default result is not good enough.

| `--model`                            | Price (input / image output per 1M) | Resolutions  | When            |
| ------------------------------------ | ----------------------------------- | ------------ | --------------- |
| `google/gemini-3.1-flash-lite-image` | $0.25 / $30                         | 1K           | Default         |
| `google/gemini-nano-banana-3`        | $1.50 / $30                         | 1K, 2K, 4K   | Quality matters, or 2K/4K |

Other OpenRouter image models can be passed to `--model` as-is. `google/gemini-3.1-flash-image`（Nano Banana 2）は image output が $60、`google/gemini-3-pro-image`（Nano Banana Pro）は $120 と高く、どちらも Nano Banana 3 が後継にあたる。

価格は変動するので、実行前に [OpenRouter の model ページ](https://openrouter.ai/models) で単価を確認する。

### Pitfalls

- `--resolution` is `1K` (default), `2K` or `4K`, and support depends on the model.
- `--filename` is relative to the current directory. Point it at the folder the user asked for, or `~/Desktop` when they named none.
- The saved extension follows the returned MIME type, so a `.png` request may be written as `.jpg`. Use the path printed in `MEDIA:`, not the one passed in, and do not read the image back into the reply.
- `assets/SYSTEM_TEMPLATE` holds an optional system prompt.
- `OPENROUTER_API_KEY is not set`: run through `mise exec --`, since the key lives in mise.
- HTTP 401: the key is invalid or has no credits. HTTP 429 or a timeout: retry once after 30 seconds, then report it.
