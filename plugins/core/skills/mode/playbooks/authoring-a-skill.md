### Authoring a skill

**You own the skill's voice.**

1. Write or edit the `SKILL.md`, placed and registered as the repo's AGENTS.md says.
2. Validate the skill: frontmatter has `name` and `description`, referenced files exist, cross-skill links resolve.
3. Test cases if structural, per [Eval](eval.md). Skip if subjective.
4. Run [Opening a PR](opening-a-pr.md).

When in doubt, delete. Keep only prose that changes a decision, and leave out what an agent already knows. Tell it to do the thing and skip the reason. Explain only when the rule is confusing without one. Match tone to scope. Point at structural sources (types, READMEs, config) per [principle-encode-lessons-in-structure](../../principle-encode-lessons-in-structure/SKILL.md). Delegate to other skills by linked path. Don't restate them. A workflow you keep hitting but isn't captured → propose a new skill.

- How to use a tool goes in that tool's skill, not in the skills that call it.
- A skill stands on its own. Who starts it, and when, belongs to the caller.
- Write no exceptions. When a rule does not fit, fix the rule where it lives.

**Reply:** summary of the skill, key design decisions, validation notes.
