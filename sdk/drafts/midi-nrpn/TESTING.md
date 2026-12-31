# Midi Nrpn testing

0.1.2-experimental: the core and device adapters build as a private probe with an experimental base; this is not a complete module.

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## On the unit

The author reported a previous prototype's UI working on their unit; later modified builds crashed when opening
CTRL1 SETUP. The previous prototype is not present in this draft.

A private RAM-only probe (`ed5c5fc64519f0a30235a5e62356e8250f094299d3a1e53122d634169db52724`) ran for 600 seconds
on the author's Octatrack, with temporary base `32ae01b00b50817bbba63936d4efc52698cf3b51e7aff7fa65db2832d39c412e`.
It remained active, logged no crash, stall, freeze or skipped track and reported zero USB refusals; rollback completed.
No observation of the editor, MIDI output, playback or card storage on the unit was recorded in this run.
This probe has temporary mappings and does not contain the normal storage adapter.
The author subsequently reported that NRPN appeared intermittently and asked for it as a choice after `127 POLY ON`.
The revised RAM-only probe (`0c07747c4267c7ce02a9270ef649427639622e3768af2461a86b2f7632e29a7e`) was then loaded
on the same base for a 30-minute author trial. It remained active, logged no crash, stall, freeze or skipped track,
reported zero USB refusals and rolled back. The author reported that everything works; the specific controls and
MIDI messages checked were not recorded. A screen capture showed the NRPN settings editor.

The author reported that the later REL probe (`3ef0d2687283b276ca72b7c47a2adb834c2a570cdc50b2a6349126b9cfab68c0`)
used an unsuitable font and generated too much MIDI traffic when turning quickly, in ABS and REL.
The RAM-only revision (`c0be7dbe53ab5f4a2830e8ea4911d92d755d48c1f64b26b4ae4eba4910703115`)
was then loaded on base `32ae01b00b50817b...` for an author trial. It was active with no initial USB refusals.
The author reported that ABS overload was resolved.
The next RAM-only revision (`0f0d0c9ec020bdc67fbfaf8e64da5aa324938efe113cc11cc0bbb696e9cea543`) was loaded
on the same base for an author trial; it was active with no initial USB refusals. The author reports that REL sends
too few updates, and that sequencer parameter locks and LFOs see CC 127 instead of NRPN.

## Host

`python3.12 -B sdk/drafts/midi-nrpn/test_nrpn.py`: passed on the host. Exercises the C core's 7/14-bit messages,
per-channel selection, playback-start and project-load cache resets, RPN cancellation, scaling and project-line
validation, eight-field editor, framebuffer bounds, CTRL1/CTRL2 selection and the device adapter against a model of
the instrument's memory, MIDI output routing and stock fallback, live bank/Part and the selected Part's channel and enable bits,
silent routing on invalid output, CC 127/NRPN switching without losing settings,
YES/NO handling, project changes and synthetic
sidecar import/export, and mocked project loading, saving, reload, Save As, Part Clear, failed writes and copies,
corrupt or wrong-length files, and an edit during a write. It also checks
the two relative direction messages and repeated preparation beyond 127 turns; it does not
test whether the instrument produces encoder events at its knob limits. With the ColdFire toolchain installed, it
also compiles and links the core and draft UI hook adapters without unresolved functions. It does not test the
instrument's routing, wire timing, actual card I/O or screen. Concurrent host threads exercise project loading,
snapshots and UI/output access; a thread sanitizer run also passed. This does not measure the interrupt mask on a unit.

With locally available Unicorn and ColdFire binutils, the same command also runs the generated take dispatchers
against all seven assembly adapters. It checks their arguments, stock fallback, text continuations and stack on
claim; it does not exercise the instrument or the actual device-side C handlers.

The same C host test, including the runtime and storage adapters, passed with `-fsanitize=address,undefined` and
separately with `-fsanitize=thread` on this computer.

The host test checks the REL and ABS MAX text, editor behavior and mock screen bounds; it does not render the
instrument's native font or establish legibility on a unit.
It also tests the 30 ms ABS interval, latest-value delivery in 7- and 14-bit modes, multiple knobs, timer wrap,
send failure retry and invalidation on a Part or project change. It does not measure real MIDI timing.
The REL checks exercise the shared 30 ms limit, latest direction on reversal, both direction packets, simultaneous
ABS and REL, disabled slots and retry. Intermediate relative steps are deliberately dropped.

## Emulator

A private UI probe (`79445cf49bff8c5504887bdfb8bf4354db12191fb22385ab2e2a34e3b821ea89`) ran on the development
twin `5968aa07a7ae32f9…` without a card image. The test activated the probe, reported no crash, stall, freeze or
skipped track, and rolled it back with unchanged inventory. The overall run failed: the bank change did not land
within 20 seconds and the emulator reported a 100% core peak. It did not exercise the NRPN page, sending or saving.
This probe predates the latest project-load changes and is not hardware evidence.

