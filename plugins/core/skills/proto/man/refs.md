# refs — 画面と要素の指し方

| ref | 指す物 |
| --- | --- |
| `strike` | 機能の、流れの図 |
| `strike/struck` | 画面。何枚か続く時の 2 枚目は `strike/struck/2` |
| `strike/struck?undo=B` | 別の案の画面 |
| `strike/struck?undo=B&theme=dark` | 条件も替えた画面 |
| `strike/struck #restore` | 画面の中の要素 |

`tree` が、使える ref を全部出す。`render` は、どの形も受け取る。案と条件は `--context undo=B` でも渡せる。

コメントの宛先も同じ形なので、届いた宛先をそのまま `render` に渡せば、指された所が撮れる。パネルの文書へのコメントは `strike #tap`（要件）か `strike requirements.md/2`（文書の上から 2 つ目の塊）で届く。これは `render` では撮れないので、`.md` を開いて見る。

HTML の URL も同じ形で、`index.html#strike/struck?undo=B` を開くと、その画面を触れる。`#/screens/strike/flow.js` はファイルの中身。
