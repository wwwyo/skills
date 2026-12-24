// 置き場のファイルから届く物と、それを画面にした物の形
import type { LitElement } from "lit";

export type State = Record<string, unknown>;

/** 前の画面でする操作。どれも無ければ、外から起きたこと */
export interface Action { click?: string; type?: string; text?: string; wait?: number }
/** 要素の名前ごとの説明。画面全体は ":host" */
export type Docs = Record<string, string>;
export interface Step extends Action { from?: string; flow?: string; as?: string; doc?: string | Docs; state?: State }
/** flow.js の nodes の1つ。"undo=B" のような名前で、案ごとに違う所を重ねる */
export type Told = Step & { [overlay: `${string}=${string}`]: Step | Step[] | null };

export interface Doc { name: string; title: string; headed: boolean; body: string[] }
export interface Feature {
  id: string;
  items: Record<string, string>;
  docs: Doc[];
  title: string;
  choices?: Record<string, Record<string, string>>;
  nodes: Record<string, Told>;
}
export interface Choice { id: string; options: Record<string, string>; pick: string }

export interface ConditionOption { title: string; size?: [number, number] }
export interface AppConfig { title: string; icon?: string; /** 画面の大きさ。先頭がふだん */ breakpoints?: Record<string, [width: number, height: number]>; conditions?: Record<string, Record<string, Pick<ConditionOption, "title">>> }

/** 図を見る条件。軸ごとに、選んだ物を並べる */
export type View = Record<string, string[]>;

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
  next(id: string, key: string): Condition;
}

/** 描いてみて分かること */
export interface Look {
  look: string;
  meets: string[];
  asks: string[];
  targets: Record<string, string[]>;
  /** 説明を書いたのに、画面に見えない要素の名前 */
  lost: string[];
  /** 押す所・打つ所の、画面の中での高さ */
  heights: Record<string, number>;
}
export interface Node extends Look {
  id: string;
  /** 流れの中の通し番号。案で違う画面では、その案の中で何枚目か。見せる形は studio.noOf で作る。画面を足すと変わるので、宛先には使わない */
  no: number;
  /** 案で違う画面が、まとめて流れの何番目か */
  group?: number;
  name: string;
  parent?: Node;
  children: Node[];
  raw: State;
  state: State;
  step: Step;
  docs: Docs;
  as: string;
  proves: string[];
}
export interface Model {
  id: string;
  F: Feature;
  condition: Condition;
  choices: Choice[];
  nodes: Map<string, Node>;
  /** 流れごとの、最初の画面 */
  flows: { title?: string; first: Node }[];
  /** 名前ごとの姿。案どうしを比べるのに使う */
  looks: Map<string, string>;
  at(from: string): Node | undefined;
  /** 画面の名前ごとに、姿を変える案 */
  splits: Map<string, Choice[]>;
  /** 画面の名前ごとに、枠の中へ縦に積む案の画面 */
  stacks: Map<string, { c: Choice; o: string; model: Model }[]>;
}
export type Screen = LitElement & Record<string, unknown> & { shadowRoot: ShadowRoot };

// ---- コメントの口。claude.ai の Artifact が渡す物と同じ形で、notebook.ts も同じ形で答える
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
    reveal(id: string): void | Promise<void>;
    composing(open: boolean): void;
  }): Promise<Comments>;
}

declare global {
  interface Window {
    APP?: AppConfig;
    protoProblems?: string[];
    /** proto serve で開いた時の、どの置き場かと、その版の印 */
    protoServed?: { project: string; version: string };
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
