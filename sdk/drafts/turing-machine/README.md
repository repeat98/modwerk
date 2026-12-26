# Turing Machine

Version: 0.5.2-experimental · author: [pmsorhaindo](https://github.com/pmsorhaindo).
Private fork draft, not a published or hardware-qualified module.

Register anchors live in module-owned DRAM and saved project comments. **SAVE before a power
cycle or reinstall:** unsaved register anchors and WRITE-centre metadata are lost.
MODE, LOCK/LEN/SCAL/DENS/SCALE/ROOT and the TURING choice live in the Part and follow stock Part persistence
(FUNC+PART SAVE/RELOAD, the project's bank);
they may outlive unsaved module DRAM. No new module-owned battery storage is used. The module never reads or writes its former battery table,
settings, test-seed or RNG addresses; the base diagnostics log and FX map keep their own storage.
This remains an experimental draft, with no hardware qualification.

## Generator identity

Turing now stores generator ID **42 (0x2A)** in its Part mask. VECTOR 0.3.0's published record stores **86 ('V')**; its following 1u field is the page mask, not the ID. ID 1 was used by the earlier unpublished Turing draft and is also avoided. The current catalogue and published packages, historical VECTOR record and local drafts have no other ID 42 contributor. MOTIF, VECTOR 0.3.0's standalone MIDI half, keeps 86. These IDs persist independently of the registry order. No automatic migration of the earlier private M/1 signature is attempted: it cannot safely identify ownership. Use fresh scratch projects; never load an old test project expecting old Turing generator selection to carry over.

## Overview

A live looping register for each Octatrack MIDI track, inspired by Music Thing Modular's Turing Machine.
The stock sequencer advances it on the track's steps, with the instrument's transport, speed and swing.
LOCK changes how often the loop mutates; LEN sets its length, SCAL its pitch range around NOTE, and DENS its rests.
LEN selects the first 2–64 fixed slots of the 64-bit register. Changing it restarts at slot zero on the
next evaluated step; queued notes already scheduled retain their old values. With LOCK 96–127 (including
102 and 127), no slot bits change, so 2 → 16 → 2 restores exactly the same prefix at the same NOTE,
SCAL, DENS, SCALE and ROOT. Slots 0–7 view separate bytes; the remaining slots view overlapping
eight-bit windows around the register. The first seven slots retain their note keys at every length.
The existing probability curve stays: below 96, a successful flip touches the currently evaluated slot
(a byte mask at LEN 2–7, one uniformly selected bit anywhere in the played eight-bit window at LEN 8–64); overlapping views can share a changed bit. Rests and muted
steps are evaluated on the stock grid too. PLAY starts at slot zero; a discontinuous pattern/track
position picks up at the pattern step modulo LEN. WRITE previews the same next slot without mutation.
Earlier private register anchors still load but their phrases may sound different under the fixed-slot rule. In particular the locked LEN 8–64 contour is no longer the previous consecutive bit shifts; judge the texture by ear at default LEN 16. At low mutation rates the fixed windows can decorrelate more slowly than the rotating history, but every pitch-significant bit remains reachable.

This version is a module-only runtime package for **Modwerk base 0.8.8** (identity `577e1747…`), built from stock OS 1.40C; on 20 December 2026 a tester reported package `ab26f21b…` passing checklist steps 0 to 6 on an MKII on base 0.8.8, removal included ([record](TESTING.md#unit-run-on-20-december-2026--mkii-base-088-build-cedd1ec0a)). Its CPU price is 0 % of a frame (`evidence/cpu-price.json`, `device:price --write` on a base 0.8.8 `--dev` twin; CPU +0.1% at rest; [readings](TESTING.md#cpu-and-memory-on-a-base-088---dev-twin-20-december-2026)). It replaces the arpeggiator.
The same package reaches the unit two ways: a USB trial loads it to RAM (a power cycle ends it), and a Keep writes the set to the CF card, which the base restores at every power-on. Both routes are exercised in the emulator (RAM trial/Undo, Kept restore after a fresh boot); on 0.8.8 a unit has run both (a RAM trial, and a Keep restored after a power cycle), and removing the Kept Turing restored the set without it after a power cycle; a RAM trial's Undo on a unit is not separately reported. Whole-image card firmware builds were retired on 12 November 2026, so there is no separate card build.
SRC (NOTE/VEL/LEN), LFO, FX1 and FX2 stay stock. Every stock audio effect, including SPRING REV, is retained.
The base and existing effect packages are unchanged. The reported AMP double-tap flash (#29) is held at Michael’s request; it needs a separate shared-base change and is not part of this LEN-only update.

Turing has no project-wide setting, so it adds no row to PROJ > MODWERK > SETTINGS (`ot_settings`): the register is per pattern and track, every control per Part and track, all on the MIDI track's own pages.

## Controls

In MIDI NOTE SETUP (FUNC+SRC, double-tap SRC, or double-tap the current track), choose TURING with DOWN and YES.
The choice belongs to the **Part and MIDI track**. Close setup and press AMP.

| Control | Main page | Scope |
| --- | --- | --- |
| A | MODE OFF/ON | Part and track |
| B | LOCK 0–127: 64 random, 96–127 locked, 25 a slow slip; one per tick | Part and track |
| C | LEN 2–64 | Part and track |
| D | SCAL 0–127: NOTE only through a four-octave span; 64 is two octaves | Part and track |
| E | DENS 0–127: silence through a note every step | Part and track |
| F | Unused | |
| Push A | WRITE the current phrase into ordinary trigs; turning A while pushed cancels WRITE | Pattern and track |

FUNC+AMP opens page 2: **A SCALE** (OFF, MAJ, MIN), **B ROOT** (C–B); C–F are unused. **Release FUNC before editing SCALE/ROOT.** NO returns to page 1.
The inherited FUNC+LOCK shortcut is retired; holding FUNC yields the page and encoders to stock: A edits TRAN, which transposes generated notes,
and C edits stock arp MODE (Turing forces the arp off). Release FUNC for Turing controls.
The framework also toggles page 2 on an AMP double tap. WRITE works on the main page only; YES does not WRITE.
Holding a trig or scene shows stock's page so its locks remain reachable.

The 64-bit register remains per pattern. **Patterns sharing a Part share MODE, LOCK, LEN, SCAL and DENS**,
and SCALE/ROOT. Choosing TURING starts the Part with MODE OFF. Turning MODE off restores the pattern's own
trigs while the Part still chooses TURING; turning it on again restarts the phrase from the pattern's anchor.
A Part from an earlier build has no MODE yet: each pattern keeps its own saved MODE until MODE is changed on that Part.
Choosing OFF in NOTE SETUP leaves the generator and resets the arpeggiator through the framework.

The own quantizer runs after stock TRAN and its range check. It matches the 24 stock major/natural-minor keys:
an out-of-key note moves one semitone down; out-of-range notes and a negative snapped note are dropped.
ROOT is absolute and does not follow NOTE or TRAN. Scale OFF bypasses stock KEY on generator tracks too.
Old KEY/TRAN bytes survive migration, but KEY is no longer the generator's quantizer. `scale.c` calls the shared SDK `modwerk_scale_snap`: catalogue ID 1 for MAJ, 6 for natural MIN.
At note zero, it preserves the historical negative-result drop rather than the SDK's upward boundary fallback.
No richer scales, root following, or one-note arp are implemented.

## Usage

1. Set a MIDI track's channel in stock NOTE SETUP, choose TURING there, then close setup and press AMP.
2. Turn MODE ON and press PLAY. Set DENS 127 for every step, and LOCK 127 to repeat a phrase.
3. Change LEN and SCAL; use FUNC+AMP, release FUNC, then choose SCALE and ROOT. NO returns to the main page.
4. Push and release A to WRITE. MODE OFF then plays the written trigs through the same quantizer.
5. STOP releases the sounding note. Choose OFF in NOTE SETUP to return that Part/track to stock operation.

WRITE preserves the step's other locks, clears conditions/microtiming/retrigs and leaves MODE and the live register
unchanged. WRITE centres live in Turing-owned RAM and `#TURING_WB...` project comments; lock bytes 30–31
are preserved for Arp Key Locks. Muting silences output while the register
continues following the track. New trigs, note-offs, channels, clock and transport remain stock's responsibility.

## MIDI messages and timing

Turing consumes no incoming MIDI messages and assigns no CCs or SysEx commands. Notes, controllers, pitch bend, program changes, SysEx, clock and transport continue through stock handling. Generated notes use the track's stock channel and routing, NOTE centre, VEL and LEN; each enabled track schedules at most one note per step, or a rest. Stock handles note-offs, overlap, mute and STOP, with no separate clock or output queue. Load on a unit is in TESTING.md (CPU +0.1% at rest, MIDI generators 3.8 µs a UI tick); note timing on a unit remains unmeasured. Use only one incoming clock port during testing. `midi_flood.py` sends the stress run's 10 s flood of notes, CC and clock through `scripts/octatrack-midi-bridge.py` (TESTING.md, checklist step 2).

## Compatibility and limitations

OS 1.40C; software observations use the MKII-mode emulator. MKI hardware is untested; the MKII results in TESTING.md are a tester's report, not a qualification record. Emulator results are not hardware
or physical reboot evidence. A RAM trial's Undo on a unit and the formal qualification record remain open.

**Migration:** after a complete legacy project load, any enabled Turing pattern assigns its Part/track to TURING
unless another generator already owns it. The lowest-numbered enabled pattern supplies that Part's old settings
when patterns disagree. The mask is written directly, preserving TRAN and copying old KEY to own SCALE/ROOT.
The saved `#TURING_S2=1` marker and retained S2 flag prevent later legacy lines from overriding a Part choice.
MODE and register comment lines still load (their MODE applies while the Part has none); `#TURING_FIRST` is ignored and never written.

**Old arp-MODE projects change:** stock arp MODE is forced off, including a fired step's MODE lock. Ratchets,
octave runs and stock arp note offsets are lost. Patterns sharing a Part with differing old settings also change.
KEY-only projects with matching shared settings should retain pitches; tests and exceptions are in TESTING.md.

**Stock firmware:** projects still open; stock skips the Turing comment lines. The generator mask and signed-valid
arp note bytes are stock-visible: enabling the arp under stock uses a partial step mask and unusual note offsets.
Keep the arp off there. The original KEY remains available to stock. No stock code or firmware is shipped here.

Copying or clearing patterns does not copy or clear their separate Turing registers or WRITE-centre metadata. Incoming MIDI, dense traffic,
Part changes under load, runtime replacement and removal while playing are not yet qualified; a physical reboot with Turing Kept and after its removal is reported working on one MKII.

Generator ID **42** is the saved Turing format; do not reuse it. The guarded encoder-push,
step-evaluator, PLAY and chord sites are exclusive to this package. Sharing those sites with a future
generator needs owner-reviewed SDK/base hooks. Turing's note-key claim precedes Arp Key Locks;
AKL's KEY and shift locks remain saved but do not transform notes while the Part chooses TURING.
Other MIDI tracks retain AKL's behavior. WRITE is available only on the uncovered main MIDI AMP page.

## Tests and measurements

Build locally with the repository's pinned Elekloader checkout; output stays outside Git:

```sh
python3.11 -B sdk/drafts/turing-machine/generate.py --check
npm run module:dev -- turing-machine --build-only --out /private/turing-machine.mwrm
```

This command only builds. The package format has no semantic base-version floor: admission alone
does not prove compatibility with 0.7.7 or any untested later base. Use only the documented target 0.8.8. The private `.mwrm` uses the same package format and validator as the browser USB installer on base 0.8.8. It is not in the public catalogue: use the developer build/trial tools after exact-build hardware testing is authorized. Software verification alone never installs it on a unit; the reported MKII run is in TESTING.md.

`runtime.json` contributes to `ot_midi_generators` and subscribes to `ev_midi_note_key` and `ev_modules_ready`. The base hosts the generator page and quantizer event. On installation after a project has already loaded, the existing modules-ready event reads only Turing comments from `project.work`; normal SAVE/RELOAD keeps the stock project-file callbacks. No module-owned battery range is used.

`test_port.py` compares fixed-seed transitions with the fixed-slot oracle and unchanged LOCK/RNG/pitch mapping with the prior implementation when `TURING_REFERENCE_DIR` is supplied. Its scale check executes the shared SDK and wrapper on ColdFire; `test_runtime.py` additionally sweeps the linked, inlined note-key entry and checks WRITE ownership, commit bookkeeping and load preemption. `emulator_test.py` installs the `.mwrm` through the real backend of a private browser-built base on every test boot, including saved-card fresh boots. `verify_arpgen.py` adapts the existing engine tests; the retired FUNC expectations and WRITE private-marker comparison are documented in TESTING.md; musical assertions are retained. The old reference worktree remains unchanged.

See TESTING.md for commands, exact results and remaining gates. No chip-cycle, CPU-load or audible-output claim is made.

## Authorship and licences

Original Turing implementation by pmsorhaindo, MIT (LICENSE). Modwerk's MIDI-generator host is supplied by the base. The base and its firmware builder retain their separately declared licences in the repository. The shared scale SDK credits Tim Hastie and Sam Banks; no extracted firmware
routines or tables are included. Music Thing Modular's name describes the inspiration, not an endorsed product.

## Screens and audio

Read from the LCD of an Octatrack MKII on OS 1.40C over USB, 20 December 2026, with package `ab26f21b…` alone in a RAM trial on base 0.8.8. media/capture.json has the panel-input plan and the hash of each image. No audio preview is claimed.

| Choose TURING | Main page | Scale page |
| --- | --- | --- |
| ![Choose TURING in MIDI NOTE SETUP](media/turing-chooser.png) | ![MODE ON, LOCK 127, LEN 16, SCAL 64, DENS 64](media/turing-main.png) | ![SCALE MAJ, ROOT C](media/turing-scale.png) |
| FUNC+SRC on a MIDI track, DOWN to TURING, YES. | AMP: MODE ON, LOCK 127 repeats the loop, LEN sets its length. | FUNC+AMP: SCALE MAJ with ROOT C gives C major. |
