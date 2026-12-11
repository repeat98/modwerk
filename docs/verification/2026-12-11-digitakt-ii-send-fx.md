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
  nothing at the ends. FUNC with an arrow stays stock's. Only a fresh press wraps: while an arrow is held, stock's
  key scan repeats its press with flag 8 (stock's own fresh-press test is flag 1 without 8), and the base passes
  those repeats to stock untouched, so a held arrow stops at the end as on the stock OS (held UP from Chorus:
  Reverb, then Delay, where it stays). After every tick the base checks the send group's index and puts it back
  within the three pages if stock ever left it out of range (a wrap stock did not step goes back to the page it
  still shows).
- **A send with a module effect.** Stock shows a message in the header (the page's title when the page opens, a
  knob's `Name=value`, any other) for as long as its header object counts it, then the pattern's name. The base
  reads that message: while it is the page's own title, the base names the effect's list name and the slot in its
  place (`FLANGER (1/3)`, `AIR CHORUS (2/3)`, `LOFI2 (3/3)`; the owner, 11 December: "just the FX name please and
  the slot number behind it"), in stock's bar wherever it has slid to (below); any other message is stock's alone, drawn by
  stock for exactly as long as stock shows it. So turning VOL (LEVEL) or a routing shows stock's own readout
  (`Mix Volume=127`, `Reverb Send=56`, or with a module effect in the routed slot `Air Chorus Send=56`, below), and
  the base's title never paints over it. The effect's main values are on the knobs in
  stock's knob drawing, A, B, C and E, F, G (MIX, fully wet on a send, an empty slot), turned with the encoders,
  which stock then never sees, with a `Name=value` header in stock's style (`Speed=70`) for a second or until stock
  puts up a message of its own. D, a value of stock's own effect on Delay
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
  names what then runs: the track's own bit reduction, overdrive and sample rate reduction, `BR OD SRR`. Stock's FX
  page labels them BR, OVER and SRR; `BR OVER SRR` is 41 pixels wide in the list's narrow font (letters 3 columns, a
  space 2, a column between, measured on the emulator's frames), and a row has 39 pixels inside its outline (x 0 and
  42) with a blank column each side, so the entry says OD for OVER (33 pixels). The brake's header names the send as the
  FX page then does (below): a braked send runs stock's effect, so `BUSY: FLANGER DEL OFF`.

How the base reads stock's send pages: the parameter pages' object (`PARAM_PAGES_AT`, OS 1.17 `0x44f370f0`) holds the
page group showing (+0xbc); the send group is the one whose page list is 13, 14 and 15, its index (+0x90) the page.
The page counts as showing while the main view is on top, or right under the view stock puts on top while FUNC or
TRK is held (`fw_vt_func`, `TRACK_VIEW_VT` `0x401f9ec8`). The group's header object (+0x6c) holds stock's header
message: its text (+0x48) and the ticks it still shows (+0x4c), which stock's setters (`0x4005b1e0`, and
`0x4005b23a` with `%s=%s` for a turned knob) set to 120 and count down. Read in the emulator and stock's code.

## The sends' names (owner, 11 December 2026)

"Also obviously the stock FX page sends need renaming based on what FX is in that send slot across all tracks." So
wherever stock names a send, a send running a module effect is named after it, and a send running stock's effect
keeps stock's words.

**Where stock names a send.** Read from OS 1.17's main section: the strings stock uses for its sends (`Delay Send`,
`Reverb Send`, `Chorus Send`, `DEL`, `REV`, `CHR`, `CHO`, `Delay`, `Reverb`, `Chorus` and their L and R forms) and
every reference to them; then each page showing one, driven in the emulator. Stock names a parameter from its row in
the parameter table (`0x4020f59c`, `0x3c` bytes a row, the name at `+0x28`, the label at `+0x30`), which every knob
label, `Name=value` readout, LFO destination and the LFO page's DEST box read when they draw; the page descriptors
list which rows a page shows.

