---
name: domain-modeling
description: Build and sharpen a project's domain model. Use when discussing codebase terminology, writing or editing the Glossary section of AGENTS.md, or writing the model as strict TS types and visualizing aggregates, types, tables, and the API as one HTML page.
disable-model-invocation: true
---

# Domain Modeling

Actively build and sharpen the project's domain model as you design. This is the *active* discipline: challenging terms, inventing edge-case scenarios, and writing the glossary down the moment terms crystallise. (Merely *reading* the Glossary for vocabulary is not this skill: that's a one-line habit any skill can do. This skill is for when you're changing the model, not just consuming it.)

## File structure

```
/
├── AGENTS.md          ← `## Glossary` section is the glossary
└── src/
```

The glossary lives in `AGENTS.md` because it is the one file every session reads unconditionally; a separate glossary file would only be read when someone remembers to. Create things lazily: add the `## Glossary` section when the first term is resolved. If `AGENTS.md` itself does not exist, create it at the repo root.

## During the session

### Challenge against the glossary

When the user uses a term that conflicts with the existing language in the Glossary, call it out immediately. "Your glossary defines 'cancellation' as X, but you seem to mean Y. Which is it?"

### Sharpen fuzzy language

When the user uses vague or overloaded terms, propose a precise canonical term. "You're saying 'account': do you mean the Customer or the User? Those are different things."

### Discuss concrete scenarios

When domain relationships are being discussed, stress-test them with specific scenarios. Invent scenarios that probe edge cases and force the user to be precise about the boundaries between concepts.

### Cross-reference with code

When the user states how something works, check whether the code agrees. If you find a contradiction, surface it: "Your code cancels entire Orders, but you just said partial cancellation is possible. Which is right?"

### Update the Glossary inline

When a term is resolved, update the `## Glossary` section of `AGENTS.md` right there. Don't batch these up: capture them as they happen. Use the term format in [references/glossary-format.md](references/glossary-format.md).

The Glossary should be totally devoid of implementation details. Do not treat it as a spec, a scratch pad, or a repository for implementation decisions. It is a glossary and nothing else. Other sections of `AGENTS.md` are not touched by this skill.

### Leave decisions in the PR

When a hard-to-reverse decision is made, carry its reason and the rejected alternatives into the description and the commit message of the first PR that implements it.

## Visualize the model

When aggregates, their types, the table design, or the API are being decided (or reviewed with someone), write the model as TS types and render it as one HTML page, published as an Artifact next to the Design Doc ([document](../document/references/design-doc.md), [placement](../document/SKILL.md#置き場)): 1. aggregate overview, 2. types per aggregate, 3. table design, 4. API design (see below).

- Keep the types in one TS block in the Design Doc, not in a repo `docs/` dir; work on it as a scratch file (e.g. `.agent/design/domain-model.ts`). Mark aggregates with `// ===== Title` (first type = root), shared types with `// -----`, invariants with `// 守ること:`, and key columns with a leading `PK` / `FK` / `PK・FK` in the field comment.
- Make the types precise: one alias per ID or value, unions of object types wherever the shape changes, literal unions for fixed values. Check with `tsc --strict --noEmit --lib es2022`.
- Put what types cannot say (responsibilities, inner nodes of the overview, DB tables, proposals) in a JSON spec, then run `python3 tools/domain_viz.py --types <ts> --spec <json> --out <html>` from this skill's directory and open the result.

Formats and conventions: [references/domain-viz.md](references/domain-viz.md).

## Design the API

Once the aggregates hold, write the API in TS syntax in the same type block and draw it as part 4 of the page, not as prose: which endpoint reads or changes which aggregate, and each endpoint's request, response, and errors.

```ts
// >>>>> 注文（/orders）
type 取り消す = {
  method: 'POST'; path: '/orders/{注文ID}/cancel'
  response: 注文
  errors: { 409: '発送済み' }
}
```

- Readability over completeness. Show the main endpoints and the shapes a reader needs to follow the design; leave out headers, paging details, and rare errors. A response may be a root type as is, or a short inline object.
- One resource per aggregate root. Reach what the root owns through the root's path; another aggregate is referenced by its ID. Nest a root under another root's path only when its key includes that root's ID (返品 is keyed by 注文, so `/orders/{注文ID}/returns`).
- Each state change is one endpoint that keeps the aggregate's invariants (`.../cancel`, not a free-form `PATCH` of the status). Map each broken invariant to an error status.
