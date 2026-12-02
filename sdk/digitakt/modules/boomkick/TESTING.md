# BoomKick testing

Module version 0.1.0-experimental, Digitakt I OS 1.54 (stock file SHA-256 `f78ba80f…3cf6`), Core 2.1 with Machine Pages 1.2. Firmware and linked images stay on the developer's computer; none of it is committed.

## Evidence tier

`author-hardware`: the author, kettricken, played builds BK07 and BK08 on a Digitakt I with OS 1.54 on 2026-11-30.

## 1. Source build

- `node scripts/link-image.mjs` in the pinned toolchain image (`modwerk-source-tools`, GCC 16.2.0), from this folder's `src/`.
- `scripts/gen_tables.py` regenerates `src/boomkick_tables.h` byte for byte.
- No sites: BoomKick contributes its machine (id 11) to `core_machines`, Machine Pages draws its SRC page from its `cm_ui` descriptor and calls its render through `ev_render_voices` (order 20).
- Memory: 5,544 bytes of shared mod RAM (Core 2.1 + Machine Pages 1.2 leave 125,076 bytes; with BoomKick 119,532); no fast SRAM.

## 2. Bench

`bench/bench.py` renders the module's own C engine on a computer at the Digitakt's level. Against the tabled engine of BK06, the polynomial engine of BK07 differs by -58 to -88 dB (at most 10 LSB) on the default sound and on each control at its ends. Turning TGHT through 0 while the kick rings: high-frequency noise -38 dB in BK07, -72 dB in BK08, the same as a sweep that stays above 0.

## 3. Hardware

kettricken, Digitakt I, OS 1.54, 2026-11-30, Core 2.1 + Machine Pages 1.2 + BoomKick, flashed with Transfer.

| Build | .syx SHA-256 |
| --- | --- |
| BK07 | `cef2f50850fef85478a44ce9d17ae45d776e2a9455d424102d692d004b34d6e5` |
| BK08 | `7971baf49a273689449a19ee118dc42b5839b1ea59162161348226a150f0809a` |

Reported by the author on BK07, and BK08:

- BOOMKICK appears in FUNC + SRC with its full name; trigs play it, the keyboard sets its pitch and velocity its force.
- All eight knobs act while the kick rings; knob D does not open the sample list; CLIK above 64 gives a clear click.
- Its level is close to a stock sample's, with no noise at the end of the sound.
- A project survives save, power cycle and reload; p-locks and LFOs (group BOOM) work.
- Load: three BOOMKICK tracks play cleanly at once; from four it starts to lag (author's report, no DSP percentage read).
- BK07: turning TGHT made a digital noise. BK08 fades the filter in and out; the author reports it clean.

Not tested: OS 1.53, and other modules beside BoomKick.

## 4. Test procedure: boomkick 0.1.0-experimental, 2026-11-30

Build: revision `552f903182c4`, package `boomkick-test-BK08.syx` SHA-256 `7971baf49a273689449a19ee118dc42b5839b1ea59162161348226a150f0809a`. `npm run test:procedure -- boomkick --package /Users/snake/Documents/Elektron/boomkick-test-BK08.syx`, 14 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- boomkick` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: modules:compat compares the Octatrack's modules only; Digitakt mk1 has no gate beside every other module yet: its link refuses two modules on one site, so link the image beside the modules it must work with |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | not run: the DSP cycle scan models the Octatrack's DSP only |  |  |
| 5 | Emulator rehearsal | emulator | not run: Digitakt mk1 has no scripted emulator rehearsal yet |  |  |
| 6 | Read the unit | unit | not run: Digitakt mk1 has no USB link the procedure drives yet: the machine recipe's next piece (docs/MACHINE_RECIPE.md#where-each-machine-stands) |  |  |
| 7 | Scripted unit pass | unit | not run: Digitakt mk1 has no USB link the procedure drives yet: the machine recipe's next piece (docs/MACHINE_RECIPE.md#where-each-machine-stands) |  |  |
| 8 | Soak | unit | not run: no soak for Digitakt mk1 yet (scripts/octatrack-soak.mjs drives the Octatrack) |  |  |
| 9 | Cost on the unit | unit | not run: no price on the unit for Digitakt mk1 yet (device:price reads the Octatrack's frame interrupt) |  |  |
| 10 | Put back | unit | not run: Digitakt mk1 has no USB link the procedure drives yet: the machine recipe's next piece (docs/MACHINE_RECIPE.md#where-each-machine-stands) |  |  |
| 11 | Agent by hand | unit | not run on a unit: SRC page and machine list captured in digiemu (emulator, see media/capture.json) |  | media/capture.json |
| 12 | Submitter's own stage | unit | done by the author on BK07 and BK08, as reported below |  | section 3 |

#### Edge cases for this change

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Saved in a Part and a project, then a power cycle | Values live in SLICE's slots | Author, Digitakt I OS 1.54, BK08: save, power off, reload | pass, as reported by the author |
| TGHT turned through 0 while the kick rings | The low-cut switches on and off | Host bench; then the author on BK07 (noise) and BK08 | pass on BK08, as reported by the author |
| Four or more BOOMKICK tracks | Render cost on the ColdFire | Author, by ear and by the unit's response | not clean: lags from four tracks |
| Beside another module | Shared sites | Author, Digitakt I OS 1.54, build BK09 (BoomKick, Note Accumulator 1.1.1, Core 2.1, Machine Pages 1.2; sha256 `06956dae…c5cbc05`), 2026-12-02 | pass, as reported by the author ("it works"; no more detail given). DigiSlicer, Digi Mono and Digi Poly cannot be combined |
| OS 1.53 | Second supported release | none | not run: no unit |
| A project saved with a BOOMKICK track, loaded without BoomKick | A machine id that disappears | Author, Digitakt I: project saved on BK08, official OS 1.54 flashed, project loaded, 2026-12-02 | pass, as reported by the author: it loads without trouble and the track plays sample 77 instead of BoomKick |

#### Left for the submitter at their unit

Sound and timing by ear, MIDI and scenes, and two instances were the author's to judge; the author reported the sound and level as right on BK08. Not tested: OS 1.53, and other modules beside BoomKick than Note Accumulator.

#### For the pull request

Not tested on a unit by the procedure: Digitakt mk1 has no USB link the procedure drives yet. Hardware results are the author's (section 3).
