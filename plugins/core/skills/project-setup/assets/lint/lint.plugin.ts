import { matchesGlob, relative } from "node:path";
import type { Rule } from "eslint";

const TOOL_DIRECTIVE =
  /^\s*(?:@|#__|eslint[\s-]|oxlint-|prettier-ignore|(?:istanbul|c8|v8) ignore|webpack[A-Z])|^\/\s*</;
const DOC_PRAGMA = /^\*\s*@(?:jsx\w*|vitest-environment|jest-environment)\b/;
const LICENSE = /^!|@license|@preserve|SPDX-License-Identifier|copyright/i;
const SOURCE_LINK = /https?:\/\/\S/;
const LINE_BREAK = /[\n\r\u2028\u2029]/;

type Comment = { type: string; value: string; range: [number, number] };
type Cut = { range: [number, number]; text: string };

function isDoc({ type, value }: Comment): boolean {
  return type === "Block" && value.startsWith("*");
}

function cutOf(text: string, { value, range }: Comment): Cut {
  const [start, end] = range;
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const newline = text.indexOf("\n", end);
  const lineEnd = newline === -1 ? text.length : newline;
  const before = text.slice(lineStart, start);
  const after = text.slice(end, lineEnd);
  if (before.trim() && after.trim())
    return { range, text: LINE_BREAK.test(value) ? "\n" : " " };
  if (before.trim())
    return { range: [lineStart + before.trimEnd().length, end], text: "" };
  if (after.trim())
    return { range: [start, lineEnd - after.trimStart().length], text: "" };
  return {
    range: [lineStart, newline === -1 ? lineEnd : newline + 1],
    text: "",
  };
}

const noComments: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    hasSuggestions: true,
    messages: {
      comment:
        "コメントは書かない。名前・型・構造で表す。直せない外部の制約だけ、出典の URL を添えて残す。",
      remove: "コメントを消す",
    },
    schema: [
      {
        type: "object",
        properties: { api: { type: "array", items: { type: "string" } } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const { api = [] } = (context.options[0] ?? {}) as { api?: string[] };
    const file = relative(context.cwd, context.filename);
    const docsAllowed = api.some((glob) => matchesGlob(file, glob));
    const { sourceCode } = context;
    return {
      Program() {
        for (const comment of sourceCode.getAllComments() as Comment[]) {
          const { type, value, range } = comment;
          if (type !== "Line" && type !== "Block") continue;
          const kept = isDoc(comment)
            ? docsAllowed || DOC_PRAGMA.test(value)
            : TOOL_DIRECTIVE.test(value);
          if (kept || LICENSE.test(value) || SOURCE_LINK.test(value)) continue;
          const cut = cutOf(sourceCode.text, comment);
          context.report({
            loc: {
              start: sourceCode.getLocFromIndex(range[0]),
              end: sourceCode.getLocFromIndex(range[1]),
            },
            messageId: "comment",
            suggest: [
              {
                messageId: "remove",
                fix: (fixer) => fixer.replaceTextRange(cut.range, cut.text),
              },
            ],
          });
        }
      },
    };
  },
};

export default {
  meta: { name: "code" },
  rules: { "no-comments": noComments },
};
