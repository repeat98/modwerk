# Euclid Notes

**Development only — not installable firmware.** The note engine, two-page UI renderer and control behavior are implemented and host-tested. Native pattern writing passed emulator tests on all four synth tracks, including 20/64 trigs, scale-constrained notes, velocity and gate length. The two pages and compact preference write/read also passed a separate linked emulator probe. Loop integration and native save/reload are still incomplete. `src/main.c` deliberately refuses a firmware build. See [INTEGRATION.md](INTEGRATION.md) for the remaining work and [TESTING.md](TESTING.md) for measured results.

An original Euclidean note generator by **dylthom**, for the A4's internal synth tracks. It distributes 0–64 hits across 2–64 steps, generates pitches inside the selected scale and octave range, and varies pitches and velocities independently. It generates note events; it does not process analog voices or digital FX audio. The render hooks alone do not provide the required stock sequencing interface.

## Access and interface

Emulator-tested access: select T1–T4, then cycle the NOTE key's views through both stock pages, **EUCLID**, and **VARY**. Both added pages must use the core's shared view list; no exclusive double-press gesture. The prototype uses provisional page ids 50/51; final claims remain pending. FX/CV tracks, stock NOTE controls, trig-held editing and modal windows must pass through unchanged.

The implemented renderer is a 128×64 monochrome page: title and track/page indicator, two rows of five controls aligned to knobs A–J, and a rhythm strip. Inactive controls show `--` and ignore turns. Native emulator captures are saved in `media/emulator-*.png`; these are not hardware captures.

### EUCLID — rhythm and notes

| Knob | Label | Range / purpose |
|---|---|---|
| A | ON | OFF/ON; defaults OFF |
| B | STEPS | 2–64; defaults 16 |
| C | HITS | 0–STEPS; defaults 4; 20/64 makes exactly 20 hits |
| D | ROT | 0–STEPS−1; shifts the rhythm, not the stock swing grid |
| E | LEN | 2–128 sixteenths of a track step; 8/16 defaults to half a step. Exact native values: increments of 1 through 32, 2 through 64, then 4 |
| F | ROOT | C–B, default C |
| G | SCALE | Chromatic, major, natural minor, Dorian, Phrygian, Lydian, Mixolydian, major/minor pentatonic, harmonic minor |
| H | O-LO | Lower octave, −5 to upper limit; defaults 0 |
| I | O-HI | Upper octave, lower limit to +5; defaults 0 |
| J | VEL | Fixed velocity, 1–127; defaults 100; inactive when V-RND is ON |

Octave zero means MIDI notes **60–71 (C4–B4)**, regardless of the A4's octave display convention. Both bounds at 0 stay in that octave. −3/+2 includes notes 24–95 that belong to the chosen scale. Root changes scale membership, not the octave boundaries. The overall range is clipped to MIDI 0–127; the adapter must verify the A4's usable range before these numbers reach stock. Chromatic bypasses scale restriction. Lower/upper controls stop at each other instead of swapping unexpectedly.

### VARY — independent variation

| Knob | Label | Range / purpose |
|---|---|---|
| A | P-LP | HOLD/AUTO: retain pitch, or reroll once per completed loop; default HOLD |
| B | P-% | 0–100% of active pitches to change; default 100% |
| C | V-RND | OFF/ON: fixed velocity or stored random velocities; default OFF |
| D | V-LP | HOLD/AUTO for velocities; inactive unless V-RND is ON |
| E | V-% | 0–100% of active velocities to change; default 100% |
| F | V-LO | Minimum random velocity 1–V-HI; default 80 |
| G | V-HI | Maximum random velocity V-LO–127; default 120 |
| H | P-NEW | Turn clockwise to reroll pitches once |
| I | V-NEW | Turn clockwise to reroll velocities once; needs V-RND |
| J | ALL | Turn clockwise to reroll both; pitches only when V-RND is OFF |

Manual actions work in HOLD and while stopped. Counterclockwise action turns do nothing; an accelerated positive event still performs one roll. The percentage applies to both manual and automatic rolls: 0% holds everything; a nonzero percentage changes the nearest whole hit count, at least one when hits exist. 25% of 20 hits changes exactly five pitches. Selected values differ from their old value when the allowed range has more than one choice. Equal velocity bounds intentionally give fixed velocity. Independent random streams mean rolling velocity never advances the pitch sequence.

