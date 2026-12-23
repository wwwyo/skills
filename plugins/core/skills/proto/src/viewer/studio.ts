// flow.js の nodes を、選んだ案と条件の画面にする
import { LitElement } from "lit";
import { features, problems, settle, still } from "./author.ts";
import { PRESSABLE, itemsOf, linesOf, lookOf, seen } from "./look.ts";
import type { AppConfig, Choice, Condition, ConditionOption, Feature, Look, Model, Node, Screen, State, Step, Told, View } from "./types.ts";

export const ACTIONS = ["click", "type", "wait"] as const;
export const acts = (step: Step) => ACTIONS.some((name) => name in step);
const KNOWN = ["from", "flow", "as", "doc", "state", "text", ...ACTIONS];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
export const same = (a: unknown, b: unknown): boolean => a === b || (isObject(a) && isObject(b) && Array.isArray(a) === Array.isArray(b)
  && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((name) => Object.hasOwn(b, name) && same(a[name], b[name])));

/** 決まった案（agreed）があればそれを、無ければ先頭の案をふだんの姿にする */
export const choicesOf = (F?: Feature): Choice[] => Object.entries(F?.choices ?? {}).map(([id, options]) => {
  const agreed = F?.agreed?.[id];
  return { id, options, pick: agreed !== undefined && Object.hasOwn(options, agreed) ? agreed : Object.keys(options)[0] ?? "" };
});
const operated = (F: Feature) => [...new Set(Object.values(F.nodes).flatMap((told) => [told, ...Object.values(told).flat()])
  .map((step) => (isObject(step) ? (step as Step).click ?? (step as Step).type : undefined)).filter((s) => typeof s === "string"))];

const definedScreen = (id: string) => customElements.get(`screen-${id}`);
const propertiesOf = (screen: Screen) => (screen.constructor as typeof LitElement).elementProperties;
export const give = (screen: Screen, state: State) => Object.assign(screen, structuredClone(state));
export const take = (screen: Screen): State => Object.fromEntries([...propertiesOf(screen).keys()].filter((key) => typeof key === "string").filter((key) => screen[key] !== undefined).map((key) => [key, screen[key]]));

export const dress = (host: HTMLElement, { picked, W, H }: Condition) => {
  for (const { id, key } of picked) host.dataset[id] = key;
  host.style.cssText = `width:${W}px;height:${H}px`;
};
/** 1画面。screen.js が <screen-<id>> として定義したもの */
export const device = (id: string, condition: Condition) => {
  const screen = document.createElement(`screen-${id}`) as unknown as Screen;
  screen.classList.add("device");
  still(screen);
  dress(screen, condition);
  return screen;
};

/** 1つの案に続けて書いた画面。一覧では、案の下にまとまる */
const insideOf = (n: Node): Node[] => [n, ...n.children.filter((x) => x.name === n.name).flatMap(insideOf)];
/** 続きの画面を、図で上から置く順に。押す所が上にある物が上。操作の無い続きは線を出す高さを選べるので、先に書いた物なら一番上、ほかは一番下。
    案の画面が何枚か続く時は、図で上の段に並ぶ、後の画面の続きから */
export const nextOf = (inside: Node[]) => inside.toReversed().flatMap((from) => {
  const height = (x: Node) => from.heights[x.step.click ?? x.step.type ?? ""] ?? (x === from.children[0] ? -Infinity : Infinity);
  return from.children.filter((x) => !inside.includes(x)).map((x) => ({ x, y: height(x) })).sort((a, b) => (a.y === b.y ? 0 : a.y - b.y)).map(({ x }) => x);
});
/** 案で違う画面なら、案ごとの画面。選んでいない案の物も入る */
export const stackOf = (model: Model, n: Node) => (n.id === n.name ? model.stacks.get(n.name) ?? [] : [])
  .map(({ c, o, model: own }) => ({ c, o, own, frames: [...own.nodes.values()].filter((x) => x.name === n.name) })).filter(({ frames }) => frames.length);
