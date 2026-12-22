// flow.js の nodes を、選んだ案と条件の画面にする
import { LitElement } from "lit";
import { features, problems, settle, still } from "./author.ts";
import { PRESSABLE, itemsOf, linesOf, lookOf, seen } from "./look.ts";
import type { AppConfig, Choice, Condition, Feature, Look, Model, Node, Screen, State, Step, Told } from "./types.ts";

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

type Bare = Omit<Model, "condition" | "splits" | "stacks">;
const build = async (id: string, F: Feature, look: (state: State) => Promise<Look>, { set, chosen, prepare }: Condition): Promise<Bare> => {
  const about = chosen && `（${chosen}）`;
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

  // 最初に書いた続きは同じ流れに並べ、2つ目からは枝分かれさせる
  const nodes: Model["nodes"] = new Map();
  const chains: Model["chains"] = [];
  // その名前の最後の画面。この案に無い名前なら、手前の画面
  const ends = new Map<string, Node | undefined>();
  const at = (from: string) => nodes.get(from.replace(/\/1$/, "")) ?? ends.get(from.split("/")[0] ?? "");
  for (const [name, told] of Object.entries(F.nodes)) {
    if (!/^[a-z][\w-]*$/.test(name)) report(`画面の名前「${name}」は、小文字の英字で始まる英数字にしてください`);
    for (const key of [told, ...cases.flatMap((c) => told[c])].flatMap((part) => Object.keys(part ?? {}))) if (![...KNOWN, ...cases].includes(key)) report(`「${name}」の ${key} は使えません（使えるのは ${[...KNOWN, ...cases].join("・")}）`);
    const steps = stepsOf(told);
    const from = steps[0]?.from ?? told.from;
    if (from && !ends.has(from.split("/")[0] ?? "")) { report(`「${name}」の from「${from}」が、先に書いた画面にありません`); continue; }
    // 「struck」は枠の最後の画面、「struck/1」はその1枚目
    let parent = from ? (from.includes("/") ? at(from) : ends.get(from)) : undefined;
    ends.set(name, parent);
    for (const [i, step] of steps.entries()) {
      const nodeId = i ? `${name}/${i + 1}` : name;
      if (!step.as) report(`「${nodeId}」に、見出し（as）がありません`);
      const raw: State = { ...(parent ? parent.raw : set), ...structuredClone(step.state ?? {}) };
      try {
        const state = prepare(structuredClone(raw));
        const seenAs = await look(state);
        const chain = parent?.children.length === 0 ? parent.chain : { title: told.flow, parent: parent?.chain, nodes: [] };
        if (!chain.nodes.length) chains.push(chain);
        const node: Node = { id: nodeId, name, parent, children: [], chain, raw, state, step, as: step.as ?? "", proves: parent?.targets[step.click ?? step.type ?? ""] ?? [], ...seenAs };
        chain.nodes.push(node);
        parent?.children.push(node);
        nodes.set(nodeId, node);
        ends.set(name, (parent = node));
      } catch (error) {
        report(`「${nodeId}」${about}を描けません: ${error instanceof Error ? error.message : error}`);
        break;
      }
    }
  }

  const met = new Set([...nodes.values()].flatMap((n) => n.meets));
  if (!chosen) for (const [item, words] of Object.entries(F.items)) if (!met.has(item)) report(`文書の「${item}: ${words}」を指す要素が、どの画面にもありません（data-meets="${item}"）`);
  for (const m of met) if (!F.items[m]) report(`data-meets の「${m}」が、どの .md の項目にもありません`);
  const looks = new Map(Object.keys(F.nodes).map((name) => [name, [...nodes.values()].filter((n) => n.name === name).map((n) => n.look).join("\n")]));
  return { id, F, choices, nodes, chains, looks, at };
};

