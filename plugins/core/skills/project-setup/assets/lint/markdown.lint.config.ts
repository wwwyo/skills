import markdown from "@eslint/markdown";
import type { Rule } from "eslint";

const LIMIT = 2000;

/** 全角 1 字、半角 0.5 字。空白・frontmatter・code block・HTML コメント・URL と link 先・provenance 行（[source: …]）は数えない。 */
export function countChars(source: string): number {
  const prose = source
    .replace(/^---\n[\s\S]*?\n---(?=\n|$)/, "")
    .replace(
      /^[ \t>]*(`{3,}|~{3,}).*\n(?:[\s\S]*?\n)??[ \t>]*\1[`~]*[ \t]*$/gm,
      "",
    )
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^\[(?:source|added):.*\]$/gm, "")
    .replace(/\]\([^)]*\)/g, "]")
    .replace(/https?:\/\/[^\s)>\]、。）」]+/g, "")
    .replace(/\s/g, "");
  const halfWidth = prose.match(/[!-\u024f\uff61-\uff9f]/g)?.length ?? 0;
  return [...prose].length - halfWidth / 2;
}

const maxChars: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    messages: {
      over: "{{count}}字（上限 {{limit}}）。重複・自明な説明・他のページにある内容を削り、link で指す。",
    },
    schema: [],
  },
  create(context) {
    return {
      root() {
        const count = Math.ceil(countChars(context.sourceCode.text));
        if (count > LIMIT) {
          context.report({
            loc: { line: 1, column: 1 },
            messageId: "over",
            data: { count: `${count}`, limit: `${LIMIT}` },
          });
        }
      },
    };
  },
};

export default [
  {
    files: ["wiki/**/*.md", "**/README.md", "**/AGENTS.md"],
    plugins: { markdown, local: { rules: { "max-chars": maxChars } } },
    language: "markdown/gfm",
    languageOptions: { frontmatter: "yaml" },
    rules: { "local/max-chars": "error" },
  },
];
