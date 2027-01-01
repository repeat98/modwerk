# Sidechain Compressor verification

Version **0.2.4-experimental**, recorded **29 December 2026** (0.2.3, never released: 18 December 2026; 0.2.2: 3 November 2026; 0.2.1: 30 October 2026; 0.2.0: 25 October 2026). Over USB part of the beta base. The DSP figures are emulator measurements, not chip timing; the hardware record is below. Earlier records follow as history.

## 0.2.4-experimental

### What changed

KEY RANGE, the owner's choice on [#3216](https://github.com/repeat98/modwerk/issues/3216) (0.2.3 skipped). The author's sources: octatrack-kyoti-fw `b6a2eac`, `modwerk-modules/sidechain-compressor`, the KEY RANGE final of 28 December 2026 without its `SC_MUTEKEY` block.

- **A KEY above 8 is OFF wherever it comes from.** KEY's count is stock's 128 again; `key_fmt`, the KEY switch, `key_step` and the DSP's detector (one guard, `cmp #<$9,a` / `bcc`, after KEY 0's test, which also covers a key kept through a MON fade, so the KEY declick's own range check is gone) read a KEY above 8 as OFF. A COMPRESSOR set up on stock firmware (KEY 127, MON 1) loads as saved and plays KEY OFF; only MON 3 is ON, as in 0.2.3.
- **`sc_norm` is gone,** with the base's precheck and both frame detours. Nothing rewrites a stored setting.
- **KEY's first turn.** `key_step` steps a KEY above 8 from OFF and, only when called by stock's FX1 or FX2 page-2 handler (return address `0x4003ac68` / `0x4003aa60`), writes KGN 64 and KWID 127 where they still hold 0: the working Part, the battery-SRAM bank copy and the lane, as those handlers write KEY. Elsewhere a turn only steps.
- **The base:** the two writes are the Sidechain controller's leased entry `key_first_turn` (write lease, UI task), a proposal for the owner's trust row; a refused lease writes nothing and the turn still steps. `sc_mute_keep` (`ev_mute_keep`) counts only KEY 1..8: `bset` takes its bit number modulo 32, so KEY 33..40 would have marked T1..T8. `SOURCE_PINS`, `SC_REFERENCES` (`sc_cf` 590 B, `sc_ui` 624 B) and the resident engine's pins follow the sources; DSP 677 → 673 words a core.
- **No `keeps`.** Modwerk refuses them in a package, so the eight stock handler words `key_step` relies on are guard notes in the import record (the author's builder asserts the same words).

### Results

- **Native probe** (`probe_stock_hook_controllers.py`, stock MAIN, ColdFire V4e under Unicorn): Sidechain original PASS (2,016 calls); scoped fixture PASS (10,592 calls; KEY 0, 1, 8, 9, 33, 127 and 255, turns +1, -1, +3, -9, FX1, FX2 and another caller, KGN/KWID held or 0, the lease held or refused at every gate; the lease held at most 43 instructions). `sc_mute_keep` seeded with KEY 33..43. Output Matrix's original fixture aborts at `read(page,128)==expected` on this image, and the base tip's own fixture fails the same way on both octabam builds: not this change.
- **Packages:** rebuilt in the isolated toolchain twice, byte-identical, imported; Tape Echo and Euclid rebuild identical with their recipe pins moved.
- **USB package:** base-bound; kept at 0.2.2 by a declared lag until the base release that trusts `key_first_turn`.

### DSP load and stress (`evidence/performance.json`, 29 December 2026)

Emulator figures, not hardware. The same harness and commands as 0.2.3's (below), at octatrack-kyoti-fw `b6a2eac`, on a private native image `de1aa411…`; `sdk/cycle-scan/build-tools.sh`'s tools for the scan.

| check | 0.2.4 | 0.2.3 |
|---|---|---|
| worst, moving knobs with a trig split | 153.38 | 153.38 |
| worst unsplit | 147.31 | 147.44 |
| KEY OFF (split) | 68.81 (74.81) | 68.81 (74.81) |
| keyed, filters off / on / on with MON ON (split) | 100.06 / 140.69 / 144.88 (106.12 / 146.75 / 150.94) | 100.19 / 140.81 / 145.00 (same) |
| cycle scan, keyed with the filters on, MON ON (audio at X:0) | 206.0 cycles, 135.4 instructions, 35.2 stalls a sample | 210.38, 139.50, 35.38 |
| cycle scan record, dearest default sweep | 107.13 (MON=OFF/max) | 106.69 |
| stress, 16 instances 32 s | 0 clobbers, no hang, peak 627.8 / 627.8 | 627.5 / 627.2 |
| stray writes, 2 s, against stock COMPRESSOR | 476,925 vs 476,922, both Y:$61..$e7 | 472,582 vs 461,523 |

Executed instructions a sample in dsp_host unless marked as cycles. `npm run perf:audit -- check … --stamp`: no check failed, stamped on source `b7517194…`.

### On the author's MKI (29 December 2026)

The author's Octatrack MKI (OS 1.40C) with base `369c74e1…` flashed. Development twin of this branch at `5d44d11d3` (MAIN `bb38118f…`, identity `c8d0cbed…`; `--dev`, the Sidechain and Output Matrix controller rows, no `--sample-editor`), RAM-booted. Package `f39d2adf…`, always in trials that rolled back (each ending "no crash, stall, freeze or skipped track logged"); nothing kept, nothing flashed. The author's project, bank A, Part 1 at its saved copy, A01 (16 steps, a trig every four steps on T1-T6) with a kick on T1 and a sustained sound on T5; bytes read with the session's `mem:` step from the lanes and the Part's working store.

- **A stock-set COMPRESSOR plays as saved.** Picked with no package on T5 FX2, it stores `00 01 7f 00 00 00` (RMS, MON 1, KEY 127, KGN, KBAS, KWID); with the package in, the lane still reads that and page 2 shows MON OFF and the KEY switch at OFF. A pick on FX1 inside a trial stores the same bytes (T1, T5); a pick on FX2 inside a trial stored the module's defaults, `00 02 00 40 00 7f`.
- **KEY's first turn.** From KEY 127, one detent gives T1 with KGN 64 and KWID 127: `00 01 01 40 00 7f`, on FX1 (T1, T5) and FX2 (T5). The working store changes in exactly those three bytes (T1 FX1 at Part +0x300..+0x303, T5 FX2 at +0x37e..+0x381). The battery-SRAM copy is outside the session's readable range: not read. A second turn gives T2 and writes nothing else; turning back gives T1.
- **A KGN set by hand is kept:** KGN raised to 74 (0x4a) before the first turn stays 74.
- **KEY's ends:** turned down past OFF it stays OFF; turned up 12 and 2 more it stops at T8.
- **MON:** ON writes 3, the switch moves and reads ON; OFF writes 2. As a 4-value parameter it takes about four detents a step; a small turn from stock's 1 writes 2 (OFF stays OFF).
- **Listening** (the author, reported): with T5 FX1 keyed from T1 by the first turn, THRS down and RAT up, T5 ducks on each kick; MON ON plays the kick on T5; MON OFF brings T5's own ducked sound back; both switches smooth. A driver error then switched MON on and off about every 1.5 s for 50 s (16 more pairs) before the trial ended: no crash, stall or skipped track.
- **CPU price** (`device:price`, 3 readings of 8 s each state, playing; the in-use state read with the same measure, since the package declares no slot): `evidence/cpu-price.json`, `resources.cpuPrice` 0.

| state | frame interrupt | longest frame | CPU meter | DSP T1-4 | DSP T5-8 | skipped |
|---|---|---|---|---|---|---|
| before | 28.8 % | 74.6 % | 45.5 % | 12.6 % | 21.8 % | 0 |
| installed, used nowhere | +0.0 | | +0.1 | -0.2 | +0.1 | 0 |
| on T5 FX1, keyed from T1 | +0.0 | | +0.0 | +1.5 | +4.7 | 0 |

  At rest under the 0.2 limit with no rest declaration: 0.2.3's +0.8 was the precheck's frame work, which is gone.
- **Scripted pass** (`npm run device:test`): passed; self-test passed, 12 of 12 Part switches ran their own effects, the inventory as before.
- **Soak** (`device test --seconds 420` with `octatrack-soak.mjs --seconds 120 --programs 0-3`): passed, 2,400 operations, 770 pattern changes (PROG CH RECEIVE on), health at most 24 ms, CPU at most 47.3 %; no crash or stall record afterwards; the Part reloaded to its saved copy. A first soak with program change off passed with no pattern changes. The test's USB refusal counter rose with the soak's requests (489 → 7,737 in 420 s), as on other modules' panel tests.
- **Test procedure** (`npm run test:procedure -- sidechain-compressor --package … --no-emulator --share /tmp/modwerk-share.sock`, on the committed tree `6c83ff7d`): steps 1-4, 6, 7, 8 and 10 passed (the soak: 2,400 operations, 727 pattern changes, health at most 19 ms, CPU at most 46.0 %); step 5 left out (no emulator session); step 9 leaves a base-bound package out, so the price above was read with `device:price` and the same measure by hand. Steps 11-12 are the hand checks in this list; MAIN/CUE were not recorded over USB (the author asked not to).
- **Captures** retaken on this twin (`media/capture.json`): the SETUP page straight after the pick (stock's values), after KEY's first turn (T1), and the main page.

#### Edge cases for this change

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| A COMPRESSOR set up on stock firmware (KEY 127, MON 1) | 0.2.4 no longer rewrites it; every reader must take KEY 127 as OFF | picked with no package on T5 FX2, then the package's trial over it; picked inside trials on T1 and T5 FX1 | bytes kept, page shows KEY and MON OFF; the author heard no side-chain until KEY was set |
| KEY's first turn on FX1 and FX2, both cores | the writes depend on the caller's return address and the current track | T1 FX1 (core A), T5 FX1 and T5 FX2 (core B) | KGN 64 and KWID 127 written to the lane and the working store, exactly three bytes each |
| A KGN or KWID set before the first turn | the turn must not overwrite a setting | KGN raised to 74 first, then KEY turned | KGN stays 74 |
| KEY's ends and values above 8 | `key_step` must keep a turn on 0..8 from any stored value | turns down past OFF, up past T8; the native probe on KEY 0..255 | stops at OFF and T8; probe PASS |
| `ev_mute_keep` with KEY 33..40 | `bset` takes the bit number modulo 32 | the native probe's `sc_mute_keep` seeds | no track marked |
| The base's lease refused | the turn must still step and write nothing | the native probe at every gate | PASS |
| MON from stock's hidden 1 | only 3 is ON; a turn must step from OFF | encoder B turns | 2 (OFF), then 3 and 2 |
| Pattern loads under the package | KEY/MON and the first turn's state across pattern changes | soak with program changes A01-A04 | 727 and 770 pattern changes, no crash or stall |
| Install and rollback | the controller row is new | every trial (seven) | each rolled back, inventory empty afterwards |
| Persistence with the module kept, a power cycle | the package is base-bound and the twin is not a release | not run (trials only, no power cycle on the owner's set) | not tested |
- **Not tested on the Modwerk base:** a released base with this trust row; Keep, a power cycle and a project reload with the module kept; a stock-saved COMPRESSOR loaded from the card with the module kept; two instances on both cores; an MKII.

## 0.2.3-experimental (not released)

Skipped on the owner's word (#3216): 0.2.4 carries all of it but the KEY-8 reset. Kept as history.

### What changed

[#2789](https://github.com/repeat98/modwerk/issues/2789): a COMPRESSOR set up on stock firmware stores stock's hidden `1` in the MON slot and KEY 127. Loading it with the module installed pulls KEY to 8 before the first frame, and Modwerk's precheck ran `sc_norm` only for a KEY above 8, so the `1` stayed and read as MON ON: a silent master on the reporter's unit. The author's sources (octatrack-kyoti-fw `324399e`, the final SIDECHAIN_COMPRESSOR of 10 December 2026):

- **MON:** only 3 is ON, on the page, the switch, the step handler and in the DSP (one instruction: `and #>$ff` / `cmp #<$3` / `bne` in place of `and #>$1` / `tst` / `beq`; same size and cycles).
- **MON's switch label:** the switch prints its label through the formatter it is handed; `mon_widget` now hands stock's ON/OFF, so the label shows ON again.
- **`sc_norm`:** it also resets the set a stock-saved COMPRESSOR arrives as after loading (bytes KEY 8, KGN 0, KBAS 0, KWID 0; on the page KEY T8, KGN -64, KBAS OFF, KWID 0.5) to the side-chain defaults, as it does a KEY above 8. Its scan compares each FX id straight from memory (cheaper).
- **The base:** `SOURCE_PINS`, `SC_REFERENCES` (`sc_cf` 682 B since the trim below; 730 B before) and the resident engine's pins (`resident_dsp.py`) follow the sources. The precheck that runs `sc_norm` exactly when it would write (KEY above 8, the KEY 8 set above, or a MON other than 2 or 3) is the owner's call for the cumulative base, `base/octatrack-next`, not this release (owner, #2932, 13 December 2026). On base 0.8.6's precheck (KEY above 8 only), 0.2.3 still fixes #2789: only MON 3 is ON, so the hidden `1` reads OFF without a rewrite. What waits for the new precheck is the KEY-8 reset: until then a stock-saved COMPRESSOR still arrives keyed from T8 with KGN -64, as with 0.2.2. The unit run below used a twin with this branch's precheck (a macro per slot; the base PR's form is smaller and equivalent).
- `patch_sidechain.s` is the author's final file without its `SC_MUTEKEY` block (MUTED SC KEY, KYOTI and octabam only), which includes another file.

### Results

- **Precheck against `sc_norm` (Unicorn, ColdFire V4e):** the precheck and the module's own `sc_norm` linked together, run on 4,000 random fixtures of the working store, the live FX ids and the lane: the precheck says "write" exactly when `sc_norm` changes a byte (1,951 write, 2,049 nothing), and on the nothing path every register and the CCR are as on entry (a3 = `0x80000a50`, the displaced instruction). The precheck on main fails the same check at the second fixture.
- **Packages:** rebuilt in the isolated toolchain and imported; the DSP package keeps 677 words.
- **Test procedure:** `npm run test:procedure -- sidechain-compressor --no-emulator` stops at step 1: `module:doctor`'s red lines are this run's own outputs (price, captures) and the base rebuild (USB package version, cost at rest). The unit steps below ran by hand with the same tools, as Mute Modes 0.2.5's USB run did.

### DSP load and stress (`evidence/performance.json`, 12 December 2026; re-measured 18 December 2026)

Emulator figures (dsp_host's executed instructions and the cycle scan's model), not hardware. Harness: Zac-Kyoti/octatrack-kyoti-fw `a560838` `tools/modwerk_sc_perf.py`, after RINGMOD SC's `perf.py`, run from this branch's `sdk/octabam` with the author's OS 1.40C extraction and `sdk/cycle-scan/build-tools.sh`'s tools:

```
python3 <octatrack-kyoti-fw>/tools/modwerk_sc_perf.py bench  OUT
python3 <octatrack-kyoti-fw>/tools/modwerk_sc_perf.py stress OUT --seconds 32
python3 <octatrack-kyoti-fw>/tools/modwerk_sc_perf.py stress OUT --seconds 2 --stock   # the control
npm run perf:audit -- check sdk/octatrack/modules/sidechain-compressor/evidence/performance.json --stamp
node scripts/cycle-scan.mjs record sidechain-compressor
```

| check | result |
|---|---|
| record | dsp record for sidechain-compressor@0.2.3-experimental |
| cycles | 8 x 211 = 1,688 of 3,120 per sample per core (54 %), measured 153.38 per instance: over half a core (below) |
| stock benchmark | 153.38 vs COMPRESSOR 72.06 (2.13x); the dearest stock effect is 330.94 (below) |
| stress | 8 per core, eight tracks, 3 LFOs and 12 locked slots, 32 s, no clobber, no hang |

- **Per setting** (executed instructions a sample, worst block, unsplit / with a trig split): KEY OFF 68.81 / 74.81 (stock COMPRESSOR 67.44 / 72.06); keyed, filters off 100.19 / 106.12; keyed with KBAS and KWID on 140.81 / 146.75; the same with MON ON 145.00 / 150.94; the moving-knob pattern 147.44 / 153.38. A key on the same core and on the other core cost the same.
- **What the extra cost buys:** reading another track's audio from the key bus or the cross-core window (+31), the key's 18 dB/oct high-pass and 12 dB/oct low-pass (+41) and MON (+4). With KEY OFF the module costs stock COMPRESSOR plus about 1.4.
- **Over half a core:** only with all eight slots of a core keyed with their filters on. What stays free, 1,432 a sample, is more than eight stock COMPRESSORs (577) or four DJ EQs, the dearest stock effect (1,324), need.
- **Stress:** 16 guarded instances, 0 clobbers, per-core peak 627.5 / 627.2. dsp_host's stray write regions all fall in Y:$61..$e7, stock COMPRESSOR's own scratch; the same load with stock COMPRESSOR on the original image writes the same span (461,523 regions in 2 s, against 472,582).
- **Not in these figures:** the base's key bus tap (`sctap`, 25 executed instructions a sample a core, 42.2 chip cycles on an MKII, `dsp-sites.json`) and MON's per-track commit (`moncommit`), which run in the dispatcher.
- **Cycle scan** (`sdk/cycle-scan/records/sidechain-compressor.json`): 106.69 cycles a sample, 73 instructions, at MON=OFF/def. The scan's sweep never reaches the keyed path: it runs a module with dsp_host's default audio location, where SIDECHAIN COMPRESSOR, stock COMPRESSOR's code, reads no key. With the audio block at X:0, as the scan runs stock effects, the dearest steady setting (KEY T1, filters on, MON ON) models 210.38 cycles and 139.50 instructions: `static` above.
- **Found on the way:** Modwerk's static-stock build (`OCTABAM_STATIC_STOCK=1`) writes null stubs for ids 0x20-0x22 past each payload's 64-word dispatch record, the last three over the next record's header, so `send_probe.dump_mem` stops there and no module's `perf.py` finds its entry (Ring SC's image fails the same way). The harness restores those 18 bytes to stock's before dumping.

### The trimmed `sc_cf` (14 December 2026)

On `base/octatrack-next` the beta base with this version's SC trust row packed to 851,736 bytes, 24 over the 851,712-byte flash slot (that branch's tip: 851,708). The author trimmed `sc_cf` from 730 to 682 B with the same behaviour (Zac-Kyoti/octatrack-kyoti-fw `bab177b`, the manifest's text `9d3d5b2`, its link reference `2fdce9c`), and the base packs to 851,708 again, 4 under:

- `mon_step` drops its clamp (the branches already give 2 or 3); `key_list_fix` sets the flag bit with `bset` on the stack; `sn_fix` reads KEY, KGN, KBAS and KWID as one long; the KBAS and KWID formatters use `mvz.w` (ColdFire V4e) for four `andi.l #0xffff`.
- **Equivalence** (the author's `tools/verify_sc_cf_trim.py`, Unicorn ColdFire V4e, both versions linked at `0x400d7000`, stock calls stubbed): `mon_step` for every value and tally, `key_list_fix` on 2,000 random argument sets, both formatters on every value 0-255 (the printed text compared), `sc_norm` on 4,000 random parts: 6,622 cases, every result, register and written byte identical.
- **Sizes:** SC's ColdFire package object 2,284 to 2,216 B; on a twin its controller image 2,108 to 2,060 B, as 0.2.2's. The DSP is unchanged.
- **Packages:** rebuilt in the isolated toolchain and imported; Tape Echo and Euclid rebuild identically (their recipes re-pinned). `2fdce9c` changes only the manifest's link reference and leaves the package bytes as they were.
- **DSP record:** `tools/modwerk_sc_perf.py` bench, stress and the stock control again on `2fdce9c`'s source (private image `5c79dcb8…`): every figure equals the 12 December run; `performance.json` stamped on it.

### USB package with the trimmed `sc_cf` (MKI, 18 December 2026)

The author's MKI (OS 1.40C) with the release base 0.8.7 flashed. Development twins of this branch (`--dev`, no `--sample-editor`, the Sidechain and Output Matrix controller rows), RAM-booted: `f2d33153…` (identity `e582376f…`, at `35c59521b`) and, after the manifest's link reference, `0822f8e3…` (identity `90797d42…`). Package `7c61a3cf…` on both, always as a trial that rolled back (four trials, each "no crash, stall, freeze or skipped track logged"); nothing kept, nothing flashed. Bytes read with the session's `mem:` step from the Part's working store and the live lanes.

- **#2789.** With no module, a COMPRESSOR picked on T5 FX1 (and on the second twin on T4) stores `00 01 7f 00 00 00`; with the package installed both read `00 02 00 40 00 7f`, store and lane. A pick made with the package installed lands there at once (T1).
- **A real setting is kept.** KEY turned to T8 with KGN 64: `00 02 08 40 00 7f`, unchanged after track changes ran the page-2 copiers; the knob shows T8. The project's own COMPRESSOR (T2, KEY T6, KBAS 15, KWID 29: `00 02 06 40 0f 1d`) untouched. KEY 8 with KGN 0 and KBAS/KWID set (`00 02 08 00 14 61`) is left as it is, as it is not the stock-load set.
- **MON switch.** MON ON writes 3, the label reads ON and the switch's hatching moves to the left; OFF writes 2 and reads OFF.
- **The trimmed formatters on the unit.** KBAS 20 shows 57 (Hz) and KWID 97 shows 7.8 (octaves), as `sc_keyfilt.py` gives (56.5 Hz, 7.77 octaves).
- **Listening** (the author, reported, all passing): with SC on T5 FX1 keyed from T3 and A01 playing, T5 ducks with T3's hits; MON ON plays the key, OFF restores the track.
- **CPU price** (`device:price`, 3 readings of 8 s each state, playing; the in-use state read with the same measure by hand): `evidence/cpu-price.json`, `resources.cpuPrice` 1.0 unchanged.

| state | frame interrupt | longest frame | CPU meter | DSP T1-4 | DSP T5-8 | skipped |
|---|---|---|---|---|---|---|
| before (T5 FX1 CHORUS) | 61.3 % | 100.9 % | 74.9 % | 56.8 % | 52.9 % | 0 |
| installed, used nowhere | 62.1 % | 101.7 % | 75.4 % | 56.9 % | 55.2 % | 0 |
| on T5 FX1, keyed from T3 | 62.3 % | 100.5 % | 76.0 % | 56.9 % | 50.7 % | 0 |

  At rest +0.8 frame and +0.5 CPU, in use +1.0 frame: as on 12 December with the untrimmed `sc_cf` (the trim does not touch the at-rest path, the base's precheck). Still above the 0.2 at-rest limit: the release needs the owner's release-cost waiver (asked on #2932).
- **Captures** retaken on the first twin (`media/capture.json`): the setup and KEY pictures byte-identical to 12 December's, the main page different only in one row of T1's LEV bar.
- **Seen, not explained:** between the KWID reading and the second twin's start (the capture steps, a rollback, a RAM boot, all but the captures without the module) T5's KGN went from 64 to 0 (KEY, KBAS and KWID unchanged; T1 and T2 kept theirs). A rollback alone leaves it (checked after the second trial). Not seen with the module running.
- **Not tested on the Modwerk base:** as below (Keep, power cycle, project reload with the module kept; FX2; both cores; MKII; a released base with this trust row).

### USB package on the Modwerk base (MKI, 12 December 2026)

The author's Octatrack MKI (OS 1.40C) with the release base 0.8.6 flashed (identity `e05aee5b…`). Development twin `d293ee75` (identity `5b44d8c5…`, this branch's Sidechain and Output Matrix controller rows, `--dev`, no `--sample-editor`) RAM-booted. Package `f85bb987…`, always as a trial (`device try`) that was rolled back; nothing kept, nothing flashed. Scene: the author's project, bank A, Part 1 reloaded to its saved copy, pattern A01 with trigs on all 8 tracks, T5 FX1 CHORUS.

- **#2789 on this package.** With no module, picking COMPRESSOR on T5 FX1 stores page 2 as `00 01 7f 00 00 00` (RMS, MON 1, KEY 127, KGN, KBAS, KWID 0): the reported bytes. With the package installed over it, the Part store and the live lane both read `00 02 00 40 00 7f`: MON OFF, KEY OFF, the side-chain defaults. The SETUP page shows MON OFF and KEY OFF.
- **A real setting is kept.** KEY turned to T8 with KGN 64: `00 02 08 40 00 7f`, unchanged, the page showing T8. KEY T3 and KEY T2 likewise.
- **MON switch.** MON byte 3: the switch shows ON; byte 2: OFF.
- **Trials.** Four trials, each ending "no crash, stall, freeze or skipped track logged" and rolled back cleanly. During one, the author listened (reported, every check passing): ducking from a playing KEY track, MON ON playing the key and OFF restoring the track, and a COMPRESSOR set up on stock firmware loading KEY OFF / MON OFF with the track not silent. The author then power-cycled the unit, with that trial still open; it came back on the flashed base (the trial not kept) with no crash record in the diagnostic log.
- **CPU price** (`device:price`, 3 readings of 8 s each state, playing; the in-use and stock-COMPRESSOR states read by hand with the same measure, since the package declares no slot): `evidence/cpu-price.json`, `resources.cpuPrice` 1.0.

| state | frame interrupt | longest frame | CPU meter | DSP T1-4 | DSP T5-8 | skipped |
|---|---|---|---|---|---|---|
| before (T5 FX1 CHORUS) | 61.7 % | 102.4 % | 75.2 % | 55.7 % | 53.4 % | 0 |
| stock COMPRESSOR on T5 FX1, no module | 61.7 % | 99.1 % | 75.0 % | 56.8 % | 47.5 % | 0 |
| installed, used nowhere | 62.5 % | 99.3 % | 75.7 % | 58.2 % | 54.2 % | 0 |
| on T5 FX1, keyed from T3 | 62.7 % | 100.3 % | 75.8 % | 57.5 % | 50.1 % | 0 |

- **Cost at rest against 0.2.2, same unit and scene.** 0.2.2 read +0.4 frame at rest on the owner's MKII (32.6 % baseline). To tell the version from the conditions, 0.2.2's released package (`ba32f3bb…`) was priced on a twin of this branch's base commit (`4cbb5b63f`, twin `01f817f8`), then this package again on `d293ee75`, back to back after the power cycle: 0.2.2 58.2 % before, 58.8 % at rest (+0.6 frame, +0.3 CPU); 0.2.3 58.1 % before, 58.9 % at rest (+0.8 frame, +0.8 CPU). At rest, both run the same 155 instructions a frame in the precheck with no COMPRESSOR anywhere (Unicorn, both prechecks; 0.2.3's code is longer only on the COMPRESSOR path). The difference to the MKII reading is the unit and the scene; both versions are above the 0.2 limit.
- **Captures.** The three OT UI pictures retaken from this unit's LCD with this package in a trial (`media/capture.json`); they replace 0.2.2's ot_emu captures (MKII panel).
- **A musician's own KEY T8 with KGN -64, KBAS OFF and KWID 0.5** (the review, 12 December; bytes 8/0/0/0): after a load it has the same bytes as stock's KEY 127, so the KEY-8 reset resets it too. Documented in the README's Limitations. With base 0.8.6's precheck it cannot happen. The exact fix resets KEY 127 at the stock Part validator's clamp, before it becomes 8, and drops the KEY-8 rule: final in the author's KYOTI and standalone images and in octabam since 13 December 2026, confirmed on the author's MKI. Here it needs a base hook on the validator (follow-up, proposed on #2932).
- **Not tested on the Modwerk base.** The package kept through Keep, a power cycle and a project reload (every check above ran in trials); FX2; two instances on both cores; the rebuilt base with this controller row; an MKII.

## 0.2.2-experimental

### What changed

`placement.json` names the module's two ColdFire units, `sc_cf` and `sc_ui` (1,314 B). Modwerk's builder links them into the DRAM runtime when another selected module already carries one, and into the menu cave otherwise ([#1175](https://github.com/repeat98/modwerk/issues/1175): FM Synth, this module and Mute Modes with the stock FX2 effects kept ran 8 bytes short of cave, and the build fell back to an FX2 chooser with this module only). The runtime is a fixed reservation of sample memory, so the module never starts one: on its own or beside modules without DRAM code it builds as 0.2.1 did. The DSP and ColdFire sources are 0.2.1's, byte for byte; both units assemble to the same code for the cave's and the runtime's ISA.

The builders follow one rule for this (owner review): native `tools/build/runtime_join.py` sets the units' `dram` right after `compose_map` (outside `tools/remix`, so the reviewed pins over it do not move), and the raw descriptor words resolve after the platform runtime link; the browser links them at the module's place in native order (this module first while the stock FX2 effects stay, as it replaces COMPRESSOR in place) and resolves its formatters, widgets and detours from the runtime.

### Results

- **Module alone:** the composed image is 0.2.1's, byte for byte (the cave placement is unchanged).
- **Screenshots:** the 30 October captures of that image (MAIN OS `fb7c5e31…`), unchanged; only their version label moves to 0.2.2.
- **`npm run module:verify -- sidechain-compressor`:** 162 selections, 64 native module-owned images match, 98 matching refusals, 0 mismatches. Two selections that 0.2.1 refused for cave space now build; none newly refused.
- **The #1175 set** (FM Synth, Play Modes, Mute Modes, Apply Scene, Direct Jump and this module, stock FX2 kept): builds with all 13 FX2 rows; the cave ends at 0x400d7674, 1,352 B before the long chooser list.
- **Emulator** (`scripts/capture-module-ui.py`, MKI panel): that image and the module alone show the same pixels on the FX1 chooser, COMPRESSOR's main page and page 2 with KEY selected; the FX2 chooser lists the stock effects.
- **Hardware:** below and in [evidence/hardware.md](evidence/hardware.md): beside Direct Jump and in the #1175 set, both with the units in the DRAM runtime, on the author's MKI, 3 November 2026.
- **The flashed images and this release:** the images were composed from this source before the isolated package build (MAIN OS `e77ec14b…` and `ebaf5116…`; both rebuild exactly from the commit before the version bump). The published packages, on `main` after #1098 and #1343, compose `c025c706e193c4fbf210115aceb3ea36d0e00a4bb7e0db646330df7fa44505a2` (beside Direct Jump) and `f82e5ada344aee2f6c70e9c572b8aa5cdc41dc0857eb4602e8aa4d2e1961d948` (the #1175 set). Beside Direct Jump, every OS write set (menus, DSP, logger hooks, platform, startup) is identical to the flashed image's, the runtime links the same units at the same addresses, and its only differing bytes are the core logger's identity text (137 bytes in `olog_source`, `olog_configuration`, `olog_modules`, `olog_build`: this module's version and the build hashes). In the #1175 set the same holds except for Mute Modes, which is 0.2.2 on `main` now (0.2.1 when flashed): its cave unit grows from 1,086 to 1,106 bytes at the same address and its five jumps follow it. This module's code, placement and both joining objects are the flashed ones byte for byte.

## 0.2.1-experimental

### What changed

The key bus moves from Y $800-$9FF to Y $7E00-$7FFF, the tail of the first internal FX2 slot (+$3E00, past every +$3DFD ring and stock's +$3DA2), and the MON words from Y $7F0-$7FF to Y $FF0-$FFF. Y $7F0-$9FF is then free for a DSP machine's voice (BlackPyramids, [#1064](https://github.com/repeat98/modwerk/issues/1064)). Only the manifest's three address tokens change (`@KEYB@` $7e00, `@KEYB1@` $7e20, `@MONB@` $ff0) and its declared ranges; the DSP and ColdFire sources are 0.2.0's, byte for byte. The standalone and KYOTI builds have used the same key bus address since 15 October 2026.

The beta base moves with it (owner review): `dsp-sites.json` gives feature 1 three regions (MON $FF0+$10, the window, the bus $7E00+$200) and feature 8 the window and the bus at $7E00; a reset chunk now stops at every region's end from the ledger (`MW_DSP_RESET_END`), where the board and the driver assumed at most two regions. Sidechain Ringmod reads the bus at the new address in the same change.

### Results

- **Image:** Modwerk's native build of the module alone with the stock FX2 effects kept: MAIN OS `fb7c5e31ce9535f86b3bcc86830df75eba409bb4c5570f48cd9da3bd6545d2cc`. Against 0.2.0's `131142e1…` it differs in 12 bytes, six per DSP payload: the four key bus references ($08xx to $7Exx) and the two MON references ($07F0 to $0FF0).
- **Free memory (emulator, stock OS):** every stock effect through FX1 and FX2 on all eight tracks (rotated, 60 frames each, 902 frames, both cores): no write to Y $F00-$FFF or Y $7E00-$7FFF; no writer of Y $FF8 at all, zeros included.
- **This image (emulator):** COMPRESSOR on every track's FX1: the tap writes Y $7E00-$7EFF on core 1 (T1-T4) and Y $7F00-$7FFF on core 0 (T5-T8), nothing at Y $800-$9FF.
- **Resident engine:** `test_resident_engines` (the base's engine in the DSP simulator) gives the cross-core key exactly two blocks late for every enable order and core skew, and a same-core key 0 or 1 block, as 0.2.0.
- **Free-slot rule:** a buffer of 15,870 words ($3DFE, Mini Verb and E-Verb) or BBD's 8,250 (0x203A) fits in the first internal FX2 slot beside the bus; 16,384 does not (`test_stock_hook_resources`, `test_resident_stock_dsp`).
- **Composition suites** (`export-composition-proofs.py --suite sidechain / sidechain-visible / analog-bd`, static stock): 169 of 512, 618 of 1,024 and 146 of 212 selections build, exactly the selections that build with 0.2.0 on the same main; only selections containing this module changed.
- **Load, static bound, memory:** unchanged from 0.2.0 (the same instructions; 528 private Y words a core, now 512 + 16).
- **Hardware:** below and in [evidence/hardware.md](evidence/hardware.md): the module alone and beside BBD Delay on the author's MKI, 30 October 2026.

## 0.2.0-experimental

### What changed

The author's final SIDECHAIN_COMPRESSOR: a base-width key filter (KBAS, an 18 dB/oct Butterworth high-pass in Hz; KWID, a 12 dB/oct Butterworth low-pass 0.5-9.9 octaves above it, both OFF-able) in place of KFLT; KEY on a 9-position rotary switch; KWID's link clip; MON and KEY changes crossfaded over 256 samples. Page 2 moves from RMS · (blank) · KEY · KFLT · KGN · MON to RMS · MON · KEY · KGN · KBAS · KWID. MON stores 2 = OFF (left) and 3 = ON (right) with its own step handler, and `sc_norm` turns any other value OFF, so a COMPRESSOR saved with an earlier version comes up with MON OFF. KEY has its own step handler, so a turn with the encoder pressed moves one position as a plain turn does (stock's generic handler moves 7). The key-filter table is a second table (`ptable2`) loaded by its own literal: 0.2.0's first build (MW_SC020, 24 October 2026) took its address from a register the gain store had already moved, which broke KBAS and KWID on hardware. A 0.1.x COMPRESSOR keeps KEY; KGN takes the old KFLT, KBAS the old KGN, KWID the old MON, and MON comes up OFF.

The beta base changes with it (owner review): the resident engine takes the new DSP text (Jannik's key-phase change re-anchored on `sctap:`, its two MON changes dropped because the source now consumes MON_ON itself, `kph2` writes `clr a` for `move #0,a` so every instruction form is one the source already uses), a seventh site `dsp_compressor_init` (COMPRESSOR init, A `0x01aa4` / B `0x01864`) bridged inside the normalized stock COMPRESSOR package like the proc, the controller links `sc_ui` beside `sc_cf` and ships its stock-equal spans as stock copies, and `machine_registry.c`'s power-up check recognises the new page 2 (#712). The key bus tap is now one pass: 25 executed instructions a sample for a core's four tracks (was 41).

### Source and identities

- Author pin: Zac-Kyoti/octatrack-kyoti-fw `b0d49bf32d3fcc2e3ce7e9cec67f4fbb2619e511`, `modwerk-modules/sidechain-compressor/` (`sdk/imports/sidechain-compressor-b0d49bf.json`): every source and `manifest.py` byte for byte.
- Native image of this module alone, stock FX2 kept (`export-composition-proofs.py --select sidechain-compressor:true --image-dir`, modwerk-source-tools): MAIN OS `131142e1839bf1a62b48929dee396cc23b1f2f27f33595a9e6f39bf57f7be22e`. `sc_cf` 698 B and `sc_ui` 616 B equal the author's references (`976f9f95…` at 0x400d7000, `b2c45834…` at 0x400d7300); 612 code words and 16 + 49 table words on each core, four hooks; the key-filter table loads at `$1262` (A) and `$1022` (B), straight after the KEY GAIN table.
- Card file for the hardware test (OS VERSION `MW_SC021`): `6a02a0672a7888390667af1bab0b4920652b5ca26cd820a6b9cbc9e450468aa4`.
- Beta base: browser `.bin` = build_core `.bin` `eef42677eca067ae27228e309a41e82c1ab87b11db85d1fcbb0f7edacc261128`; the SC controller package carries two stock-code sites and eight stock copies, and both strict stock-free scans pass (longest shared run 11 non-zero bytes; no 16-byte run).

### Building it with other modules

Native octabam (the toolchain image, without network) and the Modwerk composer: the module alone builds in both menu modes, and beside each other module. The suites, regenerated in the toolchain image (`export-composition-proofs.py --vendored-sdk --static-stock`, 4 shards each):

| Suite | Selections | Built with 0.2.0 | Built with 0.1.2 |
| --- | ---: | ---: | ---: |
| `sidechain` (original eight modules) | 512 | 169 | 200 |
| `sidechain-visible` (nine visible modules) | 1,024 | 618 | 786 |
| `analog-bd` (Analog BD companions) | 212 | 146 | 162 |

No selection that 0.1.2 refused builds now. The newly refused, by cause:

- `sidechain-visible`, 168: the effect-menu clone window and the cave (Euclid's label formatters 94, CC Map's page-2 cave 32, the FX1 chooser window 16, the wide-dial hook 10, Scale Quantizer's getters and setters 10, Tape Echo's TIME formatter 6), now that the module's two ColdFire units take 1,314 B instead of 338; the smallest is Euclid + Scale Quantizer + this module (2 selections of 3 modules, 10 of 4, the rest larger).
- `analog-bd`, 16: core A's DSP code space ("does not fit any harvested region"); the smallest is Analog BD + Airwindows Chorus + this module.
- `sidechain`, 31: all with the paused Spectrum, Modulation or Character (core A's DSP region 20, Euclid's formatters 8, the wide dial 2, the FX1 chooser window 1); the smallest is MiniVerb + Modulation + this module.

`sidechain-analog-bd-proofs.json` stays the 0.1.1 record it is (its test calls it historical); the current Analog BD layout is the `analog-bd` suite above.

Linking `sc_ui` in DRAM (octabam's PLACE=DRAM) instead of the cave would likely give the ColdFire-space selections back; this version keeps the cave, the placement the hardware test ran.

### DSP

Emulator, not hardware: our load meter (`tools/load_audit/la_run.py` in the author's repository) runs ot_emu on the OT DEMO project with core 1's four-track loop (B P:17a..333) on a stopwatch, in datasheet cycles (opcodecycles, no memory stalls), transport playing, 400 frames. Every FX1 and FX2 slot holds COMPRESSOR, each keyed from a track on the other core (T1-T4 from T5-T8 and the reverse), KGN 64, KBAS 40, KWID 30, MON ON, set at frame 3 so the filters' glides and the MON fade-in fall inside the window.

| Configuration (core 1, 8 COMPRESSORs) | Mean | Peak |
| --- | ---: | ---: |
| Stock firmware, stock COMPRESSOR | 1,271.3 | 1,298.3 |
| 0.2.0, keyed, filters on, MON ON | 1,527.8 | 1,742.9 |
| 0.2.0, keyed, filters on, MON OFF | 1,525.0 | 1,706.3 |
| 0.2.0, keyed, filters OFF, MON OFF | 1,509.1 | 1,616.2 |

Modelled cycles per sample for the whole loop (stock dispatcher, every effect and this module). The peak is 1,742.9 × 16 = **27,887 cycles/block** against the 72,560-cycle budget (4,535 a sample). A read-back of the DSP state at the end of the MON-ON run shows most instances keyed and their filters set up (r7+$2a set, the key's window address and key in use as poked); the T1 FX1 instance read as not set up, so the meter may not exercise every instance. Allowing every instance the filter cost measured during development (about 44 modelled cycles a sample, 4 keyed compressors per core) on top gives about 2,100 a sample, still under half the budget. Development measurements on the same meter (OT DEMO, 4 keyed COMPRESSORs and 4 DJ EQs per core): 2,652.1 a sample with the filters on, 2,691.2 with MON ON, 2,475.4 with both filters OFF (core 1 mean).

The 0.1.x static model (every branch, a 2× allowance, the 22,640-cycle stock reserve) was run in a private measurement host that is not part of this repository; it was not rerun for 0.2.0.

### ColdFire

`sc_norm`'s reset still writes five bytes (MON OFF, KEY OFF, KGN 64, KBAS OFF, KWID OFF); a compressor with KEY 0..8 now also has its MON checked, four instructions and at most one store more than 0.1.2's path. The 0.1.2 frame bound (2,800 cycles for one stale compressor, 8,192 for sixteen, against 9,577) was not re-derived for those instructions; they add at most a few cycles per COMPRESSOR slot a frame. The UI callbacks run in the UI task at the 30 Hz redraw: `sc_cf`'s formatters (86 instructions) and `sc_ui`'s widgets (88) have no loops, so one call executes at most 174 authored instructions plus the stock widget, knob, blit and sprintf it calls. The KEY switch lends one entry of stock's switch glyph table (0x400bde2a) for the duration of the stock widget call and gives it back before returning.

### Memory

Sixteen instances: **768 B/instance + 14,000 B shared = 26,288 logical bytes** (0.1.2: 23,520). Changed from 0.1.2: two DSP code blocks of 612 words (were 340), two tables of 65 words (16 KEY GAIN + 49 key-filter; were 48), ColdFire code 698 + 616 B (was 340 B with alignment), 48 B more UI-task stack for the KEY switch's two wrapper frames and 12 B for the MON and KEY step handlers. The key filters' state (r7+$1c..$2d) sits inside stock COMPRESSOR's 256-word instance block, which another effect in the slot may also use: scinit starts it over whenever the slot is assigned COMPRESSOR. Y ranges, windows and every other region are 0.1.2's.

### Hardware

Reported by the author on an Octatrack MKI, 26 October 2026: Modwerk's native image of the module alone (MAIN OS `131142e1…`, card file `MW_SC021`) works: KBAS and KWID across their range with MON on and off, MON's OFF/ON switch and its OFF on a project saved with an earlier version, KEY's pressed turn, the MON and KEY fades, and a MON ON project across a power cycle. The checklist and the report are in [evidence/hardware.md](evidence/hardware.md). The first 0.2.0 image (`MW_SC020`, 24 October 2026) broke KBAS and KWID; this source fixes it.

### Not tested

- Over USB on a unit (the owner flashes the base); the base's power-up check is covered by `test_machine_registry.c`.
- Sixteen instances on a unit; chip timing; a stress run.

## 0.1.2-experimental (history)

### What changed

A COMPRESSOR saved on stock firmware holds stock's page-2 slot 8..11 defaults `0x7f/0/0/0`, which 0.1.1 read as KEY "T127" (the detector keyed from unrelated Y memory), KFLT fully low-passed and KGN at minimum. Turning KEY down lands on T8 first with KFLT/KGN still at minimum, so the key barely reaches the detector (a likely route to Modwerk report #321). 0.1.2 adds `sc_norm` to the ColdFire unit (134 → 338 B) and two guarded `jsr` detours over the first instruction of both page-2 copiers (`lea 0x80000a50,%a3` at `0x4000cae8`, the frame builder's, and its twin `0x40003d1c`; the 6 stock bytes at each are declared by address, length and SHA-256 `9a4b68c7…`, never carried). For each track and FX slot it resets a COMPRESSOR whose KEY is above 8 to KEY 0, KFLT 64, KGN 64, MON 0, in the current Part's working store and in the live lane, each copy judged only by its own FX id. A KEY of 0..8 is never touched. No flags, kernel or UI calls, no private state. The DSP source and tables are byte-identical to 0.1.1 (`patch_sc_dsp3.asm` `aaa1a1c9…`, `sc_tables.py` `8045e06f…`).

### Source and identities

- octabam `922878234b22221a1c298b3c7e0b3bdeffb468a9`; author pin Zac-Kyoti/octatrack-kyoti-fw `329b801cf90f32cbca97c6699a908908968e4df6`. Per-file provenance: [the import record](../../../imports/sidechain-compressor-9228782.json).
- Native source SHA-256 `0a0e8d770973eef0acc580724ab16732ba593e1b6b0240cc1c48e83b05248ae2`.
- ColdFire unit `sc_cf`, linked at the standalone's address, equals the author's reference (`76a4badcef6024b7de8bd6f05930146bdb6a47ffd577da340a6c252c316ff854`, 338 B) on every build.
- Tested image: Modwerk's native build of the module alone, stock FX2 kept, MAIN OS `2816f0bce5aaabfadac6dba9e778dc184b8af3e4a611990d6e6b3e36095bc5eb` (stock FX2 removed: `9b6342c28437f026673d07bb8ac3680626f4ee6f89c01637ac3ea01e6ae9c324`). Both detour sites read `4eb9 400d6d86` (`jsr sc_norm`) in it.
- Toolchain: `sdk/build/Dockerfile` (binutils 2.47, GCC 16.2.0, dsp56300 `8ccdd843…`), run under Colima on an Apple-silicon Mac.

### Building it with other modules

| Check | Result |
| --- | --- |
| Coverage set | `npm run module:verify -- sidechain-compressor --os <1.40C>`: native octabam built all 122 selections of the coverage set (alone, beside each module, the fullest selections and the fixed sample, with and without stock FX2). |
| Original eight modules | `export-composition-proofs.py --suite sidechain`: 512 selections, native builds 200 and refuses 312, all for code or cave space. 16 selections built in the 0.1.1 record are now refused for core A DSP code space (2,726–2,738 of 2,724 words); every one holds Spectrum or Character, and unchanged `main` refuses the same 16 with the same word counts, so this is drift in other modules since the 0.1.1 record, not 0.1.2. |
| Nine visible modules | `--suite sidechain-visible`: 1,024 selections, native builds 786 and refuses 238, all for ColdFire cave space. Every selection of one or two other modules builds (92 of 92). 12 selections built by 0.1.1 (and by unchanged `main`) are refused with 0.1.2's larger unit: the dial hook or FX1 chooser list no longer fits; each holds Euclid with Scale Quantizer, or eight or more modules. |
| Analog BD suite | Not regenerated: all 22 selections refuse because Analog BD runs with stock effects only, which does not depend on this module's bytes. The exporter's current Analog BD list also includes Air Chorus, so a rerun would not be the recorded suite. |
| Packages | `scripts/build-modules-isolated.sh` in the pinned image, then `modules:import --development`: the sidechain ROM unit changes (968 → 1,524 B object, 338 B code); the DSP package's code words are unchanged, only labels and manifest hashes move. |

### ColdFire bound

`sc_norm` runs once per frame from the frame builder's copier (transport running or stopped). Its twin site has no static caller and never ran in a 600-frame emulator coverage run; it is priced as if it also ran every frame.

Executed instructions, counted from the source (every branch, `jsr` at the site included):

| Case | Instructions/call |
| --- | ---: |
| No COMPRESSOR in any slot | 144 |
| One COMPRESSOR reset (working store and lane) | 182 |
| Sixteen COMPRESSORs reset in one frame (worst) | 752 |
| Measured, OT DEMO project, emulator (standalone image) | 171/frame |

A reset happens once per stale compressor; afterwards its KEY is in range and the slot costs the compare path only. Model: **4 cycles per executed instruction** (the routine uses `moveq`/`cmpi`/`Bcc`/`move.b`/`lea`, one `mulu.w` per track and two six-register `movem`s, within that allowance per the [MCF547x reference manual](https://www.nxp.com/docs/en/reference-manual/MCF5475RM.pdf)), plus **32 cycles per cold 16-byte line fill** from SDRAM: 14 code lines, the part-store id and page-2 lines (up to 18) and 2 stack lines, every call cold. The lane, live ids and current-part byte are internal SRAM (0x8000xxxx), priced inside the per-instruction allowance; counted as cold SDRAM fills too, the worst frame would be 9,344.

    one instance   = 2 × (182 × 4 + 21 × 32) = 2,800 cycles/frame
    sixteen        = 2 × (752 × 4 + 34 × 32) = 8,192 cycles/frame
    frame          = 264 MHz × 362.8 µs (16 samples at 44.1 kHz) = 95,779 cycles
    allowance      = 10% of the frame = 9,577 cycles (Modwerk's ColdFire allowance; the rest is stock)

The KEY/KFLT formatters and the KEY list trampoline are unchanged from 0.1.1 (132/60 executed instructions, 88/72 B stack peaks) and run in the UI task at the 30 Hz redraw, outside the frame path; their 0.1.1 bound below still applies. This is a conditional static model, not a chip measurement.

### Memory

0.1.2 adds 204 B of ColdFire code (unit 134 → 338 B, 340 B with alignment) and raises the extra caller stack from 16 to 40 B (`sc_norm`: 24 B of saved registers, its return address and three nested words; the formatters' 16 B run in a different context). The two detours rewrite 12 stock bytes in place and allocate nothing. Everything else is the 0.1.1 inventory below. Sixteen instances: **768 B/instance + 11,232 B shared = 23,520 logical bytes**.

### DSP

Unchanged. The DSP code and the 48 table words per core are the 0.1.1 bytes, so the 0.1.1 static stage costs, the 69,496-cycle sixteen-slot bound and the 6,196-cycle single-instance ceiling below describe 0.1.2 too.

### Hardware

[evidence/hardware.md](evidence/hardware.md): on 10 October 2026 the author flashed the tested image above on an **MKI** and reported every item of the checklist passing: a COMPRESSOR saved before installation came up with KEY OFF, KFLT and KGN centred and MON OFF; COMPRESSOR on T1 FX1 keyed from T5 and on T5 FX2 keyed from T1 both ducked and stayed independent; MON auditioned the key; Part save/reload, project save/reload and a power cycle kept both compressors' settings; nothing odd was seen. Duration and project were not reported; two instances, not sixteen; no stress, maximum-load, timing or recovery test.

### Not tested

- The Modwerk download itself (the composed image with the core logger) and any selection with other modules, on hardware.
- Sixteen instances, maximum load, MIDI/USB activity alongside, and cross-core key latency on hardware.
- Sound quality (`npm run fx:audit`: aliasing, DC, clipping, idle behaviour): not tested. The DSP code is unchanged from 0.1.1.

## 0.1.1-experimental (history)

Recorded **5 October 2026**. Built by Modwerk's shared firmware builder, beside any other module that fits. New physical hardware evidence is waived by the owner's explicit instruction. No current-image hardware pass or chip wall-clock timing is claimed.

### Source, tools and reproduction

- octabam wrapper and tools: f80ecfeabc187a33403588678e707443161afc96.
- Zac Kyoti dependency: d3e0801a5f666abc04bc05fc1cb37969d7fb38d0.
- Modwerk's native builder: octabam b8deefc88b2c3e5f3c6158e364eb741df1924e1d with this module's stock-DSP, replacement and raw-descriptor support.
- Original local 1.40C update SHA-256 34695b606eb00e1b4dded5fd0c4b66f3a460522a632e47d7416dbd220599e1ad; MAIN OS SHA-256 164f31224bf61181e3f50e7dec40df9afcae5b16dbf6e4c0d0cc5e986af0a84e.
- Pinned toolchain: GNU binutils 2.47 (m68k-elf), GCC 16.2.0, dsp56300 8ccdd843adda9c18fc232a2ca50d6caccbf3cb1e, in `sdk/build/Dockerfile`.

[The import record](../../../imports/sidechain-compressor-f80ecfe.json) retains hashes and attribution without firmware. Release automation compiles the authored source in the pinned container without firmware or network; the browser rebuilds the guarded stock fields from the visitor's own firmware and checks each against its fingerprint.

### Building it with other modules

The module takes COMPRESSOR's row on FX1 and in the FX2 chooser and keeps stock COMPRESSOR's dispatch; three guarded hooks per core carry its code. Modwerk's composer was compared with native octabam on every selection that contains it, with and without the stock FX2 effects: the eight original modules (512 selections), the nine visible modules other than Analog BD (1,024), and Analog BD alone, beside each other visible module and beside all of them (22). That is 1,558 selections: native builds 1,014 and refuses 544. [evidence/common-builder.json](evidence/common-builder.json) records the counts; the selection-by-selection fingerprints are `sidechain-composition-proofs.json`, `sidechain-visible-proofs.json` and `sidechain-analog-bd-proofs.json` in `src/engine/assets/`, and `node scripts/verify-sidechain-native.mjs` repeats the comparison against your own 1.40C update.

| Check | Result and scope |
| --- | --- |
| Refusals | Every selection native octabam refuses, Modwerk refuses, for the same class of reason: no room in DSP code space on core A, no room in the effect menus, or Analog BD (544 of 544). |
| Builds | Every selection native builds, Modwerk builds (1,014 of 1,014). The module-owned writes (chooser, descriptors, ROM units, DSP payloads) reproduce native's image byte for byte, outside the platform writes. |
| Platform writes | The browser always links the core logger, which native cannot, so the arena sizes, the boot call and runtime detours are compared with their spans reset to the original bytes. Where native has no runtime the image is identical outright. |
| Overlap | The platform and logger writes never touch a byte a module owns. |
| Unchanged modules | The native output for all 512 selections of the original eight modules is identical with and without the shared-builder changes. |
| Resource ledger | Declared DSP data ranges, every module's absolute x:/y: literals and stock's own shared-window tenants are checked; Sidechain is clean beside every module and all of them together. |
| Declaration checks | All 1,024 selections of the visible modules that contain it are recorded as clean. |
| Original-base guard | A changed byte in the original firmware is refused before composition. |
| Emulator | The complete composed image, with its runtime and the core logger, boots in the headless emulator, and KEY, KFLT, KGN and MON draw correctly. The frames are pixel-identical to the native image's. |

What it costs other selections is small. Among the nine visible modules other than Analog BD, it builds beside every other module (18 of 18 selections) and every pair (72 of 72), and of the 882 selections that build without it, 798 still build with it. No selection refused without it builds with it. The other 84 (48 module sets, each holding Euclid or Scale Quantizer with at least two more modules) run out of effect-menu cave space once its descriptor clone and ColdFire unit are added. Among the eight original modules, the 48 selections it newly refuses (24 sets) each include Spectrum, Modulation or Character, which Modwerk does not offer: its 388 words per core no longer fit core A's code space beside them. Analog BD runs with the original effects only, so it is refused beside every custom DSP module, this one included.

#### What the stock-code difference is

The author-form image (below) and the shared builder's image of the module alone differ in 56 bytes: the relocated FX1 list and its three references, and six stock DSP words that newer octabam applies to every build (stock's cross-core mailbox moves from Y:0x38000 to 0x37F00, and payload B's boot zero loop widens to cover it). The module's own bytes are identical. [evidence/common-builder.json](evidence/common-builder.json) lists every address.

### Measurements

The cycle matrix, static pricing, numerical stages and ColdFire counts below were measured on the **author-form image**, built by octabam f80ecfe from `remixes/test/sidechain-compressor` (MAIN SHA-256 `b5aa8cee7787a3dc0ea53007fe31358ba14d155421ebec9c7f98948de740675f`, 2,462 changed bytes). That image and the shared builder's differ only as described above, so the measurements describe the module's own contribution in both. They do not price other modules sharing a core, and no mixed image has been stress-tested.

| Check | Result and scope |
| --- | --- |
| Native assembly and author parity | Both payloads passed; only table addressing differs at code word indices 138, 209, 210. Exact native substitutions match all words. |
| ColdFire and tables | Reference unit matches the author's 134 bytes; all 48 coefficients per core match. |
| COMPRESSOR dispatch | Original init/process table entries retained on both payloads. |
| Static cycle analysis | All branches priced, complete fixed loops, split overhead, initialization and shared work included; both payloads agree. |
| Dual-core matrix | 16 split positions × 2,304 blocks × 16 instances; every call returned. Initial measured maximum 19,828 modeled instruction cycles/core/block, init 192/core; a repeat gave 19,498 (A) and 19,506 (B). |
| Numerical detector stages | Author's pinned gain/filter/cold-warm/HP-reentry/split/stash/MON-publish assertions passed. |
| ColdFire formatters | All KEY 0..8 and KFLT 0..127 calls returned through the real stock sprintf; maxima 132/60 executed instructions, stack peaks 88/72 bytes. |
| UI evidence | Three reviewed MKII LCD captures on the shared-builder image; transport stopped, no audio assets. |

The matrix exercises full patched stock compressor calls on both DSPs at the real X:0 audio base and r7 three-block track stride. It is an isolated algorithm workload, not the firmware's streaming/transport scheduler. The numerical suite is same-core payload B detector verification; it does not measure whole-chip cross-core synchronization or audible live ducking. Static bounds do not depend on the matrix finding every signal-dependent path.

### DSP bound

44.1 kHz, 16 stereo frames/block, 200 MHz/core. Conservative available budget: 4,535 × 16 = **72,560 cycles/core/block**. The core reserve **1,415 × 16 = 22,640** comes from pinned octabam tools/build/cycle_count.py and covers standard stock scheduling/transport work; it is a budget reservation, not a new measured scheduler maximum.

Instruction costs use the reviewed DSP56300 opcodecycles model, based on the [NXP DSP56300 manual](https://www.nxp.com/docs/en/reference-manual/DSP56300FM.pdf). Instrumentation counts every nested DO/REP instruction, not only outer interpreter calls. The independent static decoder respects instruction boundaries and prices both sides of conditional branches even when mutually exclusive. All ordinary control flow is forward/return; the eight authored loops have fixed 32-word or 16-pair limits. The seven stock compressor sample loops use n7; both split segment lengths sum to sixteen.

Both payloads give identical conservative stage costs:

| Stage | Modeled cycles/block |
| --- | ---: |
| Tap: all branches, two 32-word copies | 222 |
| Detector: all branches, five fixed loops | 1,049 |
| Monitor: all branches, 32-word copy | 107 |
| Stock compressor body: all branches and split setup | 1,612 |
| Additional second-split detector exit ceiling | 64 |
| Stock init spike, one instance | 24 |
| Two compressor hook entry costs | 10 |

The second detector call bypasses the loops when r0 is nonzero; KEY OFF calls only the bounded publish-OFF helper. Its forward-path ceiling is below 64. For maximum pricing:

    instance = 1612 + 1049 + 64 + 24 + 10 = 2759
    track tap/commit = 222 + 107 + 10 = 339
    core module code = 8 × 2759 + 4 × 339 = 23428
    core with reserve = 2 × 23428 + 22640 = 69496
    single-instance ceiling = 2 × (2759 + 339) = 6196

The 2× allowance is an explicit conservative model for instruction interlocks and bounded shared-memory contention. It is not measured silicon wait states. Both cores are priced separately at eight instances, covering FX1 and FX2 on four tracks each. Four global tap/commit calls/core run regardless of compressor count. Even repeated initialization is charged in the same block. Maximum load leaves **3,064 modeled cycles/core/block**.

This is a conditional engineering bound under the stated standard reserve and bounded contention model. Arbitrarily stalled memory, clock changes, corrupted parameters and unscheduled RTOS interruptions have no finite software-only wall-clock guarantee. Streaming/MIDI/USB/control dispatch use the stock reserve; the module adds no separate USB/MIDI event loop. LFO, p-lock, scene and CC modulation all update the same bounded parameter words. Static coverage prices all extremes/modes irrespective of input; the software matrix adds rapid block-rate changes and all split positions. The bound is for this module's contribution; it is not summed with other modules selected on the same core.

### ColdFire bound

ColdFire callbacks add UI formatting only; audio processing remains on the DSPs. Direct calls used the native linked unit and the real stock sprintf tail. KEY 0..8 peaks at 132 executed instructions/88 stack bytes; KFLT 0..127 peaks at 60/72. tools/cf-probe.cpp records that workload. The four-instruction KEY list trampoline changes one flag then tail-calls the unchanged stock widget.

At an explicit 30 Hz UI event basis and 264 MHz, budget **8,800,000 cycles/event**. A conservative allowance of **1,024 cycles/executed instruction**, including bounded memory service, prices the longest formatter at **135,168 cycles/event**. Charging sixteen such callbacks plus a **6,000,000-cycle stock UI/scheduling reserve** yields **8,162,688 cycles/event**. This is a conditional model, not a hardware measurement or a claim that the emulator's instruction counter equals cycles. The existing stock list/raster rendering is charged to the reserve, not omitted. The CPU arithmetic/cache/peripheral distinction follows the [MCF547x reference manual](https://www.nxp.com/docs/en/reference-manual/MCF5475RM.pdf).

### Exact memory inventory

All DSP values below are **logical 24-bit words**, three bytes each. Host .mem representations use four bytes/word and are temporary host files, not target allocations. Maximum is sixteen compressor instances; state is not reallocated per hook. The declaration totals **768 bytes/instance + 11,004 shared bytes = 23,292 logical bytes**.

| Region | Range/capacity and bytes |
| --- | --- |
| Existing compressor instance X block | r7 = stateBase + (1 + 3×track + FX-slot)×0x100; 256 words/instance = 768 B. Sixteen instances = 12,288 B. Sidechain fields +0x14/+0x16/+0x17/+0x18 reuse four words inside it. |
| Authored DSP code | A P:1282..13d5; B P:1042..1195 when the module is placed alone in SPRING REV's space; 340 words/core = 2,040 B total. The addresses move when other modules share the core. |
| Coefficients | A P:1252..1281; B P:1012..1041; 48 words/core = 288 B total. |
| Private Y | Both cores Y:7f0..9ff, 528 words/core = 3,168 B. MON flags/key indices at 7f0..7ff, keybus at 800..9ff. |
| Shared key windows | A Y:33dfe..33fff and B Y:3bdfe..3bfff, 514 words/core = 3,084 B. Includes seed/counter and 4×4×32-word generations. They are the unused tail of the track-3 FX2 buffer slot, past the +0x3DA2 any stock effect writes. |
| Existing low-X scratch | X:0..ff on each core, 256 words/core = 1,536 B. Audio X:0..1f and detector X:40..5f fit inside this borrowed capacity. |
| Existing DSP hardware stacks | Sixteen 48-bit entries/core = 192 B total, represented as 64 logical 24-bit words. Authored nesting peaks at one caller entry plus two DO entries; the OFF helper adds one entry without an active DO. No recursion. |
| CPU descriptor cave | 400d6b20..400d6cbf, 416 B reserved stride; 402-byte inherited descriptor plus 14-byte alignment/slack. The cave starts here when the module is first in the placement order (stock FX2 kept). |
| CPU authored unit | 134 B plus 2 B alignment = 136 B, placed by the builder after the descriptors (400d6d00..400d6d85 for the module alone). |
| Chooser lists | The relocated FX1 list (48 B) and the FX2 list (60 B for 14 entries) hold every selected module's rows, not only this one; the module adds no row, it takes COMPRESSOR's. 128 B reserved. |
| Additional ColdFire stack | KEY's 12 B of arguments plus 4 B call return = 16 B. Formatter observed total peaks include reused stock sprintf frames (88/72 B). The trampoline tail-call allocates no new frame. |

These reused stock capacities are counted once; they are not incremental memory consumption. The exact incremental claim consists of the authored code/tables, keybus/windows, clone/UI caves and at most 16 B extra caller stack. The unused SPRING REV donor space remains available slack: original 1,063 words minus the 35-word DARK REV helper leaves 1,028 words; this module uses 388/core and leaves 640. That retained 35-word helper is existing stock, not a new allocation. No heap, SDRAM reservation, appended runtime, delay-line allocation or other dynamic peak is introduced by the module. Temporary DSP addresses lie in the declared scratch/state ranges; table indices and key addressing are bounded by the control domain. Stock DARK/PLATE buffers stay below the shared tail claim; the resource ledger enforces competing claims. Hardware canaries and physical stack peaks were not measured.

### Historical author evidence and waiver

The pinned author report says the MKI ran this octabam form on 4 October 2026 with all six KYOTI modules and REC_TRIG_MUTE: both pages, same-core/cross-core KEY both ways, KFLT/KGN/MON, no T7 reverb crosstalk, muted KEY in each MUTE MODE and the first kick after PLAY. Earlier standalone/KYOTI tests covered ducking, MON and muted KEY with MUTE_MODES. This is attributed upstream operation evidence for a different combined image; duration, exact hardware image hash and sustained maximum-load timing were not supplied.

On 5 October 2026 the owner explicitly stated: “I explicitely approve not needing hardware evidence right now.” It waives only new current-build hardware evidence, retaining cycle, memory, source, licence, UI and composition gates. Hardware status stays historical.

Known physical caveats remain: cross-core rate locking/two-generation latency, shared-KEY MON stash interactions, dirty persisted state, effect replacement with MON left on, project reload and recovery. Turn MON off before replacing the effect; KEY OFF restores self-keying. No new physical maximum-load or live ducking claim follows from this report.

### Ordinary checks and data hygiene

npm run check, modules:check -- --base origin/main and git diff --check read source/data and never run submitted firmware/emulator/native manifests. Focused tests validate the hardware-only exception, resource arithmetic, report identities, the committed composition fingerprints, the ledger's range checks and the module's chooser, conflict and package declarations.

Keep firmware/images/updates, cards/projects, extracted stock disassembly, instrumented vendor/host copies, audio renders and raw logs private and temporary. Commit only authored sources, source-only recipes/packages, full licenses, sanitized hashes/counts and reviewed media.

### Reproduce

Composition: build a private copy of `sdk/octabam` with its vendored DSP tools, put your own original MAIN OS at `out/raw/section_3_MAIN_OS.bin`, and run `python3 scripts/export-composition-proofs.py PRIVATE_SDK DEST --app . --vendored-sdk --static-stock --suite sidechain` (or `sidechain-visible`, `sidechain-analog-bd`; add `--cache` to reuse octabam's content-addressed compiler memo and `--shard i --shards n` to split a suite), then `node scripts/verify-sidechain-native.mjs YOUR_1.40C_UPDATE [--shard=i/n]`. The resource ledger's cases run with `python3 sdk/octabam/tools/remix/selftest.py`.

Measurements: run tools/build_meter.py, tools/measure_matrix.py, tools/stock_cfg.py, tools/build_static.py and tools/price_static.py from modules/sidechain-compressor, in that order, in a private isolated workspace with the reviewed meter host, against the author-form image. evidence/cycle-matrix.json and evidence/static-cycles.json retain only aggregate counts. Keep .mem files, extracted .bin/.dis files and host outputs private.
