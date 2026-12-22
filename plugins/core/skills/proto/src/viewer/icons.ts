// アイコンは Phosphor（https://phosphoricons.com）の bold だけを使う。使う物の SVG だけが viewer.js に入る
import { html } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import play from "@phosphor-icons/core/bold/play-bold.svg" with { type: "text" };
import tune from "@phosphor-icons/core/bold/sliders-horizontal-bold.svg" with { type: "text" };
import less from "@phosphor-icons/core/bold/minus-bold.svg" with { type: "text" };
import more from "@phosphor-icons/core/bold/plus-bold.svg" with { type: "text" };
import whole from "@phosphor-icons/core/bold/corners-out-bold.svg" with { type: "text" };
import panel from "@phosphor-icons/core/bold/sidebar-simple-bold.svg" with { type: "text" };
import folder from "@phosphor-icons/core/bold/folder-bold.svg" with { type: "text" };
import page from "@phosphor-icons/core/bold/file-bold.svg" with { type: "text" };
import css from "@phosphor-icons/core/bold/file-css-bold.svg" with { type: "text" };
import js from "@phosphor-icons/core/bold/file-js-bold.svg" with { type: "text" };
import md from "@phosphor-icons/core/bold/file-md-bold.svg" with { type: "text" };
import image from "@phosphor-icons/core/bold/file-image-bold.svg" with { type: "text" };
import check from "@phosphor-icons/core/bold/check-bold.svg" with { type: "text" };
import swatch from "@phosphor-icons/core/bold/swatches-bold.svg" with { type: "text" };
import cursor from "@phosphor-icons/core/bold/cursor-bold.svg" with { type: "text" };
import hand from "@phosphor-icons/core/bold/hand-bold.svg" with { type: "text" };
import comment from "@phosphor-icons/core/bold/chat-bold.svg" with { type: "text" };
import flow from "@phosphor-icons/core/bold/flow-arrow-bold.svg" with { type: "text" };
import back from "@phosphor-icons/core/bold/caret-left-bold.svg" with { type: "text" };
import feature from "@phosphor-icons/core/bold/cube-bold.svg" with { type: "text" };
import next from "@phosphor-icons/core/bold/caret-right-bold.svg" with { type: "text" };
import again from "@phosphor-icons/core/bold/arrow-counter-clockwise-bold.svg" with { type: "text" };

const ICONS = { play, tune, less, more, whole, panel, folder, page, css, js, md, image, check, swatch, cursor, hand, comment, flow, back, feature, next, again };
export type IconName = keyof typeof ICONS;
export const icon = (name: IconName) => html`<span class="icon" aria-hidden="true">${unsafeHTML(ICONS[name])}</span>`;
/** 案の flow の目印。案の文字の右下に、flow の印を添える */
export const lettered = (o: string) => html`<span class="icon letter"><b>${o}</b>${icon("flow")}</span>`;
/** アプリの絵の URL。images/ の画像の名前か、絵文字から作る */
export const faceOf = (face = "") => {
  if (face.includes(".")) return window.image(face);
  const drawn = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50" y="50" font-size="84" text-anchor="middle" dominant-baseline="central">${face.replace(/[<&]/g, "")}</text></svg>`;
  return face && `data:image/svg+xml,${encodeURIComponent(drawn)}`;
};
