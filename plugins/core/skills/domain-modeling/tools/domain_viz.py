#!/usr/bin/env python3
"""Render a domain model (TS-like pseudocode + optional viz spec) into one HTML file.

Usage:
  python3 domain_viz.py --types model.txt [--spec viz.json] [--doc design-doc.md] --out design.html
  python3 domain_viz.py --types model.txt --dump   # print parsed data as JSON

With --doc, the page is the Design Doc itself: its Markdown is rendered and the
model's parts go where the doc has a `<!-- domain-model -->` line.

Input formats are defined in ../references/domain-viz.md. Standard library only.
"""
import argparse
import json
import re
import sys
from pathlib import Path

TEMPLATE = Path(__file__).resolve().parent.parent / "assets" / "domain-viz.html"
PLACEHOLDER = "/*__DATA__*/null"
INLINE_ENUM_MAX = 12  # literal unions up to this size are shown inline, larger ones open as a box

AGG_HEAD = re.compile(r"^//\s*=====\s*(.+?)\s*$")
SHARED_HEAD = re.compile(r"^//\s*-----")
API_HEAD = re.compile(r"^//\s*>>>>>\s*(.+?)\s*$")
RULE = re.compile(r"^//\s*(?:守ること|invariant)\s*[:：]\s*(.+)$", re.I)
TYPE_DECL = re.compile(r"^(?:export\s+)?type\s+([^\s<=]+)(?:<.*?>)?\s*=\s*(.*)$")
FIELD = re.compile(r"^\s+(?:readonly\s+)?([^?:\s]+)(\?)?\s*:\s*(.*?)\s*;?\s*(?://\s*(.*))?$")
KEY = re.compile(r"^(PK|FK)(?:\s*[・/,、]\s*(PK|FK))?(?:\s*[。:：]\s*|\s+|$)")
LITERAL = re.compile(r"'[^']*'|\"[^\"]*\"")

ID_NAME = re.compile(r"(ID|Id|コード|Code|Key)$")
DATE_NAME = re.compile(r"年度|日付|日時|時刻|Date|Time|At$")
URL_NAME = re.compile(r"^(URL|Url|url)$|URL$")
MASTER_NOTE = re.compile(r"マスタ|master", re.I)
METHODS = ("GET", "POST", "PUT", "PATCH", "DELETE")
API_FIELDS = ("method", "path", "request", "response", "errors", "reads", "writes")
ERROR = re.compile(r"(\d{3})\s*\??\s*:\s*('[^']*'|\"[^\"]*\")")


DOC_MARKER = "<!-- domain-model -->"


class ParseError(Exception):
    pass


def esc(text):
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


INLINE = re.compile(r"`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)")
# Lines that end a paragraph and are drawn by their own branch. A line that reaches the
# paragraph branch still starts one, so the branch always consumes at least one line.
PARA_STOP = re.compile(r"^(#{1,4}\s|```|\||\s*([-*]|\d+\.)\s|\s*<!--)")


def md_inline(text):
    out, pos = [], 0
    for m in INLINE.finditer(text):
        out.append(esc(text[pos:m.start()]))
        code, bold, label, href = m.groups()
        if code is not None:
            out.append(f"<code>{esc(code)}</code>")
        elif bold is not None:
            out.append(f"<b>{md_inline(bold)}</b>")
        elif re.match(r"https?://|#", href):
            out.append(f'<a href="{esc(href)}">{md_inline(label)}</a>')
        else:  # relative links point nowhere inside an Artifact
            out.append(md_inline(label))
        pos = m.end()
    out.append(esc(text[pos:]))
    return "".join(out)


def md_cells(line):
    """Split a table row on `|`, except inside inline code (`a | b` is one cell)."""
    cells, buf, in_code = [], [], False
    body = line.strip().strip("|")
    for ch in body:
        if ch == "`":
            in_code = not in_code
            buf.append(ch)
        elif ch == "|" and not in_code:
            cells.append("".join(buf).strip())
            buf = []
        else:
            buf.append(ch)
    if in_code:  # an unclosed code span: split every `|` rather than swallowing the row
        return [c.strip() for c in body.split("|")]
    cells.append("".join(buf).strip())
    return cells


