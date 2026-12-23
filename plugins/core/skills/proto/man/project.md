# project — proto.js and tokens/

```js
window.APP = {
  title: "Shopping list",
  icon: "🛒",
  breakpoints: { sp: [390, 780], tablet: [768, 1024], pc: [1280, 800] },
  conditions: {
    theme: { light: { title: "Light" }, dark: { title: "Dark" } },
  },
};
```

- `icon`: the icon of the app, shown in the browser tab and next to the app name: an emoji, or the name of an image in `images/`. Optional. `create app --icon` sets it, copying an image file into `images/`
- `breakpoints`: the screen sizes, as `[width, height]`. The names are yours; the first is the usual one, so put `pc` first for a desktop app. Match the app's own breakpoints if it has them. `create app --breakpoints` sets them
- `conditions`: ways to view the screens, picked at the top right for all of them. The first of each is the usual one. Optional. List only what depends on the user's device or settings: theme, language. For different content, such as long names or zero items, add a screen to `flow.js`

There are two ways to respond to a condition.

- Colors and the like: the picked name is set on the screen as `data-*`. Match it in CSS with `:host([data-theme="dark"])`
- Breakpoints: write layout that depends on width with `@container`, not `@media`. Refs take them as `?breakpoint=pc`

## tokens/*.css

The colors, type and spacing of the app, as custom properties. They apply to every screen and component. `:host` is what reaches the screens here, and `:root` what reaches the app: with both, the app can import the same files, and there is no second copy to keep in step.

```css
:root, :host { --ground: #fff; --ink: #1a1a1a; background: var(--ground); color: var(--ink); }
:root[data-theme="dark"], :host([data-theme="dark"]) { --ground: #161616; --ink: #f2f2f2; }
```

Viewers see custom properties as previews under `tokens/` in the file list, with values that depend on a condition side by side. `--text-*` is previewed as a text size, `--round-*` and `--radius-*` as a corner radius, and `--font-*` as a font.

`diagnostics` reports a `var(--name)` that nothing defines, since CSS itself says nothing and falls back to another value. Names defined in `tokens/` and `components/` count for every screen, names defined in `screens/<id>/` only for that feature. `var(--name, fallback)` is not reported: a fallback says the name may be missing.

External fonts are not loaded. Use fonts that come with the OS.
