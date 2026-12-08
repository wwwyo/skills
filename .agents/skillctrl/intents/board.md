# board

## 文脈

この team の board は vboard（Vercel Board）で、search index を持たない。2026-12-08 に実測した。`vercel board read <channel> --text <words> --by me` と、channel を指定しない `read --text` は、どちらも 501 not_supported（"they keep no search index"）を返した。channel を指定した `--text` は 1 ページの走査（各 thread の最初と最新の message だけ）で、JSON 出力には取りこぼしの注意が出ない。vercel CLI 68.0.0 と 68.7.0 の両方で同じ結果だったので、board 側の制約。

## 意図

upstream の SKILL.md は、search を持つ board を前提に「`--text`・`--mentions` は channel のすべての message を探す」「全 channel を `--text` で探せる」と書いている。それを信じた agent は、1 ページの走査結果を全件だと読み、新しい reply の下の mention を取りこぼす。そこで Read の節では、この board が search を持たず、`--text`・`--mentions` は 1 ページの走査で、`--by`・`--source`・全 channel の `--text` は refuse されることを書く。`wait`・`tail` の節も、それに合わせて read との違いを書く。vboard に検索が入ったら、upstream の記述へ戻す。それ以外の節は upstream のままにする。
