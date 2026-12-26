# Octatrack: the DSP receiver in the shared window (28 October 2026)

A dated record of the beta base change that moved the DSP loader's packet operations into the shared window (`dsp_loader.py`, `dsp_receiver.asm`, the block-3 rule in `build_core.py`), why, and what was measured. The rule for later work is in [OCTATRACK_HARDWARE_TRAPS.md](OCTATRACK_HARDWARE_TRAPS.md).

## Why and how

Octabam's demand loader (sambanks/octabam, 26-28 October 2026) runs effect code from the DSPs' shared window
(`0x30000..0x3ffff`), which both cores execute. Measured on the owner's MKII before taking anything from it (core 0,
stopped, dev builds of this base with `--dsp-burn 2000`, `--dsp-burn-window 0x36000`): idle passes a frame 2,119.2
with no burn, 2,018.8 with the loop in private P (100.4 passes, about 2,000 cycles), 1,915.7 with the same loop at
`P:0x36000` (203.5 passes, about 4,070 cycles). A fetch from the window takes a wait state; data reads do not.

- Effects stay in private P: module DSP time is already the tighter limit (findings 26, 33, 42).
- No code cache in the window: an upload is already under about 40 ms (above, 11 October), Part-switch time is the
  manager's, not the transfer's, and a cache's copy routine would cost arena words on both cores.
