---
name: image-generation
description: "画像の新規生成・1枚の編集・複数画像の合成。ブラウザ ChatGPT の無料枠を第一選択にし、使えなければ OpenRouter の generate_image.py で作る。"
disable-model-invocation: true
---

# Image generation

実課金・素材アップロード・実生成は、オーナーが明示的に許可するまで行わない。それまでの検証は `--help`・dry-run・公開 schema の読解で行う。

**優先順位付きの2経路**（いずれも新規生成・1枚の編集・複数画像の合成に対応）。手順の詳細は [references/image-generation.md](references/image-generation.md)。

1. **ブラウザ ChatGPT → 第一選択**（無料枠を優先。追加購入しない。key 不要）
   - **Orca 内蔵ブラウザが使える session でのみ第一選択**。orca-cli skill の解決規則で選んだ executable（`ORCA`）で操作する — **素の `orca` を呼ばない**（非 Orca 管理の Linux 端末では GNOME screen reader に解決しうる）。`ORCA` が解決できない・Orca 未起動で起動もできない・`runtime_access_denied` なら経路 A を試さず B へ
   - ログイン済みアカウントの**利用可能な無料枠**で生成する。「無料」はそのアカウントの既存契約・無料枠の範囲という意味で、**無制限・全アカウント利用可能とは断言しない**
   - 編集・合成は**参照画像を chat に添付できる場合のみ**経路 A で行う。添付できなければ B へ
   - 未ログイン・passkey/MFA が要る・利用上限に達した場合は次の経路へ fallback（認証は本人に引き継ぎ、credentials/tokens は扱わない）
2. **ブラウザ ChatGPT が使えない → OpenRouter**
   - `generate_image.py`。`OPENROUTER_API_KEY` が必要（global mise に age 暗号化で登録済み。値は表示しない。価格優先の既定モデル）。全経路の必須条件ではない

   ```
   uv run {baseDir}/scripts/generate_image.py \
     --prompt "A cinematic sunset over snow-capped mountains" \
     --filename sunset.png
   ```

画像生成の主題は**実行経路の選択**であって、モデルの優劣比較ではない（reference の「断定しないこと」）。モデル名・料金・提供機能は経路ごとに現行ドキュメントで確認する。
