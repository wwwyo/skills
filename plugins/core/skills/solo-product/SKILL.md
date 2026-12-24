---
name: solo-product
description: "個人開発のサービスを公開・運用・緊急停止するときの安全確認の入口。インターネット公開・custom domain 設定・認証・rate limit・Turnstile・課金対策を設計するとき、公開前レビュー、abuse・請求異常の調査で参照する。実装一般・Cloudflare 製品選定は対象外。"
---

# Solo Product

個人・少人数で運営するサービスを公開し、運用し続けるためのチェックリスト。セキュリティと課金を主に見る。Cloudflare 製品の選定、secret の保管と注入、コード品質のレビューは扱わない。

## 先に決めること

全部を一律に適用せず、そのサービスのリスクから優先順位を決める。

1. **入口を数える。** 到達できる URL（custom domain・生成 URL・preview・管理画面・webhook）をすべて挙げ、それぞれ誰が呼んでよいかを決める。気づいていない入口が最も多い事故
2. **増幅の経路を数える。** 1 リクエストが何を消費し、無料枠を超えたら誰が払うかを書き出す
3. **静的ページと動的 API を分ける。** 人間性確認・認証・流量制御は別物で、互いの代わりにならない
4. **止め方を決める。** 予算超過や abuse のときに、何をどう止めるかを公開前に決める。通知は止める手段ではない

## チェックリスト

項目はそのまま todo にして、設定値や実際の応答で確かめてから印を付ける。確かめられない項目は未確認として報告する。

| 場面 | 読むもの |
| --- | --- |
| 公開前 | 使う provider の [Cloudflare](references/cloudflare.md)・[Vercel](references/vercel.md)、[セキュリティ](references/security.md)、[課金と abuse](references/cost.md) |
| ブラウザ拡張の公開 | [拡張](references/extension.md) |
| 運用中 | [課金と abuse](references/cost.md) の「気づく」 |
| 緊急時（abuse・請求異常・漏洩） | [課金と abuse](references/cost.md) の「止める」、[セキュリティ](references/security.md) の「漏洩・侵害のとき」 |

Cloudflare・Vercel 以外の provider は、同じ分類（入口・abuse・課金・設定）で一次資料を当たり、チェックリストを足す。決済を扱うなら、payment provider の webhook 検証と idempotency の公式資料も確かめる。
