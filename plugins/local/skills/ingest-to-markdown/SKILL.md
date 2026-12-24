---
name: ingest-to-markdown
description: "PDF・Office資料・epub・CSV・YouTube字幕を Markdown に変換して repo/PJ に保存する。「資料をmd化」「PDFを取り込んで」「YouTube の字幕を保存」など、一次情報を保存する依頼で使う。保存時は必ず Markdown に変換し、生バイナリや動画URLだけを置かない。"
---

# ingest-to-markdown

ドキュメントを [anydoc](https://github.com/firecrawl/anydoc) で Markdown に変換して保存する。バイナリのままでは grep・git diff・全文の読み込みが効かないので、保存の時点で md にし、元ファイルは消す。

## 前提ツール

- `anydoc`: mise(npm backend)で入れる。変換はローカルで完結し、API key もネットワークも要らない
- `yt-dlp`: YouTube だけで使う。mise global に導入済み。youtube.com へのアクセスが要るので sandbox を解除する
- poppler: PDF の判定と、文字層の無いページの除外に使う

対応形式は `doc` `docx` `docm` / `ppt` `pptx` `pptm` / `xls` `xlsx` `xlsm` `xlsb` / `odt` `ods` `odp` / `rtf` / `epub` / `csv` / `pdf`。次は対応しない。

- 画像ファイル: anydoc は OCR をしない
- Keynote `.key`: PDF か pptx に書き出してから取り込む
- HTML: Firecrawl 系の scrape skill か、素の fetch で取る
- 字幕の無い YouTube・mp4/mov・会議録画: 文字起こしの手段をユーザーに確認する

YouTube の URL は [references/youtube.md](references/youtube.md) に従う。以下はそれ以外の手順。

## 手順

### 1. 保存先を決める

そのプロジェクトの慣習に従い、`output_dir` で指定する。入力がプロジェクトの外にあってもコピーは要らない。ファイル名は変換元の stem を引き継ぐ(`foo.local.pdf` → `foo.local.md`)。

既定で変換元を削除するので、ダウンロードした原本などを残すなら `--keep-source` を付ける。

### 2. 変換する

```bash
<skill_dir>/scripts/ingest.sh <input> [output_dir] [options]
```

| option | 既定 | 説明 |
|--------|------|------|
| `output_dir` | input と同じ場所 | 出力先。保存先は呼び出し側が決める |
| `--keep-source` | 削除する | 変換後も元ファイルを残す |
| `--format <fmt>` | 中身から自動判定 | 入力形式を明示。CSV など署名の無い形式で拡張子が当てにならないときだけ使う |
| `--` | — | 以降を位置引数扱い(dash 始まりパス対策) |

```bash
<skill_dir>/scripts/ingest.sh path/to/資料.pdf docs/refs/
<skill_dir>/scripts/ingest.sh ~/Downloads/deck.pptx raw/refs/ --keep-source
```

入力と出力が同じファイルになるときは変換前に止まり、変換に失敗したときは元ファイルを消さない。複数ファイルは 1 つずつ回す。

### 3. 変換結果を確認する

生成した md を開き、見出し・表・本文が壊れていないかを見る。

- **pptx / docx / xlsx**: ほぼそのまま使える。残るのは `/9\~12` のような不要なエスケープと `**` の付けすぎ程度
- **PDF**: [references/pdf.md](references/pdf.md) を読んで掃除する。本文の表への誤変換・リンク URL の欠落・文字層の無いページの除外が起きる
- **画像**: anydoc は痕跡も残さない。図が情報の資料では、該当箇所に「(ここに◯◯の図)」と足すか、`--keep-source` で原本を残す

stderr に `>> skipped pages (no text layer): ...` が出たら、除外されたページを画像で確認し、欠けた本文があればユーザーに報告する。この場合は指定が無くても原本が残る。手順は [references/pdf.md](references/pdf.md) の「除外したページの確認」。

### 4. (任意)リンクを張る

そのプロジェクトの index や、議論した日のメモから md へリンクすると後で辿れる。
