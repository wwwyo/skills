# Cloudflare: AI Gateway の支出制御と入力上限

金額・制限・プラン別機能は変わるので、設定の前に出典の公式ドキュメントで再確認する。

- Workers の request body 上限は Workers Paid 契約ではなく **zone の plan** で決まる。Free/Pro は 100 MB。製品上限をアプリの受入上限としてそのまま使わず、upload/API ごとに小さい上限を設ける。
- AI Gateway の Spend limits は既知のモデル料金に基づく累計費用を window ごとに追跡し、超過後の request を provider へ送る前に `429` で拒否する。Unified Billing と BYOK の両方が対象。Settings > Spend limits または API で設定する。
- **厳密な請求上限ではない**。費用は request 完了後に記録され、eventually consistent なため同時実行で一時的に超過する。料金推計も best effort。対象モデルの価格認識と、gateway を迂回する経路がないかを確認し、同時実行数・最大 token・アプリ側 quota と組み合わせる。
- Access の user subject 付き request では、Gateway が付ける `cf.user_id` を metadata dimension の Split by value にすればユーザーごとの予算になる。Service token request には `cf.user_id` が付かない。client が任意に申告する user ID と混同しない。

出典: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)、[AI Gateway spend limits](https://developers.cloudflare.com/ai-gateway/features/spend-limits/)、[AI Gateway Access](https://developers.cloudflare.com/ai-gateway/configuration/cloudflare-access/)（確認 2026-10-08）。

- Gateway の rate limit（期間ごとの request 数）と Spend limits（費用）を併用し、認証を必須にする。既定の gateway endpoint を使うバックエンドは Authenticated Gateway を有効にして長期 key をサーバー側だけへ置く。手元の実験は Access-protected custom domain を使い、有効な Access JWT を送るため gateway key は併送しない。既定 endpoint は custom domain の Access policy では保護されない。
- BYOK は upstream provider の key と請求を別管理する。Unified Billing は対応モデルの provider key 管理を不要にし、費用を Cloudflare 側へ集約するが、認証・流量・支出制御は引き続き必要。

出典: [Gateway authentication](https://developers.cloudflare.com/ai-gateway/configuration/authentication/)、[Gateway rate limits](https://developers.cloudflare.com/ai-gateway/features/rate-limiting/)、[Unified Billing](https://developers.cloudflare.com/ai-gateway/features/unified-billing/)（確認 2026-10-08）。

- **Workers AI binding のキャンセルは伝播しない** — 呼び出し側を abort・timeout しても binding 側の推論は走り切る（課金と log に残る）

手元の AI Gateway 利用設定は [dev-env の AI Gateway 設定](https://github.com/wwwyo/dotfiles/blob/main/.agents/skills/dev-env/references/cloudflare.md)を参照する。
