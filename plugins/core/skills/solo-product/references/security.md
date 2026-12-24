# セキュリティのチェックリスト

「個人で破産・炎上しない」ラインを優先する。見送る項目は、引き受けたリスクを PR 本文に残す。

## アカウントと secret

- [ ] プラットフォーム・コードホスト・AI provider・ドメイン registrar に MFA/passkey を付け、回復コードを安全な場所に置いた。乗っ取りは全防御を迂回する
- [ ] API token は用途ごとに分け、scope と対象を絞った。1つ漏れてもその token だけ revoke できる
- [ ] 共有 secret が repo・frontend bundle・拡張・アプリに無い。公開前提の key（sitekey・publishable key）は、本当に公開前提かを provider の資料で見た
- [ ] rotate の手順を provider ごとに控えた

## 認証と入口

- [ ] user A の ID を user B の token で引けないことをテストした
- [ ] CORS を認証の代わりにしていない。curl や別アプリからの呼び出しは防げない
- [ ] cookie の認証なら CSRF 対策（SameSite・Origin の確認・CSRF token）がある
- [ ] 管理用の入口は、別の認証か別の入口にした
- [ ] webhook は署名か固定の secret で送信者を確かめ、重複を排除している

## 入力

- [ ] server 側で検証し、upload のサイズ・種類・保存先の公開設定を絞った
- [ ] 利用者が渡す URL を fetch するなら、内部 IP・メタデータ endpoint・`localhost` を redirect 先まで含めて拒否する（SSRF）
- [ ] storage・DB・backup・ログは非公開が既定

## 依存と CI

- [ ] 依存は exact pin と 7 日の cooldown、lock file を commit
- [ ] fork の PR から secret が読めない。deploy token は本番の deploy だけに使う
- [ ] 公開 repo の過去の commit・issue・PR に、secret・内部 URL・個人情報が無い

## ログとプライバシー

- [ ] ログ・AI trace・error reporting に、入力の全文・key・個人情報を送っていない。送るならマスクと保持期間を決めた
- [ ] AI provider と AI Gateway の保持・学習利用の設定を見た
- [ ] 集める情報を明示した。法的な文書は、対象の利用者の法域を確かめて決める

## 漏洩・侵害のとき

- [ ] 該当する key の revoke と入口の閉鎖を先にやる
- [ ] アクセスログ・audit log・直近の deploy から、いつ何に触られたかを記録する
- [ ] repo の履歴・ログ・issue・AI への貼り付け跡を洗い、経路を塞ぐ

参照: [OWASP Top 10](https://owasp.org/www-project-top-ten/)、[OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/)