| Place | Row | Stock (name, label) | FLANGER, AIR CHORUS, LOFI2 in the slots |
| --- | --- | --- | --- |
| FX page E, its readout, a trig lock on it, the LFO destination list, the LFO page's DEST | 68 | Delay Send, DEL | Flanger Send, FLNG |
| FX page F | 69 | Reverb Send, REV | Air Chorus Send, AIRC |
| FX page G | 67 | Chorus Send, CHR | LOFI2 Send, LOF2 |
| Delay page H (routing to the reverb) | 119 | Reverb Send, REV | Air Chorus Send, AIRC |
| Chorus page G and H (routings) | 109, 110 | Delay Send, DEL; Reverb Send, REV | Flanger Send, FLNG; Air Chorus Send, AIRC |
| FX Mixer (4/5) E, F, G: the returns | 120, 129, 111 | Delay Mix Vol., DEL; Reverb Mix Vol., REV; Chorus Mix Vol., CHR | Flanger Mix Vol., FLNG; Air Chorus Mix Vol., AIRC; LOFI2 Mix Vol., LOF2 |
| External Mixer (5/5) E, F, G | 142, 145, 139 | In Delay Send, DEL; In Reverb Send, REV; In Chorus Send, CHR | In Flanger Send, FLNG; In Air Chorus Send, AIRC; In LOFI2 Send, LOF2 |
| External Mixer, DUAL on: L (5/6) and R (6/6) | 143-144, 146-147, 140-141 | In Delay Send L, LDEL ... In Chorus Send R, RCHR | In Flanger Send L, LFLN ... In LOFI2 Send R, RLOF |
| No page shows them (two switches) | 122, 131 | Delay FX Routing, DEL; Reverb FX Routing, REV | Flanger FX Routing, FLNG; Air Chorus FX Routing, AIRC |
| Send page title (page descriptors 13-15) | - | Delay (1/3) ... | FLANGER (1/3): the base's header, above |
| Send page icon (`0x40074d88` draws `DEL`, `REV`, `CHO`) | - | DEL, REV, CHO | the slot selector |
| SETTINGS > AUDIO ROUTING, TO MAIN and TO SEND FX, second page (DOWN): the SEND FX buttons | - | DL, RV, CH (TO SEND FX: DL, CH) | FLN, AIR, LOF |

The AUDIO ROUTING buttons are no parameter row: stock's AudioRoutingMenuView builds each button's word as a string
from its own text each time it draws that page (`0x40092e5e`, its mode at `+0x170` 1, which DOWN sets): a `pea` of
`DL` (`0x4023fcf4`) at `0x4009311e`, of `RV` (`0x4023fcf7`) at `0x40093130` and of `CH` (the tail of `TRK CH`,
`0x4024003e`) at `0x4009313e`, each followed by the string's constructor. The development base puts a site (a 6-byte
`jsr`, guarded by the instruction's SHA-256) on each of the three `pea`s; its stub (`insert-fx-routing.s`) pushes what
`core_fx_routing_word` gives for that send in place of stock's text and returns as the `pea` would. Stock's string is
given back unchanged while the send runs stock's effect (or is braked), so the page is stock's pixel for pixel then.
A button's inside is 13 columns and stock's letters three wide with a column between, so a module effect gets the
first three letters of its tag (as its L and R labels take them) with a column clear each side.

Read, and shown nowhere a musician reaches, so left alone: an older table of 0x34-byte rows (`Delay Send` and
`Reverb Send` in group `Amp`, `Reverb Send` in group `Delay`, `0x401eab74`-`0x401eb12c`), the rows' group names
(`Delay`, `Reverb`, `Chorus`), the groups' short names `REV` and `DEL` (`0x4020eea8`), which the LFO destination list
would show only for groups it does not offer, and the short names of page descriptors 13-15 (`DEL`, `REV`, `CHO`),
which no page drew. The first pass missed the AUDIO ROUTING buttons (above), which no row names; the review found
them by their strings. The compressor's sidechain sources (`Comp Mix`, `Trk1`, ... `In LR`) and its routing (tracks)
name no send.

**How.** Stock reads the rows when it draws, so the base points them at its own words and back at stock's, as the
insert's page names its values (`insert-fx.c`). No stock string is written (stock shares string tails: `DEL` is the
end of `Fn+N:DEL`, `REV` of `LREV`) and no stock code is patched for them (the AUDIO ROUTING buttons, above, take three development-base sites); the release
base is unchanged. One helper
(`send_word`) gives a send's word in each form and a table (`SEND_ROWS`) lists the rows with their send and form, so a
further place is one line. The tick rewrites a send's rows only when the effect it runs changes (a pick, a kit, the
brake). Row 67 is also G on an insert track's FX page: while `insert-fx.c` shows an insert, the base leaves the row to
it, and `insert-fx.c` asks the helper for the row's words when it gives the row back. Stock's words are kept once,
before either file renames a row. A braked send runs stock's effect until STOP, so its rows read stock's words
meanwhile; its page, selector and title keep showing the send's choice.

