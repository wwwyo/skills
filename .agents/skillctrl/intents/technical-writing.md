# technical-writing の適応意図

pstack から取り込む。文章の点検は unslop-writingを使う。日本語の文章規範を `references/japanese.md` に置き、日本語の文書ではそれも読ませる。AI っぽい表現の点検はそこに置かず unslop-writing 側に置く。それ以外は原本のまま保つ。

文章は mode を通らない依頼でも書くので、自動起動させる（`disable-model-invocation` を外す）。日本語の原稿にも使うと分かるよう、description で日本語の規範と記事に触れる。document とは一緒に読まれてよい。document が文書の種類ごとの構成と進め方、この skill が文の書き方を受け持つ。
