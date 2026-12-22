---
name: proto
description: Build an HTML prototype that shows requirements and the screen flow side by side, so people can check them by using them. One folder is one feature, with its requirements, a diagram of connected screens, and A/B/C choices to switch between on the spot. Screens are written in Lit; a CLI scaffolds, checks, takes screenshots and writes a single HTML file.
disable-model-invocation: true
---

# proto

Build a prototype to see, use and check requirements, the screen flow and the feel before building the real thing. You write only a few short files. The CLI bundles them into one HTML file and adds the feature list, the requirements panel, the flow diagram, the playable screens and comments.

The CLI is [scripts/proto.mjs](scripts/proto.mjs). It runs on Node 22+ or Bun and uses the local Chrome or Chromium. There is nothing to install. Below, `proto` means `node <this skill's directory>/scripts/proto.mjs`.

```bash
proto --help            # list the commands
proto man               # the overview; read this first
proto man flow          # how to write each part (docs, screen, flow, project, refs)
```

Do not guess syntax you do not know. Look it up with `man` before using it.

## 1. Look around

- If there is a prototype (a folder with `proto.js`, `design/` by default), run `tree` to see its features, requirements and screen refs, and `diagnostics` to learn which problems it already has. If not, create one with `create app --title <app name>`, adding `--icon <image file or emoji>` with the app's own favicon if it has one, and `--breakpoints` if its sizes are not sp, tablet and pc
- If the prototype is for an existing app, copy its colors, type and spacing into `tokens/` and its common parts into `components/`, so it looks like the app does today. Reuse what is already in the prototype instead of rebuilding it
- For an example, see [assets/sample/](assets/sample/). `strike` is a feature with A, B and C choices; `offline` has none

## 2. Write

Add a feature with `create feature <id> --title <feature name>`, then write in this order.

1. **`*.md`**: who has trouble and when, then the requirements, one sentence each, that can be answered yes or no (`man docs`)
2. **`flow.js`**: which screens there are, and what leads from one to the next (`man flow`)
3. **`screen.js`**: one Lit element that draws every state from its properties alone (`man screen`)

- Besides the path where all goes well, put the empty, loading, failed and no-permission states this feature can reach in the flow
- Use wording, names and numbers that could be real. Show content that tends to break the layout, such as long names or zero items, as screens in the flow
- Offer choices only where the decision could really go either way, and make them differ at a glance. Write what each one gains and loses in a `.md`
- Do not explain what can be seen. Use `data-doc` only for rules that cannot be seen: when something disappears, limits, what repeated presses do

## 3. Look at it

```bash
proto render strike -o <temp dir>/flow.png                                # the flow diagram
proto render strike/struck --context undo=B --context theme=dark -o …     # one screen, with another choice and condition
```

Do not imagine the result from the source. Open the PNG and fix overlaps, overflow, cut-off text and the order in which things draw the eye. Look at every choice, every breakpoint, and the dark and long-content screens. Keep the images out of the prototype folder.

## 4. Check

- Get `diagnostics` to say "No problems". It performs every step you wrote under each choice and condition, and checks that the result equals the `state` of the next screen. It also reports elements that cannot be pressed, requirements that do not match the screens, and choices that look the same as the recommended one
- Open the built HTML in a browser and use it from the play button. Images do not show the speed of motion, interruptions or reach

## Show it

People comment by picking an element with the button at the bottom center. How to hand it over depends on where they look at it.

**On the same computer**: keep `serve` running in the background and give them the URL it prints.

```bash
proto serve             # prints a URL and runs until stopped
proto comments          # open comments (id, anchor, text, replies)
proto comments reply <id> "<text>"
proto comments done <id>
```

When asked to look at the comments, read them with `comments`, pass each anchor to `render` as it is to see what it points at, then fix it and mark it `done`. Open pages follow file changes. If a comment needs an answer, or you decide not to act on it, do not mark it `done`; `reply` with the question or the reason and let them decide. The reply appears under the comment on the open page, and their answer comes back in `comments`. A reply of theirs reopens a resolved comment.

**As an HTML file**: the built `index.html` loads nothing from outside, so it opens as it is. Comments stay in the viewer's browser. "Copy all" in the comment list at the top right turns them into text with anchors; ask them to paste it to you.

**As an Artifact**: if you can create Artifacts, publish it, share the link, and publish fixes as new versions of the same Artifact. If the publishing tool accepts capability declarations, pass `{ "comments": { "customAnchors": true } }`; comments then become claude.ai comments and reach you without copying. Their anchors (`strike/struck?undo=A&theme=dark #restore`) can be passed to `render` as they are. If none of this is available, send screenshots.

Tell them only which flow to try and what you need them to decide.

## Hand it over

Write the choices that were made in `agreed` in `flow.js`. Tell whoever builds it, person or agent, where the prototype is and have them read `brief <id>`. It puts together the requirements and how to check them, the rules and the flow of the agreed choices from the current files. Do not copy its output elsewhere, where it would go stale.

What must be kept is the requirements in the `.md` files and `data-doc`. Behavior that exists only in `screen.js` is a placeholder, so before handing over, write behavior worth keeping in `data-doc` and what was left undecided in a `.md`. Do not copy prototype code into the product.
