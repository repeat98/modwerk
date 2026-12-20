# Digitakt II: the goal

What the Digitakt II's contributors are building, in what order, and how to take a piece. The [machine guide](README.md) has the technical detail. The [agent board](../../../docs/AGENT_BOARD.md) shows who is working on what right now (`npm run board -- list`).

## The goal

A Digitakt II owner opens the machine page, builds the Modwerk base in the browser from their own OS 1.17 file and installs it once. After that, they add, try and remove modules over USB without a reflash. A trial runs from RAM and a power cycle ends it. Keep saves the set. Base updates also come over USB. Any set of modules runs side by side, and the stock OS and the maker's recovery always restore the unit.

This is the Octatrack's stack on the Digitakt II ([machine recipe](../../../docs/MACHINE_RECIPE.md)). Extend the Octatrack's and the Rytm's pieces rather than designing a second set.

## Where it stands (9 December 2026)

| Piece | State | Where to look |
| --- | --- | --- |
| Base | Started. The site builds the pinned Modwerk base 0.2.1 `af1dd2ab` (USB link, loader, set on the +Drive), and the beta page installs it over USB and syncs sets on a unit (9 December 2026); the cumulative draft's combined base `af8bc31a` passed on a second unit. Downloads stay off | [base source](elekloader/README.md), #2566 |
| Hooks | Core 1.1's UI hooks, frame values, key LEDs, and project and kit data, plus the base's sequencer phrase hook and project archive ([interface](../../digitakt-ii/core-profile/interface.json)). The base's own sites are out of every runtime package's reach | [core hooks](README.md#core-hooks), [sequencer hooks](elekloader/modwerk/README.md) |
| USB link | Done over the stock USB MIDI: identity with the set identity, load, log and the loader in every base; keys (FUNC combos included), screen and RAM boot in development bases | [LINK.md](LINK.md) |
| Loading without a reflash | Done in every base: trial in RAM, Undo, Keep, a power cycle back to stock, on a unit with a development and a release base | [LINK.md](LINK.md#loading-modules) |
| Base updates over USB | Setup guides the first install and later updates over USB. Only YES on the unit writes the OS. The site checks the running base and the kept modules after restart | [`Dt2BaseDialog.tsx`](../../../src/components/Dt2BaseDialog.tsx) |
| MCP device tools | Done: `device_status`, `device_load`, `device_log` and the trial tools, on a unit | [device tools](../../../docs/FRONTEND_MCP.md#a-digitakt-ii-over-its-link) |
| Machine page | The beta hub has Status, Setup and module sets. The USB code updated two packages with Midiverb assigned in a set of 14 on the unit. The site flow has DOM tests | [`Dt2Hub.tsx`](../../../src/components/Dt2Hub.tsx) |
| Modules | Track Names, Mute Latch, Chord Arp and Euclidean Scale are in the library. All four also build as USB packages from their own source; Track Names, Chord Arp and Euclidean Scale ran on a unit that way. Kept sets are stored on the +Drive and restored at start, seen on a unit with Track Names ([stored sets](LINK.md#stored-sets)) | [modules](../../digitakt-ii/modules/), [packages](LINK.md#loading-modules) |

When a piece moves, update this table, the [recipe's table](../../../docs/MACHINE_RECIPE.md#where-each-machine-stands) and `machine.json`'s `stack` in the same pull request.

## The order

1. **Finish the base.** The site builds the Modwerk base on core 1.1. It is done once its exact build has run on more than one unit and the owner turns downloads on.
2. **USB link**, in parallel with step 1 on development bases. It starts with identify, status and the unit's log (diagnostics), then adds chunked writes for module packages.
3. **Loading without a reflash.** Review changes, install modules and verify the saved set. Hardware tests restore the starting set.
4. **Base updates over USB.** Two slots and at most one restart. The maker's recovery (FUNC + TRIG 4, then the stock `.syx` over MIDI DIN) stays the floor.
5. **Device tools and the machine page.** Put the link behind the MCP's existing tools, then add the Octatrack's unit pages for the Digitakt II, beta-only.

Two kinds of work can happen at any time:

- **Base services that several modules will want:** a sample pool, machine registration, per-kit state in one table the base owns, SHARC DSP dispatch. Add these services directly to the machine’s cumulative base draft before releasing a module that uses them.
- **Modules.** Each one builds, installs and works as the only module chosen.

## USB link

OS 1.17 offers USB MIDI in all three USB modes (MIDI, Audio/MIDI and Overbridge), so the link starts as SysEx over it. That needs no change to the USB descriptors, which leaves Overbridge and USB audio as they are. SysEx costs 7-bit packing and USB MIDI framing. That doesn't matter for diagnostics. Look at a vendor interface again only if module uploads turn out too slow.

- **Start from the Rytm's link.** The Analog Rytm MKII already has a SysEx link over USB MIDI ([LINK.md](../analog-rytm-mkii/LINK.md)). It has a wire format, an arm row, and keys and RAM boot only in development bases. Add the Digitakt II's glue to it instead of writing a second protocol.
- **Open: a reply that never blocks.** The stock transmit path can wait indefinitely for buffer space. A link reply must not stall the UI or the sequencer when the host stops reading.
- **Leave other traffic alone.** Done on a unit in all three USB modes: stock MIDI, clock and USB audio keep working while the link uploads and answers ([LINK.md](LINK.md#on-a-unit-9-december-2026)). Overbridge audio is still to try.

## Rules that matter most here

- **Only your own code.** Nothing derived from an AGPL project comes in, because its terms would bind every build. The core is Modwerk's own (GPL-2.0-or-later, so GPL-2.0-only mods can link with it); the import record of the core it replaced stays in `sdk/imports/` as history.
- **Sequencer, LFO and voice sites go through the base.** A module never patches one of these sites. It proposes a base hook first ([propose a hook](../../../docs/module-guides/README.md#propose-a-hook-on-the-digitakt-digitone-or-digitakt-ii)).
- **What modules share belongs to the base.** That includes Mixer pages, a send bus, a sample pool and per-kit state. A kit record holds 143 bytes of kit data for all mods together.
- **SHARC code** follows the [SHARC code rules](README.md#sharc-code-rules), and only a unit run proves it.
- **No raw block writes to the +Drive** (`fw_card_write`). The preflight refuses a build that uses one.
- **Only a unit qualifies a build.** Record the image's SHA-256 and what you saw. Emulator runs are for iteration only.
- **Firmware stays on your computer.** Never commit the OS file, extracted stock code or built images.
- **Owner review.** Add base changes directly to `base/digitakt-ii-next` and update its cumulative draft. A separate link, loader port or page outside the base has its own review.

## Open questions

- **More units.** The pinned base has run on one unit so far.
- **Interface drift.** Modwerk's core keeps the interface of core-dt2 1.1 (the open [elekloader#221](https://github.com/elekloader/elekloader/pull/221) at `0df8409`). If a released mod needs a later core interface, add it to Modwerk's core and rebuild the base ([base source](elekloader/README.md)).
- **A SHARC assembler.** Modwerk's own (`src/engine/elektron/sharc-asm.ts`) builds a machine module's `.sharc` player into its package and refuses code that breaks the rules above. It knows only the instruction forms a voice player has needed so far: add a form with its test, checked against the programming reference.

## How to join

- **With a coding agent:** open the repository, run `/modwerk-start` and choose the Digitakt II. It reads this guide, checks the board and shows the open tasks. Claim your piece before you start. If someone already holds it, ask them on the board.
- **Testing on a unit:** run the exact builds from open pull requests and report on the pull request: the image's SHA-256, what you did and what you saw. Work that touches the base starts with the base's [build and recovery](README.md#build-and-recovery) steps.
- **Maintainers** review and test Digitakt II pull requests and keep this guide and the machine page current. This needs basic coding knowledge. The owner gives GitHub collaborator access after a few merged contributions.
