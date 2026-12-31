---
name: explain-diff
description: "Explain a code change, such as a diff, a branch, or a PR, on one page that goes from how the system worked before, to the idea behind the change, to a walkthrough of the code, then check that the reader understood it. Use for /explain-diff or when the user asks to explain or understand a change."
---

# Explain diff

Explain the change to a reader who has to understand it well enough to own it. Write one page, sized to the change, and render it with [learn](../learn/SKILL.md) as `template: doc`. Its parts, in order, each as many panels as it needs:

1. **Background.** How the system worked before the change. Start with a deep background for a reader new to the system, and say that a reader who knows it can skip that panel. Then narrow to what the change depends on.
2. **Intuition.** The core idea of the change, without its details. Walk one small concrete example through it, in diagrams.
3. **Code.** A high-level walkthrough of the diff. Group and order the changes so that each one prepares the next.

Draw the same few diagrams throughout the page, so the reader learns each picture once. Write example values on the data that moves through them.

Once the reader has the page, check in chat that they understood the change, as learn's comprehension check says.
