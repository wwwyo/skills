// prototype skill の土台。書き換えない。書くのは app.js・app.css と、prototype ごとの <id>.js だけ。
{
  const $ = (id) => document.getElementById(id);
  const problems = (window.prototypeProblems = []);

  // ---- html`` : 値を escape して文字列を組む
  const raw = (v) => Object.assign(Object.create({ toString() { return this.raw; } }), { raw: v });
  const put = (v) =>
    v === null || v === undefined || v === false || v === true ? ""
    : Array.isArray(v) ? v.map(put).join("")
    : v.raw !== undefined ? v.raw
    : String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  window.html = (parts, ...values) => raw(parts.reduce((out, part, i) => out + put(values[i - 1]) + part));

  const features = new Map();
  window.prototype = (id, feature) => features.set(id, feature);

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
  const build = (id, F, look) => {
    const report = (text) => problems.push(`${F.title}: ${text}`);
    const requirements = Object.keys(F.requirements ?? {});
    const choices = (F.choices ?? []).map((c) => ({ ...c, pick: c.pick ?? Object.keys(c.options)[0] }));
    const picks = Object.fromEntries(choices.map((c) => [c.id, c.pick]));
    // 先頭が推しの組み合わせ。残りは、決める所を1つだけ別の案に替えたもの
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
      return { state, markup, look: look(markup), as: step.as ?? "", meets: step.meets ?? [], step };
    };

    const flows = [];
    for (const flow of F.flows) {
      const [parentId, at] = flow.from?.split("/") ?? [];
      const parent = flows.find((f) => f.id === parentId);
      const origin = parent ? parent.names.indexOf(at) : 0;
      if (flow.from && !(origin >= 0 && parent)) { report(`from の「${flow.from}」が、先に書いた流れにありません`); continue; }
      const names = [flow.from ? "" : "start", ...flow.steps.map((s) => s.id ?? "")];
      const runs = variants.map((variant) => {
        const first = parent ? parent.runs[variants.indexOf(variant)][origin] : frame({ ...structuredClone(flow.start), ...variant.set }, flow);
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
    for (const r of requirements) if (!met.has(r)) report(`要件「${F.requirements[r]}」が見える画面がありません（手順の meets: ["${r}"]）`);
    for (const m of met) if (!requirements.includes(m)) report(`meets の「${m}」が requirements にありません`);
    for (const c of choices) {
      const differs = (v) => flows.some((f) => f.runs[v].some((x, n) => x?.look !== f.runs[0][n]?.look));
      variants.forEach((v, n) => { if (v.choice === c && !differs(n)) report(`案${v.option}「${c.options[v.option].title}」が、どの画面でも案${c.pick}と同じです`); });
    }
    return { id, F, choices, variants, flows, requirements, act, control };
  };

  const start = async () => {
    const APP = window.APP;
    const [W, H] = APP.size;
    const STILL = "*,*::before,*::after{transition:none!important;animation:none!important}";

    // 1画面。アプリの CSS を外に漏らさないよう shadow root に描く
    const device = (F, markup, ready) => {
      const host = el("div", { className: "device" });
      const root = host.attachShadow({ mode: "open" });
      root.innerHTML = `<style>:host{display:block;position:relative;overflow:hidden;contain:layout paint;container-type:size;text-align:start}
        *{box-sizing:border-box}#app{height:100%}[data-next]{outline:3px solid #0b57d0;outline-offset:3px}</style>
        <link rel="stylesheet" href="app.css"><style>${F.css ?? ""}</style><style id="still">${STILL}</style><div id="app"></div>`;
      root.querySelector("link").onload = root.querySelector("link").onerror = ready;
      const app = root.getElementById("app");
      app.append(parse(markup));
      host.style.cssText = `width:${W}px;height:${H}px`;
      return { host, app, moving: () => root.getElementById("still").remove() };
    };
    const seen = (n) => n.checkVisibility({ visibilityProperty: true, opacityProperty: true });

    // 案どうしを、隠れている要素を除いた見た目で比べる
    const looker = async (F) => {
      let probe;
      await new Promise((ready) => {
        probe = device(F, "", ready);
        probe.host.classList.add("probe");
        document.body.append(probe.host);
      });
      const trim = (from, to) => [...from.children].forEach((n, i) => (seen(n) ? trim(n, to.children[i]) : (to.children[i].hidden = true)));
      const look = (markup) => {
        probe.app.replaceChildren(parse(markup));
        const copy = probe.app.cloneNode(true);
        trim(probe.app, copy);
        for (const n of copy.querySelectorAll("[hidden]")) n.remove();
        return copy.innerHTML.replace(/\s+/g, " ");
      };
      return Object.assign(look, { done: () => probe.host.remove() });
    };

    const models = new Map();
    for (const id of APP.prototypes) {
      if (!features.has(id)) { problems.push(`${id}.js を読めないか、prototype("${id}", …) がありません`); continue; }
      const look = await looker(features.get(id));
      try { models.set(id, build(id, features.get(id), look)); } catch (error) { problems.push(`${id}.js: ${error.message}`); }
      look.done();
    }
    $("problems").hidden = !problems.length;
    $("problems").textContent = [...new Set(problems)].join("\n");

    // ---- 要素の説明。view の中で data-doc="…" と書くと、その要素に番号が付き、番号ごとの説明が並ぶ
    const docsOf = (app) => [...app.querySelectorAll("[data-doc]")].filter(seen);
    const annotate = (docs, frame) => {
      for (const pin of frame.querySelectorAll(".pin")) pin.remove();
      const box = frame.getBoundingClientRect();
      docs.forEach((d, i) => {
        const at = d.getBoundingClientRect();
        const pin = el("b", { className: "pin", textContent: i + 1 });
        const zoomed = box.width / frame.offsetWidth;
        pin.style.left = `${Math.max((at.left - box.left) / zoomed - 11, 0)}px`;
        pin.style.top = `${Math.min(Math.max(at.top - box.top, 0), box.height) / zoomed}px`;
        frame.append(pin);
      });
      return el("ol", { className: "docs" }, ...docs.map((d) => el("li", { textContent: d.dataset.doc })));
    };

    // ---- 左の一覧
    $("list").append(el("h1", { textContent: APP.title }), el("ul", {}, ...[...models.values()].map((m) =>
      el("li", {}, el("a", { href: `#${m.id}` }, m.F.title, m.choices.length > 0 && el("small", { textContent: `決める所 ${m.choices.length}` }))))));

    // ---- 要件
    let focus = null;
    const spec = (model) => {
      const { F, choices, flows, variants } = model;
      const item = (r) => {
        const button = el("button", { type: "button", textContent: F.requirements[r] });
        button.dataset.requirement = r;
        button.onclick = () => {
          focus = focus === r ? null : r;
          if (!$("player").hidden) location.hash = model.id;
          spotlight(true);
        };
        return el("li", {}, button);
      };
      const decide = (c) => {
        const flow = flows.find((f) => f.runs.some((run, v) => variants[v].choice === c && run.some((x, n) => x?.look !== f.runs[0][n]?.look))) ?? flows[0];
        const n = Math.max(0, flow.runs[0].findIndex((x, i) => flow.runs.some((run, v) => variants[v].choice === c && run[i]?.look !== x?.look)));
        return el("section", { className: "choice" },
          el("h3", { textContent: c.title }),
          el("ul", {}, ...Object.entries(c.options).map(([o, option]) => el("li", {},
            el("b", { className: "tag", textContent: o }),
            el("div", {}, el("strong", { textContent: option.title }), o === c.pick && el("em", { textContent: "推し" }), el("p", { textContent: option.note }))))),
          el("a", { className: "compare", href: `#${model.id}/${flow.id}/${n + 1}/${c.id}`, textContent: `${Object.keys(c.options).join("・")} を並べて触る` }));
      };
      $("spec").replaceChildren(
        el("h2", { textContent: F.title }),
        el("p", { textContent: F.why }),
        el("h3", { textContent: "要件" }),
        el("ol", {}, ...model.requirements.map(item)),
        ...(choices.length ? [el("h2", { className: "decide", textContent: "決める所" }), ...choices.map(decide)] : []));
    };
    const spotlight = (scroll) => {
      for (const b of $("spec").querySelectorAll("[data-requirement]")) b.setAttribute("aria-pressed", String(b.dataset.requirement === focus));
      const nodes = [...$("map").querySelectorAll(".node")];
      for (const n of nodes) n.classList.toggle("dim", Boolean(focus) && !n.meets.includes(focus));
      if (scroll && focus) nodes.find((n) => n.meets.includes(focus))?.scrollIntoView({ block: "center", inline: "center" });
    };

    // ---- 流れの図。1つの流れを左から右へ、別案と枝分かれをその下に置き、押す所から次の画面へ線を引く
    const LINE = "http://www.w3.org/2000/svg";
    let boards = [];
    let nodes = [];
    let styled = 0;
    const k = (W > H ? 320 : 176) / W;
    const size = document.documentElement.style;
    size.setProperty("--w", `${W}px`);
    size.setProperty("--h", `${H}px`);
    size.setProperty("--k", k);
    let z = 1;
    const GAP = 64;
    size.setProperty("--gap", `${GAP}px`);
    const zoom = (next) => {
      const canvas = $("map").querySelector(".canvas");
      z = Math.min(1 / k, Math.max(0.2, next));
      canvas.style.transform = `scale(${z})`;
      canvas.parentNode.style.cssText = `width:${canvas.offsetWidth * z}px;height:${canvas.offsetHeight * z}px`;
    };
    const drawMap = (model) => {
      const { flows, variants, F, control } = model;
      boards = [];
      nodes = [];
      styled = 0;
      const sections = flows.filter((f) => !f.parent).map((root) => {
        const grid = el("div", { className: "grid" });
        const edges = [];
        let row = 0;
        const told = new Set();
        const lay = (flow, offset) => {
          const drawn = [];
          flow.runs.forEach((run, v) => {
            const variant = variants[v];
            const fresh = run.map((x, n) => (n > 0 || !flow.parent) && x && (v === 0 || x.look !== flow.runs[0][n]?.look));
            if (fresh.some(Boolean)) row += 1;
            drawn[v] = run.map((x, n) => {
              if (!fresh[n]) return v === 0 && n === 0 ? flow.parent?.drawn[0][flow.origin] : v === 0 ? undefined : n === 0 && flow.parent ? flow.parent.drawn[v][flow.origin] : drawn[0][n];
              const { host, app } = device(F, x.markup, () => { styled += 1; redraw(); });
              host.inert = true;
              const shot = el("a", { className: "shot", href: `#${model.id}/${flow.id}/${n + 1}${variant.option ? `/${variant.choice.id}=${variant.option}` : ""}` }, host);
              shot.setAttribute("aria-label", `${flow.title} の ${n + 1}${variant.option ? ` 案${variant.option}` : ""} から触る`);
              const lead = !fresh.slice(0, n).some(Boolean);
              const splits = v === 0 && variants.find((o, i) => o.choice && flow.runs[i][n] && flow.runs[i][n].look !== x.look)?.choice;
              const letter = variant.option ?? splits?.pick;
              const named = variant.option ? lead && variant.choice : splits && !told.has(splits) && splits;
              told.add(splits);
              const node = el("div", { className: `node${x.broken ? " broken" : ""}${variant.option ? " other" : ""}` },
                el("div", { className: "cause" },
                  v === 0 && lead && flow.parent && el("strong", { textContent: flow.title }),
                  named && el("strong", { textContent: named.options[letter].title }),
                  el("span", { className: "plan" }, letter && el("b", { className: "tag", textContent: letter }), x.as)),
                el("div", { className: "hold" }, shot),
                el("div", { className: "foot" }, x.meets.length > 0 && el("div", { className: "meets", textContent: x.meets.map((r) => `要件${model.requirements.indexOf(r) + 1}`).join(" ") })));
              node.meets = x.meets;
              node.app = app;
              node.shot = shot;
              node.style.gridColumn = offset + n + 1;
              node.style.gridRow = `${row * 3 - 2} / span 3`;
              nodes.push(node);
              grid.append(node);
              return node;
            });
            // 案の道が、前の画面からどう分かれて、どこで戻るか
            const path = run.map((x, n) => x && { x, node: drawn[v][n] }).filter((p) => p?.node);
            path.slice(1).forEach((to, i) => {
              const from = path[i];
              if (from.node === to.node || edges.some((e) => e.from === from.node && e.to === to.node)) return;
              edges.push({ from: from.node, to: to.node, step: to.x.step, other: v > 0, channel: v === 0 ? 0.5 : fresh[run.indexOf(to.x)] ? 0.28 : 0.72 });
            });
          });
          flow.drawn = drawn;
          for (const child of flows.filter((f) => f.parent === flow)) lay(child, offset + child.origin);
        };
        lay(root, 0);
        const svg = document.createElementNS(LINE, "svg");
        svg.setAttribute("aria-hidden", "true");
        grid.append(svg);
        for (const e of edges.sort((a, b) => b.other - a.other)) {
          const target = e.step.auto ? null : control(e.from.app, e.step);
          e.source = target?.nodeName === "FORM" ? target.querySelector("[type=submit]") ?? target : target;
          e.source?.setAttribute("data-next", "");
          e.path = svg.appendChild(document.createElementNS(LINE, "path"));
          e.path.setAttribute("class", `edge${e.other ? " other" : ""}`);
          e.head = svg.appendChild(document.createElementNS(LINE, "path"));
          e.head.setAttribute("class", "head");
        }
        boards.push({ grid, svg, edges });
        return el("section", { className: "flow" }, el("header", {}, el("h2", { textContent: root.title }), el("p", { textContent: root.note ?? "" })), grid);
      });
      const button = (label, name, run) => { const b = el("button", { type: "button", textContent: label, onclick: run }); b.setAttribute("aria-label", name); return b; };
      const whole = () => {
        const canvas = $("map").querySelector(".canvas");
        const tall = innerWidth <= 760 ? Infinity : $("main").clientHeight - $("map").querySelector(".tools").offsetHeight;
        zoom(Math.min(1, $("main").clientWidth / canvas.offsetWidth, tall / canvas.offsetHeight));
      };
      $("map").replaceChildren(
        el("div", { className: "tools" }, el("p", { textContent: "画面を押すと、その状態から触れます。青い枠が次に押す所です。" }),
          button("−", "小さくする", () => zoom(z / 1.25)), button("＋", "大きくする", () => zoom(z * 1.25)), button("全体", "幅に合わせて全体を出す", whole)),
        el("div", {}, el("div", { className: "canvas" }, ...sections)));
      redraw();
    };
    let waiting = 0;
    const redraw = () => {
      if ($("map").hidden) return;
      cancelAnimationFrame(waiting);
      waiting = requestAnimationFrame(() => {
        // 要素の説明は、その要素が最初に見える画面にだけ出す
        if (styled === nodes.length && nodes[0]?.offsetParent) {
          const told = new Set();
          for (const node of nodes) node.querySelector(".docs")?.remove();
          for (const node of nodes) {
            const docs = docsOf(node.app).filter((d) => !told.has(d.dataset.doc) && told.add(d.dataset.doc));
            if (docs.length) node.querySelector(".foot").append(annotate(docs, node.shot.parentNode));
          }
        }
        for (const { grid, svg, edges } of boards) {
          const base = grid.getBoundingClientRect();
          if (!base.width) continue;
          const px = (v) => v / z;
          svg.setAttribute("width", grid.scrollWidth);
          svg.setAttribute("height", grid.scrollHeight);
          for (const { from, to, source, path, head, channel } of edges) {
            const a = from.shot.getBoundingClientRect();
            const s = source?.getBoundingClientRect() ?? a;
            const b = to.shot.getBoundingClientRect();
            const x1 = px(a.right - base.left);
            const y1 = px(Math.min(Math.max((s.top + s.bottom) / 2, a.top + 8), a.bottom - 8) - base.top);
            const x2 = px(b.left - base.left) - 2;
            // 同じ高さの画面へはまっすぐ、上下の画面へは縦の真ん中へ入る
            const level = Math.abs(a.top - b.top) < 4;
            const y2 = level ? y1 : px((b.top + b.bottom) / 2 - base.top);
            const mid = x2 - GAP * (1 - channel);
            path.setAttribute("d", level ? `M${x1} ${y1}H${x2 - 6}` : `M${x1} ${y1}H${mid - 8}Q${mid} ${y1} ${mid} ${y1 + Math.sign(y2 - y1) * 8}V${y2 - Math.sign(y2 - y1) * 8}Q${mid} ${y2} ${mid + 8} ${y2}H${x2 - 6}`);
            head.setAttribute("d", `M${x2} ${y2}l-9 -5v10z`);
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
      const { F, choices, variants, act } = model;
      const [choiceId, option] = mode?.split("=") ?? [];
      const choice = choices.find((c) => c.id === choiceId);
      const index = (c, o) => (o === c.pick ? 0 : variants.findIndex((v) => v.choice === c && v.option === o));
      const shown = choice ? (option ? [option] : Object.keys(choice.options)) : [null];
      const at = (run) => run[n - 1] ?? run.slice(0, n).findLast(Boolean) ?? run[0];
      const link = (label, href, current) => {
        const a = el("a", { href: `#${href}`, textContent: label });
        if (current) a.setAttribute("aria-current", "true");
        return a;
      };
      const here = `${model.id}/${flow.id}`;
      const run = flow.runs[choice && option ? Math.max(0, index(choice, option)) : 0];
      const chips = run.map((x, i) => x && link(`${i + 1} ${x.as || "最初"}`, `${here}/${i + 1}${mode ? `/${mode}` : ""}`)).map((c) => c || null);
      const again = el("button", { type: "button", textContent: "やり直す", onclick: () => play(model, flow, n, mode) });
      const stage = el("div", { className: "stage" });
      $("player").replaceChildren(
        el("div", { className: "bar" }, el("a", { className: "back", href: `#${model.id}`, textContent: "← 流れに戻る" }), again,
          ...choices.map((c) => el("span", { className: "switch", title: c.title },
            ...Object.keys(c.options).map((o) => link(o, `${here}/${n}/${c.id}=${o}`, choice === c ? option === o : !choice && o === c.pick)),
            link("並べる", `${here}/${n}/${c.id}`, choice === c && !option)))),
        el("nav", { className: "bar steps" }, ...chips.filter(Boolean)), stage);
      $("player").querySelector(".steps").setAttribute("aria-label", flow.title);

      live = shown.map((o) => {
        const pane = { timers: [], state: structuredClone(at(flow.runs[choice && o ? Math.max(0, index(choice, o)) : 0]).state) };
        const { host, app, moving } = device(F, put(F.view(pane.state)), () => requestAnimationFrame(() => { moving(); if (live.includes(pane)) paint(); }));
        const fit = el("div", { className: "fit" }, host);
        const notes = el("div", { className: "notes" });
        stage.append(el("figure", {}, o && el("figcaption", {}, el("b", { className: "tag", textContent: o }), choice.options[o].title, o === choice.pick && el("em", { textContent: "推し" })), el("div", { className: "hold" }, fit)));
        if (shown.length === 1) stage.append(notes);
        const paint = () => {
          const markup = put(F.view(pane.state));
          morph(app, parse(markup));
          if (shown.length > 1) return;
          chips.forEach((chip, i) => chip?.toggleAttribute("aria-current", run[i].markup === markup));
          explain();
        };
        // 触っている間も、いま見えている要素の説明を横に出す
        const explain = () => {
          if (innerWidth <= 760) return;
          notes.replaceChildren(annotate(docsOf(app), fit.parentNode));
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
        return Object.assign(pane, { host, fit, paint });
      });
      if (shown.length > 1) chips[n - 1]?.toggleAttribute("aria-current", true);
      $("map").hidden = true;
      $("player").hidden = false;
      document.body.classList.add("playing");
      fitAll();
      live.forEach((pane) => pane.paint());
      chips[n - 1]?.scrollIntoView({ inline: "center", block: "nearest" });
    };
    // 狭い画面では実機として全面に出し、広い画面では実寸を上限に収める
    const fitAll = () => {
      const stage = $("player").querySelector(".stage");
      if (!stage || !live.length) return;
      const narrow = innerWidth <= 760;
      const full = narrow && live.length === 1 && W <= 600;
      stage.classList.toggle("full", full);
      const box = stage.getBoundingClientRect();
      const caption = stage.querySelector("figcaption")?.offsetHeight ?? 0;
      const room = narrow && live.length > 1 ? box.width * 0.84 : (box.width - 24 * (live.length + 1)) / live.length;
      const [w, h] = full ? [box.width, box.height - caption] : [W, H];
      const scale = full ? 1 : Math.min(1, room / W, (box.height - caption - 40) / H);
      for (const { host, fit } of live) {
        host.style.cssText = `width:${w}px;height:${h}px;transform:scale(${scale})`;
        fit.style.cssText = `width:${w * scale}px;height:${h * scale}px`;
      }
    };

    // ---- #<prototype>/<流れ>/<何番目>/<決める所>(=<案>)
    let current = null;
    const route = () => {
      const [id, flowId, n, mode] = decodeURIComponent(location.hash.slice(1)).split("/");
      const model = models.get(id) ?? models.values().next().value;
      if (!model) return;
      if (current !== model) {
        current = model;
        focus = null;
        document.title = `${model.F.title} | ${APP.title}`;
        for (const a of $("list").querySelectorAll("a")) a.toggleAttribute("aria-current", a.hash === `#${model.id}`);
        spec(model);
        $("map").hidden = false;
        drawMap(model);
        $("main").scrollTo(0, 0);
      }
      const flow = model.flows.find((f) => f.id === flowId);
      if (flow && n >= 1 && n <= flow.names.length) return play(model, flow, Number(n), mode);
      stop();
      document.body.classList.remove("playing");
      $("player").hidden = true;
      $("map").hidden = false;
      spotlight();
      redraw();
    };
    addEventListener("hashchange", route);
    addEventListener("resize", () => { fitAll(); redraw(); });
    route();
  };

  // app.js、prototype の順に読み、全部そろってから始める
  const load = (src) => new Promise((done) => document.head.append(el("script", { src, onload: done, onerror: done })));
  load("app.js").then(() => Promise.all(window.APP.prototypes.map((id) => load(`${id}.js`)))).then(start);
}