def md_to_html(text):
    """The Markdown a Design Doc needs: headings, paragraphs, lists, tables, code and mermaid fences."""
    lines, out, i = text.splitlines(), [], 0
    while i < len(lines):
        line = lines[i]
        if line.startswith("```"):
            lang, body = line[3:].strip(), []
            i += 1
            while i < len(lines) and not lines[i].startswith("```"):
                body.append(lines[i])
                i += 1
            cls = ' class="mermaid"' if lang == "mermaid" else ""
            out.append(f"<pre{cls}>{esc(chr(10).join(body))}</pre>")
            i += 1
        elif h := re.match(r"^(#{1,4})\s+(.*)$", line):
            n = len(h[1])
            out.append(f"<h{n}>{md_inline(h[2])}</h{n}>")
            i += 1
        elif line.lstrip().startswith("<!--"):
            while i < len(lines) and "-->" not in lines[i]:
                i += 1
            i += 1
        elif re.match(r"^\s*([-*]|\d+\.)\s+", line):
            tag = "ol" if re.match(r"^\s*\d+\.", line) else "ul"
            items = []
            while i < len(lines) and (m := re.match(r"^\s*(?:[-*]|\d+\.)\s+(.*)$", lines[i])):
                items.append(f"<li>{md_inline(m[1])}</li>")
                i += 1
            out.append(f"<{tag}>{''.join(items)}</{tag}>")
        elif line.startswith("|") and i + 1 < len(lines) and re.match(r"^\|[\s:|-]+\|?\s*$", lines[i + 1]):
            head = "".join(f"<th>{md_inline(c)}</th>" for c in md_cells(line))
            i += 2
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                rows.append("<tr>" + "".join(f"<td>{md_inline(c)}</td>" for c in md_cells(lines[i])) + "</tr>")
                i += 1
            out.append(f'<table class="resp"><thead><tr>{head}</tr></thead><tbody>{"".join(rows)}</tbody></table>')
        elif not line.strip():
            i += 1
        else:
            # A line that is not a table row (no `| ---` separator under it, or an indented `|`)
            # still belongs to the body, so it starts the paragraph instead of stopping it.
            para, i = [lines[i].strip()], i + 1
            while i < len(lines) and lines[i].strip() and not PARA_STOP.match(lines[i]):
                para.append(lines[i].strip())
                i += 1
            out.append(f"<p>{'<br>'.join(md_inline(x) for x in para)}</p>")
    return "\n".join(out)


# 担当者・更新日・状態 under the title are the doc's bookkeeping, which the Artifact's own
# history already shows, so the page leaves out that paragraph. Only those three keys.
DOC_META = re.compile(r"^(#\s+.+\n)\s*\n((?:(?:担当者|更新日|状態)[:：].*\n)+)(?=\s*\n|\Z)", re.M)


def build_doc(doc_text):
    """Split the doc at the marker line. The first `# ` heading is the page title."""
    doc_text = DOC_META.sub(r"\1", doc_text, count=1)
    parts = re.split(r"^\s*" + re.escape(DOC_MARKER) + r"\s*$", doc_text, flags=re.M)
    if len(parts) != 2:
        raise ParseError(f"doc needs exactly one {DOC_MARKER} line where the model goes (found {len(parts) - 1})")
    title = re.search(r"^#\s+(.+?)\s*$", doc_text, re.M)
    return {"before": md_to_html(parts[0]), "after": md_to_html(parts[1]), "title": title[1] if title else None}


def split_comment(text):
    """Split `code // comment` while ignoring // inside string literals."""
    in_str = None
    for i, ch in enumerate(text):
        if in_str:
            if ch == in_str:
                in_str = None
        elif ch in "'\"":
            in_str = ch
        elif text.startswith("//", i):
            return text[:i].rstrip(), text[i + 2:].strip()
    return text.rstrip(), ""


def split_top(code, seps=";,"):
    """Split on separators that are outside brackets and string literals."""
    out, depth, in_str, start = [], 0, None, 0
    for i, ch in enumerate(code):
        if in_str:
            if ch == in_str:
                in_str = None
        elif ch in "'\"":
            in_str = ch
        elif ch in "{<[(":
            depth += 1
        elif ch in "}>])":
            depth -= 1
        elif ch in seps and depth == 0:
            out.append(code[start:i])
            start = i + 1
    out.append(code[start:])
    return [p.strip() for p in out if p.strip()]


