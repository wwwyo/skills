#!/usr/bin/env bash
# skill・reference・intent に決定の経緯メモを残さない（AGENTS.md「Skills 管理」）。誰がいつ決めたかは
# commit と PR が持ち、skill に書くと読むたびに文脈を食い、古くなっても消されない。出典の確認日のような
# 変わりうる事実の日付は対象にせず、「誰が決めたか」と「日付つきの決定の括弧書き」だけを拾う。
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
python3 - <<'PYTHON'
import pathlib, re, sys
memo = re.compile(
    r'ユーザー判断|オーナー判断|本人判断'
    r'|(?:ユーザー|オーナー|本人)(?:が決めた|が決定|の決定)'
    r'|のは(?:ユーザー|オーナー|本人)の(?:希望|判断|指示)'
    r'|20\d\d-\d\d-\d\d\s*の\S{0,6}(?:導入|変更|判断|決定)'
    r'|[（(]20\d\d-\d\d-\d\d[、,]'
    r'|(?<![\d/])\d{1,2}/\d{1,2}\s*(?:に)?\s*(?:本人|ユーザー|オーナー)'
)
paths = sorted(pathlib.Path('plugins').glob('*/skills/**/*.md')) + sorted(pathlib.Path('.agents/skillctrl/intents').glob('*.md'))
errors = []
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
