---
name: e2e
description: Agentic end-to-end tests with the e2e runner — setup, browser and mobile flows, agent.act/assert, replay cache, reports, and bug bashes. Use when a project uses e2e, when asked for end-to-end, browser, mobile, or agentic UI tests or a bug bash, or when an e2e run fails.
metadata:
  openclaw:
    homepage: https://e2e.com
    requires:
      bins:
        - node
        - npx
    envVars:
      - name: OPENCODE_API_KEY
        required: false
        description: Model key for agent steps when the project's e2e config uses OpenCode Go; other providers read their own key.
---

# e2e: agentic end-to-end tests

e2e runs UI and API tests that mix agent instructions (`agent.act`,
`agent.assert`, `agent.waitFor`, `agent.extract`) with exact actions and
checks (`screen`, `app`, `context`, `request`, `expect`). Engines:
`@e2e-dev/web` (browsers), `@e2e-dev/mobile` (iOS/Android),
`@e2e-dev/desktop` (macOS and Windows, experimental), and `@e2e-dev/electron` (Electron
apps, experimental).

## Start here: pick the reference for the job

Load only the one reference that matches the current task before acting. Each
stands on its own; inside a long reference, read its `## Contents` list and
jump to the sections you need instead of loading unrelated topics upfront.
`mise x -- e2e guide <topic>` prints the installed package's copy; prefer it
when versions differ. The Rules and e2e 自体の問題 sections below still apply.

