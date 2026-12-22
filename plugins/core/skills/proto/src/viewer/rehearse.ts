// 前の画面に state を渡し、書いてある操作をして、次の画面に書いた state と比べる
import { problems, settle, waits } from "./author.ts";
import { lookOf, nameOf, seen } from "./look.ts";
import { acts, device, give, same, take, type Studio } from "./studio.ts";
import type { Action, Model, Screen } from "./types.ts";

const act = (screen: Screen, { click, type, text = "", wait }: Action) => {
  const root = screen.shadowRoot;
  if (wait) {
    const due = [...root.querySelectorAll("*")].filter((n) => seen(n) && waits.get(n)?.ms === wait);
    if (!due.length) throw new Error(`${wait} ミリ秒を待っている要素がありません（\${after(${wait}, …)}）`);
    for (const n of due) waits.get(n)?.run();
    return;
  }
  const selector = click ?? type ?? "";
  const target = root.querySelector<HTMLElement>(selector);
  if (!target) throw new Error(`${selector} の要素がありません`);
  if (!seen(target)) throw new Error(`${selector} が見えていません`);
  target.scrollIntoView({ block: "center", inline: "center" });
  const box = target.getBoundingClientRect();
  const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
  let hit = root.elementFromPoint(x, y);
  if (!hit || !target.contains(hit)) throw new Error(hit && root.contains(hit) ? `${selector} の上に ${nameOf(hit, screen)} が重なっていて押せません` : `${selector} が画面の外にあって押せません`);
  if (type) {
    (target as HTMLInputElement).value = text;
    target.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
    return;
  }
  for (let inner = hit.shadowRoot?.elementFromPoint(x, y); inner && inner !== hit && hit.shadowRoot?.contains(inner); inner = hit.shadowRoot?.elementFromPoint(x, y)) hit = inner;
  (hit as HTMLElement).click();
};

const rehearse = async (model: Model, usual: string) => {
  const { condition } = model;
  const say = (v: unknown) => JSON.stringify(v) ?? "無し";
  for (const x of model.nodes.values()) {
    if (!x.parent || !acts(x.step)) continue;
    const where = `screens/${model.id}: 「${x.id}」${condition.query && `（${condition.query.slice(1)}）`}`;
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
      // 文字の長さのように state を替えた姿では、打った文字までは替わらないので、押せるかだけを見る
      if (condition.begins !== usual) continue;
      const now = take(screen);
      const wrong = [...new Set([...Object.keys(x.state), ...Object.keys(now)])].filter((key) => !same(x.state[key], now[key]));
      if (wrong.length) problems.push(`${where}に書いた state と、操作した結果が違います: ${wrong.map((key) => `${key} は、書いたのが ${say(x.state[key])}、結果が ${say(now[key])}`).join("、")}`);
      else if (lookOf(screen) !== x.look) problems.push(`${where}は、state は合っているのに画面が変わっていません。this.done = [...this.done, id] のように、新しい値を代入してください`);
    } catch (error) {
      problems.push(`${where}の操作ができません: ${error instanceof Error ? error.message : error}`);
    } finally {
      window.removeEventListener("error", caught);
      holder.remove();
    }
  }
};

/** 全部の画面で書いてある操作を本当に行い、書いてある state になるかを見る。案と条件も1つずつ替える */
export const check = async ({ axes, models, others, make, conditionOf }: Studio) => {
  const looks = ["", ...axes.flatMap(({ id, options }) => Object.keys(options).slice(1).map((key) => `${id}=${key}`))];
  const usual = conditionOf("").begins;
  for (const model of models.values()) for (const { chosen } of [model.condition, ...others(model).map((o) => o.condition)]) for (const look of looks)
    await rehearse(await make(model.id, conditionOf([chosen, look].filter(Boolean).join("&"), model.id)), usual);
  return [...new Set(problems)];
};
