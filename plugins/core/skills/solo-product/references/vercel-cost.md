# Vercel: 課金の停止と Functions の制限

各節は 2026-10-08 に公式 docs で確認した。料金表の転記ではなく、設定ミス・誤認を防ぐ制約を中心に置く。

## Spend Management（課金ストップ）

出典: [Spend Management](https://vercel.com/docs/spend-management)

- **「spend amount の設定」自体は何も止めない**。通知・webhook・Pause Production Deployments のうち pause を ON にしないと従量課金は止まらない（Pro / Enterprise Flex Commit のみ、Hobby には無い）
- **課金チェックは数分ごとで連続ではない**。超過検出から pause まで数分の遅延があり、その間も課金が伸びる — 厳密な hard cap にはならないため、予算より低い閾値とアプリ側の制限を組み合わせる。pause 対象は **全 project の production deployment だけ**で、AI Gateway の API key 利用・v0 課金は止まらない
- pause は project ごとに手動 resume が必要。spend amount を上げても自動では戻らない。visitor には `503 DEPLOYMENT_PAUSED` が出る
- 通知は 50/75/100% の閾値で web/email（100% で SMS も可）、SMS の通知設定はユーザー個人単位で、Owner/Billing 権限の各利用者が設定する
- 対象は metered resource のみで、seat・Marketplace 等の月額 add-on は含まない。billing cycle 途中で現在の spend より低い額を設定すると次回チェックで即 pause される

## Functions の制限と計量

出典: [Functions Limits](https://vercel.com/docs/functions/limitations)

- **maxDuration**: Fluid compute 有効時はデフォルト 300s が全 plan 共通。無効な既存プロジェクトは別の上限・既定値なので、有効状態を先に確認する。Hobby は 300s が上限、Pro/Ent は 800s まで GA、1800s は Beta（runtime 版数制約あり、Secure Compute/Static IPs では使えない）。「timeout した」= 504 `FUNCTION_INVOCATION_TIMEOUT`。無制限が要る処理は Vercel Workflows 側の設計
- **request/response body はともに 4.5MB 上限**（413 `FUNCTION_PAYLOAD_TOO_LARGE`）。アップロード系は Function 経由にせず Blob 等への direct upload にする
- 計量は **active CPU time + provisioned memory time**。Edge runtime は 25s 以内に応答を開始しないと streaming 継続できない（合計 300s まで）
- env var の合計サイズは deployment あたり 64KB（edge runtime の function/Middleware は 1 変数 5KB まで）
