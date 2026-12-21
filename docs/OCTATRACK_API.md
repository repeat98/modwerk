# Octatrack module API

What an Octatrack module builds against: how it runs, the hooks it can use, where it keeps its state and what stays stable. Everything here exists on the current base. Planned pieces are marked as planned. The detail lives in the files this page links. The [module guides](module-guides/README.md) say how a module should behave, and [ADD_A_MODULE.md](ADD_A_MODULE.md) how one is listed.

Try anything on this page on your unit with `npm run module:dev -- <id>`, and add `--watch` to rebuild and try again on every save.

## How a module runs

A module is one runtime package (`.mwrm`) that the Modwerk base loads over USB, beside the other modules, without a reboot. It is declared in an Octabam-format `manifest.py`, and `octamod.module.json` describes it to the site. A module has one of three shapes:

| Shape | What you write | How it is reached |
| --- | --- | --- |
| DSP effect | DSP56300 assembly with `init:` and `proc:` (`DspSection`), a `MenuEntry` and twelve `Param`s | The base adds it to the FX1/FX2 lists and builds its two pages from the `Param`s |
| ColdFire code | GNU-as units (`Linked`); C compiled into a checked-in unit, as Butter Fingers does | The base's hooks (below), declared in `runtime.json`; a site no hook covers yet, through a detour or poke the manifest declares |
| Both | The two above in one manifest | Both, as Tape Echo and Euclid do |

