# proto

A folder with `proto.js` is one prototype. Any name works (`create app` uses `design`).

```
design/
├── proto.js            app name, icon, breakpoints, conditions         → man project
├── tokens/*.css        colors, type, spacing                           → man project
├── components/         parts (*.js) and CSS added to every screen (*.css)
├── images/             images, used in a screen as image("milk.jpg")
└── screens/<id>/       1 folder = 1 feature; the id is also its URL and ref
    ├── *.md            requirements and other documents for the panel  → man docs
    ├── flow.js         the steps and the actions between them           → man flow
    └── screen.js       the Lit element that draws the screens          → man screen
```

Everything in `tokens/` and `components/` is loaded in name order and available to every screen, with no import or registration. Files anywhere else are not read; `diagnostics` reports the ones put in the wrong place.

Nothing outside the folder is read, and the HTML it builds loads nothing from outside. While you work, `serve` and the commands that open Chrome also block connections to the outside, and `diagnostics` reports the attempt.

## Words

- **Feature**: one folder in `screens/`. Requirements belong to a feature
- **Flow**: steps in order, starting from a situation of its own (`flow` in `flow.js`). Every flow is part of the feature
- **Step**: one numbered place in a flow. It shows a screen, or splits into alternative flows
- **Alternative flow**: a flow A, B or C nested under a step of another flow (`choices` in `flow.js`). Only one of them will be built. When it ends, the outer flow goes on
- **Screen**: what people see at a step, in one state (one of the `nodes` in `flow.js`)
- **Action**: what is done on a screen to get to the next one: a press, typing or a wait

## What the viewer sees

- Left panel: the list of features, each with its flows under it, and each flow with its steps. Picking any of them moves the diagram there; every row with something under it starts closed, and what is in front of its name, the icon, the number or the letter, opens and closes it; the document button on its row opens its requirements in the panel. The width can be changed
- Top right: the folder button opens the files above and their contents, where `tokens/` appears as previews. The button next to it sets the conditions for every screen. Several can be checked at once, and each screen is then stacked once per combination; while using a screen, one is picked. The count at the end opens the list of comments
- Flow: the screens joined by lines, with requirements and rules next to the elements they are about. A step with alternative flows has tabs under its heading; the picked alternative is named next to them, shown below, and continues to the right
- On each screen: with Select, clicking a screen selects it and its row in the panel; clicking a text beside it selects only that text and the element it is about; clicking an arrow selects the arrow and the element it starts from. The screen can be used in place and its text selected. The buttons on its top right corner, shown on hover, open it at full size and reset it to its `state`
- Bottom center: Select (V), Hand (H, or hold Space; drag to move the diagram) and Comment (C). Scrolling moves the diagram with any of them. A screen opened at full size moves and zooms the same way: it is never shrunk below a readable size, so in a small window part of it is reached by moving. On a phone, a phone-sized screen fills the display instead

## topics

- `docs`: requirements and documents
- `screen`: screens and components
- `flow`: flows, steps, actions and alternatives
- `project`: proto.js, conditions and tokens
- `refs`: how to point at screens and elements
