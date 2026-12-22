# CX OSC 0.2.0 experimental

## Oscillators on the DSP, 22 December 2026

Not run on a unit. `test_dsp.py` runs two ColdFire copies of `standalone/poly.s`'s `sy_mono`. One renders. The other sends its record to `dsp/engine.asm` in the DSP56300 interpreter. Notes and knob slews above `sy_mono` are the same code on both sides, so the test writes the state they leave. The runs used a stand-in for Unicorn built on octabam's ot_emu ColdFire core, because Unicorn was not installed. Run it again with Unicorn before release.

| Check | Result |
| --- | --- |
| Ten CAR and MOD morph settings, moving gain, index, PWM, MIX and FOLD, cold and warm trigs at any sample, 1,200 frames | within 3 of 65,536 steps |
| A trig at each of the 16 splits of a sounding frame | within 4 steps, one write lease a frame |
| Write lease always refused | every sample the ColdFire's, no signed record |
| Engine placed and lost under a sounding note | the note continues. If it is lost in a frame that a trig splits, the samples before that trig are silent once |
| 300 damaged records under the signature | end within the frame's budget and write only the engine's words |

| Instructions a frame in `sy_mono`, one track | ColdFire 0.1.0 | ColdFire 0.2.0 | DSP |
| --- | ---: | ---: | ---: |
| Sine operators | 1,958 | 286 | 2,316 |
| Both morphs above the saw, PWM off centre | 4,250 | 286 | 3,701 |
| Dearest record a search found | | | 4,682 |

These are executed instructions, not time. The package reserves 296 instructions a sample for each CX OSC track. The CPU price stays at 6 % of a frame, 0.1.0's reading, until a unit shows less.

# CX OSC 0.1.0 experimental

Version `0.1.0-experimental`, Octatrack MKII RAM-boot dev twin of base `0.8.2` (`46c30886a7e8f3f6`).

### Agent test on the unit, 2026-11-27

Command: `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry sdk/octatrack/modules/cx-osc/TESTING.md <local cx-osc.mwrm build>`

- Package `cx-osc.mwrm`, Cx Osc, SHA-256 `f52815adb0d5cdb0f1926c519f8319ce4527f1adcc52313d502023fb306065ad`
- Installed as a trial in RAM and rolled back at the end: nothing was kept
- Self-test with the package installed: selftest passed; modules 1/1 intact, 0 with DSP effects; together 0/0 ran (last batch - - - - - - - -), peaks CPU 0% T1-4 0% T5-8 0%; longest frame 384 us; card set 4, 0/1
- CX OSC (machine) alone, playing: T1 core peak 338 per mille, CPU 457 per mille, its render peak 19.4 % of a frame, T5 core peak 420 per mille, CPU 435 per mille, its render peak 16.4 % of a frame
- CX OSC T1, mean frame interrupt: quiet 28.3 %, triggered 33.3 %, added +5.0 points; price 12 %.
- CX OSC T5, mean frame interrupt: quiet 30.8 %, triggered 36.4 %, added +5.6 points; price 12 %.
- All at once, playing (machines T1-T8: CX OSC, CX OSC, CX OSC, refused, refused, refused, refused, refused): CPU 536, T1-4 peak 338, T5-8 peak 429 per mille
- Part switches: 12 of 12 ran their own effects within 3 s
- Crash test: not run
- Inventory at the end: the same as before the run
- Result: passed

Left for the developer at the unit: MIDI, scenes and recording, loader rollback and expiry, DSP admission, USB disconnect/reconnect, and Part/project save.

### Release test procedure, 2026-12-04

