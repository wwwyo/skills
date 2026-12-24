# Vercel: 公開入口・保護・firewall

各節は 2026-10-08 に公式 docs で確認した。料金表の転記ではなく、設定ミス・誤認を防ぐ制約を中心に置く。

## 入口と保護範囲

出典: [Generated URLs](https://vercel.com/docs/deployments/generated-urls) / [Deployment Protection](https://vercel.com/docs/deployment-protection) / [Automation bypass](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation)

- **生成 URL は保護を設定しなければ公開**。`<project>-<hash>-<scope>.vercel.app`（commit 単位）・`<project>-git-<branch>-<scope>.vercel.app`（branch 最新）・`<project>-<scope>.vercel.app`（production 最新）など複数の URL が同じ deployment を指す。custom domain を足しても生成 URL は残るので、custom domain だけ守ればよいわけではない
- **保護は「method（Vercel Authentication / Password / Trusted IPs / Passport）× scope（保護する URL 群）」の組み合わせ**。scope として Standard Protection（production domain 以外すべて）と All Deployments（production domain 含む全部）がある。**Standard Protection でも production の生成 URL は守られる** — `VERCEL_URL`/`VERCEL_BRANCH_URL` で production 内部に fetch していると公開前提が崩れて 401 系になるので、リクエストが来た domain を使うよう書き換える必要がある
- Password Protection は Pro で $20/月・project 単位（Hobby 不可）、Trusted IPs・Passport は Enterprise 専用。production のみを守る設定は Trusted IPs ＝ Enterprise でしかできない
- **Protection Bypass for Automation**（全 plan）: project ごとの secret を `x-vercel-protection-bypass` header または同名 query param で送ると全 deployment の保護を bypass できる。webhook 等 header を持てない相手は URL に secret が載る — **ログ・履歴に残る経路なので header を優先**し、漏れたら secret を再生成する。deployment では選択した secret が `VERCEL_AUTOMATION_BYPASS_SECRET` の System env に入る。build log では常に redact される。複数 secret を tool ごとに分けられる。更新・削除後は古い deployment の env 値が無効になるため、新しい値で redeploy する。共有 secret を frontend や repo に配布しない
- team 設定で新規 project の保護デフォルトを決められる（None も選べるので、作られた project が無防備にならないか team 側を見る）

## Firewall / rate limit / Bot 対策

出典: [Firewall](https://vercel.com/docs/vercel-firewall) / [WAF Rate Limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) / [Bot Management](https://vercel.com/docs/bot-management)

- 実行順序は固定: DDoS mitigation（全 plan 無料・自動）→ IP blocking → WAF custom rules → managed rulesets。期待と違う評価順で悩まないこと
- **rate limit のカウンタはリージョン単位**。同一 key が複数リージョンから来ると設定値を超えて通る — 「グローバルで N req/min」を期待すると過小評価する。Fixed window は全 plan、Token bucket は Enterprise のみ。Hobby は project あたり 1 ルール、Pro は従量課金（料金はリージョン別）
- **Bot protection ruleset は既定 Off**で、有効化してもまず log モードにして効果を見る。JS challenge を出すので、API client・webhook・curl 系の正規トラフィックを自分で塞ぎうる — 信頼済みの機械トラフィックには bypass action の custom rule を先に用意する。AI bots ruleset も既定 Allow（無評価）で、deny を明示しないと AI crawler は通る
- **Cloudflare 等の reverse proxy を前に置くと Bot Protection は正しく機能しない**（検出シグナルが隠れ、proxy の IP ローテーションで再 challenge が多発）。front に別 CDN を噛ませる構成では Vercel 側の bot 対策に頼らない
