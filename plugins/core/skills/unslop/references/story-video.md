# Story video

`story.mjs` plays one HTML file in which every step only changes CSS, so the old screen turns into the new one in place. [Eight frames of one](refs/story-dashboard-frames.webp) show how it should look.

`node <skill folder>/scripts/story.mjs <story.html> <out.mp4> [--wide]` renders about 10 seconds. It needs Playwright in the project and ffmpeg, and uses the installed Chrome when there is one.

## Story file

- Copy the original screen into `unslop-story/story.html` with its styles inline. Those rules are step 0. Don't exaggerate them, because viewers take step 0 for the real screen.
- List three to five steps in the head: `<meta name="unslop-steps" content="Spacing, Color and icons, Type and copy, Details">`. A name containing Spacing shows spacing measurements, and one containing Details shows corner outlines.
- Write the changes of step 1 under `.s1`, step 2 under `.s2`, and so on. The classes add up. Change values, never structure.
- Choose the crop with `<meta name="unslop-frame" content="0 0 960">`: x, y, and width in page pixels. Start at the screen's top left corner, close on where the change shows most.
- The page renders 1440 wide and at least 900 tall. Don't size anything from `100vh`.

## What needs its own markup

| Change | Markup |
| --- | --- |
| New words | `<span class="swap" data-at="3"><span class="from">Old</span><span class="to">New</span></span>`, at most eight |
| Something disappears at step 2 | `data-out="2"` |
| Something appears at step 4 | `data-in="4"`, with its space reserved |
| Gradient or glow | its own layer, faded with `opacity` over the solid color |
| Emoji becomes an icon | both stacked in one box, crossfaded with `opacity` |
| Pill corner | the radius as half the height, such as `23px`, not `9999px` |

## Redlines

- `data-gap` on the blocks of one vertical stack, for four to six measured gaps. Name each stack when there are several, such as `data-gap="sidebar"`.
- `data-radius` on two to four buttons or cards whose corners change.
- `data-slop="Gradient text"` on at most five clear examples. Optional.

## Check

- [ ] Step 0 matches a screenshot of the original.
- [ ] `--play` in place of the output path shows the loop in a browser, and nothing jumps.
- [ ] Frames pulled from the video with ffmpeg look right.
- [ ] The `unslop by @heydamir` credit is still in the frame, as the license asks.
