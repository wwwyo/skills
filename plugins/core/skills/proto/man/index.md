# proto

A folder with `proto.js` is one prototype. Any name works (`init` uses `design`).

```
design/
├── proto.js            app name, screen size, conditions               → man project
├── tokens/*.css        colors, type, spacing                           → man project
├── components/         parts (*.js) and CSS added to every screen (*.css)
├── images/             images, used in a screen as image("milk.jpg")
└── screens/<id>/       1 folder = 1 feature = 1 page; the id is also its URL and ref
    ├── *.md            requirements and other documents for the panel  → man docs
    ├── flow.js         the screens and the steps between them          → man flow
    └── screen.js       the Lit element that draws the screens          → man screen
```

Everything in `tokens/` and `components/` is loaded in name order and available to every screen, with no import or registration. Files anywhere else are not read; `diagnostics` reports the ones put in the wrong place.

Nothing outside the folder is read, and the HTML it builds loads nothing from outside.

## What the viewer sees

- Left panel: the list of features. Picking one changes the flow; the document button on its row opens its requirements in the panel. The width can be changed
- Top right: the folder button opens the files above and their contents, where `tokens/` appears as previews. The count next to it opens the list of comments
- Flow: the screens joined by lines, with requirements and rules next to the elements they are about. Choices are stacked in one frame; the radio button picks which one continues to the right
- Next to a screen's heading: the play button opens the screen to use it, and the button beside it changes the conditions of that screen alone

## topics

- `docs`: requirements and documents
- `screen`: screens and components
- `flow`: screens, steps and choices
- `project`: proto.js, conditions and tokens
- `refs`: how to point at screens and elements
