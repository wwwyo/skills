// 見る人のコメント。serve が書き、comments が読む。置き場の .comments.json にだけ残す
import { appendFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { read } from "./bundle.ts";
import { fail } from "./fail.ts";

export interface Note { id: string; anchor: string; text: string; done?: boolean }
const FILE = ".comments.json";
const isNote = (n: unknown): n is Note => typeof n === "object" && n !== null && ["id", "anchor", "text"].every((key) => typeof Reflect.get(n, key) === "string");

export const notesOf = (dir: string): Note[] => {
  try {
    const saved: unknown = JSON.parse(read(join(dir, FILE)) || "[]");
    if (Array.isArray(saved)) return saved.filter(isNote);
  } catch { /* 下で断る。空として扱うと、次に書いた時に消してしまう */ }
  return fail(`${join(dir, FILE)} is unreadable. Fix or delete it`);
};
/** serve と comments が別々に書くので、毎回読み直して、丸ごと置き換える */
const change = (dir: string, by: (notes: Note[]) => Note[]) => {
  const file = join(dir, FILE);
  writeFileSync(`${file}.tmp`, `${JSON.stringify(by(notesOf(dir)), null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
};
/** 書き直したコメントは、対応済みから戻す */
export const put = (dir: string, { id, anchor, text }: Note) => change(dir, (notes) => {
  const note = { id, anchor, text };
  return notes.some((n) => n.id === id) ? notes.map((n) => (n.id === id ? note : n)) : [...notes, note];
});
export const drop = (dir: string, id: string) => change(dir, (notes) => notes.filter((n) => n.id !== id));
export const finish = (dir: string, ids: string[]) => {
  if (!ids.length) fail("Missing id: comments done <id>");
  const known = notesOf(dir).map((n) => n.id);
  for (const id of ids) if (!known.includes(id)) fail(`No comment ${id}`);
  change(dir, (notes) => notes.map((n) => (ids.includes(n.id) ? { ...n, done: true } : n)));
};
export const ignore = (dir: string, names: string[]) => {
  const file = join(dir, ".gitignore");
  const now = read(file);
  const more = names.filter((name) => !now.split(/\r?\n/).includes(name));
  if (more.length) appendFileSync(file, `${now && !now.endsWith("\n") ? "\n" : ""}${more.join("\n")}\n`);
};
export { isNote };