def parse_fields(line, lineno):
    """Fields on one line (`a: X; b: Y  // comment`). The comment goes to the last field."""
    code, comment = split_comment(line)
    parts = split_top(code)
    rows = []
    for j, part in enumerate(parts):
        m = FIELD.match("  " + part)
        if not m:
            raise ParseError(f"line {lineno}: cannot read field: {part}")
        note = comment if j == len(parts) - 1 else ""
        key = ""
        k = KEY.match(note)
        if k:
            key = "・".join(x for x in (k.group(1), k.group(2)) if x)
            note = note[k.end():].strip()
        rows.append({"name": m.group(1), "optional": bool(m.group(2)),
                     "type": m.group(3).strip(), "note": note, "key": key})
    return rows


def parse_types(text):
    types = {}
    aggs, apis = [], []
    cur = api = None
    lines = text.split("\n")
    i = 0
    while i < len(lines):
        line = lines[i]
        lineno = i + 1
        if m := AGG_HEAD.match(line):
            cur, api = {"title": m.group(1), "rules": [], "types": []}, None
            aggs.append(cur)
        elif m := API_HEAD.match(line):
            cur, api = None, {"title": m.group(1), "types": []}
            apis.append(api)
        elif SHARED_HEAD.match(line):
            cur = api = None
        elif m := RULE.match(line):
            if cur is None:
                raise ParseError(f"line {lineno}: invariant outside an aggregate")
            cur["rules"].append(m.group(1).strip())
        elif m := TYPE_DECL.match(line):
            name = m.group(1)
            rhs, note = split_comment(m.group(2))
            rhs = rhs.strip().rstrip(";").strip()
            one = re.fullmatch(r"((?:[^{}]*&)?)\s*\{(.*)\}", rhs)
            if one:  # one-line object: type X = { a: A; b: B } or Base & { … }
                base = re.sub(r"<.*>", "", one.group(1)).strip().rstrip("&").strip() or None
                types[name] = {"kind": "obj", "rows": parse_fields(one.group(2), lineno) if one.group(2).strip() else [],
                               "note": note, "base": base}
            elif rhs.endswith("{"):
                base = rhs[:-1].strip().rstrip("&").strip() or None
                rows = []
                i += 1
                while i < len(lines) and not lines[i].startswith("}"):
                    body = lines[i]
                    if body.strip() and not body.strip().startswith("//"):
                        rows += parse_fields(body, i + 1)
                    i += 1
                if i >= len(lines):
                    raise ParseError(f"line {lineno}: unterminated object type {name}")
                types[name] = {"kind": "obj", "rows": rows, "note": note, "base": base}
            else:
                if rhs == "":  # multi-line union: type X =\n  | A\n  | B
                    parts = []
                    while i + 1 < len(lines) and lines[i + 1].strip().startswith("|"):
                        i += 1
                        code, c = split_comment(lines[i].strip()[1:])
                        parts.append(code.strip().rstrip(";"))
                        note = note or c
                    rhs = " | ".join(parts)
                types[name] = {"kind": "alias", "rhs": rhs, "note": note}
            if cur is not None:
                cur["types"].append(name)
            if api is not None:
                api["types"].append(name)
        i += 1
    for a in aggs:
        if not a["types"]:
            raise ParseError(f"aggregate '{a['title']}' has no type")
    return types, aggs, apis


