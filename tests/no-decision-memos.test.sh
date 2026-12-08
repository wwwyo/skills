#!/usr/bin/env bash
# skill・reference・intent に決定の経緯メモを残さない（AGENTS.md「Skills 管理」）。誰がいつ決めたかは
# commit と PR が持ち、skill に書くと読むたびに文脈を食い、古くなっても消されない。出典の確認日のような
# 変わりうる事実の日付は対象にせず、「誰が決めたか」と「日付に決定の語が続く書き方」だけを拾う。
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
python3 - <<'PYTHON'
import pathlib, re, sys
date = r'(?:20\d\d[-/.]\d{1,2}[-/.]\d{1,2}|(?<![\d/.])\d{1,2}/\d{1,2}(?![\d/])|(?:20\d\d年)?\d{1,2}月\d{1,2}日)'
decision = r'(?:判断|決定|決め|方針|採用|削除|廃止|変更|やめ|導入)'
memo = re.compile(
    r'ユーザー判断|オーナー判断|本人判断'
    r'|(?:ユーザー|オーナー|本人)(?:が決めた|が決定した|の決定)'
    r'|のは(?:ユーザー|オーナー|本人)の(?:希望|判断|指示)'
    rf'|{date}[^。）)\n]{{0,20}}?{decision}'
    rf'|{date}\s*(?:に)?\s*(?:本人|ユーザー|オーナー)'
)
must_flag = [
    '（2026-12-08、ユーザー判断）',
    '（2026-12-06、stack を削除）',
    '12/8 本人が決めた',
    '2026-10-03 の初回導入では',
    '2026/12/08 の判断で削除',
    '12月8日に決めた',
    '12/8 の決定で stack を削除',
]
must_pass = [
    '（2026-10-04、公式サイトで確認）',
    '確認日 2026-10-04',
    '（確認 2026-10-04、doc updated 2026-09-29）',
    '`cf` v1.0.0-beta.12 で確認 2026-10-13）。Always Use HTTPS を変えるには',
    '実行前は本人の判断に残す',
]
errors = [f'self-test: should flag {s!r}' for s in must_flag if not memo.search(s)]
errors += [f'self-test: should not flag {s!r}' for s in must_pass if memo.search(s)]
paths = sorted(pathlib.Path('plugins').glob('*/skills/**/*.md')) + sorted(pathlib.Path('.agents/skillctrl/intents').glob('*.md'))
for path in paths:
    for number, line in enumerate(path.read_text(encoding='utf-8').splitlines(), 1):
        match = memo.search(line)
        if match:
            errors.append(f'{path}:{number}: decision memo "{match.group(0)}"; keep the rule and its reason, put who decided and when in the commit and PR')
if errors:
    print('\n'.join(errors))
    sys.exit(1)
print(f'ok: {len(paths)} files')
PYTHON
