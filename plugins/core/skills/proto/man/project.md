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

Copy the app's token values. Change `:root` to `:host`. They apply to every screen and component, so there is one place to change them.

```css
:host { --ground: #fff; --ink: #1a1a1a; background: var(--ground); color: var(--ink); }
:host([data-theme="dark"]) { --ground: #161616; --ink: #f2f2f2; }
```

Name colors, lengths, corner radii, shadows and text sizes as custom properties. Viewers see them as previews under `tokens/` in the file list, with values that depend on a condition side by side. Name text sizes `--text-*`, corner radii `--round-*` or `--radius-*`, and fonts `--font-*` to get a preview of that kind.

External fonts are not loaded. Use fonts that come with the OS.
