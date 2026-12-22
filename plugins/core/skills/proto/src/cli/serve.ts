// 手元で開くための小さな server。開くたびに組み立て直し、コメントを置き場に残す。この端末からしか開けない
import { createHash } from "node:crypto";
import { readdirSync, realpathSync, statSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { sealed } from "./bundle.ts";
import { fail } from "./fail.ts";
import { answer, drop, ignore, isNote, isReply, notesOf, put } from "./notes.ts";

const PORT = 4680;
const LIMIT = 100_000;

/** 置き場のどれかのファイルか、フォルダの名前が変わると変わる印 */
const versionOf = (dir: string): string => readdirSync(dir, { withFileTypes: true }).filter((d) => !d.name.startsWith(".")).map((d) => {
  const path = join(dir, d.name);
  return d.isDirectory() ? `${d.name}/(${versionOf(path)})` : `${d.name}${statSync(path).mtimeMs}`;
}).join("|");
const bodyOf = async (req: IncomingMessage): Promise<unknown> => {
  let text = "";
  req.setEncoding("utf8");
  for await (const part of req) if ((text += part).length > LIMIT) throw new Error("Too long");
  return JSON.parse(text);
};

export const serve = async (dir: string, asked?: string) => {
  const port = asked === undefined ? PORT : Number(asked);
  if (!Number.isInteger(port) || port < 0 || port > 65535) fail("--port must be a number up to 65535");
  /** どの置き場か。同じ番号で別の置き場を開いた後に、前のページが読み書きしないように、ページが毎回添える */
  const project = createHash("sha256").update(realpathSync(dir)).digest("hex").slice(0, 16);
  const server = createServer(async (req, res) => {
    const send = (status: number, type: string, body: string) => res.writeHead(status, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store" }).end(body);
    const state = () => send(200, "application/json", JSON.stringify({ version: versionOf(dir), notes: notesOf(dir) }));
    try {
      // ほかのサイトの page から読み書きされないように、宛先の名前と、JSON で送ることを確かめる
      const { port: own } = server.address() as AddressInfo;
      if (![`localhost:${own}`, `127.0.0.1:${own}`].includes(req.headers.host ?? "")) return send(403, "text/plain", "Only available on this computer");
      const path = (req.url ?? "/").split("?")[0];
      if (req.method === "GET" && path === "/") return send(200, "text/html", sealed(dir, { project, version: versionOf(dir) }));
      if (path === "/comments" && req.headers["x-proto-project"] !== project) return send(409, "text/plain", "This page belongs to another prototype");
      if (req.method === "GET" && path === "/comments") return state();
      if (req.method === "POST" && path === "/comments") {
        if (req.headers["content-type"] !== "application/json") return send(415, "text/plain", "Send JSON");
        const note = await bodyOf(req).catch(() => undefined);
        if (!isNote(note)) return send(400, "text/plain", "id, anchor and text are required");
        // 返信が付いていれば足すだけ。文が空なら消す
        const told: unknown = Reflect.get(note, "reply");
        if (told !== undefined) { if (!isReply(told)) return send(400, "text/plain", "reply needs id and text"); answer(dir, note, told); } else if (note.text) put(dir, note); else drop(dir, note.id);
        return state();
      }
      return send(404, "text/plain", "Not found");
    } catch (error) { return send(500, "text/plain", error instanceof Error ? error.message : String(error)); }
  });
  const listen = (at: number) => new Promise<void>((done, failed) => { server.once("error", failed).listen(at, "127.0.0.1", () => { server.off("error", failed); done(); }); });
  await listen(port).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EADDRINUSE") throw error;
    // 番号を頼まれていなければ、空いている所で開く
    return asked === undefined ? listen(0) : fail(`Port ${port} is in use`);
  });
  ignore(dir, [".comments.json"]);
  console.log(`http://localhost:${(server.address() as AddressInfo).port}/`);
};
