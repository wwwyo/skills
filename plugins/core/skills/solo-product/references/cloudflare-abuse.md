# Cloudflare: rate limiting と Turnstile

金額・制限・プラン別機能は変わるので、設定の前に出典の公式ドキュメントで再確認する。

## Rate limiting

課金はリクエストが Worker に届いて実行されると発生する。**Worker 内で弾く処理自体にも CPU/リクエスト課金が乗る**。高コスト処理（AI 呼出・重い計算）の前に、安い拒否をできるだけ前段に置く。

- **WAF rate limiting rules** — Worker 実行前に Cloudflare エッジで弾く。プラン差は 3 軸で分かれる（確認 2026-10-04）。ルール数: Free 1・Pro 2・Business 5（Enterprise 別途）。expression: Free は Path/Verified Bot のみ、Pro で Host/URI/Full URI/Query、Method/Source IP/User Agent は Business 以上。counting characteristics（何で数えるか）: Free/Pro は IP のみ、Business で IP with NAT support、Query/Host/Header/Cookie/ASN 等の key は Enterprise with Advanced Rate Limiting のみ。period: Free 10s・Pro 最大 1 分・Business 最大 10 分。重要な注意: **「正確に N リクエスト止める」仕組みではない** — counter 反映に最大数秒の遅延があり、data center 単位でカウントされる。絶対的な上限として扱わない。
- **Worker Rate Limiting binding** — Worker コード内から `env.X.limit({key})` で呼ぶ。key はユーザー ID・API key・tenant・path 等任意の文字列。period は 10 または 60 秒のみ。**カウンタは Cloudflare location 単位でローカル** — Sydney で 100/分を超えても他 location からは来る。global な厳密上限ではない。eventually consistent で「正確な会計」には使えないと公式が明記。dashboard に binding が出ないので、429 応答は Workers Logs / Analytics Engine で自分で観測する。IP を key にするのは非推奨（モバイル NAT で巻き込む）。
- 両者の使い分け: 単純な無差別アクセスの流量制御は WAF rule（エッジで止まり課金も減る）。「ログインユーザーごと」「課金が重い endpoint だけ」は binding で key 設計。分散攻撃・正規アカウントの大量呼出しは per-IP では防げない — ユーザー別 quota・全体 quota を別途設ける。
- rate limit は課金上限ではない。厳密な支出制御が必要なら、利用者別 quota・アカウント全体の日次/月次 quota・同時実行数制限・リクエスト body 上限・timeout・外部 API への fanout 制御・retry 回数・AI の最大 token を組み合わせる。quota の集計先は整合性を確認して選ぶ — KV は結果整合で原子的な read-modify-write がなく並行更新を取りこぼすため厳密な上限に使えず、厳密さが要るなら Durable Object（単一の強整合オブジェクト）や D1 の transaction で枠を先に確保する。増幅の分析は [共通の課金・abuse 設計](cost.md)。
- 検証: ローカル or preview で `limit()` が `{ success: false }` を返し Worker が 429 を返すこと。WAF rule の発動は zone の Security Events（Security > Events）で確認する。429 が返ってもログに記録されるか確認。

出典: https://developers.cloudflare.com/waf/rate-limiting-rules/、https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/ （確認 2026-10-04）

## Turnstile

人が書き込む・高コスト処理を呼ぶ公開フォームに入れる。**人間性確認であって、認証・権限・確実な支出上限ではない** — token を渡した人が大量に呼べば課金は増える（rate limiting と併用）。

- sitekey は公開前提（HTML に出る）。secret key はサーバー側のみ — Worker の secret として管理し、フロントエンド・拡張・公開 repo に置かない。
- Siteverify は外部 subrequest なので、安い rate limit を先に適用してから呼ぶ。token の有無・形式など外部送信しない検証は先にしてよい。偽 token の連打を検証 API への増幅にしないための順序。
- **server-side の Siteverify 呼出しは必須**。widget だけでは何も守れない: token は偽造できる・300 秒で失効・**1 回しか検証できない**（replay は `timeout-or-duplicate`）。
- Siteverify 応答の `success` だけでなく `hostname`（意図した domain で発行されたか）・`action`/`cdata` を検証する。`idempotency_key` を付ければ検証呼出しを安全に retry できる。
- 公開前に、開発用 test keys が本番に残っていないか確認する。test sitekey の `1x…`（常に pass）/`2x…`（常に fail）はどの domain でも動く。`3x…` は interactive challenge を強制するキーで、pass/fail 固定ではないので混同しない。本番 secret key は dummy token を拒否するため、本番 secret と dummy sitekey の混在は必ず fail する — それで検出できる。
- preview 環境は hostname が違うため、widget の Hostname Management に preview hostname を足すか preview 用 key を分ける。

出典: https://developers.cloudflare.com/turnstile/get-started/server-side-validation/、https://developers.cloudflare.com/turnstile/troubleshooting/testing/ （確認 2026-10-04）

## Bot Fight Mode

- **Bot Fight Mode は API client にも challenge を出し得る**。機械的アクセスを受け付ける zone では有効化しない — bot 対策は一律排除ではなく cache + rate limit で受ける（こちらも custom domain 必須）
