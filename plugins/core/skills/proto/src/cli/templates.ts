// init と add が書くファイル
export const PROJECT_JS = (title: string, [w, h]: readonly [number, number]) => `// アプリの名前・画面の大きさ・条件
window.APP = {
  title: ${JSON.stringify(title)},
  size: [${w}, ${h}],

  // 画面ごとに切り替えられる条件。先頭がふだんの姿。選んだ名前は :host([data-theme="dark"]) のように CSS からも見える
  conditions: {
    theme: { light: { title: "ライト" }, dark: { title: "ダーク" } },
  },
};
`;
export const TOKENS_CSS = `/* アプリの token の CSS をそのまま写す（:root は :host に直す） */
:host { color-scheme: light; --ground: #fff; --ink: #1a1a1a; background: var(--ground); color: var(--ink); font: 16px/1.6 system-ui, sans-serif; }
:host([data-theme="dark"]) { color-scheme: dark; --ground: #161616; --ink: #f2f2f2; }
`;
export const REQUIREMENTS_MD = `# 要件

TODO: 誰がどんな時に困っているか

- first: TODO はい・いいえで答えられる1文
`;
export const FLOW_JS = (title: string) => `flow({
  title: ${JSON.stringify(title)},
  nodes: {
    open: { as: "画面を開く", state: { pressed: false } },
    pressed: { from: "open", click: "#press", as: "「押す」を押す", state: { pressed: true } },
  },
});
`;
export const SCREEN_JS = (id: string) => `customElements.define("screen-${id}", class extends LitElement {
  static properties = { pressed: {} };

  render() {
    return html\`
      <main>
        <button id="press" data-meets="first" @click=\${() => { this.pressed = true; }}>\${this.pressed ? "押した" : "押す"}</button>
      </main>\`;
  }

  static styles = css\`
    main { padding: 24px; }
  \`;
});
`;
