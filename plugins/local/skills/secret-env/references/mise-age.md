# mise + age

## 置き場

- 値は `mise set --age-encrypt` で暗号化し、`mise.toml` の `[env]` に置く。自分の鍵だけで復号する場所（dotfiles・個人の repo）なら commit してよい
- global の `[env]` に置くと全ディレクトリで復号される。1 つの repo だけで使う値は、その repo の `mise.toml` に置く
- team の repo に個人の鍵の暗号文を commit しない。他の人は復号できない。team の値は team の規約に従い、自分だけの値は `mise.local.toml` に置いて、先に `git check-ignore -q mise.local.toml` で除外されているかを見る
- scope を移すときは暗号文をそのままコピーする（同じ recipient なら再暗号化は不要）。復号値の sha256 の先頭で一致を確かめてから元を消し、消した後に意図した範囲だけで読めるかを見る

## 鍵

- macOS は Keychain（service=`mise-age-key`）だけに置き、shell の起動時に `MISE_AGE_KEY` へ渡す。失うと全暗号文を復号できないので、別にバックアップを持つ
- Linux（omarchy）はそのマシン専用の鍵を `age-keygen -pq=false -o ~/.config/mise/age.txt` で作る。age 1.4.0 の既定の post-quantum の鍵は mise が読めない。`>` で受けると権限が 644 になりうる
- その鍵宛ての暗号文は、他のマシンも読む global の `config.toml` に置かない。復号できないマシンで mise がエラーで止まる。Linux だけに配る file に置く
- Keychain だけで運用していると、暗号化のときに recipient を導出できない。`security find-generic-password -a "$USER" -s mise-age-key -w | age-keygen -y` の結果を `--age-recipient` に渡す。`age-keygen -y` が通らなければ、鍵を 600 の一時 file に書いて `--age-key-file` で渡し、終わったら消す

## 値が空に見えるとき

- agent などが非対話で起動したプロセスには `MISE_AGE_KEY` が無いことがある。Keychain から、そのプロセスの env にだけ渡す。確認だけでなく、secret を使う本体のコマンドにも同じ前置きを付ける

```bash
MISE_AGE_KEY="$(security find-generic-password -a "$USER" -s mise-age-key -w)" \
  env -u FISH_API_KEY \
  mise exec -- sh -c '[ -n "$FISH_API_KEY" ] && echo present || echo missing'
```

- `env -u` は、呼び出し元の同名変数で `present` になるのを防ぐ。鍵は `env KEY=val` の引数にしない（`ps` で見える）。`set -x` や `env` の全量出力も使わない
- `present` なら登録済みなので再登録しない。`missing` でも未登録とは限らない（鍵の不一致など）。`rg -l 'FISH_API_KEY' ~/.config/mise/config.toml mise.toml` で鍵名の有無を見る
- GUI アプリは `mise activate` を通らず、`[env]` が効かない。アプリの設定に置くか、`mise x -- <command>` で起動する。Claude Code は `~/.claude/settings.json` の `env`、pi は [pi の設定・認証](https://github.com/wwwyo/dotfiles/blob/main/.agents/skills/dev-env/references/pi.md)
- MCP の設定に key を平文で書かない。Context7 は `args` を空にすれば、親プロセスの `CONTEXT7_API_KEY` を読む
