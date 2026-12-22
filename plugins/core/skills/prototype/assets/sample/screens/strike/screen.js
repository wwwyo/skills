const lastName = (s) => s.items.find((i) => i.id === s.last)?.name;

prototype({
  // 決める所の答えは s.<決める所の id> に入る。案ごとの違いは、これを見て描き分ける
  view: (s) => listScreen(s, {
    // C は2回押すので、「1回押すだけで消せる」を満たさない
    meets: { left: "left", row: s.undo !== "C" && "tap" },
    row: (i) => s.undo === "B" && i.done && html`<span class="back" data-meets="back" data-doc="行のどこを押しても戻る">戻す</span>`,
    over: html`
      ${s.items.some((i) => i.done) && html`<button class="clear" data-key="clear" data-do="clear" data-meets="tidy" data-doc="消した物が1つでもある時だけ出る">買った物を片付ける</button>`}
      ${s.undo === "A" && html`
        <div class="toast ${s.toast ? "open" : ""}" data-key="toast" data-doc="4秒で消える。続けて別の物を消したら、中身が新しい物に変わる">
          <span>「${lastName(s)}」を買った</span><button data-do="undo" data-meets="back">元に戻す</button>
        </div>`}
      ${s.undo === "C" && html`
        <div class="shade ${s.asking ? "open" : ""}" data-key="shade" data-do="cancel"></div>
        <div class="sheet ${s.asking ? "open" : ""}" data-key="ask">
          <b>「${lastName(s)}」を消しますか？</b>
          <button data-do="confirm">消す</button><button class="plain" data-do="cancel" data-meets="back">やめる</button>
        </div>`}`,
  }),

  act: {
    toggle: (s, id, later) => {
      const hit = s.items.find((i) => i.id === id);
      s.last = id;
      if (s.undo === "C" && !hit.done) { s.asking = true; return; }
      hit.done = !hit.done;
      s.toast = hit.done;
      if (hit.done) later(4000, "hideToast", id);
    },
    confirm: (s) => { s.items.find((i) => i.id === s.last).done = true; s.asking = false; },
    cancel: (s) => { s.asking = false; },
    undo: (s) => { s.items.find((i) => i.id === s.last).done = false; s.toast = false; },
    hideToast: (s, id) => { if (!id || id === s.last) s.toast = false; },
    clear: (s) => { s.items = s.items.filter((i) => !i.done); s.toast = false; },
  },

  flows: [
    {
      id: "wrong", title: "押し間違えて、戻す", as: "一覧を開く",
      start: { items: [item("牛乳"), item("卵"), item("食パン"), item("玉ねぎ")], last: "", toast: false, asking: false },
      doc: "店の中で、1つ目を手に取ったところ",
      steps: [
        { do: "toggle", arg: "卵", as: "「卵」を押す", id: "struck" },
        // 案で手順が違う所は、choice と案ごとの手順を書く
        {
          choice: "undo",
          A: { do: "undo", as: "「元に戻す」を押す" },
          B: { do: "toggle", arg: "卵", as: "もう一度「卵」を押す" },
          C: { do: "cancel", as: "「やめる」を押す" },
        },
      ],
    },
    {
      id: "right", title: "合っていたので、片付ける", from: "wrong/struck",
      steps: [
        { choice: "undo", A: { do: "hideToast", auto: true, as: "4秒たつ" }, C: { do: "confirm", as: "「消す」を押す" } },
        { do: "clear", as: "「買った物を片付ける」を押す" },
      ],
    },
  ],
});
