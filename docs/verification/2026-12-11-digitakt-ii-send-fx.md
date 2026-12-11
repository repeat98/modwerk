# Digitakt II send effects: the slot selector on stock's send pages (11 December 2026)

Status: built in development bases, checked by a host test and in the emulator, not yet on a unit. It follows
[the insert effects record](2026-12-10-digitakt-ii-insert-fx.md), whose send site, send slots and the unit's reading
of stock's send pages (section "Send Setup on the unit") it builds on.

## The design (owner, 11 December 2026)

A first take this morning gave the sends a page of their own on FUNC+FX ("Send FX", a list of the three sends) and
reached stock's send pages by posting keys. The owner replaced it the same day: "The send FX page shouldn't differ
visually much from the stock one, we only should add the slot selector list on the left without changing much; when
we click in with yes, then we show the Send FX setup page for this one slot to load another fx into it", "it should
never say 'Stock', it should name what is currently selected", and "shift+fx currently cycles this list on stock, but
now also the up and down arrow keys should be able to select the other slots". Built in the development base
(`base/insert-fx-setup.c`):
- **FUNC+FX is stock's.** It opens Delay (1/3) and, pressed again, cycles Reverb (2/3), Chorus (3/3), Delay. The base
  takes no FUNC+FX and posts no keys.
- **The slot selector.** Stock's icon box at the left (DEL, REV or CHO) holds three rows, Delay, Reverb and Chorus,
  each naming what its send runs: stock's effect as stock's icon names it (DEL, REV, CHO), a module effect by its
  four-character tag (FLNG, AIRC, LOF2). The row of the send whose page shows is inverted, as stock draws its icon.
  The box keeps stock's frame, height and place; it is four columns wider (x 0-18 against 0-14), into the blank gap
  before knob A, because four narrow-font letters (15 pixels) do not fit its 13-pixel inside.
- **UP and DOWN select the other slots.** On stock's send pages they already step the pages (DOWN: Delay, Reverb,
  Chorus; UP back) but stop at the ends. The base makes them wrap as FUNC+FX does: UP on Delay shows Chorus, DOWN on
  Chorus shows Delay. It sets stock's page index one past the far end and lets stock's own step change the page and
  its title, so the selector and the page are always the same send. Nothing of stock's is lost: the arrows did
  nothing at the ends. FUNC with an arrow stays stock's.
- **A send with a module effect.** The header names it while stock's title shows (`Delay: FLANGER (1/3)`); once stock
  shows the pattern's name instead, the header is stock's. The effect's main values are on the knobs in stock's knob
  drawing, A, B, C and E, F, G (MIX, fully wet on a send, an empty slot), turned with the encoders, which stock then
  never sees, with stock's `Name=value` header for a second (`Speed=70`). D, a value of stock's own effect on Delay
  and Reverb, is an empty slot and takes its turns, so it changes nothing unseen. VOL (LEVEL) and the routing knobs
  stay stock's, drawn and working: H (REV) on Delay; G (DEL) and H (REV) on Chorus, where the effect's sixth value
  therefore moves to D. Reverb has no routing knob. With stock's effect in the slot, the page is stock's apart from
  the selector.
- **YES opens the slot's setup page.** YES on a send page did nothing in stock (pressed on the stock OS in the
  emulator: no pixel of the page changed; stock's handler was not traced). It now opens that send's effect list,
  `Delay Setup (1/3)`, `Reverb Setup (2/3)` or `Chorus Setup (3/3)`, the cursor on the slot's effect and its setup
  values on the knobs. The first entry is stock's effect, named as stock names the send: DELAY, REVERB, CHORUS. YES on
  an entry loads it (the same refusals, guard and send-only rule as before) and goes back to the send page; NO goes
  back without loading; FUNC+FX, FX or another page key closes the list and goes on to stock.
- **Never "Stock".** No page the base draws says it. A track's FX Setup list, whose first entry said DEFAULT, now
  names what then runs: the track's own bit reduction, overdrive and sample rate reduction, `BR OD SRR`, as stock's FX
  page labels them (BR, OD, SRR). The brake's header names the send by stock's FX page labels (`DEL`, `REV`, `CHR`).

How the base reads stock's send pages: the parameter pages' object (`PARAM_PAGES_AT`, OS 1.17 `0x44f370f0`) holds the
page group showing (+0xbc); the send group is the one whose page list is 13, 14 and 15, its index (+0x90) the page.
The page counts as showing while the main view is on top, or right under the view stock puts on top while FUNC or
TRK is held (`fw_vt_func`, `TRACK_VIEW_VT` `0x401f9ec8`). Read in the emulator.

## Kept

- **Saved per kit.** The 72-byte `FXI1` block of this morning, unchanged: a mark byte (`0xf1`), four effect tags, a
  nibble for each track and each send, and eight records of six seven-bit values; a track with an effect takes one
  record, a send with an effect two (main, setup). A kit holds four effects and eight records (`Max 4 FX, 8 slots`).
  The first format (no mark, tracks only) loads with every send on stock's effect.
- **The brake** takes off a send effect too when it is the dearest running: the send goes back to stock's effect
  until STOP, a kit change or a new pick there (`BUSY: FLANGER DEL OFF`). Its header shows on the send page too.
- Send-only effects (Air Chorus) on one send at a time and refused on tracks; the guard's prices.

## Checked

- `sdk/tests/dt2_insert_fx_setup_host.c` (in `test_dt2_link.py`): FUNC+FX not taken and stock's cycling; UP and DOWN
  wrap at the ends only; the selector's rows, names and inverted row per send; YES opens each send's list with its
  title and first entry, NO; no text containing STOCK; a load and the header (with and without stock's title, and
  while the title slides in); the knob places per send; which encoders the base takes and which go to stock; the
  list's keys; the kit block's round trip in both formats; the brake.
- Emulator, development image `f3` (OS 1.17 with the development base), panel keys: each send page with stock's
  effects in all slots, the wraps, FUNC+FX cycling, Delay Setup with DELAY first, FLANGER loaded on Delay and SPEED
  turned, Air Chorus on Reverb, LOFI2 on Chorus (its sixth value on D), the DEL routing turned on Chorus, back to
  DELAY, a track's FX Setup.
- Pixel proof: each send page with stock's effects in all slots against the same page on the stock OS. Every
  differing pixel lies inside the widened icon box (x 0-18, y 27-50 counted from the bottom): Delay 186 pixels,
  bounding box x 1-18, y 27-50; Reverb 178, x 1-18, y 27-50; Chorus 180, x 1-18, y 27-50. The wraps (UP, DOWN) and
  FUNC+FX cycling give the same boxes.

Not on a unit yet: the keys and knobs pressed by hand, a send effect heard with its values turned, whether stock's
VOL and its routings still act on a send running a module effect (the base leaves them to stock), a kit's sends after
a power cycle. In the emulator stock's encoder listener ignores the first turns after a reset, so a single small turn
may show no change there.
