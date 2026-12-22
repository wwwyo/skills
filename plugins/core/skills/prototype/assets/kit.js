// prototype skill の土台。feature ごとに書き換えない。書くのは feature.js と app.css だけ。
{
  const F = window.FEATURE;
  const [W, H] = F.size;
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

  // ---- 状態を進める。俯瞰の画面も、触った時の画面も、同じ act から作る
  const never = () => {};
  const act = (state, name, arg, later = never) => {
    if (!F.act[name]) throw new Error(`act に「${name}」がありません`);
    const draft = structuredClone(state);
    return F.act[name](draft, arg, later) ?? draft;
  };
  const advance = (state, step) => {
    const next = { ...structuredClone(state), ...structuredClone(step.set ?? {}) };
    return step.do ? act(next, step.do, step.arg) : next;
  };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // ---- 1画面。アプリの CSS を外に漏らさないよう shadow root に描く
  const parse = (state) => {
    const t = document.createElement("template");
    t.innerHTML = put(F.view(state));
    return t.content;
  };
  const device = (state) => {
    const host = document.createElement("div");
    host.className = "device";
    host.style.cssText = `width:${W}px;height:${H}px`;
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>:host{display:block;position:relative;overflow:hidden;contain:layout paint;container-type:size;text-align:start}
      *{box-sizing:border-box}#app{height:100%}[data-next]{outline:3px solid #0b57d0;outline-offset:3px}</style>
      <link rel="stylesheet" href="app.css"><div id="app"></div>`;
    const app = root.getElementById("app");
    app.append(parse(state));
    return { host, app };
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

  // ---- flow から画面を全部作り、宣言どおりに辿れるかを確かめる
  const flows = [];
  const frameAt = (ref) => {
    const [id, n] = ref.split("/");
    const frame = flows.find((f) => f.id === id)?.frames[n - 1];
    if (!frame) throw new Error(`from の「${ref}」が、先に書いた flow にありません`);
    return frame;
  };
  const control = (dom, step) =>
    [...dom.querySelectorAll("[data-do]")].find((el) => el.dataset.do === step.do && (step.arg === undefined || el.dataset.arg === String(step.arg)));
  const hint = (dom, step) => {
    const el = step.do ? control(dom, step) : dom.querySelector(`[data-bind="${Object.keys(step.set)[0]}"]`);
    return el?.nodeName === "FORM" ? el.querySelector("[type=submit]") : el;
  };

  for (const flow of F.flows) {
    const frames = [];
    const report = (n, text) => {
      problems.push(`${flow.title} の ${n}: ${text}`);
      if (frames[n - 1]) frames[n - 1].broken = true;
    };
    flows.push({ ...flow, frames });
    try {
      frames.push(flow.from ? { ...frameAt(flow.from), as: "" } : { state: structuredClone(flow.start), as: "" });
      for (const step of flow.steps) {
        const last = frames.at(-1);
        // 入力してから押す手順は、入力した後の画面に押す所があるかを見る
        const before = { ...last.state, ...(step.set ?? {}) };
        if (step.do && !step.auto && !control(parse(before), step)) report(frames.length, `次の「${step.as.replace(/[「」]/g, "")}」に使う所が画面にありません（data-do="${step.do}"）`);
        last.next = step.auto ? undefined : step;
        frames.push({ state: advance(last.state, step), as: step.as });
      }
      frames.forEach((frame, i) => {
        for (const el of parse(frame.state).querySelectorAll("[data-do]"))
          if (!F.act[el.dataset.do]) report(i + 1, `押しても動かない所があります（data-do="${el.dataset.do}" が act に無い）`);
      });
    } catch (error) {
      report(frames.length, error.message);
    }
  }
  $("problems").hidden = !problems.length;
  $("problems").textContent = [...new Set(problems)].join("\n");

  // ---- 俯瞰
  const scale = (W > H ? 320 : 176) / W;
  const text = (tag, value, className = "") => Object.assign(document.createElement(tag), { textContent: value, className });
  const headed = (tag, title, note) => {
    const header = document.createElement("header");
    header.append(text(tag, title), text("p", note ?? ""));
    return header;
  };
  document.title = F.title;
  $("overview").append(headed("h1", F.title, F.note));
  for (const flow of flows) {
    const section = document.createElement("section");
    section.className = "flow";
    const row = document.createElement("ol");
    row.className = "row";
    flow.frames.forEach((frame, i) => {
      const { host, app } = device(frame.state);
      host.inert = true;
      if (frame.next) hint(app, frame.next)?.setAttribute("data-next", "");
      host.style.transform = `scale(${scale})`;
      const shot = document.createElement("a");
      shot.className = "shot";
      shot.href = `#${flow.id}-${i + 1}`;
      shot.setAttribute("aria-label", `${flow.title} の ${i + 1} から触る`);
      shot.style.cssText = `width:${W * scale}px;height:${H * scale}px`;
      shot.append(host);
      const step = document.createElement("li");
      step.className = frame.broken ? "step broken" : "step";
      step.style.width = shot.style.width;
      const origin = flow.from && i === 0 ? `「${flows.find((f) => f.id === flow.from.split("/")[0])?.title}」の ${flow.from.split("/")[1]} から` : i === 0 ? "最初" : "";
      step.append(text("div", frame.as || origin, "cause"), shot);
      row.append(step);
    });
    section.append(headed("h2", flow.title, flow.note), row);
    $("overview").append(section);
  }

  // ---- 触る画面
  let live = null;
  const stop = () => {
    live.timers.forEach(clearTimeout);
    live = null;
  };
  const play = (flow, n) => {
    if (live) stop();
    const player = $("player");
    player.replaceChildren();
    const bar = text("nav", "", "bar");
    const back = Object.assign(text("a", "俯瞰に戻る", "back"), { href: "#" });
    const again = text("button", "この画面からやり直す");
    again.onclick = () => play(flow, n);
    const chips = flow.frames.map((frame, i) => Object.assign(text("a", `${i + 1} ${frame.as || "最初"}`), { href: `#${flow.id}-${i + 1}` }));
    bar.append(back, again, ...chips);
    const stage = text("div", "", "stage");
    const fit = text("div", "", "fit");
    const { host, app } = device(flow.frames[n - 1].state);
    fit.append(host);
    stage.append(fit);
    player.append(bar, stage);

    const me = (live = { state: structuredClone(flow.frames[n - 1].state), timers: [] });
    const paint = () => {
      morph(app, parse(me.state));
      chips.forEach((chip, i) => (same(flow.frames[i].state, me.state) ? chip.setAttribute("aria-current", "step") : chip.removeAttribute("aria-current")));
    };
    const go = (name, arg) => {
      if (live !== me) return;
      const later = (ms, next, nextArg) => me.timers.push(setTimeout(() => go(next, nextArg), ms));
      me.state = act(me.state, name, arg, later);
      paint();
    };
    app.addEventListener("click", (e) => {
      const el = e.target.closest("[data-do]");
      if (el && el.nodeName !== "FORM") go(el.dataset.do, el.dataset.arg);
    });
    app.addEventListener("submit", (e) => {
      e.preventDefault();
      if (e.target.dataset.do) go(e.target.dataset.do, e.target.dataset.arg);
    });
    app.addEventListener("input", (e) => {
      const name = e.target.dataset.bind;
      if (!name) return;
      me.state = { ...me.state, [name]: e.target.type === "checkbox" ? e.target.checked : e.target.value };
      if (!e.isComposing) paint();
    });
    app.addEventListener("compositionend", paint);
    F.mount?.(app, { act: go, state: () => me.state });

    // 狭い画面では実機として全面に出し、広い画面では実寸を上限に収める
    me.fit = () => {
      const full = innerWidth <= 600 && W <= 600;
      stage.classList.toggle("full", full);
      const box = stage.getBoundingClientRect();
      const [w, h] = full ? [box.width, box.height] : [W, H];
      const k = full ? 1 : Math.min(1, (box.width - 32) / W, (box.height - 32) / H);
      host.style.cssText = `width:${w}px;height:${h}px;transform:scale(${k})`;
      fit.style.cssText = `width:${w * k}px;height:${h * k}px`;
    };
    $("overview").hidden = true;
    player.hidden = false;
    me.fit();
    paint();
    chips[n - 1].scrollIntoView({ inline: "center", block: "nearest" });
  };

  let scrolled = 0;
  const route = () => {
    const [, id, n] = /^#(.+)-(\d+)$/.exec(location.hash) ?? [];
    const flow = flows.find((f) => f.id === id);
    if (flow?.frames[n - 1]) {
      if (!$("overview").hidden) scrolled = scrollY;
      return play(flow, Number(n));
    }
    if (live) stop();
    $("player").hidden = true;
    $("overview").hidden = false;
    scrollTo(0, scrolled);
  };
  addEventListener("hashchange", route);
  addEventListener("resize", () => live?.fit());
  route();
}
