# Dependabot の定期更新

`.github/dependabot.yml`（`version: 2`）を生成する。実際の manifest・lock file に合わせて `updates` の ecosystem・directory を選び、各対象に `schedule.interval: weekly` と `cooldown.default-days: 7` を設定する。GitHub Actions を使う場合は `github-actions`（`directory: "/"`）を加える。[対応する設定値](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference#package-ecosystem) を参照する。

各 `updates` 対象に `groups` を置き、version update をまとめる。group の分け方は `dependency-type` に対応する ecosystem かどうかで変わる。

- 対応する ecosystem（npm・uv・pip・bundler・composer・mix・maven）は2つの group を置く。`development` は `dependency-type: development` だけを付けて major も含める。`production` は `dependency-type: production` と `update-types: [minor, patch]` を付け、production の major は破壊的変更を個別に見るため package ごとの PR のままにする。uv では `[dependency-groups]` と `[build-system] requires` が development、`[project] dependencies` と `optional-dependencies` が production になる
- bun・cargo・github-actions など対応しない ecosystem は、`dependency-type` を付けず `update-types: [minor, patch]` だけの group を1つ置く。major は dev 依存も含めて package ごとの PR になる。`dependency-type` を付けると、Dependabot は実行のたびに「未対応なので無視する」と警告する（dependabot-core の `DependencyGroupEngine::PACKAGE_MANAGERS_SUPPORTING_DEPENDENCY_TYPE`）。今の実装は警告しつつ照合に使っているが、警告どおり無視される変更が入れば group が黙って変わるので、警告の内容に合わせる

security update は group の対象外とし、`applies-to` は既定値が `version-updates` なので書かない（[groups の仕様](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference#groups)）。uv と bun の例:

```yaml
version: 2
updates:
  - package-ecosystem: uv
    directory: "/"
    schedule:
      interval: weekly
    cooldown:
      default-days: 7
    groups:
      development:
        dependency-type: development
      production:
        dependency-type: production
        update-types: [minor, patch]
  - package-ecosystem: bun
    directory: "/"
    schedule:
      interval: weekly
    cooldown:
      default-days: 7
    groups:
      minor-and-patch:
        update-types: [minor, patch]
```

`update-types` は（cargo を除き）`x.y.z` の数字だけで判定するので、`2.0.0-rc.7` から `2.0.0-rc.10` や `2.0.0` のように数字の変わらない prerelease の更新はどれにも当たらず個別 PR になる。`update-types` を付けない `development` では漏れず、それ以外の group では rc を使う package だけが個別 PR で残る。

package ごとに PR を分けると、同じ lockfile の更新が merge のたびにずれて rebase 待ちになり、版を揃える必要のある `ai` と `@ai-sdk/*` 等が別 PR では型検査を通らないこともある。まとめることで、version update の open PR 上限（既定で ecosystem ごとに5件）に詰まって他の更新が出ない状況も減らす。

生成した設定をデフォルトブランチへ commit・push する。更新対象の manifest・workflow がまだなければ、初回追加時に `dependabot.yml` を作成・追記することを完了報告に書く。

JS/TS（`bun.lock` を commit する）の場合は、Dependabot が lockfile 未追従の PR を作ったときに自動修復する workflow も生成する。背景・`pull_request` で動かす理由・雛形は [dependabot-lockfile.md](dependabot-lockfile.md) に従う。
