---
name: unslop
description: Turns a generic, AI-looking screen into one only this product could have. Derives a direction and one or two moments from the product, then fixes spacing, color, icons, copy, type, layout, details, visuals, and motion in that order. Covers Japanese screens and has a script that turns a redesign into a short video.
disable-model-invocation: true
license: CC-BY-4.0
---

# Unslop

A clean screen that could belong to any product is still a template. Give it one thing only this product could have, and keep the rest quiet.

Slop and craft differ in where the richness goes. Slop scatters color and effects over backgrounds, buttons, borders, and labels. Craft keeps those quiet and gathers the richness in one or two moments that people remember.

Work like a designer marking up a print: fix one layer at a time, across the whole screen.

Keep the product's features, content, and order of sections.

## What good looks like

- **One bright element.** Each screen has one polished thing that carries the color and the craft: a rendered object, a painted scene, or a rich chart. Everything around it is quiet, so it reads instantly.
- **Quiet chrome.** Navigation, buttons, and text use the tinted neutrals and one accent. Nothing glows, and nothing competes with the bright element.
- **A clear idea.** You can say in one sentence what the visual shows and why it belongs to this product.
- **Text on calm space.** The headline sits on a part of the image or layout left empty for it, short and specific, with one primary and one secondary action and nothing stacked under them.
- **Real product, real material.** Previews look like the real app with plausible data, and objects look like real things with weight, light, and shadow.

## Direction and moments

Write these five lines before you touch the screen. Take them from what the product does and who uses it, never from a trend.

- **Product.** What it does and for whom, in one sentence.
- **Character.** Two or three concrete words, such as `calm, exact, a little warm`. Clean, modern, sleek, minimal, and premium describe every template, so they don't count.
- **World.** The place or material the product belongs to. A monitoring tool lives near instruments and night shifts, a tool-lending app near the pegboard on a workshop wall.
- **Moments.** One or two places that carry the color and the detail. Pick them from what the product shows.
- **Signature.** One small detail only this product would have, used the same way everywhere.

Then build by them.

- When the repo has a design system, its color, type, and spacing values win over every value in this skill. When one is missing, report it instead of inventing one.
- Let the moment carry information and sit where people use it. In a tool list, draw each tool in its own row, filled when it is on the shelf and dashed when it is lent out, instead of one picture above plain rows.
- Swap in another product's name. If the screen still fits, push the moment and the copy further.

## How much to change

- **Heavy slop.** Signs across color, type, icons, and copy. Do everything below.
- **Light slop.** Mostly designed, with a few signs left. Fix only those. Take the direction from the existing brand and keep the palette, type, layout, and visual. Bigger ideas, such as a missing moment, go into the report as suggestions.
- **No slop.** Say so, and suggest at most two or three small refinements with exact values. Apply them only if the user agrees. Never change a good screen just to make it different.

## Order

Finish one pass across the whole screen before the next, and read its file first.

1. Spacing: [references/spacing.md](references/spacing.md)
2. Color: [references/color.md](references/color.md)
3. Icons: [references/spacing.md](references/spacing.md#icons)
4. Copy: [references/type.md](references/type.md)
5. Type: [references/type.md](references/type.md#type)
6. Layout: [references/layout.md](references/layout.md)
7. Details and charts: [references/details.md](references/details.md)
8. Visuals: [references/visuals.md](references/visuals.md), after a look at the finished screens in [references/refs.md](references/refs.md)
9. Motion: [references/motion.md](references/motion.md)

Spacing comes first because everything else reads differently once the rhythm is right. Copy comes before type and layout because the length of the headline decides its size and place. Visuals and motion come last because the screen has to work without them.

## Check and report

- Run [references/checklist.md](references/checklist.md), render again, and compare with the signs you found at the start.
- Render to check at most three times.
- Report the direction and a few lines per pass about what changed.
- Only when asked, record the change as a video: [references/story-video.md](references/story-video.md).

## Credit

Adapted from [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Some parts are cut, reordered, or rewritten. The scripts and the pictures are unchanged. Keep this credit in copies.
