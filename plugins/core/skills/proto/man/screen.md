# screen — screens/<id>/screen.js

Define one Lit element named `screen-<id>`. No imports are needed: `LitElement` `html` `css` `svg` `nothing` `repeat` `when` `classMap` `styleMap` `after` `image` are already available.

```js
customElements.define("screen-strike", class extends LitElement {
  static properties = { undo: {}, items: {}, done: {} };

  render() {
    return html`${repeat(this.items, (i) => i.id, (i) => html`
      <button id=${i.id} data-meets="tap" data-doc="Press again to undo" @click=${() => this.toggle(i.id)}>${i.name}</button>`)}`;
  }
  toggle(id) { this.done = this.done.includes(id) ? this.done.filter((d) => d !== id) : [...this.done, id]; }

  static styles = css`button { min-height: 48px; }`;
});
```

## Rules

- Draw every state in `render()` from properties alone. Do not split elements by screen or alternative; branch on the values
- List every property in `static properties`. Do not give initial values; they come from `state` in `flow.js`
- Do not change arrays and objects in place. Assign a new value, or the screen is not redrawn
- Put styles in `static styles`. The values in `tokens/` and `components/*.css` are already included
- Give an `id` to elements that `flow.js` acts on, and to elements that move when reordered, opened or closed
- Put parts used by two or more screens in `components/`, written the same way
- Do not use tag names that start with `ui-` or `proto-`; the viewer uses them

## Attributes

| Attribute | Meaning |
| --- | --- |
| `data-meets` | Names of the requirements this element meets, separated by spaces. Put a requirement checked by pressing on the element to press, and one checked by looking on the element to look at |
| `data-doc` | A rule that cannot be seen: when it appears or disappears, limits, what repeated presses do. Leave out what can be seen |

## Things that change over time

Do not use `setTimeout`. Put `after` on an element. It counts only while the element is shown, and starts over when the third value changes.

```js
html`<div ${after(4000, () => { this.toast = false; }, this.last)}>…</div>`
```

Time stands still in the diagram. `diagnostics` advances it by the `wait` in `flow.js`.
