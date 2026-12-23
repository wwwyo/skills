### Requirements

**何を作るかはオーナーが決める。調べ、形にして、合意を取る。**

1. 依頼、home repo の GitHub Issue、AGENTS.md の Story と Glossary、feature map、動いているアプリを見る。合意した要件を変える時は、その Issue のラベルを `draft` に替える。
2. [document](../../document/SKILL.md) skill の [PRD ガイドライン](../../document/references/prd.md) に従い、要件と変更する repo を home repo の [proto](../../proto/SKILL.md) に書く。別々にリリースしても役に立つものは、別の機能に分ける。
3. 人が触る画面がある機能では、画面と流れも proto に作る。画面の要件は、screen に doc として書き込む。見た目は [unslop](../../unslop/SKILL.md) skill、動きは [Motion](motion.md) で決める。自分で決められない点だけを案に分け、推しを先頭に置く。
4. スマホの幅で最初から最後まで操作し、要件を全部満たすことを確かめる。
5. プロトタイプのリンク、触ってほしい流れ、決めてほしい点と推しをオーナーに見せる。オーナーが合意するまで、次に進まない。
6. [Opening a PR](opening-a-pr.md) に従い、合意した内容を home repo の PR にする。
7. 1 つの機能につき 1 件の GitHub Issue を home repo に作り、PR と紐付ける。本文には、機能のフォルダの path だけを書く。ラベルは `ready` と `priority: high` を付ける。未決の点が残る時は、`ready` の代わりに `draft` を付ける。

**Reply:** 合意の前は、手順 5 の内容を伝える。合意の後は、PR と Issue のリンクを伝える。