/** 流れの画面を、図に並ぶ順に。同じ案に続く物は、まとめて出す */
function* lineOf(n: Node): Generator<Node[]> {
  const inside = insideOf(n);
  yield inside;
  for (const next of nextOf(inside)) yield* lineOf(next);
}
/** 一覧の1行。案で分かれる所は、案ごとの画面を options に持つ */
export interface Row { key: string; no: string; as: string; options?: { o: string; title: string; condition: Condition; rows: Row[] }[] }
export const flat = (rows: Row[]): Row[] => rows.flatMap((row) => row.options?.flatMap(({ rows }) => rows) ?? [row]);

type Bare = Omit<Model, "condition" | "splits" | "stacks">;
const build = async (id: string, F: Feature, look: (state: State) => Promise<Look>, { set, chosen }: Condition): Promise<Bare> => {
  const about = chosen && ` (${chosen})`;
  const report = (text: string) => problems.push(`screens/${id}: ${text}`);
  const choices = choicesOf(F);
  const cases = choices.flatMap((c) => Object.keys(c.options).map((o) => `${c.id}=${o}` as const));

  // 案ごとの違い（"undo=B": {…}）を重ねる。画面が何枚か続く案は配列で書き、2枚目からはその案だけの画面になる。
  // null なら、その案にこの画面は無い
  const stepsOf = (told: Told) => choices.reduce<Step[]>((steps, c) => {
    const own = told[`${c.id}=${set[c.id]}`];
    const [base, ...rest] = steps;
    if (own === null || !base) return [];
    if (!own) return steps;
    const [first = {}, ...more] = [own].flat();
    const kept = acts(first) ? Object.fromEntries(Object.entries(base).filter(([name]) => !(ACTIONS as readonly string[]).includes(name))) : base;
    return [{ ...kept, ...first, state: { ...base.state, ...first.state } }, ...rest, ...more];
  }, [told]);

  const nodes: Model["nodes"] = new Map();
  const flows: Model["flows"] = [];
  // その名前の最後の画面。この案に無い名前なら、手前の画面
  const ends = new Map<string, Node | undefined>();
  const at = (from: string) => nodes.get(from.replace(/\/1$/, "")) ?? ends.get(from.split("/")[0] ?? "");
  for (const [name, told] of Object.entries(F.nodes)) {
    if (!/^[a-z][\w-]*$/.test(name)) report(`screen name "${name}" must start with a lowercase letter and use letters and digits`);
    for (const key of [told, ...cases.flatMap((c) => told[c])].flatMap((part) => Object.keys(part ?? {}))) if (![...KNOWN, ...cases].includes(key)) report(`"${name}": ${key} is not allowed (use ${[...KNOWN, ...cases].join(", ")})`);
    const steps = stepsOf(told);
    const from = steps[0]?.from ?? told.from;
    if (from && !ends.has(from.split("/")[0] ?? "")) { report(`"${name}": from "${from}" is not an earlier screen`); continue; }
    // 「struck」は枠の最後の画面、「struck/1」はその1枚目
    let parent = from ? (from.includes("/") ? at(from) : ends.get(from)) : undefined;
    ends.set(name, parent);
    for (const [i, step] of steps.entries()) {
      const nodeId = i ? `${name}/${i + 1}` : name;
      if (!step.as) report(`"${nodeId}" has no heading (as)`);
      const raw: State = { ...(parent ? parent.raw : set), ...structuredClone(step.state ?? {}) };
      try {
        const state = structuredClone(raw);
        const seenAs = await look(state);
        const node: Node = { id: nodeId, no: 0, name, parent, children: [], raw, state, step, as: step.as ?? "", proves: parent?.targets[step.click ?? step.type ?? ""] ?? [], ...seenAs };
        if (parent) parent.children.push(node); else flows.push({ title: told.flow, first: node });
        nodes.set(nodeId, node);
        ends.set(name, (parent = node));
      } catch (error) {
        report(`could not draw "${nodeId}"${about}: ${error instanceof Error ? error.message : error}`);
        break;
      }
    }
  }

  const met = new Set([...nodes.values()].flatMap((n) => n.meets));
  if (!chosen) for (const [item, words] of Object.entries(F.items)) if (!met.has(item)) report(`no screen has an element for "${item}: ${words}" (data-meets="${item}")`);
  for (const m of met) if (!F.items[m]) report(`data-meets "${m}" is not an item in any .md`);
  const looks = new Map(Object.keys(F.nodes).map((name) => [name, [...nodes.values()].filter((n) => n.name === name).map((n) => n.look).join("\n")]));
  return { id, F, choices, nodes, flows, looks, at };
};

