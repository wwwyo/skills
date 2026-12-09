#### 10.1 の補足: Dependabot PR の lockfile 未追従を自動修復する CI

Dependabot は workspace 配下の `package.json` だけを更新し、workspace 共有の root lockfile（`bun.lock` 等）を追従させない PR を作ることがある（security update で特に観測。dependabot-core issue [#11602](https://github.com/dependabot/dependabot-core/issues/11602)）。そのままだと CI の `--frozen-lockfile` install が必ず落ちる。

`dependabot.yml` に「lockfile を必ず再生成せよ」という設定項目はなく、`@dependabot` コメントコマンドでも生成物は変えられない。repo 側の CI で自動修復するしかないため、JS/TS の repo（`bun.lock` を commit する）では `.github/workflows/dependabot-lockfile.yml` を生成する。

```yaml
name: dependabot-lockfile
# security update など、dependabot が workspace 配下の package.json だけを更新して
# root の bun.lock を追従させない PR を自動修復する。dependabot 起動の pull_request
# workflow の token は既定で read-only だが、permissions で contents: write に上げられる。
on:
  pull_request:
    types: [opened, synchronize]
permissions:
  contents: write
jobs:
  regen-lockfile:
    if: github.actor == 'dependabot[bot]' && github.event.pull_request.head.repo.full_name == github.repository && startsWith(github.head_ref, 'dependabot/bun/')
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          ref: ${{ github.event.pull_request.head.ref }}
      - uses: jdx/mise-action@v4
        with:
          version: <その repo の mise-action に合わせたバージョン>
      # PR の manifest 由来の lifecycle script は実行しない
      - run: bun install --ignore-scripts
      - name: bun.lock が変わったときだけ push する
        run: |
          if git diff --quiet bun.lock; then
            echo 'bun.lock is already in sync'
            exit 0
          fi
          git config user.name 'github-actions[bot]'
          git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
          git add bun.lock
          git commit -m 'build(deps): regenerate bun.lock for workspace bump'
          git push
```

要点:

- **`pull_request` で動かし、`pull_request_target` は使わない**: GitHub は公開 repo の `pull_request_target` を既定で止める（run が `startup_failure` になる）。dependabot が起こした `pull_request` workflow の `GITHUB_TOKEN` は既定で read-only だが、`permissions: contents: write` で head へ push できる。secret は使わない
- **ガード**: `actor == 'dependabot[bot]'` かつ head が同一 repo（fork PR を除外）かつ bun の更新 PR（branch が `dependabot/bun/`）。`pull_request` は PR head の workflow 定義で動くので、github_actions の更新 PR ではこの job の action 自体が差し替わった版で write token を持つ。lockfile の再生成が要るのは bun の PR だけなので、ほかの ecosystem では動かさない
- **PR の manifest 由来の lifecycle script は実行しない**: write token を持ったまま PR head のコードを checkout するので、install 時に `postinstall` 等を走らせない。`bun install --ignore-scripts` で入れる
- **lockfile に差分があるときだけ commit & push**: dependabot が lockfile を正しく含めた PR では no-op になる
- **厳密には防止ではなく自動修復**: PR 直後の `--frozen-lockfile` CI が一度落ちる。`GITHUB_TOKEN` での push は workflow を起動しないので、修復 commit の後に CI は自動では走り直さず、人が re-run する
- `mise-action` の `version` や不要な tool の除外（参考実装では `env.MISE_DISABLE_TOOLS` で重い tool を省いている）は repo の実情に合わせる
