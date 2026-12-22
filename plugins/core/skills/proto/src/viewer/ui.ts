// どの帯でも使う小さな部品。道具のボタン・案のラジオ・条件の切り替え
import { html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { live } from "lit/directives/live.js";
import { icon, type IconName } from "./icons.ts";
import type { Studio } from "./studio.ts";
import type { Choice, View } from "./types.ts";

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
export const option = (c: Choice, o: string, no = o) => html`<label class="option"><ui-radio value=${o}><ui-radio-indicator></ui-radio-indicator></ui-radio><b>${no}</b><span>${c.options[o]}</span></label>`;
export const picked = (e: Event) => String((e as CustomEvent<{ value: unknown }>).detail.value);

export interface Looking { view: View; /** 同じ軸から2つ以上選べるか。触っている間は、画面が1つなので1つだけ */ many: boolean; open: boolean; pick(id: string, key: string): void; reopen(open: boolean): void }
/** 全体の条件。どの画面も、選んだ条件の組み合わせで見せる */
export const conditions = ({ axes, chosenOf }: Studio, { view, many, open, pick, reopen }: Looking) => {
  if (!axes.length) return nothing;
  const now = axes.map(({ id, options }) => chosenOf(view, id).map((key) => options[key]?.title).join(" + ")).join(", ");
  // 中身は開く時に描き、閉じる動きが終わってから消す
  const told = (e: CustomEvent<{ value: boolean }>) => { if (e.detail.value === (e.type === "openchange")) reopen(e.detail.value); };
  return html`<ui-popover @openchange=${told} @openchangecomplete=${told}>
    <ui-popover-trigger><button class="tool" type="button" aria-label="Conditions (${now})" title="Conditions">${icon("tune")}</button></ui-popover-trigger>
    <ui-popover-content class="float" side="bottom" align="end" side-offset="8" collision-padding="12" aria-label="Conditions">${open ? axes.map(({ id, options }) => html`
      <div class="menu" role="group" aria-label=${id}>${Object.entries(options).map(([key, { title, size }]) => html`
        <label><input type=${many ? "checkbox" : "radio"} name="condition-${id}" .checked=${live(chosenOf(view, id).includes(key))} @change=${() => pick(id, key)}>${icon("check")}<span>${title}</span>${size ? html`<small>${size[0]}</small>` : nothing}</label>`)}
      </div>`) : nothing}</ui-popover-content>
  </ui-popover>`;
};
