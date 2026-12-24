# Cloudflare: 公開入口（custom domain・workers.dev）

金額・制限・プラン別機能は変わるので、設定の前に出典の公式ドキュメントで再確認する。

## Custom domain

- Custom Domain は **その Worker を origin とする DNS レコード＋証明書を Cloudflare が自動発行する仕組み**。domain/subdomain の全 path がその Worker に向く。Workers & Pages > Worker > Settings > Domains & Routes から追加。
- Custom Domain と workers.dev は **同じ Worker への独立した入口**。custom domain に設定しても workers.dev へ転送・統合されない — 片方を公開してもう片方が残ったままだと、残った方が素通し入口になる。
- Route（`example.com/api/*` のような path 単位）と Custom Domain（host 全体、path 条件なし・wildcard 非対応）を混同しない。Worker を外部 origin の前段に置きたいなら Route、Worker 自体がサイトなら Custom Domain が推奨形。
- DNS レコード（CNAME で自分で張る方式）は Worker 向けでは不要 — Custom Domain が DNS と証明書を自動で作る。既存 CNAME がある hostname には作れない。生成される証明書は Advanced Certificate で、深いサブドメインも Universal SSL 非依存でカバーされる。Custom Domain 削除時に証明書は自動削除されない。
- 検証: `curl -sI https://app.example.com` が 200 と Worker の応答を返すこと、`https://<worker>.<subdomain>.workers.dev` の状態（有効か disable か）を別途確認すること。

出典: https://developers.cloudflare.com/workers/configuration/routing/custom-domains/ （確認 2026-10-04、doc updated 2026-09-29）

## 不要な workers.dev を閉じる

- 公開入口を custom domain に絞るなら `workers.dev` route を disable にする。disable は **入口を閉じるだけで Worker 自体も custom domain も止まらない**。
- Cloudflare 側（dashboard の Domains & Routes で Disable、または API/cf）と repo 側を両方揃える。揃えないと次回 deploy で復活する:
  - `cf`（cloudflare.config.ts）: `workersDev: false`
  - Wrangler（wrangler.toml/jsonc）: `workers_dev = false`
- dashboard だけで disable して config を書かないと、Wrangler deploy で `workers.dev` route が再有効化される（公式 Caution）。逆に `routes` を書いて `workers_dev` を省略すると `false` と推論される。
- `workers.dev` disable は Version URLs（旧 preview URLs）・Previews・Deployment URLs を disable **しない**。別設定なので [Preview の保護](cloudflare-preview.md) を見る。
- 検証: `curl -sI https://<worker>.<subdomain>.workers.dev` が 404/エラーになること、custom domain は生きていること。deploy 後に再確認。

出典: https://developers.cloudflare.com/workers/configuration/routing/workers-dev/ （確認 2026-10-04、doc updated 2026-09-22）