`npm run module:new -- my-filter --kind dsp` (or `--kind coldfire`) writes a draft with a starting manifest. [The templates](../sdk/templates/) explain every manifest field, and [octabam's AGENTS.md](../sdk/octabam/AGENTS.md) lists the assembler and hardware traps to read before any DSP or ColdFire code.

## Core entry points

Every ColdFire module can define these. They run in the UI task, never at interrupt level ([modwerk_module.h](../sdk/runtime/loader/modwerk_module.h)):

| Entry | Called | Return |
| --- | --- | --- |
| `void module_tick(struct modwerk_runtime_api *api)` | every UI tick, 60 a second | nothing |
| `void module_draw(unsigned char *frame)` | each composed frame, before it reaches the screen | nothing |
| `int module_key(int code, int pressed)` | each key press and release | nonzero takes the key from the firmware |
| `int module_enc(int encoder, int delta)` | each encoder turn | nonzero takes the turn from the firmware |

Every installed module's tick gets the same `api`, one after another, so `api->value` holds whatever the last module to write it left there. A one-shot `npm run device -- test` prints that word each second; with other modules installed that write it (SAMPLE LOCKS, Beat Slicer, Tiempos), it says nothing about the module under test (13 November 2026, flashed beta base `c1f21351`). From the base after `dfb632b0` (not built yet on 16 November 2026), the word goes back to 0 on the first tick after the installed set changes, before any tick runs: a value there was written by a module installed now, and 0 means none of them wrote it. On earlier bases a removed module's value stays until another tick writes the word (#1314).

Subscribe in `runtime.json` only to the events the module uses. The 0.7.10 base visits subscribers in installed slot order. The first key or encoder handler that takes the event ends the search. Butter Fingers subscribes to keys and ticks. [Its runtime.json](../sdk/octatrack/modules/butter-fingers/runtime.json)

```json
{ "schema": 1, "subscribe": [{ "event": "module_key", "fn": "bf_key" }, { "event": "module_tick", "fn": "bf_tick" }] }
```

A key gesture or a stock screen you take goes in `compatibility.uiClaims`, so the configurator never offers two modules that want the same one ([UI claims](module-guides/README.md#ui-claims)).

## Hooks

The base owns every stock site that more than one module needs and shares it as a hook. A module subscribes to the hook and never patches the site. There are four kinds:

| Kind | What the base does | In `runtime.json` |
| --- | --- | --- |
| Call hook | Runs each handler at its stock site, lowest `order` first, then stock. The result passes, takes or drops the call. | `subscribe`: `event`, `fn`, `order` |
| Raised hook | Has no site. A module asks it, and the base ORs every handler's answer. | `raise` to ask, `subscribe` to answer |
| Take hook | Gives its site to the first subscriber whose `claims` accepts the call; its `entry` replays the stock instructions and returns to stock. | `subscribe`, with `fn` naming a `struct modwerk_take` |
| Table | Has no site. Modules contribute fixed-size records that base code reads in order. | `contribute`: `to`, `data`, `order` |

[HOOKS.md](../sdk/machines/octatrack/HOOKS.md) lists each hook's prototype or record, result, order bands, context and current subscribers. By area, the hooks today are:

- **Playback:** `ev_play_increment` (Repitch changes a track's playback rate), `ev_voice_bind`, `ev_voice_bind_run`.
- **Mutes and stops:** `ev_mute_keep` and `ev_trig_muted` (raised), `ev_tail_kill`.
- **Resting:** `ev_in_use`, which the base asks each module from the UI tick: while a module answers 0 it is left out of the hooks marked `rests`, and its detours listed in `"rests"` hold stock's bytes. A machine (`ot_machines`) needs no answer: the base rests it while no track of any Part of the project is that machine, and wakes it before a pick commits; a machine package whose detours are marked `"rests"` without its own `ev_in_use` names `requiresCapabilities: 2048`, so only such a base is offered it (older ones refuse it as malformed). An effect module (DSP code) is answered for the same way, with the same capability: it rests while no slot of the project names its effect id and no live slot runs it, and wakes before a pick of it is written. Any other module with code in the frame interrupt (a stock-site detour or a `rests` hook) answers `ev_in_use` itself, or it costs the frame while unused ([performance](MODULE_PERFORMANCE.md)).
- **MIDI and the keyboard:** `ev_midi_note_on`, `ev_midi_note_off`, `ev_midi_note_key`, `ev_octave_key`, `ev_octave_number`, `ev_keyboard_draw`, the `ev_chromatic_*` hooks, `ev_arp_setup_knob`, `ev_arp_setup_text`.
- **Editing:** `ev_plock_store` (a lock byte is stored), `ev_knob_store` (a knob turn stores a Part byte).
- **Projects and settings:** `ev_project_load`, `ev_project_line`, `ev_project_write`, `ev_project_defaults`, `ev_settings_sanitise`.
- **Projects, banks and Parts as stock saves and loads them:** `ev_banks_load`/`ev_banks_loaded`, `ev_bank_load`/`ev_bank_loaded`, `ev_project_new`, `ev_bank_write`/`ev_bank_written`, `ev_project_store`/`ev_project_stored`, `ev_project_reload`/`ev_project_reloaded`, `ev_part_saved`, `ev_part_clear`. Each `…ed` hook runs when stock's routine returns. With `ev_modules_ready` (the installed modules changed and the card is free), they let a module keep its own file beside the project, read and written from the engine task, the only one that may use the card.
- **Tables:** `ot_machines` (track machines), `ot_sequencer_rows` (rows in PROJECT > CONTROL > SEQUENCER), `ot_midi_generators`, `ot_sample_editor_actions`, `ot_machine_starts`, `ot_settings` (rows in PROJ > MODWERK > SETTINGS), `ot_part_menu` (rows in the Part Edit window), `ot_sample_memory`, `ot_usb_functions`, `ot_dsp_effects` (an effect's program areas, below).
- **USB frame:** `ev_usb_frame` runs every 16-sample block at `0x4000d9a0` (`modwerk_usb_function_frame` in `usb_function.c`). A base built with `build_core.py --usb-audio <layout>` links USB Audio into the image: that producer owns the site and the base does not raise the hook. Bases with module USB function slots (`usb_function_slots` when site events are on and no profile layout is linked), including `--packaged-usb-audio` and the beta base (`scripts/octatrack-base.mjs`), install the frame shim at `0x4000d9a0` and raise the hook every block whether or not a function is installed; packaged USB Audio subscribes beside other handlers ([HOOKS.md](../sdk/machines/octatrack/HOOKS.md), `ev_usb_frame`, `base_usb_functions.sites()`).

```json
{ "schema": 1, "subscribe": [{ "event": "ev_play_increment", "fn": "repitch_play_increment", "order": 50 }] }
```

The rules that apply to every hook:

- **Order** runs from 0 to 254, and equal orders run in module-id order.
- **Room:** each take hook and table holds a fixed number of subscribers, usually 8. The loader refuses a package past it.
- **Registers:** handlers keep every register except d0-d1/a0-a1 and return in d0.
- **Context:** handlers are short and never block.
- **Base:** a subscriber needs a base with site hooks. The site offers a base update when the connected one lacks them.

C modules include [modwerk_events.h](../sdk/machines/octatrack/include/modwerk_events.h). It holds the results (`MODWERK_EV_PASS`, `MODWERK_EV_DROP`, `MODWERK_EV_STOCK`), `struct modwerk_take` and each table's record.

**Raising a hook.** Declare `"raise": ["ev_mute_keep"]` and define a zero word `raise_ev_mute_keep` in initialized data. The loader points it at the base's entry when the module is installed, and the module calls through it. Mute Modes does this in assembly.

**When no hook fits.** A site only your module needs, your module patches and declares in the manifest. When a second module needs the same site, or one another module or the base already patches, [propose a hook](module-guides/README.md#propose-a-hook): one entry at the end of [events.json](../sdk/machines/octatrack/events.json), reviewed by the owner. `npm run modules:compat` refuses two modules that patch the same bytes, and it names the hook to use instead.

## Program areas

Planned for base 0.8.3 (its cumulative draft; development twins only so far). An FX effect whose DSP code changes with its program (a program knob over many algorithms, as the Quadraverb's) contributes one `struct modwerk_dsp_effect` to `ot_dsp_effects` and requires the base feature `programs` (loader ABI 9, `abi9.py --requires programs`). For each slot that runs its effect the base keeps two areas of `program_words` P words on that slot's core, asks `program(slot)` every UI tick, and for a program the slot does not run yet asks `code(slot, program, at, out)` for its final words at P address `at`, writes them into the area the slot does not run while it plays, then names that area in the slot's record between two frames. The effect's proc reads its record at every call and jumps there; the area returns with `rts` and names no address outside itself:

```
        move    r7,a            ; the slot's record: X:$7fb0 + 4 * ((r7 >> 8) & 15), word 0
        lsr     #6,a
        and     #>$3c,a
        add     #>$7fb0,a
        move    a1,r1
        nop
        move    x:(r1),a
        tst     a
        beq     dry             ; 0: no program yet
        move    a1,r1
        nop
        jsr     (r1)
dry:
```

A switch is a write of the code (24 words a frame) and one frame; going back to the program before is the switch alone. A record with `stream_in` or `stream_out` also gets a stream (bases from 0.8.4, `build_core.py --stream-channel`, beside USB AUDIO IN's input; tracks 1-4, on core 1, not yet run on a unit): `fill(slot, f, in)` and `take(slot, f, out)` run every frame in the frame transfer's interrupt, and words 1 and 2 of the record name the in- and out-block, offsets into the frame's host bank, whose base (`$2000` or `$4000`) stock keeps at `X:$207`, once the first blocks have arrived (never from `r6`: stock's dispatcher points it at its parameter copies, and the first Quadraverb package rang there); `fill(f)` has every out-block up to `f - 3`. The frame the record changes is the switch: fade, clear or restart there as the effect needs. The channel's lanes and halfwords a frame (`MW_STREAM_IN_MOST` 352 in, `MW_STREAM_OUT_MOST` 256 out, `stream_channel.h`) are shared by every slot of both cores, and one Quadraverb plate takes them: a second pick is refused with STREAM FULL, naming the slot that holds the lane, and its track keeps its effect; a Part change, reload, paste or project load that brings several gives the lane to the first in slot order, and the others play dry under one STREAM FULL box until their effect changes. A lane being closed counts no more, so a pick made as another slot leaves gets in. While playing the areas come from free words only. [HOOKS.md](../sdk/machines/octatrack/HOOKS.md) has the record and its contract; `sdk/tests/test_dsp_programs.py` runs both against a model of the loader and the frame chain.

## Keeping state

Keep state only in the base's settings table or in records your module owns:

- **A choice for the whole instrument** (not one project's) goes in a row of `ot_settings`, PROJ > MODWERK > SETTINGS. The base keeps the player's choice through a power cycle under the row's label and calls the module's `apply` with it after every change of the installed modules, so the module needs no storage of its own ([HOOKS.md](../sdk/machines/octatrack/HOOKS.md)). There is no store for other per-module state.
- **Effect knobs** live in the Part's own bytes, so stock saves and reloads them with the project. A new version that changes what a stored value means raises the package's parameter-layout number ([loader README](../sdk/runtime/loader/README.md)).
- **Project settings** go in your own lines in the project file, starting with `#`: stock 1.40C refuses a project with a key it does not know (`-51`) and skips `#` lines, so a stock OS still opens it. `ev_project_write`, `ev_project_line`, `ev_project_load` and `ev_project_defaults` are take hooks, so each serves one module: the first subscriber whose `claims` is 0 takes every call, and Scale Quantizer and FM Synth's bundled copy (`#SEQUENCER_SCALE=` and its neighbours) already hold them. A second module that needs its own lines proposes a call hook on the [base draft](DEVELOPER_WORKFLOW.md#change-a-base), or patches a stock seam nobody else owns and declares it, as Output Matrix 0.2.0 (on the base 0.8.6 draft) does for `#METRONOME_PHONES_VOLUME=` (the loader's per-line length call and the writer after `METRONOME_MAIN_VOLUME`).
- **Other global state** that survives a power cycle goes in a range of battery RAM that your module holds in [battery-ram.json](../sdk/machines/octatrack/battery-ram.json). `npm run check` refuses an address outside its owner's range.

Never write into bytes another module saves, even one listed in your `compatibility.conflicts` ([a module owns what it saves](module-guides/README.md#cross-compatibility)).

## Pages and controls

- **An effect** has twelve knobs on two pages: slots 0-5 and 6-11. Each `Param` gives a short label, a default, a value count and a formatter. Put a MODE switch on an even slot. The page comes from the manifest. A draft's page is derived from it by `module:dev`, which shows stepped knobs as numbers until the module is listed.
- **ColdFire code** draws with `module_draw`, reads keys and encoders with `module_key` and `module_enc`, or contributes to a table. For example, a row in `ot_sequencer_rows` is a `struct modwerk_sequencer_row` with `label`, `get` and `set`. Each module's controls sit where a musician would look for them ([choose how a module hooks in](module-guides/README.md#choose-how-a-module-hooks-in)).
- **A window or key layer of its own** (the stock window manager, an input layer pushed onto stock's): the base will not remove, replace or roll back the module while stock still names any of its memory, or while a task is paused in its code. The sync is refused with `RUNTIME_UI_OPEN` until the musician closes it. So close everything you open, on every path out (NO, another page, the stock window that evicts yours). A package that opens one names `requiresCapabilities: 1024` in `src/engine/assets/octatrack-module-packages.json`, so only a base with this check (loader capability 1024) is offered it.

## What stays stable

- **Hook indices are an ABI.** A released hook is never renumbered or removed; new ones go at the end of `events.json`.
- **Versioned formats:** `runtime.json` is schema 1. `events.json` is schema 1, for OS 1.40C. The loader ABI is `RUNTIME_ABI` in [loader.h](../sdk/runtime/loader/loader.h). The table records carry their own ABI numbers in `modwerk_events.h`.
- **Renames:** the next base build renames `events.json`, `events.py`, `modwerk_events.h` and the `event` key in `runtime.json`. This page changes with it.

## Coming from Octabam

Modwerk's Octatrack modules use Octabam's manifest format, so a module's `manifest.py`, units and DSP source carry over. Octabam's hooks and events correspond to the hooks above: the base follows Elekloader's hook bus. Octabam's store has no counterpart yet (see [Keeping state](#keeping-state)). Detours into a site the base owns become subscriptions. To port a module, follow [ADD_A_MODULE.md](ADD_A_MODULE.md#octatrack), then run `npm run module:dev` and `npm run module:doctor -- --draft <id>` as for a new one.