**The words.** A label is the effect's four-character tag (FLNG), as the selector shows it. Stock's L and R labels put
L or R before the send's three letters (LDEL), so a module effect's put it before the tag's first three (LFLN). A name
follows stock's readouts, whose words start with a capital (`Delay Send`, `Mix Volume`) and whose abbreviations stay
capitals (`SRR Routing`, `OVR Routing`, `BW Routing`): a word of the effect's list name made of letters starts with a
capital (FLANGER: `Flanger Send`, AIR CHORUS: `Air Chorus Mix Vol.`, TUNED COMB: `Tuned Comb Send`), and a word with
a digit, a model name (LOFI2, FET76, VCA160), stays in capitals as stock's abbreviations do.

**Room in the header.** Stock's `Name=value` readout has 23 characters in the header and cuts the rest, and these rows'
values run to 127, so a name has 19. Stock's longest is `In Reverb Send L` (16). The first pass claimed
`In Air Chorus Send L=127` fitted; it is 24 characters, and stock showed `In Air Chorus Send L=12` with the knob on 127
(that frame had reached only 50). So a form that would not fit drops its `In` (`Air Chorus Send L`, `Tuned Comb Send
R`), and one that still would not takes the tag for the name (an eleven-letter name's `ABCD Mix Vol.`); every other
form keeps stock's words (`In Air Chorus Send`, `Air Chorus Mix Vol.`, which fills the 23 exactly).

**The title while stock's bar slides.** Stock's title slides in with its bar, its lower rows showing from the first
frame and the rows past the top of the screen cut off. The first pass drew the base's title only once the bar was
within two lines of its place, so for about nine frames the bar was blank and the text then popped in. The base now
keeps the header's rows, draws its title where it sits in place, then moves those rows up by the bar's offset,
dropping what passes the top, and puts stock's rows under the bar back: no text is drawn outside the frame. Stock's
bar has rounded corners in its last column (x 127), which the base leaves to stock.

## Kept

- **Saved per kit.** The 72-byte `FXI1` block of this morning, unchanged: a mark byte (`0xf1`), four effect tags, a
  nibble for each track and each send, and eight records of six seven-bit values; a track with an effect takes one
  record, a send with an effect two (main, setup). A kit holds four effects and eight records (`Max 4 FX, 8 slots`).
  The first format (no mark, tracks only) loads with every send on stock's effect.
- **The brake** takes off a send effect too when it is the dearest running: the send goes back to stock's effect
  until STOP, a kit change or a new pick there (`BUSY: FLANGER DEL OFF`). Its header shows on the send page too.
- Send-only effects (Air Chorus) on one send at a time and refused on tracks; the guard's prices.

## Checked

- `sdk/tests/dt2_insert_fx_setup_host.c` (in `test_dt2_link.py`): the sends' names (stock's own words, the same
  pointers, on every row while stock's effects run; each row of a send with a module effect, the L and R forms; row 67
  left to an insert and its words given back; another kit; the brake and STOP; the readout style); FUNC+FX not taken
  and stock's cycling; UP and DOWN wrap at the ends only, on a fresh press only (a held arrow's repeats stop at the
  end); the index put back in range after a tick (a wrap stock skipped, 3 and up, below 0, another group showing); YES
  held loads nothing; the header left to every stock message but the page's title for its whole count (VOL's readout,
  another page's title, any other text), a turned value ended by a new stock message (another text, new words in the
  same buffer, the same words again); the selector's rows, names and inverted row per send; YES opens each send's list
  with its title and first entry, NO; no text containing STOCK; a load and the header (with and without stock's title,
  and while the title slides in); the knob places per send; which encoders the base takes and which go to stock; the
  list's keys; the kit block's round trip in both formats; the brake.
