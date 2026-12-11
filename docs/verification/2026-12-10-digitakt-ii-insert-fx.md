# Proposal: insert effects on the Digitakt II's FX page

Status: direction set by the owner on 10 December 2026. It replaces the musician-facing half of the [effect slot proposal](2026-11-25-digitakt-ii-fx-slot.md) (the Mixer's effects page and its track mask). That proposal's sound-chip half stays: the base's dispatcher at the pre-send render site, the mailbox in the transfer's tail and the `core_fx` table. No release base code for this yet. The static reads below are done; the proofs listed at the end come before any code ships. Proofs 1 (the page) and 2 (the tone stage) passed on 10 December 2026 in a development base; their results are at the end. Proof 3 (the second press) has a development page whose look the owner approved the same day; what it still lacks is listed in its section. Proof 4 (saved) passed in the emulator the same day, except the power cycle, which waits for a unit project that may be overwritten. Proof 5 (an effect a track on the sound chip, in assembly and in C) passed in the coupled emulator the same day; it is not yet tried on a unit, and an open question about Default's sound with many voices is in its section.

## What the musician gets

- **Each track chooses one insert effect**, as on the Octatrack. The list's first entry is **Default**: the stock FX page and the stock sound, unchanged. A new project and every project made before this read Default on every track.
- **A double tap on FX**, as on the Octatrack, opens the effect list (UP/DOWN, YES) with the chosen effect's six setup values on knobs B, C, D, F, G and H (the list takes A's column).
- **With an effect chosen**, the FX page shows the delay send on A, the reverb send on E and its six main values on knobs B, C, D, F, G and H, in its Octatrack knob places, each drawn as the stock parameter of its kind draws (Resonance's plain knob, or Env. Depth's centred one for a value centred on 64); a knob it does not use shows stock's empty slot. Bit reduction, overdrive, sample rate reduction and the chorus send are off for that track.
- **The six main values are the track's own FX parameters**, so trig locks, LFOs and MIDI control work on them and they are saved with the sound. The choice and the six setup values are saved with the kit and take no locks, as an Octatrack effect's setup page takes none.
- **The unit refuses a choice that would pass the sound chip's budget**, counted from each effect's declared cost a track.
- Sidechain Comp keeps its own Mixer pages: it has sources and destinations, not one track.

## The stock FX page (OS 1.17, read from the image)

The main image was decoded with Modwerk's reader (`src/engine/elektron/ele3.ts`) and disassembled with the pinned toolchain's `objdump`. The start-up code at `0x401c4156`-`0x401c4204` fills page descriptor 12 (`0x4293bca4`, 44 bytes: name `FX`, second label `FX`, eight parameter codes from `+0x08`). Each code is a row of the parameter table at `0x4020f59c` (`0x3c` bytes a row: the group at `+0x00`, the sound slot at `+0x04`, the least and greatest value at `+0x08` and `+0x0c` and the default at `+0x10`, each value << 8).

| Knob | Code | Parameter | Range | Sound slot |
| --- | --- | --- | --- | --- |
| A | 255 | Bit Reduction (BR) | 0-127 | `0x40` |
| B | 258 | Overdrive (OVER) | 0-127 | `0x43` |
| C | 256 | Sample-Rate Redux (SRR) | 0-127 | `0x41` |
| D | 257 | SRR Routing (SRR.RT) | 0-1 | `0x42` |
| E | 68 | Delay Send (DEL) | 0-127 | `0x37` |
| F | 69 | Reverb Send (REV) | 0-127 | `0x38` |
| G | 67 | Chorus Send (CHR) | 0-127 | `0x39` |
| H | 259 | OVR Routing (OD.RT) | 0-1 | `0x44` |

So besides the two sends that stay, the page owns four full-range parameters (BR, OVER, SRR, CHR) and two switches (the routings). A track's values are the 71 halfwords at `0x80003362 + 142 * track` (value << 8), which the machine wire already reads for knobs C and E of an added machine.

## How it fits the base

- **The page.** The page descriptor lookup (`0x400c898a`) is already the base's, for the Mixer pages. For page 12 on a track with an effect chosen it answers a descriptor of the base's: code 68 on A, code 69 on E and the effect's codes on B, C, D, F, G and H (0, an empty slot, where it has no value). The effect's knob names and value names go over the stand-in rows' names as an added machine's do (`machine-knobs.c`), and the stock names come back when the page shows a Default track.
- **The six main values.** Four knobs take BR, OVER, SRR and CHR's slots at full range. The other two take the routing slots, which are switches in the stock table: the first proof below decides whether they can hold a full range (the row's greatest value answered for a track with an effect) or stay two-position selects, which many effects want anyway (a mode, a type).
- **The stock tone stage off.** For a track with an effect the sound chip must get BR 0, OVER 0, SRR 0 and chorus send 0, whatever the slots hold. The base writes those into the transfer it already owns the entry of, before it goes out.
- **The sound chip.** The dispatcher of the effect slot proposal, with one context a track in place of a track mask: the track's effect, its six main and six setup values, its state. Two tracks with the same effect are two instances.
- **Saved.** The six main values are in the sound's own slots. The choice (a tag, as `FXS1` matches effects by tag) and the six setup values a track go in the base's kit data.

## What it costs

- **Sixteen instances.** Every track may run its own copy, so an effect declares its cost and its state for one track, and the budget is counted in tracks. A delay or reverb longer than a few milliseconds a track needs the shared delay memory that is a later base proposal.
- **A kit with an effect, opened without it.** On the stock OS, or a base without that effect, the six main values are read as bit reduction, overdrive, sample rate reduction, the routings and the chorus send. Default tracks are untouched. The changelog must say so.
- **Ports are rewrites.** An Octatrack effect's sound code is for its DSP56k. Here it is C, compiled for the SHARC with Selache, from the same reference model and tests as the Octatrack's (owner, 10 December 2026: one effect codebase across devices, small adaptions where needed); assembly by hand only where C is too slow.