export type Studio = ReturnType<typeof createStudio>;
export const createStudio = (APP: AppConfig) => {
  // query で、条件と、機能ごとの案を選ぶ。先頭の選択肢がふだんの姿
  const sizes = Object.entries(APP.breakpoints ?? {});
  if (!sizes.length) { problems.push("proto.js: breakpoints is missing, like breakpoints: { sp: [390, 780] }"); sizes.push(["sp", [390, 780]]); }
  const breakpoint: Record<string, ConditionOption> = Object.fromEntries(sizes.map(([name, size]) => [name, { title: name, size }]));
  // 大きさが1つだけなら、選ぶ物が無いので並べない
  const axes = Object.entries<Record<string, ConditionOption>>({ ...APP.conditions, ...(sizes.length > 1 && { breakpoint }) }).map(([id, options]) => ({ id, options }));
  const conditionOf = (query = "", feature = ""): Condition => {
    const asked = new URLSearchParams(query);
    const picked = axes.map(({ id, options }) => {
      const usual = Object.keys(options)[0] ?? "";
      const name = asked.get(id) ?? "";
      const key = Object.hasOwn(options, name) ? name : usual;
      return { title: key, ...options[key], id, key, usual: key === usual };
    });
    const choices = choicesOf(features.get(feature));
    const [W, H] = picked.findLast((p) => p.size)?.size ?? sizes[0]?.[1] ?? [390, 780];
    const set = Object.fromEntries(choices.map(({ id, options, pick }) => { const o = asked.get(id) ?? ""; return [id, Object.hasOwn(options, o) ? o : pick]; }));
    const text = (pairs: string[][]) => pairs.map((pair) => pair.join("=")).join("&");
    const looks = picked.filter((p) => !p.usual).map((p) => [p.id, p.key]);
    const taken = choices.filter((c) => set[c.id] !== c.pick).map((c) => [c.id, set[c.id] ?? ""]);
    const whole = text([...taken, ...looks]);
    return {
      W, H, picked, set, looks: text(looks), chosen: text(taken),
      query: whole && `?${whole}`,
      next: (id, key) => conditionOf(text([[id, key], ...[...taken, ...looks].filter(([other]) => other !== id)]), feature),
    };
  };

  const chosenOf = (view: View, id: string) => {
    const keys = Object.keys(axes.find((axis) => axis.id === id)?.options ?? {});
    const kept = keys.filter((key) => view[id]?.includes(key));
    return kept.length ? kept : keys.slice(0, 1);
  };
  /** 選んだ条件の組み合わせを、並べる順に全部 */
  const combos = (view: View) => axes.reduce<string[][]>((all, { id }) => all.flatMap((pairs) => chosenOf(view, id).map((key) => [...pairs, `${id}=${key}`])), [[]]).map((pairs) => pairs.join("&"));
  /** 案はそのままで、条件だけを替える */
  const dressed = ({ chosen }: Condition, look: string, id: string) => conditionOf([chosen, look].filter(Boolean).join("&"), id);

  const looker = (F: Feature, condition: Condition) => async (state: State): Promise<Look> => {
    const screen = device(F.id, condition);
    const holder = document.createElement("div");
    holder.className = "probe";
    holder.append(screen);
    document.body.append(holder);
    const report = (text: string) => problems.push(`screens/${F.id}/screen.js: ${text}`);
    for (const key of Object.keys(state)) {
      if (!propertiesOf(screen).has(key)) report(`state "${key}" is not in static properties`);
      else if (Object.hasOwn(screen, key)) report(`do not initialize "${key}" in the class; its value comes from state in flow.js`);
    }
    try {
      give(screen, state);
      await settle(screen);
      const root = screen.shadowRoot;
      const marked = [...root.querySelectorAll("[data-meets]")].filter(seen);
      return {
        look: lookOf(screen), lines: linesOf(screen), meets: marked.flatMap(itemsOf),
        docs: [...root.querySelectorAll<HTMLElement>("[data-doc]")].filter(seen).map((n) => [n.dataset.doc ?? "", n.id && `#${n.id}`]),
        asks: marked.filter((n) => n.matches(PRESSABLE)).flatMap(itemsOf),
        // flow.js で操作する要素が指す要件
        targets: Object.fromEntries(operated(F).map((selector) => [selector, itemsOf(root.querySelector(selector))])),
        heights: Object.fromEntries(operated(F).flatMap((selector) => {
          const box = root.querySelector(selector)?.getBoundingClientRect();
          return box ? [[selector, (box.top + box.bottom) / 2 - screen.getBoundingClientRect().top]] : [];
        })),
      };
    } finally { holder.remove(); }
  };

  const made = new Map<string, Promise<Model>>();
  const make = (id: string, condition: Condition) => {
    const key = id + condition.query;
    const known = made.get(key);
    if (known) return known;
    const F = features.get(id);
    if (!F) throw new Error(`screens/${id} does not exist`);
    const making = build(id, F, looker(F, condition), condition).then((bare): Model => ({ ...bare, condition, splits: new Map(), stacks: new Map() }));
    made.set(key, making);
    return making;
  };
  /** 案で姿が変わる画面を見つけ、枠の中に積む案ごとの画面を用意する */
  const compare = async (model: Model) => {
    if (model.splits.size) return;
    const splits = new Map<string, Choice[]>([...model.looks.keys()].map((name) => [name, []]));
    for (const c of model.choices) for (const o of Object.keys(c.options)) {
      const { looks } = await make(model.id, model.condition.next(c.id, o));
      for (const [name, look] of model.looks) {
        const [other, split] = [looks.get(name), splits.get(name)];
        if (look && other && look !== other && split && !split.includes(c)) split.push(c);
      }
    }
    model.stacks = new Map(await Promise.all([...splits].map(async ([name, choices]) => [name, await Promise.all(choices.flatMap((c) => Object.keys(c.options).map(async (o) =>
      ({ c, o, model: await make(model.id, model.condition.next(c.id, o)) }))))] as const)));
    model.splits = splits;
    // 案で分かれる所は、何枚あっても1つと数えるので、案を替えても、ほかの画面の番号は変わらない
    for (const { flows } of new Set([model, ...[...model.stacks.values()].flat().map((one) => one.model)])) {
      let next = 1;
      for (const { title, first } of flows) {
        // 名前の無い流れは、一覧で続けて並ぶので、続きから数える
        if (title) next = 1;
        for (const inside of lineOf(first)) {
          const group = splits.get(inside[0]?.name ?? "")?.length ? next++ : undefined;
          inside.forEach((n, i) => Object.assign(n, group ? { no: i + 1, group } : { no: next++ }));
        }
      }
    }
  };
  /** 見出しの前に付ける番号。案で違う画面は A.1、ほかは 1. */
  const noOf = (model: Model, n: Node, set = model.condition.set) => {
    const group = groupOf(model, n, set);
    return group ? `${group.o}.${n.no}` : `${n.no}.`;
  };
  /** 案で違う画面なら、流れの何番目で分かれた、どの案か */
  const groupOf = (model: Model, n: Node, set = model.condition.set) => {
    const split = model.splits.get(n.name) ?? [];
    const c = split.find(({ id }) => set[id] !== model.condition.set[id]) ?? split[0];
    const o = c && set[c.id];
    const head = [...model.nodes.values()].find((x) => x.name === n.name) ?? n;
    return c && o ? { no: `${head.group}.`, as: head.as || head.id, o, title: c.options[o] ?? "" } : undefined;
  };
  /** 図と一覧で、同じ画面を指す名前。条件が違っても同じ */
  const keyOf = (model: Model, n: Node, condition = model.condition) => `${placeOf(model, n)}${queryOf(model, n, { ...condition, looks: "" })}`;
  /** 図に出ている画面の全部を、図に並ぶ順に。案で違う画面は、どの案の物も、案の下に並べる */
  function* rowsOf(model: Model, first: Node): Generator<Row> {
    const inside = insideOf(first);
    const stack = stackOf(model, first);
    if (stack.length) yield { key: keyOf(model, first), no: `${first.group}.`, as: first.as || first.id,
      options: stack.map(({ c, o, own, frames }) => ({ o, title: c.options[o] ?? "", condition: own.condition, rows: frames.map((n) => ({ key: keyOf(model, n, own.condition), no: `${n.no}.`, as: n.as || n.id })) })) };
    else for (const n of inside) yield { key: keyOf(model, n), no: noOf(model, n), as: n.as || n.id };
    for (const next of nextOf(inside)) yield* rowsOf(model, next);
  }
  /** 推しから、選ぶ所を1つだけ別の案に替えたもの */
  const others = (model: Model) => model.choices.flatMap((c) => Object.keys(c.options).filter((o) => o !== c.pick).map((o) => ({ c, o, condition: conditionOf(`${c.id}=${o}`, model.id) })));

  const models = new Map<string, Model>();
  /** 全部の機能を描き、書き間違いを problems に集める */
  const load = async () => {
    for (const [id, F] of features) {
      const drawable = definedScreen(id)?.prototype instanceof LitElement;
      if (!F.nodes) problems.push(`screens/${id}/flow.js failed to load, or flow({ title, nodes }) is missing`);
      if (!drawable) problems.push(`screens/${id}/screen.js failed to load, or customElements.define("screen-${id}", class extends LitElement {…}) is missing`);
      if (!F.nodes || !drawable) continue;
      if (!F.title) problems.push(`screens/${id}/flow.js: title is missing`);
      for (const [choice, o] of Object.entries(F.agreed ?? {})) if (!Object.hasOwn(F.choices?.[choice] ?? {}, o)) problems.push(`screens/${id}/flow.js: agreed ${choice}: "${o}" is not in choices`);
      const model = await make(id, conditionOf("", id));
      models.set(id, model);
      const rest = await Promise.all(others(model).map(async (one) => ({ ...one, model: await make(id, one.condition) })));
      for (const { c, o, model: other } of rest) if ([...model.looks].every(([name, look]) => look === other.looks.get(name))) problems.push(`screens/${id}: choice ${o} "${c.options[o]}" looks the same as ${c.pick} on every screen`);
      await compare(model);
      // 画面が有るか無いかだけの違いでは、案のタブを出す所が無い
      for (const c of model.choices) if (![...model.splits.values()].some((split) => split.includes(c)) && rest.some((one) => one.c === c && [...model.looks].some(([name, look]) => look !== one.model.looks.get(name)))) problems.push(`screens/${id}: choice "${c.id}" only adds or removes screens, so there is no step to pick it at. Write the added screens as an array at the step before`);
      // 押す要素に付けた要件は、押した先まで描いて初めて、確かめる手順になる
      const all = [model, ...rest.map((one) => one.model)].flatMap((m) => [...m.nodes.values()]);
      const proven = new Set(all.flatMap((n) => n.proves));
      for (const item of new Set(all.flatMap((n) => n.asks))) if (F.items[item] && !proven.has(item)) problems.push(`screens/${id}: "${item}" is on a pressable element, but nothing in flow.js presses it`);
    }
    if (!features.size) problems.push("No features in screens/ yet");
  };

  // コメントの宛先と render の ref。案で変わる画面には、選んでいる案も書く
  const placeOf = (model: Model, n: Node) => `${model.id}/${n.id}`;
  const queryOf = (model: Model, n: Node, { set, looks }: Condition) => {
    const pairs = [...(model.splits.get(n.name) ?? []).map((c) => `${c.id}=${set[c.id]}`), ...(looks ? [looks] : [])];
    return pairs.length ? `?${pairs.join("&")}` : "";
  };
  return { APP, axes, models, conditionOf, chosenOf, combos, dressed, make, compare, others, load, placeOf, queryOf, noOf, groupOf, keyOf, rowsOf };
};