class Model:
    def __init__(self, types, aggs):
        self.types = types
        self.aggs = aggs
        self.bases = {t["base"] for t in types.values() if t.get("base")}
        for b in self.bases:
            if b not in types or types[b]["kind"] != "obj":
                raise ParseError(f"base type '{b}' must be an object type")

    def literals(self, name):
        t = self.types.get(name)
        if not t or t["kind"] != "alias":
            return None
        parts = [p.strip() for p in t["rhs"].split("|")]
        if parts and all(LITERAL.fullmatch(p) for p in parts):
            return parts
        return None

    def is_enum(self, name):
        return self.literals(name) is not None

    def is_union(self, name):
        t = self.types.get(name)
        if not t or t["kind"] != "alias" or self.is_enum(name):
            return False
        parts = [p.strip() for p in t["rhs"].split("|")]
        return len(parts) > 1 and all(p in self.types for p in parts)

    def boxable(self, name):
        t = self.types.get(name)
        return bool(t) and name not in self.bases and (
            t["kind"] == "obj" or self.is_union(name)
            or (self.is_enum(name) and len(self.literals(name)) > INLINE_ENUM_MAX))

    def rows(self, name):
        t = self.types[name]
        return (self.rows(t["base"]) if t.get("base") else []) + t["rows"]

    def kind_of(self, expr):
        e = re.sub(r"<.*>", "", expr).strip()
        if e.endswith("[]"):
            return "arr"
        if e == "boolean":
            return "bool"
        if LITERAL.search(e):
            return "enum"
        if " & " in e or e.startswith("{"):
            return "obj"
        if " | " in e:
            parts = [p.strip() for p in e.split("|")]
            if all(p in self.types for p in parts):
                return "obj"
        return self.kind_of_name(e)

    def kind_of_name(self, name, seen=()):
        if name in ("string",):
            return "text"
        if name in ("number", "bigint"):
            return "num"
        if name == "boolean":
            return "bool"
        t = self.types.get(name)
        if not t:
            return "text"
        if t["kind"] == "obj" or self.is_union(name):
            return "obj"
        if self.is_enum(name) or MASTER_NOTE.search(t["note"]):
            return "enum"
        if ID_NAME.search(name):
            return "id"
        if DATE_NAME.search(name):
            return "date"
        if URL_NAME.search(name):
            return "url"
        rhs = t["rhs"]
        if rhs in self.types and rhs not in seen:
            return self.kind_of_name(rhs, seen + (name,))
        return self.kind_of(rhs) if rhs != name else "text"

    def box(self, name):
        t = self.types[name]
        if t["kind"] == "obj":
            rows = self.rows(name)
        elif self.is_enum(name):
            rows = [{"name": "", "optional": False, "type": t["rhs"], "note": "", "key": ""}]
        else:
            rows = [{"name": "次のどれか", "optional": False, "type": t["rhs"], "note": "", "key": ""}]
        out = []
        for r in rows:
            out.append([r["name"], r["optional"], r["type"], r["note"], r["key"], self.kind_of(r["type"])])
        kind = "enum" if self.is_enum(name) else "obj"
        return {"name": name, "note": t["note"], "kind": kind, "rows": out}

    def refs(self, box):
        found = []
        for r in box["rows"]:
            expr = LITERAL.sub("", r[2])
            for tok in re.findall(r"[^\s<>\[\]{}|&,:;()=]+", expr):
                if tok != box["name"] and self.boxable(tok) and tok not in found:
                    found.append(tok)
        return found

    def reachable(self, starts):
        """Boxable types reachable from `starts`, breadth first."""
        order, todo = [], list(starts)
        while todo:
            n = todo.pop(0)
            if n in order:
                continue
            order.append(n)
            todo += self.refs(self.box(n))
        return order

    def inline_enums(self):
        return {n: self.literals(n) for n in self.types
                if self.is_enum(n) and len(self.literals(n)) <= INLINE_ENUM_MAX}

    def aggregates(self):
        out = []
        for a in self.aggs:
            root = a["types"][0]
            if self.types[root]["kind"] != "obj":
                raise ParseError(f"root type '{root}' of '{a['title']}' must be an object type")
            order = self.reachable([root])
            title = a["title"]
            name_m = re.match(r"^(.*?)\s*[（(]", title)
            desc_m = re.search(r"[)）]\s*[:：]\s*(.+)$", title)
            out.append({
                "title": title,
                "name": root,
                "label": name_m.group(1) if name_m else root,
                "description": desc_m.group(1) if desc_m else "",
                "proposed": "★" in title,
                "rule": "。".join(r.rstrip("。") for r in a["rules"]),
                "boxes": [self.box(n) for n in order],
            })
        return out

    def auto_refs(self, aggs):
        """Edges from FK fields whose type is another root's single-PK type."""
        pk_owner, shared = {}, set()
        for a in aggs:
            pks = [r for r in a["boxes"][0]["rows"] if "PK" in r[4]]
            if len(pks) == 1 and "FK" not in pks[0][4] and pks[0][2] in self.types:
                ty = pks[0][2]  # only a dedicated ID alias identifies one root; `string` etc. do not
                if ty in pk_owner:
                    shared.add(ty)
                pk_owner[ty] = a["name"]
        for ty in shared:
            del pk_owner[ty]
        edges = []
        for a in aggs:
            for b in a["boxes"]:
                for r in b["rows"]:
                    target = pk_owner.get(r[2])
                    if not target or "FK" not in r[4]:
                        continue
                    label = "" if r[0] == target else r[0]
                    e = {"from": a["name"], "to": target, "label": label}
                    if e not in edges:
                        edges.append(e)
        return edges


