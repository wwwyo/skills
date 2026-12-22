// proto の土台。CLI が、置き場のファイルと合わせて1つの HTML にする
import "@ui-sdk/web/segmented-control";
import "@ui-sdk/web/collapsible";
import "@ui-sdk/web/popover";
import "@ui-sdk/web/radio";
import "@ui-sdk/web/resizable";
import "@ui-sdk/web/tabs";
import "@ui-sdk/web/tooltip";
import "@ui-sdk/web/tree";
import { problems } from "./author.ts";
import { ProtoApp } from "./app.ts";
import { faceOf } from "./icons.ts";
import { createKit } from "./kit.ts";
import { createStudio } from "./studio.ts";

const showIcon = (href: string) => {
  const link = document.createElement("link");
  link.rel = "icon";
  link.href = href;
  document.head.append(link);
};

const start = async () => {
  const { APP } = window;
  if (!APP) {
    problems.push("proto.js failed to load, or window.APP is missing");
    document.body.textContent = problems.join("\n");
    throw new Error(problems.join("\n"));
  }
  const face = faceOf(APP.icon);
  if (face) showIcon(face);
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
