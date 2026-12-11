# Narration — am video の音声

`am video` のナレーションを Fish Audio で作るときの手順。入口は [SKILL.md](../SKILL.md) の第7節。

## モデル・話者・失敗時

- モデル（`s2.1-pro-free`）と既定の話者はCLIが固定する。ユーザーが別の話者を指定した場合だけ `FISH_VOICE_ID` で変える
- キー不足やAPI失敗時は停止して理由を報告する。有料モデル・システムTTS・別providerへ自動で切り替えない。他のproviderはユーザーが明示した場合だけ使う
- 無料モデルの期間・条件は利用時に [公式案内](https://fish.audio/blog/s2-1-pro-free-api/) で確認する

## 認証

mise + ageで管理した `FISH_API_KEY` を `mise exec` から渡す。秘密情報は原稿・設定ファイル・ログに平文で置かず、privateな情報を含む台本をFish Audioへ送らない。

`mise exec` 後も `FISH_API_KEY` が見えないとき、空のprocess.envだけで未登録と結論しない。global/repo-local のmise設定への登録有無とage復号鍵（`MISE_AGE_KEY`）の注入を分けて確認し、音声生成の `mise exec` 側にも同じ注入を付ける。復号を確認しても不足する場合だけユーザーに質問する。

## 感情タグと読み

台詞の意図に合う感情・話し方・間を、変化が必要な箇所にだけ英語のタグ（`[curious]`・`[calm]`・`[short pause]`・語の直前の `[emphasis]` など）で付ける。本文はユーザーの言語を保つ。日本語では表示用の原稿とTTS用の読みを分け、字幕には漢字・正式な識別子を残し、読みは文脈に合わせたかな表記にする。タグや読みを直したら音声を再生成し、試聴で発音・数字・間を確認する。

## am video から使う

教材の構成・動画生成コマンド・図と字幕の同期は [SKILL.md](../SKILL.md) の第7節に従う。`am` CLIは `scripts/am.mjs` を使う。

- `am video` は `--voice fish` を明示する。既定もFish Audioで、`auto` はその別名。無音指定は `--voice off`。
- モデル名はCLIが固定ヘッダーで指定する。CLIの引数は `am help video` で確認する。
- 各ナレーションはWAVで生成する。動画側は実際の音声長を使って同期する。

`FISH_TTS_READINGS_FILE` にJSONファイルのパスを渡すと、字幕を保ったまま読みだけをFish Audioへ送る。JSONは各ナレーションの表示テキストをキー、読み上げテキストを値にする:

```json
{"冪等キーで重複を防ぐ。":"[calm] べきとうキーで、[emphasis] ちょうふくをふせぐ。"}
```

全ナレーション分を用意し、フォーカス指定の `[名前]` は角括弧を外してキーにする。読みを直したら音声を再生成し、試聴で発音・間を確認する。

**Fishの感情タグはJSONの値（読み上げ専用テキスト）に入れる。** `> [happy] ...` のように動画の表示原稿へ直接書くと、`am` は角括弧をカメラのフォーカス指定として解釈する。TTS用テキストでは角括弧だけが外れて `happy` が残り、字幕にもタグ名が表示される。表示原稿とJSONのキーには感情タグを入れない。読み上げ専用テキストならタグが保持され、字幕にも出ない。タグを変更すると音声キャッシュも更新される。

ElevenLabsを明示的に使う場合、`am video --voice elevenlabs` は `ELEVENLABS_MODEL_ID` でモデルを指定できる（現行CLIの既定は `eleven_v4_turbo`）、話者は `ELEVENLABS_VOICE_ID`。ただし現行CLIの `FISH_TTS_READINGS_FILE` はFish専用で、ElevenLabsにはタグを保った読み上げ専用テキストを渡す経路がない。`am video` にタグを直接書けば有効になると案内しない。ElevenLabs APIへ直接渡す音声原稿では上のタグを使えるが、`learn` の動画で字幕と分けて使うにはCLI側の対応が必要。