def build_overview(model, aggs, spec):
    ov = dict(spec.get("overview") or {})
    by_name = {a["name"]: a for a in ov.get("aggregates", [])}
    unknown = set(by_name) - {a["name"] for a in aggs}
    if unknown:
        raise ParseError(f"overview.aggregates not found in types: {sorted(unknown)}")
    merged = []
    for a in aggs:
        s = by_name.get(a["name"], {})
        merged.append({
            "name": a["name"],
            "label": s.get("label", ""),
            "responsibility": s.get("responsibility", a["description"]),
            "invariant": s.get("invariant", a["rule"]),
            "proposed": s.get("proposed", a["proposed"]),
            "children": s.get("children", []),
        })
    ov["aggregates"] = merged
    if "refs" not in ov:
        ov["refs"] = model.auto_refs(aggs)
    names = {a["name"] for a in merged}
    for a in merged:
        prev, own = a["name"], set()
        for c in a["children"]:
            if c["name"] in names:
                raise ParseError(f"overview child '{c['name']}' duplicates another node name")
            parent = c.get("parent", prev)
            if parent != a["name"] and parent not in own:
                raise ParseError(f"overview child '{c['name']}' has unknown parent '{parent}'")
            names.add(c["name"])
            own.add(c["name"])
            prev = c["name"]
    for e in ov["refs"]:
        for end in (e["from"], e["to"]):
            if end not in names:
                raise ParseError(f"overview.refs endpoint '{end}' is not an aggregate or child node")
    return ov


def check_db(db):
    tables = {}
    for d in db.get("domains", []):
        for t in d.get("tables", []):
            if t["name"] in tables:
                raise ParseError(f"db table '{t['name']}' defined twice")
            tables[t["name"]] = t
    for d in db.get("domains", []):
        for t in d.get("tables", []):
            for c in t.get("columns", []):
                if c.get("ref") and c["ref"] not in tables:
                    raise ParseError(f"db column {t['name']}.{c['name']} refs unknown table '{c['ref']}'")
        for r in d.get("relations", []):
            for end in (r["from"], r["to"]):
                if end not in tables:
                    raise ParseError(f"db relation endpoint '{end}' is not a defined table")


