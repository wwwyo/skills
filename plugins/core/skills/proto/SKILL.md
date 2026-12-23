---
name: proto
description: Build an HTML prototype that shows requirements and the screen flow side by side, so people can check them by using them. One folder is one feature, with its requirements, a diagram of connected screens, and A/B/C choices to switch between on the spot. Screens are written in Lit; a CLI scaffolds, checks, takes screenshots and writes a single HTML file.
disable-model-invocation: true
---

# proto

A prototype to see, use and check requirements, the screen flow and the feel of a product before the real thing is built. It is a folder of short text files. A CLI bundles them into one HTML file and adds the feature list, the requirements panel, the flow diagram, the playable screens and comments.

This page explains what proto is made of and what it can do. When to use it, in what order and how far to take it are up to you and the people you work with.

## Concepts

- **One source for words, flow and screens.** A requirement, the screens that meet it and the actions between them are connected by name, so the diagram and the checks are drawn from the files and not maintained by hand
- **Screens are real.** Each one is a working element that can be pressed and typed in, not a picture. The same element draws every state, so moving from one to the next can be tried as it would feel
- **A screen is a state.** Loading, empty, failed and long content are screens in a flow like any other
- **Alternatives are picked on the spot.** The flows a step could take have tabs where it happens, and the picked one is shown there and carried through the rest of the flow. The decided one is recorded in the files
- **Everything can be pointed at.** Features, screens, alternatives, elements and the text beside them have a ref. The CLI, URLs and comments all use the same form
- **Self-contained.** Nothing outside the folder is read, and the HTML loads nothing from outside

## Layers

What the prototype says, from large to small:

| Layer | What it is |
| --- | --- |
| App | The whole prototype: name, icon, screen sizes, conditions such as the theme |
| Feature | One thing people can do with the app. One folder, with its own requirements |
| Flow | Steps in order. There are two kinds, below |
| Step | One numbered place in a flow. It shows a screen, or splits into alternative flows |
| Screen | What people see at a step, in one state. The same screen can appear again at a later step in another state |
| Element | A part of a screen, which can carry requirements and rules |

The two kinds of flow mean different things to whoever builds the product:

| Kind | Starts from | Means |
| --- | --- | --- |
| Flow | A situation of its own | All of them are part of the feature |
| Alternative flow (A, B, C) | A step of another flow, and is nested under it | Only one of them will be. When it ends, the outer flow goes on |

One decision can change several screens. The alternatives then share a name (`choices` in `flow.js`), and switch together.

What it is written in:

| Layer | What it holds | Manual |
| --- | --- | --- |
| `proto.js` | The app and its conditions | `man project` |
| `tokens/` | Colors, type and spacing, for every screen | `man project` |
| `components/`, `images/` | Parts and images shared by screens | `man screen` |
| `screens/<id>/*.md` | Requirements and any other documents | `man docs` |
| `screens/<id>/flow.js` | Flows, their steps and the actions between them, alternatives | `man flow` |
| `screens/<id>/screen.js` | The Lit element that draws every state | `man screen` |

## The CLI

[scripts/proto.mjs](scripts/proto.mjs) runs on Node 22+ or Bun with the local Chrome or Chromium. There is nothing to install. `proto` below means `node <this skill's directory>/scripts/proto.mjs`; `proto --help` lists every option.

| Command | What it does |
| --- | --- |
| `man [topic]` | The manual. The syntax of each file is only here |
| `create app`, `create feature <id>` | Writes the starting files of a prototype or a feature |
| `tree` | Features, requirements, flows, steps and screens, with their refs |
| `render <ref>` | A PNG of a flow, a screen or an element, for any alternative and condition |
| `diagnostics` | Performs every action for each alternative and condition, and compares the result with the next screen. Also reports elements that cannot be pressed, token names that nothing defines, requirements and screens that do not match, and alternatives that look the same |
| `serve` | A local URL that follows file changes and saves comments in the project |
| `comments`, `comments reply`, `comments done` | Reads, answers and resolves those comments |
| `build` | One HTML file |
| `brief <id>` | What is needed to build and check a feature, from the current files and the agreed alternatives |

[assets/sample/](assets/sample/) is a complete prototype: `strike` has alternative flows, `offline` has none.

## Checking your work

Check a prototype this way before you show it to anyone, and again after each change.

1. Run `diagnostics` and fix what it reports. It checks that the flow works, not how it looks.
2. `render` every screen you changed, at each breakpoint and in each condition and alternative that affects it. Open the PNGs and look at them yourself. Fix what is broken or looks wrong, such as cut-off text, overlaps and uneven spacing, then render again.

## Viewing and comments

The viewer shows the diagram on a board that can be moved and zoomed. Screens can be used in place or opened at full size. `man` describes each control.

People comment on a requirement, a screen, an element or the text beside it. Where a comment is kept depends on where the prototype is open.

| Opened as | Comments |
| --- | --- |
| `serve` URL | Saved in the project's `.comments.json`. Replies go both ways between the page and `comments`. A person's reply reopens a resolved comment |
| HTML file | Kept in that browser. "Copy all" turns them into text with refs |
| claude.ai Artifact | claude.ai comments, if it was published with the capability `{ "comments": { "customAnchors": true } }` |

The anchor of a comment on a screen can be passed to `render` as it is.

## What it is not

The code in `screen.js` is a stand-in, not product code. What a prototype settles is in its requirements, its `data-doc` rules and its agreed alternatives; `brief` collects them.
