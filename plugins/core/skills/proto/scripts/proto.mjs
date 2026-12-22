#!/usr/bin/env node
// src/ から作った物。直す時は src/ を直して bun run build。src sha256: f766f56e1138398ffd399e0fe5fb66d6768f033338c966efac383585d8da2ee6
/*! js-tokens 10.0.3 (https://github.com/lydell/js-tokens)
The MIT License (MIT)

Copyright (c) 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025 Simon Lydell

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/
// cli/main.ts
import { copyFileSync, existsSync as existsSync3, mkdirSync, readFileSync as readFileSync2, readdirSync as readdirSync4, writeFileSync as writeFileSync3 } from "node:fs";
import { tmpdir as tmpdir2 } from "node:os";
import { dirname as dirname2, extname, join as join6, resolve } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
import { parseArgs } from "node:util";

// cli/bundle.ts
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join as join2, sep } from "node:path";
import { fileURLToPath } from "node:url";

// cli/markdown.ts
var ITEM = /^([a-z][\w-]*):\s+(.+)$/;
var KINDS = [
  ["code", /^```/],
  ["heading", /^#{1,6}\s/],
  ["table", /^\s*\|/],
  ["quote", /^>/],
  ["ol", /^\d+[.)]\s/],
  ["ul", /^[-*]\s/]
];
var kindOf = (line) => KINDS.find(([, test]) => test.test(line))?.[0] ?? "p";
var escape = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
var inline = (text) => escape(text).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\[([^\]]+)\]\((https?:[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
var join = (lines) => lines.map((l) => l.trim()).reduce((a, b) => a + (/[\x21-\x7e]$/.test(a) && /^[\x21-\x7e]/.test(b) ? " " : "") + b, "");
var cells = (line) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => inline(c.trim()));
var closes = (opening) => {
  const ticks = opening.match(/^`+/)?.[0].length ?? 0;
  return (line) => (line.match(/^(`+)\s*$/)?.[1]?.length ?? 0) >= ticks;
};
var titled = (text) => {
  const lines = text.split(/\r?\n/);
  let closed;
  for (const [i, line] of lines.entries()) {
    if (closed) {
      if (closed(line))
        closed = undefined;
      continue;
    }
    if (/^```/.test(line)) {
      closed = closes(line);
      continue;
    }
    const title = line.match(/^#\s+(.+?)\s*$/)?.[1];
    if (title)
      return [title, lines.toSpliced(i, 1).join(`
`)];
  }
  return ["", text];
};
var markdown = (text) => {
  const lines = text.split(/\r?\n/);
  const out = [];
  while (lines.length) {
    const line = lines[0] ?? "";
    if (!line.trim()) {
      lines.shift();
      continue;
    }
    const kind = kindOf(line);
    const take = (more) => {
      const got = lines.splice(0, 1);
      while (lines[0] !== undefined && more(lines[0]))
        got.push(...lines.splice(0, 1));
      return got;
    };
    const same = (l) => l.trim() !== "" && kindOf(l) === kind;
    if (kind === "code") {
      const end = closes(line);
      const body = take((l) => !end(l)).slice(1);
      lines.shift();
      out.push(`<pre>${escape(body.join(`
`))}</pre>`);
    } else if (kind === "heading") {
      lines.shift();
      out.push(`<h3>${inline(line.replace(/^#+\s+/, "").trim())}</h3>`);
    } else if (kind === "table") {
      const [head = [], ...rows] = take(same).filter((l) => !/^[\s|:-]+$/.test(l)).map(cells);
      out.push(`<table><tr>${head.map((c) => `<th>${c}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`);
    } else if (kind === "quote") {
      out.push(`<blockquote>${inline(join(take(same).map((l) => l.replace(/^>\s?/, ""))))}</blockquote>`);
    } else if (kind === "p") {
      out.push(`<p>${inline(join(take(same)))}</p>`);
    } else {
      const mark = kind === "ol" ? /^\d+[.)]\s/ : /^[-*]\s/;
      const items = [];
      for (const l of take((l) => same(l) || /^\s+\S/.test(l))) {
        if (mark.test(l))
          items.push([l.replace(mark, "")]);
        else
          items.at(-1)?.push(l.replace(/^\s+([-*]|\d+[.)])\s/, "• "));
      }
      out.push(`<${kind}>${items.map((item) => {
        const text = join(item);
        const [, id = "", body = text] = text.match(ITEM) ?? [];
        return `<li${id ? ` data-item="${id}"` : ""}>${inline(body)}</li>`;
      }).join("")}</${kind}>`);
    }
  }
  return out;
};

// node_modules/js-tokens/index.js
var HashbangComment;
var Identifier;
var JSXIdentifier;
var JSXPunctuator;
var JSXString;
var JSXText;
var KeywordsWithExpressionAfter;
var KeywordsWithNoLineTerminatorAfter;
var LineTerminatorSequence;
var MultiLineComment;
var Newline;
var NumericLiteral;
var Punctuator;
var RegularExpressionLiteral;
var SingleLineComment;
var StringLiteral;
var Template;
var TokensNotPrecedingObjectLiteral;
var TokensPrecedingExpression;
var WhiteSpace;
var jsTokens;
RegularExpressionLiteral = /\/(?![*\/])(?:\[(?:[^\]\\\n\r\u2028\u2029]+|\\.)*\]?|[^\/[\\\n\r\u2028\u2029]+|\\.)*(\/[$_\u200C\u200D\p{ID_Continue}]*|\\)?/yu;
Punctuator = /--|\+\+|=>|\.{3}|\??\.(?!\d)|(?:&&|\|\||\?\?|[+\-%&|^]|\*{1,2}|<{1,2}|>{1,3}|!=?|={1,2}|\/(?![\/*]))=?|[?~,:;[\](){}]/y;
Identifier = /(\x23?)(?=[$_\p{ID_Start}\\])(?:[$_\u200C\u200D\p{ID_Continue}]+|\\u[\da-fA-F]{4}|\\u\{[\da-fA-F]+\})+/yu;
StringLiteral = /(['"])(?:[^'"\\\n\r]+|(?!\1)['"]|\\(?:\r\n|[^]))*(\1)?/y;
NumericLiteral = /(?:0[xX][\da-fA-F](?:_?[\da-fA-F])*|0[oO][0-7](?:_?[0-7])*|0[bB][01](?:_?[01])*)n?|0n|[1-9](?:_?\d)*n|(?:(?:0(?!\d)|0\d*[89]\d*|[1-9](?:_?\d)*)(?:\.(?:\d(?:_?\d)*)?)?|\.\d(?:_?\d)*)(?:[eE][+-]?\d(?:_?\d)*)?|0[0-7]+/y;
Template = /[`}](?:[^`\\$]+|\\[^]|\$(?!\{))*(`|\$\{)?/y;
WhiteSpace = /[\t\v\f\ufeff\p{Zs}]+/yu;
LineTerminatorSequence = /\r?\n|[\r\u2028\u2029]/y;
MultiLineComment = /\/\*(?:[^*]+|\*(?!\/))*(\*\/)?/y;
SingleLineComment = /\/\/.*/y;
HashbangComment = /^#!.*/;
JSXPunctuator = /[<>.:={}]|\/(?![\/*])/y;
JSXIdentifier = /[$_\p{ID_Start}][$_\u200C\u200D\p{ID_Continue}-]*/yu;
JSXString = /(['"])(?:[^'"]+|(?!\1)['"])*(\1)?/y;
JSXText = /[^<>{}]+/y;
TokensPrecedingExpression = /^(?:[\/+-]|\.{3}|\?(?:InterpolationIn(?:JSX|Template)|NoLineTerminatorHere|NonExpressionParenEnd|UnaryIncDec))?$|[{}([,;<>=*%&|^!~?:]$/;
TokensNotPrecedingObjectLiteral = /^(?:=>|[;\]){}]|else|\?(?:NoLineTerminatorHere|NonExpressionParenEnd))?$/;
KeywordsWithExpressionAfter = /^(?:await|case|default|delete|do|else|in|instanceof|new|return|throw|typeof|void|yield)$/;
KeywordsWithNoLineTerminatorAfter = /^(?:break|continue|debugger|return|throw|yield)$/;
Newline = RegExp(LineTerminatorSequence.source);
jsTokens = function* (input, { jsx = false } = {}) {
  var braces, firstCodePoint, isExpression, lastIndex, lastSignificantToken, length, match, mode, nextLastIndex, nextLastSignificantToken, parenNesting, postfixIncDec, punctuator, stack;
  ({ length } = input);
  lastIndex = 0;
  lastSignificantToken = "";
  stack = [
    { tag: "JS" }
  ];
  braces = [];
  parenNesting = 0;
  postfixIncDec = false;
  if (match = HashbangComment.exec(input)) {
    yield {
      type: "HashbangComment",
      value: match[0]
    };
    lastIndex = match[0].length;
  }
  while (lastIndex < length) {
    mode = stack[stack.length - 1];
    switch (mode.tag) {
      case "JS":
      case "JSNonExpressionParen":
      case "InterpolationInTemplate":
      case "InterpolationInJSX":
        if (input[lastIndex] === "/" && (TokensPrecedingExpression.test(lastSignificantToken) || KeywordsWithExpressionAfter.test(lastSignificantToken))) {
          RegularExpressionLiteral.lastIndex = lastIndex;
          if (match = RegularExpressionLiteral.exec(input)) {
            lastIndex = RegularExpressionLiteral.lastIndex;
            lastSignificantToken = match[0];
            postfixIncDec = true;
            yield {
              type: "RegularExpressionLiteral",
              value: match[0],
              closed: match[1] !== undefined && match[1] !== "\\"
            };
            continue;
          }
        }
        Punctuator.lastIndex = lastIndex;
        if (match = Punctuator.exec(input)) {
          punctuator = match[0];
          nextLastIndex = Punctuator.lastIndex;
          nextLastSignificantToken = punctuator;
          switch (punctuator) {
            case "(":
              if (lastSignificantToken === "?NonExpressionParenKeyword") {
                stack.push({
                  tag: "JSNonExpressionParen",
                  nesting: parenNesting
                });
              }
              parenNesting++;
              postfixIncDec = false;
              break;
            case ")":
              parenNesting--;
              postfixIncDec = true;
              if (mode.tag === "JSNonExpressionParen" && parenNesting === mode.nesting) {
                stack.pop();
                nextLastSignificantToken = "?NonExpressionParenEnd";
                postfixIncDec = false;
              }
              break;
            case "{":
              Punctuator.lastIndex = 0;
              isExpression = !TokensNotPrecedingObjectLiteral.test(lastSignificantToken) && (TokensPrecedingExpression.test(lastSignificantToken) || KeywordsWithExpressionAfter.test(lastSignificantToken));
              braces.push(isExpression);
              postfixIncDec = false;
              break;
            case "}":
              switch (mode.tag) {
                case "InterpolationInTemplate":
                  if (braces.length === mode.nesting) {
                    Template.lastIndex = lastIndex;
                    match = Template.exec(input);
                    lastIndex = Template.lastIndex;
                    lastSignificantToken = match[0];
                    if (match[1] === "${") {
                      lastSignificantToken = "?InterpolationInTemplate";
                      postfixIncDec = false;
                      yield {
                        type: "TemplateMiddle",
                        value: match[0]
                      };
                    } else {
                      stack.pop();
                      postfixIncDec = true;
                      yield {
                        type: "TemplateTail",
                        value: match[0],
                        closed: match[1] === "`"
                      };
                    }
                    continue;
                  }
                  break;
                case "InterpolationInJSX":
                  if (braces.length === mode.nesting) {
                    stack.pop();
                    lastIndex += 1;
                    lastSignificantToken = "}";
                    yield {
                      type: "JSXPunctuator",
                      value: "}"
                    };
                    continue;
                  }
              }
              postfixIncDec = braces.pop();
              nextLastSignificantToken = postfixIncDec ? "?ExpressionBraceEnd" : "}";
              break;
            case "]":
              postfixIncDec = true;
              break;
            case "++":
            case "--":
              nextLastSignificantToken = postfixIncDec ? "?PostfixIncDec" : "?UnaryIncDec";
              break;
            case "<":
              if (jsx && (TokensPrecedingExpression.test(lastSignificantToken) || KeywordsWithExpressionAfter.test(lastSignificantToken))) {
                stack.push({ tag: "JSXTag" });
                lastIndex += 1;
                lastSignificantToken = "<";
                yield {
                  type: "JSXPunctuator",
                  value: punctuator
                };
                continue;
              }
              postfixIncDec = false;
              break;
            default:
              postfixIncDec = false;
          }
          lastIndex = nextLastIndex;
          lastSignificantToken = nextLastSignificantToken;
          yield {
            type: "Punctuator",
            value: punctuator
          };
          continue;
        }
        Identifier.lastIndex = lastIndex;
        if (match = Identifier.exec(input)) {
          lastIndex = Identifier.lastIndex;
          if (lastSignificantToken === "." || lastSignificantToken === "?.") {
            nextLastSignificantToken = "?PropertyName";
            postfixIncDec = true;
          } else if (lastSignificantToken === "break" || lastSignificantToken === "continue") {
            nextLastSignificantToken = lastSignificantToken;
            postfixIncDec = true;
          } else {
            nextLastSignificantToken = match[0];
            switch (match[0]) {
              case "for":
              case "if":
              case "while":
              case "with":
                nextLastSignificantToken = "?NonExpressionParenKeyword";
                break;
              case "await":
                if (lastSignificantToken === "?NonExpressionParenKeyword") {
                  nextLastSignificantToken = "?NonExpressionParenKeyword";
                }
            }
            postfixIncDec = !KeywordsWithExpressionAfter.test(match[0]);
          }
          lastSignificantToken = nextLastSignificantToken;
          yield {
            type: match[1] === "#" ? "PrivateIdentifier" : "IdentifierName",
            value: match[0]
          };
          continue;
        }
        StringLiteral.lastIndex = lastIndex;
        if (match = StringLiteral.exec(input)) {
          lastIndex = StringLiteral.lastIndex;
          lastSignificantToken = match[0];
          postfixIncDec = true;
          yield {
            type: "StringLiteral",
            value: match[0],
            closed: match[2] !== undefined
          };
          continue;
        }
        NumericLiteral.lastIndex = lastIndex;
        if (match = NumericLiteral.exec(input)) {
          lastIndex = NumericLiteral.lastIndex;
          lastSignificantToken = match[0];
          postfixIncDec = true;
          yield {
            type: "NumericLiteral",
            value: match[0]
          };
          continue;
        }
        Template.lastIndex = lastIndex;
        if (match = Template.exec(input)) {
          lastIndex = Template.lastIndex;
          lastSignificantToken = match[0];
          if (match[1] === "${") {
            lastSignificantToken = "?InterpolationInTemplate";
            stack.push({
              tag: "InterpolationInTemplate",
              nesting: braces.length
            });
            postfixIncDec = false;
            yield {
              type: "TemplateHead",
              value: match[0]
            };
          } else {
            postfixIncDec = true;
            yield {
              type: "NoSubstitutionTemplate",
              value: match[0],
              closed: match[1] === "`"
            };
          }
          continue;
        }
        break;
      case "JSXTag":
      case "JSXTagEnd":
        JSXPunctuator.lastIndex = lastIndex;
        if (match = JSXPunctuator.exec(input)) {
          lastIndex = JSXPunctuator.lastIndex;
          nextLastSignificantToken = match[0];
          switch (match[0]) {
            case "<":
              stack.push({ tag: "JSXTag" });
              break;
            case ">":
              stack.pop();
              if (lastSignificantToken === "/" || mode.tag === "JSXTagEnd") {
                nextLastSignificantToken = "?JSX";
                postfixIncDec = true;
              } else {
                stack.push({ tag: "JSXChildren" });
              }
              break;
            case "{":
              stack.push({
                tag: "InterpolationInJSX",
                nesting: braces.length
              });
              nextLastSignificantToken = "?InterpolationInJSX";
              postfixIncDec = false;
              break;
            case "/":
              if (lastSignificantToken === "<") {
                stack.pop();
                if (stack[stack.length - 1].tag === "JSXChildren") {
                  stack.pop();
                }
                stack.push({ tag: "JSXTagEnd" });
              }
          }
          lastSignificantToken = nextLastSignificantToken;
          yield {
            type: "JSXPunctuator",
            value: match[0]
          };
          continue;
        }
        JSXIdentifier.lastIndex = lastIndex;
        if (match = JSXIdentifier.exec(input)) {
          lastIndex = JSXIdentifier.lastIndex;
          lastSignificantToken = match[0];
          yield {
            type: "JSXIdentifier",
            value: match[0]
          };
          continue;
        }
        JSXString.lastIndex = lastIndex;
        if (match = JSXString.exec(input)) {
          lastIndex = JSXString.lastIndex;
          lastSignificantToken = match[0];
          yield {
            type: "JSXString",
            value: match[0],
            closed: match[2] !== undefined
          };
          continue;
        }
        break;
      case "JSXChildren":
        JSXText.lastIndex = lastIndex;
        if (match = JSXText.exec(input)) {
          lastIndex = JSXText.lastIndex;
          lastSignificantToken = match[0];
          yield {
            type: "JSXText",
            value: match[0]
          };
          continue;
        }
        switch (input[lastIndex]) {
          case "<":
            stack.push({ tag: "JSXTag" });
            lastIndex++;
            lastSignificantToken = "<";
            yield {
              type: "JSXPunctuator",
              value: "<"
            };
            continue;
          case "{":
            stack.push({
              tag: "InterpolationInJSX",
              nesting: braces.length
            });
            lastIndex++;
            lastSignificantToken = "?InterpolationInJSX";
            postfixIncDec = false;
            yield {
              type: "JSXPunctuator",
              value: "{"
            };
            continue;
        }
    }
    WhiteSpace.lastIndex = lastIndex;
    if (match = WhiteSpace.exec(input)) {
      lastIndex = WhiteSpace.lastIndex;
      yield {
        type: "WhiteSpace",
        value: match[0]
      };
      continue;
    }
    LineTerminatorSequence.lastIndex = lastIndex;
    if (match = LineTerminatorSequence.exec(input)) {
      lastIndex = LineTerminatorSequence.lastIndex;
      postfixIncDec = false;
      if (KeywordsWithNoLineTerminatorAfter.test(lastSignificantToken)) {
        lastSignificantToken = "?NoLineTerminatorHere";
      }
      yield {
        type: "LineTerminatorSequence",
        value: match[0]
      };
      continue;
    }
    MultiLineComment.lastIndex = lastIndex;
    if (match = MultiLineComment.exec(input)) {
      lastIndex = MultiLineComment.lastIndex;
      if (Newline.test(match[0])) {
        postfixIncDec = false;
        if (KeywordsWithNoLineTerminatorAfter.test(lastSignificantToken)) {
          lastSignificantToken = "?NoLineTerminatorHere";
        }
      }
      yield {
        type: "MultiLineComment",
        value: match[0],
        closed: match[1] !== undefined
      };
      continue;
    }
    SingleLineComment.lastIndex = lastIndex;
    if (match = SingleLineComment.exec(input)) {
      lastIndex = SingleLineComment.lastIndex;
      postfixIncDec = false;
      yield {
        type: "SingleLineComment",
        value: match[0]
      };
      continue;
    }
    firstCodePoint = String.fromCodePoint(input.codePointAt(lastIndex));
    lastIndex += firstCodePoint.length;
    lastSignificantToken = firstCodePoint;
    postfixIncDec = false;
    yield {
      type: mode.tag.startsWith("JSX") ? "JSXInvalid" : "Invalid",
      value: firstCodePoint
    };
  }
  return;
};
var js_tokens_default = jsTokens;

// cli/names.ts
var NAME = "--[^\\s:;,(){}\"'`$]+";
var lineOf = (text, at) => text.slice(0, at).split(`
`).length;
var apart = (a, b) => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (const [i, x] of [...a].entries())
    row = [...b].reduce((next, y, j) => [...next, Math.min(next[j] + 1, row[j + 1] + 1, row[j] + Number(x !== y))], [i + 1]);
  return row.at(-1);
};
var blank = (text) => text.replace(/[^\n]/g, " ");
var uncommented = (file, text) => file.endsWith(".css") ? text.replace(/"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|\/\*[\s\S]*?\*\//g, (part) => part.startsWith("/*") ? blank(part) : part) : [...js_tokens_default(text)].map(({ type, value }) => type.endsWith("Comment") ? blank(value) : type.includes("Template") ? value.replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, blank) : value).join("");
var defined = (file, code) => {
  const js = file.endsWith(".js");
  const text = code.replace(js ? /\[\s*[\w-]+\s*[~|^$*]?=\s*(?:"[^"\n]*"|'[^'\n]*')[^\]\n]*\]/g : /"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'/g, blank);
  const from = `(?<=(?:^|[{;${js ? "\"'`" : ""}]|\\}\\s)\\s*)`;
  return {
    names: [...text.matchAll(new RegExp(`${from}(${NAME})(?:\\s*:${js ? "|[\"'`]" : ""})|@property\\s+(${NAME})`, "g"))].map((m) => m[1] ?? m[2]),
    starts: js ? [...text.matchAll(new RegExp(`${from}(--[\\w-]*)\\$\\{`, "g"))].map((m) => m[1]) : []
  };
};
var strays = (sources) => {
  const all = Object.entries(sources).flatMap(([file, text]) => {
    if (!text || !/\.(css|js)$/.test(file))
      return [];
    const code = uncommented(file, text);
    return [{ file, code, home: file.match(/^screens\/[^/]+\//)?.[0], ...defined(file, code) }];
  });
  return all.flatMap(({ file, code, home }) => {
    const near = all.filter((one) => !one.home || one.home === home);
    const names = [...new Set(near.flatMap((one) => one.names))];
    const starts = near.flatMap((one) => one.starts);
    const told = new Set;
    return [...code.matchAll(new RegExp(`var\\(\\s*(${NAME})\\s*\\)`, "g"))].flatMap((m) => {
      const name = m[1];
      if (names.includes(name) || starts.some((start) => name.startsWith(start)) || told.has(name))
        return [];
      told.add(name);
      const [best] = names.map((other) => ({ other, far: apart(name, other) })).filter(({ far }) => far <= Math.max(1, Math.floor((name.length - 2) / 3))).sort((a, b) => a.far - b.far);
      return [`${file}: line ${lineOf(code, m.index)}: ${name} is not defined${best ? `. Did you mean ${best.other}?` : ""}`];
    });
  });
};

// cli/bundle.ts
var SKILL = join2(dirname(fileURLToPath(import.meta.url)), "..");
var read = (file) => existsSync(file) ? readFileSync(file, "utf8") : "";
var TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", ico: "image/x-icon" };
var json = (value) => JSON.stringify(value).replace(/</g, "\\u003c");
var script = (code, name) => `<script>${code.replace(/<\/script/gi, "<\\/script")}
//# sourceURL=${name}</script>`;
var SEALED = (own) => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src ${own}">`;
var sealed = (dir, served) => bundle(dir, served).replace('<meta charset="utf-8">', (head) => `${head}
${SEALED(served ? "'self'" : "'none'")}`);
var bundle = (dir, served) => {
  const problems = [];
  const inside = (file) => {
    const path = join2(dir, file);
    if (!existsSync(path) || realpathSync(path).startsWith(realpathSync(dir) + sep))
      return true;
    const problem = `${file}: not read (a link to outside the folder)`;
    if (!problems.includes(problem))
      problems.push(problem);
    return false;
  };
  const at = (file) => inside(file) ? read(join2(dir, file)) : "";
  const list = (path) => existsSync(join2(dir, path)) ? readdirSync(join2(dir, path), { withFileTypes: true }).filter((d) => !/^[._]/.test(d.name)).sort((a, b) => a.name < b.name ? -1 : 1) : [];
  const files = (path, ext) => list(path).filter((d) => d.isFile() && d.name.endsWith(ext)).map((d) => `${path}/${d.name}`);
  const images = Object.fromEntries(list("images").flatMap(({ name }) => {
    const type = TYPES[name.split(".").at(-1)?.toLowerCase() ?? ""];
    return type && inside(`images/${name}`) ? [[name, `data:${type};base64,${readFileSync(join2(dir, "images", name)).toString("base64")}`]] : [];
  }));
  const features = list("screens").filter((d) => d.isDirectory()).map((d) => d.name);
  const featureOf = (id) => {
    const names = list(`screens/${id}`).map((d) => d.name).filter((name) => !["screen.js", "flow.js"].includes(name));
    problems.push(...names.filter((name) => !name.endsWith(".md")).map((name) => `screens/${id}/${name}: not read (only screen.js, flow.js and *.md go here; put styles in static styles in screen.js)`));
    const items = {};
    const docs = names.filter((name) => name.endsWith(".md")).map((name) => {
      const file = `screens/${id}/${name}`;
      const text = at(file);
      text.split(`
`).forEach((line, i) => {
        if (line.includes("TODO"))
          problems.push(`${file}: line ${i + 1}: TODO left`);
      });
      const [title, rest] = titled(text);
      const body = markdown(rest);
      for (const [, item = "", words = ""] of body.join("").matchAll(/<li data-item="([^"]+)">(.*?)<\/li>/g)) {
        if (Object.hasOwn(items, item))
          problems.push(`${file}: item "${item}:" appears twice in screens/${id}/`);
        items[item] = words.replace(/<[^>]+>/g, "").replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code));
      }
      return { name, title: title || name.replace(/\.md$/, ""), headed: Boolean(title), body };
    });
    return [
      script(`protoDocs(${json({ id, items, docs })})`, `screens/${id}/*.md`),
      ...["flow.js", "screen.js"].map((file) => script(`{${at(`screens/${id}/${file}`)}
}`, `screens/${id}/${file}`))
    ];
  };
  const scripts = features.flatMap(featureOf);
  const used = [
    "proto.js",
    ...["tokens", "components"].flatMap((path) => files(path, ".css")),
    ...files("components", ".js"),
    ...features.flatMap((id) => list(`screens/${id}`).filter((d) => /^(screen\.js|flow\.js|.+\.md)$/.test(d.name)).map((d) => `screens/${id}/${d.name}`))
  ];
  const sources = { ...Object.fromEntries(used.map((file) => [file, at(file)])), ...Object.fromEntries(Object.keys(images).map((file) => [`images/${file}`, null])) };
  problems.push(...strays(sources));
  const css = (path) => files(path, ".css").map(at).join(`
`);
  const viewer = (file) => read(join2(SKILL, "assets", file));
  return viewer("index.html").replace("/* viewer.css */", () => viewer("viewer.css")).replace("<!-- scripts -->", () => [
    script(`window.protoProblems = ${json(problems)}; window.protoCss = ${json({ tokens: css("tokens"), shared: css("components") })}; window.protoImages = ${json(images)}; window.protoFiles = ${json(sources)};${served === undefined ? "" : ` window.protoServed = ${json(served)};`}`, "proto.mjs"),
    script(viewer("viewer.js"), "viewer.js"),
    ...["proto.js", ...files("components", ".js")].map((file) => script(at(file), file)),
    ...scripts
  ].join(`
`));
};

