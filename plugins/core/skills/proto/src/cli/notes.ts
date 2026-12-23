// 見る人のコメント。serve が書き、comments が読む。置き場の .comments.json にだけ残す
import { randomUUID } from "node:crypto";
import { appendFileSync, closeSync, openSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { read } from "./bundle.ts";
import { fail } from "./fail.ts";

export interface Reply { id: string; by: "agent" | "person"; text: string }
export interface Note { id: string; anchor: string; text: string; done?: boolean; replies?: Reply[] }
const FILE = ".comments.json";
const isNote = (n: unknown): n is Note => typeof n === "object" && n !== null && ["id", "anchor", "text"].every((key) => typeof Reflect.get(n, key) === "string");

export const notesOf = (dir: string): Note[] => {
  try {
    const saved: unknown = JSON.parse(read(join(dir, FILE)) || "[]");
    if (Array.isArray(saved)) return saved.filter(isNote);
  } catch { /* 下で断る。空として扱うと、次に書いた時に消してしまう */ }
  return fail(`${join(dir, FILE)} is unreadable. Fix or delete it`);
};
const isReply = (r: unknown): r is Reply => typeof r === "object" && r !== null && ["id", "text"].every((key) => typeof Reflect.get(r, key) === "string" && Reflect.get(r, key));
const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** serve と comments が別々に書くので、読んでから置き換えるまでを1つずつにする。残った lock を勝手に外すと、書いている途中の物を壊しうるので、待っても空かなければ断る */
const change = (dir: string, by: (notes: Note[]) => Note[]) => {
  const file = join(dir, FILE);
  const lock = `${file}.lock`;
  for (let left = 100; ; left -= 1) {
    try { closeSync(openSync(lock, "wx")); break; } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (!left) fail(`${lock} exists, so another proto is writing. If none is running, delete it`);
      pause(20);
    }
  }
  try {
    writeFileSync(`${file}.tmp`, `${JSON.stringify(by(notesOf(dir)), null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
  } finally { unlinkSync(lock); }
};
/** 書き直したコメントは、対応済みから戻す */
export const put = (dir: string, { id, anchor, text }: Note) => change(dir, (notes) => {
  const old = notes.find((n) => n.id === id);
  const note = { id, anchor, text, ...(old?.replies && { replies: old.replies }) };
  return old ? notes.map((n) => (n === old ? note : n)) : [...notes, note];
});
const added = (n: Note, reply: Reply): Note => {
  if (n.replies?.some((r) => r.id === reply.id)) return n;
  const { done, ...open } = n;
  return { ...open, ...(done && reply.by === "agent" && { done }), replies: [...n.replies ?? [], reply] };
};
/** 人の返信。対応済みから戻し、同じ返信が2回届いても1つにする。その間にコメントが消されていたら、返信を失わないように戻す */
export const answer = (dir: string, { id, anchor, text }: Note, { id: own, text: said }: Reply) => change(dir, (notes) => {
  const reply: Reply = { id: own, by: "person", text: said };
  return notes.some((n) => n.id === id) ? notes.map((n) => (n.id === id ? added(n, reply) : n)) : [...notes, added({ id, anchor, text }, reply)];
});
/** 無い id なら、何も書かずに断る */
const known = (notes: Note[], ids: string[]) => { for (const id of ids) if (!notes.some((n) => n.id === id)) fail(`No comment ${id}`); };
/** agent が手元から返信する */
export const reply = (dir: string, id: string | undefined, text: string) => {
  if (!id || !text.trim()) return fail('Missing id or text: comments reply <id> "<text>"');
  change(dir, (notes) => { known(notes, [id]); return notes.map((n) => (n.id === id ? added(n, { id: randomUUID(), by: "agent", text: text.trim() }) : n)); });
};
export const drop = (dir: string, id: string) => change(dir, (notes) => notes.filter((n) => n.id !== id));
export const finish = (dir: string, ids: string[]) => {
  if (!ids.length) fail("Missing id: comments done <id>");
  change(dir, (notes) => { known(notes, ids); return notes.map((n) => (ids.includes(n.id) ? { ...n, done: true } : n)); });
};
export const ignore = (dir: string, names: string[]) => {
  const file = join(dir, ".gitignore");
  const now = read(file);
  const more = names.filter((name) => !now.split(/\r?\n/).includes(name));
  if (more.length) appendFileSync(file, `${now && !now.endsWith("\n") ? "\n" : ""}${more.join("\n")}\n`);
};
export { isNote, isReply };
