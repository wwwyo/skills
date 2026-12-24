# Vercel の公開チェックリスト

使う機能の項目だけを確かめる。設定の手順・料金・上限はリンク先の公式 docs を見る。

## 入口

- [ ] 未ログインで custom domain・production の生成 URL・preview URL を呼び、意図どおり守られている。[生成 URL](https://vercel.com/docs/deployments/generated-urls) は既定で公開で、custom domain を足しても残る
- [ ] [Standard Protection](https://vercel.com/docs/deployment-protection) を使うなら、`VERCEL_URL` で自分を呼ぶコードが無い。production の生成 URL も守られて 401 になる
- [ ] [Automation bypass](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation) の secret を header で送っている。URL に載せるとログに残る

## abuse

- [ ] [rate limit](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) を全体の上限として扱っていない。リージョンごとに数える
- [ ] [Bot protection](https://vercel.com/docs/bot-management) は log モードで見てから有効にし、webhook や API client の bypass を先に用意した。既定は off で、AI bots も通る
- [ ] 前段に Cloudflare などの proxy を置くなら、Bot protection に頼っていない

## 課金

- [ ] [Spend Management](https://vercel.com/docs/spend-management) の Pause Production Deployments が on。金額の設定だけでは止まらない（Hobby には無い）
- [ ] 予算より低い閾値とアプリ側の上限を併用した。確認は数分ごとで、AI Gateway の課金は止まらない
- [ ] 4.5MB を超える body を [Functions](https://vercel.com/docs/functions/limitations) に通していない

## env と rollback

- [ ] 本番の DB・key が Preview の [env](https://vercel.com/docs/environment-variables) に入っていない。integration が入れる値は接続先まで見た
- [ ] secret を rotate した後に redeploy した。env の変更は新しい deployment から効く
- [ ] [Instant Rollback](https://vercel.com/docs/instant-rollback) で rotate 前の secret に戻らないか見た。その後は push しても本番に出ない

## 設定

- [ ] `vercel.json` に書けない設定（domain・Deployment Protection・Spend Management・WAF の大半）の管理場所を repo に書いた
