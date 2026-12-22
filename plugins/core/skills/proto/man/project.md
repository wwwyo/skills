# project — proto.js and tokens/

```js
window.APP = {
  title: "Shopping list",
  icon: "🛒",
  size: [390, 780],
  conditions: {
    theme: { light: { title: "Light" }, dark: { title: "Dark" } },
    width: { phone: { title: "Phone" }, small: { title: "Small phone", size: [320, 568] } },
  },
};
```

- `icon`: the icon of the browser tab: an emoji, or the name of an image in `images/`. Optional. `init --icon` sets it, copying an image file into `images/`
- `size`: the screen size. `[390, 780]` for a phone, `[1280, 800]` for a desktop
- `conditions`: ways to view each screen. The first of each is the usual one. Optional. List only what depends on the user's device or settings: theme, width, language. For different content, such as long names or zero items, add a screen to `flow.js`

There are two ways to respond to a condition.

- Colors and the like: the picked name is set on the screen as `data-*`. Match it in CSS with `:host([data-theme="dark"])`
- Width: give it a `size`. Write layout that depends on width with `@container`, not `@media`

## tokens/*.css

Copy the app's token values. Change `:root` to `:host`. They apply to every screen and component, so there is one place to change them.

```css
:host { --ground: #fff; --ink: #1a1a1a; background: var(--ground); color: var(--ink); }
:host([data-theme="dark"]) { --ground: #161616; --ink: #f2f2f2; }
```

Name colors, lengths, corner radii, shadows and text sizes as custom properties. Viewers see them as previews under `tokens/` in the file list, with values that depend on a condition side by side. Name text sizes `--text-*`, corner radii `--round-*` or `--radius-*`, and fonts `--font-*` to get a preview of that kind.

External fonts are not loaded. Use fonts that come with the OS.