- What moved: the receiver's packet operations (WRITE and its read-back, SUM, BIND/UNBIND/BYPASS, BASE, PEEK, the
  refusal records), which run only on a frame with a packet. 489 words a core, at `P:0x37e00` (core 0) and `P:0x3fe00`
  (core 1), the top 512 words of each core's FX2 block 3: past every stock effect's extent (`0x3da3`, which the base
  already relied on for Sidechain's key window at `0x3dfe`) and E-Verb's and Mini Verb's 15,870 words. Both payloads'
  boot loops zero the window, so the payload record leaves the words at the arena's top and the frame path copies them
  out at the first frame, before any packet is read. The frame path, PROBE, the reply and the engines' ops 10 and 11
  stay in private P (the engines' code names private labels).
- The buffer planner (`build_core.py`'s block-3 rule): a buffer past `0x3e00` (catalog byte 2, `dsp.c`
  `BUFFER_READS`: Air Chorus and BBD declare 16,384) never takes or keeps FX2 block 3, and wide buffers are planned
  first. The resident build already keeps every buffered module out of FX2 block 2 (`mw_hook_buffer_permitted_held`:
  stock's staging and mailbox at its head), so a core's FX2 slots now hold two of them at once (were three); E-Verb,
  Mini Verb and every stock effect keep all their blocks. Owner's call, 28 October 2026: accepted for the room.
  Since base 0.8.12 block 2 is open to module effects too ([below](#fx2-block-2-holds-module-buffers)): four of
  them at once, three wide ones.
- Arena, nothing placed: 5,021 / 5,017 → 5,470 / 5,466 words (plain loader); 4,292 / 4,418 → 4,741 / 4,867 (beta
  flags). Finding 53's heavy stock Part needs 4,665 on core 0.
- On the owner's MKII (RAM boots, 28 October 2026): every build's boot uploads went through the window half on both
  cores, 0 rejected, 0 errors, 0 stalls. Beta base `ccc21bc8` (this change alone; the combined base below is `6541d7e9`): self-test passed; the bound Keep/Undo run passed 9 of
  10 steps (Sidechain, Output Matrix, Analog BD, CC Map, Recorder Loop Fix, TapeHead, VECTOR, POLY8, FM Synth, Scale
  Quantizer, Repitch, each self-tested); the tenth was refused because the project's T1 and T5 FX2 named module ids a
  synced module took (the project was then moved to DELAY there and synced to card). Its development twin `8d346525`:
  finding 53's Part loaded whole on core 0 (4,665 words, 8 effects, 0 rollbacks); Air Chorus ran on T1 and T2 FX2, a
  third on T3 was refused MEMORY FULL ("needs a buffer", 2/4), and E-Verb then took T3 (block 3).

## FX2 swaps keep their block

Found while playing the twin like a player: a track swapping one buffered FX2 effect for another (DARK REV to E-Verb on T4) was refused "MEMORY FULL ... NEEDS A BUFFER, FX2 BUFFERS 4/4" whenever the core's four blocks were in use, because the planner reserved the outgoing effect's block until the transition retired. Stock gives every slot a fixed block, and in the switch frame the outgoing effect runs its last sub-block before the incoming one's init, so the slot now keeps its own block (`build_core.py`'s buffers.c edits, `test_window_buffers.c`). Where an effect still finds no block, the box says "NO ROOM", the effect, "FX2 ON T1-4 FULL", "CHANGE ONE FIRST" (`status.c`). On the twin of `00302a7f`, E-Verb replaced DARK REV on T4 with all four blocks in use.

## FX2 block 2 holds module buffers

Stock stages through the head of FX2 block 2: 72 words at `$30000` on core A, 16 at `$38000` on core B. Up to base 0.8.11 the
planner kept every buffered module out of it. It need not: in OS 1.40C each core saves those words at the start of the frame
and puts them back before its track loop.

| | save | staging | restore | first effect call |
|---|---|---|---|---|
| core A | `P:$a8`-`$af` | `$b0`-`$e6` | `$36a`-`$371` | loop from `$385`, dispatch from `$4b4` |
| core B | `P:$4b`-`$56` | `$4b`-`$af` | `$172`-`$179` | loop from `$18b`, dispatch from `$2a9` |

Every read of the init and proc tables is in the track loop, so no effect inits or runs between save and restore, ours
included. What the base patches between them (the committed image against stock's, 25 December 2026): on core B its counted wait
for core A at `P:$57` (`c1wait`) and the frame hook at `P:$76`, on core A Output Matrix's two sites, `P:$257` and `P:$30a`. The
wait writes only its count, one X word past the dispatch tables. The hook handles one packet (program words, table entries, a
dormant feature's fixed words, reads). None of them writes a head word, calls an effect or clears a slot's buffer; a change to
one must keep it so. The frame recovery of dev builds (`--frame-recovery`) keeps its words in block 3's tail.

Checked in `dsp_host` on 25 December 2026, with stock's own frame code run from the OS image before every block: after it all 256
words from the block's start are as before on both cores, and E-Verb rendered there is bit-identical to a render without it, over
48,000 frames on each core. With stock's restore cut, it is not.

On the owner's MKII (25 and 26 December 2026, RAM-booted development twin `09e5b12b` of base 0.8.12, all tracks muted): Mini Verb,
Echo Hall, Glitchbox, Scat Johnson and Dub Johnson each ran on FX2 of all eight tracks at once, with FILTER on every FX1; base
0.8.11's twin admitted six Mini Verbs there. With Sidechain Compressor keyed on both cores the first three still ran on all eight.
Eight Mini Verbs recorded over USB before the track levels: the four copies of T5-T8 are alike in level and tail, no click in the
tails, and Main and Cue stayed at exact zero. Not tested: an MKI. Core B's 16 words are the metronome's click. What stock's
effects on T3 and T7 risk too when core B runs late: core A copies core B's mailbox (`$9b`-`$a2`) before it waits for core B
(`$a3`), so it can take 16 words of the buffer for the click, and core B can read core A's staging after the restore.

The click with block 2 in use (26 December 2026, `ot_emu --dsp`, twin `09e5b12b`, noise into eight THRU tracks, muted, each with
Mini Verb on FX2): between clicks every Cue, Main and phones sample was 0, and no click differed more from the dry ones than
those do from each other. On the MKII only the load with the metronome on was seen: USB Main and Cue leave the read-back
(`P:$2df`, `$2e2`) before stock adds the click (`P:$2f2`), so no USB recording holds it.

## Module effects start one a frame

An effect's init runs in the 16-sample frame its id reaches the slot, and one that clears its delay memory there is dear. Up to
base 0.8.11 `dl_start_gate` let every slot that was ready start at once, so a Part change could bring eight inits on one core in
one frame. It now lets one module effect a core start in a frame; the rest wait in `queued` and are judged again when their turn
comes, in the DSP's order. Stock's effects neither wait nor count. The last of eight starts 8 frames (2.9 ms) after the first; its
track plays without that effect until then. No DSP word changes.

Percent of a frame (72,520 cycles), the most copies the base admits, all in the dearest trig-split block, stock's own work
included. Cycle model of 25 December 2026, raised by an effect's unit reading where there is one:

| | T5-T8 at once | T5-T8 one a frame | T1-T4 at once | T1-T4 one a frame |
|---|---|---|---|---|
| Vibrato 0.1.0, 8 | 101 | 77 | 98 | 74 |
| TZ Flanger 0.1.1, 8 | 68 | 47 | 65 | 44 |
| Tuned Comb 0.1.0, 5 / 6 | 119 | 77 | 135 | 84 |
| Cassettebox 0.1.0, 6 / 7 | 102 | 91 | 113 | 100 |

On that twin, 180 Part changes while playing (60 each between stock and 16 Mackitys, stock and 16 Vibratos, 16 TZ Flangers and eight
Mini Verbs) left no stop, no skipped frame and no new record. Tuned Comb and Cassettebox were not run.

Cassettebox takes 89 and 98 % there with nothing starting: its price is too low, not its start too dear. After a late frame, which
never reaches the DSP, two starts can share the next one.

## Played like a player

Owner's steer: test with patterns, banks, Part switches and FX switches and listen for artifacts, not long churn runs. Same 80 s session on development twins of this branch and of `origin/main` (project LIVE/PROJECT 2610192 reloaded to its saved state, BBD, Tape Echo, E-Verb and Air Chorus synced; PLAY, picks of DARK REV, LO-FI, Air Chorus, SPRING and PLATE REV and E-Verb, Part 2 and back, bank B and back), 20 USB channels recorded: MAIN 0 dropouts and 0 clicks on both builds, the largest second difference within 400 ms of each action within 2 % between them, 0 rejected packets and 0 rollbacks. A 2.2 ms run of exact zeros on T4 about 1.3 s after DARK REV was picked there appears on both builds (not this change; cause not looked at). The combined base `6541d7e9` (with fix/base-oct28 and the firmware codec) RAM-booted, passed its self-test and synced Sidechain, Analog BD, E-Verb and BBD with a passing self-test; its twin `54180e46` played the same session as `origin/main`.

## A lead: packet work at core 1's frame head

The receiver's hook on payload B (core 1) sits at `P:$76` (`FRAME` in `dsp_loader.py:27-28`), between core 1's two word-by-word handshakes with core 0 at the head of its frame, and on a frame with a packet it runs WRITE, BIND, UNBIND, PEEK and SUM there. Work at that site has been reported to stall the frame exchange during demand loads while playing: a copy plus an effect bind there stopped core 1 in about 2 of 3 ten-minute program-change runs, with core 0 then waiting for it for good; the copy alone did not; and moving the work to the frame end (`P:$342`, displacing `move #>$426,r7` instead) gave 12 clean runs of 12. Reported on another unit, not yet measured on a Modwerk base, and no Modwerk stall record has been read against it. Modwerk's packets are far shorter than that copy, but the bind was what made the difference, and BIND is how every module effect goes live. Sorting the stall records by core 1's last packet (`dsp.c` keeps each core's last header; a separate change) decides whether moving BIND and UNBIND off the frame head is worth base room; such a move replays the word it displaces and has to check that r6 still points at the packet there.
