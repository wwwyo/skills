#!/usr/bin/env bash
# design-system の tokens-css.py が、`elyx css` の参照する CSS 変数をすべて同じ値で定義することの回帰テスト。
# fixture（tests/fixtures/tokens-css）は小さな Elyx project と、本物の elyx が出した `elyx tokens` と
# `elyx css`（ライト・ダーク）の出力。CI に elyx は無いので、記録した `elyx tokens` を返す偽の elyx を渡す。
# elyx を上げたら `RECORD=1 bash tests/tokens-css.test.sh` で fixture を取り直してからテストを回す。
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
python3 - <<'PYTHON'
import json, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path

GEN = Path('plugins/core/skills/design-system/tools/tokens-css.py').resolve()
FX = Path('tests/fixtures/tokens-css').resolve()

if os.environ.get('RECORD'):
    out = {}
    for f in sorted(FX.glob('design/tokens/*.elyx')):
        rel = f.relative_to(FX)
        j = json.loads(subprocess.run(['elyx', 'tokens', str(rel)], cwd=FX, capture_output=True, text=True, check=True).stdout)
        j['source'] = str(rel)
        j['dependencies'] = [str(Path(d).resolve().relative_to(FX)) for d in j['dependencies']]
        out[f.name] = j
    (FX / 'elyx-tokens.json').write_text(json.dumps(out, indent=2, ensure_ascii=False) + '\n')
    for name, ctx in (('css.css', []), ('css.dark.css', ['--context', 'appearance=dark'])):
        css = subprocess.run(['elyx', 'css', 'design/screens/card.elyx', *ctx], cwd=FX, capture_output=True, text=True, check=True).stdout
        (FX / name).write_text(css)
    (FX / 'elyx-version.txt').write_text(subprocess.run(['elyx', '--version'], capture_output=True, text=True, check=True).stdout)


def refs(css):
    """`elyx css` が参照する変数と、そのフォールバックの値。"""
    return {m.group(1): m.group(2).strip()
            for m in re.finditer(r'var\((--elyx-[\w-]+),\s*((?:[^()]|\([^()]*\))*)\)', css)}


def block(css, selector):
    m = re.search(re.escape(selector) + r'\s*\{([^}]*)\}', css)
    assert m, f'{selector} block is missing'
    return dict(re.findall(r'(--[\w-]+):\s*([^;]+);', m.group(1)))


def run(args, cwd):
    return subprocess.run([sys.executable, *map(str, args)], cwd=cwd, capture_output=True, text=True)


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    shutil.copy(FX / 'elyx.json', root)
    shutil.copytree(FX / 'design', root / 'design')
    fake = root / 'fake_elyx.py'
    fake.write_text(
        'import json, pathlib, sys\n'
        'assert sys.argv[1] == "tokens"\n'
        f'data = json.loads(pathlib.Path({str(FX / "elyx-tokens.json")!r}).read_text())\n'
        'print(json.dumps(data[pathlib.Path(sys.argv[2]).name]))\n')
    elyx = f'{sys.executable} {fake}'
    out = root / 'design/tokens.css'

    r = run([GEN, root, '--elyx', elyx], root)
    assert r.returncode == 0, r.stderr
    css = out.read_text()

    # Every variable `elyx css` reads is defined, with the value Elyx falls back to, in each context.
    light = block(css, ':root')
    dark = {**light, **block(css, '[data-appearance="dark"]')}
    for path, defined in (('css.css', light), ('css.dark.css', dark)):
        used = refs((FX / path).read_text())
        assert used, f'{path} references no variables'
        for name, fallback in used.items():
            assert name in defined, f'{path}: {name} is not defined'
            assert defined[name] == fallback, f'{path}: {name} is {defined[name]}, elyx css falls back to {fallback}'

    r = run([GEN, root, '--elyx', elyx, '--check'], root)
    assert r.returncode == 0 and r.stdout.startswith('unchanged'), r.stdout

    out.write_text(css.replace('rgb(255 255 255 / 1)', 'rgb(254 254 254 / 1)'))
    r = run([GEN, root, '--elyx', elyx, '--check'], root)
    assert r.returncode == 1 and r.stdout.startswith('stale'), r.stdout

    out.write_text(':root { --x: 1px; }\n')
    r = run([GEN, root, '--elyx', elyx], root)
    assert r.returncode == 1 and r.stdout.startswith('skipped-not-generated'), r.stdout

    (root / 'elyx.json').unlink()
    r = run([GEN, root, '--elyx', elyx], root)
    assert r.returncode == 2, r.returncode

print('ok')
PYTHON
