// アプリの名前・画面の大きさ・条件
window.APP = {
  title: "買い物リスト",
  icon: "🛒",
  size: [390, 780],

  // 画面ごとに切り替えられる条件。先頭がふだんの姿。選んだ名前は :host([data-theme="dark"]) のように CSS からも見える
  conditions: {
    theme: { light: { title: "ライト" }, dark: { title: "ダーク" } },
    width: { phone: { title: "スマホ" }, small: { title: "小さいスマホ", size: [320, 568] }, tablet: { title: "タブレット", size: [768, 1024] } },
  },
};
