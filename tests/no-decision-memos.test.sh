#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
pattern='(ユーザー|オーナー|本人)判断|（[0-9]{4}-[0-9]{2}-[0-9]{2}、'
if hits=$(grep -rnE "$pattern" plugins .agents/skillctrl/intents --include='*.md'); then
  echo "decision memo found (write the rule only; the who/when/why-it-changed goes in the commit and PR):" >&2
  echo "$hits" >&2
  exit 1
fi
echo "no-decision-memos: ok"
