# Cloudflare の公開チェックリスト

使う機能の項目だけを確かめる。設定の手順・料金・上限はリンク先の公式 docs を見る。

## 入口

- [ ] workers.dev を config（`cloudflare.config.ts` は `workersDev: false`、Wrangler は `workers_dev`）で[閉じた](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)。custom domain を付けても残り、dashboard だけで閉じると次の deploy で復活する
- [ ] [Version URL](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/) と [Previews](https://developers.cloudflare.com/workers/previews/) を [Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) で守った。workers.dev とは別の設定で、既定で公開
- [ ] Access の policy はメールアドレスの完全一致。`email_domain` に `gmail.com` を書くと事実上の公開になる
- [ ] preview が本番の DB・secret に届かない。service binding は何も書かなくても本番を呼ぶ
- [ ] Access 配下の API をブラウザから呼ぶなら [CORS](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/cors/) を設定した。preflight に cookie が付かず 403 になる

## https（zone で最初のホスト名を公開するとき）

- [ ] [Always Use HTTPS](https://developers.cloudflare.com/ssl/edge-certificates/additional-options/always-use-https/) が on。off だと http でも 200 が返る
- [ ] https の配信を確かめてから [HSTS](https://developers.cloudflare.com/ssl/edge-certificates/additional-options/http-strict-transport-security/) を入れた。`includeSubDomains` は全サブドメインに効き、`preload` の取り消しは数か月かかる

## abuse

- [ ] スキャナーの path（`/.env`・`/.git/`・`/wp-`・`.php` など）を [WAF custom rule](https://developers.cloudflare.com/waf/custom-rules/) で zone ごとに block した。`/.well-known/`・`/cdn-cgi/` と、PHP や WordPress を実際に動かす host は除く
- [ ] 高い処理の前に、[WAF](https://developers.cloudflare.com/waf/rate-limiting-rules/) か [Worker の binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) で流量を絞った。Worker の中で弾いても課金される
- [ ] 厳密な上限は Durable Object か D1 の transaction で数えている。rate limit は拠点ごとの概算で、KV は並行更新を取りこぼす
- [ ] [Turnstile](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) は server 側の Siteverify まで呼び、`hostname` と `action` も照合した。test key が本番に残っていない
- [ ] 機械のアクセスを受ける zone で Bot Fight Mode を使っていない

## 課金

- [ ] 自分で止める手段（kill flag で 503、入口の閉鎖、外部 key の revoke）がある。[Budget alerts](https://developers.cloudflare.com/billing/manage/budget-alerts/) は通知だけで止めない
- [ ] [`limits.cpu_ms`](https://developers.cloudflare.com/workers/platform/limits/) を設定した。Paid は request が無制限なので、暴走がそのまま請求になる
- [ ] 認証のある route は fail closed。Free の日次枠を超えると、fail open は Worker ごと素通しになる
- [ ] 静的サイトは entrypoint の無い [assets だけの Worker](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)。entrypoint か `run_worker_first` があると、存在しない path への要求も課金される
- [ ] AI Gateway は認証を必須にし、[Spend limits](https://developers.cloudflare.com/ai-gateway/features/spend-limits/) とアプリ側の上限を併用した。記録が遅れるので同時実行で超える
- [ ] [rollback](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) で rotate 前の secret が復活しないか見た。routes・Access・保存データは戻らない

## 設定と deploy

- [ ] config の外にある設定（Access・WAF・Turnstile・Budget alerts・secret）の管理場所を repo に書いた。config にある項目は、deploy のたびに config の値へ戻る
- [ ] R2 を使うなら、支払い方法の登録を本人に確認した。無いと `error 10042` を返し続ける
- [ ] 本番の配信に `r2.dev` を使っていない
- [ ] Workers Builds の `watch_paths` に共有の依存を入れた。結果は GitHub の check に出ない

手元の AI Gateway の設定は [dev-env](https://github.com/wwwyo/dotfiles/blob/main/.agents/skills/dev-env/references/cloudflare.md) を見る。