A later storage probe (`5d4806b706478b39c9e5239dfa0a370bf8d6769be9a50312e69ae542b24363f8`)
ran for ten seconds on the same development twin, with no card image. It remained active with no crash,
stall, freeze or skipped track logged, and rolled back. It did not exercise the NRPN page, MIDI output,
card I/O or bank changes. It is not hardware evidence.

The subsequent switch probe (`3e0fc964165c4d8dc94171ade49064ab347a831089ba0da585d5b7e23a850e5e`)
also remained active for ten seconds and rolled back on the same twin without a card image. No crash, stall,
freeze or skipped track was logged. It did not exercise the page, switching, MIDI, card I/O or bank changes.

A later private probe (`9aef6253ae2ba1b50569af99f507a4452c1210666c93ca926ad3450a04b2abf6`)
ran for ten seconds on the experimental base `20c3e2faf722d157…` with no card image. It includes the value hook
and MIDI service binding; it remained active, logged no crash, stall, freeze or skipped track and rolled back.
No NRPN page, actual MIDI output, card I/O or bank changes were exercised. This is not hardware evidence; the
experimental base was subsequently changed. The same probe was then active for ten seconds on rebuilt base
`32ae01b00b50817b…` with an empty disposable card image; it logged no crash, stall, freeze or skipped track and
rolled back. That check did not establish that a project loaded or exercise the page, MIDI, saving or bank changes.

After the SETUP callback correction, probe
`30e2536c20834c1326239136505fc763933fd7a21c1af1406127e5aadb3ed1a1` ran for 90 seconds on base
`32ae01b00b50817b…` with an empty disposable card image. A separate emulator client sent MIDI, FX1, FUNC+FX1,
two C turns, NO, FX2, FUNC+FX2, two A turns and NO while it ran. No crash, stall, freeze or skipped track was logged,
and the probe rolled back. Three USB refusals occurred during concurrent commands; the emulator reported 100% CPU.
The run did not verify that a project or either SETUP page was open, that a hook claimed a turn, or that MIDI or
storage worked. It is not hardware evidence.

A private RAM-only probe (`ed5c5fc64519f0a30235a5e62356e8250f094299d3a1e53122d634169db52724`) ran for 80 seconds
on base `32ae01b00b50817b...` without a card image. MIDI CTRL1 SETUP appeared; turning its first CC past 127 and
pressing the encoder opened the NRPN editor. YES returned to SETUP, which then showed NRPN. The module remained
active, no crash, stall, freeze or skipped track was logged, and rollback completed. Three USB control refusals
and a 100% emulator CPU reading were observed; their causes are not established. CTRL2, NO, MIDI output, settings
retention, playback and hardware were not verified. This probe uses temporary mappings that reset on project
changes; it does not contain the normal storage adapter.

The same probe then ran for 110 seconds on the same base without a card image. On CTRL1 the editor's MSB changed
from 000 to 001, remained 001 after YES and reopening, and remained 001 after another change was cancelled with NO.
CTRL2 SETUP appeared and its CC5 encoder opened the NRPN editor. No crash, stall, freeze or skipped track was
logged; no USB refusals were recorded, and rollback completed. This run omitted the earlier `ui stats` diagnostic
reads; it does not establish why the earlier run reported refusals or whether MIDI output, playback, card storage
or hardware works.

A revised RAM-only probe (`0c07747c4267c7ce02a9270ef649427639622e3768af2461a86b2f7632e29a7e`) on the same
emulator and base showed `127 POLY ON`, then `127 NRPN`, then `127 POLY ON` immediately on both CTRL1 and CTRL2.
This checks the displayed choices, not MIDI output, hardware or persistence.

The RAM-only REL probe (`3ef0d2687283b276ca72b7c47a2adb834c2a570cdc50b2a6349126b9cfab68c0`) showed the larger
settings text and `14 REL` in the emulator. With the channel, slot enable and CC number set in emulator memory,
turning left produced VAL-M 63 and VAL-L 127 on its captured DIN output; turning right produced 64 and 1.
The 110-second run logged no crash, stall, freeze, skipped track or USB refusal and rolled back. A prior attempt
did not open the editor or establish MIDI output. These results do not prove physical MIDI or hardware timing.

The native-font probe (`19bc97fe7c22dcbe3a0e867d276f80da0d65bce1b4c269813dc29d76b62b85af`) showed the native
menu font, `MAX REL` and the retained numeric MAX in ABS in emulator captures. With the channel and slot set in
emulator memory, the captured REL messages remained unchanged. The 70-second run logged no crash, stall, freeze,
skipped track or USB refusal and rolled back. This predates the ABS rate limit and is not hardware evidence.

The ABS-rate trial `c0be7dbe53ab5f4a...` showed MAX 256 in the emulator. With channel, slot and CC set in
emulator memory, its captured output included the final value 256; the intermediate sweep and physical MIDI
timing were not verified. The 90-second run logged no crash, stall, freeze, skipped track or USB refusal and
rolled back. An earlier attempt accidentally set MAX to 0; it did not verify the target value.

## Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

## Performance

Not measured. Listing it needs evidence/performance.json: npm run perf:audit -- template coldfire (docs/MODULE_PERFORMANCE.md).
