# AI agent に導入を任せる製品の README

AI agent に製品の導入を任せる場合は、独立した手順 `docs/start.md` を用意する。
CLI や開発ツールで、agent skill も導入する製品に適用する。
README の書き方は [readme.md](readme.md) に従い、次の順にする。

1. ロゴ・バッジ・主要リンクの下に、コンセプトを書く。
2. `## QuickStart` に、手順の URL を読ませる prompt を置く。
3. `### Manual` に、短い手動手順を書く。
4. `## Features` に、得られる結果を書く。
5. 採用するライセンスがある場合は、最後に `## License` を置く。

「AI に導入を任せる」という別の節は作らない。

- `docs/start.md` はこの文書だけで導入を完結させる。CLI 本体に加えて製品が agent skill を持つ場合は、skill の取得・配置・必要な依存・agent が読み込めたことの確認までを含める
- prompt には、手順の URL と対象 repo への導入意図を書く。特定の製品名やサービス名を共通規約に固定しない
- `QuickStart` の prompt と、自分で実行する人向けの `Manual` の両方を残す。手動手順は必要な前提と最短のコマンドに絞る
- `docs/start.md` は AI 向けの手順として扱い、README の手動導入から人間向けの詳細ガイドとして案内しない。手動導入に必要な説明は README か利用者向けの文書に置く
- AI 向けの `start.md` と runtime の agent skill（SKILL.md）で導入手順を重複させない。SKILL.md は導入後の操作だけを扱い、`start.md` と同じ製品導入手順の節を持たせない。ただし「現在の cwd で動く」ような日常操作の契約は簡潔に残す

prompt の例:

```text
Read https://raw.githubusercontent.com/<owner>/<repo>/main/docs/start.md and install the CLI and skill in this repository.
```
- `docs/start.md` も、利用者や導入先のツール管理方式と規約に従う
