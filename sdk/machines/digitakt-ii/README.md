# Digitakt II SDK

Digitakt II is in preview for stock OS 1.17. The browser uses the pinned Modwerk base and supports local builds with library modules. Downloads stay disabled.

## Modwerk stack

[Digikit](https://github.com/ElekLabs/digikit) by Em D and contributors provided the emulator used for early boot, screen and sequencer tests. Its DSP research informed the [pre-send render path](../../../docs/verification/2026-11-10-digitakt-ii-pre-send-render.md) and [provisional effects budget](../../../docs/verification/2026-11-25-digitakt-ii-fx-slot.md#cost-and-memory). See the [code and research credits](../../imports/DIGIKIT.md).

The browser uses Modwerk base 0.4.0 with the core 1.1 interface. The Digitakt II follows the Octatrack's stack ([recipe](../../../docs/MACHINE_RECIPE.md)): a Modwerk base started from that core's source, which takes the hooks mods propose, then a USB link, the loader's glue, base updates over USB, the MCP's device tools and the machine page. [GOAL.md](GOAL.md) sets out the order, where each piece stands and how contributors take one.

The [Modwerk base](elekloader/README.md) adds the audio sequencer pitch and phrase hooks and active-project lifecycle to Modwerk's own core 1.1 (28 November 2026), written to core-dt2 1.1's interface and saved formats: the hook bus (boot, tick, draw, keys, SETTINGS rows and the `.fast` copy), shared with the Rytm MKII and Model:Cycles bases, and the PERSONALIZE, frame and key-LED events, value rows and kit and project data, with the same symbols, sites and tables; one unit passed its round (reported, 29 November 2026, [record](elekloader/README.md)). The 1.1 additions below give mods per-frame parameter values, key LEDs and per-project and per-kit data.

The USB link, the runtime loader and their tools are in [LINK.md](LINK.md): every base answers identity, load and log and loads modules without a reflash; development bases add keys, the screen and RAM boot.

The [development FX layout](../../effects/README.md#development-layout-4) adds a fifteenth USB slot and private delay memory per track and send. The development controller and sound chip must be installed together. RAM boot alone leaves the previous receiver running.

## Core hooks

The [core contract](../../digitakt-ii/core-profile/interface.json) describes the UI and sequencer hooks supplied by the Modwerk base. A mod that needs one of those sites proposes a core hook first and never patches the site itself ([propose a hook](../../../docs/module-guides/README.md#propose-a-hook-on-the-digitakt-digitone-or-digitakt-ii)); the hook goes into the Digitakt II's Modwerk base ([Modwerk stack](#modwerk-stack)).

The core subscribes mods to these ColdFire/UI hooks:

| Hook | Handler | Use |
| --- | --- | --- |
| `ev_tick` | `void f(void *ctrl)` | UI compose check, approximately 30 Hz. Set `ctrl + 0x20` to 1 to request redraw. This is not an audio-rate clock. |
| `ev_draw` | `void f(void *bmp, void *ctrl)` | Draw after the OS composes its 128x64 screen. |
| `ev_key` | `int f(void *brain, void *event)` | Inspect or consume a key event; nonzero consumes it. |
| `ev_enc` | `int f(void *brain, void *event)` | Inspect or consume an encoder event; nonzero consumes it. |
| `ev_settings` | `void f(void *menu)` | Add rows while the SETTINGS menu is built. |
| `ev_personalize` | `void f(void *menu)` | Add rows while PERSONALIZE is built. |

### Core 1.1 additions

These are in [core-profile/interface.json](../../digitakt-ii/core-profile/interface.json) marked `since` 1.1, and in the base source above (core-dt2 1.1's interface, kept by Modwerk's core). Modules that use these entries target core 1.1.

| Entry | What | Handler or record |
| --- | --- | --- |
| `ev_frame_params` | each frame's per-track parameter values, once a frame in the frame interrupt, before the stock modulators add theirs | `void f(int16_t *values, int stride)`; track t's value j at `values[stride * t + j]`, stride 71; add to it, held in the parameter's range |
| `ev_key_leds` | the key-LED frame, every UI frame, after the frame clears the LEDs and before the stock views set theirs | `void f(void *mgr)`; set an LED with `fw_led_set(mgr, logical, 2, value)`; the first setter wins |
| `core_projdata` | a mod's block in the project file's header gap, saved with every project save and loaded back | table of `core_projdata_t {tag[4], size, data, loaded}`, as many as fit the header gap (0x1c–0x200); claim `projdata:<tag>` |
| `core_kitdata` | a mod's block per kit (128), after each kit record's end mark; saved with the project and SAVE KIT and carried through pattern copy and paste, PASTE KIT and undo | table of `core_kitdata_t {tag[4], size, data, changed}`, as many as fit the room after the kit record; claim `kitdata:<tag>` |
| `core_addvalue`, `fw_*` | a value row for PERSONALIZE or SETTINGS drawn like LED INTENSITY, and firmware drawing and LED routines by address | upstream `digitakt-mk2/core.h` and Modwerk's `mk2/core.h` |

The proposed [final LED frame](elekloader/modwerk/LED_FRAME.md) runs after the stock views. It requires a base with `ev_led_frame` and is separate from core 1.1's early `ev_key_leds`.

One of those routines is not available to a module: `fw_card_write`, the raw block write to the +Drive, writes under the mounted file system, where one wrong block costs a musician projects and samples, so the [preflight](#build-and-recovery) refuses a build whose mod file refers to it by name or names its address, and a module keeps its data in the project and its kits (`core_projdata`, `core_kitdata`).

By the core's documentation (emulator-tested, not hardware-tested), both data areas hold bytes the stock OS writes as zeros and never reads, so a project saved with mods loads on the stock OS, which keeps them when it saves a project it loaded. Core writes them only over zeros or its own data and counts anything else in `core_store_conflicts`. **Kit data that changes alone is saved.** Core writes a kit's mod data when the OS writes that kit's record, so a change to a mod's own block alone (a module setting, no stock parameter touched) would be lost if OS 1.17 wrote only the kits the musician changed. On 25 November 2026, Claptom-music ran the check on a Digitakt II with image `8472296a8686e5484c1ba8ba1b54e6e6119776f2adfe5a6bdedba7ccfdd08dd3` (base `8650bb8a` and Euclidean Scale 0.2.0-experimental). They changed only Euclidean Scale's HI on A01 from +1 to +2, did SAVE PROJECT, loaded another project and this one again: HI read +2. With a stock filter cutoff on A01 nudged and set back and HI at +3, it read +3. With only HI changed again, to +1, it read +1. SAVE PROJECT writes a module-only change to the kit, so a musician needs no stock change before saving. **A kit record has room for 143 bytes of kit data in all** (`core_kitdata_room()`), shared by every mod's block. Core 1.1 gives it 191, but the Modwerk base keeps the record's last 48 bytes for its project archive, so its copy of core's recipe ends the kit data there (`npm run check` refuses an overlap). One mod with a 143-byte block takes all of it and leaves any other kit-data mod out, so per-kit state that several modules will want belongs to the base, as one record per module in a table the base owns ([recipe](../../../docs/MACHINE_RECIPE.md#rules)), not to the first module that asks for the room.

**Test a working kit separately from SAVE PROJECT.** OS 1.17 mirrors native parameter turns into the startup copy. A custom page that writes the live sound directly must mirror its edits too. Compare the controls before and after a restart without saving, including after switching back to stock ([FX example](../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md#working-kit-recall)).

**Linked voices are the base's.** SETTINGS > VOICES lets a lead track play its notes on the tracks after it, for every machine, stock or added ([VOICES.md](elekloader/modwerk/VOICES.md)). A machine module that wants polyphony relies on it and never allocates voices across tracks itself; a voice track plays its lead's machine, and the machine wire gives it the lead's type.

The Digitakt II core does not start DTIM0 and exposes no audio-render hook yet ([proposal and emulator measurements](../../../docs/verification/2026-11-10-digitakt-ii-pre-send-render.md)). Audio is rendered by the separate SHARC DSP; these hooks are not sample-accurate.
The [guarded render probe](../../../docs/verification/2026-11-14-digitakt-ii-render-probe.md) records the local OS 1.17 build and dispatcher test.
**Effects are track inserts through `core_fx`.** An effect module (a drive, a phaser, a compressor) does not patch the render site. It adds one record to `core_fx` (`digitakt-ii/tables/6`, `mk2/fx.h`): its tag, its name in the effect list and its twelve values (name, short label, kind, initial value, a stepped value's words). The base draws everything: the effect list and six setup values on the setup page (a double tap on FX), the six main values on the FX page in the Octatrack's knob places, beside the delay and reverb sends, and a slot selector on stock's send pages (FUNC+FX, UP and DOWN choose the send, YES its effect list), where the delay, reverb and chorus sends each take an effect in stock's place, named by its tag there and, through stock's parameter rows, wherever stock names the send (its knobs, readouts, the mixers and the LFO destinations; AUDIO ROUTING's SEND FX buttons, which no row names, through three development-base sites). A track's choice is the record's place plus one, which is also its insert number on the sound chip, where the base's dispatcher runs the module's C (`fx(bus, state, row)`, 32 frames) before the stock sends; a kit saves the tag, so a set in another order still finds its effect. Up to 15 effects; a kit may use 4 of them in 8 records, a track with an effect taking one and a send two. The development base's own effects are folders of [`sdk/effects/`](../../effects/README.md): its build generates their `core_fx` records and compiles their C with the vendored Selache into the image. Development bases only until the proofs in the [insert effects proposal](../../../docs/verification/2026-12-10-digitakt-ii-insert-fx.md) pass; it replaces the Mixer page of the [effect slot proposal](../../../docs/verification/2026-11-25-digitakt-ii-fx-slot.md).
**Filters wait for the base's filter types.** A filter module does not patch the per-voice filter on the sound chip: the [filter-type proposal](../../../docs/verification/2026-11-25-digitakt-ii-filter-types.md) lists module filters after the stock types on the FLTR page (base table `core_filters`), each standing in for a stock type's knobs and movement. The owner approved its design on 25 November 2026; the base code follows.

The proposed Mixer and frame interfaces are declared in [core-profile/interface.json](../../digitakt-ii/core-profile/interface.json).

| Interface | Timing, order and room | Arguments and permitted writes |
| --- | --- | --- |
| `core_mixer_pages` | The UI reads the collection when building the Mixer cycle and draws the active registered page. Up to four entries follow COMP, lowest contribution order first. Ties use module ID and contribution order. | Each entry points to a native page descriptor and `void draw(void *view, void *bitmap)`. Draw into the supplied bitmap and update module-owned state. The borrowed view and stock navigation state are read-only. |
| `ev_audio_frame` | ColdFire calls up to four handlers immediately before the stock DSP transfer. Lower subscription order runs first. Ties use module ID and contribution order. | `void f(unsigned int data_bytes, const void *data, unsigned int frame_bytes, const void *reply)` receives the stock transfer arguments. Write only module-owned state and explicitly reserved DSP frame-tail data words. Preserve stock data, commands and reply storage. The pointers are valid for the call. Keep the callback allocation-free and nonblocking. |

Find a screen from the frame the OS has just drawn, not from UI object pointers: digikit fills some that stay 0 on the unit (the view controller's page set at `+0x9c` on OS 1.17), so a mod that follows them works in the emulator and never on hardware. [Track Names](../../digitakt-ii/modules/track-names/) recognises the mixer this way.

### SHARC code rules

Declare the sound-chip player in `build.json` under `build.sharc`. Set `source` to the module's `.sharc` file and `players` to the assigned type and entry label. The [USB package builder](#usb-machine-preview-for-developers) uses Modwerk's assembler, `src/engine/elektron/sharc-asm.ts`. The assembler takes the instruction syntax of Analog Devices' public *SHARC+ Core Programming Reference* (the forms it lists) and refuses a program that breaks these rules:

- Never store a DAG register (I, M, L or B 0–7) to memory through an index register of the same DAG. It is not a legal encoding, though an assembler or emulator may accept it; route the value through a data register.
- The last 11 instructions of a hardware loop are 48-bit instructions, never compressed 16-bit ones (the program sequencer's loop restrictions).
- After writing code to memory, write the data cache back before invalidating the instruction cache (the loader's part: a player never writes code).
- An emulator run never proves SHARC code: these are silicon rules.

### USB machine preview for developers

Develop machines as separate USB packages. Build the matching base alone
when the receiver changes. For a machine edit, rebuild only its `.mwrm`.
The released base loads effects and controller packages. Machine support
is still private. Start in the paired emulator.

```sh
# Base work only. Use a private output folder and your own OS 1.17 file.
MODWERK_DT2_MACHINE_PREVIEW=1 npm run machine:base -- digitakt-ii --stock "$OS" --dev --out "$PRIVATE/base"

# Module development. MODULE is the module source directory.
python3 -B sdk/machines/digitakt-ii/tools/build_package.py "$MODULE" --machine-preview -o "$PRIVATE/machine.mwrm"
shasum -a 256 "$PRIVATE/machine.mwrm"
```

Use `MODWERK_DT2_MACHINE_PREVIEW=2` for the shared development receiver.
It retains Analog Drums (type 8) and LOOP (type 9) and adds ONESHOT XF
(type 10, `0x200f1000`–`0x200f3000`) and Granello
(type 7, `0x200f3000`–`0x200f8000`). Range ends are exclusive.
Type 7 takes the place of the linked development test machine in this build.
The older two-slot preview still uses `MODWERK_DT2_MACHINE_PREVIEW=1`.

1. Start with the assigned slot EMPTY. Test the package in RAM over USB MIDI.
   Verify the active package hash and wait for the sound chip's final
   acknowledgement before selecting the machine in SRC.
2. Keep the [upload](LINK.md) alive with HELLO. Panel messages and status
   reads alone let it expire. Verify the same session, transaction and hash before and
   after a note. Check both SRC pages, an encoder edit, playback past the
   expected end in loop mode, then double STOP and silence.
3. Roll back and confirm the slot is EMPTY again. Repeat with the same package
   on a unit with the matching receiver before claiming hardware results.
   A RAM boot changes only the controller. Only the owner installs a new
   base. A linked player cannot qualify a USB package.

On a compatible development unit, use the [unit queue](../../../docs/UNIT_QUEUE.md)
and `dt2_link.py test machine.mwrm --seconds 30` for the RAM check.
Its timer starts after the sound chip acknowledges the package. Wait for
confirmation of the original set after rollback. The separate `install`
and `uninstall` commands write to the +Drive.

Private format DMC2 passes the current display controller to the machine
tick and samples the view counter immediately before drawing. Earlier
DMC1 packages are incompatible. On UM03, a standalone player loaded
over USB and all six saved modules returned on restart. The saved set
reported restored before the sound chip finished, so wait for both.
Multitrack playback lost MIDI during USB recording. Project recall,
endurance and [release candidate testing](RELEASE_TESTS.md#rehearse-the-release)
remain open. Keep the public installer on its qualified package set.

The package uses ABI 9 feature `0x4000`, one SAMPLE stand-in record, the
core UI callbacks and an optional `ev_frame_params` handler. The base owns
the display strings and reserves two menu positions at startup. An empty
position says EMPTY and uses SAMPLE. Type 8 reserves 32 KiB starting at
`0x200e0000`. Type 9 reserves 36 KiB starting at `0x200e8000`. The table
in `base/machine-packages.c` binds each type to its module ID. The
matching assembler and receiver limits live in `dt2-machine-slots.ts`.
Neither the package nor a panel event chooses a destination address.

Each transfer resets its slot, then sends the complete initial state in
32-byte blocks over the FX channel. The private status word starts with
hex D while either machine is pending or failed. Bits 0–1 indicate pending
and 16–17 indicate failure. The controller waits for the last readback
before selecting the player or running its callbacks. Test a lost last
reply, replacement and rollback as well as a fresh upload. For the offline
fixtures run `python3 -B -m unittest discover -s sdk/tests -p test_dt2_machine_packages.py`
and `npx vitest run src/engine/elektron/dt2-sharc.test.ts`.

## Memory

- Shared DDR: `0x47F00000–0x47F40000` (262,144 bytes for core and linked mods).
- USB modules use a separate 640 KiB pool starting at `0x47F40000`. The library counts the aligned loader record, image and zero-filled data for each selected package. This meter does not measure DSP load.
- Fast-code SRAM: `0x8000F100–0x80010000` (3,840 bytes). The core copies `.fast` code on its first UI tick.
- Modwerk base footprint: 10,448 bytes `.run` plus 9,884 bytes `.bss`; the linker remains authoritative for combined sizes and overlap.
- Hook collections have no fixed count: the core walks each table to its zero word and the linker sizes it for the selected set. In each mod's `collections`, `entry` is the size of one entry in bytes: 4 for a handler pointer, 16 for a `core_fast` copy entry. Fixed counts apply only where a reader says so: `core_mixer_pages` and `core_machines` read at most four entries (`DT2_MIXER_EXTENSION_COUNT`, `DT2_MACHINE_COUNT`). Project and kit data are bounded in bytes, by the header gap and the room after each kit record. Handlers on `ev_draw`, `ev_tick` and `ev_audio_frame` share the UI frame and the DSP transfer: their time budget is not measured yet.

## Build and recovery

Use your own Digitakt II OS 1.17 file and the m68k-elf GCC and binutils versions in [the base recipe](elekloader/base.json). The [base builder](../../../scripts/machine-base.py) imports the repository's [firmware builder](../../firmware_builder/) directly. The browser has its own [TypeScript linker](../../../src/engine/elektron/elemod.ts). Existing folder names and file formats preserve compatibility. No separate loader, SDK or checkout is needed.

```sh
npm run machine:base -- digitakt-ii --stock /private/Digitakt_II_OS1.17.syx
python3 -B sdk/machines/digitakt-ii/tools/build_package.py sdk/digitakt-ii/modules/track-names -o /private/track-names.mwrm
```

The USB installer loads only the bound base from [the local release record](../../../src/engine/elektron/dt2-base-catalog.ts). Update that import and the final SYX pin alongside the binding at promotion. Test the dedicated worker without the general catalogue. Compare the image after the sound-chip preflight, which can change its size and hash. The USB packages have their own manifests. The `elekloader/` source directory and the import record names are historical. The local builder and installer do not run an external kit.

The builder verifies the stock file by hash and keeps the bootstrap and updater sections unchanged. See [the effects build](../../effects/README.md) for the independent sound packages.

A normal OS update uses Elektron Transfer. For recovery, hold FUNC while powering on, choose TRIG 4 (OS UPGRADE), then send the owner's stock `.syx` over MIDI DIN; this recovery mode does not use USB. Before the page offers a build, it checks it again with Modwerk's own reader (`src/engine/elekloader/digi-preflight.ts`): sections outside the main OS stay byte for byte stock except for verified sound-chip changes declared by the render plan, the container fits the flash, every changed byte of the main OS lies inside a site that one of the linked mod files declares and guards, nothing more is appended than the core's boot code, the run area and the storage lockfile, and no mod file refers to the raw block write to the +Drive. A refusal is a failed build; the build's details list what passed and both SHA-256 identities. Local parsing and emulator checks do not guarantee hardware safety. Do not flash an unqualified build.

## Status

The Modwerk core and author packages have been built against OS 1.17. Library modules live in [`sdk/digitakt-ii/modules/`](../../digitakt-ii/modules/); [Track Names](../../digitakt-ii/modules/track-names/) is the first.
