# Cloudflare: config と dashboard state の境界・CLI

金額・制限・プラン別機能は変わるので、設定の前に出典の公式ドキュメントで再確認する。

- `cloudflare.config.ts`（cf）/ wrangler.toml で管理できる: Worker コード・routes・custom domain・workers_dev・preview_urls・bindings・limits・vars 等。**config にある項目は、deploy すると宣言値へ寄せられる** — dashboard で変えても次回 deploy で戻る（[公開入口](cloudflare-entry.md) の workers_dev が典型）。desired state は config 側に書く。
- config で管理できない・別管理の state: Access application・service token・WAF custom rule・Turnstile widget・Zero Trust 設定・Budget alerts・deploy された secret 値。これらは API/dashboard の操作対象。`cloudflare.config.ts` に書けないからと宣言できるとは限らない — 「管理対象外であること」をプロジェクトの docs に明記する。
- Wrangler にだけある設定と cf にだけある設定があるので、プロジェクトがどちらで deploy するかを確認してから config を書く。未移行 Wrangler プロジェクトに cf 前提の記述を足さない。
- secret の値そのものは config に書かない（`wrangler secret put` 相当の API / cf の secret 操作で入れる）。

## CLI・契約・デプロイ

- **`cf` は beta で未対応領域がある**（`tail`・secret の個別操作など）。未対応の操作は Wrangler に残す。`wrangler.jsonc` → `cloudflare.config.ts` への移行は `cf migrate` で機械的にできる
- **R2 の有効化には R2 subscription の追加が必要**（無料枠あり。有効化には支払い方法の登録が前提。Workers Paid 契約は不要 — 月 $5 は Workers Paid の最低料金で別の subscription）。subscription が無いアカウントでは API が `403 / error 10042`（`NotEntitled`）を返し続け、CLI 側では突破できない。10042 は KV namespace 不正等でも出る entitlement 汎用コード。支払い方法の登録はユーザー承認が要るので、R2 を使う設計では前提条件として早期に確認を上げる
- **公開データの配信は R2 public bucket 直配信 + CDN cache + rate limit で足りる**。ただし cache / rate limit / WAF / Bot Management は custom domain（bucket と同じ account に zone として追加した domain）必須 — `r2.dev` の公開 URL は rate-limit 付きの開発用で、本番配信には使わない。配信用 Worker を噛ませるのは「完成前の URL への直接アクセスを止めたい」等の制御が必要な場合だけ
- **Workers Builds の結果は GitHub Actions の check には出ない**。build の成否・ログは `cf builds` か Cloudflare ダッシュボードで確認する（Actions 側を待っても来ない）。`watch_paths` には worker のエントリだけでなく共有依存ファイル（shared packages・共通設定）も含める — 含まれない変更では build が skip される
