---
name: designmd
description: "Write or update a repo's DESIGN.md in the design.md format from what the repo already holds, then lint it and generate its tokens with the `designmd` CLI."
disable-model-invocation: true
---

# designmd

`DESIGN.md` at the repo root is the source of truth for a design's values. Write it in the [design.md format](https://github.com/google-labs-code/design.md). `npx @google/design.md spec --rules` prints the format and the lint rules.

By default, the CSS that code reads is generated from `DESIGN.md`. Change a value in `DESIGN.md` and generate again, and never edit the generated file.

- Values taken from a live site, existing code, Figma, or another design system → [references/extract.md](references/extract.md)
- Japanese UI → [references/japanese-typography.md](references/japanese-typography.md)
- Logo → [references/logo.md](references/logo.md)

## Read before you design

Read the codebase and/or website before designing. The repo and/or website are the source of truth. Start with real content. Pull product names, taglines, and copy from the README. Pull labels, values, and terminology from config files, CLI help text, schemas, and error messages. Nothing invented, nothing placeholder — if the repo doesn't contain it, the design doesn't show it.

Look at existing code for visual identity: color values, type scales, spacing tokens, component patterns. If a design system exists, inherit it. If values are scattered across files, collect them — they reveal visual intent even when undocumented. Read the core logic and data structures, not just the docs. They tell you the product's native shape — a timeline, a graph, a catalog, a pipeline. Let that shape organize the page instead of a section template.

Find what the README leads with. That feature dominates the page. Establish its weight before placing anything else — what matters before what measures.

## CLI

```bash
npx @google/design.md lint DESIGN.md
css=$(npx @google/design.md export --format css-tailwind DESIGN.md) &&
  { echo '/* Generated from DESIGN.md. Edit DESIGN.md, not this file. */'
    echo "$css" | sed 's/^@theme {/:root, :host {/'
  } > design/tokens/tokens.css
```

- Fix every error `lint` reports.
- The second command generates the CSS. It turns the `@theme` block into `:root, :host`, so the variables reach both the app and the [proto](../proto/SKILL.md) screens. `export --help` lists the other formats.
- The generated file only lists variables. Group the values that differ by theme under `light` and `dark` in `DESIGN.md`, and switch them in a hand-written `design/tokens/theme.css`, which replaces the placeholder `colors.css` that proto creates. Its variables refer to the generated ones, such as `--surface: var(--color-dark-surface)` under `:root[data-theme="dark"], :host([data-theme="dark"])`.
- A format drops the tokens it cannot express, such as motion. Compare the output with `DESIGN.md`, write what was dropped in `theme.css`, and update it when the value changes.
