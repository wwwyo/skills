// proto の土台。CLI が、置き場のファイルと合わせて1つの HTML にする
import "@ui-sdk/web/popover";
import "@ui-sdk/web/radio";
import "@ui-sdk/web/resizable";
import "@ui-sdk/web/tabs";
import "@ui-sdk/web/tooltip";
import "@ui-sdk/web/tree";
import { problems } from "./author.ts";
import { ProtoApp } from "./app.ts";
import { createKit } from "./kit.ts";
import { createStudio } from "./studio.ts";

/** タブの絵。images/ の画像の名前か、絵文字 */
const showIcon = (icon: string) => {
  const link = document.createElement("link");
  link.rel = "icon";
  const drawn = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50" y="50" font-size="84" text-anchor="middle" dominant-baseline="central">${icon.replace(/[<&]/g, "")}</text></svg>`;
  link.href = icon.includes(".") ? window.image(icon) : `data:image/svg+xml,${encodeURIComponent(drawn)}`;
  if (link.getAttribute("href")) document.head.append(link);
};

const start = async () => {
  const { APP } = window;
  if (!APP) {
    problems.push("proto.js failed to load, or window.APP is missing");
    document.body.textContent = problems.join("\n");
    throw new Error(problems.join("\n"));
  }
  if (APP.icon) showIcon(APP.icon);
  const studio = createStudio(APP);
  await studio.load();
  const app = new ProtoApp(studio);
  document.body.append(app);
  await app.updateComplete;
  app.report();
  await app.route();
  return createKit(studio, app);
};
window.protoKit = new Promise((done) => window.addEventListener("DOMContentLoaded", done)).then(start);
