# Seq Pos

Point an LFO at the sequencer itself. Seq Pos adds **SPOS** to the LFO
destinations, so an LFO, a knob or a scene chooses which step of an audio
track plays: sweep through a pattern, scrub it backwards, or hold on one step.
ColdFire only (no DSP, no effect slot). Octatrack OS 1.40C.

Version: `0.1.0-experimental` · author: [@jonathanwardle1992-beep](https://github.com/jonathanwardle1992-beep)

**Set it on an LFO:** hold **FUNC** and press **LFO**, set **PMTR** to
**SPOS**, raise **DEP**. **Set it by hand:** hold **FUNC** + **TRACK n** and
turn **LEVEL**. **Back to normal:** hold **FUNC** + **TRACK n** and press **NO**.

**Try:** a pattern with a different sample or lock on every step, then a slow
ramp LFO on SPOS for a scrub, a random wave for a shuffle, or TRIG mode HOLD
to stutter on the step where each trig lands.

**Experimental.** Audio tracks only. Not with Play Modes in the same set.
The test history is in [TESTING.md](TESTING.md).

![Seq Pos thumbnail: LFO addressing sequencer steps](presentation/thumbnail.svg)

## Overview

Stock Octatrack LFOs can modulate page and voice parameters, but not the
sequencer playhead itself. Seq Pos adds that destination:

- Each audio track has a position word **SPOS** (0–127).
- Default **address mode off**: installing the module alone does not change
  which steps play.
- When address mode is on, the tick plays
  `step = (SPOS × length) ÷ 128` instead of the stock playhead step.
- On LFO SETUP, **PMTR** gains **SPOS** (index 37). Point an LFO at it and
  use DEP / WAVE / MULT / TRIG as usual; p-locks and scenes that move DEP
  apply through stock. Targeting SPOS also arms address mode for that track.

Tempo, track speed and swing stay stock. The module does not keep a second
clock; it only remaps which step content the stock tick prepares.

## Controls

| Control | Access | Values | Default |
| --- | --- | --- | --- |
| SPOS (per track) | Hold **FUNC** + **TRACK n**, turn **LEVEL** | 0–127 | 0 (with address mode off) |
| Address off | Hold **FUNC** + **TRACK n**, press **NO** | — | stock playhead |
| LFO → SPOS | LFO SETUP → **PMTR = SPOS** | stock LFO page | — |

No effect slot and no Part knob page of its own. The live value LFOs write
is the destination halfword for that track (`sp_pos_w`); the panel edits
that word and sets enable.

## Usage

Anyone with the module can address which step plays from FUNC+TRACK+LEVEL
or by pointing an LFO at PMTR = SPOS. Default off leaves stock sequencing
unchanged. Omit the module to stop using it — there is no separate Part
store for SPOS in 0.1.0.

### Quick tutorial

1. Include Seq Pos in a configuration. Put a pattern with distinct steps on an audio track (different locks or samples per step help).
2. Hold FUNC and the track’s TRACK key, turn LEVEL. The toast reads `Tn SPOS nn` and address mode turns on; you should hear the addressed step instead of the marching playhead.
3. Hold FUNC and press LFO. Set PMTR to SPOS, raise DEP, pick a WAVE. The LFO now sweeps which step plays. Hold FUNC + TRACK and press NO (`Tn SPOS OFF`) to follow the stock playhead again.

## Compatibility and limitations

- Catalog-listed under `sdk/octabam/modules/seq-pos/` (MOP-248). Jump-colour
  under address mode remains **Unproven/waived** (mop243 — not Proven).
- OS 1.40C. Audio tracks T1–T8 only in 0.1.0; MIDI tracks and MIDI LFOs
  are not wired.
- **Conflicts with Play Modes** while the **published** standalone 0.1.1
  `.mwrm` still Detours the tick audio step remap site (`0x400a2d6a`)
  (`lagsBehind` 0.2.1). Tip Play Modes 0.2.1 drops that Detour for event
  packages (`runtime.json` / mop188); USB dual-install **Proven** (mop189);
  base owns `ev_audio_step` after MOP-102 — see
  [evidence/playmodes-runtime-mop188-2026-11-24.md](evidence/playmodes-runtime-mop188-2026-11-24.md),
  [evidence/usb-playmodes-dual-mop189-2026-11-24.md](evidence/usb-playmodes-dual-mop189-2026-11-24.md),
  [evidence/playmodes-runtime-mop183-2026-11-24.md](evidence/playmodes-runtime-mop183-2026-11-24.md),
  [evidence/playmodes-audio-step-conflict-mop92-2026-11-24.md](evidence/playmodes-audio-step-conflict-mop92-2026-11-24.md),
  [evidence/base-ev-audio-step-remapper-mop101-2026-11-24.md](evidence/base-ev-audio-step-remapper-mop101-2026-11-24.md),
  [evidence/base-ev-audio-step-impl-mop102-2026-11-24.md](evidence/base-ev-audio-step-impl-mop102-2026-11-24.md).
  Keep-safe audible protocol tip:
  [MOP-110 fixture](evidence/next-audible-fixture-mop110-2026-11-24.md)
  (queue lever #8 after MOP-100; catalog gate MOP-83). Dual-install Keep
  proof (Play Modes 40 + SPOS 50 on tip-matched remapper):
  [MOP-166](evidence/dual-install-keep-proof-mop166-2026-11-24.md) /
  [mop167](evidence/usb-dual-install-mop167-2026-11-24.md) — inventory +
  remapper **Proven**; words-move **Proven**
  ([mop184](evidence/usb-words-move-mop184-2026-11-24.md); mop169 stall
  cited).
- **PMTR index 37** (SPOS). Coordinated lock: PROB=30, RST=31, SLIC=32,
  SWING=33, TSPD=34, TLEN=35, PHAS=36; next free 38.
- **Conflicts with Trig Prob** (draft) on FUNC+TRACK+LEVEL until a shared
  panel path exists. Prefer a base-owned LFO-destination table for count/labels.
- Length defaults to 16 and may grow from the observed playhead; reading
  the exact pattern-blob length is not wired yet.
- Look-ahead, rebuild and MIDI sites described in Play Modes’
  investigation remain unwired in SPOS 0.1.x. LED/UI playhead tip-wires
  base `ev_ui_step` at `0x4009b2b0` (MOP-262: Play Modes 40 → SPOS 50 via
  machine-ports → `sp_map`; native unit unchanged; never write remapped
  step into `PLAYHEAD`). Dens digs stay parked (mop260 after mop258/259);
  LED USB peeks deferred before dens / ratchet reopen — see
  [ev_ui_step impl](evidence/base-ev-ui-step-impl-mop262-2026-11-26.md)
  and [playhead-led dig](evidence/playhead-led-firmware-dig-mop261-2026-11-26.md).
- Opening a project that somehow stored PMTR=37 without the module is
  undefined until the label/count behaviour without the module is
  measured (expected: stock clamps or draws an empty label).
- USB Keep-safe Undo audible coexist: **proven** (mop157); tip-matched
  remapper dual-install inventory+remapper: **proven** (mop167);
  words-move / chip timing / cycles measured·load·stress / owner
  qualification: **not** yet (`cycles.static=752` Partial mop178).
## Tests and measurements

See [TESTING.md](TESTING.md). `evidence/performance.json` has static/
measured **752**, load 287.8/287.8, stress **62 s REACHED** (mop178/179/181).
`tests.qualification` **placed** (mop197). Keep Accept + reboot **PASS**
(mop245/247). Jump-colour **Unproven/waived** (mop243). Catalog **PINNED**
(mop248) — [catalog-pin](evidence/catalog-pin-mop248-2026-11-25.md).
Playhead remapper audible dens = still **parked** (mop260 after
mop258/259). LED/UI tip wire mop262 (`ev_ui_step`); LED USB peeks
deferred.

## Authorship and licences

jonathanwardle1992-beep: design, ColdFire unit, documentation and
thumbnail. MIT, [LICENSE](LICENSE). Site plan cites published octabam
LFO and playmodes notes (addresses and SHA-256 guards only; no stock
bytes). No Elektron firmware or extracted tables are included.

## Screens and audio

Hardware USB LCD captures (black-and-white). The module makes no sound of
its own; address mode changes which step plays.

1. ![Octatrack LFO SETUP page with PMTR set to SPOS.](media/ot-setup-pmtr-spos.png)
   LFO SETUP with PMTR = SPOS on a tip-matched twin mid-trial (MOP-172).
2. ![Octatrack LCD toast reading T1 SPOS 127 over SRC+FLEX.](media/ot-toast-spos-nn.png)
   FUNC+track-pad+LEVEL toast `T1 SPOS 127` after tip wire (MOP-196).
3. ![Octatrack LCD toast reading T1 SPOS OFF over SRC+FLEX.](media/ot-toast-spos-off.png)
   FUNC+track-pad+NO toast `T1 SPOS OFF` (MOP-196).
