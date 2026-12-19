# Sleeve covers

A library card's cover is a record sleeve on a dark shelf: pale paper printed in black ink and one spot ink, with
cut-paper shapes and halftone. Every module on the Elektron machines has one (Zoom effects keep their author's animated previews), `public/module-sleeves/<id>.svg`, named by its
library id: the bare module id on the Octatrack, `<machine>-<id>` elsewhere. Cards, small thumbnails and the module's
page all show it. A new module adds its sleeve in the same pull request:
`src/catalog/module-sleeves.test.ts` fails without one and checks what a program can see; the rest is this recipe.

## The recipe

1. **Canvas.** One standalone file. `viewBox="-200 -39 700 250"` with `preserveAspectRatio="xMidYMid slice"`: the
   artboard is 300×172 at the origin, and the paper around it gives the drawing room on a desktop card (phones and
   pages crop to `-130 -14 560 200`). Only a shape that bleeds leaves the artboard, and it runs all the way out: to
   y -39 / 211 at the top and bottom, to x -130 / 430 at the sides (no card shows more), so it meets every edge. Leave
   the bottom-left 44×44 of the artboard empty for the play button. Start from an existing sleeve: its `<style>`,
   paper rectangle and filters are the frame.
2. **Two inks.** Ink `#1e1c1a` and the spot ink of the module's library category (`CATEGORY_INKS`), on paper
   `#cfc6b5`, a shade under white so the covers sit quietly on the dark library. The spot ink prints in multiply. No third colour, gradient, glow, shadow or see-through layer.
3. **Cut paper.** Filled discs, rounded bars and blocks (radius 3 to 10), wedges and filled waves. A line is a bar at
   least 6 units thick with round ends. No hairlines, wireframes, outlines, perspective, letters, logos or trademarks.
4. **Shading is print.** A 45-degree halftone (5-unit pitch, dot radius 1.5) for shadows, off states and second
   voices. Noise stipple only for modules about noise or grain.
5. **Hand-made by fixed filters.** Every ink group gets the `cut` displacement (fractal noise 0.04, 3 octaves, scale
   5); `fray` (0.55, scale 7) only on an edge that means distortion; the paper grain (0.75) covers the whole sleeve.
6. **One musical action.** Draw what goes in and what comes out, or a control and its result, as one to three
   subjects filling 55 to 80 % of the height. The spot ink goes only on the shape that carries the change; black
   carries the structure. Never a generic knob or waveform.
7. **Category is the ink, never a shape.** The card repeats it as the swatch before the category line and under
   "Explore module" on the back of the sleeve.

A sleeve is site artwork, not part of the module's package: adding or redrawing one needs no version bump and no
fresh approval.
