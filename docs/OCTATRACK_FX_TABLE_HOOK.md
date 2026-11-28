# Octatrack: the FX effect lists as a base table hook (design)

This is the design for making the Octatrack's FX1 and FX2 effect lists a table that effect modules join, with the base
handing out every effect id. The owner asked for it on 27 and 28 November 2026 ("the FX id lists should be easily
extendable for both FX1 and FX2", "this is a hook", and yes to a written design). Nothing here is built.

## What exists and what blocks

Most of the base side is there ([OCTATRACK_MORE_EFFECT_IDS.md](OCTATRACK_MORE_EFFECT_IDS.md); "Projects across module
changes" in [OCTATRACK_ELEKLOADER_MIGRATION.md](OCTATRACK_ELEKLOADER_MIGRATION.md)):

- The base handles 128 effect ids (`build_core.py` `FX_IDS`; on `work/base-stream-release`, `fx-ids.json` sets it in
  one place). 109 are for modules: the 13 that stock leaves below 32 (6, 7, 9, 10, 11, 14, 15, 23, 26, 27, 29, 30, 31)
  and 32 to 127.
- A package's effect id is only its preferred one. [`dsp.c`](../sdk/machines/octatrack/elekloader/dsp.c) `choose()`
  gives the handle the loaded project's map names, else the preferred id if free, else the lowest free one. A pinned
  package (its ColdFire code names its id: Tape Echo, Euclid, BBD) gets its own id or none.
- [`fxmap.c`](../sdk/machines/octatrack/elekloader/fxmap.c) keeps the map from handle to module per project, in
  battery RAM and as `#MODWERK_FX=<handle>:<module>:<layout>:<name>` lines in `project.work`. A project load that
  names a module at another handle moves it in two steps (`rebind_tick`).
- [`fxpage.c`](../sdk/machines/octatrack/elekloader/fxpage.c) lists each module's page after stock's rows, **in handle
  order**. A handle nothing serves runs dry, bytes kept, under the MISSING page. The Part validator clamps at 127.

The tools keep Midiverb I/II and the Quadraverb draft (both id 10) apart: `schema.py` takes 0x04-0x1f, the octabam
registry and ledger refuse a shared id, `module-list.mjs` and the scaffold hunt for a free one, `module-contract.ts`
takes 4-31. Those are card-image rules. The base gaps: rows move when handles do, a new module's lowest free handle is
Ring SC's 6, and code needing its own handle pins it or finds it by a shortcut (Midiverb's `mv_id`).

## 1. The table

`ot_dsp_effects` becomes the table of the FX lists. Every installed module with a DSP effect is a row, with or without
a record. It is the table the program areas and the stream channel use (record ABI 1, 32 bytes, on
`work/base-stream-release`, not yet on `base/octatrack-next`), and its rule "one record a module, read for the slots
that run its effect id" already fits a list row. No parallel mechanism is added.

| Part of a row | Where it lives |
| --- | --- |
| Chooser name | the page recipe's short and long names (`MenuEntry` abbr, fullname); the header's 15-character name for MISSING and the project's lines |
| Page | the recipe at the image's head (package flag 1), as today |
| DSP code and entry | the package's DSP section (words, relocations, `init`, `proc`, cycles, state, buffer), which the loader admits and prices |
| FX1 / FX2 | the header's `slots` (1, 2, 3); admission refuses FX1 to an effect that needs FX2's 16K-word buffer |
| Order | the contribution's `order`; 50 without a record |
| Its handle | the record's new `handle` word, written by the base |

Record ABI 2 is ABI 1 plus one word (36 bytes): `volatile uint32_t handle;`, this module's effect id now, 0 while it
holds none. The base writes it when it lists the module (install, after a rebind) and clears it first in `release()`,
before another module can take the id. A base that knows only ABI 1 reads 32 bytes and never writes it. "Requires
programs" applies only to a record with program areas. Room: the 109 handles.

A plain effect contributes nothing and is listed at order 50. A record ties a package to a base with the table ("no
module tied to the base", owner, 22 October 2026), so the builder adds one only when it is needed.

How the base fills each chooser (`fxpage.c` `rows()`, at each switch and rebind, never per tick):

1. NONE and stock's rows for that chooser (FX1 11, FX2 15).
2. Every listed module whose `slots` include the chooser, by (order, module id). The handle plays no part.
3. A closing 0. A list holds 128 rows, so 109 modules always fit.
4. `FX1_IDS`/`FX2_IDS` map each handle to its page, or to the MISSING page; `FX1_ID2POS`/`ID2POS` map it to its row,
   so the chooser opens on the track's effect.

The six list references, the 18 `lea` operands of the id tables and the validator's four `moveq #31`, the base's today
(`dsp_loader.py choosers()`), become sites `ot_dsp_effects` owns in [HOOKS.md](../sdk/machines/octatrack/HOOKS.md).

## 2. Ids assigned by the base

FX1 and FX2 share one id space (stock's DSP dispatch is one table both choosers index), so a module has one handle for
both slots. The table size (`MODWERK_FX_IDS`, 128) is the one constant; every bound follows from it.

`choose()`, with two changes:

1. Pinned: its own id or none (unchanged, until the three read `handle`).
2. The handle the loaded project's map names, if no installed module holds it.
3. The preferred id if `free_for` (unchanged); **0 now means none**.
4. The lowest free handle **from 32 up**, then the free ones below 32, which stay for the meanings saved projects give
   them.
5. None free: refused; MODULES says NO ROOM FOR IT (`RUNTIME_FULL`, as today).

`free_for` still never hands out a handle the project uses for another module. Two modules with one preferred id both
install, the second at 32 or above.

## 3. Saved projects keep their effects

A Part stores ids, so what must stay put is what a saved project's ids mean. That lives with the project, written by
the save that writes its banks, as stock keeps the sample slots the banks point into in `project.work`:

- **Where:** on the card, one `#MODWERK_FX=` line per handle the project names (stock skips `#` lines); on the unit,
  the loaded project's map in battery RAM (`0x100fe000`, 3,084 bytes, checksummed), which survives power cycles.
- **Boots and installs:** the set restore and every install ask the map first. An installed module the project does
  not use is added to it (#1720), so it keeps its handle unless a project gives that handle to another module.
- **Removal:** the entry stays. While the project uses the handle no other module takes it; its slots run dry, MISSING
  names it, the values stay, and a reinstall binds it there from `init` (edge cases 1 and 8 in
  [OCTATRACK_MODULE_EDGE_CASES.md](OCTATRACK_MODULE_EDGE_CASES.md)).
- **Another order or unit:** a project load rebinds each module to the handle its lines give.
- **Map lost:** an unreadable battery map is seeded from the legacy table; the next load from the card restores the
  lines. A `project.work` without lines (stock, a card image, a base before 11 October 2026) reads the legacy table. A
  handle used with neither stays reserved and says `MODULE MISSING` until picked again.
- **Map full:** it has an entry for each of the 128 ids. A project can name at most 109 module effects; the 110th
  install is refused.

A handle is stable per project, which is all a Part reads; between projects it may differ, at the cost of a rebind
(a few dry ticks) at a load.

**Not chosen: a map in `MODWERK0.SET`/`MODWERK1.SET`.** The set is written on Keep, projects at other times and on
other units; a set-wide map could disagree with a project's lines, which must win anyway. A base update makes the set
FOREIGN, losing it when needed, and the site writes that format too (`card-set.ts`). **Not chosen either: fixed ids
from a registry**, as the Rytm's `fx-ids.json`. A Rytm kit saves only an id; an Octatrack project carries its map, so
fixed ids would spend the 109 on modules nobody installs.

## 4. Migration

Published effect modules keep the ids they install at, and their packages are not rebuilt: Ring SC 6, Resonator 7,
LOFI2 9, Midiverb I/II 10, Vibrato 11, BBD Delay 14 (pinned), Tape Echo 15 (pinned), Mini Verb 23, Mackity 26, E-Verb
27, Euclid 29 (pinned), Air Chorus 30, TapeHead 31. Sidechain Compressor's 24 replaces stock COMPRESSOR: a stock id,
not a handle, outside the table.

The legacy table (`modwerk_fx_legacy`, from `src/engine/assets/chooser-metadata.json`, unchanged since 27 October) says
what a project without lines means by each id. It keeps the card-era meanings, including Spectrum 10, Modulation 11 and
Character 26 from Octabam card builds, and is frozen. A project saved on a base always has lines, so Midiverb,
Vibrato, Mackity and Resonator never needed entries.

`compatibility.effectId` (`octamod.module.json`) and `fx2_id` (`manifest.py`) become the **preferred id**:

- **Published effects** keep theirs, equal to their package's. The contract takes a number only from a frozen list of
  these 13 and Sidechain's 24.
- **New effects** write `null` and `fx2_id=None`; the package carries 0. The Quadraverb draft's 10 becomes null.
- **At a later release** a published effect may drop it: its projects carry lines or a legacy entry, so only fresh
  installs move, to 32 and above. A pinned module drops its pin only once its code reads `handle`.

"Is this an effect" comes from `compatibility.location` (`FX1`, `FX2`, `FX1 / FX2`), not from `effectId != null`.

## 5. Tools

No tool caps or compares ids. The one limit is the table's room, which the unit enforces at admission.

| Tool | Afterwards |
| --- | --- |
| `remix/schema.py` | `fx2_id: int \| None`; a number is a legacy id, or a stock id with `replaces` |
| `remix/registry.py`, `remix/ledger.py` | refuse only two replacements of one stock effect, and two modules on one id in one card remix |
| `module-compat.py` | the "row" route goes except for replacements; the active set's effects are counted against the 109 handles |
| `module-contract.ts` | `effectId` null or the frozen legacy id; the no-UI test reads `location` |
| `module-list.mjs` | no free-id search or 0x04-0x1f; the FX2-slot guard only for a legacy id or a replacement |
| `scaffold-module.mjs` | writes `fx2_id=None`, `effectId: null`; `NO_FX2_ID` goes |
| `module-doctor.mjs` | "no FX2 id is left" goes; refuses `--pinned` and a number outside the frozen list |
| `sdk/runtime/loader/build.py` | `dsp_section` takes `fxId` 0 or 1 to `FX_IDS` - 1; the recipes pinning its hash follow |
| `export-dsp-packages.py`, `build-module-packages.py`, `dsp-package.ts` | `fxId` null for a new effect |
| `catalog/modules.ts`, the price scripts, `test-procedure.mjs` | an effect by `location` |
| `module-set.ts`, the configurator | nothing: the unit admits each package and says NO ROOM FOR IT; diagnostics name handles through INVENTORY and MISSING, never catalogue ids |
| `runtime-catalog.ts` | unchanged: stock's packages, ids 0-31 |

**Card images stay at 32.** `build_bus.py` (a developer tool; the site no longer builds card firmware) assigns ids at
build time: in remix order, an effect takes its legacy id if no earlier one holds it, the rest take stock's free 13,
and the 14th is refused ("a card image holds at most 13 module effects"). A pinned module gets its own id or the build
fails. Card projects carry no lines, so the report prints the id table.

## 6. Risks and tests

- **Rows past 32 were never scrolled on a unit**; ids past 31 were picked by id only (S63).
- **Stock or static firmware** clamps ids above 31 to 31: dry on stock, TapeHead on a card image with it (accepted
  12 October 2026). With new modules at 32 and above, more projects meet it.
- **Tick cost:** rows are built at the switch; the program-area walk lists only records with areas.
- **Stale handles:** code reads `handle` each time. Midiverb's `mv_id` can be stale between a rebind's two steps.
- **Pinned modules** cannot move: a project giving 14, 15 or 29 to another module refuses them.

Host tests:

- `test_fxpage.c`: rows follow (order, module id) whatever the handles, per chooser; 109 rows fit; `ID2POS` stays right.
- `test_dsp.c`: one preferred id twice installs at 10 and 32; preferred 0 takes 32; ids below 32 only once 32-127 are
  full; `handle` set at the switch, cleared at release, following a rebind.
- `test_fxmap.c`: a project naming the two at 10 and 32 saves and loads both in either install order.
- Tool tests for section 5; a scaffolded effect with no id passes `module:doctor`.

Twin run on the owner's MKII (a RAM-booted development base, short runs through the unit queue):

1. **Same preferred id:** Midiverb and the Quadraverb draft (or an unpublished Mini Verb copy at 10). INVENTORY shows
   10 and 32; both rows in table order; picked on T1 (core 1) and T5 (core 0) while playing, both heard.
2. **Reopened after reinstalling in another order:** knobs set, SYNC TO CARD; both removed (MISSING names both, slots
   dry, bytes kept); installed in reverse order; PROJECT > CHANGE to the same project: `mapRead` 2, both at their saved
   handles, knobs as saved. A project giving 32 to another module, then back: the module returns to 32.
3. **Power cycles:** Keep, the owner power-cycles: same handles, same effects. With PROJ held (no restore), MISSING
   names both from the map; the next start restores them.
4. **Long list:** copies push FX2 past 32 rows; pick the last, play.
5. **Cost:** MODULE LOAD and frame figures at rest, against the base before.

## 7. Rollout

1. **Tools PR on `main`** ("Improvement: effect ids are the base's, not the tools'"): section 5, the card-build rule,
   and the guide lines that say to pick a free id (`module-guides/README.md`'s effect-lists row, pinned-ids line and
   clash message; `effects.md`; `ADD_A_MODULE.md` step 1). No base change: released bases already give packages
   handles, so the Quadraverb and other new effects can go in; until the base PR ships, their lowest free handle is 6.
2. **Base PR onto the cumulative draft** (`base/octatrack-next`, #2333), after the stream work brings `ot_dsp_effects`
   there: record ABI 2, the wider contract and room, the table's sites, row order, `choose()`'s 0 and 32-up. `events.py`
   regenerates HOOKS.md; [OCTATRACK_API.md](OCTATRACK_API.md)'s table list follows. Host tests, then the twin run; it
   ships in the owner's next base. `fxmap.c`, `modset.c`, the validator and the 128-id tables stay.
3. **Module releases, each with its author's OK,** once that base is their minimum: Tape Echo and Euclid (repeat98)
   and BBD Delay (JamCones) read `handle` and drop the pin; Midiverb replaces `mv_id`.

What an author changes: for a **new effect**, nothing about ids. A record only for `order` or `handle`; code acting on
its own slots compares the slot's id with `handle` (0: none), never a constant. For a **published effect**, nothing.

## Open questions for the owner

1. **Handles per project** as built, rather than a unit-wide map in the set file (section 3)?
2. **Row order:** (order, module id) as every table, which looks arbitrary to a musician, or alphabetical by chooser
   name with order still placing groups? Alphabetical is recommended.
3. **BBD Delay's pin:** ask JamCones now, or at BBD's next release?
