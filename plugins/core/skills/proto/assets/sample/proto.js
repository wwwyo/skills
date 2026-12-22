// アプリの名前・画面の大きさ・条件
window.APP = {
  title: "買い物リスト",
  size: [390, 780],

  // 画面ごとに切り替えられる条件。先頭がふだんの姿。選んだ名前は :host([data-theme="dark"]) のように CSS からも見える
  conditions: {
    theme: { light: { title: "ライト" }, dark: { title: "ダーク" } },
    width: { phone: { title: "スマホ" }, small: { title: "小さいスマホ", size: [320, 568] }, tablet: { title: "タブレット", size: [768, 1024] } },
    text: {
      usual: { title: "ふつうの文字" },
      long: {
        title: "長い文字",
        state: (s) => {
          s.items = s.items.map((i) => ({ ...i, name: { 牛乳: "低脂肪の牛乳（赤いパックのほう、1リットルを2本）", 卵: "卵 10個入り、割れていないか見てから" }[i.name] ?? i.name }));
        },
      },
    },
  },
};