def build_api(model, aggs, apis, intro):
    """API groups from `// >>>>>` sections: object types with a `method` field (own or inherited) are endpoints."""
    roots = {a["name"] for a in aggs}
    groups, seen = [], set()
    for g in apis:
        title = g["title"]
        name_m = re.match(r"^(.*?)\s*[（(]", title)
        desc_m = re.search(r"[:：]\s*(.+)$", title)
        name = (name_m.group(1) if name_m else re.sub(r"[:：].*$", "", title)).replace("★", "").strip()
        agg = name if name in roots else None
        eps, starts = [], []
        for tname in g["types"]:
            t = model.types[tname]
            fields = {r["name"]: r for r in model.rows(tname)} if t["kind"] == "obj" else {}
            if "method" not in fields:
                continue  # a request/response body or other helper type, even one with a path field
            where = f"api {tname}"
            unknown = set(fields) - set(API_FIELDS)
            if unknown:
                raise ParseError(f"{where}: unknown field(s) {sorted(unknown)}; use {', '.join(API_FIELDS)}")
            lit = lambda k: (LITERAL.fullmatch(fields[k]["type"]) and fields[k]["type"][1:-1]) if k in fields else None
            method, path = lit("method"), lit("path")
            if method not in METHODS:
                raise ParseError(f"{where}: method must be one literal of {', '.join(METHODS)}")
            if not path or not path.startswith("/"):
                raise ParseError(f"{where}: path must be one string literal starting with /")
            if (method, path) in seen:
                raise ParseError(f"{where}: {method} {path} defined twice")
            seen.add((method, path))
            rows = []
            for part, label in (("request", "リクエスト"), ("response", "レスポンス")):
                if part in fields:
                    f = fields[part]
                    rows.append([label, f["optional"], f["type"], f["note"], "", model.kind_of(f["type"])])
                    probe = {"name": tname, "rows": [["", False, f["type"]]]}
                    starts += [n for n in model.refs(probe) if n not in starts]
            if "errors" in fields:
                for status, when in ERROR.findall(fields["errors"]["type"]):
                    rows.append([status, False, "", when[1:-1], "", None])

            def roots_of(k, default):
                if k not in fields:
                    return default
                names = [x.strip() for x in fields[k]["type"].split("|")]
                for n in names:
                    if n not in roots:
                        raise ParseError(f"{where}: {k} '{n}' is not an aggregate root")
                return names
            default = [agg] if agg else []
            reads = roots_of("reads", default if method == "GET" else [])
            writes = roots_of("writes", [] if method == "GET" else default)
            eps.append({"method": method, "path": path, "summary": tname, "note": t["note"],
                        "rows": rows, "reads": reads, "writes": writes})
        if not eps:
            raise ParseError(f"api section '{title}' has no endpoint (an object type with a method field)")
        groups.append({"name": re.sub(r"\s*[:：].*$", "", title).replace("★", "").strip(), "aggregate": agg,
                       "intro": desc_m.group(1) if desc_m else "", "proposed": "★" in title,
                       "endpoints": eps, "boxes": [model.box(n) for n in model.reachable(starts)]})
    return {"intro": intro, "groups": groups}


def build(types_text, spec, doc_text=None):
    types, raw_aggs, apis = parse_types(types_text)
    model = Model(types, raw_aggs)
    aggs = model.aggregates()
    data = {
        "title": spec.get("title", "ドメインモデル"),
        "lead": spec.get("lead", ""),
        "overview": build_overview(model, aggs, spec),
        "aggregates": aggs,
        "inlineEnums": model.inline_enums(),
        "db": spec.get("db"),
    }
    if data["db"]:
        check_db(data["db"])
    data["api"] = build_api(model, aggs, apis, (spec.get("api") or {}).get("intro", "")) if apis else None
    data["doc"] = None
    if doc_text is not None:
        data["doc"] = build_doc(doc_text)
        data["source"] = types_text
        if "title" not in spec and data["doc"]["title"]:
            data["title"] = data["doc"]["title"]
    return data


def render(data, template_text):
    if PLACEHOLDER not in template_text:
        raise ParseError(f"template has no {PLACEHOLDER} placeholder")
    payload = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    title = data["title"].replace("&", "&amp;").replace("<", "&lt;")
    return template_text.replace(PLACEHOLDER, payload).replace("__TITLE__", title)


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--types", required=True, help="TS-like pseudocode of the types and API (one file)")
    p.add_argument("--spec", help="viz spec JSON (overview / db / api); optional")
    p.add_argument("--doc", help="Design Doc Markdown with a <!-- domain-model --> line; optional")
    p.add_argument("--out", help="output HTML path")
    p.add_argument("--template", default=str(TEMPLATE), help="HTML template")
    p.add_argument("--dump", action="store_true", help="print parsed data JSON instead of HTML")
    a = p.parse_args(argv)
    try:
        spec = json.loads(Path(a.spec).read_text()) if a.spec else {}
        doc = Path(a.doc).read_text() if a.doc else None
        data = build(Path(a.types).read_text(), spec, doc)
        if a.dump:
            print(json.dumps(data, ensure_ascii=False, indent=2))
            return 0
        if not a.out:
            p.error("--out is required unless --dump")
        Path(a.out).write_text(render(data, Path(a.template).read_text()))
    except (ParseError, ValueError, KeyError, TypeError, AttributeError, OSError) as e:
        print(f"domain_viz: {type(e).__name__}: {e}", file=sys.stderr)
        return 1
    summary = {"out": a.out, "aggregates": [x["name"] for x in data["aggregates"]],
               "tables": sum(len(d.get("tables", [])) for d in (data["db"] or {}).get("domains", [])),
               "endpoints": sum(len(g["endpoints"]) for g in (data["api"] or {}).get("groups", []))}
    print(json.dumps(summary, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
