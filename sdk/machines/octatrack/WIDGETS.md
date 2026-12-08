# Parameter widget icons

## Goal

Let an Octatrack module draw a small monochrome icon in a parameter cell on
FX1, FX2, and a machine's PLAYBACK page. Keep the stock label, value, locks,
and knob input. A module may choose a different icon for each parameter and
may draw it from the current parameter value.

CX OSC already draws icons in its PLAYBACK page code. FX pages use the base's
`fxpage.c` recipe and renderer. These paths need one module contract and
separate base adapters.

## Proposed contract

The module supplies a widget callback for a page and parameter slot. The
callback receives the cell position, slot, current value, stock flags,
formatter, and LCD surface using the Octatrack widget calling convention. It
may call the stock widget first, then draw its icon. It must preserve the
stock text, lock indication, compact layout, and redraw behavior.

The base owns callback dispatch and lifetime. It calls a callback only while
the owning module is installed and the page is active. It falls back to the
stock widget when a module supplies no callback. FX1 and FX2 use the same FX
adapter. Machine pages use the machine-page adapter.

## Work

- Add a relocatable per-slot widget callback to FX page recipes.
- Add a per-slot widget callback registration for machine pages without
  changing the existing `modwerk_machine` record size.
- Route both adapters through the same callback ABI.
- Check the FX chooser, main page, SETUP page, machine PLAYBACK page, compact
  layout, locks, module removal, and coexistence with stock widgets.

## Reference behavior

CX OSC's PLAYBACK page uses six 17 by 13 monochrome icons. It calls the stock
widget for the value, then blits the icon into the cell. Its icon code lives
in `modules/cxosc/page.s` in the upstream octabam checkout.

Shatter's FX page is a stock-widget reference. Its main page shows six stock
dials; its FX SETUP page shows MODE, TONE, and RATE with stock dials. The base
adapter must allow an FX module to provide custom artwork in either FX slot.
