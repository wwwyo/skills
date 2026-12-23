# blast-radius の適応意図

pstack から取り込む。arena を取り込まないので、arena を使う手順（原本の step 6）を消す。代わりの手順は足さない。それ以外は原本のまま保つ。

散文の点検は UI 向けの unslop ではなく unslop-writing へ相対 path で辿る。

影響を `high`・`mid`・`low` と 1 文の説明で判定する節を足す。オーナーに聞くかどうかを文章ではなく値で決めるため。`high` は revert しても元に戻らないものだけにし、判定の基準はこの skill だけに書く。
