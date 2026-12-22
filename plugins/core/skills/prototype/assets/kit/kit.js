// prototype skill の土台。scripts/prototype.mjs が、置き場のファイルと合わせて1つの HTML にする。
{
  const $ = (id) => document.getElementById(id);
  const problems = (window.prototypeProblems ??= []);

  // ---- html`` : 値を escape して文字列を組む
  const raw = (v) => Object.assign(Object.create({ toString() { return this.raw; } }), { raw: v });
  const put = (v) =>
    v === null || v === undefined || v === false || v === true ? ""
    : Array.isArray(v) ? v.map(put).join("")
    : v.raw !== undefined ? v.raw
    : String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  window.html = (parts, ...values) => raw(parts.reduce((out, part, i) => out + put(values[i - 1]) + part));

  // images/ の画像。<img src="${image("milk.jpg")}"> のように使う
  window.image = (name) => window.prototypeImages?.[name] ?? (problems.push(`images/${name} がありません`), "");

  // .md から作った docs を先に受け取り、続く screen.js の prototype({…}) と合わせる
  const features = new Map();
  let reading = null;
  window.prototypeDocs = (docs) => features.set(docs.id, (reading = docs));
  window.prototype = (screen) => Object.assign(reading, screen);

  // ---- DOM の小道具
  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter((c) => c !== undefined && c !== null && c !== false));
    return node;
  };
  const parse = (markup) => {
    const t = document.createElement("template");
    t.innerHTML = markup;
    return t.content;
  };

  // ---- 差分だけ直す。要素を残すので CSS の transition と入力中の文字が切れない
  const keyOf = (n) => (n.nodeType === 1 ? n.dataset.key : undefined);
  const morph = (live, next) => {
    const keyed = new Map([...live.children].filter(keyOf).map((n) => [keyOf(n), n]));
    let at = live.firstChild;
    for (const n of [...next.childNodes]) {
      let hit = keyOf(n) ? keyed.get(keyOf(n)) : at && !keyOf(at) ? at : null;
      if (hit?.nodeName !== n.nodeName) hit = null;
      if (!hit) { live.insertBefore(n, at); continue; }
      if (hit === at) at = at.nextSibling;
      else live.insertBefore(hit, at);
      if (n.nodeType !== 1) { if (hit.data !== n.data) hit.data = n.data; continue; }
      for (const { name } of [...hit.attributes]) if (!n.hasAttribute(name)) hit.removeAttribute(name);
      for (const { name, value } of n.attributes) if (hit.getAttribute(name) !== value) hit.setAttribute(name, value);
      if ("value" in n && /^(INPUT|TEXTAREA|SELECT)$/.test(n.nodeName)) {
        if (hit.value !== n.value) hit.value = n.value;
        if (hit.checked !== n.checked) hit.checked = n.checked;
      }
      if (n.nodeName !== "TEXTAREA") morph(hit, n);
    }
    while (at) { const gone = at; at = at.nextSibling; gone.remove(); }
  };

  // ---- 1つの prototype から、案ごとの画面を全部作り、宣言どおりに辿れるかを確かめる
  const build = (id, F, look, prepare) => {
    const report = (text) => problems.push(`screens/${id}: ${text}`);
    const choices = Object.entries(F.choices ?? {}).map(([id, options]) => ({ id, options, pick: Object.keys(options)[0] }));
    const picks = Object.fromEntries(choices.map((c) => [c.id, c.pick]));
    // 決める所の先頭の案が推し。残りは、決める所を1つだけ別の案に替えたもの
    const variants = [{ set: picks }, ...choices.flatMap((c) =>
      Object.keys(c.options).filter((o) => o !== c.pick).map((o) => ({ choice: c, option: o, set: { ...picks, [c.id]: o } })))];

    const act = (state, name, arg, later = () => {}) => {
      if (!F.act[name]) throw new Error(`act に「${name}」がありません`);
      const draft = structuredClone(state);
      return F.act[name](draft, arg, later) ?? draft;
    };
    const control = (dom, step) =>
      step.do
        ? [...dom.querySelectorAll("[data-do]")].find((n) => n.dataset.do === step.do && (step.arg === undefined || n.dataset.arg === String(step.arg)))
        : dom.querySelector(`[data-bind="${Object.keys(step.set)[0]}"]`);
    const frame = (state, step) => {
      const markup = put(F.view(state));
      for (const n of parse(markup).querySelectorAll("[data-do]"))
        if (!F.act[n.dataset.do]) report(`押しても動かない所があります（data-do="${n.dataset.do}" が act に無い）`);
      return { state, markup, ...look(markup), as: step.as ?? "", step };
    };

    const flows = [];
    for (const flow of F.flows) {
      const everyStep = flow.steps.flatMap((s) => (s.choice ? choices.flatMap((c) => Object.keys(c.options)).map((o) => s[o]).filter(Boolean) : s));
      const headed = flow.from ? everyStep : [flow, ...everyStep];
      if (headed.some((s) => !s.as)) report(`「${flow.title}」に、見出し（as）の無い画面があります`);
      const [parentId, at] = flow.from?.split("/") ?? [];
      const parent = flows.find((f) => f.id === parentId);
      const origin = parent ? parent.names.indexOf(at) : 0;
      if (flow.from && !(origin >= 0 && parent)) { report(`from の「${flow.from}」が、先に書いた流れにありません`); continue; }
      const names = [flow.from ? "" : "start", ...flow.steps.map((s) => s.id ?? "")];
      const runs = variants.map((variant) => {
        const first = parent ? parent.runs[variants.indexOf(variant)][origin] : frame(prepare({ ...structuredClone(flow.start), ...variant.set }), flow);
        const frames = [first];
        let last = first;
        for (const entry of flow.steps) {
          const step = entry.choice ? entry[variant.set[entry.choice]] : entry;
          if (!step || !last) { frames.push(null); continue; }
          const where = `「${flow.title}」の「${step.as ?? "?"}」${variant.option ? `（案${variant.option}）` : ""}`;
          try {
            if (!step.do && !step.set) throw new Error("何をするか（do か set）がありません");
            const typed = { ...structuredClone(last.state), ...structuredClone(step.set ?? {}) };
            // 入力してから押す手順は、入力した後の画面に押す所があるかを見る
            if (!step.auto && !control(parse(put(F.view(step.do ? typed : last.state))), step)) {
              report(`${where}で使う所が画面にありません（${step.do ? `data-do="${step.do}"` : `data-bind="${Object.keys(step.set)[0]}"`}）`);
              last.broken = true;
            }
            const next = frame(step.do ? act(typed, step.do, step.arg) : typed, step);
            frames.push(next);
            last = next;
          } catch (error) {
            report(`${where}: ${error.message}`);
            last.broken = true;
            last = null;
            frames.push(null);
          }
        }
        return frames;
      });
      flows.push({ ...flow, names, runs, parent, origin });
    }

    const met = new Set(flows.flatMap((f) => f.runs[0].filter(Boolean).flatMap((x) => x.meets)));
    const claimed = new Set(flows.flatMap((f) => f.runs.flat().filter(Boolean).flatMap((x) => x.meets)));
    for (const [item, words] of Object.entries(F.items)) if (!met.has(item)) report(`文書の「${item}: ${words}」を指す要素が、どの画面にもありません（data-meets="${item}"）`);
    for (const m of claimed) if (!F.items[m]) report(`data-meets の「${m}」が、どの .md の項目にもありません`);
    for (const c of choices) {
      const differs = (v) => flows.some((f) => f.runs[v].some((x, n) => x?.look !== f.runs[0][n]?.look));
      variants.forEach((v, n) => { if (v.choice === c && !differs(n)) report(`案${v.option}「${c.options[v.option]}」が、どの画面でも案${c.pick}と同じです`); });
    }
    return { id, F, choices, variants, flows, act, control };
  };

  const start = async () => {
    const APP = window.APP;
    const banner = () => {
      $("problems").hidden = !problems.length;
      $("problems").textContent = [...new Set(problems)].join("\n");
    };
    if (!APP) {
      problems.push("prototype.js を読めないか、window.APP がありません");
      banner();
      throw new Error(problems.join("\n"));
    }
    const STILL = "*,*::before,*::after{transition:none!important;animation:none!important}";

    // ---- 条件（明るさ・幅・文字の長さなど）。先頭の選択肢がふだんの姿
    const axes = Object.entries(APP.conditions ?? {}).map(([id, options]) => ({ id, options }));
    const conditionOf = (query) => {
      const asked = new URLSearchParams(query);
      const picked = axes.map(({ id, options }) => {
        const name = asked.get(id);
        const key = Object.hasOwn(options, name ?? "") ? name : Object.keys(options)[0];
        return { id, key, usual: key === Object.keys(options)[0], ...options[key] };
      });
      const [W, H] = picked.findLast((p) => p.size)?.size ?? APP.size;
      const changed = picked.filter((p) => !p.usual);
      const next = (id, key) => {
        const all = new URLSearchParams(changed.filter((p) => p.id !== id).map((p) => [p.id, p.key]));
        if (key !== Object.keys(APP.conditions[id])[0]) all.set(id, key);
        return all.size ? `?${all}` : "";
      };
      return {
        W, H, picked, next,
        query: changed.length ? `?${new URLSearchParams(changed.map((p) => [p.id, p.key]))}` : "",
        prepare: (state) => picked.reduce((s, p) => p.start?.(s) ?? s, state),
        // 始める状態まで変わる条件。これが同じなら、触っている途中の状態のまま見た目だけを替えられる
        begins: picked.filter((p) => p.start).map((p) => `${p.id}=${p.key}`).join(),
      };
    };
    const dress = (host, { picked, W, H }) => {
      for (const { id, key } of picked) host.dataset[id] = key;
      host.style.cssText = `width:${W}px;height:${H}px`;
    };

    // 1画面。アプリの CSS を外に漏らさないよう shadow root に描く
    const device = ({ F, condition }, markup, ready) => {
      const host = el("div", { className: "device" });
      const root = host.attachShadow({ mode: "open" });
      root.innerHTML = `<style>:host{display:block;position:relative;overflow:hidden;contain:layout paint;container-type:size;text-align:start}
        *{box-sizing:border-box}#app{height:100%}[data-lit],[data-aim]{outline:var(--ring-width) solid var(--ring)!important;outline-offset:var(--ring-width)!important}[data-aim]{cursor:crosshair}</style>
        <style>${window.APP_CSS ?? ""}</style><style>${F.css ?? ""}</style><style id="still">${STILL}</style><div id="app"></div>`;
      queueMicrotask(ready);
      const app = root.getElementById("app");
      app.append(parse(markup));
      dress(host, condition);
      return { host, app, moving: () => root.getElementById("still").remove() };
    };
    const seen = (n) => n.checkVisibility({ visibilityProperty: true, opacityProperty: true });

    const meetsOf = (dom) => [...dom.querySelectorAll("[data-meets]")].flatMap((n) => n.dataset.meets.split(" ").filter(Boolean));

    // 案どうしを、隠れている要素を除いた見た目で比べる
    const looker = async (F, condition) => {
      let probe;
      await new Promise((ready) => {
        probe = device({ F, condition }, "", ready);
        probe.host.classList.add("probe");
        document.body.append(probe.host);
      });
      const trim = (from, to) => [...from.children].forEach((n, i) => (seen(n) ? trim(n, to.children[i]) : (to.children[i].hidden = true)));
      const look = (markup) => {
        probe.app.replaceChildren(parse(markup));
        const copy = probe.app.cloneNode(true);
        trim(probe.app, copy);
        for (const n of copy.querySelectorAll("[hidden]")) n.remove();
        const meets = meetsOf(copy);
        for (const n of copy.querySelectorAll("*")) for (const name of ["data-meets", "data-doc"]) n.removeAttribute(name);
        return { look: copy.innerHTML.replace(/\s+/g, " "), meets };
      };
      return Object.assign(look, { done: () => probe.host.remove() });
    };

    const made = new Map();
    const make = (id, condition) => {
      const key = id + condition.query;
      if (!made.has(key)) made.set(key, (async () => {
        const F = features.get(id);
        const look = await looker(F, condition);
        try { return Object.assign(build(id, F, look, condition.prepare), { condition }); } finally { look.done(); }
      })());
      return made.get(key);
    };
    const usual = conditionOf("");
    const models = new Map();
    for (const [id, F] of features) {
      if (!F.view || !F.flows) { problems.push(`screens/${id}/screen.js を読めないか、prototype({ title, view, act, flows }) がありません`); continue; }
      if (!F.title) problems.push(`screens/${id}/screen.js: title がありません`);
      try { models.set(id, await make(id, usual)); } catch (error) { problems.push(`screens/${id}/screen.js: ${error.message}`); }
    }
    if (!features.size) problems.push("screens/ に機能がまだありません");
    banner();

    // ---- 要素の名前。コメントの宛先と、同じ要素を何度も説明しないための目印に使う
    const NAMED = ["key", "do", "bind", "doc"];
    const nameOf = (target, app) => {
      const path = [];
      const quote = (v) => `"${v.replace(/["\\]/g, "\\$&")}"`;
      for (let n = target; n && n !== app; n = n.parentElement) {
        const by = NAMED.find((d) => n.dataset[d] !== undefined);
        if (by) return [`[data-${by}=${quote(n.dataset[by])}]${by === "do" && n.dataset.arg !== undefined ? `[data-arg=${quote(n.dataset.arg)}]` : ""}`, ...path].join(">");
        path.unshift(`:nth-child(${[...n.parentNode.children].indexOf(n) + 1})`);
      }
      return ["#app", ...path].join(">");
    };

    // ---- 要件と説明。data-meets と data-doc を書いた要素と同じ高さで、画面の左に出す
    const LINE = "http://www.w3.org/2000/svg";
    const drawn = (tag, className, parent) => {
      const node = parent.appendChild(document.createElementNS(LINE, tag));
      node.setAttribute("class", className);
      return node;
    };
    const notesOn = (F, app, doc) => {
      const found = [...(doc ? [{ text: doc }] : []), ...[...app.querySelectorAll("[data-meets],[data-doc]")].filter(seen).flatMap((node) => [
        ...(node.dataset.meets ?? "").split(" ").filter((item) => F.items[item]).map((item) => ({ node, text: F.items[item] })),
        ...(node.dataset.doc ? [{ node, text: node.dataset.doc }] : []),
      ])];
      return found.filter((note, i) => found.findIndex((o) => o.text === note.text) === i);
    };
    // side は画面の左に接する欄。taken は、欄を横切る線の高さ
    const callouts = (side, notes, taken = []) => {
      const box = side.getBoundingClientRect();
      const scaled = box.height / side.offsetHeight || 1;
      let floor = 0;
      const placed = notes.map((note) => ({ ...note, y: note.node ? Math.max(0, (note.node.getBoundingClientRect().top - box.top) / scaled) : 0 }));
      for (const { node, text, y } of placed.sort((a, b) => a.y - b.y)) {
        const note = el("p", { className: "note" }, text);
        note.onpointerenter = () => node?.setAttribute("data-lit", "");
        note.onpointerleave = () => node?.removeAttribute("data-lit");
        side.append(note);
        let top = Math.max(floor, y);
        for (const line of [...taken].sort((a, b) => a - b)) if (line > top - 6 && line < top + note.offsetHeight + 6) top = line + 8;
        note.style.top = `${top}px`;
        floor = top + note.offsetHeight + 10;
      }
      side.style.minHeight = `${floor}px`;
    };

    // ---- 浮いたパネル。図とは独立に動き、図に効くのはページを選ぶことだけ
    const fill = (top, ...rest) => $("side").replaceChildren(el("div", { className: "top" }, top), el("div", { className: "rest" }, ...rest));
    const fold = (folded) => {
      document.body.classList.toggle("folded", folded);
      $("fold").setAttribute("aria-expanded", String(!folded));
      $("fold").setAttribute("aria-label", folded ? "パネルを開く" : "パネルを畳む");
    };
    $("fold").onclick = () => fold(!document.body.classList.contains("folded"));
    let listing = false;
    const spot = (name, node) => { node.dataset.spot = name; return node; };
    const list = (shown) => { listing = true; fill(el("h1", { textContent: APP.title }), el("ul", { className: "list" }, ...[...models.values()].map((m) => {
      const a = el("a", { href: `#${m.id}` }, m.F.title);
      if (m.id === shown.id) a.setAttribute("aria-current", "page");
      a.onclick = (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        // いま図に出ているページなら、図はそのままにする
        if (m.id === shown.id) e.preventDefault();
        spec(m);
      };
      return el("li", {}, a);
    }))); };
    const spec = (model, open = 0) => {
      listing = false;
      const { F } = model;
      const doc = F.docs[open];
      const tabbed = F.docs.length > 1;
      // コメントの宛先にするため、塊には「ファイル名/順番」、名前の付いた項目には「#名前」を付ける
      const body = (doc?.body ?? []).map((part, i) => spot(`${doc.name}/${i + 1}`, parse(part).firstElementChild));
      for (const part of body) for (const item of part.querySelectorAll("[data-item]")) spot(`#${item.dataset.item}`, item);
      const back = el("button", { type: "button", className: "up", title: "一覧に戻る", onclick: () => list(model) }, icon("back"), F.title);
      fill(el("h2", {}, back), !tabbed && doc?.headed && el("h3", { textContent: doc.title }), ...body);
      if (tabbed) $("side").firstChild.after(el("nav", { className: "tabs" }, ...F.docs.map((page, i) => {
        const tab = el("button", { type: "button", textContent: page.title, onclick: () => { spec(model, i); $("side").querySelectorAll(".tabs button")[i].focus(); } });
        tab.setAttribute("aria-pressed", String(i === open));
        return tab;
      })));
    };

    // ---- 画面ごとの条件。見出しの横のボタンで、その画面だけを切り替える
    const switcher = document.body.appendChild(el("div", { id: "switcher", popover: "auto" }));
    const switchOf = (frame) => {
      const button = el("button", { type: "button", className: "turn" });
      const label = () => {
        const changed = frame.condition.picked.filter((p) => !p.usual).map((p) => p.title);
        button.replaceChildren(icon("tune"), ...changed.length ? [el("span", { textContent: changed.join("・") })] : []);
        button.classList.toggle("changed", changed.length > 0);
        button.setAttribute("aria-label", `この画面の条件を変える（いまは ${frame.condition.picked.map((p) => p.title).join("・")}）`);
      };
      const open = () => switcher.replaceChildren(...axes.map(({ id, options }) => el("div", { className: "switch" }, ...Object.entries(options).map(([key, option]) => {
        const choose = el("button", { type: "button", textContent: option.title });
        choose.setAttribute("aria-pressed", String(frame.condition.picked.some((p) => p.id === id && p.key === key)));
        choose.onclick = async () => {
          await frame.turn(conditionOf(frame.condition.next(id, key)));
          label();
          open();
        };
        return choose;
      }))));
      button.onclick = () => {
        open();
        switcher.showPopover();
        const at = button.getBoundingClientRect();
        switcher.style.left = `${Math.max(8, Math.min(at.left, innerWidth - switcher.offsetWidth - 8))}px`;
        switcher.style.top = `${at.bottom + 6 + switcher.offsetHeight > innerHeight ? Math.max(8, at.top - switcher.offsetHeight - 6) : at.bottom + 6}px`;
      };
      frame.relabel = label;
      label();
      return axes.length ? button : null;
    };

    // ---- 道具はアイコンだけの小さな帯にする
    const ICONS = {
      play: "M5 3.2v9.6L12.8 8z",
      tune: "M2 5h6M12 5h2M2 11h2M8 11h6M10 3a2 2 0 1 0 0 4a2 2 0 1 0 0-4M6 9a2 2 0 1 0 0 4a2 2 0 1 0 0-4",
      less: "M3 8h10",
      more: "M3 8h10M8 3v10",
      whole: "M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10",
      up: "M7 3.5L2.5 8L7 12.5M2.5 8h11",
      back: "M10 3L5 8l5 5",
      next: "M6 3l5 5l-5 5",
      again: "M3.5 8a4.8 4.8 0 1 0 1.6-3.6M5 1.8v3h3",
      beside: "M2.5 3h4.5v10h-4.5zM9 3h4.5v10h-4.5z",
    };
    const icon = (name) => {
      const svg = document.createElementNS(LINE, "svg");
      svg.setAttribute("viewBox", "0 0 16 16");
      svg.setAttribute("aria-hidden", "true");
      drawn("path", "", svg).setAttribute("d", ICONS[name]);
      return svg;
    };
    // 行き先があればリンク、無ければ押せないボタンになる
    const tool = (name, label, go, content = icon(name)) => {
      const node = typeof go === "string" ? el("a", { href: go }, content) : el("button", { type: "button", disabled: !go, onclick: go }, content);
      node.setAttribute("aria-label", label);
      node.title = label;
      return node;
    };
    $("tools").replaceChildren(tool("less", "小さくする", () => zoom(z / 1.25, center())), tool("more", "大きくする", () => zoom(z * 1.25, center())), tool("whole", "全体を入れる", () => whole()));

    // ---- 流れの図。1つの流れを左から右へ、別案と枝分かれをその下に置き、押す所から次の画面へ線を引く
    let boards = [];
    let nodes = [];
    let styled = 0;
    let noted = false;
    const k = Math.min(320, APP.size[0] * 0.4513) / APP.size[0];
    let z = 1;
    const GAP = 72;
    const size = document.documentElement.style;
    size.setProperty("--gap", `${GAP}px`);
    size.setProperty("--k", k);
    // at を渡すと、その点の下にある物を動かさずに大きさを変える
    const zoom = (next, at) => {
      const canvas = $("map").querySelector(".canvas");
      const before = canvas.getBoundingClientRect();
      const was = z;
      z = Math.min(1 / k, Math.max(0.2, next));
      canvas.style.transform = `scale(${z})`;
      canvas.parentNode.style.cssText = `width:${canvas.offsetWidth * z}px;height:${canvas.offsetHeight * z}px`;
      if (at) {
        const after = canvas.getBoundingClientRect();
        const x = after.left - at.x + (at.x - before.left) * z / was;
        const y = after.top - at.y + (at.y - before.top) * z / was;
        $("view").scrollBy(x, y);
        $("map").scrollBy(x, 0);
      }
      pins();
    };
    const center = () => ({ x: ($("side").getBoundingClientRect().right + innerWidth) / 2, y: innerHeight / 2 });
    // タッチパッドで広げる・つまむ動きは、Chrome と Firefox では ctrl の付いた wheel、Safari と Mac アプリでは gesture で届く
    addEventListener("wheel", (e) => {
      if (!(e.ctrlKey || e.metaKey) || $("map").hidden) return;
      e.preventDefault();
      if (e.target.closest?.("#side")) return;
      const turn = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      zoom(z * Math.exp(-Math.max(-30, Math.min(30, turn)) / 100), { x: e.clientX, y: e.clientY });
    }, { passive: false });
    let pinched = 1;
    for (const kind of ["gesturestart", "gesturechange"]) addEventListener(kind, (e) => {
      if ($("map").hidden || innerWidth <= 760) return;
      e.preventDefault();
      if (e.target.closest?.("#side")) return;
      if (kind === "gesturestart") pinched = z;
      zoom(pinched * e.scale, { x: e.clientX, y: e.clientY });
    }, { passive: false });
    const whole = () => {
      const canvas = $("map").querySelector(".canvas");
      const { paddingLeft, paddingTop } = getComputedStyle($("map"));
      const narrow = innerWidth <= 760;
      zoom(Math.min(1, ($("view").clientWidth - parseFloat(paddingLeft)) / canvas.offsetWidth, narrow ? 1 : ($("view").clientHeight - parseFloat(paddingTop)) / canvas.offsetHeight));
      if (!narrow) $("view").scrollTo(0, 0);
    };
    // 画面ごとに替えた条件。別の prototype を見て戻っても残す
    const turned = new Map();
    const placeOf = (model, flow, n, variant) => `${model.id}/${flow.id}/${n + 1}${variant.option ? `/${variant.choice.id}=${variant.option}` : ""}`;
    const board = (model, root) => {
      const { flows, variants, control } = model;
      const grid = el("div", { className: "grid" });
      const edges = [];
      const again = [];
      let row = 0;
      const aimAt = (e) => {
        const target = e.step.auto ? null : control(e.from.app, e.step);
        e.source = target?.nodeName === "FORM" ? target.querySelector("[type=submit]") ?? target : target;
      };
      const lay = (flow, offset) => {
        const placed = [];
        flow.runs.forEach((run, v) => {
          const variant = variants[v];
          const fresh = run.map((x, n) => (n > 0 || !flow.parent) && x && (v === 0 || x.look !== flow.runs[0][n]?.look));
          if (fresh.some(Boolean)) row += 1;
          placed[v] = run.map((x, n) => {
            if (!fresh[n]) return n === 0 && flow.parent ? flow.parent.placed[v][flow.origin] : v === 0 ? undefined : placed[0][n];
            const { host, app } = device({ F: model.F, condition: model.condition }, x.markup, () => { styled += 1; redraw(); });
            host.inert = true;
            const place = placeOf(model, flow, n, variant);
            const shot = el("div", { className: "shot", role: "img" }, host);
            shot.setAttribute("aria-label", `${flow.title}: ${x.as}${variant.option ? `（案${variant.option}）` : ""}`);
            const start = tool("play", "ここから触る", "#");
            const splits = v === 0 && variants.find((o, i) => o.choice && flow.runs[i][n] && flow.runs[i][n].look !== x.look)?.choice;
            const letter = variant.option ?? splits?.pick;
            const side = el("div", { className: "notes" });
            const node = el("div", { className: `node${x.broken ? " broken" : ""}` },
              el("div", { className: "cause" }, letter && el("b", { className: "tag", textContent: letter }), el("span", { className: "name", textContent: x.as }),
                el("span", { className: "tail" }, start, splits && tool("beside", `${Object.keys(splits.options).join("・")} を並べて触る`, `#${model.id}/${flow.id}/${n + 1}/${splits.id}`))),
              el("div", { className: "hold" }, side, shot));
            const size = () => {
              const { W, H, query } = node.condition;
              node.style.setProperty("--w", `${W}px`);
              node.style.setProperty("--h", `${H}px`);
              start.href = `#${place}${query}`;
            };
            Object.assign(node, { app, host, place, shot, side, variant, model, doc: x.step.doc, column: offset + n, condition: turned.get(place) ?? model.condition, async turn(next) {
              const same = (await make(model.id, next)).flows.find((f) => f.id === flow.id).runs[v][n];
              banner();
              if (!same) return;
              turned.set(place, next);
              node.condition = next;
              morph(app, parse(same.markup));
              dress(host, next);
              size();
              for (const e of edges) if (e.from === node) aimAt(e);
              noted = false;
              redraw();
            } });
            size();
            node.querySelector(".cause").append(switchOf(node) ?? "");
            if (node.condition !== model.condition) again.push(() => node.turn(node.condition));
            node.style.gridColumn = offset + n + 1;
            node.style.gridRow = `${row * 2 - 1} / span 2`;
            nodes.push(node);
            grid.append(node);
            return node;
          });
          // 案の道が、前の画面からどう分かれて、どこで戻るか
          const path = run.map((x, n) => x && { x, node: placed[v][n] }).filter((p) => p?.node);
          path.slice(1).forEach((to, i) => {
            const from = path[i];
            if (from.node === to.node || edges.some((e) => e.from === from.node && e.to === to.node)) return;
            edges.push({ from: from.node, to: to.node, step: to.x.step, other: v > 0, channel: v === 0 ? 0.5 : fresh[run.indexOf(to.x)] ? 0.28 : 0.72 });
          });
        });
        flow.placed = placed;
        for (const child of flows.filter((f) => f.parent === flow)) lay(child, offset + child.origin);
      };
      lay(root, 0);
      const svg = drawn("svg", "edges", grid);
      svg.setAttribute("aria-hidden", "true");
      for (const e of edges.sort((a, b) => b.other - a.other)) {
        aimAt(e);
        const line = drawn("g", `line${e.other ? " other" : ""}`, svg);
        e.path = drawn("path", "edge", line);
        e.head = drawn("path", "head", line);
        // 細い線でも乗せられるように、見えない太い線を重ねる
        e.reach = drawn("path", "reach", line);
        const light = (on) => {
          line.classList.toggle("lit", on);
          e.source?.toggleAttribute("data-lit", on);
        };
        // 矢印と、その先の画面の見出しは、同じ出来事を指す
        for (const node of [e.reach, e.to.querySelector(".cause")]) {
          node.addEventListener("pointerenter", () => light(true));
          node.addEventListener("pointerleave", () => light(false));
        }
      }
      boards.push({ grid, svg, edges });
      again.forEach((run) => run());
      return el("section", { className: "flow" }, el("h3", { textContent: root.title }), grid);
    };
    const drawMap = (model) => {
      boards = [];
      nodes = [];
      styled = 0;
      noted = false;
      $("map").replaceChildren(el("div", {}, el("div", { className: "canvas" }, ...model.flows.filter((f) => !f.parent).map((root) => board(model, root)))));
      // 線は今の大きさで測るので、測る前に新しい図へ同じ大きさを付ける
      zoom(z);
      redraw();
    };
    // 線の高さ。画面の上の端から測る。同じ段の画面へはまっすぐ、上下の段へは縦の真ん中へ入る
    const leaves = (e) => {
      const a = e.from.shot.getBoundingClientRect();
      const s = e.source?.getBoundingClientRect() ?? a;
      return (Math.min(Math.max((s.top + s.bottom) / 2, a.top + 8), a.bottom - 8) - a.top) / z;
    };
    const straight = (e) => Math.abs(e.from.shot.getBoundingClientRect().top - e.to.shot.getBoundingClientRect().top) < 4;
    const enters = (e) => (straight(e) ? leaves(e) : e.to.shot.offsetHeight / 2);
    // 同じ要素の同じ文は、流れの中で最初に見える画面にだけ出す。別案では、推しに無い要素の文だけを出す
    const explainMap = () => {
      for (const { edges, grid } of boards) {
        const told = new Set();
        for (const node of nodes.filter((n) => grid.contains(n))) {
          const { app, side, model, variant } = node;
          const fresh = notesOn(model.F, app, node.doc).filter((note) => {
            const same = `${note.node ? nameOf(note.node, app) : node.place} ${note.text}`;
            const line = `${variant.option ?? ""} ${note.text}`;
            if (told.has(same) || told.has(line)) return false;
            told.add(same).add(line);
            return true;
          });
          side.replaceChildren();
          side.classList.toggle("some", fresh.length > 0);
          callouts(side, fresh, edges.filter((e) => e.to === node).map(enters));
        }
      }
    };
    let waiting = 0;
    const redraw = () => {
      if ($("map").hidden) return;
      cancelAnimationFrame(waiting);
      waiting = requestAnimationFrame(() => {
        if (!noted && styled === nodes.length) {
          noted = true;
          explainMap();
        }
        for (const { grid, svg, edges } of boards) {
          const base = grid.getBoundingClientRect();
          svg.setAttribute("width", grid.offsetWidth);
          svg.setAttribute("height", grid.offsetHeight);
          const wide = {};
          for (const n of nodes) if (grid.contains(n)) wide[n.column] = Math.max(wide[n.column] ?? 0, n.side.offsetWidth);
          for (const e of edges) {
            const a = e.from.shot.getBoundingClientRect();
            const b = e.to.shot.getBoundingClientRect();
            const x1 = (a.right - base.left) / z;
            const y1 = (a.top - base.top) / z + leaves(e);
            const x2 = (b.left - base.left) / z - 2;
            const level = straight(e);
            const y2 = (b.top - base.top) / z + enters(e);
            const mid = x2 - wide[e.to.column] - GAP * (1 - e.channel);
            const turn = Math.sign(y2 - y1) * 8;
            e.path.setAttribute("d", level ? `M${x1} ${y1}H${x2 - 6}` : `M${x1} ${y1}H${mid - 8}Q${mid} ${y1} ${mid} ${y1 + turn}V${y2 - turn}Q${mid} ${y2} ${mid + 8} ${y2}H${x2 - 6}`);
            e.reach.setAttribute("d", e.path.getAttribute("d"));
            e.head.setAttribute("d", `M${x2} ${y2}l-9 -5v10z`);
          }
        }
        zoom(z);
      });
    };

    // ---- 触る。1つだけでも、案を並べても、同じ所から始める
    let live = [];
    const stop = () => {
      for (const pane of live) pane.timers.forEach(clearTimeout);
      live = [];
    };
    const play = (model, flow, n, mode) => {
      stop();
      const { F, choices, variants, act, condition } = model;
      const lane = (o) => (o && choice ? Math.max(0, index(choice, o)) : 0);
      const [choiceId, option] = mode?.split("=") ?? [];
      const choice = choices.find((c) => c.id === choiceId);
      const index = (c, o) => (o === c.pick ? 0 : variants.findIndex((v) => v.choice === c && v.option === o));
      const shown = choice ? (option ? [option] : Object.keys(choice.options)) : [null];
      const at = (run) => run[n - 1] ?? run.slice(0, n).findLast(Boolean) ?? run[0];
      const here = `${model.id}/${flow.id}`;
      const run = flow.runs[lane(option)];
      const to = (i, how = mode) => `#${here}/${i}${how ? `/${how}` : ""}${condition.query}`;
      const where = el("span", { className: "where" });
      const heading = el("span", { className: "heading" });
      const bar = el("div", { className: "bar" });
      // いま見えている手順と、その前後へ動く帯
      const steer = (i) => {
        const back = run.findLastIndex((x, k) => x && k < i);
        const next = run.findIndex((x, k) => x && k > i);
        where.textContent = `${i + 1} / ${run.length}`;
        heading.textContent = run[i].as;
        bar.replaceChildren(
          tool("up", "流れに戻る", `#${model.id}`),
          tool("back", back < 0 ? "前の手順はない" : `前へ: ${run[back].as}`, back >= 0 && to(back + 1)), where,
          tool("next", next < 0 ? "次の手順はない" : `次へ: ${run[next].as}`, next >= 0 && to(next + 1)),
          tool("again", "やり直す", () => play(model, flow, n, mode)));
      };
      steer(Math.max(0, run.indexOf(at(run))));
      const pickers = shown.length > 1 ? [] : choices.map((c) => {
        const now = choice === c ? option : c.pick;
        return el("span", { className: "picks" }, ...Object.entries(c.options).map(([o, title]) => {
          const a = tool("", `${o} ${title}`, to(n, `${c.id}=${o}`), o);
          a.toggleAttribute("aria-current", o === now);
          return a;
        }), tool("beside", `${Object.keys(c.options).join("・")} を並べる`, to(n, c.id)));
      });
      const stage = el("div", { className: "stage" });
      $("player").replaceChildren(bar, stage);

      live = shown.map((o) => {
        const pane = { timers: [], condition, runs: flow.runs, state: structuredClone(at(flow.runs[lane(o)]).state) };
        const { host, app, moving } = device(model, put(F.view(pane.state)), () => requestAnimationFrame(() => { moving(); if (live.includes(pane)) paint(); }));
        const fit = el("div", { className: "fit" }, host);
        const side = el("div", { className: "notes" });
        pane.turn = async (next) => {
          const { flows } = await make(model.id, next);
          banner();
          const begins = next.begins !== pane.condition.begins;
          Object.assign(pane, { condition: next, runs: flows.find((f) => f.id === flow.id).runs });
          if (begins) {
            pane.timers.forEach(clearTimeout);
            pane.state = structuredClone(at(pane.runs[lane(o)]).state);
          }
          dress(host, next);
          fitAll();
          paint();
        };
        const head = el("figcaption", {}, ...(shown.length > 1
          ? [el("b", { className: "tag", textContent: o }), el("span", { className: "heading", textContent: choice.options[o] })]
          : [heading, ...pickers]), switchOf(pane));
        stage.append(el("figure", {}, head, el("div", { className: "hold" }, shown.length === 1 && side, fit)));
        const paint = () => {
          const markup = put(F.view(pane.state));
          morph(app, parse(markup));
          pins();
          if (shown.length > 1) return;
          const i = pane.runs[lane(o)].findIndex((x) => x?.markup === markup);
          if (i >= 0) steer(i);
          explain();
        };
        // 触っている間も、いま見えている要素の要件と説明を横に出す
        const explain = () => {
          pins();
          if (innerWidth <= 760 || shown.length > 1) return;
          side.replaceChildren();
          callouts(side, notesOn(F, app));
        };
        app.addEventListener("transitionend", explain);
        const go = (name, arg) => {
          if (!live.includes(pane)) return;
          const later = (ms, next, nextArg) => pane.timers.push(setTimeout(() => go(next, nextArg), ms));
          pane.state = act(pane.state, name, arg, later);
          paint();
        };
        app.addEventListener("click", (e) => {
          const hit = e.target.closest("[data-do]");
          if (hit && hit.nodeName !== "FORM") go(hit.dataset.do, hit.dataset.arg);
        });
        app.addEventListener("submit", (e) => {
          e.preventDefault();
          if (e.target.dataset.do) go(e.target.dataset.do, e.target.dataset.arg);
        });
        app.addEventListener("input", (e) => {
          const name = e.target.dataset.bind;
          if (!name) return;
          pane.state = { ...pane.state, [name]: e.target.type === "checkbox" ? e.target.checked : e.target.value };
          if (!e.isComposing) paint();
        });
        app.addEventListener("compositionend", paint);
        F.mount?.(app, { act: go, state: () => pane.state });
        return Object.assign(pane, {
          app, host, fit, head, paint,
          // いま見えているのが流れのどの画面か。流れに無い姿なら、始めた画面として扱う
          place: () => {
            const markup = put(F.view(pane.state));
            const hit = pane.runs[lane(o)].findIndex((x) => x?.markup === markup);
            return `${here}/${hit < 0 ? n : hit + 1}${choice && o && o !== choice.pick ? `/${choice.id}=${o}` : ""}`;
          },
        });
      });
      $("map").hidden = true;
      $("player").hidden = false;
      document.body.classList.add("playing");
      fitAll();
      live.forEach((pane) => pane.paint());
    };
    // 狭い画面では実機として全面に出し、広い画面では実寸を上限に収める
    const fitAll = () => {
      const stage = $("player").querySelector(".stage");
      if (!stage || !live.length) return;
      const narrow = innerWidth <= 760;
      const full = narrow && live.length === 1 && live[0].condition.W <= 600 && live[0].condition.picked.every((p) => p.usual || !p.size);
      stage.classList.toggle("full", full);
      const box = stage.getBoundingClientRect();
      const caption = Math.max(...live.map((pane) => pane.head.offsetHeight));
      const room = narrow && live.length > 1 ? box.width * 0.84 : (box.width - 24 * (live.length + 1)) / live.length;
      for (const { host, fit, head, condition: { W, H } } of live) {
        const [w, h] = full ? [box.width, box.height - caption] : [W, H];
        const scale = full ? 1 : Math.min(1, room / W, (box.height - caption - 40) / H);
        host.style.cssText = `width:${w}px;height:${h}px;transform:scale(${scale})`;
        fit.style.cssText = `width:${w * scale}px;height:${h * scale}px`;
        head.style.width = `${w * scale}px`;
      }
      pins();
    };

    // ---- コメント。claude.ai の Comment を、押した要素の名前で受け取り、その要素の所にピンを出す
    // 名前は「<prototype>/<流れ>/<何番目>/<案>?<条件> <要素の selector>」か「<prototype> <要件や決める所>」
    let comments = null;
    let threads = [];
    let composing = null;
    const screens = () => ($("map").hidden ? live.map((p) => ({ place: p.place(), app: p.app, host: p.host, condition: p.condition, turn: p.turn, relabel: p.relabel })) : nodes);
    const find = (anchor) => {
      const [place, ...rest] = anchor.split(" ");
      const name = rest.join(" ");
      const [path] = place.split("?");
      if (!path.includes("/")) return path !== current?.model.id ? null :  [...$("side").querySelectorAll("[data-spot]")].find((n) => n.dataset.spot === name);
      const screen = screens().find((s) => s.place === path);
      if (!screen) return null;
      let hit = null;
      try { hit = screen.app.getRootNode().querySelector(name); } catch { /* 昔の版の名前 */ }
      return hit && seen(hit) ? hit : screen.host;
    };
    const pointOf = (node) => {
      const at = node.getBoundingClientRect();
      const box = (node.closest("#side") ?? $("view")).getBoundingClientRect();
      const x = Math.min(at.right - 4, box.right - 12);
      const y = at.top + 4;
      const covered = !node.closest("#side") && innerWidth > 760 && x < $("side").getBoundingClientRect().right;
      return covered || x < box.left || y < box.top || y > box.bottom ? null : { x: x + scrollX, y: y + scrollY };
    };
    let pinning = 0;
    const pins = () => {
      if (!comments) return;
      cancelAnimationFrame(pinning);
      pinning = requestAnimationFrame(() => {
        const map = {};
        for (const { id, anchor } of threads) {
          const node = find(anchor);
          const at = node && pointOf(node);
          if (at) map[id] = at;
        }
        if (composing) { const node = find(composing); map.composer = node ? pointOf(node) : null; }
        comments.placed(map);
      });
    };
    const hitAt = (e) => {
      const side = e.target.closest?.("[data-spot]");
      if (side) return { node: side, anchor: `${current.model.id} ${side.dataset.spot}` };
      for (const s of screens()) {
        const box = s.host.getBoundingClientRect();
        if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) continue;
        if (e.target.closest?.("#side, #fold, #tools, #switcher, .bar")) return null;
        const node = s.app.getRootNode().elementFromPoint(e.clientX, e.clientY) ?? s.app;
        const inside = s.app.contains(node) ? node : s.app;
        return { node: inside, anchor: `${s.place}${s.condition.query} ${nameOf(inside, s.app)}` };
      }
      return null;
    };
    let aimed = null;
    const aim = (node) => {
      if (aimed === node) return;
      aimed?.removeAttribute("data-aim");
      node?.setAttribute("data-aim", "");
      aimed = node;
    };
    const commenting = () => document.body.classList.contains("commenting");
    addEventListener("pointermove", (e) => { if (commenting()) aim(hitAt(e)?.node ?? null); });
    for (const kind of ["pointerdown", "click"]) addEventListener(kind, (e) => {
      if (!commenting() || e.target.closest?.("#fold, #tools, #switcher, .bar")) return;
      const hit = hitAt(e);
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      if (kind === "pointerdown") return;
      const long = new TextEncoder().encode(hit.anchor).length > 256;
      const anchor = long ? `${hit.anchor.split(" ")[0]} #app` : hit.anchor;
      composing = anchor;
      comments.compose(anchor, { x: e.pageX, y: e.pageY }).then(({ opened }) => { if (!opened) composing = null; }, () => { composing = null; });
    }, true);
    document.addEventListener("scroll", () => pins(), { capture: true, passive: true });
    window.claude?.use("comments").then(async (shell) => {
      if (!shell) return;
      comments = await shell.customAnchors({
        mode: (on) => {
          document.body.classList.toggle("commenting", on);
          for (const node of nodes) node.host.inert = !on;
          if (!on) { aim(null); threads = []; }
        },
        threads: (all) => { threads = all; pins(); },
        reveal: (id) => {
          const anchor = threads.find((t) => t.id === id)?.anchor ?? "";
          const [place] = anchor.split(" ");
          const [path, query = ""] = place.split("?");
          const owner = path.split("/")[0];
          if (!models.has(owner)) return;
          const screen = () => screens().find((s) => s.place === path);
          const show = async () => {
            const at = screen();
            const next = conditionOf(query);
            if (at && at.condition.query !== next.query) { await at.turn(next); at.relabel(); }
            if (!path.includes("/")) {
              fold(false);
              // 宛先の塊があるタブを開く
              const { model } = current;
              const [name] = anchor.slice(path.length + 1).split("/");
              const tab = model.F.docs.findIndex((d) => d.name === name || d.body.some((part) => part.includes(`data-item="${name.slice(1)}"`)));
              spec(model, Math.max(0, tab));
            }
            find(anchor)?.scrollIntoView({ block: "center", inline: "center" });
            pins();
          };
          if (find(anchor)) return show();
          location.hash = `#${owner}`;
          setTimeout(show, 400);
        },
        composing: (open) => { if (!open) composing = null; aim(null); pins(); },
      });
      pins();
    }).catch(() => {});

    // ---- #<prototype>/<流れ>/<何番目>/<決める所>(=<案>)?<条件>
    let current = null;
    let asked = 0;
    const route = async () => {
      const mine = (asked += 1);
      const [path, query = ""] = decodeURIComponent(location.hash.slice(1)).split("?");
      const [id, flowId, n, mode] = path.split("/");
      const condition = conditionOf(query);
      if (!models.size) return;
      const model = await make(models.has(id) ? id : [...models.keys()][0], condition);
      banner();
      if (mine !== asked) return;
      const flow = model.flows.find((f) => f.id === flowId);
      const inside = flow && n >= 1 && n <= flow.names.length;
      if (current?.model !== model) {
        const moved = current?.model.id !== model.id;
        current = { model };
        document.title = `${model.F.title} | ${APP.title}`;
        // 一覧を開いている間は一覧のまま。要件を開いている間は、図のページの要件にする
        if (listing || !models.has(id)) list(model);
        else spec(model);
        stop();
        $("map").hidden = false;
        $("player").hidden = true;
        document.body.classList.remove("playing");
        drawMap(model);
        if (moved) $("view").scrollTo(0, 0);
      }
      if (inside) return play(model, flow, Number(n), mode);
      stop();
      document.body.classList.remove("playing");
      $("player").hidden = true;
      $("map").hidden = false;
      redraw();
    };
    addEventListener("hashchange", route);
    addEventListener("resize", () => { fitAll(); redraw(); });
    await route();

    // ---- scripts/prototype.mjs が使う口
    return {
      // ふだんの姿と、条件を1つずつ替えた姿の全部で、流れを辿り直す
      check: async () => {
        for (const id of models.keys()) for (const axis of axes) for (const key of Object.keys(axis.options)) await make(id, conditionOf(`${axis.id}=${key}`));
        return [...new Set(problems)];
      },
      tree: () => ({
        title: APP.title,
        conditions: Object.fromEntries(axes.map(({ id, options }) => [id, Object.keys(options)])),
        prototypes: [...models.values()].map((model) => ({
          id: model.id,
          title: model.F.title,
          items: model.F.items,
          choices: Object.fromEntries(model.choices.map((c) => [c.id, Object.keys(c.options)])),
          flows: model.flows.map((flow) => ({
            id: flow.id,
            title: flow.title,
            from: flow.from,
            screens: flow.runs.flatMap((run, v) => run.flatMap((x, n) => (x && (n > 0 || !flow.parent) && (v === 0 || x.look !== flow.runs[0][n]?.look)
              ? [{ ref: placeOf(model, flow, n, model.variants[v]), as: x.as, meets: [...new Set(x.meets)] }] : []))),
          })),
        })),
      }),
      // ref の画面だけ、または流れの図だけにして、撮る範囲を返す
      show: async (ref = "", query = "") => {
        const [place, ...rest] = ref.split(" ");
        const [path, own] = place.split("?");
        const [id, flowId, n, mode] = path.split("/");
        const condition = conditionOf(own ?? query);
        if (id && !models.has(id)) throw new Error(`screens/${id} はありません`);
        document.body.classList.add("bare");
        if (!flowId) {
          if (!id) throw new Error("撮る画面の ref がありません");
          location.hash = `#${id}${condition.query}`;
          await route();
          while (!noted || styled !== nodes.length) await new Promise(requestAnimationFrame);
          const { offsetWidth: width, offsetHeight: height } = $("map").querySelector(".canvas");
          return { x: 0, y: 0, width, height };
        }
        const model = await make(id, condition);
        const [choiceId, option] = mode?.split("=") ?? [];
        const v = mode ? model.variants.findIndex((o) => o.choice?.id === choiceId && o.option === option) : 0;
        const x = model.flows.find((f) => f.id === flowId)?.runs[v]?.[n - 1];
        if (!x) throw new Error(`「${path}」という画面はありません`);
        const { host, app } = await new Promise((ready) => {
          const made = device(model, x.markup, () => ready(made));
          document.body.replaceChildren(made.host);
        });
        await document.fonts.ready;
        const target = rest.length ? app.getRootNode().querySelector(rest.join(" ")) : host;
        if (!target) throw new Error(`「${path}」に ${rest.join(" ")} の要素はありません`);
        const { x: left, y: top, width, height } = target.getBoundingClientRect();
        return { x: left, y: top, width, height };
      },
      // 窓の大きさが変わった後の描き直しを待つ
      settled: async () => { for (let i = 0; i < 3; i += 1) await new Promise(requestAnimationFrame); },
    };
  };

  window.prototypeKit = new Promise((done) => addEventListener("DOMContentLoaded", done)).then(start);
}
