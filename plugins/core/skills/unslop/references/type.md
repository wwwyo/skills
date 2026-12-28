# Copy, type, and Japanese screens

## Copy

- Short labels. `Search`, not `Search anything...`.
- A change says what it compares to, such as `+12% vs last month` or `3 fewer than last month`.
- Headlines, subheads, labels, buttons, and captions end without a period. Only paragraphs of several sentences keep theirs.

## Type

- Choose type for the character in the direction. Keep the project's font when it is part of a real brand. A default such as Inter that nobody chose may be swapped when another family fits better. One family for the interface, plus at most one partner: a mono for figures and meta, or a display face for large headlines.
- A few sizes from a scale and two weights, 400 and 500, with 600 at most for rare emphasis. Japanese headings follow the section below.
- Hierarchy comes from size and color, not from weight.
- Sentence case everywhere. `PAID THIS MONTH` with wide tracking becomes `Paid this month`.
- Small text never gets negative letter spacing. To make it readable, go bigger, a bit bolder, or slightly looser. Tight tracking is only for large display text.
- Numbers use `tabular-nums` and one format across the screen. If one figure is `$48,210`, the next is not `$124,860.40`.
- No italic for emphasis.

## Japanese screens

- Set `lang="ja"`, and load a family drawn for Japanese in the weights you use. A Latin family alone falls back to whatever the device has.
- Headings at 600 to 700, because 500 barely separates from 400. No italic.
- Body line height 1.5 to 1.7. Letter spacing 0, and down to -0.02em only on large headings.
- `line-break: strict` for text, `text-wrap: balance` for short headings, and `white-space: nowrap` for buttons and tabs.
- Full-width punctuation. A full sentence keeps its 。, and labels, buttons, and headings have none.
- No small label above every heading.
