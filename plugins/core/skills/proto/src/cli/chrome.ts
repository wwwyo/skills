// 手元の Chrome か Chromium を画面なしで動かし、まとめた HTML を開く。CDP に直接つなぐので、追加の依存は要らない
import { spawn } from "node:child_process";
import { accessSync, constants, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Kit } from "../viewer/kit.ts";
import { fail } from "./fail.ts";

const usable = (path: string) => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } };
const findChrome = () => {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const downloaded = [join(homedir(), "Library/Caches/ms-playwright"), join(homedir(), ".cache/ms-playwright"), "/opt/pw-browsers"].flatMap((root) =>
    existsSync(root) ? readdirSync(root).filter((d) => d.startsWith("chromium-")).sort().reverse().flatMap((d) => [
      join(root, d, "chrome-linux64/chrome"), join(root, d, "chrome-linux/chrome"),
      ...["arm64", "x64"].map((cpu) => join(root, d, `chrome-mac-${cpu}/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`)),
    ]) : []);
  return [
    ...["Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser"].map((name) => `/Applications/${name}.app/Contents/MacOS/${name}`),
    ...(process.env.PATH ?? "").split(delimiter).flatMap((dir) => ["google-chrome", "google-chrome-stable", "chromium"].map((name) => join(dir, name))),
    ...downloaded,
  ].find(usable) ?? fail("Chrome or Chromium not found. Set CHROME_PATH to the executable");
};

interface Thrown { text: string; url?: string; lineNumber: number; exception?: { description?: string } }
interface Message { id?: number; result?: unknown; error?: { message: string }; method?: string; params?: { exceptionDetails?: Thrown; entry?: { level: string; text: string; url?: string } } }
interface Evaluated { result: { value?: unknown }; exceptionDetails?: Thrown }
export interface Page {
  /** viewer の口（kit.ts）を呼ぶ */
  kit<K extends keyof Kit>(name: K, ...args: Parameters<Kit[K]>): Promise<Awaited<ReturnType<Kit[K]>>>;
  send(method: string, params?: object): Promise<unknown>;
  /** ページで起きた誤り */
  errors: string[];
}

/** HTML を開き、viewer の口と CDP を渡して work を走らせる */
export const browse = async <T>(source: string, work: (page: Page) => Promise<T>): Promise<T> => {
  const program = findChrome();
  const profile = mkdtempSync(join(tmpdir(), "proto-"));
  const chrome = spawn(program, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars",
    ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []), "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const gone = new Promise((done) => { chrome.once("exit", done); chrome.once("error", done); });
  let socket: WebSocket | undefined;
  try {
    writeFileSync(join(profile, "index.html"), source);
    const endpoint = await new Promise<string>((done, stop) => {
      let said = "";
      const refuse = (why = "unknown reason") => { try { fail(`Could not start Chrome: ${why}`); } catch (error) { stop(error); } };
      chrome.stderr.on("data", (chunk) => {
        said += chunk;
        const found = said.match(/DevTools listening on (ws:\S+)/)?.[1];
        if (found) done(found);
      });
      chrome.once("error", (error) => refuse(error.message));
      chrome.once("exit", () => refuse(said.trim().split("\n").at(-1)));
      setTimeout(() => refuse("no answer after 30 seconds"), 30_000).unref();
    });
    const wire = (socket = new WebSocket(endpoint));
    await new Promise<void>((done, stop) => { wire.onopen = () => done(); wire.onerror = () => stop(new Error("Could not connect to Chrome")); });
    const waiting = new Map<number, { done: (value: unknown) => void; stop: (error: Error) => void }>();
    const errors: string[] = [];
    let count = 0;
    wire.onmessage = ({ data }) => {
      const { id, result, error, params } = JSON.parse(String(data)) as Message;
      if (id) {
        if (error) waiting.get(id)?.stop(new Error(error.message));
        else waiting.get(id)?.done(result);
        waiting.delete(id);
      } else if (params?.exceptionDetails) {
        const { exception, text, url = "", lineNumber } = params.exceptionDetails;
        errors.push((/\.js$/.test(url) ? `${url} line ${lineNumber + 1}: ` : "") + ((exception?.description ?? text).split("\n")[0] ?? ""));
      } else if (params?.entry?.level === "error") errors.push(`${params.entry.text} ${params.entry.url ?? ""}`.trim());
    };
    // Chrome が途中で落ちたら、返事を待っている物を全部失敗にして、後片付けまで進める
    const lost = () => new Error("Chrome stopped before it answered");
    wire.onclose = () => { for (const { stop } of waiting.values()) stop(lost()); waiting.clear(); };
    const call = (method: string, params: object = {}, sessionId?: string) => new Promise<unknown>((done, stop) => {
      if (wire.readyState !== WebSocket.OPEN) return stop(lost());
      waiting.set((count += 1), { done, stop });
      wire.send(JSON.stringify({ id: count, method, params, sessionId }));
    });
    const { targetId } = await call("Target.createTarget", { url: "about:blank" }) as { targetId: string };
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true }) as { sessionId: string };
    const send = (method: string, params?: object) => call(method, params, sessionId);
    const kit: Page["kit"] = async (name, ...args) => {
      const { result, exceptionDetails } = await send("Runtime.evaluate", {
        expression: `window.protoKit.then((kit) => kit.${name}(${args.map((a) => JSON.stringify(a)).join()}))`, awaitPromise: true, returnByValue: true,
      }) as Evaluated;
      if (exceptionDetails) fail([(exceptionDetails.exception?.description ?? exceptionDetails.text).replace(/^Error: /, "").replace(/\n\s+at [^]*$/, ""), ...errors].join("\n"));
      return result.value as never;
    };
    await Promise.all(["Runtime.enable", "Log.enable", "Page.enable"].map((method) => send(method)));
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: pathToFileURL(join(profile, "index.html")).href });
    // navigate の返事のすぐ後は、まだ viewer.js が読まれていないことがある
    for (let n = 0; !(await send("Runtime.evaluate", { expression: "Boolean(window.protoKit)" }) as Evaluated).result.value; n += 1) {
      if (n > 200) fail(["Could not load viewer.js", ...errors].join("\n"));
      await new Promise((done) => setTimeout(done, 25));
    }
    return await work({ kit, send, errors });
  } finally {
    socket?.close();
    chrome.kill();
    await gone;
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
};
