### Requirements

何を作るかを決め、オーナーと合意する。決める範囲は、作る理由・要件・画面と流れ・手触り・言葉の意味である。

1. **今の状態を調べる。** 依頼、home repo の GitHub Issue、AGENTS.md の Story と Glossary、feature map（アプリの repo にある、今の要件と動かし方の文書）、動いているアプリを見る。合意した要件を変える時は、その Issue のラベルを `draft` に替えてから進める。home repo が無ければ、対象の repo を home repo として扱う。
2. **要件を書く。** [document](../../document/SKILL.md) skill の [PRD ガイドライン](../../document/references/prd.md) にある「進め方」「書く範囲」「内容」に従い、home repo の [proto](../../proto/SKILL.md) に書く。
   - 別々にリリースしても役に立つものは、別の機能に分ける
   - 変更する repo も書く
3. **プロトタイプを作る。** 人が触る画面がある機能では、画面と流れも proto に作る。
   - 見た目の方向は [unslop](../../unslop/SKILL.md) skill で、動きは [Motion](motion.md) で決める。初めて作る種類の画面では、先に似た製品の画面を調べる
   - 既にある画面を変える時は、その画面を写してから変える。前後の画面がまだ無ければ仮の画面を作り、仮であることをオーナーに伝える
   - 文言は、そのままリリースできるものを書く
   - 選び方で体験が変わり、自分では決められない点だけを案に分け、推しを先頭に置く
4. **要件とプロトタイプを照らし合わせる。** proto の `diagnostics` が出した問題を直す。その後、スマホの幅で最初から最後まで操作し、要件を全部満たすことを確かめる。
5. **オーナーに見せて合意する。** プロトタイプのリンク、触ってほしい流れ、決めてほしい点と推しを伝える。画面が無い機能では、作る理由と要件を伝える。直したら同じリンクに出し、変えた所を伝える。オーナー本人が合意すると書くまで、次の手順に進まない。
6. **合意した内容を PR にし、GitHub Issue と紐付ける。**
   - 選ばれた案も含めて、合意した内容を全部 proto に入れる
   - home repo に GitHub Issue を作成し、ラベル `ready` と `priority: high` を付ける。1 つの機能につき 1 件にする。同じ機能の Issue が既にあれば、それを使う
   - 未決の点が残っている時は、`ready` の代わりに `draft` を付けて作る。全部決まったら `ready` に替える
   - 優先度のラベルは `priority: high`・`priority: medium`・`priority: low` の 3 段階で、要件を書いた機能は high にする
   - Issue の本文には、その機能のフォルダの path だけを書く
   - [Opening a PR](opening-a-pr.md) に従い、home repo に PR を作る。本文に `Refs #<Issue の番号>` と書いて、Issue と紐付ける。`Closes` と書くと、PR を merge した時に Issue が閉じる

**Reply:** 合意の前は、手順 5 の内容を伝える。合意の後は、PR と Issue のリンクを伝える。
