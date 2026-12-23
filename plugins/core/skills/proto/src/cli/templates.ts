// create が書くファイル
export const PROJECT_JS = (title: string, breakpoints: (readonly [name: string, width: number, height: number])[], icon?: string) => `// App name, breakpoints and conditions
window.APP = {
  title: ${JSON.stringify(title)},${icon ? `
  icon: ${JSON.stringify(icon)},` : ""}

  // Screen sizes to view each screen at. The first is the usual one
  breakpoints: { ${breakpoints.map(([name, w, h]) => `${name}: [${w}, ${h}]`).join(", ")} },

  // Conditions each screen can be viewed under. The first is the usual one. CSS can match the picked name: :host([data-theme="dark"])
  conditions: {
    theme: { light: { title: "Light" }, dark: { title: "Dark" } },
  },
};
`;
export const TOKENS_CSS = `/* The app can import this file as it is: :root is for the app, :host for the screens here */
:root, :host { color-scheme: light; --ground: #fff; --ink: #1a1a1a; background: var(--ground); color: var(--ink); font: 16px/1.6 system-ui, sans-serif; }
:root[data-theme="dark"], :host([data-theme="dark"]) { color-scheme: dark; --ground: #161616; --ink: #f2f2f2; }
`;
export const REQUIREMENTS_MD = `# Requirements

TODO: who has trouble, and when

- first: TODO one sentence that can be answered yes or no
`;
export const FLOW_JS = (title: string) => `flow({
  title: ${JSON.stringify(title)},
  nodes: {
    open: { as: "Open the screen", state: { pressed: false } },
    pressed: { from: "open", click: "#press", as: "Press the button", state: { pressed: true } },
  },
});
`;
export const SCREEN_JS = (id: string) => `customElements.define("screen-${id}", class extends LitElement {
  static properties = { pressed: {} };

  render() {
    return html\`
      <main>
        <button id="press" data-meets="first" @click=\${() => { this.pressed = true; }}>\${this.pressed ? "Pressed" : "Press"}</button>
      </main>\`;
  }

  static styles = css\`
    main { padding: 24px; }
  \`;
});
`;
