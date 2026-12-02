# Module guides

How to write a module that behaves like part of the instrument and fits every Modwerk workflow. Read this page, then the guide for your module's category, before you write code.

## Choose the category

A module's category is the `category` field of its manifest (`octamod.module.json`, or `modwerk.module.json` on Digitakt and Digitone). It selects the development guide.

In the library, categories describe the instrument function a musician wants to change. Performance covers scenes, macros, crossfaders, mutes and solos. System includes kit and Part management. Sequencing covers notes and patterns, and Modulation covers control sources such as LFOs. Types name a more specific job, such as drum synthesis or chorus, across instruments. `src/catalog/library-classification.ts` maps published families to these browse labels and uses machine-qualified entries when a family has several meanings.

**First, is it a module at all?** A module is something a musician adds to a set for what it does. A change that only makes the instrument faster or fixes the stock OS or the base, with nothing new to play, pick or set, is base work: it goes on the [machine's cumulative draft](../DEVELOPER_WORKFLOW.md#change-a-base) and reaches every player with the next base. A load warning that comes with it is the base's too, since every set needs it (owner, 21 November 2026).

**Choose it by where the module acts, not by the menu you would like to switch it on from.** An FX processes the audio its slot receives. A module that makes or replaces a track's sound (reads the sample itself, renders voices on the ColdFire) is a machine. A module that makes or changes notes is a MIDI generator or MIDI effect. A module in the wrong category is sent back, so when it is unclear, ask the owner in an issue before you write code.

| Category | Guide | Choose it when the module | For example |
| --- | --- | --- | --- |
| `effects` | [effects.md](effects.md) | processes the audio its FX1 or FX2 slot receives, on the DSP | Mini Verb, Tape Echo, Euclid, Sidechain Compressor |
| `machines` | [machines.md](machines.md) | makes or replaces a track's sound (a track machine, in `ot_machines`), or changes the sequencer project-wide | Analog BD, POLY8, Scale Quantizer |
| `playback` | [playback.md](playback.md) | changes how a stock machine plays its sample: pitch, rate, timestretch, preview | Repitch, Preview Vol |
| `scenes` | [scenes.md](scenes.md) | changes scenes, the crossfader or per-track state recall | Apply Scene |
| `midi-usb` | [midi-usb.md](midi-usb.md) | makes, changes or maps MIDI (generators in `ot_midi_generators`, MIDI effects), or USB | CC Map, USB Audio |
| `system` | [system.md](system.md) | changes project and system menus and settings | Mute Modes, Output Matrix |
| `standalone` | [standalone.md](standalone.md) | replaces the whole OS | none yet |
| any | [sequencing.md](sequencing.md) | also acts in time: follow the instrument's transport, tempo, track speed, scale, length and swing | Euclid, Repitch |

## The workflow, in order

1. On the Octatrack, refuse a design that is heavy on the ColdFire and plan the light one ([Keep the ColdFire cheap](#keep-the-coldfire-cheap)) before any code. Read the category guide, then [octabam's trap list](../../sdk/octabam/AGENTS.md) and its later [register](../../sdk/octabam/docs/TRAPS.md) before any DSP or ColdFire code.
2. Follow [Add or port a module](../ADD_A_MODULE.md) for the folder, the manifest, the packages and the comparison with native octabam.
3. Walk the guide's checklists: **Behave like the instrument** and **Integrate**, and for an effect **Sound quality** (aliasing, clipping, DC, idle behaviour). Tick an item only when you did it.
4. Measure the [performance](#performance) and write `evidence/performance.json`: worst-case cycles, a benchmark against stock and a stress run. `npm run perf:audit -- check <that file>` must pass.
5. Run `npm run module:doctor -- <id>` until every line is green. It reads the repository and the agent board (no firmware runs) and names the fix for each red line: octabam's DSP source gates, a missing performance record, an effect rendering on the ColdFire, someone else's claim.
6. Run `npm run check`.
7. If you learned something the next developer needs and no guide says, write it into the guide that fits, as its own docs-only pull request ([Share what you learn](../DEVELOPER_WORKFLOW.md#share-what-you-learn)).

## Rules for every module

**Integrate with what exists.** A module is built by the shared builder beside other modules, listed from `sdk/catalog.json`, packaged for the Modwerk base and released by the same pipeline as every other. Do not write module-specific builder, library or CI code. If your module has a shape no earlier module had, send the shared change for owner review. Base work goes directly into the [machine’s cumulative draft](../DEVELOPER_WORKFLOW.md#change-a-base).

- *Install beside others.* `npm run modules:compat` checks your module's declarations against every other module and the base, and the unit admits each package when a set is synced.
- *Declare conflicts; never hope.* Put what you cannot share in `compatibility.conflicts` and in the resource claims (FX2 ids, caves, hook sites, DSP data ranges). The ledger refuses collisions by name. A declared conflict never makes an overlap with another module acceptable: the [cross-compatibility gate](#cross-compatibility) refuses it anyway. Analog BD admits only its reviewed DSP companions (`analogBdCompanions`), subject to actual placement; an effect that builds beside the stock FX2 effects is named in `FITS_BESIDE_STOCK_FX2` (`src/catalog/selection-conflicts.ts`). The library reads the same conflicts to flag a module on its card, and offer a swap, before anyone adds it (`src/catalog/add-blocks.ts`), so a declared conflict needs no extra interface work.
- *Leave your declared bytes as installed.* The base checks every byte a poke or a symbol ref wrote before it installs, replaces or removes a module; a byte changed at run time (text written into a poked string) makes it refuse every later change as busy until a power cycle. Keep what changes in your own memory and point the stock reference at it with a `SymbolRef`. Before you poke a stock string, check that no other reference points inside it: compilers share string tails, and a poked `"... %d"` emptied every number drawn with the shared `"%d"` (Songbook, 23 November 2026).
- *Appear everywhere from the manifest.* The `sdk/catalog.json` entry (`id`, `version`, `addedAt`) puts the module in the library, the configurator and its module page. Add `presentation/thumbnail.svg` (320×192) or hand-drawn art in `ModulePreview.tsx`, and `resources.impact`.
- *Survive saved work.* Every update loads and plays what an earlier version saved. A change that cannot ships as a new module ([updates keep saved work](#updates-keep-saved-work)).
- *Read a project's own file once it is the project in use.* Loading another project (PROJECT > CHANGE), stock's project directory still names the last project at `ev_banks_load` and at `ev_banks_loaded`; the new name is only in the load job's record until the load is over. Read the file once the project name in use is the new one, or in a card job of your own after the load (Songbook, 24 November 2026).
- *Use the same documentation contract.* README sections, a tutorial of at least three steps, TESTING.md, real black-and-white screenshots. See [MODULE_QUALIFICATION.md](../MODULE_QUALIFICATION.md).
- *Ship by the same CI.* Every PR gets the quick check. Only code changes get the Docker compile, the Windows check and a version bump; documentation and media edits need none.

**Octatrack USB is part of the module.** Follow [the base and USB lifecycle requirements](../ADD_A_MODULE.md#octatrack-base-and-usb-lifecycle): plan and prove common companion ownership on both cores, browser/runtime packages, install/self-test/Keep/Undo, removal/missing fallbacks and persistence. Native builds and isolated packages alone do not finish integration. A beta-set selection must have a working USB path; unavoidable limits need explicit owner review. Pending loader/ABI adapters remain staging and keep their real hardware qualification gaps.

**Sequence with what exists.** A module that acts in time uses the instrument's own transport, tempo, track speed, track scale and length, and swing, as Euclid does. It never keeps a second clock. See [sequencing.md](sequencing.md).

**Leave stock flows alone, and fit every flow.** A module is a guest in the instrument's own workflows. By default, with it installed every stock flow a musician already uses behaves exactly as it did without it: the menus and pages it does not own, button combinations and their shortcuts, the chooser and its order, saving, loading and copying projects, Parts and patterns, scenes, recording and sampling, MIDI in and out, USB, and the instrument's timing and audio. Its own controls appear where a musician would look for them, in the stock style, reachable with the stock gestures, and do nothing until used. A list, browser or menu it opens behaves like the stock ones: it opens with the cursor on the current choice, YES on the final choice applies it and returns to the page the flow started from in one press, NO goes back one level and changes nothing, and an error shows on the row or page the musician is looking at. Ask for confirmation only where stock asks for the same kind of action, such as overwriting or deleting. Where it must take something over (a MIDI message, a menu row, a hook site), the README names exactly what, and everything else passes through untouched.

A **minor change to a stock flow** is allowed when the module cannot do its job without it or the change is a clear improvement, and when it is well thought out and documented. For every such change the README has an entry that says: what changes and for whom; why it is needed and what was considered instead (an own page, a new gesture); what a musician sees and does differently; that it applies only while the module is enabled, or how to turn it off; and which neighbouring flows you checked for side effects. A change that is not listed is a defect. A change that moves a stock gesture, makes a stock page behave differently by default, can lose or alter saved work or timing, or that a musician cannot opt out of is not minor: agree it with the owner before you build it, and expect a no. The owner approves each listed change when reviewing the pull request. **Verify** by running the stock flows with and without the module, on the emulator or a unit, and record the flows you compared and every change you made in TESTING.md; a flow you did not run is "not tested".

**Behave like the stock instrument.** A musician should not be able to tell your module from a built-in feature by how it handles the surrounding workflow: defaults are safe, every control has a one-line description, values stay inside their counts, parameters can be locked and modulated, a project saves and reloads, and switching Parts or patterns does not leave state behind.

**Say what you verified, and only that.** Octabam's proof levels are `CHECK` (builds and boots under the port), `RENDER` (heard or measured locally, never flashed), `PORT` (a gate under the ColdFire port pins its behaviour) and `HARDWARE` (ran on a unit). Do not claim a level you did not reach. Items marked **Verify** in the guides have no recorded gate in this repository: test them on the emulator or a unit, record the method and result in TESTING.md, or write "not tested". Never write a hardware behaviour you did not observe or find documented.

**Use the tools that exist.**

| Need | Tool |
| --- | --- |
| Build a test project: tracks, machines, FX, knobs by name, trigs, parameter locks on every page, with `clear` | `sdk/octabam/tools/hw/ot_spec.py` (`apply`, `report`, `diff`) |
| Count and strip parameter locks | `sdk/octabam/tools/hw/ot_bank.py` (`report`, `strip --pages fx1,fx2`) |
| Rewrite stored defaults after a layout change | `sdk/octabam/tools/hw/ot_project.py stamp-defaults <project> <remix>` |
| Eight Flex tracks, three active LFOs per track, 15 locked slots per step | `sdk/octabam/tools/harness/stress_project.py` |
| A real project on the built image under the ColdFire port | `sdk/octabam/tools/verify/verify_set.py` |
| Drive any knob of a DSP module offline | `sdk/octabam/tools/harness/send_probe.py --set NAME=VALUE` |
| Zipper noise on every continuous knob while it moves | `sdk/octabam/tools/verify/verify_knob_clicks.py` |
| Worst-case cycles, a benchmark against stock and a stress run | `npm run perf:audit` ([Performance](#performance)); `module:doctor` enforces it for new modules |
| Aliasing, clipping, DC and idle behaviour of an effect, from renders you make with the harness | `npm run fx:audit` ([effects.md](effects.md#sound-quality)); not a CI gate |
| Mode words, chooser tables, hidden engines, stock ids | `verify_labels.py`, `verify_menu.py`, `verify_hidden.py`, `verify_replaces.py` |
| Screenshots of the real LCD | `scripts/capture-module-ui.py` ([guide](../MODULE_UI_CAPTURES.md)) |

Most of these need a native toolchain and your own original OS 1.40C kept outside the repository ([SDK README](../../sdk/README.md#octatrack-native-development)). Say in TESTING.md which you ran.

## Updates keep saved work

A module id has one live version. The next build or sync gives every player the latest version, and their saved projects, Parts and sets then run on it; a saved set records the version it was made with but never holds it back. So an update must leave what players made sounding and working as it did.

**Fine in an update:**

- Bug fixes, including ones that change the sound to what the module was meant to do (clipping, aliasing, a dead knob). The release notes name each one.
- Lower CPU or memory use with the same sound.
- New controls after the existing ones, and new modes, pages or options that change nothing until a player picks them.
- A new default for fresh instances, and clearer descriptions.

**Breaking, so it ships as a new module:**

- Removing, renaming, moving or replacing a control, or changing what its values mean: its range (`count`), its value labels, its scale or curve.
- A clearly different sound at the same settings: another algorithm, voicing, filter, saturation or gain staging.
- Changing what the module's saved data means.

Ask yourself: would someone who loads a project they saved last month hear a difference they did not choose, or have to set something again? Then it is breaking. Reading old values and mapping them so old projects play the same keeps it an update; say how in TESTING.md.

**Ship a breaking change as a new module** with its own id and name, through a first release ([ADD_A_MODULE.md](../ADD_A_MODULE.md)). The published module stays as it is and keeps getting fixes; its README and release notes point players to the new one. The new module starts without the old one's followers and downloads, which is the price of not changing anyone's music under them. If the two cannot run side by side, the new one names the old in `compatibility.conflicts`. The owner decides if and when the old one retires. A module only days old, or a control that never worked, can be an exception: ask the owner in the pull request.

**What the gate checks.** Automatic publication of an author update compares the manifest's `controls` with the published version. On the Octatrack each control keeps its place in the list (projects store knob values by place), its name, `count` and `labels`; on other machines each named control stays, with the same `count` and `labels`. Anything else goes to owner review. No program hears the sound, so the release checkbox has you vouch that projects saved with the published version keep their controls and sound, apart from the fixes the release notes name.

## Cross-compatibility

**No module depends on another, on any machine.** Every module builds, installs and works when it is the only module chosen, on the stock OS, the base and the shared SDK. It never calls, extends or hooks another module's code, engine, rows, tables or files, and it declares no `requires`. No "needs X" selection rule, and no module pull request stacked on another's. When two modules need the same code, ship both features as one module or add the shared hook first. Base hooks go directly into the machine’s cumulative draft. Shared SDK changes outside a machine’s base have their own owner-reviewed pull request. Review refuses a module that depends on another, and no exception entry covers it.

**A module owns what it saves.** Its state goes only into records it owns: the core's mod storage where the machine has one; on the Octatrack, `#` lines in `project.work` or a file of its own in the project folder. Bytes inside a stock Part, pattern or bank record only with a test that fills every stock feature stored nearby (one-shot trigs, trig conditions, micro timing, locks, copy, paste and clear) and shows that stock leaves those bytes alone and the module's bytes leave those features intact: stock bits that look spare can be a live field. Never into bytes another module saves, even one in `compatibility.conflicts`: projects move between builds, and the other module reads them as its own (#980). On the Octatrack, battery RAM a module keeps for itself is listed in [battery-ram.json](../../sdk/machines/octatrack/battery-ram.json), and `npm run check` refuses an address outside its owner's range.

Every Octatrack module must install beside every other active module and the Modwerk base. `npm run modules:compat` checks this on every pull request, as part of `npm run check` and `npm run module:doctor`, so registered authors' automatic updates pass it too. It runs every module's Python manifest to load its declarations, then compares them: your manifest's detours, hooks, pokes, references, caves, grown tables, kept bytes and stock copies, the port recipes, the committed base package and octabam's DSP resource rules. It needs no firmware and runs in under a second. It checks every pair and the whole set.

- **One owner per byte.** No two modules, and no module and the base, may patch overlapping stock bytes or relocate the same stock table (Elekloader's rule 5).
- **Share behaviour through hooks.** When two modules need to act at the same stock site, the base owns that site as a [hook](#hooks), and each module subscribes to it or contributes to its table. Never patch a site the base owns (Elekloader's rule 4).
- **Copy stock bytes only from bytes nobody patches.** A copy taken from bytes that another module or the base patches depends on install order. Take the identical bytes from an unpatched location instead. For example, a Tape Echo runtime port copied 13 bytes from 0x4000230e, under the machine group's Part-validator hook at 0x40002318; its fix takes the same instruction bytes from 0x4003886a.
- **An effect ID is only preferred.** The base gives each effect its own at install, so two modules may prefer one. Only a pinned ID (its ColdFire code names it: Tape Echo, Euclid, BBD) and the stock ID a replacement takes are exclusive.

The only exceptions are the reviewed entries in `sdk/machines/octatrack/compatibility.json`. Each names both modules, the exact addresses and a reason:

- `group-owned`: one module's reviewed composition owns every listed site. None today: the machine modules are independent packages that share the chooser, the SEQUENCER page and the chromatic keyboard through the base's tables and take hooks.
- `pending-migration`: two modules still patch the site of a planned hook and may do so only `until` both subscribe. None today: Repitch, POLY8 and Mute Modes subscribe ([replaces](#hooks)).

An entry fails once a named module is no longer active or nothing meets at a listed site, so the file stays exact. A new entry needs owner review, and is the last resort: propose a hook instead. The base's own exceptions are `BASE_OWNS` in `sdk/machines/octatrack/elekloader/build_core.py`.

The gate does not prove runtime behaviour, DSP placement, cycles or hardware compatibility. The qualification steps on a unit cover those.

### Choose how a module hooks in

A module reaches the musician and the instrument through an entry point: a key gesture, a page, a menu row, a stock site. The first module to use one decides how every later module fits beside it, so choose it with the next one in mind, on every machine.

1. **Look at what exists first.** List what the base or core already offers on this machine: its hooks ([HOOKS.md](../../sdk/machines/octatrack/HOOKS.md) on the Octatrack, the core hooks in the machine's SDK guide elsewhere), newer upstream core releases not yet pinned, and how the modules already there place their pages and controls. Use what fits.
2. **Decide it with the developer.** Before you build, set out where a musician would look for the controls, how they get there with stock gestures, and what happens when a second and a third module want the same key, page or site. Bring the options with their trade-offs and let the developer choose, and the owner for a new machine. A gesture only one module can hold, such as a second press on a stock page key, leaves no room for the next one. On a machine just being unlocked the first modules set the pattern every later one copies.
3. **Add a base or core hook only when many modules will use it.** A hook is code every unit carries, an ABI that is never renumbered, and an owner-reviewed base release. It pays off for an entry point or site many modules will share, such as a list of pages behind a stock key. When only your module needs a site, patch it in the module and declare it (`compatibility.uiClaims` on the Octatrack, `platform.claims` on the elemod machines); the module that needs it second proposes a shared hook ([Octatrack](#propose-a-hook), [elemod](#propose-a-hook-on-the-digitakt-digitone-or-digitakt-ii)).

### UI claims

Build your module to work with everything else: that is the default. Two modules must not take the same key gesture or the same stock screen, because the musician would get whichever one runs first. Declare what yours takes in `compatibility.uiClaims` in `octamod.module.json`, and the gate compares it with every active module:

- `key:HELD+PRESSED`: the keys held, in any order, then the key pressed or the encoder turned, for example `key:UP+TEMPO` or `key:CUE+LEVEL`. Add `@PAGE` when it only works on one page (`key:FUNC+LEFT@CHROMATIC`); without it, the gesture counts on every page. `TRACK` and `TRIG` stand for any track or trig key, `A`-`F` and `LEVEL` for turning an encoder, `PUSHA`-`PUSHF` for pressing one (`key:TRIG+PUSHD`: a trig held, knob D pressed). The contract lists every name.
- `screen:NAME`: a stock window or page your module draws over or replaces, for example `screen:TEMPO`.
- `[]` when it takes neither. What it adds through the base's FX list, machine list or menu rows is not a claim: the base shares those.

New modules must declare it (`module:doctor` checks). If the clash with another module is deliberate, add that module to your `compatibility.conflicts`. The gate then accepts it, and the configurator never lets anyone choose both together.

### Hooks

Shared behaviour on the Octatrack follows Elekloader's hook bus ([ADAPTING.md](https://github.com/irpina/elekloader/blob/main/docs/ADAPTING.md), "Do not patch the shared sites: subscribe"). The Modwerk base owns every stock site that more than one module needs and shares it as a hook of one of four kinds. The registry is `sdk/machines/octatrack/events.json`. `sdk/machines/octatrack/HOOKS.md` lists every hook with its prototype or record, what a result means, its order rule and where it runs. C modules include `sdk/machines/octatrack/include/modwerk_events.h`. The next base build renames these files and `runtime.json`'s `event` key.

| Kind | What the base does | What your `runtime.json` declares | Example |
| --- | --- | --- | --- |
| Call hook | Runs every handler at its stock site, lowest `order` first, then stock. A handler's result passes, takes or drops the call, as the hook's contract says. | `subscribe`: `event`, `fn` (a C function) and `order` | `ev_play_increment`: Repitch changes a track's playback increment |
| Raised hook | Has no stock site. A module asks it, and the base runs every handler and returns their answers OR'd. | To ask it: `raise`, and a zero word `raise_<hook>` in initialized data, which the loader points at the base's entry at install. To answer it: `subscribe`, as for a call hook | `ev_mute_keep`: Mute Modes asks which tracks another module still reads while they are muted |
| Take hook | Gives its site to one subscriber: the first record, in `order`, whose `claims` is 0 or accepts the call. Its `entry` runs with every register as at the site, replays the stock instructions and returns to stock itself. | `subscribe`, with `fn` naming a `struct modwerk_take` {claims, entry} | `ev_octave_key`: POLY8, FM Synth and Scale Quantizer each claim their own tracks |
| Table | Has no site. Modules contribute fixed-size records, and base code reads them in `order`. | `contribute`: `to`, `data` (the record's symbol) and `order` | `ot_machines`: each track machine's chooser row, page and renderer; `ot_midi_generators`: each MIDI generator's list row and pages; `ot_lfo_pmtr_dest`: audio LFO SETUP destinations past stock 0–29 ([OCTATRACK_LFO_PMTR_EXTENSION.md](../OCTATRACK_LFO_PMTR_EXTENSION.md)) |

A `runtime.json` needs `schema` and at least one subscription or contribution. The other keys are optional:

```json
{
  "schema": 1,
  "subscribe": [{ "event": "ev_play_increment", "fn": "mymod_rate", "order": 50 }],
  "contribute": [{ "to": "ot_machines", "data": "mymod_machine", "order": 40 }],
  "raise": ["ev_mute_keep"]
}
```

- **Order.** 0-254; equal orders run in module-id order. 255 marks a raise and is never an order. Each entry gives its bands, for example 10-29 for a machine that claims its own tracks.
- **Replaces.** `replaces` names what your native octabam build patches at that site instead: a detour's symbol, or for a take hook or a table a list of detour symbols and `0x` addresses of pokes and references. The runtime package leaves it out, and the gate stops counting it.
- **Room.** Each take hook and table holds a fixed number of subscribers, its `room` in [`events.json`](../../sdk/machines/octatrack/events.json) (8 unless the entry gives another). The loader refuses a package past it, and `modules:compat` refuses more active modules on one than its room, counting each module once as the loader does. It also lists the ones that are full: a module that needs a full one proposes more room first. Before anything is sent, the site also refuses a raise on anything but a raised hook and a take or table record that runs past the package's image.
- **Context.** Handlers run where the entry says: short, with no firmware call that can block. Call-hook handlers use the C convention and keep every register but d0-d1/a0-a1.
- **Base.** A subscriber needs a base built with site hooks (loader capability 128). Before it sends anything, the site asks for a base update when the connected base can't take the package.
- **Hook indices are an ABI.** Released packages carry them. Add new hooks at the end of the registry, and never renumber a released one.

Machine modules whose native source predates these hooks declare the same subscriptions and contributions in `sdk/machines/octatrack/module-adapters/machine-ports.json` instead of a `runtime.json`.

### Propose a hook

Propose a hook, or a table, when the gate says two module hooks meet, when you need a site that another module or the base already patches, or when many modules will need it. A site only your module uses needs no shared hook ([choose how a module hooks in](#choose-how-a-module-hooks-in)):

1. On the Octatrack’s cumulative base branch, add one entry at the end of `sdk/machines/octatrack/events.json`, then regenerate its outputs with `python3 -B sdk/machines/octatrack/events.py --write`. A hook needs its name (`ev_` and what happens), its kind, its stock site (address, length in whole instructions and a SHA-256 guard), or none for a raised hook, when it runs, its C prototype and its order rule. A table needs an `ot_` name, its record size and C declaration, its room and the sites its reader owns. Addresses, lengths and hashes only: no stock bytes. A [take hook](../../sdk/machines/octatrack/elekloader/README.md#take-hooks) needs a stock tail, not a prototype. CI has no firmware: rebuild the base with your OS. `pr:ready` claims its index on the [agent board](../AGENT_BOARD.md). A new hook needs a user that subscribes, raises or contributes (a module, draft, adapter or test), or a line in `sdk/machines/octatrack/unused-hooks.json` saying why it waits; `sdk/tests/test_hook_coverage.py` fails otherwise, and on a line whose hook has found its user.
2. Say which modules patch that site today. Until they subscribe, list each such pair in `compatibility.json` as `pending-migration`, with the hook and `until`.
3. The owner reviews the entry. Every later module subscribes or contributes instead of patching.

### Propose a hook on the Digitakt, Digitone or Digitakt II

On the elemod machines (also the Rytm and the Analog Four) the core owns the shared sites. Its contract is `sdk/<machine>/core/interface.json` (`core-profile/interface.json` on the Digitakt II, Rytm and Analog Four), and `modules:check` refuses a mod that uses anything else. So when several mods will need a stock site the core does not expose (an LFO or voice path, the render, an OS page), the mod does not patch it: propose the hook, and the mod ships once the machine's base carries it. A site only this mod needs, it patches and claims ([choose how a module hooks in](#choose-how-a-module-hooks-in)).

1. Add the proposal to the machine’s cumulative base draft before the module. For each hook: its name (`ev_` and what happens), the stock site (OS release, address, length in whole instructions and a SHA-256 guard; addresses, lengths and hashes only, no stock bytes), when it runs and in which context (UI tick, key, sequencer, render), its C prototype, what a nonzero result means and its order rule. For shared state: a named table with its record size, room and reader. Hook indices are an ABI: a released one is never renumbered; `pr:ready` claims new ones on the [agent board](../AGENT_BOARD.md).
2. Say which mods patch that site or hold that state privately today, and what each would subscribe to instead. On the Digitakt mk1 the SRC machines share the SRC page, render and LFO destination sites, so a proposal there covers them together.
3. The owner reviews it. The hook goes into the machine's Modwerk core or base in this repository, started from the pinned core's source while the base does not exist yet; Modwerk does not wait for an upstream core release (owner, 28 October and 18 November 2026; [recipe](../MACHINE_RECIPE.md)). The module pull request follows, subscribing in `build.json`, and it builds and runs on its own: a mod that shares another mod's state or code is refused ([no module depends on another](#cross-compatibility)).

### Flag every incompatibility

Build your module to work beside everything else. Machine lists, effect lists and menu rows belong to the base, so modules that add to them never collide. Where your module truly cannot run beside another, that is allowed, but say exactly which: add the other module's id to `compatibility.conflicts` in `octamod.module.json`. The configurator then never offers both together.

Collisions are caught automatically, so nothing ships incompatible without its author deciding:

- **USB sets.** `npm run modules:compat` still refuses every byte collision, flagged or not: beta sets install whatever is chosen, so subscribe to a hook or [propose one](#propose-a-hook).
- **Digitakt and Digitone.** `npm run modules:check` refuses two mods that patch overlapping bytes on a release both support unless one names the other in `compatibility.conflicts`. The website already refused those pairs; the flag makes the author's decision explicit.
- **Who flags.** The module whose change makes the pair collide flags it in its own manifest: the newer module, or the one being updated, and it fixes the collision instead when that is no big refactor. Nobody edits another author's module to add a flag. A flag names an existing module id of the same machine; the check refuses any other. Changing only `compatibility.conflicts` needs no new module version, but still runs every check and needs a marked note in the module's changelog.
- **Folding one module into another.** The absorbing module flags the absorbed one while both are listed, since they patch the same sites. On the elemod machines that flag is built into its package, so retiring the absorbed module later needs a new version only to drop it: retire it in the same pull request as the fold (Improved SMPL 0.6.0 and 0.6.1, #1649 and #1650; Improved Modulation 0.5.0, #2205). List the retired id in `RETIRED_DIGI_MODULE_IDS` (`src/devices/retired-digi-modules.ts`) in the same change, so saved sets that name it still open; other modules' conflict lists may keep naming it, since their packages carry the flag. Handlers subscribed at the same order run by module id, then by their place in `build.json`: put the absorbed module's subscriptions first if its id sorted first, so its handlers keep running in the order they did.
- **What no gate sees.** A flag can also name a limit the ledger cannot see, such as DSP placement or behaviour. Say why in the README's Compatibility section. `npm run module:doctor -- <id>` lists the collisions the ledger finds, so a flag that no longer applies can go at the next version.

### Shared sites still to build

The more of these the base owns, the more modules combine. Propose each hook on the [machine’s cumulative base draft](../DEVELOPER_WORKFLOW.md#change-a-base) before a module uses it.

| Site | Today |
| --- | --- |
| Track machine list (SRC SETUP) | Base table `ot_machines`; on the card, POLY8's shared machine list |
| Effect lists (FX1, FX2) | USB: the base has 128 effect ids, 109 of them for modules, and gives each installed effect module its own, whatever it prefers ([wider ids](../OCTATRACK_MORE_EFFECT_IDS.md)); card: stock's 32, 13 of them for modules, one module an id |
| SEQUENCER rows | Base table `ot_sequencer_rows` |
| Part Edit window (FUNC+PART) rows | Base table `ot_part_menu`: a parent row and its actions, in two columns |
| MIDI generators on a MIDI track (MIDI NOTE SETUP's list, the ARP page) | Base table `ot_midi_generators`; on the card, VECTOR's own registry ([midi-usb.md](midi-usb.md#midi-generators-and-midi-effects)) |
| Audio LFO SETUP destinations past stock 0–29 | Base table `ot_lfo_pmtr_dest` ([OCTATRACK_LFO_PMTR_EXTENSION.md](../OCTATRACK_LFO_PMTR_EXTENSION.md)) |
| MIDI effects on a MIDI track's notes | Pitch: take hook `ev_midi_note_key`. Velocity, timing, added notes: not built |
| Stock DSP effects a module hooks (Sidechain Compressor, Output Matrix) | Not built: DSP-side taps, one owner per stock site |
| Module settings | Base table `ot_settings`: a choice for the whole instrument, kept through a power cycle (PROJ > MODWERK > SETTINGS). A store for other per-module state: not built |

### Read the gate's message

Each problem is one line naming the modules, the byte ranges and what each one patches, followed by a `fix:` line with the route and a link to this section. `npm run modules:compat -- <id>` lists only what involves your module.

| The message says | Do this |
| --- | --- |
| `X patches A..B (…), which is the hook ev_N` | Subscribe to `ev_N` instead of patching |
| `X (detour …) and Y (detour …) both claim A` | Two module hooks meet: [propose a hook](#propose-a-hook) |
| `X (poke …) and Y (…) both claim A` | One owner per byte: patch other bytes, or propose a hook |
| `X copies stock bytes A..B (…), but Y patches C..D` | Copy the identical bytes from an unpatched location |
| `X (table …)` meets another claim | The table already has an owner: propose a hook or a shared table |
| `X (cave …)` or `linked unit` meets another claim | Pick free space, or let the build place the unit |
| `fx2 id: X and Y both claim 0x…` | Only a pinned ID or two replacements of one stock effect: prefer another ID |
| `core-private Y`, `DSP data range`, `FX2 instance buffers` | Claim free words, or request a base-owned region |
| `relation …` | Correct `compatibility.json`; every entry needs owner review |
| `X (key:…) and Y (key:…) take the same key gesture` (or screen) | Change one so both work, or list the other module in `compatibility.conflicts` ([UI claims](#ui-claims)) |

## Performance

A module that is slow, or that only works when it is the only thing running, takes the room of every other module and of the stock instrument. So every new module carries `evidence/performance.json`: worst-case cycles, a benchmark against the closest stock effect and a stress run, which `npm run perf:audit` judges and `module:doctor` requires. A new FX aims for the cost of stock SPRING REV at its worst settings. Every Octatrack module also names its CPU price (`resources.cpuPrice`), measured on a unit; a machine's is its descriptor's `reserved[0]` too, and `modules:check` refuses a module without one. Read [MODULE_PERFORMANCE.md](../MODULE_PERFORMANCE.md) before you measure.

### Keep the ColdFire cheap

**Do not build a module that is heavy on the ColdFire.** Stock already runs it at 40 to 75 % of its meter. A heavy module gets refused on the patterns players actually use, or makes every knob sluggish, and no optimisation pass later rescues a design that put its work in the wrong place. So the agent checks the idea before any code. Where it is heavy, it refuses it the way it refuses a guidelines break: it says why and offers a light version instead.

Heavy, and refused at the plan:

- **Audio work on the ColdFire:** synthesis, filtering or any per-sample processing. It belongs on the DSP. An effect never renders on the ColdFire (`module:doctor` refuses it); a new machine makes its sound with a DSP voice wherever it can.
- **Work every frame or every tick that could run less often:** polling, scanning, recomputing what has not changed.
- **A ColdFire render dearer than a stock track:** one stock FLEX track takes about 7 % of a frame. Grain (33 % for its first instance) and POLY8 (51 %) cannot be admitted beside a medium pattern and shipped only on an owner waiver. A new module is not designed like them.

The light places, which the plan uses instead:

1. **A key press or an edit.** A save, a slice, a lock or a rewrite applied when the player acts runs once, on the UI task ([`template key`](../MODULE_PERFORMANCE.md#measure-a-module)).
2. **The DSP,** within its own budget ([SPRING REV](../MODULE_PERFORMANCE.md#measure-a-module)).
3. **Once a step or a trig,** for a sequencer, a MIDI generator or a scene.
4. **A small, bounded ColdFire render** at most a stock track's cost, its voices capped, dropping its dearest work when the frame runs short.

The plan the developer agrees to says, for each piece of work, which of these it uses. An idea that only works heavy is not started: the agent says so and offers the light take (a DSP voice, fewer voices, the work moved to a key press).

While you build:

- **Nothing in use, nothing spent.** Answer `ev_in_use` and mark your frame detours `"rests"` ([HOOKS.md](../../sdk/machines/octatrack/HOOKS.md)). Other hooks, a tick hook among them, are not rested by that: do their work only when something changed, never a scan, checksum or derivation on every tick.
- **Module code runs uncached.** A loop over a pattern record or a 64-step table costs many times what it would in the base. On a knob turn, write only the bytes that change, in place, and never call a stock routine that rescans every track.
- **Bound the render.** Time it with DTCN3 and cap the work as POLY8's voice governor does ([machines](machines.md)). Take a write lease only where a call writes, at most once a frame.
- **Measure the first prototype, not only the release.** As soon as a draft runs on the unit, `npm run device:price -- <draft .mwrm>` (a machine or an effect: add `--curve T1,T3,T6,T7`) shows its cost at rest and in use, and the curve shows whether it is admitted on the medium pattern. A prototype heavier than the plan changes its design now. A release must stay at or under 0.2 points of the frame interrupt at rest (unless it rests) and 2 points of the CPU meter. Past either, or past its curve, `modules:check` refuses it ([performance](../MODULE_PERFORMANCE.md#measure-a-module)). The emulator measures no load: only a unit shows this.

## Digitakt and Digitone

Mods there are linked by one core per machine and built by elekloader's builder in the browser, so there is no native octabam comparison. Start from [the Digitakt guide](../../sdk/machines/digitakt/README.md) for the core hooks, budgets and claims, and test a two-mod build, since combinations are the point.

On these machines, the Digitakt II and the Analog Rytm MKII, `npm run elekloader:check` refuses a package whose `jsr` or `jmp` to an absolute address has an odd target: the real CPU stops there with an address error, while the emulators run on. Keep every routine on an even address (`.balign 2` after byte data) and check a stock address you typed; the message names the package, the offset and the target.