// cli/chrome.ts
import { spawn } from "node:child_process";
import { accessSync, constants, existsSync as existsSync2, mkdtempSync, readdirSync as readdirSync2, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, join as join3 } from "node:path";
import { pathToFileURL } from "node:url";

// cli/fail.ts
class Refusal extends Error {
}
var fail = (message) => {
  throw new Refusal(message);
};

// cli/chrome.ts
var usable = (path) => {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
};
var findChrome = () => {
  if (process.env.CHROME_PATH)
    return process.env.CHROME_PATH;
  const downloaded = [join3(homedir(), "Library/Caches/ms-playwright"), join3(homedir(), ".cache/ms-playwright"), "/opt/pw-browsers"].flatMap((root) => existsSync2(root) ? readdirSync2(root).filter((d) => d.startsWith("chromium-")).sort().reverse().flatMap((d) => [
    join3(root, d, "chrome-linux64/chrome"),
    join3(root, d, "chrome-linux/chrome"),
    ...["arm64", "x64"].map((cpu) => join3(root, d, `chrome-mac-${cpu}/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`))
  ]) : []);
  return [
    ...["Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser"].map((name) => `/Applications/${name}.app/Contents/MacOS/${name}`),
    ...(process.env.PATH ?? "").split(delimiter).flatMap((dir) => ["google-chrome", "google-chrome-stable", "chromium"].map((name) => join3(dir, name))),
    ...downloaded
  ].find(usable) ?? fail("Chrome or Chromium not found. Set CHROME_PATH to the executable");
};
var browse = async (source, work) => {
  const program = findChrome();
  const profile = mkdtempSync(join3(tmpdir(), "proto-"));
  const chrome = spawn(program, [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--hide-scrollbars",
    ...process.getuid?.() === 0 ? ["--no-sandbox"] : [],
    "about:blank"
  ], { stdio: ["ignore", "ignore", "pipe"] });
  const gone = new Promise((done) => {
    chrome.once("exit", done);
    chrome.once("error", done);
  });
  let socket;
  try {
    writeFileSync(join3(profile, "index.html"), source);
    const endpoint = await new Promise((done, stop) => {
      let said = "";
      const refuse = (why = "unknown reason") => {
        try {
          fail(`Could not start Chrome: ${why}`);
        } catch (error) {
          stop(error);
        }
      };
      chrome.stderr.on("data", (chunk) => {
        said += chunk;
        const found = said.match(/DevTools listening on (ws:\S+)/)?.[1];
        if (found)
          done(found);
      });
      chrome.once("error", (error) => refuse(error.message));
      chrome.once("exit", () => refuse(said.trim().split(`
`).at(-1)));
      setTimeout(() => refuse("no answer after 30 seconds"), 30000).unref();
    });
    const wire = socket = new WebSocket(endpoint);
    await new Promise((done, stop) => {
      wire.onopen = () => done();
      wire.onerror = () => stop(new Error("Could not connect to Chrome"));
    });
    const waiting = new Map;
    const errors = [];
    let count = 0;
    wire.onmessage = ({ data }) => {
      const { id, result, error, params } = JSON.parse(String(data));
      if (id) {
        if (error)
          waiting.get(id)?.stop(new Error(error.message));
        else
          waiting.get(id)?.done(result);
        waiting.delete(id);
      } else if (params?.exceptionDetails) {
        const { exception, text, url = "", lineNumber } = params.exceptionDetails;
        errors.push((/\.js$/.test(url) ? `${url} line ${lineNumber + 1}: ` : "") + ((exception?.description ?? text).split(`
`)[0] ?? ""));
      } else if (params?.entry?.level === "error")
        errors.push(`${params.entry.text} ${params.entry.url ?? ""}`.trim());
    };
    const lost = () => new Error("Chrome stopped before it answered");
    wire.onclose = () => {
      for (const { stop } of waiting.values())
        stop(lost());
      waiting.clear();
    };
    const call = (method, params = {}, sessionId) => new Promise((done, stop) => {
      if (wire.readyState !== WebSocket.OPEN)
        return stop(lost());
      waiting.set(count += 1, { done, stop });
      wire.send(JSON.stringify({ id: count, method, params, sessionId }));
    });
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const send = (method, params) => call(method, params, sessionId);
    const kit = async (name, ...args) => {
      const { result, exceptionDetails } = await send("Runtime.evaluate", {
        expression: `window.protoKit.then((kit) => kit.${name}(${args.map((a) => JSON.stringify(a)).join()}))`,
        awaitPromise: true,
        returnByValue: true
      });
      if (exceptionDetails)
        fail([(exceptionDetails.exception?.description ?? exceptionDetails.text).replace(/^Error: /, "").replace(/\n\s+at [^]*$/, ""), ...errors].join(`
`));
      return result.value;
    };
    await Promise.all(["Runtime.enable", "Log.enable", "Page.enable"].map((method) => send(method)));
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: pathToFileURL(join3(profile, "index.html")).href });
    for (let n = 0;!(await send("Runtime.evaluate", { expression: "Boolean(window.protoKit)" })).result.value; n += 1) {
      if (n > 200)
        fail(["Could not load viewer.js", ...errors].join(`
`));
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

// cli/notes.ts
import { randomUUID } from "node:crypto";
import { appendFileSync, closeSync, openSync, renameSync, unlinkSync, writeFileSync as writeFileSync2 } from "node:fs";
import { join as join4 } from "node:path";
var FILE = ".comments.json";
var isNote = (n) => typeof n === "object" && n !== null && ["id", "anchor", "text"].every((key) => typeof Reflect.get(n, key) === "string");
var notesOf = (dir) => {
  try {
    const saved = JSON.parse(read(join4(dir, FILE)) || "[]");
    if (Array.isArray(saved))
      return saved.filter(isNote);
  } catch {}
  return fail(`${join4(dir, FILE)} is unreadable. Fix or delete it`);
};
var isReply = (r) => typeof r === "object" && r !== null && ["id", "text"].every((key) => typeof Reflect.get(r, key) === "string" && Reflect.get(r, key));
var pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
var change = (dir, by) => {
  const file = join4(dir, FILE);
  const lock = `${file}.lock`;
  for (let left = 100;; left -= 1) {
    try {
      closeSync(openSync(lock, "wx"));
      break;
    } catch (error) {
      if (error.code !== "EEXIST")
        throw error;
      if (!left)
        fail(`${lock} exists, so another proto is writing. If none is running, delete it`);
      pause(20);
    }
  }
  try {
    writeFileSync2(`${file}.tmp`, `${JSON.stringify(by(notesOf(dir)), null, 2)}
`);
    renameSync(`${file}.tmp`, file);
  } finally {
    unlinkSync(lock);
  }
};
var put = (dir, { id, anchor, text }) => change(dir, (notes) => {
  const old = notes.find((n) => n.id === id);
  const note = { id, anchor, text, ...old?.replies && { replies: old.replies } };
  return old ? notes.map((n) => n === old ? note : n) : [...notes, note];
});
var added = (n, reply) => {
  if (n.replies?.some((r) => r.id === reply.id))
    return n;
  const { done, ...open } = n;
  return { ...open, ...done && reply.by === "agent" && { done }, replies: [...n.replies ?? [], reply] };
};
var answer = (dir, { id, anchor, text }, { id: own, text: said }) => change(dir, (notes) => {
  const reply = { id: own, by: "person", text: said };
  return notes.some((n) => n.id === id) ? notes.map((n) => n.id === id ? added(n, reply) : n) : [...notes, added({ id, anchor, text }, reply)];
});
var known = (notes, ids) => {
  for (const id of ids)
    if (!notes.some((n) => n.id === id))
      fail(`No comment ${id}`);
};
var reply = (dir, id, text) => {
  if (!id || !text.trim())
    return fail('Missing id or text: comments reply <id> "<text>"');
  change(dir, (notes) => {
    known(notes, [id]);
    return notes.map((n) => n.id === id ? added(n, { id: randomUUID(), by: "agent", text: text.trim() }) : n);
  });
};
var drop = (dir, id) => change(dir, (notes) => notes.filter((n) => n.id !== id));
var finish = (dir, ids) => {
  if (!ids.length)
    fail("Missing id: comments done <id>");
  change(dir, (notes) => {
    known(notes, ids);
    return notes.map((n) => ids.includes(n.id) ? { ...n, done: true } : n);
  });
};
var ignore = (dir, names) => {
  const file = join4(dir, ".gitignore");
  const now = read(file);
  const more = names.filter((name) => !now.split(/\r?\n/).includes(name));
  if (more.length)
    appendFileSync(file, `${now && !now.endsWith(`
`) ? `
` : ""}${more.join(`
`)}
`);
};

// cli/serve.ts
import { createHash } from "node:crypto";
import { readdirSync as readdirSync3, realpathSync as realpathSync2, statSync } from "node:fs";
import { createServer } from "node:http";
import { join as join5 } from "node:path";
var PORT = 4680;
var LIMIT = 1e5;
var versionOf = (dir) => readdirSync3(dir, { withFileTypes: true }).filter((d) => !d.name.startsWith(".")).map((d) => {
  const path = join5(dir, d.name);
  return d.isDirectory() ? `${d.name}/(${versionOf(path)})` : `${d.name}${statSync(path).mtimeMs}`;
}).join("|");
var bodyOf = async (req) => {
  let text = "";
  req.setEncoding("utf8");
  for await (const part of req)
    if ((text += part).length > LIMIT)
      throw new Error("Too long");
  return JSON.parse(text);
};
var serve = async (dir, asked) => {
  const port = asked === undefined ? PORT : Number(asked);
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    fail("--port must be a number up to 65535");
  const project = createHash("sha256").update(realpathSync2(dir)).digest("hex").slice(0, 16);
  const server = createServer(async (req, res) => {
    const send = (status, type, body) => res.writeHead(status, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store" }).end(body);
    const state = () => send(200, "application/json", JSON.stringify({ version: versionOf(dir), notes: notesOf(dir) }));
    try {
      const { port: own } = server.address();
      if (![`localhost:${own}`, `127.0.0.1:${own}`].includes(req.headers.host ?? ""))
        return send(403, "text/plain", "Only available on this computer");
      const path = (req.url ?? "/").split("?")[0];
      if (req.method === "GET" && path === "/")
        return send(200, "text/html", sealed(dir, { project, version: versionOf(dir) }));
      if (path === "/comments" && req.headers["x-proto-project"] !== project)
        return send(409, "text/plain", "This page belongs to another prototype");
      if (req.method === "GET" && path === "/comments")
        return state();
      if (req.method === "POST" && path === "/comments") {
        if (req.headers["content-type"] !== "application/json")
          return send(415, "text/plain", "Send JSON");
        const note = await bodyOf(req).catch(() => {
          return;
        });
        if (!isNote(note))
          return send(400, "text/plain", "id, anchor and text are required");
        const told = Reflect.get(note, "reply");
        if (told !== undefined) {
          if (!isReply(told))
            return send(400, "text/plain", "reply needs id and text");
          answer(dir, note, told);
        } else if (note.text)
          put(dir, note);
        else
          drop(dir, note.id);
        return state();
      }
      return send(404, "text/plain", "Not found");
    } catch (error) {
      return send(500, "text/plain", error instanceof Error ? error.message : String(error));
    }
  });
  const listen = (at) => new Promise((done, failed) => {
    server.once("error", failed).listen(at, "127.0.0.1", () => {
      server.off("error", failed);
      done();
    });
  });
  await listen(port).catch((error) => {
    if (error.code !== "EADDRINUSE")
      throw error;
    return asked === undefined ? listen(0) : fail(`Port ${port} is in use`);
  });
  ignore(dir, [".comments.json"]);
  console.log(`http://localhost:${server.address().port}/`);
};

// cli/templates.ts
var PROJECT_JS = (title, breakpoints, icon) => `// App name, breakpoints and conditions
window.APP = {
  title: ${JSON.stringify(title)},${icon ? `
  icon: ${JSON.stringify(icon)},` : ""}

  // Screen sizes to view each screen at. The first is the usual one
  breakpoints: { ${breakpoints.map(([name, w, h]) => `${name}: [${w}, ${h}]`).join(", ")} },

  // Conditions each screen can be viewed under. The first is the usual one. CSS can match the picked name: :host([data-theme="dark"])
  conditions: {
    theme: { light: { title: "Light" }, dark: { title: "Dark" } },
  },
};
`;
var TOKENS_CSS = `/* The app can import this file as it is: :root is for the app, :host for the screens here */
:root, :host { color-scheme: light; --ground: #fff; --ink: #1a1a1a; background: var(--ground); color: var(--ink); font: 16px/1.6 system-ui, sans-serif; }
:root[data-theme="dark"], :host([data-theme="dark"]) { color-scheme: dark; --ground: #161616; --ink: #f2f2f2; }
`;
var REQUIREMENTS_MD = `# Requirements

TODO: who has trouble, and when

- first: TODO one sentence that can be answered yes or no
`;
var FLOW_JS = (title) => `flow({
  title: ${JSON.stringify(title)},
  nodes: {
    open: { as: "Open the screen", state: { pressed: false } },
    pressed: { from: "open", click: "#press", as: "Press the button", state: { pressed: true } },
  },
});
`;
var SCREEN_JS = (id) => `customElements.define("screen-${id}", class extends LitElement {
  static properties = { pressed: {} };

  render() {
    return html\`
      <main>
        <button id="press" data-meets="first" @click=\${() => { this.pressed = true; }}>\${this.pressed ? "Pressed" : "Press"}</button>
      </main>\`;
  }

  static styles = css\`
    main { padding: 24px; }
  \`;
});
`;

// cli/main.ts
var HELP = `Usage: proto.mjs <command> [options]

  man [topic]         Read how to write things. Without a topic: the overview and the topics

  create app [dir]    Create a prototype (default: design)
                        --title <app name>
                        --breakpoints <name=width x height,...> (default: sp=390x780,tablet=768x1024,pc=1280x800)
                          the first is the usual one; sp, tablet and pc can be given by name alone, like pc,sp
                        --icon <image file or emoji> (the app icon, shown in the browser tab too)
  create feature <id> Create a feature in screens/<id>/ of the prototype (1 folder = 1 feature)
                        --title <feature name>

  tree [id]           List the items in the documents and the ref of each screen
                        --json
  diagnostics         Run every step in the flows under each condition and check the result. Exits 1 if there is a problem
  render <ref>        Take a PNG
                        -o, --output <file>  --context <condition or choice>=<value> (repeatable)  --scale <number> (default: 1)
  build               Write one HTML file
                        -o, --output <file> (default: .build/index.html)
  serve               Print a local URL and run until stopped. Open pages follow file changes, and comments are saved in the project
                        --port <number> (default: 4680, or a free port if it is taken)
  comments            List open comments: id, anchor, text and replies
                        --json
  comments reply <id> "<text>"
                      Reply to a comment. It stays open
  comments done <id>  Resolve comments (one or more ids)
  brief <id>          Print what is needed to build and check a feature, with the agreed choices only

  A ref is strike for the flow, strike/struck for a screen, strike/struck?undo=B for a screen of another choice.
  Add a selector for one element: 'strike/struck #restore' (the same form as a comment anchor)

  Every command but create app uses the current directory, or design under it. Use --dir <dir> for another one.
  If Chrome is not found, set CHROME_PATH to the executable.`;
var { values: opt, positionals: [command, target, ...rest] } = (() => {
  try {
    return parseArgs({ allowPositionals: true, options: {
      dir: { type: "string" },
      title: { type: "string" },
      icon: { type: "string" },
      breakpoints: { type: "string", default: "sp,tablet,pc" },
      output: { type: "string", short: "o" },
      context: { type: "string", multiple: true, default: [] },
      scale: { type: "string", default: "1" },
      port: { type: "string" },
      json: { type: "boolean" },
      help: { type: "boolean", short: "h" }
    } });
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(2);
  }
})();
var place = () => [opt.dir ?? ".", ...opt.dir ? [] : ["design"]].map((d) => resolve(d)).find((d) => existsSync3(join6(d, "proto.js"))) ?? fail(`${resolve(opt.dir ?? ".")} has no prototype (proto.js). Run create app first`);
var save = (file, body) => {
  mkdirSync(dirname2(file), { recursive: true });
  writeFileSync3(file, body);
  console.log(file);
};
var man = () => {
  const pages = join6(SKILL, "man");
  const topics = readdirSync4(pages).map((file) => file.replace(/\.md$/, "")).sort();
  const topic = target ?? "index";
  if (!topics.includes(topic))
    fail(`No man page for ${topic}. Topics: ${topics.filter((t) => t !== "index").join(", ")}`);
  console.log(readFileSync2(join6(pages, `${topic}.md`), "utf8").trim());
};
var iconFor = (dir, icon) => {
  const from = resolve(icon);
  if (!existsSync3(from))
    return /[./\\]/.test(icon) ? fail(`${icon} does not exist`) : icon;
  const ext = extname(from).slice(1).toLowerCase();
  if (!Object.hasOwn(TYPES, ext))
    fail(`--icon must be an emoji or one of ${Object.keys(TYPES).join(", ")}`);
  const name = `icon.${ext}`;
  const to = join6(dir, "images", name);
  if (existsSync3(to) && to !== from)
    fail(`${to} already exists`);
  mkdirSync(dirname2(to), { recursive: true });
  if (to !== from)
    copyFileSync(from, to);
  return name;
};
var SIZES = { sp: [390, 780], tablet: [768, 1024], pc: [1280, 800] };
var createApp = () => {
  const dir = resolve(rest[0] ?? opt.dir ?? "design");
  const sizes = opt.breakpoints.split(",").map((one) => {
    const [, name = "", w, h] = one.trim().match(/^([a-z][a-z0-9]*)(?:=(\d+)x(\d+))?$/) ?? [];
    const [width, height] = w && h ? [Number(w), Number(h)] : SIZES[name] ?? fail(`--breakpoints: cannot read "${one}". Write it like sp=390x780,pc=1280x800`);
    return [name, width, height];
  });
  if (new Set(sizes.map(([name]) => name)).size < sizes.length)
    fail("--breakpoints: a name appears twice");
  if (existsSync3(join6(dir, "proto.js")))
    fail(`${dir} is already a prototype`);
  const icon = opt.icon ? iconFor(dir, opt.icon) : undefined;
  mkdirSync(join6(dir, "tokens"), { recursive: true });
  writeFileSync3(join6(dir, "proto.js"), PROJECT_JS(opt.title ?? "Prototype", sizes, icon));
  if (!existsSync3(join6(dir, "tokens/colors.css")))
    writeFileSync3(join6(dir, "tokens/colors.css"), TOKENS_CSS);
  ignore(dir, [".build/", ".comments.json"]);
  console.log(`Created ${dir}
Next: create feature <id> --title "<feature name>"`);
};
var createFeature = () => {
  const id = rest[0] ?? "";
  if (!/^[a-z][a-z0-9-]*$/.test(id))
    fail("Use lowercase letters, digits and hyphens for the id");
  const dir = join6(place(), "screens", id);
  if (existsSync3(dir))
    fail(`${dir} already exists`);
  mkdirSync(dir, { recursive: true });
  writeFileSync3(join6(dir, "requirements.md"), REQUIREMENTS_MD);
  writeFileSync3(join6(dir, "flow.js"), FLOW_JS(opt.title ?? id));
  writeFileSync3(join6(dir, "screen.js"), SCREEN_JS(id));
  console.log(`Created ${dir}`);
};
var create = () => target === "app" ? createApp() : target === "feature" ? createFeature() : fail("Say what to create: create app [dir] or create feature <id>");
var build = () => save(resolve(opt.output ?? join6(place(), ".build/index.html")), bundle(place()));
var comments = () => {
  if (target === "done")
    return finish(place(), rest);
  if (target === "reply")
    return reply(place(), rest[0], rest.slice(1).join(" "));
  if (target)
    fail(`Unknown: comments ${target}. Use comments, comments reply <id> "<text>" or comments done <id>`);
  const left = notesOf(place()).filter((n) => !n.done);
  if (opt.json)
    return console.log(JSON.stringify(left, null, 2));
  console.log(left.map((n) => `${n.id}  ${n.anchor}
${[n.text, ...(n.replies ?? []).map((r) => `${r.by}: ${r.text}`)].map((text) => text.replace(/^/gm, "  ")).join(`
`)}`).join(`

`) || "No open comments");
};
var tree = () => browse(sealed(place()), async ({ kit }) => {
  const { features, ...app } = await kit("tree");
  const shown = target ? features.filter((p) => p.id === target) : features;
  if (target && !shown.length)
    fail(`screens/${target} does not exist`);
  if (opt.json)
    return console.log(JSON.stringify({ ...app, features: shown }, null, 2));
  console.log(`${app.title}
conditions: ${Object.entries(app.conditions).map(([axis, names]) => `${axis}=${names.join("|")}`).join("  ") || "none"}`);
  for (const p of shown) {
    console.log(`
${p.id}  ${p.title}`);
    for (const [id, text] of Object.entries(p.items))
      console.log(`  ${id}: ${text}  → ${(p.screens.find((s) => s.proves.includes(id)) ?? p.screens.find((s) => s.meets.includes(id)))?.ref ?? "no element"}`);
    for (const [id, options] of Object.entries(p.choices))
      console.log(`  choice ${id}: ${Object.entries(options).map((one) => one.join(" ")).join(" | ")}${p.agreed[id] ? ` (agreed: ${p.agreed[id]})` : ""}`);
    for (const flow of new Set(p.screens.map((s) => s.flow))) {
      if (flow)
        console.log(`  flow: ${flow}`);
      let [group, option] = ["", ""];
      for (const s of p.screens)
        if (s.flow === flow) {
          const { under } = s;
          const edge = flow ? "    " : "  ";
          if (under && under.no !== group)
            console.log(`${edge}${under.no} ${under.as}`);
          if (under && under.no + under.o !== option)
            console.log(`${edge}  ${under.o}. ${under.title}`);
          [group, option] = under ? [under.no, under.no + under.o] : ["", ""];
          console.log(`${edge}${under ? "    " : ""}${under ? s.no.replace(/^.*\./, "") + "." : s.no} ${s.ref}  ${s.as}${s.from ? ` (from ${s.from})` : ""}`);
        }
    }
  }
});
var brief = () => browse(sealed(place()), async ({ kit }) => {
  if (!target)
    return fail("Missing id. Run tree to list them");
  const { title, choices, items, rules, flow } = await kit("brief", target);
  const at = join6(place(), "screens", target);
  const docs = readdirSync4(at).filter((file) => file.endsWith(".md")).sort().map((file) => read(join6(at, file)).split(/\r?\n/).filter((line) => !/^[-*]\s+[a-z][\w-]*:\s/.test(line)).join(`
`).replace(/^(?=#+ )/gm, "##").replace(/\n{3,}/g, `

`).trim());
  const part = (heading, lines) => lines.length ? `## ${heading}

${lines.map((line) => `- ${line}`).join(`
`)}` : "";
  console.log([
    `# ${title}`,
    `Keep to Requirements and Rules. Flow is a working example; its names and numbers are samples. Behavior, spacing and colors not listed here are placeholders, so follow how the product works today. If you hit a case that is not covered, write down what you decided.
To see a screen: node ${fileURLToPath2(import.meta.url)} render ${target}/<screen> --dir ${place()} -o <file>.png`,
    part("Agreed choices", choices),
    part("Requirements and how to check them", items),
    part("Rules", rules),
    `## Flow

[ ] can be pressed. + and - are what appeared and disappeared since the previous screen.

${flow.join(`
`)}`,
    ...docs.length ? [`## Background

Written before the choices were made. Read it for the reasons and the situations of use.`, ...docs] : []
  ].filter(Boolean).join(`

`));
});
var diagnostics = () => browse(sealed(place()), async ({ kit, errors }) => {
  const found = new Set([...await kit("check"), ...errors]);
  for (const problem of found)
    console.log(problem);
  if (found.size)
    process.exitCode = 1;
  else
    console.log("No problems");
});
var render = () => browse(sealed(place()), async ({ kit, send }) => {
  if (!target)
    return fail("Missing ref. Run tree to list them");
  const { features, ...app } = await kit("tree");
  const choices = features.find((p) => p.id === target.split(/[/? ]/)[0])?.choices ?? {};
  const conditions = { ...app.conditions, ...Object.fromEntries(Object.entries(choices).map(([id, options]) => [id, Object.keys(options)])) };
  for (const pair of opt.context) {
    const [axis = "", name = ""] = pair.split("=");
    if (!conditions[axis]?.includes(name))
      fail(`Unknown --context ${pair}. Available: ${Object.entries(conditions).map(([a, names]) => `${a}=${names.join("|")}`).join("  ")}`);
  }
  const scale = Number(opt.scale);
  if (!(scale > 0 && scale <= 4))
    fail("--scale must be a number up to 4");
  const box = await kit("show", target, opt.context.join("&"));
  await send("Emulation.setDeviceMetricsOverride", { width: Math.ceil(box.x + box.width), height: Math.ceil(box.y + box.height), deviceScaleFactor: 1, mobile: false });
  await kit("settled");
  const { data } = await send("Page.captureScreenshot", { clip: { ...box, scale }, captureBeyondViewport: true });
  save(resolve(opt.output ?? join6(tmpdir2(), `${[target, ...opt.context].join("-").replace(/[^\w=-]+/g, "-")}.png`)), Buffer.from(data, "base64"));
});
var commands = { man, create, tree, brief, diagnostics, render, build, comments, serve: () => serve(place(), opt.port) };
var run = command === undefined ? undefined : commands[command];
if (opt.help || !command)
  console.log(HELP);
else if (!run) {
  console.error(`Unknown command: ${command}

${HELP}`);
  process.exitCode = 2;
} else
  try {
    await run();
  } catch (error) {
    console.error(error instanceof Refusal ? error.message : error);
    process.exitCode = 1;
  }
