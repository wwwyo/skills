// CLI がブラウザの中で呼ぶ口
import { elementOf } from "./look.ts";
import { problems, settle } from "./author.ts";
import type { ProtoApp } from "./app.ts";
import { check } from "./rehearse.ts";
import { device, give, type Studio } from "./studio.ts";

export type Kit = ReturnType<typeof createKit>;
export const createKit = (studio: Studio, app: ProtoApp) => {
  const { axes, models, make, conditionOf } = studio;
  const nextFrame = () => new Promise(requestAnimationFrame);
  return {
    check: () => check(studio),
    problems: () => [...new Set(problems)],
    /** ref の機能を見る条件と案の、選べる名前 */
    contexts: (ref: string): Record<string, string[]> => Object.fromEntries([...axes, ...models.get(ref.split(/[/? ]/)[0] ?? "")?.choices ?? []].map(({ id, options }) => [id, Object.keys(options)])),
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
