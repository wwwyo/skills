# Spacing and icons

## Spacing

- Everything sits on a 4px grid. Margins, paddings, gaps, and fixed heights are multiples of 4. A 2px nudge inside a small control is fine, and an odd value that exactly centers something stays.
- Same thing, same size. Rows in a list share one height and one gap, and cards in a row share one padding.
- Space shows grouping. Space inside a group is smaller than space between groups, so a list reads as one block.
- Things line up. Icons sit in one column, labels start on one line, and numbers align right in one column. Nothing is nudged off the line with a stray translate or an odd margin.
- Padding follows density. Compact panels and sidebars around 16, cards 20 to 24, page edges 24 to 32.
- Navigation is the densest part of an app. Rows are 32 to 36 tall with 2 to 4 between them. A section label sits closer to its own items than to the section above, such as 24 above and 8 below. Measure the sidebar last, because spacing breaks there most often.
- Replace one-off values such as `mt-[13px]` or `py-[11px]` with steps from the scale.

## Icons

- Every emoji used as an icon or as decoration becomes a line icon from one set. Use the set the project already has, otherwise lucide.
- One size and one stroke everywhere: 16 or 18px with a 1.5 stroke.
- Icons take the color of their text role, usually secondary or muted, never their own.
- The icon box has the same width in every row, and the gap to the label is fixed at 8 or 10, so labels align.
- Drop icons that add nothing, such as one in every card title. Categories that need color get a small status dot.
