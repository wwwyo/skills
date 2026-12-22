// CLI がブラウザの中で呼ぶ口
import { elementOf } from "./look.ts";
import { problems, settle } from "./author.ts";
import type { ProtoApp } from "./app.ts";
import { check } from "./rehearse.ts";
import { flat, device, give, type Studio } from "./studio.ts";
import type { Model, Node } from "./types.ts";

export type Kit = ReturnType<typeof createKit>;
export const createKit = (studio: Studio, app: ProtoApp) => {
  const { APP, axes, models, others, make, conditionOf, placeOf } = studio;
  const flowOf = (m: Model, n: Node): string | undefined => (n.parent ? flowOf(m, n.parent) : m.flows.find(({ first }) => first === n)?.title);
  const nextFrame = () => new Promise(requestAnimationFrame);
  return {
    check: () => check(studio),
    problems: () => [...new Set(problems)],
    tree: async () => ({
      title: APP.title,
      conditions: Object.fromEntries(axes.map(({ id, options }) => [id, Object.keys(options)])),
      features: await Promise.all([...models.values()].map(async (model) => {
        const all = [model, ...await Promise.all(others(model).map((o) => make(model.id, o.condition)))];
        // 図と一覧に並ぶ順に出す
        const drawn = model.flows.flatMap(({ first }) => flat([...studio.rowsOf(model, first)])).map(({ key }) => key.split(/[/?]/)[1] ?? "");
        return {
          id: model.id,
          title: model.F.title,
          items: model.F.items,
          choices: Object.fromEntries(model.choices.map((c) => [c.id, c.options])),
          agreed: model.F.agreed ?? {},
          screens: [...new Set([...drawn, ...model.looks.keys()])].map((name) => ({ name, look: model.looks.get(name) })).flatMap(({ name, look }) => all.filter((m) => m === model || m.looks.get(name) !== look).flatMap((m) => [...m.nodes.values()].filter((n) => n.name === name)
            .map((n) => ({ ref: `${placeOf(m, n)}${m.condition.query}`, flow: flowOf(m, n), no: studio.noOf(model, n, m.condition.set), as: n.as, under: studio.groupOf(model, n, m.condition.set), from: n.parent?.id, meets: [...new Set(n.meets)], proves: n.proves })))),
        };
      })),
    }),
    /** 決まった案だけの、作るのと確かめるのに要ること */
    brief: (id: string) => {
      const model = models.get(id);
      if (!model) throw new Error(`screens/${id} does not exist`);
      const { F, choices } = model;
      const open = choices.filter((c) => !Object.hasOwn(c.options, F.agreed?.[c.id] ?? ""));
      if (open.length) throw new Error(`No agreed choice yet. Add agreed: { ${open.map((c) => `${c.id}: "${c.pick}"`).join(", ")} } to flow.js`);
      const nodes = [...model.nodes.values()];
      const did = ({ step, parent }: Node) => `${parent?.id}: ${step.click ? `press ${step.click}` : step.type ? `type "${step.text}" in ${step.type}` : step.wait ? `wait ${step.wait / 1000}s` : "happens from outside"}`;
      const rules = new Map<string, Set<string>>();
      for (const [text, name] of nodes.flatMap((n) => n.docs)) rules.set(text, new Set([...(rules.get(text) ?? []), ...(name ? [name] : [])]));
      return {
        title: F.title,
        choices: choices.map((c) => `${c.options[c.pick]} (not chosen: ${Object.entries(c.options).filter(([o]) => o !== c.pick).map(([, title]) => title).join(", ")})`),
        items: Object.entries(F.items).map(([item, text]) => {
          const done = nodes.find((n) => n.proves.includes(item));
          const shown = nodes.find((n) => n.meets.includes(item));
          return `${item}: ${text} → ${done ? `${did(done)} → ${done.id}` : shown ? `seen in ${shown.id}` : "not met by this choice"}`;
        }),
        rules: [...rules].map(([text, [name, ...more]]) => [name, more.length > 0 && " etc.", name && ": ", text].filter(Boolean).join("")),
        flow: nodes.map((n) => {
          const before = n.parent?.lines ?? [];
          const head = `${n.id}: ${n.as}${n.step.doc ? `. ${n.step.doc}` : ""}${n.parent ? ` (${did(n)})` : ""}`;
          return [head, ...(n.parent ? [...before.filter((l) => !n.lines.includes(l)).map((l) => `- ${l}`), ...n.lines.filter((l) => !before.includes(l)).map((l) => `+ ${l}`)] : n.lines)].join("\n  ");
        }),
      };
    },
    /** ref の画面だけ、または流れの図だけにして、撮る範囲を返す */
    show: async (ref = "", query = "") => {
      const [place = "", ...rest] = ref.split(" ");
      const [path = "", own] = place.split("?");
      const [id = "", ...inside] = path.split("/");
      if (!id) throw new Error("Missing ref");
      if (!models.has(id)) throw new Error(`screens/${id} does not exist`);
      const condition = conditionOf([own, query].filter(Boolean).join("&"), id);
      document.body.classList.add("bare");
      if (!inside.length) {
        history.replaceState(null, "", `#${id}${condition.query}`);
        await app.route();
        const size = await app.board.drawn();
        app.board.camera.set({ x: 0, y: 0, z: 1 });
        app.board.redraw();
        return { x: 0, y: 0, ...size };
      }
      const model = await make(id, condition);
      const node = model.nodes.get(inside.join("/"));
      if (!node) throw new Error(`No screen "${path}"`);
      const screen = device(id, condition);
      document.body.replaceChildren(screen);
      give(screen, node.state);
      await settle(screen);
      await document.fonts.ready;
      const target = rest.length ? elementOf(screen, rest.join(" ")) : screen;
      if (!target) throw new Error(`No element ${rest.join(" ")} in "${path}"`);
      const { x, y, width, height } = target.getBoundingClientRect();
      return { x, y, width, height };
    },
    /** 窓の大きさが変わった後の描き直しを待つ */
    settled: async () => { for (let i = 0; i < 4; i += 1) await nextFrame(); },
  };
};
