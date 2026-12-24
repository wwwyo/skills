# Cloudflare: Preview / Version URL を Access で守る

金額・制限・プラン別機能は変わるので、設定の前に出典の公式ドキュメントで再確認する。

用語: 旧「preview URLs」は **Version URLs** に改名（config キーは `preview_urls` のまま）。さらに別物として branch/PR ごとの隔離環境 **Previews**（`wrangler preview`、Wrangler 4.135.0+）がある。どちらも URL は公開される。

- Version URLs はデフォルトで `workers_dev` の設定に従う（workers.dev が disable なら Version URL もデフォルト disable）。**workers.dev disable と preview/version URL enable は別の設定** — `preview_urls = true` を明示した場合 workers.dev が無効でも preview 入口が開く。
- Version URL・Preview URL はデフォルトで公開。公開する前に Cloudflare Access でサインイン必須にする。設定はダッシュボード（Workers & Pages > Worker > Access、または overview の Protect all Workers）か Access applications API（self_hosted app の `destinations`）。
- 保護スコープの違い:
  - `preview_worker`（Worker 指定・preview のみ）/ `all_preview_workers`（アカウント全 Worker の preview）— **本番の traffic には認証を要求しない**。個人開発の既定はこれ。
  - `worker` / `all_workers`（production + preview 両方）— Worker の routes・custom domain・workers.dev・preview すべてに効く。公開サービスに `worker`/`All traffic` を付けると本番もログイン必須になるので用途を限定する。
  - hostname/path 単位の self-hosted Access app — `admin.example.com` や `example.com/internal/*` など部分公開に使う。その URL だけを守り、Worker 全体は守らない。
  - account 全体 Access 配下で特定 Worker だけ公開したい場合は、Worker-level の bypass ポリシーを付ける。
- 認証方式の選択: 個人なら policy は「Cloudflare アカウントのメンバー」が最も確実。メール条件を使う場合、`email_domain` はそのドメインの検証済みアドレスを持つ全員を許可する — `gmail.com` のような共有ドメインを指定すると事実上公開になる。自分だけなら Zero Trust 側でメールアドレス完全一致（`emails`）のポリシーにする。外部 IdP/OIDC・service token・複雑なポリシーは Zero Trust 側で高度設定。機械からのアクセス（CI・他サービス）は Service Auth ポリシー + service token（`CF-Access-Client-Id`/`CF-Access-Client-Secret` header）。**service token をクライアントアプリや公開リポジトリに埋め込まない** — 共有 token は全員が持つので制御にならず、漏洩時に全利用者を止められない。
- Worker 側は `ctx.access.getIdentity()` または JWT / `/cdn-cgi/access/get-identity` でサインイン済みユーザーを読める。
- 注意点:
  - Access のログインは `CF_Authorization` cookie で維持される。ブラウザの fetch が `credentials: "omit"` だと cookie が送られずログイン済みでも 403/302 になる — preview から API を呼ぶ SPA では `credentials: "include"` と cookie の SameSite/ドメインを確認。
  - preflight（OPTIONS）には cookie が付かないため Access が 403 を返す。Access app の CORS 設定で「Cloudflare に preflight 応答させる」または「OPTIONS を origin へ bypass」する（bypass するなら origin 側で CORS を強制すること）。
  - iframe・third-party cookie ブロック・Safari の挙動で Access cookie が送られないケースがある。Incognito での検証は避ける。
  - Turnstile の sitekey は hostname 紐付け — preview の hostname を widget の許可 hostname に含めるか、preview 用 widget を分ける（[Turnstile](cloudflare-abuse.md)）。
  - preview は本番と secret/リソースを分離する。Previews 機能では `previews` block で変数・secret・binding を別定義でき、Durable Object/container は自動で preview 専用になる。KV/D1/R2 などは preview 専用 resource を明示的に bind して分離する — 本番と同じ resource を bind した場合だけ共有される。service binding は例外で、Preview から本番 deployment を呼ぶ — config を書かなくても本番へ届く経路なので、preview では bind 先を変えるか外す。preview 入口が本番 DB に届く構成は「preview だから安全」ではない。
  - Version URLs は Durable Object 使用 Worker では生成されない。Version URL のログは Workers Logs/tail で見られない。
- 検証: 未ログインの別セッションで preview URL が Access ログイン or 403 になること、本番 URL が認証なしで応答すること（previews-only なら）。`curl` で GET と OPTIONS（preflight）の両方を確認する — `-I` は HEAD なので OPTIONS の挙動は確認できない。

出典: https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/、https://developers.cloudflare.com/workers/previews/、https://developers.cloudflare.com/workers/configuration/cloudflare-access/、https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/cors/、https://developers.cloudflare.com/cloudflare-one/access-controls/service-credentials/service-tokens/ （確認 2026-10-04）
