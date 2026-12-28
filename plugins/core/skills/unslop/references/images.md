# Generating and placing images

## Generate

- Show the user the prompt, the model, and the size, and ask before you run it, because generation can cost money. Then carry on with the first passes while it runs.
- Run once. Judge the result against the one sentence and the palette, and change the prompt rather than rerolling the same one.
- Save the result into the project's assets, not as a temporary URL.
- With no image tool, say so before this pass and offer to connect one. If the user skips it, build what you can in code, put the prompt in the report, and leave the slot as a plain surface of the exact size with no text inside.

## Prompt, in this order

1. **Subject.** The one sentence, concrete and physical.
2. **Setting.** Where it is, kept simple.
3. **Light and palette.** The page background color, so the edges can blend, and the direction of the light.
4. **Style.** One clear direction that fits the character.
5. **Composition.** Where the subject sits so the text has room, such as "subject on the right half, calm empty space on the left". Behind a whole hero, ask for 16:9 or wider and keep the lower fifth calm, because the product view rises over it.
6. **Exclusions.** No text, letters, logos, UI, or watermark.
7. **Format.** The aspect ratio of the slot at twice the display size.

## Single objects

- Ask for one object, studio lit, on a plain background in the exact page color, with a soft contact shadow, at the angle the layout needs.
- Cut it out, or blend it into the page color with a mask. Background removal deletes dark areas close to the background color, such as a switched off screen, so ask for the screen in a contrasting flat color.
- Place it overlapping the edge of a card or window, a little rotated, with a soft shadow in the ramp's darkest color.
- To show real UI on a generated device, generate it straight on, lay HTML over the screen, and rotate both together. The text stays sharp.
- Everything inside one visual tells the same story. If the list shows invoice INV-0142, the phone shows the same client, number, and amount.

## Put it on the page

- Export WebP or AVIF at twice the display size, with an `alt` that says what is shown.
- Match the image edges to the page background, or fade them with a mask or a gradient in the page color. A hard rectangle on a page of another color is slop.
- Keep it static, or give it one slow motion that fits the subject. No parallax.
- Load the hero image with high priority and fixed dimensions, so the layout does not jump.
