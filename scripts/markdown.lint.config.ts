import lock from "../.agents/skillctrl/lock.json";
import base from "../plugins/core/skills/project-setup/assets/lint/markdown.lint.config.ts";

// upstream から取り込んだ skill は、短くしても次の更新で長さが戻る
const upstream = Object.keys({ ...lock.upstreams, ...lock.acceptedHashes });

export default base.map((config) => ({
  ...config,
  files: ["**/README.md", "**/AGENTS.md", "plugins/*/skills/*/SKILL.md"],
  ignores: ["plugins/*/skills/*/references/**", ...upstream.map((name) => `plugins/*/skills/${name}/SKILL.md`)],
}));
