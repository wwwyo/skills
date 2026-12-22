// 置き場のファイルから届く物と、それを画面にした物の形
import type { LitElement } from "lit";

export type State = Record<string, unknown>;

/** 前の画面でする操作。どれも無ければ、外から起きたこと */
export interface Action { click?: string; type?: string; text?: string; wait?: number }
export interface Step extends Action { from?: string; flow?: string; as?: string; doc?: string; state?: State }
/** flow.js の nodes の1つ。"undo=B" のような名前で、案ごとに違う所を重ねる */
export type Told = Step & { [overlay: `${string}=${string}`]: Step | Step[] | null };

export interface Doc { name: string; title: string; headed: boolean; body: string[] }
export interface Feature {
  id: string;
  items: Record<string, string>;
  docs: Doc[];
  title: string;
  choices?: Record<string, Record<string, string>>;
  agreed?: Record<string, string>;
  nodes: Record<string, Told>;
}
export interface Choice { id: string; options: Record<string, string>; pick: string }

export interface ConditionOption { title: string; size?: [number, number]; state?: (state: State) => State | void }
export interface AppConfig { title: string; size: [number, number]; conditions?: Record<string, Record<string, ConditionOption>> }

/** 画面1枚をどの姿で見るか。条件（明るさ・幅など）と、選んでいる案 */
export interface Condition {
  W: number;
  H: number;
  picked: ({ id: string; key: string; usual: boolean } & ConditionOption)[];
  set: Record<string, string>;
  /** ふだんと違う条件だけの query */
  looks: string;
  /** ふだんと違う案だけの query */
  chosen: string;
  query: string;
  /** state まで変わる条件。同じなら、触っている途中の state のまま見た目だけを替えられる */
  begins: string;
  next(id: string, key: string): Condition;
  prepare(state: State): State;
}

/** 描いてみて分かること */
export interface Look {
  look: string;
  lines: string[];
  meets: string[];
  docs: [text: string, name: string][];
  asks: string[];
  targets: Record<string, string[]>;
}
export interface Node extends Look {
  id: string;
  name: string;
  parent?: Node;
  children: Node[];
  chain: Chain;
  raw: State;
  state: State;
  step: Step;
  as: string;
  proves: string[];
}
export interface Chain { title?: string; parent?: Chain; nodes: Node[] }
export interface Model {
  id: string;
  F: Feature;
  condition: Condition;
  choices: Choice[];
  nodes: Map<string, Node>;
  chains: Chain[];
  /** 名前ごとの姿。案どうしを比べるのに使う */
  looks: Map<string, string>;
  at(from: string): Node | undefined;
  /** 画面の名前ごとに、姿を変える案 */
  splits: Map<string, Choice[]>;
  /** 画面の名前ごとに、枠の中へ縦に積む案の画面 */
  stacks: Map<string, { c: Choice; o: string; model: Model }[]>;
}
export type Screen = LitElement & Record<string, unknown> & { shadowRoot: ShadowRoot };

// ---- claude.ai の Artifact が渡す、コメントの口
export interface Point { x: number; y: number }
export interface Thread { id: string; anchor: string }
export interface Comments {
  placed(points: Record<string, Point | null>): void;
  compose(anchor: string, at: Point): Promise<{ opened: boolean }>;
  exitMode(): void;
}
export interface CommentsShell {
  customAnchors(on: {
    mode(on: boolean): void;
    threads(all: Thread[]): void;
    reveal(id: string): void;
    composing(open: boolean): void;
  }): Promise<Comments>;
}

declare global {
  interface Window {
    APP?: AppConfig;
    protoProblems?: string[];
    protoCss?: { tokens: string; shared: string };
    protoImages?: Record<string, string>;
    protoFiles?: Record<string, string | null>;
    protoDocs: (docs: Pick<Feature, "id" | "items" | "docs">) => void;
    protoKit: Promise<import("./kit.ts").Kit>;
    flow: (told: Partial<Feature>) => void;
    image: (name: string) => string;
    claude?: { use(name: "comments"): Promise<CommentsShell | null> };
  }
}
