# Vercel: env・rollback・設定の正本

各節は 2026-10-08 に公式 docs で確認した。料金表の転記ではなく、設定ミス・誤認を防ぐ制約を中心に置く。

## env / secret / preview 分離

出典: [Environment variables](https://vercel.com/docs/environment-variables) / [Config and Secret](https://vercel.com/docs/environment-variables/sensitive-environment-variables)

- env var は **Production / Preview / Development / Custom environments のスコープ単位**で、Preview はさらに branch 指定で上書きできる（branch 固有値が同名の汎用 Preview 値を上書き）。**preview 用の DB・API key を分ける仕組みはこの env scope で自分で張る** — Vercel が preview を自動で分離するわけではない。本番値を Preview に scope しないのが最低ライン
- 型は **Config（保存後も閲覧可）/ Secret（write-only、再表示不可）**。Secret の key 名は後から編集不可・Config へ in-place 変換不可。Secret 値が 32 文字以上なら build log で `[REDACTED]` 化される（32 文字未満の短い secret は redact 対象外なので注意）
- **env var の変更は既存 deployment に適用されない** — 新規 deployment で初めて効く。ローテーションしただけでは稼働中の値は変わらない
- Marketplace integration が注入する env var は connection の scope に従う。Custom environment は provider に preview 値があればそれを、なければ default の secret を使う — 分離したつもりでも共有 credential が降り得るので、provider の default 値と実際の接続先を確認する

## rollback

出典: [Instant Rollback](https://vercel.com/docs/instant-rollback)

- Instant Rollback は **deployment（build 成果物とその時点の env var スナップショット）を指す alias の付け替え**で、プロジェクト設定や現在の env var 値は巻き戻らない。rollback 後の deployment は「その時点の env var」で動くので、rollback 時に rotate 済みの secret が旧値に戻る事故がありうる
- rollback 後は **production domain の自動割当が止まる** — production branch に push しても本番に反映されない。復帰は「別 deployment を promote」する Undo Rollback で、元に戻す操作は別途必要
- custom alias は rollback 対象に含まれない（project の domain 設定と別物）。cron jobs は rollback 先の deployment 時点に戻る
- Hobby は直前の deployment にしか戻せない。Pro/Ent は production に alias された全 deployment が対象

## vercel.json / CLI vs dashboard

出典: [Project Configuration](https://vercel.com/docs/project-configuration) / [vercel.json](https://vercel.com/docs/project-configuration/vercel-json) / [WAF Custom Rules](https://vercel.com/docs/vercel-firewall/vercel-waf/custom-rules)

- file 系（`vercel.json`/`vercel.ts` など、1 project につき 1 つ）が書けるのは build/routing/functions/cron など。domains・Deployment Protection・Spend Management 等は、この build/routing 設定ファイルと別に dashboard/API/CLI で管理する。secret は repo に値を書かず provider の環境設定へ注入する。「vercel.json を見れば全設定が分かる」とは扱わず、外部 state の正本と変更経路も記録する
- 優先順位は一方向ではない: `buildCommand`/`installCommand`/`outputDirectory`/`devCommand`/`framework`/`ignoreCommand`/`regions` は **vercel.json が dashboard の Project Settings を上書きする**。逆に **Fluid compute 有効時は function の memory を vercel.json に書けず dashboard 設定が正**（vercel.json では `functions.maxDuration` だけ上書き可）。項目ごとにどちらが正本か変わるので両方を確認する
- WAF の宣言は `vercel.json` の `routes[].mitigate` でもできるが、対応 action は `challenge`/`deny` のみ。`log`/`bypass`/`rate_limit`/`redirect` まで含む管理は dashboard/API/CLI/Terraform を使う。全 WAF state を `vercel.json` へ移せるわけではない。管理面を混ぜるとどこが正か分からなくなるので経路を一本化する
- ローカルの secret は mise+age で管理し、CLI の pin は [mise](https://github.com/wwwyo/dotfiles/blob/main/.agents/skills/dev-env/references/mise.md)を参照する

## 設定後の検証

- 未ログインの HTTP client で custom domain・production 生成 URL・preview URL をそれぞれ呼び、指定した protection scope と一致するかを見る。protected endpoint を自動テストする場合も bypass secret をログへ出さない。
- preview の env scope と接続先 DB を確認する。環境名だけで本番 resource への到達を否定しない。
- Spend Management は通知先だけでなく Pause Production Deployments の有効状態と停止対象を確認する。本番を止める実試験は通常の文書調査では実行しない。