- Emulator, development image `g1` (OS 1.17 with the development base `efdfe1eb`), panel keys: each send page with
  stock's effects in all slots, the wraps, FUNC+FX cycling, Delay Setup with DELAY first, FLANGER loaded on Delay and
  SPEED turned, VOL turned there (stock's `Mix Volume=127` slides in, still shows 300M instructions later, then the
  pattern's name), Air Chorus on Reverb, LOFI2 on Chorus (its sixth value on D), the DEL routing turned on Chorus,
  back to DELAY, a track's FX Setup.
- The sends' names, development image `n1` (OS 1.17 with the development base `4a62a47f`, image `fed36f4d`; the
  release base builds `af1dd2ab` and matches its pin): the same 19 steps on the stock OS, on `n1` with stock's effects in every slot, and
  on `n1` with FLANGER on Delay, AIR CHORUS on Reverb and LOFI2 on Chorus: the FX page, DEL turned, a trig lock on
  DEL, the LFO destination list at the FX group and the LFO page with DEL as destination, the FX Mixer and a return
  turned, the External Mixer and a send turned, DUAL on with its L and R pages and an L send turned, each send page's
  title, the Delay page's REV routing turned, the Chorus page's DEL and REV routings turned. With stock's effects, 14
  of the 19 frames match the stock OS's pixel for pixel, the send pages' outside the selector box; the other five
  (the lock and the External Mixer's and the Delay page's turns) differ only in the value a turn reached (stock 70,
  ours 50: the emulator's encoder lands differently with a base running), and all 19 are identical to the same steps
  on the previous commit's image `f3`. With the module effects every place reads the effect's words, and the titles
  read `FLANGER (1/3)`, `AIR CHORUS (2/3)`, `LOFI2 (3/3)`. On track 1 with FLANGER as its insert, the FX page shows
  FLNG on A, AIRC on E and the insert's MIX on G; back on BR OD SRR, G reads LOF2 again.
- The review's three findings, development image `p2` (OS 1.17 with the development base `d8011e9c`, image
  `28a07c8c`), each run on the stock OS, on `p2` with stock's effects in every slot and on `p2` with FLANGER, AIR
  CHORUS and LOFI2 loaded:
  - SETTINGS > AUDIO ROUTING: the menu, TO MAIN, its second page, TO SEND FX and its second page. With stock's
    effects all six frames are the stock OS's pixel for pixel (the SETTINGS list before it differs only in its
    scroll bar, the base's MODWERK row). With the module effects the SEND FX buttons read FLN, AIR, LOF (TO SEND FX:
    FLN, LOF); every differing pixel lies inside the buttons (x 81-121, y 34-38).
  - The External Mixer with DUAL on, each L send and the R reverb send turned to 127, and the FX Mixer's reverb
    return at 127: `Air Chorus Send L=127`, `In Flanger Send L=127`, `In LOFI2 Send L=127`, `Air Chorus Send R=127`,
    `Air Chorus Mix Vol.=127`, each whole. With stock's effects all seven frames are the stock OS's.
  - The title sliding in (Delay page, DOWN, UP, a frame every 2M instructions, 16 frames): on the stock OS and on `p2`
    with FLANGER, every frame's bar from its lowest line up is the in-place bar moved up by the bar's offset, except
    stock's own corner pixel in column 127, the same on both; the base's text shows from the first frame as stock's
    does. With stock's effects all 17 frames differ from the stock OS only inside the selector box, but for two
    frames where the bar is one slide step apart (the base's UI loop runs a little later).
  - The 19 steps above and the insert check again on `p2`, three ways (the frames in the owner's folder).
- Pixel proof: each send page with stock's effects in all slots against the same page on the stock OS. Every
  differing pixel lies inside the widened icon box (x 0-18, y 27-50 counted from the bottom): Delay 186 pixels,
  bounding box x 1-18, y 27-50; Reverb 178, x 1-18, y 27-50; Chorus 180, x 1-18, y 27-50. The wraps (UP, DOWN) and
  FUNC+FX cycling give the same boxes.
- Held UP from Chorus, a frame every 6M instructions for 30 frames, then released (image `g1`): stock OS and base
  both go Chorus, Reverb, Delay and stay on Delay; all 32 frame pairs differ only inside the icon box. Held DOWN from
  Delay: both go to Chorus and stay; 31 of 32 pairs differ only in the box, one frame of the page change lands one
  frame later on the base.
- Stock readouts on a send running FLANGER (image `g1`) against the same turns on the stock OS, a frame every 1M
  instructions: LEVEL (`Mix Volume=…`) and H (`Reverb Send=…`). The base never draws in the header: from the 16th
  frame after the turn the header pixels are stock's frame for frame, through the whole readout and its slide-out
  (stock's 520 frames), in the same order; the first frames differ only in the value counting up and the bar's slide
  phase, which stock reaches a few frames later with the base running (its UI loop does more work).

Not on a unit yet: the sends' names on its screen (renaming rows is how `insert-fx.c` named an insert's values on the
unit, 10 December), the keys and knobs pressed by hand, a send effect heard with its values turned, whether stock's
VOL and its routings still act on a send running a module effect (the base leaves them to stock), a kit's sends after
a power cycle. In the emulator stock's encoder listener ignores the first turns after a reset, so a single small turn
may show no change there.