| When you are | Topic | Read |
| --- | --- | --- |
| Adding e2e, writing `e2e.config.ts`, starting the app, configuring models or mobile targets | `setup` | [references/setup.md](references/setup.md) |
| Driving the running app live, checking UI changes, taking screenshots or videos, trying locators, recording lines over `e2e mcp` | `mcp` | [references/mcp.md](references/mcp.md) |
| Writing or fixing a test (structure, fixtures, locators, matchers, sessions, `browser`, API tests) | bundled docs | [Bundled docs](#bundled-docs): `node_modules/e2e/docs/reference/test.mdx`, `fixtures.mdx`, `reference/screen.mdx`, `reference/expect.mdx`, `api-testing.mdx` |
| Migrating from Playwright, Cypress, etc. | bundled docs | `node_modules/e2e/docs/migrate/<runner>.mdx` |
| Adding `agent.*` steps, picking models, tuning cost/budgets, replay cache | `agent` | [references/agent.md](references/agent.md) |
| Running tests, CLI flags, CI, reporters, `report.json`, exit codes | `running` | [references/running.md](references/running.md) |
| Fixing a failed run, error codes, rerunning fast, `--headed`, `--debug`, `--ai-trace`, reporting e2e bugs | `debugging` | [references/debugging.md](references/debugging.md) |
| Running goal-driven exploration without a test file (`e2e explore`) | `explore` | [references/explore.md](references/explore.md) |
| Running a bug bash or QA pass across an app or branch | `bug-bash` | [references/bug-bash.md](references/bug-bash.md) |

References keep the rules and point to the docs for full API tables. A
pointer such as `Full reference: docs/reference/cli.mdx.` names a page that
ships in the installed package at `node_modules/e2e/docs/reference/cli.mdx`
and is online at https://e2e.com/docs/reference/cli. Read the page only when
you need an option, matcher, or flag the reference does not show. Complete
examples live at https://github.com/e2e-inc/e2e/tree/main/examples.

## Bundled docs

Never guess e2e APIs, config keys, or CLI flags from memory. Full, version-matched documentation ships inside `node_modules/e2e/docs/` (types in `node_modules/e2e/dist/`, CLI help via `mise x -- e2e --help`, online at https://e2e.com/docs when e2e is not installed yet). Read only the smallest relevant page before writing code:

| Task | Read in `node_modules/e2e/docs/` |
| --- | --- |
| Install, config, targets, services, models | `quickstart.mdx`, `reference/config.mdx`, `models.mdx`, `services.mdx` |
| Test structure, hooks, fixtures, auth sessions | `reference/test.mdx`, `fixtures.mdx`, `authentication.mdx` |
| Local and hosted mobile sessions, device support and cleanup | `mobile.mdx`, `reference/mobile.mdx` |
| Locators, actions, assertions, context, multi-user, API tests | `reference/screen.mdx`, `reference/expect.mdx`, `reference/context.mdx`, `reference/request.mdx`, `api-testing.mdx` |
| Agent steps, budgets, replay cache, executors | `agent-steps.mdx`, `reference/agent.mdx`, `cache.mdx`, `agents.mdx` |
| Standalone core (`@e2e-dev/core`) | `core.mdx`, `reference/core.mdx` |
| CLI flags, CI, reporters | `reference/cli.mdx`, `ci.mdx`, `reference/reporters.mdx` |
| Filter tests by a pull request diff or a JSON selection | `filters.mdx`, `reference/cli.mdx`, `reference/runner.mdx` |
| Debugging failures & error codes | `debugging.mdx`, `reference/errors.mdx` |
| Migrating from Playwright, Cypress, etc. | `migrate/<runner>.mdx` (e.g. `migrate/playwright.mdx`, `migrate/cypress.mdx`) |
| Live MCP sessions, explore, engines | `reference/mcp.mdx`, `explore.mdx`, `web.mdx`, `reference/web.mdx`, `mobile.mdx`, `reference/mobile.mdx`, `desktop.mdx`, `electron.mdx` |

## この環境の既定

導入・モデル設定・telemetry・cache の扱いは
[OpenCode Go setup](references/opencode-go.md) を先に読む。
モデルは `OPENCODE_E2E_MODEL`（現在 `mimo-v2.6-flash`）、キーは mise + age の
`OPENCODE_API_KEY` を使う。[config template](assets/e2e.config.ts) を
対象アプリに合わせる。Vercel Gateway は明示的に選んだ場合だけ使う。

初回起動前から `E2E_TELEMETRY_DISABLED=1` を渡し、MCP・CI にも適用する。
TesterArmy への feedback は自動送信しない。CLI は mise、アプリの依存関係は
exact pin と cooldown 7 日、汎用 skill は skillctrl で管理する。
`init --yes` や未導入 package を取得する `npx` / `dlx` をそのまま使わない。

テストは自分でデータを作成・検証・削除し、前回の残存データに依存しない。
固定値と安定した操作は `screen` + `expect`、判断が必要な操作は `agent.act` にする。
PRD criterion とテストの対応を残し、出荷判断では未確認の criterion も明示する。

モデルの画像入力・schema・tool call の診断 helper は
[debugging の Tools](references/debugging.md#tools)、証跡の秘密混入検査 helper は
[running の Output](references/running.md#output) を必要時に読む。

## Workflow

1. Inspect `e2e.config.ts` (or `.mts`/`.js`/`.mjs`), `package.json`, and
   existing tests, fixtures, helpers, and page objects under `tests/`. Reuse
   existing fixtures, helpers, and locators instead of duplicating setup. If
   e2e is not installed and the user asked for it, read `setup`.
2. Read the one matching reference (for writing tests, read the smallest
   relevant pages under `node_modules/e2e/docs/` — `reference/test.mdx`,
   `fixtures.mdx`, and the specific API pages; `mcp` when driving live, writing
   steps as you walk and preferring `run_code`; `agent` when adding `agent.*`
   steps).
3. Shape each file per the bundled test docs (`reference/test.mdx`): one top-level `describe`
   per feature, one behavior and one goal per test, arrange -> act -> assert
   with every `expect` and `agent.assert` at the end. When `e2e.config.ts`
   configures a model or executor on `agents.default` (or on a named
   `agents.<name>`, selected with `{ agent: '<name>' }` or `--agent <name>`),
   write user flows (forms, buttons, cart/CRUD mutations, navigation, auth)
   with `agent.act` (values in `params`); reuse existing fixtures, helpers,
   and page objects, and do not avoid `agent.act` on new user flows merely
   because a `test.setup` or login file uses `screen.*`. Never assert mid-way
   (use `.waitFor()` on a narrowed locator); name repeated locators/values;
   own server data and cleanup in `test.extend` fixtures (`try`/`finally`).
4. **Audit every test before running:**
   - **Prefer `agent.act` when an agent is configured:** normal UI flows
     (submitting forms, editing/deleting items, navigating, signing out) use
     `agent.act` with `params` (selecting `{ agent: '<name>' }` if only a
     named agent is configured) and end with a verifying matcher or
     `agent.assert` for replay-cache confirmation (reserve `screen.*` actions
     for low-level mechanics like keyboard shortcuts, drag offsets, or empty
     submits, `test.setup` sign-in, or model-less configs).
   - **One behavior per test (no undone actions or unchecked screens):** split
     any test whose title combines two behaviors with "and". Never undo an
     action before asserting its effect (an end state equal to the start hides
     a no-op), and never navigate past a screen before checking what that test
     promised on it.
   - **Second item shown, never the first:** in every test that removes,
     edits, or toggles one item of a list, verify arrange adds two items (`A`,
     then `B`), act targets the **second item shown** (`B` in append order,
     `A` in newest-first order, never the first), and assert checks the first
     item is unchanged. Bad: add `A`, add `B`, delete `A`. Good: add `A`, add
     `B`, delete `B`, assert `B` is gone and `A` is unchanged.
   - **No mid-test assertions:** every `expect` and `agent.assert` sits at the
     end of its test with no action after it.
   - **Every test runs alone:** no test depends on an earlier test's state;
     any test must pass when run alone by `file:line`, twice in a row.
5. Run only the test you edit:
   `E2E_TELEMETRY_DISABLED=1 mise x -- pnpm exec e2e run tests/<feature>.e2e.ts:<line> --action-timeout 5000 --retries 0`
   from the shell,
   keeping the replay cache on until green. Once green, drop
   `--action-timeout` and verify the full suite (and once with `--no-cache`
   if it uses `agent.*`).
6. On failure, fix from the terminal failure block and
   `.e2e/results/<test>/trace.md` first (topic `debugging`); never re-walk
   from scratch over MCP just to inspect a screen.

## Rules

- **No unsolicited setup:** ask before adding e2e if not requested, naming any
  existing framework.
- **Open the app first:** nothing launches automatically. Start every UI test
  with `await app.open()` (or `await screen.navigate('/path')`). Any `screen.*`
  call before that fails with `APP_NOT_OPEN`.
- **CLI and config:** run the installed CLI through mise; inside an app prefer
  `mise x -- pnpm exec e2e ...` (use that repo's package manager), prefixed
  with `E2E_TELEMETRY_DISABLED=1` until the environment setting is active.
  Commands in upstream topics illustrate APIs; apply the local setup rules to
  installation, providers, and process startup. Config and
  test files are ESM (`export default defineConfig({ ... })` or
  `export default { ... } satisfies E2EConfig`); `targets` is required.
- **Imports:** import `expect`, `credentials`, and `secrets` from `e2e`. When
  the project has a typed `tests/e2e-fixtures.ts` (`createTest(config)`), import
  `test`, `describe`, and hooks from it; otherwise import them from `e2e`, or
  from `@e2e-dev/web`, `@e2e-dev/mobile`, `@e2e-dev/electron`, or
  `@e2e-dev/desktop` when using what their engine adds to `context`, flat
  (`context.cookies()`, `context.setLocale()`, `context.closeApp()`). The
  `browser`, `device`, `desktop`, and `electron` fixtures are deprecated:
  write `context`.
- **Secrets:** never put secrets in test code. Declare them under
  `credentials` or `secrets` and pass `credentials.user(name).password` or
  `secrets.get(name)` only to `fill()` or `agent.act` `params`.
- **Locators and waits:** locators resolve lazily; actions and `expect` wait;
  `count()` and `isVisible()` read immediately; two matches fail with
  `LOCATOR_AMBIGUOUS`. Never sleep; wait for state.
- **Test shape:** one behavior per test, arrange -> act -> assert with every
  check at the end. Bad: add, `expect`, toggle, `expect`. Good: two tests,
  each with checks only at the end; mid-way states use `.waitFor()`.
- **Test isolation:** each test owns its starting state and passes alone by
  `file:line` twice in a row. Clean up shared server data in a `test.extend`
  fixture (`try`/`finally`), never at the end of a test body, and never chain
  tests across shared state or branch on `isVisible()`/`count()` without a
  wait.
- **List mutations:** add two items, act on the second item shown (never the
  first), and check the first is unchanged.
- **Agent flows and replay:** when `agents.default` (or a selected
  `agents.<name>`) configures a model or executor, default to `agent.act` for
  UI actions (data in `params`, `unique()` for run-unique values) and end with
  a verifying matcher or `agent.assert` so replay caching records eligible
  `act` steps (reads, `expect.poll`, and plain-value `expect` confirm nothing).
  Reserve `screen.*` actions for low-level mechanics (keyboard shortcuts, drag
  offsets, empty submits), `test.setup`, or model-less configs; split
  `agent.act` when a later step needs a known screen state, risks
  `maxSteps`/`maxModelCalls` budgets, or needs a middle step boundary (topic
  `agent`).
- **Migrating an existing suite:** read `node_modules/e2e/docs/migrate/<runner>.mdx` first, keep the old runner installed and green alongside e2e, port one slice at a time, and prove both suites pass.
- **Reuse existing code:** extend or import existing `tests/`, fixtures,
  helpers, and page objects instead of duplicating setup or locators.
- **MCP sessions:** in a directory without a config, `open_session {engine:
  "@e2e-dev/web", app: {url: "http://localhost:3000"}}` still works (topic
  `mcp`).
- **Runner output:** `.e2e/` is generated output: read it, never edit it.
- **e2e bugs or gaps:** see "e2e 自体の問題" below.

## e2e 自体の問題

コマンド・API・docs の問題はローカルの証跡とともにユーザーに報告する。
`e2e feedback` などで開発元へ自動送信しない。

## Choose test cases

Before writing tests, list the cases each requirement needs. Give each behavior its own test and setup.

- **Inputs:** try each allowed limit and the first value outside it. Where relevant, try empty, whitespace-only, zero, negative and fractional values.
- **Uniqueness:** try a duplicate of a record the test just created, even if the app also has seeded records.
- **Row actions:** repeat each action with each filter, search or sort active. Hide or move an earlier row, act on the second visible row and check which records changed. For filters, also cover groups where all, some or no rows match.
- **Totals:** use at least three counted items with different values and one excluded item. Check the exact result.
- **Rejections:** check the error and that the protected state stayed unchanged. In a separate test, retry with valid input immediately after rejection and verify success.
- **State changes:** test the reverse action from its own starting state. Reload to check persistence. After sign-out, revisit a protected page.
- **Fixed sets:** check the full set and exercise each member that has its own behavior.

Before finishing, match each planned case to an assertion that would fail if the app broke that behavior.

## Example

```ts
import { test as base } from '@e2e-dev/web';
import { credentials, describe, expect, unique } from 'e2e';

const test = base.extend<{ signedIn: { runId: string } }>({
  signedIn: async ({ app, context, request, screen }, use) => {
    const runId = String(Date.now());
    await app.open();
    await screen.getByLabel('Email').fill(credentials.user('demo').username);
    await screen.getByLabel('Password').fill(credentials.user('demo').password);
    await screen.getByRole('button', 'Sign in').tap();
    await screen.getByRole('heading', 'Tasks').waitFor();
    try {
      await use({ runId });
    } finally {
      const cookie = (await context.cookies('/api/tasks')).map((c) => `${c.name}=${c.value}`).join('; ');
      const cleaned = await request.delete(`/api/tasks?prefix=${runId}`, {
        ...(cookie ? { headers: { cookie } } : {}),
        redirect: 'manual',
      });
      expect(cleaned).toBeOK();
    }
  },
});

describe('Tasks', () => {
  test('deletes the second task without affecting the first', async ({ signedIn, agent, screen }) => {
    const first = `${signedIn.runId} First task`;
    const second = `${signedIn.runId} Second task`;

    await agent.act('Add two tasks named {first} and {second}', {
      params: { first: unique(first), second: unique(second) },
    });
    await screen.getByText(second).waitFor();

    await agent.act('Delete the task named {title}', { params: { title: unique(second) } });

    await expect(screen.getByText(second)).toBeHidden();
    await expect(screen.getByText(first)).toBeVisible();
  });
});
```