## The budget, from a unit

Base 0.2.1 reads the sound chip's own block time ([README](../../sdk/machines/digitakt-ii/elekloader/README.md)). On the owner's unit on 10 December 2026 a block took 272,000 cycles of 666,667 with nothing playing and 339,000 with note-ons on all sixteen MIDI channels, the busiest block 365,000. That is 1.3 times the emulator's count, inside the effect slot proposal's 1.13-1.41. A loaded pattern with every stock effect busy is still to measure; the budget is then what keeps the busiest block under 85 %.

## Proofs before code ships

1. **The page.** A development base answers page 12 with a remapped descriptor for one track: the knobs draw, turn, lock and follow an LFO; the routing slots' range is tried both ways. Another track still shows the stock page.
2. **The tone stage.** Where BR, OVER, SRR and the chorus send sit in the transfer, by turning each knob on a unit and comparing transfers; then a track with those four forced to 0 sounds as with the knobs at 0.
3. **The setup page.** A double tap on FX opens the base's page (list and setup), as on the Octatrack, and NO, FX or another page key leaves it.
4. **Saved.** The choice and setup values survive Save Project, a kit change and a power cycle; a project from before reads Default.
5. **One test effect a track** (halve the level) on one track and not its neighbour, with the load meter's cycles for one and for sixteen.

## Proof 1, the page: passed (10 December 2026)

Development base `10e8f646` (`elekloader/base/insert-fx.c`, in development bases only): tracks 2 and 3 carry a test insert whose six values are named TDRV, TTON, TMIX, TRAT, TDEP and TWID. Run on the owner's unit as a RAM boot (builds `e7dd5af8` and `c94ec5a6`, earlier builds of the same page code) and in a ColdFire-only emulator run of those and of `10e8f646`.

| Tried | Result |
|---|---|
| FX on track 1, 2, 1, 3, 4 (unit and emulator) | Tracks 2 and 3: TDRV, TTON, TMIX, DEL on A-D and TRAT, TDEP, TWID, REV on E-H. Tracks 1 and 4: the stock page (BR, OVER, SRR, SR.RT, DEL, REV, CHR, OD.RT). The page follows the track while it stays open. |
| Knobs turned on track 2 (unit) | Test Tone=6, Test Rate=11, Test Width=18, Test Mix=11, Test Drive=11, Delay Send=11 in the header and under the knobs. The two former routing values, 0 to 1 in stock, pass 1. |
| Knob pictures | Stock's pictures first (dots, the diamond, PRE FLTR). With the widget look below, every insert value is a plain knob with its number; track 1 keeps stock's pictures. |
| A trig lock (emulator: grid recording, TRIG 1 held, knob E turned) | Test Rate shows 80 as a locked value while the trig is held and 30, the track's value, when it is let go. |
| The LFO's destination list on track 2 (emulator) | The FX group reads Test Depth, Delay Send, Reverb Send, Test Drive, Test Mix, Test Rate, Test Tone, Test Width. |
| MOD page, SETTINGS, the Mixer pages | As before. |

What the page code does, all on the ColdFire and only when the active track's choice changes:

