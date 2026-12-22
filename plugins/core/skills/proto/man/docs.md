# docs — screens/<id>/*.md

Every `.md` file is shown in the panel, in file name order. With two or more, each file is a tab named after its first `#` heading, or its file name if it has none. Headings and order are up to you.

You can use headings, paragraphs, lists, numbered lists, quotes, tables, code, bold and links (http and https). HTML is shown as text.

## Requirements

Only a list item that starts with a name is special.

```md
- tap: One press with one hand checks an item off
```

Write `data-meets="tap"` on an element of a screen and this sentence appears next to it (`man screen`).

- Names use lowercase letters, digits and hyphens, and are unique within the feature
- Write one sentence a viewer can answer yes or no. If people could disagree on the answer, as with "easy to use", say what has to happen instead
- `diagnostics` reports requirements no element points to, and names with no requirement

## What else to write

- Who has trouble, and when
- For choices: what each one gains and loses, and which you recommend
- What was left undecided

Write detailed rules such as seconds and limits only in `data-doc` on the screen. Written in both places, one gets updated and they disagree.
