# PERL · Endrew

**Early draft, not for merge.** A timed per-track fade on AMP F for the Octatrack MKII, OS 1.40C: volume, low-pass, high-pass and combined, over 1 to 120 seconds, before FX1. Both FX slots stay free, and the fade is independent of AMP VOL, scenes and the crossfader.

**No USB package yet.** PERL changes a track's audio before FX1 on both DSP cores. The base has no writable per-track insert there (site 0 is the key bus tap, exclusive and read-only), so this draft runs only as a private static composition with its own resident pre-FX owner. The working package depends on the architecture chosen in [#2644](https://github.com/repeat98/modwerk/issues/2644).

## Playing it

1. On AMP MAIN, turn F from zero: left for OUT, right for IN. Each step is one second. Clicks less than 90 ms apart add up; after the pause, one command starts with the chosen time. More clicks on the same side move the value without restarting the ramp. To reverse, go through the centre. An accelerated turn stops at zero.
2. At zero, an OUT that is running or finished comes back from its current level using the track's IN time. An IN already running carries on. If the turn returns to the centre before the launch, the OUT is cancelled. From zero, holding F while turning recalls the separate IN and OUT times set in SETUP. A plain click opens PERL SETUP; lifting the finger sends no audio command.
3. A click on F opens the setup page from AMP MAIN or AMP SETUP; NO goes back to where you came from. A sets IN, B sets OUT, C the mode, D the cutoff, E the resonance and F the curve (LIN, EXP or S). In the graph on the left, a longer OUT stretches the slope to the right.
4. On AMP MAIN the parameter reads FADE for VOL, LP or HP for the pure filters, and PERL for VOL+LP and VOL+HP. The signed value shows time and direction. FUNC keeps the parameter visible and stock's gestures; SCENE keeps XVOL.
5. CUT has 128 steps over 20 to 20,000 Hz. RES has six steps: Q 0.5, 0.6, 0.75, 1, 1.25 and 1.5. The filter keeps its earlier normalisation. Filter settings are taken when a fade starts from dry and stay during a reversal. In the combined modes the same envelope also takes the gain to silence.

Per-step locks are a proposed base extension, not part of this draft. The host prototype is separate from the module that runs on the unit.

## State and lifetime

The envelope counts elapsed samples. State lasts for the session; nothing is written to AMP parameters, the Part or the project. The intent is to carry on through retriggers, pattern or Part changes and STOP while frames advance, and to reset when a project opens (the reset is not yet qualified). The panel updates the eight track states from the native sample counter (steps of 16). Saving defaults and other machine types are still open.

## Evidence at a glance

| Part | Status |
| --- | --- |
| VOL, LP and HP fades | Heard on the author's MKII with an earlier private image (revision `40c10d68e`, 4 Dec 2026), RAM trial, cold rollback exact. This draft's code has not been heard on a unit. |
| Combined modes, curves, SETUP page, 128 CUT steps, RES | Emulator (ot_emu) and host DSP bench only. |
| USB package, Keep/Undo, CPU price, cost at rest, worst case with four active tracks per core | Not tested: waits for the base insert above. |
| Sequenced fades on locks | Not in this draft. |

[Tests, commands and checklists](TESTING.md) · [DSP decisions and sources](PERL_RESEARCH.md) · [Provenance and licences](PERL_PROVENANCE.md)

The sprint folders (`sprint02` to `sprint10`), PERL_RESEARCH and PERL_PROVENANCE are the development record of the private prototype and are still in Italian.
