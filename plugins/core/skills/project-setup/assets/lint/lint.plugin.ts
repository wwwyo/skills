import { matchesGlob, relative } from "node:path";
import type { Rule } from "eslint";

const TOOL_DIRECTIVE = /^\s*(?:@|#__|eslint-|prettier-ignore)|^\/\s*</;
const LICENSE = /^!|@license|@preserve|SPDX-License-Identifier|copyright/i;
const SOURCE_LINK = /https?:\/\/\S/;

type Comment = { type: string; value: string; range?: [number, number] };

function isDoc({ type, value }: Comment): boolean {
  return type === "Block" && value.startsWith("*");
}

function removal(
  text: string,
  [start, end]: [number, number],
): [number, number] {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const newline = text.indexOf("\n", end);
  const lineEnd = newline === -1 ? text.length : newline;
  const before = text.slice(lineStart, start);
  const after = text.slice(end, lineEnd);
  if (before.trim()) return [lineStart + before.trimEnd().length, end];
  if (after.trim()) return [start, lineEnd - after.trimStart().length];
  return [lineStart, newline === -1 ? lineEnd : newline + 1];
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
          if (!range || (type !== "Line" && type !== "Block")) continue;
          if (isDoc(comment) ? docsAllowed : TOOL_DIRECTIVE.test(value))
            continue;
          if (LICENSE.test(value) || SOURCE_LINK.test(value)) continue;
          context.report({
            loc: {
              start: sourceCode.getLocFromIndex(range[0]),
              end: sourceCode.getLocFromIndex(range[1]),
            },
            messageId: "comment",
            suggest: [
              {
                messageId: "remove",
                fix: (fixer) =>
                  fixer.removeRange(removal(sourceCode.text, range)),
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
