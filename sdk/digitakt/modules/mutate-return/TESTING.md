# Mutate Return testing

Version `0.1.0-experimental`. **Emulator only: nothing here has run on a Digitakt.** Results below are what was observed; anything not listed is not tested.

## Build

| | |
| --- | --- |
| Source | branch `module/digitakt-mutate-return` from `e68348a10`; `cat src/*.c src/*.h src/*.s \| sha256sum` = `7992c6840326fc829cae613bff7992aeaac7df5e69b9544b07f6d969292b9179` |
| Stock OS | Digitakt mk1 OS 1.54, SHA-256 `f78ba80f…3e3cf6`, kept outside the repository |
| Toolchain | `sdk/build/Dockerfile` image (`modwerk-source-tools`, m68k-elf GCC 16.2.0), run with `--network none` |
| Image | `node scripts/link-image.mjs --elemod vendor/elekloader/catalog/core-4.4-os1.54.elemod --module digitakt:mutate-return`, local test image SHA-256 `25d5cd77…b8acbb1` (not committed); items 2–3 and 7 ran on the earlier builds `70196b81…` and `5de717ec…`, which differ only in the step-flag mask, the two-step lag (item 9) and the pending return (item 10); items 4–6 and 10 were run again on `25d5cd77…` with the same results |
| Emulator | digiemu `c1b5735` with its six pinned Unicorn patches (`emu.unicorn_compat`: compatible) |

## Host tests

`python3 -B sdk/digitakt/modules/mutate-return/tests/test_engine.py`: about 2.35 million checks, 0 failures, under ASan and UBSan. They cover: every value stays in its stock range over long runs with random settings; notes land in the chosen scale; KEEP BEAT never changes a protected step and KEEP TRIGS adds no trig; VEL, LEN, micro timing and NOTE stay within their spread of the snapshot in DRIFT and WOBBLE; ORDER 127 returns any step in one pass; AMOUNT 0 with ORDER 0, and a pass EVERY skips, change nothing; ORDER 40 brings every step of a drifted pattern back within 100 passes.

## Memory

`ramSpare` from `link-image.mjs`: 128,688 bytes with core 4.4 alone, 115,004 with Mutate Return, so the module takes **13,684 bytes**. No fast SRAM. Nothing runs in the audio render.

## Emulator (digiemu, OS 1.54)

