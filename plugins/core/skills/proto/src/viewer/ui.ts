// どの帯でも使う小さな部品。icon・道具のボタン・案のラジオ・条件の切り替え
import { html, nothing, svg, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import type { Studio } from "./studio.ts";
import type { Choice, Condition } from "./types.ts";

const ICONS = {
  play: "M5.2 3.4v9.2L12.6 8z",
  tune: "M2.5 5h5M11.5 5h2M2.5 11h2M8.5 11h5M9.5 3.2a1.8 1.8 0 1 0 0 3.6a1.8 1.8 0 1 0 0-3.6M6.5 9.2a1.8 1.8 0 1 0 0 3.6a1.8 1.8 0 1 0 0-3.6",
  less: "M3.5 8h9",
  more: "M3.5 8h9M8 3.5v9",
  whole: "M2.8 6V3.8a1 1 0 0 1 1-1H6M10 2.8h2.2a1 1 0 0 1 1 1V6M13.2 10v2.2a1 1 0 0 1-1 1H10M6 13.2H3.8a1 1 0 0 1-1-1V10",
  panel: "M3.8 3h8.4a1.3 1.3 0 0 1 1.3 1.3v7.4a1.3 1.3 0 0 1-1.3 1.3H3.8a1.3 1.3 0 0 1-1.3-1.3V4.3A1.3 1.3 0 0 1 3.8 3zM6.3 3v10",
  folder: "M2.5 4.8v6.7a1.3 1.3 0 0 0 1.3 1.3h8.4a1.3 1.3 0 0 0 1.3-1.3V6.6a1.3 1.3 0 0 0-1.3-1.3H8.2L6.7 3.5H3.8a1.3 1.3 0 0 0-1.3 1.3z",
  page: "M4.8 2.5h4l3 3v6.7a1.3 1.3 0 0 1-1.3 1.3H4.8a1.3 1.3 0 0 1-1.3-1.3V3.8a1.3 1.3 0 0 1 1.3-1.3zM8.8 2.5v3h3",
  check: "M3.4 8.4l3 3l6.2-6.8",
  swatch: "M5 2.8a2.2 2.2 0 1 0 0 4.4a2.2 2.2 0 1 0 0-4.4M11 2.8a2.2 2.2 0 1 0 0 4.4a2.2 2.2 0 1 0 0-4.4M5 8.8a2.2 2.2 0 1 0 0 4.4a2.2 2.2 0 1 0 0-4.4M11 8.8a2.2 2.2 0 1 0 0 4.4a2.2 2.2 0 1 0 0-4.4",
  cursor: "M3.6 3.2l8.8 3.5l-3.7 1.5l-1.5 3.7z",
  comment: "M3.8 3h8.4a1.3 1.3 0 0 1 1.3 1.3v5.2a1.3 1.3 0 0 1-1.3 1.3H8.4L5.6 13.2v-2.4H3.8a1.3 1.3 0 0 1-1.3-1.3V4.3A1.3 1.3 0 0 1 3.8 3z",
  flow: "M2.5 5.2h3.6v5.6H2.5zM9.9 5.2h3.6v5.6H9.9zM6.1 8h3.8",
  back: "M9.8 3.8L5.6 8l4.2 4.2",
  usecase: "M8 1.9a1.8 1.8 0 1 0 0 3.6a1.8 1.8 0 1 0 0-3.6M8 5.5v4.3M4.4 7.3h7.2M8 9.8l-2.8 4.2M8 9.8l2.8 4.2",
  feature: "M8 2.2l5 2.9v5.8l-5 2.9l-5-2.9V5.1zM3 5.1l5 2.9l5-2.9M8 8v5.8",
  next: "M6.2 3.8L10.4 8l-4.2 4.2",
  again: "M3.4 8a4.7 4.7 0 1 0 1.5-3.4M4.7 2.3v2.6h2.6",
} as const;
export type IconName = keyof typeof ICONS;
export const icon = (name: IconName) => html`<svg class="icon" viewBox="0 0 16 16" aria-hidden="true">${svg`<path d=${ICONS[name]}></path>`}</svg>`;

interface Tool { go?: string | ((e: Event) => void); side?: "top" | "bottom" | "left" | "right"; pressed?: boolean; expanded?: boolean; hint?: string; content?: unknown; className?: string }
/** icon だけの道具。行き先があればリンク、無ければ押せないボタンになる。名前は、乗せるか Tab で移ると出る */
export const tool = (name: IconName, label: string, { go, side = "bottom", pressed, expanded, hint, content, className = "" }: Tool = {}): TemplateResult => {
  const inside = content ?? icon(name);
  const mark = (on?: boolean) => ifDefined(on === undefined ? undefined : (String(on) as "true" | "false"));
  return html`<ui-tooltip>
    <ui-tooltip-trigger>${typeof go === "string"
      ? html`<a class="tool ${className}" href=${go} aria-label=${label}>${inside}</a>`
      : html`<button class="tool ${className}" type="button" aria-label=${label} aria-pressed=${mark(pressed)} aria-expanded=${mark(expanded)} ?disabled=${!go} @click=${go ?? nothing}>${inside}</button>`}</ui-tooltip-trigger>
    <ui-tooltip-content side=${side} side-offset="8">${label}${hint ? html`<kbd>${hint}</kbd>` : nothing}</ui-tooltip-content>
  </ui-tooltip>`;
};

/** 案の1つ。ui-radio-group の中に置く */
export const option = (c: Choice, o: string) => html`<label class="option"><ui-radio value=${o}><ui-radio-indicator></ui-radio-indicator></ui-radio><b>${o}</b><span>${c.options[o]}</span></label>`;
export const picked = (e: Event) => String((e as CustomEvent<{ value: unknown }>).detail.value);

export interface Turning { condition: Condition; open: boolean; turn(next: Condition): void; reopen(open: boolean): void }
/** 画面ごとの条件。見出しの横のボタンから開き、その画面だけを切り替える */
export const conditions = ({ axes }: Studio, { condition, open, turn, reopen }: Turning) => {
  if (!axes.length) return nothing;
  const changed = condition.picked.filter((p) => !p.usual).map((p) => p.title).join(", ");
  const label = `Change conditions (now ${condition.picked.map((p) => p.title).join(", ")})`;
  // 中身は開く時に描き、閉じる動きが終わってから消す
  const told = (e: CustomEvent<{ value: boolean }>) => { if (e.detail.value === (e.type === "openchange")) reopen(e.detail.value); };
  return html`<ui-popover @openchange=${told} @openchangecomplete=${told}>
    <ui-popover-trigger><button class="turn" type="button" aria-label=${label} title="Change conditions">${icon("tune")}${changed ? html`<span>${changed}</span>` : nothing}</button></ui-popover-trigger>
    <ui-popover-content class="float" side="bottom" align="end" side-offset="6" collision-padding="12" aria-label="Conditions">${open ? axes.map(({ id, options }) => html`
      <ui-radio-group class="menu" aria-label=${id} .value=${condition.picked.find((p) => p.id === id)?.key} @valuechange=${(e: Event) => turn(condition.next(id, picked(e)))}>
        ${Object.entries(options).map(([key, { title }]) => html`<label><ui-radio value=${key}><ui-radio-indicator>${icon("check")}</ui-radio-indicator></ui-radio>${title}</label>`)}
      </ui-radio-group>`) : nothing}</ui-popover-content>
  </ui-popover>`;
};
