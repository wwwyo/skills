### Motion

Add, fix, or audit motion.

1. **Decide whether to animate, and how.** Follow the order in [animate](../../animate/SKILL.md): whether it should move → purpose → tool → property → curve and duration → interruption → exit. Lean toward no motion for keyboard actions, surfaces people see often, and numeric data.
2. **When several elements move,** use [choreograph](../../choreograph/SKILL.md) to decide the order, the overlap, and what stays still.
3. **When a finger drives it,** use [gestures](../../gestures/SKILL.md) for 1:1 tracking and interruptibility. For iOS-like physics, also read [apple-design](../../apple-design/SKILL.md).
4. **When it stutters,** use [animation-performance](../../animation-performance/SKILL.md) to keep to composite-only properties and move work off the main thread.
5. **Look at the result.** Watch a recording or several frames. Check the behavior under `prefers-reduced-motion` too.

**Audit.** When the request is only to review existing motion, first pick the one skill below that fits the goal, and don't mix them. Have a plan from a plan-only skill reviewed per the Non-negotiables in [SKILL.md](../SKILL.md) before you show it to the owner. To implement, go to the steps above.

- Too little motion, or where to add it → [find-animation-opportunities](../../find-animation-opportunities/SKILL.md) (read-only; suggests values)
- Too much motion, or it feels slow → [remove-animations](../../remove-animations/SKILL.md) (only removes, never adds)
- Improve everything, or a plan is wanted → [improve-animations](../../improve-animations/SKILL.md) (read-only; returns a prioritized plan)
- Judge one specific animation → [review-animations](../../review-animations/SKILL.md)
