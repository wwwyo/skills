---
name: domain-modeling
description: Build and sharpen a project's domain model. Use when discussing codebase terminology, writing or editing the Glossary section of AGENTS.md, or writing the model as TS-like pseudocode and drawing aggregates, types, tables, and the API inside the Design Doc's one HTML page.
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

### Qualify generic nouns

When a generic noun (action, event, status, type) would mean two things in one context, **qualify** it with the concept that owns it: **Message Action**, not **Action**. Across contexts, leave it bare: the context already **qualifies** it.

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

When aggregates, their types, the table design, or the API are being decided (or reviewed with someone), write the model as TS-like pseudocode and draw it inside the Design Doc, so the doc, the pseudocode, and the diagrams are one HTML Artifact ([document](../document/references/design-doc.md), [placement](../document/SKILL.md#置き場)): 1. aggregate overview, 2. types per aggregate, 3. table design, 4. API design (see below).

- The pseudocode borrows TS's `type` syntax because readers know it, but it is not TypeScript: nothing compiles it, so write what a reader needs to follow the design, not what a compiler would demand. Work on it as one scratch file (e.g. `.agent/design/domain-model.txt`). Mark aggregates with `// ===== Title` (first type = root), shared types with `// -----`, invariants with `// 守ること:`, and key columns with a leading `PK` / `FK` / `PK・FK` in the field comment.
- Make the types precise: one alias per ID or value, unions of object types wherever the shape changes, literal unions for fixed values.
- Put what the pseudocode cannot say (responsibilities, inner nodes of the overview, DB tables, proposals) in a JSON spec. Write the Design Doc in Markdown with a `<!-- domain-model -->` line where the model goes (usually in Design), then run `python3 tools/domain_viz.py --types <pseudocode> --spec <json> --doc <md> --out <html>` from this skill's directory, open the result, and publish that one page as the Design Doc's Artifact. The page carries the pseudocode itself, so do not paste it into the doc again.

Formats and conventions: [references/domain-viz.md](references/domain-viz.md).

## Design the API

Once the aggregates hold, write the API as TS-like pseudocode in the same file and draw it as part 4 of the page, not as prose: which endpoint reads or changes which aggregate, and each endpoint's request, response, and errors.

```
// >>>>> 注文（/orders）
type 取り消す = {
  method: 'POST'; path: '/orders/{注文ID}:cancel'
  response: 注文
  errors: { 400: '発送済み' }
}
```

- Follow [AIP](https://google.aip.dev/) for the API's shape: resource names with plural collection IDs (AIP-122), the standard methods Get, List, Create, Update and Delete (AIP-131 to 135), custom methods as `POST /<resource>:<verb>` (AIP-136), paging with `pageToken` and `nextPageToken` (AIP-158), and error statuses from the canonical codes (AIP-193). A broken invariant is `FAILED_PRECONDITION`, HTTP 400.
- Readability over completeness. Show the main endpoints and the shapes a reader needs to follow the design; leave out headers and rare errors. Paging is the two fields `pageToken` and `nextPageToken`, nothing more. A response may be a root type as is, or a short inline object.
- One resource per aggregate root. Reach what the root owns through the root's path; another aggregate is referenced by its ID. Nest a root under another root's path only when its key includes that root's ID (返品 is keyed by 注文, so `/orders/{注文ID}/returns`).
- Each state change is one endpoint that keeps the aggregate's invariants (the custom method `:cancel`, not a free-form `PATCH` of the status). Map each broken invariant to an error status.
