# ブラウザ拡張の公開チェックリスト

バックエンドを持つなら [security.md](security.md)・[cost.md](cost.md) も確かめる。

## 利用者の API key を預かるとき（BYOK）

- [ ] key は `chrome.storage.local` に置いた。`window.localStorage` はページの JS から読める
- [ ] [`setAccessLevel`](https://developer.chrome.com/docs/extensions/reference/api/storage) を `TRUSTED_CONTEXTS` にして、content script から読めなくした。既定では読める
- [ ] mode や model など content script が要る値は、background に問い合わせて受け取る。`setAccessLevel` は領域全体に効く
- [ ] 対象ブラウザが `setAccessLevel` に[対応している](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/storage/StorageArea/setAccessLevel)。無ければ、content script に実値を渡さない設計にする

## content script

- [ ] 長期の秘密を content script に置いていない。侵害されても、被害が key の漏洩ではなく機能の濫用で止まる
- [ ] ページから来たメッセージを background で検証している
- [ ] background から provider へ直接送るなら、provider 側の quota・spend limits を利用者に案内した。自前の rate limit は効かない