export type Studio = ReturnType<typeof createStudio>;
export const createStudio = (APP: AppConfig) => {
  // query で、条件と、機能ごとの案を選ぶ。先頭の選択肢がふだんの姿
  const axes = Object.entries(APP.conditions ?? {}).map(([id, options]) => ({ id, options }));
  const conditionOf = (query = "", feature = ""): Condition => {
    const asked = new URLSearchParams(query);
    const picked = axes.map(({ id, options }) => {
      const usual = Object.keys(options)[0] ?? "";
      const name = asked.get(id) ?? "";
      const key = Object.hasOwn(options, name) ? name : usual;
      return { title: key, ...options[key], id, key, usual: key === usual };
    });
    const choices = choicesOf(features.get(feature));
    const [W, H] = picked.findLast((p) => p.size)?.size ?? APP.size;
    const set = Object.fromEntries(choices.map(({ id, options, pick }) => { const o = asked.get(id) ?? ""; return [id, Object.hasOwn(options, o) ? o : pick]; }));
    const text = (pairs: string[][]) => pairs.map((pair) => pair.join("=")).join("&");
    const looks = picked.filter((p) => !p.usual).map((p) => [p.id, p.key]);
    const taken = choices.filter((c) => set[c.id] !== c.pick).map((c) => [c.id, set[c.id] ?? ""]);
    const whole = text([...taken, ...looks]);
    return {
      W, H, picked, set, looks: text(looks), chosen: text(taken),
      query: whole && `?${whole}`,
      begins: picked.filter((p) => p.state).map((p) => `${p.id}=${p.key}`).join(),
      next: (id, key) => conditionOf(text([[id, key], ...[...taken, ...looks].filter(([other]) => other !== id)]), feature),
      prepare: (state) => picked.reduce((s, p) => p.state?.(s) ?? s, state),
    };
  };

  const looker = (F: Feature, condition: Condition) => async (state: State): Promise<Look> => {
    const screen = device(F.id, condition);
    const holder = document.createElement("div");
    holder.className = "probe";
    holder.append(screen);
    document.body.append(holder);
    const report = (text: string) => problems.push(`screens/${F.id}/screen.js: ${text}`);
    for (const key of Object.keys(state)) {
      if (!propertiesOf(screen).has(key)) report(`state の「${key}」が static properties にありません`);
      else if (Object.hasOwn(screen, key)) report(`「${key}」をクラスの中で初期化しないでください。値は flow.js の state から渡します`);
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
      };
    } finally { holder.remove(); }
  };

  const made = new Map<string, Promise<Model>>();
  const make = (id: string, condition: Condition) => {
    const key = id + condition.query;
    const known = made.get(key);
    if (known) return known;
    const F = features.get(id);
    if (!F) throw new Error(`screens/${id} はありません`);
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
  };
  /** 推しから、選ぶ所を1つだけ別の案に替えたもの */
  const others = (model: Model) => model.choices.flatMap((c) => Object.keys(c.options).filter((o) => o !== c.pick).map((o) => ({ c, o, condition: conditionOf(`${c.id}=${o}`, model.id) })));

  const models = new Map<string, Model>();
  /** 全部の機能を描き、書き間違いを problems に集める */
  const load = async () => {
    for (const [id, F] of features) {
      const drawable = definedScreen(id)?.prototype instanceof LitElement;
      if (!F.nodes) problems.push(`screens/${id}/flow.js を読めないか、flow({ title, nodes }) がありません`);
      if (!drawable) problems.push(`screens/${id}/screen.js を読めないか、customElements.define("screen-${id}", class extends LitElement {…}) がありません`);
      if (!F.nodes || !drawable) continue;
      if (!F.title) problems.push(`screens/${id}/flow.js: title がありません`);
      for (const [choice, o] of Object.entries(F.agreed ?? {})) if (!Object.hasOwn(F.choices?.[choice] ?? {}, o)) problems.push(`screens/${id}/flow.js: agreed の ${choice}: "${o}" が、choices にありません`);
      const model = await make(id, conditionOf("", id));
      models.set(id, model);
      const rest = await Promise.all(others(model).map(async (one) => ({ ...one, model: await make(id, one.condition) })));
      for (const { c, o, model: other } of rest) if ([...model.looks].every(([name, look]) => look === other.looks.get(name))) problems.push(`screens/${id}: 案${o}「${c.options[o]}」が、どの画面でも案${c.pick}と同じです`);
      // 押す要素に付けた要件は、押した先まで描いて初めて、確かめる手順になる
      const all = [model, ...rest.map((one) => one.model)].flatMap((m) => [...m.nodes.values()]);
      const proven = new Set(all.flatMap((n) => n.proves));
      for (const item of new Set(all.flatMap((n) => n.asks))) if (F.items[item] && !proven.has(item)) problems.push(`screens/${id}: 「${item}」は押す要素に付いていますが、flow.js のどこでも押していません`);
    }
    if (!features.size) problems.push("screens/ に機能がまだありません");
  };

  // コメントの宛先と render の ref。案で変わる画面には、選んでいる案も書く
  const placeOf = (model: Model, n: Node) => `${model.id}/${n.id}`;
  const queryOf = (model: Model, n: Node, { set, looks }: Condition) => {
    const pairs = [...(model.splits.get(n.name) ?? []).map((c) => `${c.id}=${set[c.id]}`), ...(looks ? [looks] : [])];
    return pairs.length ? `?${pairs.join("&")}` : "";
  };
  return { APP, axes, models, conditionOf, make, compare, others, load, placeOf, queryOf };
};
