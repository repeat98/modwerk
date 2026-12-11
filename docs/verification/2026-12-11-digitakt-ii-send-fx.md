# Digitakt II Send FX: the send slots on FUNC+FX (11 December 2026)

Status: built in development bases, checked by a host test and in the emulator, not yet on a unit. It follows
[the insert effects record](2026-12-10-digitakt-ii-insert-fx.md), whose send site, send slots and the unit's reading
of stock's send pages (section "Send Setup on the unit") it builds on.

Owner: "we go into it with func+FX and then on the left side of the screen we should see the three send fx slots with
their fx names, arrow up / down and encoder should highlight it like the FX list, yes should open up the FX list and
yes on an FX should let the corresponding fx into the send FX slot"; stock's own send pages: "we open the FX page on
yes via the list of the send FX slot". Built in the development base (`base/insert-fx-setup.c`):
- **FUNC+FX**, a single press from any page (also over stock's send pages), opens Send FX and never reaches stock.
  Left: Delay, Reverb and Chorus in stock's page order, each its effect's name or STOCK; UP, DOWN and LEVEL move the
  highlight (the effect list's cursor outline); the header names the highlighted send (`Send FX: Delay`). Right: its
  effect's six main values, live on B, C, D and F, G, H (MIX an empty slot); a STOCK send shows six empty slots.
- **YES** opens the send's effect list (`Delay Setup (1/3)`, the cursor on its effect, the loaded entry a solid bar),
  the right side its setup values, which the knobs now edit. YES on an effect loads it (same refusals and guard as
  before) and goes back to the slots; NO goes back without loading. NO or FX on the slots closes them.
- **YES on STOCK** loads STOCK, closes Send FX and, once YES is let go, posts FX with FUNC's flag (stock's FUNC+FX:
  Delay (1/3)) and DOWN once for Reverb, twice for Chorus on stock's UI queue, a tenth of a second apart. In the
  emulator it opened `Reverb (2/3)` and `Chorus (3/3)`. The development link counts these presses as a person's:
  with REMOTE CTRL on it refuses the host for about three seconds after, so a link-driven test waits that out.
  Posting them through the link as its own would avoid that, but link.c is a release source and the release package
  records each source file's hash, so any edit there moves the release base's pin; that waits for the release of this
  work.
- **Saved per kit.** The sends' choices and twelve values now go into the same 72-byte `FXI1` block: a mark byte
  (`0xf1`), four effect tags, a nibble for each track and each send, and eight records of six seven-bit values; a track
  with an effect takes one record, a send with an effect two (main, setup). A kit holds four effects and eight records
  (the header says `Max 4 FX, 8 slots`); with no send effect that is the eight tracks of before. The block keeps its
  tag and size, so the core's layout id stays and kits saved before (with Euclidean Scale's block too) still load;
  the first format (no mark, tracks only) loads with every send on STOCK. 72 of the 143 bytes, as before; the kit's
  unused FX indices (Proof 4) remain the way to more room.
- **The brake** now takes off a send effect too when it is the dearest running (a send's first price against a
  track's each): the send goes back to stock's effect until STOP, a kit change or a new pick there
  (`BUSY: FLANGER DEL OFF`).

Checked: `sdk/tests/dt2_insert_fx_setup_host.c` (keys, clamps, the posted keys, refusals, released keys taken, the
kit block's round trip in both formats, the brake), and the screens in the emulator, whose knob rings match stock's
Reverb page pixel for pixel. Not on a unit yet: a pressed FUNC+FX, the posted keys reaching stock's send pages, a
send effect's setup values heard, a kit's sends after a power cycle.
