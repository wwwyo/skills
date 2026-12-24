# docs — screens/<id>/*.md

Every `.md` file is shown in the panel, in file name order. With two or more, each file is a tab named after its first `#` heading, or its file name if it has none. Headings and order are up to you.

You can use headings, paragraphs, lists, numbered lists, quotes, tables, code, bold and links (http and https). HTML is shown as text.

## Requirements

Only a list item that starts with a name is special.

```md
- tap: One press with one hand checks an item off
```

Write `data-meets="tap"` on an element of a screen (`man screen`) and this sentence appears next to it, on the first screen of the feature where the element can be seen.

- Names use lowercase letters, digits and hyphens, and are unique within the feature
- A requirement is one sentence a viewer can answer yes or no by looking at the screen or using it
- `diagnostics` reports requirements no element points to, and names with no requirement

## Everything else

The rest of a document is free text: background, the reasons behind choices, open questions. A rule that belongs to one element, such as seconds or a limit, can be the `doc` of a step (`man flow`), and is then shown next to the element.