1. **Boot.** `emu.fwcheck --no-timing --no-boot-strict` with the stock file as baseline: container, prepare, bootloader, boot and run pass. Against stock 1.54 under fwcheck's own key script (TRIG, SRC, FLTR, AMP, LFO pages, a trig, PLAY, STOP), every snapped screen is the same and the audio is identical (7.9 s). The first screens differ at 1,138 ms (the SETTINGS list is one row longer).
2. **SETTINGS row and page.** SETTINGS, DOWN 9 times: the last row reads MUTATE, OFF. YES opens the page on CHAOS with NO SNAP; YES takes the snapshot (READY, track 1's box filled); knobs change their values; DOWN shows SHAPE, UP goes back; NO closes the page and stock's SETTINGS list is drawn again, the row now reading ON.
3. **Step flags.** In grid recording, track 1's note trigs read `0x0281`, `0x2281` and `0x2291`; empty steps `0x0000`, `0x0010` or `0x0290`; FUNC + trig placed a trigless lock reading `0x6811`. The module leaves steps with bits `0x4800` alone. A first build that left alone every step with any bit but `0x0001` changed nothing, which is how this was found.
4. **Mutation while playing.** Default project, track 1 (eight trigs), snapshot taken, AMOUNT 127, NOTE 4, VEL 60, TIME 64, ORDER 0, PLAY, track 1 read from the playing pattern's data every 2 s for 12 s: NOTE, VEL and micro timing of the trig steps changed from pass to pass within their ranges (notes 57–63 around the track's 60); the trigless lock and the empty steps stayed as they were.
5. **STOP.** After STOP, track 1 read exactly as the snapshot again (NOTE, VEL, LEN -1, micro timing as entered).
6. **ORDER.** PLAY for 4 s with the chaos above, then AMOUNT 0 and ORDER 127 turned one detent at a time while playing: 3 s later track 1 read exactly as the snapshot.
7. **Knob turns.** In digiemu, a turn of many detents sent as one event (`Session.turn(enc, 127)`) did not arrive as that many steps; single detents did. Real knobs send small steps; to look at on a unit.
8. **Run state.** No halt in any run (`Session.halted` None).
9. **Timing (sequencing.md).** Track 1 at 2x (FUNC + PAGE, SCALE 2x), length 11, swing 76 % (TEMPO page), AMOUNT 127, VEL 100: the playhead byte and track 1's VEL bytes were read every 5 ms for 6 s, then through a tempo change while playing (98 to 91 BPM on the TEMPO page) for 4 s, then through a pattern change for 15 s. 91 writes; in continuous sampling none to the step playing, the step just left or the next step (four writes first seen right after a pause in sampling, while keys were pressed, are not counted). Writes stayed within steps 0–10 of the 11-step track and went on after the tempo change. The step byte's intervals were even (about 75 and 80 ms, the UI tick's grain) with 76 % swing: the byte moves on the straight grid. So the mod writes two steps behind the playhead, where a swung or late trig has already played.
10. **Pattern change.** PTN held + trig 2 while playing: the change took effect after CH.LEN (64 steps). After it, no write to pattern A01 and none to A02. STOP on A02 left A01 as it was; back on A01 (PTN + trig 1, stopped), A01 read exactly as the snapshot.

11. **Load.** `emu.fwcheck` with cycle timing (MCF5441x model, 250 MHz, zero-wait memory) on image `25d5cd77…cbb1`, demo pattern playing for 8 s. Mutation off: audio block 100,548 of 166,685 cycles on average (60.3 %), worst 103,933 (62.4 %), render margin 37.6 %, CPU busy 61.9 %. SETTINGS > MUTATE, all 16 tracks on, snapshot, AMOUNT, TRIG, NOTE, VEL and TIME raised, then PLAY for 8 s: audio block 60.3 % on average, worst 103,790 cycles (62.3 %), render margin 37.7 %, CPU busy 62.6 % (this run also draws the page). The audio block does not change: the module only runs in the UI tick.

## Test procedure (stage 1, 2026-12-09)

`npm run test:procedure -- digitakt:mutate-return --no-unit --stock Digitakt_OS1.54.syx --elemod core-4.4-os1.54.elemod --label MR01` on revision `e68348a1` plus this module (uncommitted). It stopped at step 1: `module:doctor` names two lines that only a later step can clear, the pinned `.elemod` for the browser builder (after the pull request) and `author-hardware` evidence (after stage 2). Steps 2 and 4 to 10 do not exist for the Digitakt mk1 yet (no USB link, no emulator rehearsal, soak or price on the unit). So stage 1 is the emulator work above, on the build named there: image `25d5cd77a10f729ae976031357989d9a621a3b8956f087faab8b0cc92b8acbb1` (OS 1.54, core 4.4, sources unchanged since). It is not hardware evidence: every unit result comes from stage 2.

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Swing 76 %, track at 2x, length 11 | the mod writes steps while they play and must not hit a swung or late trig | emulator item 9 | pass (emulator) |
| Tempo change while playing | the mod keeps no clock of its own | emulator item 9 | pass (emulator) |
| Pattern change while playing, STOP on the other pattern | it writes into the pattern data by address | emulator item 10 | pass (emulator) |
| Trigless locks and other step kinds | it rewrites step flags | emulator item 3 | pass (emulator) |
| STOP and ORDER give back the snapshot exactly | the promise of the module | emulator items 5, 6 | pass (emulator) |
| SETTINGS list one row longer | it adds a menu row to a stock list | emulator items 1, 2 | pass (emulator) |
| Load with all 16 tracks mutating | it runs every UI tick | emulator item 11 | pass (emulator) |
| Track speeds below 1x, 64-step tracks, 1/32 swing | other step timing | — | not run: to the developer (stage 2) |
| Hand edits on a mutating track | the mod must take the edit as the new snapshot, not overwrite it | — | not run: to the developer (stage 2) |
| Project save while mutated, reload, power cycle | the snapshot lives in RAM only | — | not run: to the developer (stage 2) |
| MIDI tracks 9–16 | other track data | — | not run: to the developer (stage 2) |
| Beside other Digitakt mods | shared SETTINGS list and key events | — | not run: no other mod in this build |
| Sound and timing by ear | only a person at the unit can judge | — | not run: to the developer (stage 2) |

## Developer's test on the unit (stage 2)

Image `25d5cd77…cbb1` (sha256 above), sent with Elektron Transfer to throwingsnow's Digitakt I on OS 1.54, 2026-12-09. Their report, as given: "Funktioniert!" (it works). Asked which of the nine points they checked: points 1 and 2, the boot, the SETTINGS > MUTATE row and page and the README's quick tutorial. Played 15 to 60 minutes; nothing odd noticed. Points 3 to 9 (timing by ear at other speeds, lengths and swing; the SHAPE page, TRIG, LEN, EVERY, WOBBLE, KEEP; hand edits; MIDI tracks; pattern changes; saving, reloading and a power cycle; listening for clicks) were not reported. Record: `evidence/hardware-testing.json`.

## Not tested

- On a unit: everything but the boot, the menu and the quick tutorial (see stage 2).
- Audio: the played notes were read from the pattern data, not heard or recorded.
- Track speeds slower than 1x, 64-step tracks, Swing with 1/32 steps, and several tracks at different lengths at once.
- TRIG chaos (adding and removing trigs), LEN chaos, EVERY above 1, WOBBLE, KEEP, ROOT and SCALE on the unit or emulator (covered by the host tests only).
- Hand edits while mutating, MIDI tracks, 64-step tracks, saving and reloading a project with a mutated pattern, and a build beside other Digitakt mods.
