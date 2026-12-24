# デッキを書き出す・公開する

## 書き出す

| 形式 | 方法 |
| --- | --- |
| 静的サイト | `<pm> run build` → `dist/`。`<pm> run preview` で配信を確かめる |
| HTML 1 枚 | デッキ画面の Export メニュー（dev server と、`allowHtmlDownload` を切っていない静的 build）。asset を含むデッキは zip（HTML と assets） |
| PDF | Export メニュー。1 ページ = 1920×1080 の横長 1 ページ。中身は `window.print()` なので Chromium 系の画面で操作する（Safari 非対応）。inline style のグラデーション背景は PDF では外れる |
| PPTX（編集できる） | Export メニューの `Export as PPTX`。テキストボックス・図形・画像を PowerPoint の部品に変換し、PowerPoint で表せない効果だけ画像にする |
| PPTX（画像） | Export メニューの `Export as image PPTX`。各ページを 1 枚の画像で貼るので見た目は崩れないが、PowerPoint では直せない |

PDF・PPTX は CLI が無く、ブラウザの操作が要る。headless で PDF を作るなら、preview route を 1 ページずつ開いて Playwright の `page.pdf({ width: '1920px', height: '1080px', printBackground: true })` で出し、結合する。この方法は動作を確かめていないので、使ったらページ数と見た目を確かめ、通った手順をこの節に書き足す。

## 公開する

`dist/` はサーバー不要の静的サイトなので、Vercel・Cloudflare Pages・Netlify などにそのまま置ける（template に `vercel.json`・`netlify.toml` がある）。公開の設定は `open-slide.config.ts` に書く。workspace の hard rule はページを書くときに config を触らない、という意味なので、公開の準備を頼まれたときだけ変える。

- 外に見せる: `build: { showSlideBrowser: false, showSlideUi: false, allowHtmlDownload: false }`
- サブパスに置く: `base: '/<path>/'`（前後の `/` を付ける）
- proxy 越しの dev server で `Blocked request. This host is not allowed.` が出る: `allowedHosts: ['.<domain>']`

公開してよい内容か（社外秘・未発表の数字が無いか）は、置く前に本人に確かめる。
