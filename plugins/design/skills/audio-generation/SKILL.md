---
name: audio-generation
description: "読み上げ音声・ナレーションを Fish Audio で生成する。モデル・話者・認証・感情や話し方のタグ・日本語の読み分け・失敗時の扱いの正本。"
disable-model-invocation: true
---

# Audio generation — 読み上げ・ナレーション

実課金・素材アップロード・実生成は、オーナーが明示的に許可するまで行わない。それまでの検証は `--help`・dry-run・公開 schema の読解で行う。

## モデルと話者

音声はFish Audioを使う。モデルは `s2.1-pro-free`、既定の話者は女性の声の「しおり（ナレーション）」の `5da7f24e9e274f91b2b677669c818ce9` を使う。ユーザーが別の話者を指定した場合は `FISH_VOICE_ID` で変更する。

既定は女性の声にする。2026-10-09に [Fish Officialの話者ページ](https://fish.audio/m/5da7f24e9e274f91b2b677669c818ce9/) で、日本語の女性ナレーション話者であることを確認した。変更後の音声は未試聴なので、生成時に下記の手順で確認する。

モデル名をリクエストの `model` ヘッダーで明示する。キー不足やAPI失敗時は停止し、有料モデル・システムTTS・別providerへ自動で切り替えない。他のproviderはユーザーが明示した場合だけ使う。

無料モデルの期間・条件は利用時に [公式案内](https://fish.audio/blog/s2-1-pro-free-api/) で確認する。2026-10-09確認時点で無料期間は2026-11-30まで。

## 感情・話し方のタグで自然な音声を作る

音声原稿を作るときは、台詞の意図と場面に合う感情・話し方・間をタグで指示する。説明なら好奇心や穏やかな強調、発見なら喜び、会話ならためらいや反応など、聞き手に伝わる演技を付ける。タグは変化が必要な箇所に絞り、全ての文を強く演じさせない。

**タグは英語を基本にし、本文はユーザーの言語を保つ。** 喜びなら `[喜び]` をそのまま送る代わりに `[happy]`、高揚感なら `[excited]` を選ぶ。英語タグを既定にするのはこの環境の運用方針。Fishは日本語の指示も扱えるが、英語が常により安定するという比較結果を公式仕様として断定しない。

### provider・モデルごとの仕様

2026-10-09に次の公式資料を確認した。実行時も選んだモデルの対応を確認し、古いモデルへ同じ構文を流用しない。

- **Fish Audio S2-Pro / S2.1-Pro系**: `text` 内の角括弧 `[tag]` が感情・発声の指示になる。自由な自然言語の説明も使える。既定の `s2.1-pro-free` はS2.1-Proと同じモデル。旧S1は丸括弧 `(happy)` の別構文なので混ぜない。（[Emotion Control](https://docs.fish.audio/developer-guide/core-features/emotions)、[Models Overview](https://docs.fish.audio/overview/capabilities)）
- **ElevenLabs**: `eleven_v3`、`eleven_v4`、`eleven_v4_turbo` がAudio Tagsに対応する。APIでもタグを `text` に含めて送り、`model_id` に対応モデルを明示する。他モデルの対応を推測しない。ElevenLabsを選んだ場合の認証はmise + age管理の `ELEVENLABS_API_KEY`。（[Audio Tags対応モデル](https://elevenlabs.io/docs/help-center/product/core-capabilities/text-to-speech/how-do-audio-tags-work-with-eleven-v3-and-v4)）

### タグの選び方と配置

次は公式資料の代表例と、その指示を短くした例。全タグを付けるチェックリストではなく、文脈に合うものを選ぶための候補とする。ElevenLabsの `[warm, conversational tone]` は公式作例の短縮形。

| 狙い | Fish S2系 | ElevenLabs v3・v4系 |
| --- | --- | --- |
| 喜び・高揚 | `[happy]` / `[excited]` | `[happy]` / `[excited]` |
| 好奇心 | `[curious]` | `[curious]` |
| 穏やかな説明 | `[calm]` / `[soft voice]` | `[warm, conversational tone]` |
| ささやき | `[whispering]` | `[whispers]` |
| 軽い笑い・ため息 | `[chuckling]` / `[sigh]` | `[chuckles]` / `[sighs]` |
| 間 | `[short pause]` / `[long pause]` | `[short pause]` / `[long pause]` |
| 重要語の強調 | 語の直前に `[emphasis]` | 文脈に合う発声指示と句読点で調整 |

Fishの配置・英語以外の指示・間の例は [S2の細かな音声制御](https://fish.audio/blog/fish-audio-s2-fine-grained-ai-voice-control-at-the-word-level/)、ElevenLabsの発声例・句読点・声との相性は [TTS Best practices](https://elevenlabs.io/docs/overview/capabilities/text-to-speech/best-practices) を参照する。

1. 元の言葉と意味を保ち、声の演技だけを追加する。聞こえない動作や映像の演出を音声タグにしない。
2. 文全体の感情は文頭、途中で変える話し方や強調はその語句の直前に置く。タグだけで終わる発声指示は避ける。
3. まず1文に主な感情を1つ置く。必要なら間や発声を足す。矛盾する感情や細かな切替を詰め込まない。
4. モデルと話者で効き方が変わるので短い区間を生成し、意図した演技・発音・間になったか試聴する。タグを読み上げた、過剰な笑いや効果音が入った場合は完成扱いせず、タグの語・配置・数を調整する。
5. 音声原稿にはタグを残し、字幕・表示原稿にはタグを出さない。タグや読みを直した区間は音声を再生成し、動画側の同期も確認する。

以下は日本語本文に英語タグを加える自作例（音声は未生成）:

```text
Fish:
[curious] 同じ要求が二回来たら、どうなるでしょう？ [short pause] [calm] ここで使うのが、[emphasis] べきとうキーです。

ElevenLabs:
[curious] 同じ要求が二回来たら、どうなるでしょう？ [short pause] [warm, conversational tone] ここで使うのが、べきとうキーです。
```

## 認証

認証はmise + ageで管理した `FISH_API_KEY` を `mise exec` から渡す。秘密情報は原稿・設定ファイル・ログに平文で置かず、privateな情報を含む台本をFish Audioへ送らない。

`mise exec` 後も `FISH_API_KEY` が見えないとき、空のprocess.envだけで未登録と結論しない。global/repo-local のmise設定への登録有無とage復号鍵（`MISE_AGE_KEY`）の注入を分けて確認する。確認だけでなく音声生成の `mise exec` 側にも同じ注入を付ける。登録済みキーが復号できれば再登録を求めずそのまま音声生成し、復号を確認しても不足する場合だけユーザーに質問する。

## 日本語の読み分けと確認

日本語では表示用の原稿とTTS用の読みを分ける。字幕には漢字・正式な識別子を残し、読みは文脈に合わせたかな表記にする。読みを直したら音声を再生成し、試聴で発音・数字・間を確認する。
