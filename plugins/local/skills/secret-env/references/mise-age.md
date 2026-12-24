# mise + age

agent など shell を通らずに起動したプロセスで値が空に見えるときは [mise-age-noninteractive.md](mise-age-noninteractive.md) を読む。

## 運用前提

- API key / token は設定ファイルやリポジトリに平文で置かず、`mise set --age-encrypt` で age 暗号化して `mise.toml` の `[env]` に格納する。暗号文なので、自分の鍵だけで復号する場所（dotfiles・個人の repo）では commit / 同期してよい。
- macOS では復号鍵（age secret key）を生ファイルとして持たず、Keychain（service=`mise-age-key`）にのみ置く。
- Keychain の無い Linux（omarchy）は、そのマシン専用の鍵を `~/.config/mise/age.txt`（600 の平文の鍵 file、chezmoi 管理外）に置く。鍵は `age-keygen -pq=false -o ~/.config/mise/age.txt` で作る（`-o` は file を 600 で作る。stdout を `>` で受けると umask しだいで 644 になる）。age 1.4.0 の既定は post-quantum の鍵で、mise はそれを identity として読めず復号に失敗する。mise はこの path を既定で読むので、非対話の spawn でも復号できる。Mac の鍵は持ち込まず、そのマシンで使う値だけをこの鍵宛てに暗号化する（`--age-key-file ~/.config/mise/age.txt` で宛先を絞る）。その暗号文は他のマシンも読む global の `config.toml` には置かず、そのマシンにだけ配る file（Linux だけに配る `MISE_ENV` の profile など）に置く。他のマシンでは復号できず、mise は既定でエラーで止まるため（`age.strict` を false にすると止まらず空値になる）。
- Keychain の age key は shell 起動時に `MISE_AGE_KEY` env へ注入し、mise がそれを使って復号する。

## team 共有の repo

mise の age 暗号文は暗号化時の recipient しか開けず、個人の鍵で暗号化した値を team repo に commit すると他のメンバーには読めない。team 共有 repo の secret はその team の規約（各 team の home の skill）に従う。自分だけが使う値は、その repo の `mise.local.toml` に自分の鍵で暗号化して置く。global gitignore の無い環境もあるので、置く前に `git check-ignore -q mise.local.toml` で除外されていることを確かめる。

## 学び

- `~/.config/mise/age.txt` を削除して Keychain の `MISE_AGE_KEY` だけで運用している環境では、`mise set --age-encrypt` の新規暗号化時に recipient を自動導出できないため、`security find-generic-password -a "$USER" -s mise-age-key -w | age-keygen -y` で導出した値を `--age-recipient` に明示する。
- `age-keygen -y` が環境によって通らない（stdin の扱い・引数解釈差）場合の代替: `MISE_AGE_KEY` を 600 の temp file に書いて `mise set --age-encrypt --age-key-file <path>` に identity file として渡すと recipient 導出をスキップできる（用後は file を消す）。復号の検証では値を表示せず、対象 key の一致判定だけを出す。
- global config の `[env]` に置いた age 暗号文は全ディレクトリで復号・注入される。repo 配下だけに閉じたい secret は、自分だけが使う repo（個人の repo・dotfiles）ならその repo の `mise.toml`、team 共有 repo なら `mise.local.toml`（team で使うものは team の規約に従う）に同じ recipient で暗号化して置き、global 側から削除して scope を検証する。
- scope の変更（repo-local ⇄ global）は同一 recipient なら**暗号文をそのままコピーすれば済む** — `mise set --age-encrypt` で再暗号化すると平文を手元に出す必要が生じる。移設の検証は復号値の sha256 先頭数桁を移設前後で突き合わせれば、平文を画面に出さずに一致を確認できる。
- repo-local の `mise.toml`（team 共有 repo では `mise.local.toml`）へ secret を移した後は、原本一致・repo 内で env が出ること・repo 外で env が出ないことを確認してから global 側を消す。復号鍵は Keychain の age key 単一なので、Keychain を失うと全 age 暗号文が復号不能になる（鍵自体は別途バックアップして単一障害点を避ける）。
- Context7 MCP は `CONTEXT7_API_KEY` env を読むため、Claude/pi の MCP config に `--api-key` 平文を置かず `args = []` / `args: []` にして親プロセスの mise+age env を継承させる。
