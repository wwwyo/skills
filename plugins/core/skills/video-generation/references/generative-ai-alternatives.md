# 代替経路（WaveSpeed・Google Veo API）

fal を使わないときに読む。料金・schema は変動するので、実行前に公式の出典を再確認する（確認日 2026-10-08）。

## WaveSpeed

**H3 は WaveSpeed の自社ホスト版**（`wavespeed-ai/minimax-h3/*`）で、fal の H3 Max とも MiniMax 公式とも、解像度・単価・尺の制約が違う。

- **利用は console（Web）のみ確認済み。** [model page](https://wavespeed.ai/models/wavespeed-ai/minimax-h3/image-to-video) で prompt・開始画像・解像度・秒数を設定して Generate し、結果をダウンロードする
- API での利用は未確認。試すなら、model page の API タブか `llms.txt` の送信〜ポーリング例に従う。key は `WAVESPEED_API_KEY` で、未登録なので、使うと決めたときだけ `mise set --age-encrypt` で登録する（値を平文で表示しない）:

```bash
mise set --age-encrypt WAVESPEED_API_KEY='…'
```

  登録後は**値を出さずに「設定済みか」だけ**確認する（`mise env` は復号値を全部並べてしまうので使わない）:

```bash
mise x -- sh -c '[ -n "${WAVESPEED_API_KEY:-}" ] && echo "WAVESPEED_API_KEY: set"'
```

## Google Veo API

REST（[公式ドキュメント](https://ai.google.dev/gemini-api/docs/veo) の例に基づく。text-to-video の形。image-to-video は同ドキュメントの `image` フィールド / Python SDK の `image=` を使う）:

```bash
operation_name=$(curl --silent --show-error --fail-with-body \
  "https://generativelanguage.googleapis.com/v1beta/models/veo-3.1-fast-generate-preview:predictLongRunning" \
  -H "x-goog-api-key: ${GEMINI_API_KEY}" -H "Content-Type: application/json" -X POST \
  -d '{"instances":[{"prompt":"…"}],
       "parameters":{"aspectRatio":"9:16","durationSeconds":"4"}}' | jq -r '.name // empty')
[ -n "$operation_name" ] || { echo "submit failed" >&2; exit 1; }

deadline=$(( $(date +%s) + 600 ))   # 打ち切り時刻（例: 10分）。超えたら失敗として止まる
while :; do
  [ "$(date +%s)" -ge "$deadline" ] && { echo "polling timed out: $operation_name" >&2; exit 1; }
  r=$(curl --silent --show-error --fail-with-body \
    -H "x-goog-api-key: ${GEMINI_API_KEY}" \
    "https://generativelanguage.googleapis.com/v1beta/${operation_name}") \
    || { echo "poll failed" >&2; exit 1; }               # HTTP エラーで止める
  err=$(jq -r '.error.message // empty' <<<"$r"); [ -z "$err" ] || { echo "$err" >&2; exit 1; }
  [ "$(jq -r .done <<<"$r")" = "true" ] && break
  sleep 10
done
video_uri=$(jq -r '.response.generateVideoResponse.generatedSamples[0].video.uri // empty' <<<"$r")
[ -n "$video_uri" ] || { echo "no video in response" >&2; exit 1; }

# 取得は手動リダイレクトで行う。curl -L はカスタムヘッダをリダイレクト先へも
# 送りかねないので、リダイレクトを数え、HTTPS で Gemini 系 origin
# （*.googleapis.com）へのホップにだけキーを渡す。最後に 2xx で終える
url="$video_uri"
hops=0
while :; do
  case "$url" in https://*) ;; *) echo "refusing non-HTTPS URL: $url" >&2; exit 1 ;; esac
  host=$(python3 -c 'from urllib.parse import urlparse; import sys; print(urlparse(sys.argv[1]).netloc)' "$url")
  hdr=()
  case "$host" in *.googleapis.com) hdr=(-H "x-goog-api-key: ${GEMINI_API_KEY}") ;; esac   # 別ホストへキーは渡さない
  code=$(curl --silent --show-error -o out.mp4 -w '%{http_code}' "${hdr[@]}" "$url") \
    || { echo "download failed ($host)" >&2; exit 1; }
  case "$code" in
    2*) [ -s out.mp4 ] || { echo "empty body from $host" >&2; exit 1; }; break ;;
    3*) hops=$((hops + 1)); [ "$hops" -le 5 ] || { echo "too many redirects" >&2; exit 1; }
        url=$(curl --silent --show-error -o /dev/null -w '%{redirect_url}' "${hdr[@]}" "$url")
        [ -n "$url" ] || { echo "redirect without Location" >&2; exit 1; } ;;
    *)  echo "download failed: HTTP $code ($host)" >&2; exit 1 ;;
  esac
done
```

- **生成動画はサーバ側で2日で削除される**（公式記載）。2日以内にダウンロードする
- Veo は SynthID で透かしが入る
