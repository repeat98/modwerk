# Parameter widget icons

Octatrack parameter descriptors point each slot at a widget function. FX page
recipes can point at an exported module function. A stepped control with two to five values can keep the built-in switch. Check the effect appears in the FX chooser as well as in the USB inventory. Machine pages provide their
own descriptor and can set the same pointer directly.

## Callback ABI

Include `modwerk_widget.h` in C modules. Assembly modules use the same seven
arguments: x, y, slot, value, flags, formatter, and LCD surface. Return with
the C calling convention. `MODWERK_STOCK_PARAMETER_WIDGET` calls the stock
dial, which draws the label, value, and lock state.

A custom widget can call the stock dial, then draw its icon. Use the flags to
keep compact cells stock-only. Draw inside the cell and preserve stock text,
lock marks, and redraw behavior. The callback runs on the UI task.

## FX pages

Add a `widgets` array to the effect's `descriptor-recipes.json` recipe. Each
record names a parameter slot and a global function in one of the module's
ColdFire linked units:

```json
"widgets": [
  { "slot": 3, "symbol": "shatter_fold_widget" }
]
```

The page builder resolves the symbol and relocates its pointer into the
package. The base writes it into the slot's FX descriptor. The same page
serves FX1 and FX2. The function must be exported by a linked unit and use the
callback ABI above. The page builder rejects duplicate slots, missing symbols,
and symbols that are not ColdFire functions.

## Machine pages

A machine page owns its descriptor. Set the slot's widget pointer at `P+0xfa`
to the callback. It can use the same ABI and stock dial helper. The base
machine descriptor does not change.

## Reference behavior

CX OSC's PLAYBACK page draws six 17 by 13 monochrome icons after the stock
widget draws each value. Its value-aware callbacks live in `modules/cxosc/page.s`
in the upstream octabam checkout.

Shatter's FX page shows stock dials today. Its main page has six controls; FX
SETUP has MODE, TONE, and RATE. The new recipe field lets an FX module supply
its own callback on either page's parameter slots.
