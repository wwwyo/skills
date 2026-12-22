// アプリの名前・breakpoint・条件
window.APP = {
  title: "買い物リスト",
  icon: "🛒",

  // 画面を見る大きさ。先頭がふだん
  breakpoints: { sp: [390, 780], tablet: [768, 1024], pc: [1280, 800] },

  // 画面ごとに切り替えられる条件。先頭がふだんの姿。選んだ名前は :host([data-theme="dark"]) のように CSS からも見える
  conditions: {
    theme: { light: { title: "ライト" }, dark: { title: "ダーク" } },
  },
};
