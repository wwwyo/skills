### Polish

Rework an existing UI. Turn an AI-looking interface into a design with character that feels native on a phone.

1. **Set the direction.** Read [unslop](../../unslop/SKILL.md) and derive the direction from the product.
2. **Fix in unslop's order.** Spacing → color → icons → copy → type → layout → details → motion. Don't touch a later stage before the earlier one is settled. Move colors and type to the tokens in `design/tokens/*.css`.
3. **Refine the details.** Use [emil-design-eng](../../emil-design-eng/SKILL.md) for press and hover states, popover origins, tooltip timing, and the choice between transitions and keyframes.
4. **Try to break it.** Run worst-case data through it with [break-ui](../../break-ui/SKILL.md).
5. **Compare before and after.** Put the screenshots side by side in the report.
6. **Try it on a phone.** For a UI used on phones, go through [mobile-native](../../mobile-native/SKILL.md) in order: sticky hover, tap highlight, 100vh, input zoom, the notch, long-press selection, the status bar. For sheets and swipes use [gestures](../../gestures/SKILL.md); for physical motion and materials use [apple-design](../../apple-design/SKILL.md). Check on a real device, not only an emulator, and report anything you couldn't check as unverified.
