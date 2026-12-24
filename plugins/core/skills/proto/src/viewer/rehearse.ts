// 前の画面に state を渡し、書いてある操作をして、次の画面に書いた state と比べる
import { problems, settle, waits } from "./author.ts";
import { lookOf, nameOf, seen } from "./look.ts";
import { acts, device, give, same, take, type Studio } from "./studio.ts";
import type { Action, Model, Screen } from "./types.ts";

const act = (screen: Screen, { click, type, text = "", wait }: Action) => {
  const root = screen.shadowRoot;
  if (wait) {
    const due = [...root.querySelectorAll("*")].filter((n) => seen(n) && waits.get(n)?.ms === wait);
    if (!due.length) throw new Error(`nothing is waiting ${wait} ms (\${after(${wait}, …)})`);
    for (const n of due) waits.get(n)?.run();
    return;
  }
  const selector = click ?? type ?? "";
  const target = root.querySelector<HTMLElement>(selector);
  if (!target) throw new Error(`${selector} does not exist`);
  if (!seen(target)) throw new Error(`${selector} is not visible`);
  target.scrollIntoView({ block: "center", inline: "center" });
  const box = target.getBoundingClientRect();
  const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
  let hit = root.elementFromPoint(x, y);
  if (!hit || !target.contains(hit)) throw new Error(hit && root.contains(hit) ? `${selector} is covered by ${nameOf(hit, screen)}` : `${selector} is off screen`);
  if (type) {
    (target as HTMLInputElement).value = text;
    target.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
    return;
  }
  for (let inner = hit.shadowRoot?.elementFromPoint(x, y); inner && inner !== hit && hit.shadowRoot?.contains(inner); inner = hit.shadowRoot?.elementFromPoint(x, y)) hit = inner;
  // 絵（svg）には click() が無い
  if (hit instanceof HTMLElement) hit.click();
  else hit.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true }));
};

const rehearse = async (model: Model) => {
  const { condition } = model;
  const say = (v: unknown) => JSON.stringify(v) ?? "nothing";
  for (const x of model.nodes.values()) {
    if (!x.parent || !acts(x.step)) continue;
    const where = `screens/${model.id}: "${x.id}"${condition.query && ` (${condition.query.slice(1)})`}`;
    const screen = device(model.id, condition);
    const holder = document.createElement("div");
    holder.className = "rehearsal";
    holder.append(screen);
    document.body.append(holder);
    holder.style.scale = String(Math.min(1, innerWidth / condition.W, innerHeight / condition.H));
    // 操作の中で起きた誤りは、投げられずに window に届く
    const thrown: string[] = [];
    const caught = (e: ErrorEvent) => { e.preventDefault(); thrown.push(e.message.replace(/^Uncaught (Error: )?/, "")); };
    window.addEventListener("error", caught);
    try {
      give(screen, x.parent.state);
      await settle(screen);
      act(screen, x.step);
      await settle(screen);
      if (thrown[0]) throw new Error(thrown[0]);
      const now = take(screen);
      const wrong = [...new Set([...Object.keys(x.state), ...Object.keys(now)])].filter((key) => !same(x.state[key], now[key]));
      if (wrong.length) problems.push(`${where}: the state in flow.js differs from the result: ${wrong.map((key) => `${key} is ${say(x.state[key])} in flow.js but ${say(now[key])} in the result`).join("; ")}`);
      else if (lookOf(screen) !== x.look) problems.push(`${where}: the state matches but the screen did not change. Assign a new value, like this.done = [...this.done, id], and give a field its value with .value=\${…}`);
    } catch (error) {
      problems.push(`${where}: the action failed: ${error instanceof Error ? error.message : error}`);
    } finally {
      window.removeEventListener("error", caught);
      holder.remove();
    }
  }
};

/** 全部の画面で書いてある操作を本当に行い、書いてある state になるかを見る。案と条件も1つずつ替える */
export const check = async ({ axes, models, others, make, conditionOf, combos }: Studio) => {
  const looks = ["", ...axes.flatMap(({ id, options }) => Object.keys(options).slice(1).map((key) => `${id}=${key}`))];
  const everyLook = combos(Object.fromEntries(axes.map(({ id, options }) => [id, Object.keys(options)])));
  for (const model of models.values()) for (const { chosen } of [model.condition, ...others(model).map((o) => o.condition)]) {
    const seenIn = (some: string[]) => Promise.all(some.map((look) => make(model.id, conditionOf([chosen, look].filter(Boolean).join("&"), model.id))));
    const lostIn = (all: Model[], id: string, name: string) => all.every(({ nodes }) => nodes.get(id)?.lost.includes(name));
    const seenAs = await seenIn(looks);
    for (const one of seenAs) await rehearse(one);
    // 暗くて広い時だけ出る物にも説明を書けるように、条件をどう組み合わせても見えない時だけ知らせる
    const lost = [...seenAs[0]?.nodes.values() ?? []].flatMap(({ id, lost }) => lost.map((name) => ({ id, name }))).filter(({ id, name }) => lostIn(seenAs, id, name));
    const all = lost.length ? await seenIn(everyLook) : [];
    for (const { id, name } of lost) if (lostIn(all, id, name)) problems.push(`screens/${model.id}: "${id}"${chosen && ` (${chosen})`}: doc is about ${name}, which is not on this screen`);
  }
  return [...new Set(problems)];
};
