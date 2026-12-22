// prototype skill の土台。scripts/prototype.mjs が、置き場のファイルと合わせて1つの HTML にする。
{
  const $ = (id) => document.getElementById(id);
  const problems = (window.prototypeProblems ??= []);

  // images/ の画像。<img src=${image("milk.jpg")}> のように使う
  window.image = (name) => window.prototypeImages?.[name] ?? (problems.push(`images/${name} がありません`), "");

  // .md から作った docs を先に受け取り、続く flow.js の flow({…}) と合わせる
  const features = new Map();
  let reading = null;
  window.prototypeDocs = (docs) => features.set(docs.id, (reading = docs));
  window.flow = (told) => Object.assign(reading, told);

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

  // ---- screen.js と components/*.js が使う Lit。どの要素にも components/ の CSS が入り、画面には tokens/ の CSS も入る
  const { LitElement, directive, AsyncDirective, ...lit } = window.Lit;
  const sheet = (css) => { const made = new CSSStyleSheet(); made.replaceSync(css); return made; };
  const { tokens = "", shared = "" } = window.prototypeCss ?? {};
  const SHARED = sheet(`:host{display:block}*{box-sizing:border-box}${shared}`);
  const TOKENS = sheet(`:host{position:relative;overflow:hidden;contain:layout paint;container-type:size;text-align:start}${tokens}`);
  const MARKS = sheet(":is([data-lit],[data-aim]){outline:var(--ring-width) solid var(--ring)!important;outline-offset:var(--ring-width)!important}[data-aim]{cursor:crosshair}");
  const STILL = sheet(":host,*,*::before,*::after{transition:none!important;animation:none!important}");
  const framed = new WeakSet();
  const stilled = new WeakSet();
  class Base extends LitElement {
    createRenderRoot() {
      const root = super.createRenderRoot();
      if (stilled.has(this.getRootNode().host)) stilled.add(this);
      const mine = framed.has(this) ? [TOKENS, SHARED, ...root.adoptedStyleSheets, MARKS] : [SHARED, ...root.adoptedStyleSheets];
      root.adoptedStyleSheets = stilled.has(this) ? [...mine, STILL] : mine;
      return root;
    }
  }
  const partsOf = (one) => [...one.shadowRoot?.querySelectorAll("*") ?? []].filter((n) => n instanceof LitElement).flatMap((n) => [n, ...partsOf(n)]);
  // 部品の中の部品まで描き終わるのを待つ
  const settle = async (screen) => {
    do for (const one of [screen, ...partsOf(screen)]) await one.updateComplete;
    while ([screen, ...partsOf(screen)].some((one) => one.isUpdatePending));
  };

  // ${after(4000, () => { this.toast = false; }, this.last)} を付けた要素が出ている間だけ待つ。3つ目が変わったら数え直す。
  // 図の画面では待たない
  const waits = new WeakMap();
  const after = directive(class extends AsyncDirective {
    render() {}
    update({ element, options }, [ms, run, about]) {
      const again = ms !== this.ms || about !== this.about;
      Object.assign(this, { element, ms, about, host: options.host, run: () => run.call(options.host) });
      waits.set(element, this);
      if (again) this.reconnected();
    }
    reconnected() {
      clearTimeout(this.timer);
      waits.set(this.element, this);
      if (!stilled.has(this.host)) this.timer = setTimeout(() => this.run(), this.ms);
    }
    disconnected() {
      clearTimeout(this.timer);
      waits.delete(this.element);
    }
  });
  // 図では止めておいた画面を、触れるように動かす
  const wake = (screen) => {
    for (const one of [screen, ...partsOf(screen)]) {
      stilled.delete(one);
      one.shadowRoot.adoptedStyleSheets = one.shadowRoot.adoptedStyleSheets.filter((css) => css !== STILL);
      for (const n of one.shadowRoot.querySelectorAll("*")) waits.get(n)?.reconnected();
    }
  };
  Object.assign(window, lit, { LitElement: Base, after });

  // ---- flow.js の nodes を、選んだ案の画面にする。state は、前の画面から変わる所だけが書かれている。
  // 決まった案（agreed）があればそれを、無ければ先頭の案をふだんの姿にする
  const choicesOf = (F) => Object.entries(F?.choices ?? {}).map(([id, options]) => ({ id, options, pick: Object.hasOwn(options, F.agreed?.[id] ?? "") ? F.agreed[id] : Object.keys(options)[0] }));
  const same = (a, b) => a === b || (typeof a === "object" && typeof b === "object" && a !== null && b !== null && Array.isArray(a) === Array.isArray(b)
    && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((name) => Object.hasOwn(b, name) && same(a[name], b[name])));
  const ACTIONS = ["click", "type", "wait"];
  const PRESSABLE = "button, a, input, select, textarea";
  const itemsOf = (n) => (n?.dataset.meets ?? "").split(" ").filter(Boolean);
  const operated = (F) => [...new Set(Object.values(F.nodes).flatMap((told) => [told, ...Object.values(told).flat()]).map((step) => step?.click ?? step?.type).filter(Boolean))];
  const KNOWN = ["from", "flow", "as", "doc", "state", "text", ...ACTIONS];
  const build = async (id, F, look, { set, chosen, prepare }) => {
    const about = chosen && `（${chosen}）`;
    const report = (text) => problems.push(`screens/${id}: ${text}`);
    const choices = choicesOf(F);
    const cases = choices.flatMap((c) => Object.keys(c.options).map((o) => `${c.id}=${o}`));

    // 案ごとの違い（"undo=B": {…}）を重ねる。画面が何枚か続く案は配列で書き、2枚目からはその案だけの画面になる。
    // null なら、その案にこの画面は無い
    const stepsOf = (told) => choices.reduce((steps, c) => {
      const own = told[`${c.id}=${set[c.id]}`];
      if (own === null || !steps.length) return [];
      if (!own) return steps;
      const [first, ...more] = [own].flat();
      const [base, ...rest] = steps;
      const kept = ACTIONS.some((name) => name in first) ? Object.fromEntries(Object.entries(base).filter(([name]) => !ACTIONS.includes(name))) : base;
      return [{ ...kept, ...first, state: { ...base.state, ...first.state } }, ...rest, ...more];
    }, [told]);

    // 最初に書いた続きは同じ流れに並べ、2つ目からは枝分かれさせる
    const nodes = new Map();
    const chains = [];
    // その名前の最後の画面。この案に無い名前なら、手前の画面
    const ends = new Map();
    const at = (from) => nodes.get(from.replace(/\/1$/, "")) ?? ends.get(from.split("/")[0]);
    for (const [name, told] of Object.entries(F.nodes)) {
      if (!/^[a-z][\w-]*$/.test(name)) report(`画面の名前「${name}」は、小文字の英字で始まる英数字にしてください`);
      for (const key of [told, ...cases.flatMap((c) => told[c])].flatMap((part) => Object.keys(part ?? {}))) if (![...KNOWN, ...cases].includes(key)) report(`「${name}」の ${key} は使えません（使えるのは ${[...KNOWN, ...cases].join("・")}）`);
      const steps = stepsOf(told);
      const from = steps[0]?.from ?? told.from;
      if (from && !ends.has(from.split("/")[0])) { report(`「${name}」の from「${from}」が、先に書いた画面にありません`); continue; }
      // 「struck」は枠の最後の画面、「struck/1」はその1枚目
      let parent = from && (/\//.test(from) ? at(from) : ends.get(from));
      ends.set(name, parent);
      for (const [i, step] of steps.entries()) {
        const id = i ? `${name}/${i + 1}` : name;
        if (!step.as) report(`「${id}」に、見出し（as）がありません`);
        const raw = { ...(parent ? parent.raw : set), ...structuredClone(step.state ?? {}) };
        try {
          const state = prepare(structuredClone(raw));
          const node = { id, name, parent, children: [], column: parent ? parent.column + 1 : 0, raw, state, step, as: step.as ?? "", proves: parent?.targets[step.click ?? step.type] ?? [], ...await look(state) };
          if (parent?.children.length === 0) node.chain = parent.chain;
          else chains.push((node.chain = { title: told.flow, parent: parent?.chain, nodes: [] }));
          node.chain.nodes.push(node);
          parent?.children.push(node);
          nodes.set(id, node);
          ends.set(name, (parent = node));
        } catch (error) {
          report(`「${id}」${about}を描けません: ${error.message}`);
          break;
        }
      }
    }

    const met = new Set([...nodes.values()].flatMap((n) => n.meets));
    if (!chosen) for (const [item, words] of Object.entries(F.items)) if (!met.has(item)) report(`文書の「${item}: ${words}」を指す要素が、どの画面にもありません（data-meets="${item}"）`);
    for (const m of met) if (!F.items[m]) report(`data-meets の「${m}」が、どの .md の項目にもありません`);
    // 名前ごとの姿。案どうしを比べるのに使う
    const looks = new Map(Object.keys(F.nodes).map((name) => [name, [...nodes.values()].filter((n) => n.name === name).map((n) => n.look).join("\n")]));
    return { id, F, choices, nodes, chains, looks, at };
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

    // ---- 画面の姿。query で、条件（明るさ・幅・文字の長さなど）と、機能ごとの案を選ぶ。先頭の選択肢がふだんの姿
    const axes = Object.entries(APP.conditions ?? {}).map(([id, options]) => ({ id, options }));
    const conditionOf = (query, feature) => {
      const asked = new URLSearchParams(query);
      const picked = axes.map(({ id, options }) => {
        const name = asked.get(id);
        const key = Object.hasOwn(options, name ?? "") ? name : Object.keys(options)[0];
        return { id, key, usual: key === Object.keys(options)[0], ...options[key] };
      });
      const [W, H] = picked.findLast((p) => p.size)?.size ?? APP.size;
      const set = Object.fromEntries(choicesOf(features.get(feature)).map(({ id, options, pick }) => [id, Object.hasOwn(options, asked.get(id) ?? "") ? asked.get(id) : pick]));
      const text = (pairs) => pairs.map((pair) => pair.join("=")).join("&");
      const looks = picked.filter((p) => !p.usual).map((p) => [p.id, p.key]);
      const taken = choicesOf(features.get(feature)).filter((c) => set[c.id] !== c.pick).map((c) => [c.id, set[c.id]]);
      const whole = text([...taken, ...looks]);
      return {
        W, H, picked, set, looks: text(looks), chosen: text(taken),
        query: whole && `?${whole}`,
        // 条件か案を1つ替えた姿
        next: (id, key) => conditionOf(text([[id, key], ...[...taken, ...looks].filter(([other]) => other !== id)]), feature),
        prepare: (state) => picked.reduce((s, p) => p.state?.(s) ?? s, state),
        // state まで変わる条件。これが同じなら、触っている途中の state のまま見た目だけを替えられる
        begins: picked.filter((p) => p.state).map((p) => `${p.id}=${p.key}`).join(),
      };
    };
    const dress = (host, { picked, W, H }) => {
      for (const { id, key } of picked) host.dataset[id] = key;
      host.style.cssText = `width:${W}px;height:${H}px`;
    };

    // 1画面。screen.js が <screen-<id>> として定義したものに、state をプロパティとして渡す
    const device = (id, condition) => {
      const screen = document.createElement(`screen-${id}`);
      screen.classList.add("device");
      framed.add(screen);
      stilled.add(screen);
      dress(screen, condition);
      return screen;
    };
    const give = (screen, state) => Object.assign(screen, structuredClone(state));
    const take = (screen) => Object.fromEntries([...screen.constructor.elementProperties.keys()].filter((key) => screen[key] !== undefined).map((key) => [key, screen[key]]));
    const seen = (n) => n.checkVisibility({ visibilityProperty: true, opacityProperty: true });

    // 見た目は、隠れている要素を除いた中身で比べる
    const read = (n) => {
      if (n.nodeType !== 1) return n.nodeType === 3 ? n.data.replace(/\s+/g, " ").trim() : "";
      if (!seen(n)) return "";
      const told = [...n.attributes].filter(({ name }) => !["data-meets", "data-doc"].includes(name)).map(({ name, value }) => ` ${name}="${value}"`);
      return `<${n.localName}${told.join("")}>${[...n.shadowRoot?.childNodes ?? [], ...n.childNodes].map(read).join("")}</>`;
    };
    const lookOf = (screen) => [...screen.shadowRoot.childNodes].map(read).join("");
    // 見える言葉と押せる物を、上から1行ずつにする。brief が、前の画面との差を出すのに使う
    const linesOf = (screen) => {
      const out = [];
      let line = "";
      const close = () => { const text = line.replace(/\s+/g, " ").trim(); if (text) out.push(text); line = ""; };
      const inside = (n) => (n.localName === "slot" ? n.assignedNodes() : (n.shadowRoot ?? n).childNodes);
      const words = (n) => (n.nodeType === 3 ? n.data : n.nodeType === 1 && seen(n) ? [...inside(n)].map(words).join(" ") : "");
      const walk = (n, id) => {
        if (n.nodeType === 3) { line += n.data; return; }
        if (n.nodeType !== 1 || (n.localName !== "slot" && !seen(n))) return;
        const own = n.id || id;
        if (n.localName === "br") return close();
        if (n.matches(PRESSABLE)) {
          close();
          const told = ["pressed", "checked", "expanded", "disabled"].filter((name) => n.getAttribute(`aria-${name}`) === "true" || n[name] === true);
          out.push([`[${words(n).replace(/\s+/g, " ").trim() || n.value || n.getAttribute("aria-label") || ""}]`, own && `#${own}`, !n.value && n.placeholder && `例: ${n.placeholder}`, ...told].filter(Boolean).join(" "));
          return;
        }
        const first = out.length;
        const alone = !/^(inline|contents)/.test(getComputedStyle(n).display);
        if (alone) close();
        for (const child of inside(n)) walk(child, n.shadowRoot || n.localName === "slot" ? own : "");
        if (alone) close();
        // 決まりを書いた要素は、どの行のことかが分かるように名前を添える
        if (n.dataset.doc && n.id && out[first] && !out[first].includes(`#${n.id}`)) out[first] += ` #${n.id}`;
      };
      for (const child of screen.shadowRoot.childNodes) walk(child, "");
      close();
      return out;
    };
    const looker = (id, condition) => async (state) => {
      const screen = device(id, condition);
      const holder = document.body.appendChild(el("div", { className: "probe" }, screen));
      const report = (text) => problems.push(`screens/${id}/screen.js: ${text}`);
      for (const key of Object.keys(state)) {
        if (!screen.constructor.elementProperties.has(key)) report(`state の「${key}」が static properties にありません`);
        else if (Object.hasOwn(screen, key)) report(`「${key}」をクラスの中で初期化しないでください。値は flow.js の state から渡します`);
      }
      try {
        give(screen, state);
        await settle(screen);
        const marked = [...screen.shadowRoot.querySelectorAll("[data-meets]")].filter(seen);
        return {
          look: lookOf(screen), lines: linesOf(screen), meets: marked.flatMap(itemsOf),
          docs: [...screen.shadowRoot.querySelectorAll("[data-doc]")].filter(seen).map((n) => [n.dataset.doc, n.id && `#${n.id}`]),
          asks: marked.filter((n) => n.matches(PRESSABLE)).flatMap(itemsOf),
          // flow.js で操作する要素が指す要件
          targets: Object.fromEntries(operated(features.get(id)).map((selector) => [selector, itemsOf(screen.shadowRoot.querySelector(selector))])),
        };
      } finally { holder.remove(); }
    };

    const made = new Map();
    const make = (id, condition) => {
      const key = id + condition.query;
      if (!made.has(key)) made.set(key, (async () => {
        const F = features.get(id);
        return Object.assign(await build(id, F, looker(id, condition), condition), { condition });
      })());
      return made.get(key);
    };
    const usual = conditionOf("");
    // 案で姿が変わる画面は、枠に入れて案ごとに並べる
    const splitsOf = async (model) => {
      if (model.splits) return model.splits;
      const splits = new Map([...model.looks.keys()].map((name) => [name, []]));
      for (const c of model.choices) for (const o of Object.keys(c.options)) {
        const { looks } = await make(model.id, model.condition.next(c.id, o));
        for (const [name, look] of model.looks) if (look && looks.get(name) && look !== looks.get(name) && !splits.get(name).includes(c)) splits.get(name).push(c);
      }
      // 枠の中に縦に積む、案ごとの画面
      model.stacks = new Map(await Promise.all([...splits].map(async ([name, choices]) => [name, await Promise.all(choices.flatMap((c) => Object.keys(c.options).map(async (o) =>
        ({ c, o, model: await make(model.id, model.condition.next(c.id, o)) }))))])));
      return (model.splits = splits);
    };
    // 推しと、選ぶ所を1つだけ別の案に替えたもの
    const others = (model) => model.choices.flatMap((c) => Object.keys(c.options).filter((o) => o !== c.pick).map((o) => ({ c, o, condition: conditionOf(`${c.id}=${o}`, model.id) })));
    const models = new Map();
    for (const [id, F] of features) {
      const made = customElements.get(`screen-${id}`);
      if (!F.nodes) problems.push(`screens/${id}/flow.js を読めないか、flow({ title, nodes }) がありません`);
      if (!(made?.prototype instanceof LitElement)) problems.push(`screens/${id}/screen.js を読めないか、customElements.define("screen-${id}", class extends LitElement {…}) がありません`);
      if (!F.nodes || !(made?.prototype instanceof LitElement)) continue;
      if (!F.title) problems.push(`screens/${id}/flow.js: title がありません`);
      for (const [choice, o] of Object.entries(F.agreed ?? {})) if (!Object.hasOwn(F.choices?.[choice] ?? {}, o)) problems.push(`screens/${id}/flow.js: agreed の ${choice}: "${o}" が、choices にありません`);
      const model = await make(id, conditionOf("", id));
      models.set(id, model);
      for (const { c, o, condition } of others(model)) {
        const other = await make(id, condition);
        if ([...model.looks].every(([name, look]) => look === other.looks.get(name))) problems.push(`screens/${id}: 案${o}「${c.options[o]}」が、どの画面でも案${c.pick}と同じです`);
      }
      // 押す要素に付けた要件は、押した先まで描いて初めて、確かめる手順になる
      const all = (await Promise.all([model, ...others(model).map((o) => make(id, o.condition))])).flatMap((m) => [...m.nodes.values()]);
      const proven = new Set(all.flatMap((n) => n.proves));
      for (const item of new Set(all.flatMap((n) => n.asks))) if (F.items[item] && !proven.has(item)) problems.push(`screens/${id}: 「${item}」は押す要素に付いていますが、flow.js のどこでも押していません`);
    }
    if (!features.size) problems.push("screens/ に機能がまだありません");
    banner();

    // ---- 要素の名前。コメントの宛先と、同じ要素を何度も説明しないための目印に使う
    const nameOf = (target, screen) => {
      const path = [];
      const quote = (v) => `"${v.replace(/["\\]/g, "\\$&")}"`;
      for (let n = target; n && n !== screen; n = n.parentElement) {
        if (n.id) return [`#${CSS.escape(n.id)}`, ...path].join(">");
        if (n.dataset.doc) return [`[data-doc=${quote(n.dataset.doc)}]`, ...path].join(">");
        path.unshift(`:nth-child(${[...n.parentNode.children].indexOf(n) + 1})`);
      }
      return [":host", ...path].join(">");
    };

    // ---- 要件と説明。data-meets と data-doc を書いた要素と同じ高さで、画面の左に出す
    const LINE = "http://www.w3.org/2000/svg";
    const drawn = (tag, className, parent) => {
      const node = parent.appendChild(document.createElementNS(LINE, tag));
      node.setAttribute("class", className);
      return node;
    };
    const notesOn = (F, screen, doc) => {
      const found = [...(doc ? [{ text: doc }] : []), ...[...screen.shadowRoot.querySelectorAll("[data-meets],[data-doc]")].filter(seen).flatMap((node) => [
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

    // ---- ファイルの並び。機能のフォルダは図、.md はパネルの文書、ほかは中身を開く
    const FILES = window.prototypeFiles ?? {};
    let doc = null;
    const files = (open = "") => {
      const row = (name, sign, path, go) => {
        const node = go ? el("a", go, icon(sign), name) : el("span", {}, icon(sign), name);
        if (path === open) node.setAttribute("aria-current", "page");
        return node;
      };
      const fileRow = (path) => {
        const name = path.split("/").at(-1);
        const [, id] = path.match(/^screens\/([^/]+)\/.+\.md$/) ?? [];
        if (!models.has(id)) return row(name, "page", path, { href: `#/${path}` });
        return row(name, "page", path, { href: `#${id}`, onclick: (e) => {
          e.preventDefault();
          doc = { id, name };
          fold(false);
          const home = current.model.id === id ? homeOf(current.model) : `#${id}`;
          if ($("file").hidden && current.model.id === id) route();
          else location.hash = home;
        } });
      };
      const branch = (inside, at) => {
        const names = [...new Set(inside.map((path) => path.slice(at.length).split("/")[0]))];
        const folders = names.filter((name) => inside.some((path) => path.startsWith(`${at}${name}/`)));
        return el("ul", {}, ...folders.map((name) => {
          const path = `${at}${name}/`;
          const id = at === "screens/" && models.has(name) && name;
          return el("li", {}, row(name, "folder", path, id && { href: `#${id}` }), branch(inside.filter((one) => one.startsWith(path)), path));
        }), ...names.filter((name) => !folders.includes(name)).map((name) => el("li", {}, fileRow(at + name))));
      };
      $("files").replaceChildren(el("div", { className: "top" }, el("h2", { textContent: "ファイル" }), tool("close", "閉じる", () => $("files").hidePopover())), branch(Object.keys(FILES).sort(), ""));
    };
    // 狭い画面では、ファイルの並びが開いた先を隠すので閉じる
    $("files").addEventListener("click", (e) => { if (e.target.closest("a") && innerWidth <= 760) $("files").hidePopover(); });
    const homeOf = ({ id, condition: { chosen } }) => `#${id}${chosen && `?${chosen}`}`;
    const showFile = (path) => {
      const image = path.startsWith("images/") && window.prototypeImages?.[path.slice(7)];
      $("file").replaceChildren(el("div", { className: "bar" }, tool("up", "流れに戻る", homeOf(current.model)), el("h2", { textContent: path })),
        image ? el("img", { src: image, alt: path }) : el("pre", { textContent: FILES[path], tabIndex: 0 }));
      $("view").scrollTo(0, 0);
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
          await frame.turn(frame.condition.next(id, key));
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
      folder: "M2 4.5v7.5a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V6.5a1 1 0 0 0-1-1H8L6.5 3.5H3a1 1 0 0 0-1 1z",
      page: "M3 4h10M3 8h10M3 12h6",
      close: "M4 4l8 8M12 4l-8 8",
      cursor: "M3.5 2.5l9 4.2l-3.9 1.4l-1.5 3.9z",
      comment: "M2.5 3h11v8h-6l-3 2.5V11h-2z",
      whole: "M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10",
      up: "M7 3.5L2.5 8L7 12.5M2.5 8h11",
      back: "M10 3L5 8l5 5",
      next: "M6 3l5 5l-5 5",
      again: "M3.5 8a4.8 4.8 0 1 0 1.6-3.6M5 1.8v3h3",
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

    // ---- 流れの図。1つの流れを左から右へ、枝分かれをその下に置き、押す所から次の画面へ線を引く
    let boards = [];
    let nodes = [];
    let drawnMap = false;
    let noted = false;
    const k = Math.min(320, APP.size[0] * 0.4513) / APP.size[0];
    let z = 1;
    const GAP = 72;
    // 案を選ぶ枠の、中の画面からの余白
    const EDGE = 12;
    const size = document.documentElement.style;
    size.setProperty("--gap", `${GAP}px`);
    size.setProperty("--k", k);
    size.setProperty("--group", `${EDGE}px`);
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
    // 画面ごとに替えた条件。別の機能を見て戻っても、案を替えても残す
    const turned = new Map();
    // コメントの宛先と render の ref。案で変わる画面には、選んでいる案も書く
    const placeOf = (model, n) => `${model.id}/${n.id}`;
    const queryOf = (model, n, { set, looks }) => {
      const pairs = [...model.splits.get(n.name).map((c) => `${c.id}=${set[c.id]}`), ...looks ? [looks] : []];
      return pairs.length ? `?${pairs.join("&")}` : "";
    };
    // 案を選ぶラジオ。どこで選んでも、続きの流れがその案になる
    const optionOf = (c, o, condition, name, go) => el("label", { className: "option" },
      el("input", { type: "radio", name: `${name}/${c.id}`, value: o, checked: condition.set[c.id] === o, onchange: go }), el("b", { textContent: o }), el("span", { textContent: c.options[o] }));
    const board = (model, root) => {
      const grid = el("div", { className: "grid" });
      const edges = [];
      const again = [];
      const placed = new Map();
      // その画面の続きを置く列。枠の中の画面なら、枠の右
      const ends = new Map();
      const aimAt = (e) => { e.source = e.step.click || e.step.type ? e.from.screen.shadowRoot.querySelector(e.step.click ?? e.step.type) : null; };
      // 1つの流れを1段に置く。案で違う画面は枠にまとめ、案ごとの画面を縦に積む。空いている所があれば、段を詰める
      const taken = new Set();
      const lay = (chain, above) => {
        const start = chain.nodes[0].parent ? ends.get(chain.nodes[0].parent) : 0;
        const runs = [];
        for (const n of chain.nodes) {
          const last = runs.at(-1);
          if (last?.rows && last.name === n.name) continue;
          const at = last ? last.at + last.wide : start;
          const rows = n.id === n.name && model.stacks.get(n.name).map(({ c, o, model: own }) => ({ c, o, own, frames: [...own.nodes.values()].filter((x) => x.name === n.name) })).filter(({ frames }) => frames.length);
          runs.push(rows?.length ? { name: n.name, at, rows, wide: Math.max(...rows.map(({ frames }) => frames.length)) } : { n, at, wide: 1 });
        }
        const cells = runs.flatMap(({ at, wide, rows }) => Array.from({ length: wide * (rows?.length ?? 1) }, (_, i) => [Math.floor(i / wide), at + i % wide]));
        let row = above + 1;
        while (cells.some(([down, across]) => taken.has(`${row + down},${across}`))) row += 1;
        for (const [down, across] of cells) taken.add(`${row + down},${across}`);
        for (const { n, at, rows, wide, name } of runs) {
          if (!rows) {
            placed.set(n, frame(n, row, at));
            ends.set(n, at + 1);
            continue;
          }
          const group = { box: grid.appendChild(el("div", { className: "group" })), frames: [] };
          for (const [down, { c, o, own, frames }] of rows.entries()) for (const [i, x] of frames.entries()) {
            const node = frame(x, row + down, at + i, { c, o, own, group, first: i === 0, top: down === 0 && i === 0 });
            group.frames.push(node);
            // 続きの流れは、選んでいる案の画面から出る
            const mine = own.condition.set[c.id] === model.condition.set[c.id] && model.nodes.get(x.id);
            if (mine) { placed.set(mine, node); ends.set(mine, at + wide); }
            if (i) edges.push({ from: group.frames.at(-2), to: node, step: x.step });
          }
          placed.set(name, group.frames[0]);
        }
        for (const { n, name } of runs) {
          const to = n ?? model.nodes.get(name);
          if (to.parent) edges.push({ from: placed.get(to.parent), to: placed.get(n ?? name), step: to.step });
        }
        model.chains.filter((c) => c.parent === chain).forEach((c) => lay(c, row));
      };
      const frame = (n, row, column, { c, o, own = model, group, first, top } = {}) => {
        const { as, state, step } = n;
        const screen = device(model.id, own.condition);
        screen.inert = !document.body.classList.contains("commenting");
        const place = placeOf(model, n);
        const shot = el("div", { className: "shot", role: "img" }, screen);
        shot.setAttribute("aria-label", as);
        const start = tool("play", "ここから触る", "#");
        const side = el("div", { className: "notes" });
        const name = first ? optionOf(c, o, model.condition, n.name, () => { location.hash = `#${model.id}${model.condition.next(c.id, o).query}`; }) : el("span", { textContent: as });
        name.classList.add("name");
        const cause = el("div", { className: "cause" }, name, el("span", { className: "tail" }, start));
        const node = el("div", { className: "node" }, el("div", { className: "lead" }, top && el("div", { className: "title", textContent: as }), cause), el("div", { className: "hold" }, side, shot));
        const size = () => {
          const { W, H, query } = node.condition;
          node.style.setProperty("--w", `${W}px`);
          node.style.setProperty("--h", `${H}px`);
          start.href = `#${place}${query}`;
        };
        const key = group ? `${place}?${c.id}=${o}` : place;
        const mine = turned.has(key) ? conditionOf([own.condition.chosen, turned.get(key)].filter(Boolean).join("&"), model.id) : own.condition;
        Object.assign(node, { screen, place, shot, side, cause, group, model, state, doc: step.doc, column, condition: mine, query: () => queryOf(model, n, node.condition), async turn(next) {
          const same = (await make(model.id, next)).nodes.get(n.id);
          banner();
          if (!same) return;
          turned.set(key, next.looks);
          node.condition = next;
          dress(screen, next);
          give(screen, same.state);
          await settle(screen);
          size();
          for (const e of edges) if (e.from === node) aimAt(e);
          noted = false;
          redraw();
        } });
        size();
        cause.append(switchOf(node) ?? "");
        if (mine !== own.condition) again.push(() => node.turn(mine));
        node.classList.toggle("choosing", Boolean(first));
        node.style.gridColumn = column + 1;
        node.style.gridRow = `${row * 2 - 1} / span 2`;
        nodes.push(node);
        grid.append(node);
        return node;
      };
      lay(root, 0);
      const svg = drawn("svg", "edges", grid);
      svg.setAttribute("aria-hidden", "true");
      for (const e of edges) {
        const line = drawn("g", "line", svg);
        e.path = drawn("path", "edge", line);
        e.head = drawn("path", "head", line);
        // 細い線でも乗せられるように、見えない太い線を重ねる
        e.reach = drawn("path", "reach", line);
        const light = (on) => {
          line.classList.toggle("lit", on);
          e.source?.toggleAttribute("data-lit", on);
        };
        // 矢印と、その先の画面の見出しは、同じ出来事を指す
        for (const node of [e.reach, e.to.querySelector(".title") ?? e.to.cause]) {
          node.addEventListener("pointerenter", () => light(true));
          node.addEventListener("pointerleave", () => light(false));
        }
      }
      boards.push({ grid, svg, edges, aimAt, again });
      return el("section", { className: "flow" }, root.title && el("h3", { textContent: root.title }), grid);
    };
    const drawMap = (model) => {
      boards = [];
      nodes = [];
      drawnMap = false;
      noted = false;
      // 案を替えて描き直しても、押したラジオにいたままにする
      const { name, value } = document.activeElement?.type === "radio" ? document.activeElement : {};
      $("map").replaceChildren(el("div", {}, el("div", { className: "canvas" }, ...model.chains.filter((c) => !c.parent).map((root) => board(model, root)))));
      if (name) $("map").querySelector(`[name="${name}"][value="${CSS.escape(value)}"]`)?.focus({ preventScroll: true });
      const mine = nodes;
      for (const node of mine) give(node.screen, node.state);
      Promise.all(mine.map((node) => settle(node.screen))).then(() => {
        if (mine !== nodes) return;
        for (const { edges, aimAt, again } of boards) {
          edges.forEach(aimAt);
          again.forEach((run) => run());
        }
        drawnMap = true;
        redraw();
      });
      // 線は今の大きさで測るので、測る前に新しい図へ同じ大きさを付ける
      zoom(z);
    };
    // 線の高さ。画面の上の端から測る。同じ段の画面へはまっすぐ、上下の段へは縦の真ん中へ入る
    const leaves = (e) => {
      const a = e.from.shot.getBoundingClientRect();
      const s = e.source?.getBoundingClientRect() ?? a;
      return (Math.min(Math.max((s.top + s.bottom) / 2, a.top + 8), a.bottom - 8) - a.top) / z;
    };
    const straight = (e) => Math.abs(e.from.shot.getBoundingClientRect().top - e.to.shot.getBoundingClientRect().top) < 4;
    const enters = (e) => (straight(e) ? leaves(e) : e.to.shot.offsetHeight / 2);
    // 同じ要素の同じ文は、流れの中で最初に見える画面にだけ出す
    const explainMap = () => {
      for (const { edges, grid } of boards) {
        const told = new Set();
        for (const node of nodes.filter((n) => grid.contains(n))) {
          const { screen, side, model } = node;
          const fresh = notesOn(model.F, screen, node.doc).filter((note) => {
            const same = `${note.node ? nameOf(note.node, screen) : node.place} ${note.text}`;
            if (told.has(same) || told.has(note.text)) return false;
            told.add(same).add(note.text);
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
      if ($("map").hidden || !drawnMap) return;
      cancelAnimationFrame(waiting);
      waiting = requestAnimationFrame(() => {
        if (!noted) {
          noted = true;
          explainMap();
        }
        for (const { grid, svg, edges } of boards) {
          const base = grid.getBoundingClientRect();
          svg.setAttribute("width", grid.offsetWidth);
          svg.setAttribute("height", grid.offsetHeight);
          const wide = {};
          for (const n of nodes) if (grid.contains(n)) wide[n.column] = Math.max(wide[n.column] ?? 0, n.side.offsetWidth);
          for (const { box, frames } of new Set(nodes.filter((n) => n.group && grid.contains(n)).map((n) => n.group))) {
            const [top, from] = [frames[0].cause.getBoundingClientRect().top, frames[0].shot.getBoundingClientRect().left];
            const inside = frames.map((n) => n.shot.getBoundingClientRect());
            const [right, bottom] = [Math.max(...inside.map((r) => r.right)), Math.max(...inside.map((r) => r.bottom))];
            box.style.cssText = `left:${(from - base.left) / z - EDGE}px;top:${(top - base.top) / z - EDGE}px;width:${(right - from) / z + EDGE * 2}px;height:${(bottom - top) / z + EDGE * 2}px`;
          }
          for (const e of edges) {
            const a = e.from.shot.getBoundingClientRect();
            const b = e.to.shot.getBoundingClientRect();
            // 枠から出る線は枠の右の端から始まり、枠に入る線は枠の左の端で終わる
            const inner = e.from.group && e.from.group === e.to.group;
            const x1 = ((e.from.group && !inner ? e.from.group.box.getBoundingClientRect() : a).right - base.left) / z;
            const y1 = (a.top - base.top) / z + leaves(e);
            const x2 = (b.left - base.left) / z - 2 - (e.to.group && !inner ? EDGE : 0);
            const level = straight(e);
            const y2 = (b.top - base.top) / z + enters(e);
            const mid = x2 - wide[e.to.column] - GAP / 2;
            const turn = Math.sign(y2 - y1) * 8;
            e.path.setAttribute("d", level ? `M${x1} ${y1}H${x2 - 6}` : `M${x1} ${y1}H${mid - 8}Q${mid} ${y1} ${mid} ${y1 + turn}V${y2 - turn}Q${mid} ${y2} ${mid + 8} ${y2}H${x2 - 6}`);
            e.reach.setAttribute("d", e.path.getAttribute("d"));
            e.head.setAttribute("d", `M${x2} ${y2}l-9 -5v10z`);
          }
        }
        zoom(z);
      });
    };

    // ---- 触る。図の画面から、その state のまま始める
    let live = null;
    const play = (model, node) => {
      const { F, choices, condition } = model;
      // ここまでの道と、この先で最初に書いた続き
      const path = [];
      for (let n = node; n; n = n.parent) path.unshift(n);
      for (let n = node.children[0]; n; n = n.children[0]) path.push(n);
      const to = (n, { query } = condition) => `#${placeOf(model, n)}${query}`;
      const where = el("span", { className: "where" });
      const heading = el("span", { className: "heading" });
      const picks = el("div", { className: "picks" });
      const bar = el("div", { className: "bar" });
      // いま見えている手順と、その前後へ動く帯
      const steer = (n) => {
        const i = path.indexOf(n);
        const [back, next] = [path[i - 1], path[i + 1]];
        where.textContent = `${i + 1} / ${path.length}`;
        heading.textContent = n.as;
        bar.replaceChildren(
          tool("up", "流れに戻る", homeOf(model)),
          tool("back", back ? `前へ: ${back.as}` : "前の手順はない", back && to(back)), where,
          tool("next", next ? `次へ: ${next.as}` : "次の手順はない", next && to(next)),
          tool("again", "やり直す", () => play(model, node)));
        picks.replaceChildren(...choices.map((c) => el("fieldset", { className: "options" }, ...Object.keys(c.options).map((o) => optionOf(c, o, condition, "play", () => { location.hash = to(n, condition.next(c.id, o)); })))));
      };
      steer(node);

      const screen = device(model.id, condition);
      const fit = el("div", { className: "fit" }, screen);
      const side = el("div", { className: "notes" });
      const pane = { screen, fit, condition, model };
      const begin = () => give(screen, pane.model.nodes.get(node.id).state);
      pane.turn = async (next) => {
        const begins = next.begins !== pane.condition.begins;
        Object.assign(pane, { model: await make(model.id, next), condition: next });
        banner();
        dress(screen, next);
        fitAll();
        begins ? begin() : drawn();
      };
      // いま見えているのが流れのどの画面か。流れに無い姿なら、始めた画面として扱う
      const here = () => path.find((n) => same(pane.model.nodes.get(n.id)?.state, take(screen)));
      Object.assign(pane, {
        get place() { return placeOf(model, here() ?? node); },
        query: () => queryOf(model, here() ?? node, pane.condition),
        head: el("figcaption", {}, heading, switchOf(pane)),
      });
      const drawn = async () => {
        await settle(screen);
        if (live !== pane) return;
        const n = here();
        if (n) steer(n);
        explain();
      };
      // 触っている間も、いま見えている要素の要件と説明を横に出す
      const explain = () => {
        pins();
        if (innerWidth <= 760) return;
        side.replaceChildren();
        callouts(side, notesOn(F, screen));
      };

      live = pane;
      $("player").replaceChildren(bar, el("div", { className: "stage" }, el("figure", {}, pane.head, el("div", { className: "hold" }, side, fit, choices.length > 0 && picks))));
      $("map").hidden = true;
      $("player").hidden = false;
      document.body.classList.add("playing");
      fitAll();
      begin();
      settle(screen).then(() => {
        if (live !== pane) return;
        screen.shadowRoot.addEventListener("transitionend", explain);
        screen.addController({ hostUpdated: drawn });
        requestAnimationFrame(() => { wake(screen); drawn(); });
      });
    };
    // 狭い画面では実機として全面に出し、広い画面では実寸を上限に収める
    const fitAll = () => {
      if (!live) return;
      const { screen, fit, head, condition: { W, H, picked } } = live;
      const stage = $("player").querySelector(".stage");
      const narrow = innerWidth <= 760;
      const full = narrow && W <= 600 && picked.every((p) => p.usual || !p.size);
      stage.classList.toggle("full", full);
      const box = stage.getBoundingClientRect();
      const caption = head.offsetHeight;
      const beside = [...fit.parentNode.children].filter((n) => n !== fit);
      const around = beside.reduce((sum, n) => sum + n.offsetWidth, 0);
      const above = beside.reduce((sum, n) => sum + n.offsetHeight, 0);
      const [w, h] = full ? [box.width, box.height - caption - above] : [W, H];
      const scale = full ? 1 : Math.min(1, (box.width - 48 - (narrow ? 0 : around)) / W, (box.height - caption - 40 - (narrow ? above : $("modes").hidden ? 0 : 84)) / H);
      screen.style.cssText = `width:${w}px;height:${h}px;transform:scale(${scale})`;
      fit.style.cssText = `width:${w * scale}px;height:${h * scale}px`;
      head.style.width = `${w * scale}px`;
      pins();
    };

    // ---- コメント。claude.ai の Comment を、押した要素の名前で受け取り、その要素の所にピンを出す
    // 名前は「<機能>/<画面>?<案>&<条件> <要素の selector>」か「<機能> <文書の塊か項目>」
    let comments = null;
    let threads = [];
    let composing = null;
    const screens = () => (live ? [live] : $("map").hidden ? [] : nodes);
    // 案の付いた宛先は、その案を選んでいる時だけ出す
    const standing = (path, query) => screens().find((s) => s.place === path && Object.entries(s.condition.set).every(([id, o]) => [null, o].includes(new URLSearchParams(query).get(id))));
    const find = (anchor) => {
      const [place, ...rest] = anchor.split(" ");
      const name = rest.join(" ");
      const [path, query] = place.split("?");
      if (!path.includes("/")) return path !== current?.model.id ? null :  [...$("side").querySelectorAll("[data-spot]")].find((n) => n.dataset.spot === name);
      const at = standing(path, query);
      if (!at) return null;
      let hit = null;
      try { hit = at.screen.shadowRoot.querySelector(name); } catch { /* 昔の版の名前 */ }
      return hit && seen(hit) ? hit : at.screen;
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
    const CONTROLS = "#fold, #folder, #files, #tools, #modes, #switcher, .bar";
    const hitAt = (e) => {
      const side = e.target.closest?.("[data-spot]");
      if (side) return { node: side, anchor: `${current.model.id} ${side.dataset.spot}` };
      for (const s of screens()) {
        const box = s.screen.getBoundingClientRect();
        if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) continue;
        if (e.target.closest?.(`#side, ${CONTROLS}`)) return null;
        const node = s.screen.shadowRoot.elementFromPoint(e.clientX, e.clientY);
        const inside = s.screen.shadowRoot.contains(node) ? node : s.screen;
        return { node: inside, anchor: `${s.place}${s.query()} ${nameOf(inside, s.screen)}` };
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
    // 下の帯からも、claude.ai の側からも、コメントを始められる
    const turnTo = (on) => {
      if (on === commenting()) return;
      comment(on);
      if (!on) comments.exitMode();
    };
    const [point, talk] = [tool("cursor", "選ぶ・触る", () => turnTo(false)), tool("comment", "コメントする要素を選ぶ", () => turnTo(!commenting()))];
    $("modes").append(point, talk);
    const comment = (on) => {
      document.body.classList.toggle("commenting", on);
      point.setAttribute("aria-pressed", String(!on));
      talk.setAttribute("aria-pressed", String(on));
      for (const node of nodes) node.screen.inert = !on;
      if (!on) aim(null);
    };
    addEventListener("keydown", (e) => { if (e.key === "Escape") turnTo(false); });
    addEventListener("pointermove", (e) => { if (commenting()) aim(hitAt(e)?.node ?? null); });
    for (const kind of ["pointerdown", "click"]) addEventListener(kind, (e) => {
      if (!commenting() || e.target.closest?.(CONTROLS)) return;
      const hit = hitAt(e);
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      if (kind === "pointerdown") return;
      const long = new TextEncoder().encode(hit.anchor).length > 256;
      const anchor = long ? `${hit.anchor.split(" ")[0]} :host` : hit.anchor;
      composing = anchor;
      comments.compose(anchor, { x: e.pageX, y: e.pageY }).then(({ opened }) => { if (!opened) composing = null; }, () => { composing = null; });
    }, true);
    document.addEventListener("scroll", () => pins(), { capture: true, passive: true });
    window.claude?.use("comments").then(async (shell) => {
      if (!shell) return;
      comments = await shell.customAnchors({
        mode: (on) => {
          comment(on);
          if (!on) threads = [];
        },
        threads: (all) => { threads = all; pins(); },
        reveal: (id) => {
          const anchor = threads.find((t) => t.id === id)?.anchor ?? "";
          const [place] = anchor.split(" ");
          const [path, query = ""] = place.split("?");
          const owner = path.split("/")[0];
          if (!models.has(owner)) return;
          const wanted = conditionOf(query, owner);
          const show = async () => {
            const at = standing(path, query);
            if (at && at.condition.looks !== wanted.looks) {
              await at.turn(conditionOf([at.condition.chosen, wanted.looks].filter(Boolean).join("&"), owner));
              at.relabel();
            }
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
          location.hash = `#${owner}${wanted.chosen && `?${wanted.chosen}`}`;
          setTimeout(show, 400);
        },
        composing: (open) => { if (!open) composing = null; aim(null); pins(); },
      });
      comment(commenting());
      $("modes").hidden = false;
      fitAll();
      pins();
    }).catch(() => {});

    // ---- #<機能>/<画面>?<案>&<条件>
    let current = null;
    let asked = 0;
    const route = async () => {
      const mine = (asked += 1);
      const [path, query = ""] = decodeURIComponent(location.hash.slice(1)).split("?");
      if (!models.size) return;
      const [asks, ...rest] = path.split("/");
      const file = path.startsWith("/") && Object.hasOwn(FILES, path.slice(1)) && path.slice(1);
      const id = models.has(asks) ? asks : [...models.keys()][0];
      // ファイルを開いている間も、後ろの図とパネルはそのままにする
      const model = (file && current?.model) || await make(id, conditionOf(query, id));
      await splitsOf(model);
      banner();
      if (mine !== asked) return;
      // その案に無い画面なら、手前の画面から始める
      const node = asks === id && rest.length > 0 && model.at(rest.join("/"));
      if (current?.model !== model) {
        const moved = current?.model.id !== id;
        current = { model };
        document.title = `${model.F.title} | ${APP.title}`;
        // 一覧を開いている間は一覧のまま。要件を開いている間は、図のページの要件にする
        if (listing || asks !== id) list(model);
        else if (moved) spec(model);
        drawMap(model);
        if (moved) $("view").scrollTo(0, 0);
      }
      if (doc?.id === id) spec(model, Math.max(0, model.F.docs.findIndex((d) => d.name === doc.name)));
      files(file || (doc ? `screens/${id}/${doc.name}` : `screens/${id}/`));
      doc = null;
      $("file").hidden = !file;
      if (node) { document.body.classList.remove("reading"); return play(model, node); }
      live = null;
      document.body.classList.remove("playing");
      document.body.classList.toggle("reading", Boolean(file));
      $("player").hidden = true;
      $("map").hidden = Boolean(file);
      if (file) showFile(file);
      else redraw();
    };
    addEventListener("hashchange", route);
    addEventListener("resize", () => { fitAll(); redraw(); });
    await route();

    // ---- 前の画面に state を渡し、書いてある操作をして、次の画面に書いた state と比べる
    const act = (screen, { click, type, text, wait }) => {
      const root = screen.shadowRoot;
      if (wait) {
        const due = [...root.querySelectorAll("*")].filter((n) => seen(n) && waits.get(n)?.ms === wait);
        if (!due.length) throw new Error(`${wait} ミリ秒を待っている要素がありません（\${after(${wait}, …)}）`);
        return due.forEach((n) => waits.get(n).run());
      }
      const target = root.querySelector(click ?? type);
      if (!target) throw new Error(`${click ?? type} の要素がありません`);
      if (!seen(target)) throw new Error(`${click ?? type} が見えていません`);
      target.scrollIntoView({ block: "center", inline: "center" });
      const box = target.getBoundingClientRect();
      const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
      let hit = root.elementFromPoint(x, y);
      if (!target.contains(hit)) throw new Error(hit && root.contains(hit) ? `${click ?? type} の上に ${nameOf(hit, screen)} が重なっていて押せません` : `${click ?? type} が画面の外にあって押せません`);
      if (type) {
        target.value = text;
        return target.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
      }
      for (let inner = hit.shadowRoot?.elementFromPoint(x, y); inner && inner !== hit && hit.shadowRoot.contains(inner); inner = hit.shadowRoot?.elementFromPoint(x, y)) hit = inner;
      hit.click();
    };
    const rehearse = async (model) => {
      const { condition } = model;
      const say = (v) => JSON.stringify(v) ?? "無し";
      for (const x of model.nodes.values()) {
        if (!x.parent || !ACTIONS.some((name) => name in x.step)) continue;
        const start = x.parent.state;
        const where = `screens/${model.id}: 「${x.id}」${condition.query && `（${condition.query.slice(1)}）`}`;
        const screen = device(model.id, condition);
        const holder = document.body.appendChild(el("div", { className: "rehearsal" }, screen));
        holder.style.scale = Math.min(1, innerWidth / condition.W, innerHeight / condition.H);
        // 操作の中で起きた誤りは、投げられずに window に届く
        const thrown = [];
        const caught = (e) => { e.preventDefault(); thrown.push(e.message.replace(/^Uncaught (Error: )?/, "")); };
        addEventListener("error", caught);
        try {
          give(screen, start);
          await settle(screen);
          act(screen, x.step);
          await settle(screen);
          if (thrown.length) throw new Error(thrown[0]);
          // 文字の長さのように state を替えた姿では、打った文字までは替わらないので、押せるかだけを見る
          if (condition.begins !== usual.begins) continue;
          const now = take(screen);
          const wrong = [...new Set([...Object.keys(x.state), ...Object.keys(now)])].filter((key) => !same(x.state[key], now[key]));
          if (wrong.length) problems.push(`${where}に書いた state と、操作した結果が違います: ${wrong.map((key) => `${key} は、書いたのが ${say(x.state[key])}、結果が ${say(now[key])}`).join("、")}`);
          else if (lookOf(screen) !== x.look) problems.push(`${where}は、state は合っているのに画面が変わっていません。this.done = [...this.done, id] のように、新しい値を代入してください`);
        } catch (error) {
          problems.push(`${where}の操作ができません: ${error.message}`);
        } finally {
          removeEventListener("error", caught);
          holder.remove();
        }
      }
    };

    // ---- scripts/prototype.mjs が使う口
    return {
      // 全部の画面で書いてある操作を本当に行い、書いてある state になるかを見る。案と条件も1つずつ替える
      check: async () => {
        const looks = ["", ...axes.flatMap(({ id, options }) => Object.keys(options).slice(1).map((key) => `${id}=${key}`))];
        for (const model of models.values()) for (const { chosen } of [model.condition, ...others(model).map((o) => o.condition)]) for (const look of looks)
          await rehearse(await make(model.id, conditionOf([chosen, look].filter(Boolean).join("&"), model.id)));
        return [...new Set(problems)];
      },
      tree: async () => ({
        title: APP.title,
        conditions: Object.fromEntries(axes.map(({ id, options }) => [id, Object.keys(options)])),
        prototypes: await Promise.all([...models.values()].map(async (model) => ({
          id: model.id,
          title: model.F.title,
          items: model.F.items,
          choices: Object.fromEntries(model.choices.map((c) => [c.id, c.options])),
          agreed: model.F.agreed ?? {},
          screens: await (async () => {
            const all = [model, ...await Promise.all(others(model).map((o) => make(model.id, o.condition)))];
            return [...model.looks].flatMap(([name, look]) => all.filter((m) => m === model || m.looks.get(name) !== look).flatMap((m) => [...m.nodes.values()].filter((n) => n.name === name)
              .map((n) => ({ ref: `${placeOf(m, n)}${m.condition.query}`, as: n.as, from: n.parent?.id, meets: [...new Set(n.meets)], proves: n.proves }))));
          })(),
        }))),
      }),
      // 決まった案だけの、実装と評価に要ること
      brief: async (id) => {
        const model = models.get(id);
        if (!model) throw new Error(`screens/${id} はありません`);
        const { F, choices } = model;
        const open = choices.filter((c) => !Object.hasOwn(c.options, F.agreed?.[c.id] ?? ""));
        if (open.length) throw new Error(`案が決まっていません。flow.js に agreed: { ${open.map((c) => `${c.id}: "${c.pick}"`).join(", ")} } のように、決まった案を書いてください`);
        const nodes = [...model.nodes.values()];
        const did = ({ step, parent }) => `${parent.id} ${step.click ? `で ${step.click} を押す` : step.type ? `で ${step.type} に「${step.text}」と打つ` : step.wait ? `で ${step.wait / 1000}秒待つ` : "の後に、外から起きる"}`;
        const rules = new Map();
        for (const [text, name] of nodes.flatMap((n) => n.docs)) rules.set(text, new Set([...rules.get(text) ?? [], ...name ? [name] : []]));
        return {
          title: F.title,
          choices: choices.map((c) => `${c.options[c.pick]}（見送り: ${Object.entries(c.options).filter(([o]) => o !== c.pick).map(([, title]) => title).join("、")}）`),
          items: Object.entries(F.items).map(([item, text]) => {
            const done = nodes.find((n) => n.proves.includes(item));
            const shown = nodes.find((n) => n.meets.includes(item));
            return `${item}: ${text} → ${done ? `${did(done)} → ${done.id}` : shown ? `${shown.id} で見える` : "この案では満たさない"}`;
          }),
          rules: [...rules].map(([text, [name, ...more]]) => [name, more.length > 0 && "など", name && ": ", text].filter(Boolean).join("")),
          flow: nodes.map((n) => {
            const before = n.parent?.lines ?? [];
            const head = `${n.id}: ${n.as}${n.step.doc ? `。${n.step.doc}` : ""}${n.parent ? `（${did(n)}）` : ""}`;
            return [head, ...n.parent ? [...before.filter((l) => !n.lines.includes(l)).map((l) => `- ${l}`), ...n.lines.filter((l) => !before.includes(l)).map((l) => `+ ${l}`)] : n.lines].join("\n  ");
          }),
        };
      },
      // ref の画面だけ、または流れの図だけにして、撮る範囲を返す
      show: async (ref = "", query = "") => {
        const [place, ...rest] = ref.split(" ");
        const [path, own] = place.split("?");
        const [id, ...inside] = path.split("/");
        const condition = conditionOf([own, query].filter(Boolean).join("&"), id);
        if (id && !models.has(id)) throw new Error(`screens/${id} はありません`);
        document.body.classList.add("bare");
        if (!inside.length) {
          if (!id) throw new Error("撮る画面の ref がありません");
          location.hash = `#${id}${condition.query}`;
          await route();
          while (!noted) await new Promise(requestAnimationFrame);
          const { offsetWidth: width, offsetHeight: height } = $("map").querySelector(".canvas");
          return { x: 0, y: 0, width, height };
        }
        const model = await make(id, condition);
        const x = model.nodes.get(inside.join("/"));
        if (!x) throw new Error(`「${path}」という画面はありません`);
        const screen = device(id, condition);
        document.body.replaceChildren(screen);
        give(screen, x.state);
        await settle(screen);
        await document.fonts.ready;
        const target = rest.length ? screen.shadowRoot.querySelector(rest.join(" ")) : screen;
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