Build: revision `406da3692869` with uncommitted changes; package SHA-256 `24712ac8509ece68048eff8ea503ea90e15b7643649d880e01a227c5ce701fce` (base 0.8.7, FM take rests #2603). Command: `npm run test:procedure -- cx-osc`.

The procedure stopped at preflight step 6: the connected-unit session reported `Bench: err the unit is away`. No procedure steps ran; this is not hardware evidence for this package. Full generated record: `<generated procedure record path>`.

Edge cases: not run because the unit was away. Remaining on-unit work: MIDI/chromatic input, loader rollback and expiry, DSP admission, USB disconnect/reconnect, and Part/project save.

Guides: `docs/TEST_PROCEDURE.md` correctly stopped before touching the unit when the shared bench reported it away. No guide change needed.

### Performance record check, 2026-12-12

Command: `npm run perf:audit -- check sdk/octatrack/modules/cx-osc/evidence/performance.json --stamp`.
The audit rechecked the recorded evidence and stamped it to native source
`429a21d066044c06c63afa558c32ca02dbf8b97198315a5d10a4bd33f4d464a5`.
It did not remeasure the unit.

| Check | Recorded result |
| --- | --- |
| Worst event | 1,860 of 9,577 cycles (static bound: 2,200) |
| Stock comparison | Longest frame grew 12.3 µs (3.4% of 362.8 µs); idle fell 3.4 points, within the 6% price |
| Stress | 1,000 messages/s, 240 BPM, 10 s; 0 stuck notes, hangs or drops. This is a wire-equivalent gate; CX OSC is a track machine, not a MIDI flood target. |

### Current package qualification

### Exact package run, 2026-12-12

Revision `ad51afb49`; package SHA-256
`24712ac8509ece68048eff8ea503ea90e15b7643649d880e01a227c5ce701fce`.
Octatrack 1.40C, RAM development twin `2b3834113bafed5a17ee9bd94fdfb4064079eadbc80d464ac4b85706b27ddb3c`,
bank A, Part 1, stopped, working copy matched saved copy. Command:
`npm run test:procedure -- cx-osc --published --share /tmp/modwerk-pr2293-share.sock`.

- Software checks, compatibility, package naming and cost model passed. Emulator rehearsal was not run: no adapted emulator session was configured.
- Scripted unit pass passed. Self-test passed; CX OSC ran on T1-T3 and was refused on T4-T8 under load; 12 Part switches completed; no crash, stall, freeze or skipped track was logged.
- MIDI soak passed: 2,400 operations over 122 s, 19.7/s, health median 12 ms and p95 13 ms. Part 1 was restored and matched its saved copy.
- Price step stopped before measuring CX OSC. The unsaved medium pattern on A01 read 69.2% with stock alone, below the required 75%; the current project has no prepared medium test pattern. No new cost measurement was recorded.
- Existing `evidence/frame-cost.json` records this exact package SHA from 4 December on the `3dfbce8a` RAM twin: first instance 101.5% of a frame, with the owner’s exact-version release-cost waiver. This run did not replace that evidence.
- The submitter reports that every knob behaved as in the original Octabam module and that playback had no glitches. They also report a successful FM Synth coexistence run. This listening run used the exact package on RAM twin `2b383411…`; the submitter then power-cycled. MCP confirmed the flashed base `ddb56b72…` returned and its Shatter inventory remained; CX OSC did not persist.
- The submitter reports Keep succeeded and power-cycle followed; CX OSC persisted and worked after reboot. Record as submitter-reported hardware evidence. The earlier MCP attempt on flashed base `ddb56b72…` refused this package with “The Octatrack can’t run this module file”; MCP also blocked Keep on the RAM twin when its card files belonged to another base. The successful Keep used a compatible setup, not identified in this report.

The procedure stopped after the price step, so agent manual UI/audio edge cases were not run. The submitter reports successful FM Synth coexistence, listening, Keep and power-cycle persistence on-unit. The submitter reports MIDI chromatic input worked. Loader expiry and disconnect recovery, DSP admission, and Part/project save remain open. The 12 December Keep and MIDI report build/setup details were not identified; the 13 December exact-build run below supersedes that gap.

### Released-base coexistence and persistence, 2026-12-13

Octatrack MKII, OS 1.40C. The verified official OS file had SHA-256
`34695b606eb00e1b4dded5fd0c4b66f3a460522a632e47d7416dbd220599e1ad`.
The locally rebuilt released base 0.8.6 matched identity
`e05aee5b4101d345fbf63116e8c4dc097e03fe0c9cdc8c1625294855d4294bac`.
It was RAM-booted, then written and verified into a flash slot. After the
submitter's physical power cycle, MCP read that same base from confirmed slot 1.

MCP reviewed and trialled CX OSC 0.1.0-experimental package SHA-256
`24712ac8509ece68048eff8ea503ea90e15b7643649d880e01a227c5ce701fce`
with FM Synth package SHA-256
`232db5f40386485eca918f98b06c9e4e4c3f1d0ef997644d58c5d8e6fabd295c`.
The trial replaced the previously installed Shatter set. The submitter played
both modules, checked CX OSC knobs and MIDI notes, and reported that everything
worked with no glitches. This is submitter-reported listening evidence on the
exact reviewed set. MCP Keep completed; its readback listed `cx-osc` and `synth`
and `savedCount: 2`. After the physical power cycle, MCP confirmed slot 1
(`generation: 3`, `confirmed: true`, `fellBack: false`) and read both module IDs
from the kept set. The agent observed no persistence or loader error.

The submitter also reports that loader expiry, USB disconnect recovery, DSP admission, and Part/project save and reload all passed on this exact package and released base. Procedure details and individual observed values were not supplied. The existing cost waiver still applies to this package.
