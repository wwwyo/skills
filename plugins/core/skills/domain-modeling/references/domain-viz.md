# Domain model visualization

Four parts, generated from the pseudocode and an optional spec. With `--doc`, they are drawn inside the Design Doc, so the doc, the pseudocode, and the diagrams are one page and one Artifact.

| Part | Shows | Input |
| --- | --- | --- |
| 1. 集約の概要 | roots, what each aggregate owns, ID references between aggregates | pseudocode (+ `overview` in spec) |
| 2. model の詳細 | each aggregate's types as boxes: PK/FK, optional, union, enum; click a type to expand it in place | pseudocode |
| 3. table 設計 | DB tables per area as ER boxes: PK/FK/判断 columns, proposed tables | `db` in spec |
| 4. API 設計 | which endpoint reads (dotted, Read) or changes (solid) which aggregate; the solid label comes from the endpoint, not the aggregate: `DELETE` is Delete, `POST` without `:` is Create, any other write (custom method, `PUT`, `PATCH`) is Update, so a custom method that creates and a second aggregate that a Create only changes both read wrong; per endpoint a box of request, response and error statuses, whose types open in place | pseudocode (`// >>>>>` sections) |

```sh
python3 tools/domain_viz.py --types model.txt [--spec viz.json] --doc design-doc.md --out design.html
python3 tools/domain_viz.py --types model.txt --dump   # parsed data, for debugging
```

Python 3 standard library only. The page loads mermaid (pinned, SRI) from jsDelivr for the diagrams. Example inputs: [assets/domain-viz-example/](../assets/domain-viz-example/).

## Design Doc (`--doc`, Markdown)

The Design Doc in the [document](../../document/references/design-doc.md) format. Put one `<!-- domain-model -->` line where the four parts go, usually in Design; the tool fails without it. The doc's headings move the model's parts one level down, and the pseudocode itself follows them in a folded block, so the doc does not repeat it. The first `# ` heading is the page title unless the spec sets `title`. The 担当者・更新日・状態 lines right under it stay in the Markdown but not on the page, because the Artifact's history already shows who changed it and when; the rest of the doc is rendered as written.

It renders the Markdown a Design Doc needs: `#`–`####` headings, paragraphs (line breaks kept), `-` and `1.` lists, tables, code fences (a `mermaid` fence becomes a diagram), and inline code, bold, and `http(s)` / `#` links. Raw HTML stays text, and `<!-- -->` comments (the template's guidance) are dropped. A `|` line that is not a table row (a table row needs the `| ---` separator under it) is drawn as body text, not as an error. Without `--doc` the page is the model alone, for a quick look while the model settles.

## Pseudocode (`--types`)

`type` declarations in TS-like syntax. It is pseudocode: nothing compiles it, and only this tool reads it, so write for the reader. The tool fails on what it cannot draw (an unknown method, an endpoint naming a non-root, an unknown table).

- `// ===== <Title>` starts an aggregate. The first `type` after it is the root and must be an object type. Title convention: `Name（root）: what one instance is`; the text after `:` becomes the default responsibility, and `★` in the title marks a proposal.
- `// ----- <label>` starts shared types (value types, IDs, masters) that belong to no aggregate.
- `// 守ること: …` (or `// invariant: …`) inside an aggregate is its invariant.
- Field comments: `name?: Type  // PK・FK。note`. A leading `PK`, `FK` or `PK・FK` (followed by `。`, space or end) becomes the key badge; the rest is the note.
- Give every ID and value its own alias (`type 注文ID = string`), and model shape changes as unions of object types (`type 支払い = カード払い | 振込`, each with a literal discriminator) instead of optional fields that only apply sometimes.
- `type A = Base & { … }` merges Base's fields into A; Base is not drawn on its own.
- Icon kinds come from the alias chain: literal union → choice; alias whose comment says `マスタ`/`master` → choice; name ending in `ID`/`コード`/`Code`/`Key` → ID; name containing `年度`/`日付`/`Date`/… → date; `URL` → link; otherwise the primitive.
- Literal unions with up to 12 values show inline; larger ones open as a box.

Part 2 draws every object/union type reachable from the root, so shared types appear in each aggregate that uses them.

### API sections

- `// >>>>> <Title>` starts an API group, usually one per aggregate root. Title convention: `Root（/path）: what the group does`; when the name before `（` is a root, it is the group's aggregate. `★` marks a proposal.
- In a group, an object type with a `method` field (its own or from `Base & { … }`) is an endpoint, named by what it does (`type 取り消す`); a comment on its `type` line is drawn as a note. Other types there (request bodies, even one with a `path` field) are ordinary types.
- Endpoint fields, all optional except `method` and `path`:

| Field | Write | Drawn as |
| --- | --- | --- |
| `method` | one literal: `'GET'`, `'POST'`, `'PUT'`, `'PATCH'`, `'DELETE'` | coloured badge |
| `path` | one string literal starting with `/`, params as `{注文ID}` | header |
| `request` / `response` | any type expression: a type name, `X[]`, or a short inline object | a row whose types open in place |
| `errors` | `{ 400: '発送済み'; 404: '…' }` on one line | one row per status |
| `reads` / `writes` | root types, `顧客 \| 注文` | dotted / solid line to the aggregate |

- Without `reads` / `writes`, a GET reads the group's aggregate and any other method changes it. A method and path pair appears once.
- Keep each endpoint short: write what a reader needs to follow the design, not every header, query parameter, or error.
- Part 4 is numbered 3 when there is no `db`.

## Spec (`--spec`, JSON, optional)

```jsonc
{
  "title": "…", "lead": "…",
  "overview": {
    "intro": "…",
    "aggregates": [            // by root type name; omitted fields fall back to the pseudocode
      {"name": "注文", "label": "1回の購入", "responsibility": "…", "invariant": "…", "proposed": false,
       "children": [{"name": "明細"}, {"name": "支払い", "parent": "注文", "label": "…"}]}  // parent defaults to the previous child
    ],
    "refs": [{"from": "明細", "to": "商品", "label": "…"}],   // omit to derive from FK fields typed as another root's single PK
    "notes": ["…"]
  },
  "db": {
    "intro": "…",
    "domains": [
      {"name": "注文（order）", "proposed": false, "intro": "…",
       "tables": [{"name": "orders", "root": true, "columns": [
         {"name": "order_id", "type": "string", "key": "PK"},
         {"name": "customer_id", "type": "string", "key": "FK", "ref": "customer",
          "optional": false, "judgment": false, "note": "…", "card": "}o--||", "label": "…"}
       ]}],
       "relations": [{"from": "a", "card": "||--|{", "to": "b", "label": ""}]}
    ]
  },
  "api": {"intro": "…"}     // endpoints themselves live in the pseudocode
}
```

- `ref` draws a relation: `}o--||`, or `}o--o|` when `optional`; `card` / `label` override. Label defaults to the column name.
- `judgment: true` marks a reference the product decided (matching, classification) rather than a fact from the source; it is tagged `判断` on the column and the line.
- A table referenced from another area is drawn there with its PK columns only.
- `root: true` colours the table green. `proposed: true` on a domain titles it `★ …（案）` and excludes it from the table count.
- `relations` is for lines a column cannot express (1:1, parent-child without FK column, derived links).
