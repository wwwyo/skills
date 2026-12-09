#!/usr/bin/env bash
# domain-modeling の生成器が Design Doc の Markdown を描く部分（md_to_html・md_cells）の回帰テスト。
# 表として読めない `|` 行で段落ブランチが 1 行も進まず永久に返らなかったこと、セル内のインライン
# コードの `|` で行がずれていたことを固定する。生成器は timeout 付きで回し、返らない入力を失敗にする。
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
python3 - <<'PYTHON'
import json, subprocess, sys, tempfile
from pathlib import Path

SKILL = Path('plugins/core/skills/domain-modeling')
TOOL = SKILL / 'tools' / 'domain_viz.py'
MODEL = SKILL / 'assets' / 'domain-viz-example' / 'model.txt'


def render(doc):
    """The Markdown before the model marker, as the generator draws it."""
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / 'doc.md'
        path.write_text(doc, encoding='utf-8')
        try:
            out = subprocess.run([sys.executable, str(TOOL), '--types', str(MODEL),
                                  '--doc', str(path), '--dump'],
                                 capture_output=True, text=True, timeout=10)
        except subprocess.TimeoutExpired:
            raise AssertionError('did not return in 10s (the paragraph branch stops making progress)')
    if out.returncode != 0:
        raise AssertionError(f'exit {out.returncode}: {out.stderr.strip()}')
    return json.loads(out.stdout)['doc']['before']


# A `|` line that is not a table row has no separator under it, or is indented so the row
# branch does not read it; either way it is body text and the generator must still finish.
cases = [
    ('`|` line without a separator',
     '# T\n\n| 説明\n\n<!-- domain-model -->\n',
     '<h1>T</h1>\n<p>| 説明</p>'),
    ('indented table',
     '# T\n\n | 案 | 採否 |\n | --- | --- |\n | A | 採用 |\n\n<!-- domain-model -->\n',
     '<h1>T</h1>\n<p>| 案 | 採否 |<br>| --- | --- |<br>| A | 採用 |</p>'),
    ('`|` line after a paragraph',
     '# T\n\n説明\n| a | b |\n\n<!-- domain-model -->\n',
     '<h1>T</h1>\n<p>説明</p>\n<p>| a | b |</p>'),
    # `|` inside inline code separates nothing, so the cell count matches the header
    ('`|` inside inline code',
     '# T\n\n| 状態 | `注文 | 返品` |\n| --- | --- |\n| 済 | `a | b` |\n\n<!-- domain-model -->\n',
     '<h1>T</h1>\n<table class="resp"><thead><tr><th>状態</th><th><code>注文 | 返品</code></th></tr></thead>'
     '<tbody><tr><td>済</td><td><code>a | b</code></td></tr></tbody></table>'),
    # A code span nothing closes is not a cell boundary either: fall back to splitting every `|`
    # instead of swallowing the rest of the row into one cell.
    ('unclosed inline code',
     '# T\n\n| 見出し |\n| --- |\n| a` | b |\n\n<!-- domain-model -->\n',
     '<h1>T</h1>\n<table class="resp"><thead><tr><th>見出し</th></tr></thead>'
     '<tbody><tr><td>a`</td><td>b</td></tr></tbody></table>'),
]

errors = []
for name, doc, want in cases:
    try:
        got = render(doc)
    except AssertionError as e:
        errors.append(f'{name}: {e}')
        continue
    if got != want:
        errors.append(f'{name}: want {want!r}, got {got!r}')

for error in errors:
    print(f'error: {error}', file=sys.stderr)
sys.exit(1 if errors else 0)
PYTHON
echo "OK: domain-viz draws unreadable '|' lines as body text and keeps code spans whole"
