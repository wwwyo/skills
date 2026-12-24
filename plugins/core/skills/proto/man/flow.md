# flow — screens/<id>/flow.js

```js
flow({
  title: "Check off an item",
  choices: { undo: { A: "Show Undo at the bottom", C: "Ask before checking off" } },
  nodes: {
    open: { flow: "Undo a wrong press", as: "Open the list", state: { items: […], done: [], asking: false } },
    struck: {
      from: "open", click: "#eggs", as: "Press Eggs",
      "undo=A": { state: { done: ["eggs"] }, doc: { "#toast": "Goes away after 4 seconds" } },
      "undo=C": [
        { state: { asking: true } },
        { click: "#confirm", as: "Press Check off", state: { done: ["eggs"], asking: false } },
      ],
    },
  },
});
```

## nodes

Each one is a step and the screen it shows. Its name becomes the ref (`strike/struck`). One that differs by alternative is still one step: each alternative has its own screens there, numbered from 1.

| Key | Meaning |
| --- | --- |
| `as` | The heading of the screen, in words for the viewer. Required |
| `doc` | Text shown beside this screen. A string is about the screen as a whole: what situation it shows. An object is about elements, each named as in a ref (`":host"` is the whole screen): rules that cannot be seen, such as when an element appears or disappears, limits and what repeated presses do |
| `state` | The properties given to the screen. With `from`, write only what changes from the previous screen |
| `from` | The previous screen. What follows is placed to the right. If several screens follow, they are ordered top to bottom by where their press happens, so that lines do not cross |
| `flow` | A screen without `from` starts a new flow, and this is its name. Each flow starts from a different situation. It heads that part of the diagram and is listed under the feature |

Write one of these for the action done on the previous screen.

- `click: "#id"`: press
- `type: "#id"` with `text: "Milk"`: type
- `wait: 4000`: wait. The same milliseconds as `after` in the screen

Leave it out for things that happen outside the screen, such as a network result. `diagnostics` performs each action and checks that the result equals `state`.

## choices

Alternative flows: ways a step could go, of which one will be built. Optional. Each has a letter and a name, and holds the screens it takes at that step; then the outer flow goes on. The first is the recommended one. One choice can be used on several screens, which then switch together. The picked one is set on the property of the same name (`this.undo` above).

- Override only what differs with `"undo=C": {…}`. Its `state` and `doc` are added to those of the step
- Use an array when an alternative takes several screens. Use `null` for a screen the alternative does not have
- Where a screen differs by alternative, the diagram shows tabs for the alternatives under `as`, with the name and the screens of the picked one
- A following `from: "struck"` connects to the last of them, `from: "struck/1"` to the first

Once one is chosen, write its screens as ordinary steps. Delete `choices`, the other alternatives, and what only they used in `screen.js`.