- **The descriptor.** The page descriptor lookup (`0x400c898a`, the base's since the Mixer pages) answers page 12 with a copy of stock's record in which the eight codes are 255, 258, 256, 68, 257, 67, 259 and 69. Stock's record is at `0x4293ba94 + 44 * 12`.
- **Names and ranges.** The six parameter rows get the insert's names, a maximum of 127 and the plain number formatter (`0x400e1588`), and stock's values back for a Default track. The rows are one table for all tracks, so they follow the active track, as an added machine's knob names do.
- **The widget look.** Each parameter code has a 0x44-byte widget record at `0x4293c040 + 0x44 * code`, built at start-up. Words 0, 2 and 4 are its kind (a knob or a two-way switch) and the function pairs at `+0x1c` and `+0x3c` draw its picture and value. The six take Overdrive's. A page reads them when it opens and when the active track changes.

Two questions this proof left were settled by proof 2's reads of the frame: a track's former routing values above 1 hold while another track is active (the rows then carry stock's maximum of 1), and an LFO on one of them reaches the frame above 1 either way.

Tools: the unit was driven from Windows over the link (keys, turns, screen, RAM boot). Encoder turns of fewer than about 40 ticks in one message move nothing, on the unit and in the emulator.

## Proof 2, the tone stage: passed (10 December 2026)

Development base `bfbcb70f` adds the frame part to `insert-fx.c`, an `ev_audio_frame` handler.

**Where the values travel.** Every audio frame stock sends the sound chip 0x802 bytes from `0x80005348` (the call at `0x4002dd60`; `0xabc` is the reply's length, and the reply buffer at `0x8000488c` ends where this one starts). From `+0xdc` each track has a 0x60-byte block of 48 halfwords, the value in the high byte. Read in the emulator by turning each knob on tracks 1, 2, 4 and 16 and comparing frames:

| Halfword | Value | Halfword | Value |
|---|---|---|---|
| 35 | Delay Send | 43 | Sample-Rate Redux |
| 36 | Reverb Send | 44 | SRR Routing |
| 37 | Chorus Send | 45 | Overdrive |
| 42 | Bit Reduction | 46 | OVR Routing |

The block carries the values as they sound now. The ColdFire computes LFOs and writes the result here: with LFO 1 on Bit Reduction the halfword moved `040f`, `0462`, `04b8`, `050b` from frame to frame once a note had started the LFO, and nothing else in the frame moved. The LFO's own settings are not in the frame. The track's stored values (`0x80003362 + 142 * track`, one halfword a sound slot) do not move.

**Former routing values above 1.** Track 2 with Test Rate and Test Width at 30: the frame carries `1e00` for both with track 2 active and with track 1 active. With LFO 1 on Test Rate it carries `2359` to `24f9` with track 2 active and `2461` to `22af` with track 1 active. Nothing clamps them to the stock range.

**What the handler does.** After stock has filled the frame and before it goes, for each insert track it keeps the six halfwords (42, 45, 43, 44, 37, 46) and clears them in the frame. Captured at the transfer call itself, the last 300 frames of a run with every knob of track 2 and Bit Reduction of track 1 at 30:

| Build | Track 2's six | Track 2's delay send | Track 1's Bit Reduction |
|---|---|---|---|
| `10e8f646`, no handler | 30 each | 30 | 30 |
| `bfbcb70f`, with it | 0 each | 30 | 30 |

**The sound, on the owner's unit.** Track 2's one-shot sample, started with its TRIG key over the link and recorded over USB (USB AUDIO/MIDI, 48 kHz, 24 bit), each take aligned on its onset and compared with a take of a build without the handler and every value at 0. Two takes of the same state differ by -54.6 dB.

| Take | Level | Difference from the reference |
|---|---|---|
| no handler, Test Drive (bit reduction) at 127 | -26.4 dBFS | +12.1 dB |
| no handler, all six raised | -14.3 dBFS | +24.6 dB |
| handler, all six raised, two takes | -39.0 dBFS | -54.6 dB |
| handler, all six at 0, two boots | -39.0 dBFS | -54.6 dB |

So a track with the six cleared sounds as with the knobs at 0, whatever the knobs say, and no second path carries these values to the sound chip.

One thing not explained: the three takes made before the first RAM boot in USB AUDIO/MIDI mode differ from every later take by -42.1 dB, with and without the handler, at the same level. The table compares takes from after that boot.

The handler's cost is to measure with the load meter once an insert's sound code exists; it is one test a track, and twelve halfword moves an insert track, in the frame interrupt.

Tools: the frames were captured in a ColdFire-only emulator run; the unit's USB CONFIG was set to USB AUDIO/MIDI for the takes and back to USB MIDI after.

## Proof 3, the second press: the page (10 December 2026)

Development base `8e1f60a2` adds `elekloader/base/insert-fx-setup.c`. FX pressed on the FX page opens the setup page over it, as the Octatrack's FX SETUP page: the effect list on the left, where the highlighted entry is the track's effect (UP and DOWN choose it), and the effect's six setup values as knobs on the right, three over three, on knobs A, B, C and E, F, G. FX again or NO goes back to the FX page; any other page key goes to its page; TRK and the trig keys keep it open, and it follows the active track. A track's FX page with an insert gets a dotted rule between the insert's knobs and the two sends.

Everything is drawn as stock draws it, measured on stock's FX page frame: knob rings 17 pixels across centred at x 59, 85 and 111 (stock's columns B, C and D; the list takes the left column and A's) and y 21 and 48 from the top, a pointer from 0 at seven o'clock to 127 at five, labels in `fw_font` under them, stock's dotted square for a slot with no value, and the header bar in stock's header font (the fifteenth font object, `0x44d2e6fc`, which matches stock's "FX" pixel for pixel). A turned knob shows its value in place of its label and Name=value in the header for a second, as stock's do.

How the base knows the FX page shows: the parameter pages are drawn inside the main view, which is the top of the view stack on all of them, and the base's draw hook is not called for them. The FX page asks the page descriptor lookup for page 12 while it shows, at irregular times, MOD asks for page 4, SRC asks nothing. So the page follows the keys and the lookup: FX without FUNC, or an ask for page 12, means the FX page; another page key or an ask for another page means not.

| Tried (emulator, then the owner's unit as a RAM boot) | Result |
|---|---|
| FX on track 2, FX again | The setup page: TEST FX highlighted, six knobs TSA-TSG |
| Knob A turned | 64 to 74, the label shows 74 and the header Test Setup A=74, back to TSA after a second |
| DOWN six times, UP seven times | The list scrolls with arrows; each entry without setup values shows six empty slots; DEFAULT at the top |
| DEFAULT chosen, FX | The stock FX page (BR, OVER, SRR, SR.RT, DEL, REV, CHR, OD.RT) without the rule |
| TRK + TRIG 3 with the page open | It follows to track 3 (TEST FX) |
| SRC with the page open | SRC's page |

Still open in this proof: the list's further entries are names only (FUZZBOX to VIBRATO act as Default until their code exists); after NO or FX closes the page, stock's header shows the pattern's name and tempo (UNTITLED, 120.0) for a moment, not yet explained. Two key cases found in proof 4 are fixed there.

**A double tap, as on the Octatrack (changed 10 December 2026, after the owner tried it on the unit).** The first version opened the page on any second FX press, however late. Now only a double tap opens it: stock's key scan marks the second press of a key inside its double-press time with flag 4, as the Digitakt, Analog Rytm and Analog Four scans do, and the page opens on that press. A slower second press stays stock's. The double tap works from any page (its first press opens the FX page); a single FX or NO closes the setup page, and the second press of a double tap that closed it does not reopen it.

| Tried (emulator, image `fx18`, a tap is a 10M-instruction hold) | Result |
|---|---|
| SRC page, FX FX (double tap) | The setup page |
| FX, 60M instructions, FX | The FX page stays |
| Double tap, then a double tap again | Open, then the FX page |
| FLTR page, double tap on FX, then FX once | The setup page, then the FX page |

The emulator sends key presses through the panel's serial line into stock's own key scan, so the flag and the double-press time are stock's. On the unit: not yet tried.

**The list works as the Octatrack's (changed 10 December 2026, owner: "first select an FX from the FX list and then with yes we load it").** The cursor starts on the track's effect; UP, DOWN and LEVEL move it and load nothing; YES loads the effect under it with its initial setup values, and the page stays open (the refusal for a full kit block now comes on YES). The right side and knobs A to G stay on the loaded effect while the cursor moves. On the Octatrack FUNC+FX opens FX SETUP too; on the Digitakt II FUNC+FX is stock's send effect pages (Delay (1/3), Reverb (2/3), ...), so it stays stock's, and with the page open it closes the page and goes on to stock. Only the marks changed (below).

| Tried (emulator, image `fx21`; `fx19` for the first four rows) | Result |
|---|---|
| Double tap on track 1 (Default) | The cursor on DEFAULT |
| DOWN twice | The cursor on TEST C; the right side still Default's empty slots |
| YES | TEST C loaded |
| UP, YES | TEST FX loaded, its six knobs on the right |
| LEVEL 3 detents, then 1 back | The cursor on TEST DRIVE, then TEST C |
| YES, FUNC+FX | TEST C loaded; stock's Delay (1/3) page |
| FX, then a double tap | The FX page with the insert's knobs and the rule; the page again, the cursor on TEST C |

**The marks (changed 10 December 2026, owner: the mark had a gap at the bottom but not at the top).** The loaded effect's row is a solid bar and the cursor a 1-pixel outline, the Octatrack's marks (its FX SETUP in the OS 1.40C emulator: the loaded row inverted, the cursor boxed). Both now leave one blank pixel on every side of the name: the bar covers the row's text plus a line above and below, the outline sits one line further out, the name starts two pixels in, and the rows moved up a pixel so the lowest row's outline fits. The Octatrack has no FX page 2, so there is nothing of it to copy.

On the unit (image `fx24`, booted from RAM; the double tap posted over the link as FX with stock's flag 4, not pressed by hand): DEFAULT as the bar, DOWN twice put the outline on TEST C, and a pixel read of the screen shows one blank row above and below both names and one blank column left of them.

## Proof 4, saved: passed in the emulator (10 December 2026)

Development base `57073801` (image `fx13`) keeps each track's choice and its six setup values in the kit, through core's kit data (`core_kitdata`, the block every module's kit data shares, which SAVE PROJECT and the kit's own save write), under the tag `FXI1`. The block is compact, 72 bytes a kit: four effect tags of four characters, a four-bit number a track saying which of the four it uses (0 Default), and six setup values for each of up to eight tracks with an effect, in track order. So a kit holds at most four different effects on at most eight tracks; a choice past that is refused, and the setup page's header says Max 4 FX, 8 tracks for two seconds while the track keeps its effect. The main values need nothing new: they live in the stock FX slots, which the kit already saves.

A kit without the block, as every project from before has, reads Default on all tracks. A tag the base does not know reads Default too, and its record stays that track's so the others keep theirs. The kit's FX record has unused indices (1 to 24, which no stock row names) that would lift both limits, but writing them needs hooks on stock's kit load and save, a change to core; that is left for a later base.

| Tried (emulator, the card image as the project's storage) | Result |
|---|---|
| A new project, FX, FX on any track | DEFAULT; the FX page is stock's |
| TEST FX chosen on track 2, TSA turned to 84 | Kept on the kit: pattern A02 (another kit) shows the stock page, back on A01 the insert page and TEST FX with TSA 84 |
| SAVE PROJECT AS (001), then track 2 set to DEFAULT, then LOAD PROJECT 001 without saving | Track 2 has TEST FX again, the insert page with the rule, TSA at 84 |
| TEST FX, FUZZBOX, LO-FI 2 and MACKITY on tracks 1 to 4, VCA160 tried on track 5 | Refused: track 5 stays on MACKITY, the header says Max 4 FX, 8 tracks, then FX Setup |
| FX page, SETTINGS, NO, FX | The setup page (before the fix, a menu's key made the base forget the FX page) |
| Setup page open, TRK held, TRIG 2 | It stays open on track 2 (before the fix, holding TRK closed it: stock puts its track chooser on top of the main view) |
| SRC, then FX | The FX page, not the setup page |

Not tried yet: a power cycle on a unit. Only the owner's projects are on it, and saving would overwrite one; the emulator's card load above reads the same block through the same path.

## Proof 5, one effect a track on the sound chip: passed in the emulator (10 December 2026)

The ColdFire tells the sound chip each track's effect in the transfer's tail: word 13 holds the magic `FXI1`, words 14 and 15 a four-bit effect number a track (track 1 lowest; 0 Default). Words 0 to 10 stay a module's frame writer's and 16 to 66 the machine wire's; words past 66 garble the sound. `insert-fx.c` writes them on every frame.

On the sound chip, `planDt2Inserts` (`src/engine/elektron/dt2-sharc.ts`) builds a dispatcher at the entry of stock's send driver (short-word PC `0x1c18a6`), once per 32-sample block before the sends read the sixteen track buses (`0x252df8 + 0x100 * track`, 32 left floats, then 32 right). For each track whose number is not 0 it calls that effect with the track's bus. An effect is either assembly (`CALL`, the bus in I0) or C compiled with Selache (`CCALL`, the bus in R4 and the track's state in R8, as selcc's convention passes them). A frame receiver copies words 14 and 15 when word 13 carries the magic, and clears them otherwise.

What the dispatcher keeps for stock: MODE1 first, then it clears MODE1's PEYEN, BDCST9 and BDCST1 so every effect starts in single-lane mode; ASTATX/Y, STKYX/Y, R0 to R8, R12, S0 to S15, I0 to I2, I4, I12, M4, M5, M12 and L0 to L2 (42 words, restored in reverse, MODE1 last). The S registers are in the list because selcc's code may run in SIMD, and stock holds live values there at this site (S0 was 0.7071 in the emulator). R3 and R5 to R7 are in it because selcc treats R0 to R7 as scratch, while the SHARC's own C convention, which stock is taken to follow, keeps R3 and R5 to R7 across a call. The assembler learnt the S registers and `BIT SET|CLR|TGL` for the status registers, each encoding checked against Selache's selas.

C effects are built with `SELCC_NO=simd_edges`. selcc places an instruction in the slot after a switch into SIMD mode, where the hardware still runs single-lane, since a MODE1 write takes effect an instruction late (the programming reference; Selache's simulator models it). The emulator applies the switch at once, so that instruction ran in SIMD and swapped S3 and R3: the C halve came out with every second sample zero. With `simd_edges` the slot holds a NOP and the code runs the same on both, for 3 cycles more a call. Real hardware should not need it, but it was not tried there.

| Tried (coupled ColdFire and sound chip emulator, image `fx22`; each take compared with Default aligned on the note's start) | Result |
|---|---|
| Track 2, TEST FX (assembly halve) | -6.02 dB; every sample of the first 4,000 exactly half; residual -95 dB |
| Track 2, TEST C (C halve) | -6.02 dB; every sample exactly half, both channels |
| Track 2, TEST DRIVE (C cubic drive and one-pole) | +14.99 dB |
| Track 1 with track 2 on TEST C | Unchanged (residual -98 dB) |

The residual of -95 dB rather than zero comes with the note starting one or more blocks later than in the Default take (the setup's key presses cost time); a halve of floats is exact, and the ratios are.

**Cost, from the coupled emulator** (instructions a 32-sample block; the unit measured 1.3 times the emulator's count when idle). Measured while the dispatcher's saved set grew, so the dispatcher figures may be about 40 instructions low:

| | A track | Sixteen tracks | Of the 666,667-cycle block, sixteen tracks, times 1.3 |
|---|---|---|---|
| Dispatcher with no effect chosen | about 10, plus about 210 a block | | 0.04 % |
| Assembly halve | 333 | 5,322 | 1.0 % |
| C halve | 108 | 1,728 | 0.3 % |
| C drive | 1,046 | 16,740 | 3.3 % |

The cost a track is the same with notes playing or not. With all sixteen trig keys held and a drive on every track, the busiest scenario measured, the block took 261,746 instructions, about 51 % of the block on the unit. Memory in L2: the dispatcher 4,324 bytes (three effects, sixteen tracks unrolled), its data 176, the assembly test insert 64, the C code 680 (its link range ends below the dispatcher), and the drive's state 16 bytes a track.

**Round 3 (10 December 2026, afternoon), in the emulator and from stock's code.**

*The dispatcher for C effects* (`ab4e0ba78`). C effects get what Selache's code expects: an optional stack of the dispatcher's own (stock's is a 2 KB circular one in L1, `L7` 994 words at the site), MODE1 set to selcc's environment (PEYEN, broadcast, bit-reverse, ALU saturation, SSE and TRUNCATE off; RND32 and CBUFEN on) and restored on exit, an init call `init(state, params)` when a track's effect changes, and a per-track parameter pointer in R12. The unrolled code became a sixteen-track loop with a quiet path: 4,324 bytes become 1,348 (1,424 with init); instructions a block, old and new: none chosen 253 and 23, one C halve 267 and 226, sixteen C halves 477 and 481, sixteen drives 525 and 577; a block in which numbers change about 480 more for sixteen tracks. The six proof-5 takes give the same PCM as before, bit for bit; a C effect with a 1,068-byte frame on the own stack reading its gain from the parameter table sounds as the C halve; A, B, A on a track inits twice. Seven deliberate breakages of the dispatcher each fail a test.

*The caches and where effects live.* Stock's start-up turns on the sound chip's instruction and data caches (16 KB each) and leaves all of L2 cacheable except `0x200fa000`-`0x200fe000`. Selache's simulator counts L2 code with the cache off, so its L2 figures overstate a warm unit about twice. Placement: code in cached L2 as now; small per-track state (Mackity, Transient, Phaser, Fuzzbox: 40 to 296 bytes) in the untouched tail of L1 block 1 (`0x2d7800`-`0x2ec000`), cleared by the init call; the Flanger's 8,276 bytes a track in cached L2; the C stack in L1 block 1. Estimated cost of sixteen instances with that placement, of the 666,667-cycle block: Mackity 9.4 %, Transient 13.3 %, Fuzzbox 16.1 %, Phaser 17.9 %, Flanger 19.0 % (code in L2 with the cache off: 19 to 33 %). The instruction cache's miss cost is estimated from the data cache's, and four different effects in one kit plus stock's own L2 code share the 16 KB instruction cache, so these are lower bounds for mixed kits; a unit measurement settles it. At the current limit of eight insert tracks every port fits the guard's provisional budget; at sixteen only Mackity does.

*Parameters.* The six main values reach the sound chip in stock's own frame: the receiver reads an insert track's six values from the frame body before stock does and clears them, so stock's tone stage never sees them (in 9,862 rendered blocks stock's copy matched the receiver's read; with the clearing, knobs at 127 gave the same PCM as knobs at 0, without it +20.5 dB). Setup values travel as six channel, index and value pairs a frame in tail words 0 to 15, with a check word and a sequence; the effect numbers move to words 2 and 3. Tail words 0 to 15 and 67 to 70 written every frame left stock's sound unchanged, so the earlier garbling past word 66 comes from the ColdFire's side. The sound chip's receiver costs about 780 instructions a frame for eight insert tracks. Not done: the ColdFire's writer (a prototype compiles, not run), reading the sound chip's echo on the ColdFire.

Still open in this proof:
- **A frame without the magic no longer resets every effect (fixed 10 December 2026).** The receiver wrote 0 for every track on such a frame; with init on change, the next good frame re-initialised each effect, which empties a flanger's delay line. The mailbox receiver below keeps what it holds on any bad or stale mailbox.
- **Not tried on a unit.** A RAM boot replaces only the ColdFire's MAIN OS; the sound chip runs the flashed section 7. So the sound chip's half needs a flash.
- **Default with three or more voices (settled 10 December 2026, round 3).** The dispatcher with no effect chosen sounds exactly like an image with no render hook at all but the same added bytes in the sound chip's section (same PCM, bit for bit; the same transfer frames and replies). What differed in the earlier takes was one voice's note-on landing one frame (32 samples, 0.67 ms) earlier or later, because a key press fell near a frame boundary in the coupled emulator; every voice is otherwise unchanged. Stock alone moves a note by a frame when the key press moves by 19 ColdFire instructions. Which images land on which side depends on the sound chip section's contents in a way not yet explained (it does not follow the added size), so insert images are compared per voice aligned on its onset, or by the transfer frames, where only the note-on frame should move, never against a reference image of a different size. On a unit the phase between a key and the frame grid changes at every boot, so this is ordinary jitter, not a defect.
- The C code, the composer and the Selache build used here were local development tools then. Since 11 December 2026 they are in the repository: see [In the repository](#in-the-repository-11-december-2026).

## The parameter transport: in code, checked by tests only (10 December 2026, evening)

Round 3's proposal, built. The tail words 13 to 15 above are gone: the ColdFire (`insert-fx.c`) writes a mailbox into tail words 0 to 15 every frame, and the sound chip's receiver (`planDt2Inserts`) answers with an echo in reply words 632 to 635. The layout is in `dt2-sharc.ts` beside `DT2_INSERT_MAILBOX`.

- **Main values** go in stock's own frame. For every track whose held choice is not Default, the receiver copies the six from the frame into the track's row of a parameter table (16 words a track, values as stock's: the knob's value << 8), then clears them there, before stock reads the frame (round 3's P1 order).
- **Setup values** go as six pairs a frame: changed values first, then every live value in turn, so a lost frame heals within eight frames.
- **Choices** go in every mailbox (words 2 and 3). The receiver takes a mailbox only when its check holds and its seq is newer than the last it took; otherwise it keeps its choices and the last values, and still clears the tracks it holds.
- **The handshake.** The ColdFire also clears a track's six until an echo less than 16 frames old shows the sound chip holding that track's exact choice, from a mailbox at least as new as the change. While it clears a track, it marks it so the sound chip keeps the last values, and every other frame one such track, in turn, sends its six as pairs. So a sound chip without the receiver (every RAM boot so far) never hears an insert's values. This takes in the review's four notes: the fair turn, one freshness rule, no trust in an echo older than the change, and the seq check.
- **C effects** get the track's row as their third argument (R12) unless they give a parameter table of their own.

Checked: the sound chip's receiver runs in the dispatcher's test interpreter (`dt2-sharc.test.ts`). The tests cover a good mailbox, values copied and cleared, a ColdFire-cleared track, bad, repeated and older mailboxes, the first seq, the seq wrap, stray pairs, non-render frames and the cost. That cost is about 150 instructions a frame with every track on Default, and under 900 with eight insert tracks. The ColdFire's handler runs on the host (`sdk/tests/dt2_insert_fx_host.c`). Those tests cover the mailbox, clearing with no echo, confirmation, a stale echo, 1, Default, 1 within the echo's delay, a different held choice, the fair turn, and a kit load with eight tracks. Two deliberate breakages each fail it. The development base builds, and the release base still matches its pin.

Not checked: the coupled emulator (not yet set up on the machine this was written on), so no PCM take; reply record 1's echo (round 3 read it as 0; the ColdFire now trusts an echo for 16 frames, so one good record is enough); the ColdFire's writes of tail words 0 to 12 on a unit; any unit run.


## Stress run, 10 December 2026 (owner's MKII, development image fx15, RAM boot)

Pattern A02 grid-recorded, a trig on every step of all 16 tracks, unsaved. LOFI2 in DOWN with Feedback raised, added a
track at a time; `dt2_link.py load` (the sound chip's own block time, 666,667 cycles a block):

| LOFI2 tracks | avg | dearest block | heard (owner) |
|---|---|---|---|
| 0 | 59.6 % | 66.2 % | |
| 4 | 70.6 % | 75.5 % | |
| 8 | 81.1 % | 85.7 % | |
| 10 | 86.2 % | 90.6 % | |
| 12 | 91.7 % | 96.4 % | |
| 13 | 94.2 % | 99.2 % (peak 102.2 %) | crackle starts about here |
| 16 | 101.6 % | 106.7 % | |

One LOFI2 in DOWN costs about 2.6 points (about 17,000 cycles), half the simulator's estimate. Past 100 % the sound chip
crackles but keeps running: the ColdFire kept every frame (1,500 a second) and the link answered throughout. A guard
must refuse a pick that would take the dearest block past about 95 %; tracks 9-16 ran unsaved (stress build only).

## The send site (read from the OS 1.17 sound chip code and confirmed on the owner's unit, 10 December 2026)

Stock's send driver (entry 0x1c18a6, where the insert dispatcher hooks in) mixes the sixteen track buses into the send buses, then calls the three send effects, each from exactly one place, each as a C call with `r8` its object and `r12` at an in/out record (input pointer pair at 0x252d40, output pair at 0x252d48):

| Call at PC | Effect function | Object | Send |
|---|---|---|---|
| 0x1c1d3d | 0xb82680 | 0x252504 | chorus |
| 0x1c1db4 | 0xb82150 | 0x2524e8 | delay |
| 0x1c1e6d | 0xb80fe0 | 0x2524cc | reverb |

Confirmed on the unit with a test image (fx25) whose three slots called stock's function and then silenced that send's output for 2, 4 and 8 s of a 32 s cycle, recorded over USB audio with one send up at a time: the delay dropped about 4 dB for 4 s, the reverb about 1 dB for 8 s, the chorus about 6 dB for 2 s. Going through the slots changed nothing audible otherwise, and the unit ran without a stall. The chorus runs first and its return feeds the delay and reverb inputs; the delay's return feeds the reverb's. A send slot replaces the target of one call with a base trampoline: STOCK jumps on to stock's function unchanged; a module effect copies the input pair into a bus, runs the same per-track process the inserts use, and writes the output pair.

## Send effects, first run (owner's MKII, development image fx31/fx32, 10 December 2026)

Each send's call now goes through the base's send slot (channels 16-18, chosen on Send Setup: FUNC + double tap on FX).
Recorded over USB audio, pattern A04 (four tracks, sparse hits, delay send full, reverb and chorus off, not saved):
- STOCK on every send: the take matched stock's own (fx29 without the slots) sample for sample in level and spectrum.
- FLANGER on the delay send: the take changed (+0.9 dB RMS, 1-2 dB more in every band from 50 Hz to 15 kHz, no clicks:
  the largest sample step fell from 0.102 to 0.070); back on STOCK it matched the first take exactly.
- Sound chip load with the Flanger on the delay send: 44.7 % average, 48.4 % dearest block (stock alone 44.5 %).
Testing trap: right after a boot the first remote pattern setup sometimes doesn't take, and the take is digital
silence. The sound chip's load tells it: 41.7 % is the idle load; record only once it reads higher.
Not tested yet: the other effects on a send, the reverb and chorus sends, a send effect's Mix (it should be fully wet).

## Send Setup: what the owner wants next, and what the unit showed (10 December 2026, evening)

Owner, after trying it: the first FUNC+FX tap of the double tap steps stock's send page before Send Setup opens, and an
effect chosen for a send should replace that send's stock page (with FLANGER on the delay send, FUNC+FX shows the
Flanger's knobs where TIME, X, WID ... were). Both are open; read on the unit with the development base:
- Stock asks the page descriptor lookup for page 13 on all three send pages (Delay, Reverb, Chorus); the FX page is 12.
  Replacing a send's page therefore needs the showing sub-page, which the lookup does not say.
- UP and DOWN step the send pages (DOWN: Delay, Reverb, Chorus, then stays; UP back), from the link too. FUNC+FX from the
  link steps them only on entry: a tap posted later by the base (held back for the double tap's window, then
  replayed) opened Delay (1/3) from SRC but did not step from Delay to Reverb. Leaving and coming back with FUNC+FX
  shows Delay (1/3) again.
- So a plan that needs no stock patch: hold FUNC+FX back for the window; a second tap opens Send Setup on the send the
  base tracks itself (0 on entry, counting its own steps); a single tap is replayed as FUNC+FX on entry and as DOWN
  (or UP, UP to wrap from Chorus) on the send pages. The tracked sub-page then picks the replacement descriptor for
  page 13. Untested; a person's own UP/DOWN on the send pages must be counted too.
- Send effects are fully wet: the base pins an effect's MIX at 127 on a send and shows its knob as an empty slot.
  Air Chorus (131 KB of state) is a send-only effect (DT2_FX_SEND_ONLY): one block of its own after the dispatcher's
  stack, allowed on one send at a time and refused on tracks ("Send effect only", "On another send"). Built into
  fx33 (flashed); its price is a provisional 16,000 cycles until measured on the unit. Not yet heard.
- RAM boots fall back to the flashed OS when sent within about two minutes of a restart; later ones work.

## In the repository (11 December 2026)

The effects, their build and the composer are now part of the repository and of the development base's build, so a
development image with the effect list builds from a clean checkout with no local tools.

- **One folder an effect** under `sdk/effects/` ([README](../../sdk/effects/README.md)): `effect.json` (list entry,
  knobs, price, sound code), the C port, its tests against the reference model, LICENSE and credits. Fuzzbox,
  Mackity, Phaser, Flanger and Transient have code; the other seven list entries have none yet and pass their tracks
  unchanged (a gap in the dispatcher's list keeps every other effect's number).
- **The list is generated.** `node scripts/dt2-effects.mjs records` writes `base/fx-fixture.c` and base.json's
  core_fx contributions from the `effect.json` files; `--check` fails on a stale file. The twelve records came out
  byte for byte as the hand-kept ones. Every price is marked provisional until measured on a unit.
- **The code is built with the vendored Selache** (`scripts/selache.mjs` builds selcc, seld and selsim with cargo once
  a pin, about 50 s, cached outside Git). `machine-base.py` compiles every effect on each development base build
  (about a second; compiled code is not cached), links it at fixed L2 addresses and stores it in the package as
  `build.dt2_inserts`, which `composeDt2MachineBuild` (website and `link-image.mjs`) composes beside the machines.
- **Fixed places** (`DT2_INSERT_SHARC`, `src/engine/elekloader/dt2-effects.ts`): dispatcher `0x20020000`, its data
  `0x20024000`, effect code from `0x20025000`, statics (initialised and zeroed, as Fuzzbox's mode table and scratch)
  from `0x20045000`, state from `0x20055000` to `0x200c0000` in L2; small state (a block of at most 1 KB) and the
  4 KB C stack in L1 block 1's free tail. Per-track state has 19 blocks (16 tracks, 3 sends); a send-only effect has
  one. A set-style port's block holds the glue's last twelve values too (48 bytes). Today: Fuzzbox 240 bytes a
  block, Mackity 160, Phaser 344, Transient 88 in L1; Flanger 8,328 in L2. Used of each range: code 18,936 of
  131,072 bytes, statics 432 of 65,536, L1 state 15,808 of 79,872, L2 state 158,232 of 438,272.
- **Same code as the day before.** The insert test (`insert.c`) built by the vendored tools gives the same code bytes
  as the local build did; the vendored and local selcc give the same assembly for Fuzzbox.
- **Tests.** `scripts/dt2-effects.test.mjs` (records), `src/engine/elekloader/dt2-effects.test.ts` (ranges, state
  placement, the part's checks, the dispatcher with the owner's OS), and `sdk/tests/test_effects.py`: each effect
  built for the host and with selcc under selsim gives the same output bits through the dispatcher's calls (initial,
  zero and full knobs, every knob moving with fraction bits, a re-init). All five pass. With `-ffast-math` added to
  the host build, four of the five differ, so the comparison does catch a changed result. The selsim half links with
  Selache's own linker file, not the image's.
- **From a clean clone** of the branch with the tools built from nothing: the development base
  `modwerk-base-digitakt-ii-dev-37c27400.elemod` and the image
  `b601c122583cf69ebc94d908707bf5f08335a9f294521110ef5fa5571420d26e`, the same as from the working tree. The
  release base still matches its pin (`af1dd2ab`).
- **In the emulator** (that image): FX Setup lists DEFAULT, FUZZBOX, MACKITY, PHASER, FLANGER, TRANSIENT and further;
  Fuzzbox's setup shows MODE SUST and SPUT, its FX page DIST, TONE, VOL and MIX. In the coupled emulator (track 2, a
  short pattern, each take aligned on the onset against one with no effect chosen) every take ran without a halt or
  a missing block and with no non-finite sample. Level and residual: Fuzzbox -0.4 dB / -4.5 dB, Mackity 0.0 / -25.5,
  Phaser -5.3 / -1.5, Flanger (L2 state) -4.8 / -1.8; Transient at its neutral settings gives the same samples, bit
  for bit; DEFAULT chosen from the list: 0.0 / -64.4 dB, the emulator's jitter floor. Not run on a unit; the sends
  with these effects not run in the emulator.

Moving the effects to the release base takes: the `effects` key, `base/fx-fixture.c`, the insert-fx sources, their
subscriptions and the core_fx contributions moved from base.json's `dev` to `add`; `records` rerun; the L2 range
claimed in the release base's sound-chip layout; the effects' prices measured; then a new base version and pin.

### All twelve effects with code (11 December 2026, afternoon)

- **The seven new ports** (VCA160, FET76, Resonator, Tuned Comb, Vibrato, LOFI2, Air Chorus) each passed a review
  and are in their folders, all with `"api": "params"` (they read the knob words themselves). `test_effects.py`
  runs all twelve on the host and under selsim through the dispatcher's calls: identical bits, `Ran 2 tests`, `OK`.
- **Shared state.** With a block of its own for every effect the state needed about 729 KB against L2's 438 KB. A
  track or a send runs one effect at a time, and the dispatcher calls the effect's init before its first block
  whenever the number it last ran there changes: for a track the unpacked number carries an init-due mark, for a
  send slot 15 is compared with slot 14, a brake sends 0 and a kit change sends the new numbers, so every change
  passes the init (read in `dt2-sharc.ts`, `insert-fx.c` and `insert-fx-setup.c`, here and on the send page
  branch). So `placeDt2EffectState` now puts every effect whose block is at most 1 KB in one L1 pool and every
  bigger one in one L2 pool, 19 blocks of the largest member's size each; a send-only effect keeps one block of its
  own. `planDt2InsertPart` refuses effects that share blocks without an init, and `test_effects.py` runs each init
  over two different fills and requires the same output, so an init that read another effect's leftovers fails.
- **Placement** (`node scripts/dt2-effects.mjs build`): the L1 pool 344 bytes a block (Phaser the largest) at
  `0x2d7800`, 6,536 bytes, 73,336 of L1's free tail left; the L2 pool 14,112 bytes a block (Tuned Comb) at
  `0x20055000`-`0x20096760`, 268,128 bytes; Air Chorus 71,524 bytes at `0x20096780`-`0x200a7ee8`. L2 state 339,688
  of 438,272 bytes used, 98,584 left. Code 51,016 of 131,072 bytes, statics 11,224 of 65,536.
- **Prices**, still provisional. Where a port's dearest call in selsim was above the list's figure, the list now
  carries it (`first` from code in L2 with the cache off, `each` from code in L1): Resonator 16,050 -> 18,622 first;
  Tuned Comb 16,297 / 11,901 -> 24,394 / 13,439; LOFI2 23,679 / 17,157 -> 32,325 / 17,434; Vibrato 10,470 / 6,340 ->
  15,095 / 9,584; FET76 10,519 -> 11,552 first; Air Chorus 16,000 -> 16,761 first. VCA160 (9,292 / 5,734) already
  covered its figures. None is measured on a unit.
- **From a clean clone** of the branch at `806e1412b` (the shared Selache tools by pin): the development base
  `modwerk-base-digitakt-ii-dev-916c2fe2.elemod` and the image
  `eb055539de2100986b44e12066bd40e10aeadaad3288f9c72b2f2445269af46a`. The release base still builds as its pin
  (`af1dd2ab`, "Matches sdk/machines/digitakt-ii/base-binding.json").
- **Not done.** Nothing of this ran on a unit: no effect of the seven heard, no price measured, no params-api effect
  run on hardware.
