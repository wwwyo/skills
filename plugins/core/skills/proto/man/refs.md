# refs — pointing at screens and elements

| ref | Points at |
| --- | --- |
| `strike` | The flow of a feature |
| `strike/struck` | A screen. When a node has several screens, the second is `strike/struck/2` |
| `strike/struck?undo=B` | A screen of another alternative |
| `strike/struck?undo=B&theme=dark` | The same with another condition |
| `strike/struck #restore` | An element in a screen |
| `strike/struck #restore::doc` | The text next to an element: `::doc` for its `doc` in `flow.js`, `::<item>` for a requirement. `render` shows the element |
| `strike/struck #page>>>h1` | An element inside a component. `>>>` steps into the component |

The first part is the folder in `screens/`, the second the name of the node in `flow.js`. The viewer also numbers the steps, and `render strike` shows the numbers. Each flow counts from `1.`. A step with alternative flows takes one number, and `A.2` is the second screen of its alternative A. Numbers move when steps are added, so use refs in files and comments. `render` takes any of these forms. Choices and conditions can also be given as `--context undo=B`.

Comment anchors have the same form, so pass one to `render` as it is to see what it points at. A comment on a document in the panel arrives as `strike #tap` (a requirement) or `strike requirements.md/2` (the second block from the top). `render` cannot take those; open the `.md` instead.

URLs of the HTML work the same way: `index.html#strike/struck?undo=B` opens that screen to use it, and `#/screens/strike/flow.js` shows a file.
