# refs — pointing at screens and elements

| ref | Points at |
| --- | --- |
| `strike` | The flow of a feature |
| `strike/struck` | A screen. When a node has several screens, the second is `strike/struck/2` |
| `strike/struck?undo=B` | A screen of another choice |
| `strike/struck?undo=B&theme=dark` | The same with another condition |
| `strike/struck #restore` | An element in a screen |
| `strike/struck #page>>>h1` | An element inside a component. `>>>` steps into the component |

`tree` lists every ref with the number shown on the screen. A number counts the screens of one feature, so "screen 7" means the ref next to 7; it moves when screens are added, so use refs in files and comments. `render` takes any of these forms. Choices and conditions can also be given as `--context undo=B`.

Comment anchors have the same form, so pass one to `render` as it is to see what it points at. A comment on a document in the panel arrives as `strike #tap` (a requirement) or `strike requirements.md/2` (the second block from the top). `render` cannot take those; open the `.md` instead.

URLs of the HTML work the same way: `index.html#strike/struck?undo=B` opens that screen to use it, and `#/screens/strike/flow.js` shows a file.