## Tutorial (planned on-device workflow)

1. On an empty test pattern, select a synth track and cycle NOTE to EUCLID. Set STEPS 64 and HITS 20, choose a root and scale, and leave O-LO/O-HI at 0 for one octave.
2. Enable ON, start playback, and use ROT and LEN to shape the rhythm. ON remains off by default in a fresh pattern.
3. Cycle NOTE to VARY. Leave P-LP at HOLD and turn P-NEW to audition variations. Use P-% 25 for five changed notes rather than a completely new melody.
4. Set P-LP AUTO to vary after each pass. Enable V-RND, choose V-LO/V-HI, and select V-LP AUTO only if you want velocities to evolve too.
5. Switch both loop controls back to HOLD when you like the result. The intended project save must retain the generated notes, velocities, settings and random-stream state. **Compact preference write/read is tested; stock project save/reload and random-stream recovery are not wired.**

## Timing and persistence

The engine consumes stock sequencer positions; it contains no tempo timer or sample-count clock. Duplicate positions do not retrigger. PLAY/restart resets position without rerolling the held sequence, STOP/bypass clears the cursor, and a new loop rerolls once before its first observed hit. A delayed observation never replays a backlog. An adapter must reset the cursor on pattern/context switches and deliver restart as an edge, not a continuously true flag.

The adapter must use stock timing for tempo, track speed, swing, microtiming and length, and stock scheduling for voice allocation and every note-off. Those behaviors are not yet verified. LEN now maps to 63 exact native duration codes; the native probe verified the default half-step gate write.

The versioned 164-byte snapshot saves the exact 64 pitches and velocities, settings and both PRNG streams. A bad version, length, checksum or field is rejected without changing the current pattern. This is an integrity check, not cryptographic authentication. The snapshot is not an A4 project record. We will not put it into stock padding or another module's storage. See INTEGRATION.md for the storage budget constraint.

## Resources

The A4 has **131,072 bytes shared by core and all modules**. The current linked UI/storage probe uses **8,605 B code/constants + 944 B BSS**. Together with pinned core-a4 0.2 and alignment, it occupies **18,668 B (14.24%)**, leaving 112,404 B. This is a test build, **not the final sequencer's memory requirement**.

The portable engine/UI/display objects total 6,053 B, and the separate stock bridge is 594 B. ColdFire ABI state is 154 B per pattern plus a 6-B cursor: 640 B for four tracks. Host structure sizes differ. These object figures overlap with the linked probe and must not be added to it.

Lossless generator preferences use 46 bits per synth track, allocated through the core's shared store: one 16-bit track field and four 30-bit pattern fields. Including the core's header and 129 pattern slots, the resulting layout uses **3,493 of 4,352 B**. Native notes/velocities remain stock pattern data. Full save/reload and exact random-stream recovery are still unverified. Final sequencer code, stack use and timing cost remain unmeasured.

## Compatibility and limitations

- OS 1.56 / Analog Four MKII only is the intended target; no hardware build exists.
- No stock code, extracted tables, firmware, memory dumps or compiled packages are included.
- Only private emulator probes have installed pages; no hardware installation exists. No dependency on another module.
- Parameter locking, LFO interaction, track copying, pattern changes, saves, reboot recovery and combinations remain untested on A4.
- Disabling must stop generated notes without altering unrelated trigs; its exact stock implementation remains open.
- The native build intentionally fails until the integration contract is implemented and checked.

## Development

```sh
python3 sdk/analog-four-mkii/modules/euclid-notes/tests/run.py
# On this Mac, the cross-toolchain is under /opt/homebrew/bin:
python3 sdk/analog-four-mkii/modules/euclid-notes/tests/run.py --cross /opt/homebrew/bin/m68k-elf-
```

The test runner uses temporary output by default. `--out /tmp/euclid-notes-tests` retains host-rendered PBM previews, cross-compiled objects and size/stack reports locally. It never runs the stock firmware or flashes a unit.

## Credits and licence

Original module engine, renderer, control model and tests: dylthom, developed with Codex. GPL-3.0-or-later. Scale interval sets and Euclidean rhythm distribution are standard musical/mathematical techniques. Modwerk and elekloader supply the surrounding SDK; their code has not been copied into this module. The tiny pixel lettering and thumbnail are original drawings.
