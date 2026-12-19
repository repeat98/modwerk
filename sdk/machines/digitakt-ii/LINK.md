# Digitakt II USB link

Modwerk's link over the stock USB MIDI, in the Analog Rytm MKII's wire format (`F0 7D 'MWL'`,
[the Rytm's LINK.md](../analog-rytm-mkii/LINK.md)), with the Digitone II's link and runtime glue mapped to
OS 1.17 ([`elekloader/base/`](elekloader/base/)). It needs no change to the USB descriptors, so MIDI, Audio/MIDI and
Overbridge stay as stock has them.

## What it answers

| Command | Every base | Development base (`--dev`) |
| --- | --- | --- |
| `ident` 0x01 | link version, counts, replies dropped, the loader's live modules and last refusal, the set identity (the `.run` block's CRC32 and length, taken at boot), the stored set's state, the base's version (`base/version.c`, major << 16 \| minor << 8 \| patch; none before 0.2.0) | also the arm (SETTINGS > MODWERK > SETTINGS > REMOTE CTRL, on at every boot), a person at the panel, the RAM boot |
| `diag` 0x22, `log` 0x24 | the diagnostics log in the Octatrack's layout, in 128-byte parts with the log's seq | the same |
| `load` 0x23 | the audio's share of the CPU: the last half second, its dearest frame, since boot; from base 0.2.1 also the sound chip's block time in cycles (`base/load.c`): the half second's average block, its dearest, the dearest since boot, the half second's measured blocks and the last word read | the same |
| `key` 0x10, `enc` 0x11, `release` 0x12, `screen` 0x20, `freeze` 0x26, `bootdiag` 0x25, `ramboot` 0x14 | refused | panel keys and turns, the screen, the freeze test, a RAM boot of an uploaded image |
| `upload` 0x30, `mods` 0x33 | the runtime loader: one whole upload-controller frame a request, the pool and the live modules | the same, while armed |
| `set` 0x35 | from the n-th, three a reply: the count, the stored set's state, then each live or stored module's id, on, live and the first 16 bytes of its kept package's SHA-256 (zeros on trial), so the site can offer updates | the same |

The link checks room for a whole reply and drops and counts it if more than 256 bytes are already pending.
On the 0.4.0 USB machine base, a 23-word identity on an empty ring uses two smaller transfers inside one SysEx
message. A send returning does not establish that USB completed it. Check the reply on the host as well as the
device counters during USB audio capture. If the link stalls, stop playback on the panel and leave USB CONFIG
alone until restart. A mode change during a stall has frozen the controls.

## Tools

- `tools/dt2_link.py` supports `ident`, `load [--cycles]`, `diag`, `screen`, `press`/`hold`/`let`/`turn`, `ramboot`, `loader`, `mods`, `set`,
  `install MODULE.mwrm`, `uninstall MODULE.mwrm`, `test MODULE.mwrm [--seconds N]`.
- The developer MCP with `--elektron-midi` ([FRONTEND_MCP.md](../../../docs/FRONTEND_MCP.md#a-digitakt-ii-over-its-link)):
  `device_status` (and the image in `--elektron-images` whose set the unit runs), `device_load`, `device_log`, and
  `device_review` followed by `device_install` or `device_verify` with a runtime package.
- The site: `dt2-link.ts`, the beta Status page `#digitakt-ii/unit`, and the build page's send over USB
  (`usb-upgrade.ts`: the unit asks UPGRADE OS NOW?, only YES writes the flash).

## Loading modules

A module's own folder builds as a runtime package with
[`tools/build_package.py`](tools/build_package.py) using its `build.json` sources, defines and symbols for OS 1.17.
The base passes the stock arguments to `ev_draw`, `ev_key` and `ev_enc`. For `ev_tick` it passes only the loader API.
The package adapter gets the view controller from `fw_brain() + 0x40` on each tick, including before the first draw.
The [base's tables](events.json) take the same subscriptions as the flashed build, including
`ev_settings`, `ev_seq_note`, `ev_seq_audio_phrase`, and a record for `core_project_archive` or
`core_kitdata`. Run `events.py --write` to regenerate the loader's header.
The base walks each table's linked records first, then the packages' (`base/runtime-rows.c`):

- a package's kit-data block follows the flashed ones as tag, size byte and bytes, found by its tag, so the flashed
  layout and its id never change;
- its saved kit data and archive block load from the project as last saved when it arrives;
- its SETTINGS row is a base proxy row that shows an empty label and does nothing once the package is gone;
- its `core_project_generation` is its own word, which the base keeps current; `core_additem` reaches the base
  through the raised entry `mw_additem`.

Saved data of a package under test is dropped at the next save without it, as an uninstalled flashed module's is. A
module that patches stock sites or needs another collection requires shared base support first.
For SRC machines use the [private USB machine package](README.md#usb-machine-preview-for-developers).
While it loads, word 21 starts with hex D. Wait for hex E with clear masks before testing or saving.
The loader runs packages from a 640 KB pool at 0x47f40000 and stages them at 0x47e90000, DDR stock
neither clears nor uses; it binds an offer to the SHA-256 of the running set's CRC, as the Model:Cycles' and Rytm's.

```sh
python3 -B sdk/machines/digitakt-ii/tools/build_package.py sdk/digitakt-ii/modules/track-names -o track-names.mwrm
python3 sdk/machines/digitakt-ii/tools/dt2_link.py test track-names.mwrm --seconds 10
python3 sdk/machines/digitakt-ii/tools/dt2_link.py install track-names.mwrm
python3 sdk/machines/digitakt-ii/tools/dt2_link.py uninstall track-names.mwrm
```

## Stored sets

Installing or removing a module saves the resulting set on the +Drive, and the base restores it shortly after the next start
([`base/setstore.c`](elekloader/base/setstore.c); stock's file calls in
[`base/setstore-fs.c`](elekloader/base/setstore-fs.c)). A hardware test restores the starting set without saving. Everything is in `/MODWERK`:
the mark `MODWERK.ID`, two indexes `S0.MWS` and `S1.MWS` written in turn with a generation, and one
`P<16 hex>.MWM` per package, named by its SHA-256.

- **Other files stay untouched.** The base writes and deletes only those names in `/MODWERK`, and only files
  that start with its own magic. A `/MODWERK` without the mark is foreign, and the base never writes to it.
  At least 64 MB of the +Drive stays free.
- **Writes are checked.** Stock's `"w"` does not truncate, so the base deletes its own file first. It reads
  every write back, because stock drops storage errors after allocation.
- **Power cuts.** The new packages are written before the older index. A cut leaves the old set or the new
  one whole. An index that cannot be read restores nothing, and the next save rewrites both.
- **When it runs.** The base saves and restores only while the +Drive is mounted and the sequencer is stopped.
  While the restore runs, uploads answer busy.
- **SETTINGS held from power-on.** FUNC at power-on is stock's boot menu, so the skip is SETTINGS (the
  Octatrack MKII's is PROJ). Held at any moment before the restore, the base makes no +Drive call at all that start, and the unit cannot save changes until the
  next start.

`ident` reports the result, the module count and the generation. `store-test` (development bases, armed)
writes, reads back and deletes `/MODWERK/TEST.MWT`. The host test
[`dt2_setstore_host.c`](../../tests/dt2_setstore_host.c) runs all of this on a fake +Drive that behaves
like stock's.

## SETTINGS > MODWERK

The base adds one entry after SYSTEM, with the Modwerk mark as its 9x9 icon
([`base/menu.c`](elekloader/base/menu.c)). Its pages are stock menu pages with the mark as their header icon:

- **STATUS** is a readout, so the arrows move nothing. It shows load, peak, free pool memory, the
  modules on, and the base's version (`base/version.c`: raise it with every base released), redrawn twice a second.
- **MODULES** lists every live or stored module as a stock switch row (SYNC's page type and box). YES toggles,
  RIGHT turns on, LEFT off. Off keeps the package on the +Drive and survives a power cycle. A switch that cannot
  run now says why in place of the name, such as STOP PLAYBACK FIRST.
- **SETTINGS** holds the modules' own SETTINGS rows and, on a development base, REMOTE CTRL. The base's
  voices row stays in SETTINGS itself, where the released base put it (`base.json` keeps it).

Redraw the icons with `tools/menu_icons.py`. The released title icon uses `public/modwerk-mark.svg` at 35×35. The development build crops the left and bottom four pixels from a 39×39 mark to match the stock headings.

## Traps and gaps

- **FUNC combos:** stock reads FUNC + key from a flag on the key message (2, set while `0x44dc7608` says FUNC is
  down), not from `is_key_held`; the link sets it on a press while it or the panel holds FUNC.
- **Menu pages:** opening a page closes every open page with the same tag (`0x4011b51a`). SETTINGS' pages use 3,
  and a page inside one uses 4. With equal tags, NO jumps two levels. Bitmaps and icons count rows upward from the
  bottom. Rows on a plain page start their label 12 px in, after an icon slot. A switch row belongs on a
  settings page (`0x4011ac88`, columns 0x40 and 0x80, as SYNC) with its box at the row's x + 11.
- **Package admission** checks memory. The [USB effects loader](#development-fx-packages) also checks sound-chip load when selecting effects.
- **Universal SysEx:** stock answers `F0 7E 7F 06 01 F7` with `F0 7E 00 7C 00 F7` (its RPC's wait), not an identity
  reply; `F0 7E` branches off at 0x4011fffc, before the link's site.
- **`screen` runs one frame behind** a key press: read it twice. Over the link, press one key and look before the
  next: in SETTINGS > SYSTEM, FORMAT +DRIVE is two rows below USB CONFIG.

## On a unit, 9 December 2026

| Build | What ran | Seen |
| --- | --- | --- |
| dev `662a483f` (set `5dca65cf`), flashed | `ident`, `mods`, `loader`, `load` | the set identity, an empty 640 KB pool, load 40-46 % stopped |
| the same | `try corner_dot.mwrm --seconds 8`, `screen` during and after | the dot bottom right while live; gone after the undo, 0 live |
| the same | `try corner_dot.mwrm --keep`, 12 s later `mods`, then a power cycle | kept past the ten-second lapse (`aee18e5a`); after the cycle 0 live, the pool whole, the same set |
| the same | the MCP: `device_status`, `device_load`, `device_log`, `device_review`, `device_trial`, `device_undo` | the matching `.syx` named; the log's START; `corner_dot` live and undone to the reviewed set |
| the same | `sendOverUsb` of the same image, YES at UPGRADE OS NOW? | 1,093 blocks in 6 s; the unit restarted on set `5dca65cf` |
| dev `69eb376f` (set `f50c7d9e`), sent over USB | `build_package.py track-names`, `try --seconds 10`, then `--keep`; the owner opened the Internal Mixer | live 10 s at the usual load, undone, kept: every fader shows its track number (owner) |
| release `b30f7416` (set `a63296a3`), sent over USB | `key`, `screen`; `try track-names.mwrm --seconds 8`, then `--keep`, 12 s later `mods` | keys and screen refused; live 8 s at about 40 %, undone, kept past the lapse, no arm |
| dev `f874c7ff` (set `e315f878`), sent over USB | `hold FUNC`, `press FLTR`, `let FUNC`; the same with MOD | SETUP opened; the mixer's Compressor (1/5) opened |
| dev `25eca1fc` (set `a5855219`), sent over USB | `try euclidean-scale.mwrm` | refused as malformed (a table record in `.bss`), then full (a raise with no room); nothing changed |
| dev `d622f2f9` (set `d4bd353b`), sent over USB | `try euclidean-scale.mwrm --seconds 10`, the same with `chord-arp.mwrm`, then both `--keep`; the owner played them | each live 10 s at 43 % (dearest frame 51 %), undone; both kept and live together; both work (owner) |
| dev `b2dc20da` (set `6e6a9b37`), sent over USB; the owner backed up the projects first | `ident` at start; `store-test`; `try track-names.mwrm --seconds 5 --keep`; the owner power cycled | at start: stored set empty, no write; `/MODWERK` made, `TEST.MWT` written, read back, deleted; saved (1 module, generation 1); after the cycle: restored, Track Names live and working, nothing amiss in the +Drive browser (owner) |
| the same | `remove track-names.mwrm --keep` | saved, 0 modules, generation 2 |
| dev `a9ec1929` (set `6b7dcd82`), sent over USB | start; `try track-names.mwrm --keep`; a cycle with SETTINGS held from power-on; a normal cycle | restored 0 modules, generation 2 (the removal held across the base update); saved, generation 3; skipped, nothing read, 0 live; restored, Track Names live, generation 3 |
| the same, driven over the link in all three USB modes | stock's universal identity request every 0.2 s through a Track Names trial and Undo, and through 8 s of play with `ident`, `load`, `mods` and `screen` back to back; clock out timed on the Mac; in USB AUDIO/MIDI, notes into every track recorded over USB, the link idle and then busy | every mode: every request answered on both sides. Clock median 20.7 ms (120 BPM) throughout; arrivals 20.5-21.5 ms with the link idle and in Overbridge, 18.5-23.2 ms in USB MIDI and USB AUDIO/MIDI with the link busy. USB audio: no gap, the same level and largest steps idle and busy. Overbridge audio not tried (no Overbridge on that Mac) |
| dev `bb9a7293` (set `aba98294`) and the builds before it, sent over USB | SETTINGS > MODWERK driven over the link one key at a time, the screen read after each; the owner switched Track Names off and on in MODULES and power cycled | entry, pages, icons, back with NO, STATUS live (load, peak, free pool, modules on, BASE 0.2.0), stock switch boxes in MODULES and for REMOTE CTRL; each switch saved (generation 11), restored after the cycle (owner) |
| dev `d99c7878` (set `3dbbede8`), sent over USB | `ident`, `set`, `mods` after the restart | base 0.2.0; `set` lists Track Names on and live with the first 16 bytes of its kept package's SHA-256, the same as the package file's; the stored set restored |
| the same, from Node through the site's `Dt2Link` and `prepareDt2Set` with the published packages | sync {Track Names, Mute Latch}, keep; sync {Track Names}, keep | Mute Latch added and kept (its SHA-256 as published), then removed by its runtime id and kept; Track Names live throughout; generation 11 → 13 |
| release base 0.2.0 `09b2d185`, the image the page builds (`linkDt2Image`, same as the page by `dt2-link.test.ts`), sent with the page's USB send over a development base, YES on the unit | ident, set; sync {Track Names, Mute Latch}, keep; sync {Track Names}, keep | base 0.2.0, stored set restored (Track Names live, generation 13); Mute Latch added and kept, then removed and kept; generation 15 |

The pool gives up some kilobytes once at the first change after a boot (272 bytes for `corner_dot`, 3.6 KB for
Track Names, about 20 KB for Euclidean Scale) and stays level after.

## Check the stock bindings (offline preflight)

With Node 24, from the repository root:

```powershell
node scripts/dt2-link-preflight.mjs --stock 'C:\private\Digitakt_II_OS1.17.syx'
node scripts/dt2-link-preflight.mjs --stock 'C:\private\Digitakt_II_OS1.17.syx' --base-ref origin/base/digitakt-ii-next
```

The command only reads files and local Git objects. It uses Modwerk's existing
ELE3 reader, accepts only the exact stock 1.17 SHA-256, and checks MAIN's identity.
It walks the high-speed configuration templates reached through the native USB
profile table, checks the MIDIStreaming interface and bulk endpoints 01/81 in
MIDI, Audio/MIDI and Overbridge, and refuses another interface using those MIDI
endpoints. Other interfaces and their alternate settings retain their ownership.
The template's zero total length is intentional: stock fills it at runtime.
Full-speed fallback and host driver exposure are not qualified by this check.

It verifies the router candidate and transmit-path hashes in
[`usb-link-bindings.json`](usb-link-bindings.json), then checks their ranges
against the base's core, common, add and dev patch sites. This is a conservative
union including optional additions, not a replacement for the builder's variant
selection or all-site preimage checks. The default reads working-tree recipes;
`--base-ref` reads a single resolved local commit, including its provenance-guarded
core recipe copy. Fetch the cumulative branch first when checking current work.
Duplicate copy destinations are refused: the builder stages copies in order,
so an ambiguous recipe must not be audited by choosing its first core match.
A patch candidate may name its `owner`: then that one site (its target, address
and length all equal to the guard's) may take the guarded range, and every other
overlap still fails. The table-load candidate names `mw_link_router`, the link's
receive site, which the cumulative base patches there.

Exit 0 means **offline binding checks passed**. Exit 1 means a mismatch or
unsupported recipe needs investigation. JSON output contains addresses, hashes,
endpoint ownership and explicit unresolved gates; it never contains stock bytes.
Tests use invented USB descriptors, not firmware fixtures:

```sh
npx vitest run scripts/dt2-link-preflight.test.mjs
```

## Provenance

Addresses were mapped from the owner's exact stock OS 1.17 through Modwerk's reader and disassembly; only addresses,
hashes and USB interface facts are recorded. The link, log and loader glue are the Digitone II's (Lukas Schmolz,
GPL-3.0-or-later), the wire format and RAM boot the Analog Rytm MKII's; OS 1.17's task table and stack facts come from
btzz5w8w5d-star's work. Stock firmware stays private.

## Development FX packages

Bases 0.3.0, 0.3.1 and 0.4.0 support effects. USB audio machines require 0.4.0.
The released 0.2.1 does not. Match the controller CRC, length and release flag for sync.
Before an OS update, check the USB port pair, running base and saved module hashes and switches again.
Only the exact installer target confirms the update. For a reinstall, compare ticks with the last
reading before transfer. Remember the restart while the modules load, then verify the set again.

The first twenty identity words stay unchanged. Word 21 carries 0xe in the high nibble, a 14-bit failure mask and
a 14-bit pending mask. A save needs both masks clear. Word 22 records the last packet sent, with
the one-based slot in the high byte and bytes sent in the low 24 bits. Zero bytes marks a reset
or start. A timeout preserves this value. Only word 21 confirms receipt. The upload controller's
HELLO keeps an upload alive. On the development draft, the loader accepts the empty HELLO
during panel use. Writes still wait until the player stops editing. Keep the same MIDI pair
open between polls. Older development builds can refuse HELLO during a long turn and roll
back after ten seconds. Never poll it to discover another client's upload. An explicit
base update on a release with FX checks it once before sending. Tabs on the same origin
use a Web Lock for the whole sync or base transfer. A pending removal can shorten SET
without changing any remaining hash. Compare its size with the saved count before
remembering the list. An older site must leave a newer base’s remembered inventory alone.
A different package hash cannot tell which version came first. If the site has changed,
reload before replacing modules, even when the base version still matches.
Pin the activation reply. Check its base, session, transaction, generation and active set on every
HELLO before saving or recovering, including retries. If the transaction changed, stop
pinging and leave the new transfer and its display alone. If ENTER returns unsafe during the
same upload, ask the player to stop playback or finish recording. Verify the save before resuming.
On Cancel, wait for the pending reply. Discard a staged upload before activation.
After activation, roll back only the matching transaction on failure. If an upload reply is missing, the unit may
already have acted. Stop playback or finish recording and leave the upload channel quiet
for at least ten seconds. HELLO restarts that timeout. Read the saved set before retrying.

Identity word 23 bit 0 enables one MODWERK SYNC display for the whole set.
Before each package send 0x36 with two 7-bit bytes, position (one-based) and
count. After verifying the final save send zero and count. On abort send two
zeros. The display has no control over writes, playback or keys. It expires
after ten seconds without progress. Single-package checks use the single-package view. BASE UPDATE tracks USB OS packets
and yields to stock for confirmation, writing and restart. A first installation on stock
has only the website and Elektron's own screens. In FX Setup, Default restores the track's
bit reduction, overdrive and sample rate reduction.

For inventory, ask MODS with first = 255 for the pool counters only. Use SET for the module
IDs, hashes and on/off flags. Through 0.2.1 the MODS buffer omits the loader's four-byte
header from its capacity, so asking for three names can stop replies. The development base
reserves that header too.

A removal works on a running module. The +Drive carries switched-off entries across
every save. Flag an explicit removal of one before sending any changes in a batch.
The player can switch it on in SETTINGS > MODWERK > MODULES to remove it. Updating
other installed modules leaves it off.

For an update, send the new package under the same runtime ID without a removal first.
Reinstalling identical hashes and switches returns SAVED without rewriting the index.
Check the active digest and SET readback. The saved generation can stay the same.
Wait for the sound-chip acknowledgement, then Keep. A Keep reply can precede the +Drive
write. Before sending the next package, read identity until saved, then check the hash
prefixes and on/off flags with SET. If contact drops, re-read the installed list before
retrying. Keep progress across saves and show success only with the refreshed inventory.
After a skipped or incomplete restore or a failed save, SET can report only the live modules.
Use the stored result in IDENT to explain the failure. Wait for a confirmed list before comparing
with a project or offering another update.

Keep stores a single set of packages on the +Drive across projects. Saving a project records the kits
and module data. A kit's FXI1 record identifies effects by tag and holds six setup values per insert
and twelve values per send. Main insert controls are the track's FX values. A kit has room for four
distinct tags and eight records. A send takes two records. A missing send returns to stock. A missing insert
runs dry so its saved values cannot turn into stock distortion. A and E still control the two
sends. Double-tap FX to pick a replacement or reinstall the engine to recover its settings. Test with two projects, different kits,
an update and removal, a missing effect, save and reload, a normal restart and SETTINGS held at startup.

A package can be installed even if the current kit has no room to run another instance.
The [DSP guard](RELEASE_TESTS.md#3-headroom-measured-on-the-unit) checks new FX choices during playback.
A second Midiverb needs nine consecutive half-second readings while the first plays,
with enough room for both. When a kit with two is recalled, the second assignment stays
saved while the controller waits for measurements. Check the sound after playback starts.

For stepped choices, the stock heading and the icon below can disagree. A widget may paint its
own symbols regardless of the formatter. Check the word on the FX page after the heading times
out and after leaving and returning to FX. On the send page, a selector with more than 64 choices
needs a representable word in each zone. Use `fx_step_word` and check in both directions.

OS 1.17 dispatches keys to the selected item even for NO. Keep an inert item on a readout
or empty list. Test NO on STATUS, on MODULES twice with nothing installed and on SETTINGS
without any contributed rows. Each must return to the selected parent row.

Fold elekloader/fx-loader.patch and elekloader/menu-empty.patch into the shared
sources when promoting the base. The release sources remain byte-identical while hardware tests are
pending. A controller-only RAM boot does not install the new sound-chip receiver.
The [package verification record](../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md) names the development image and outstanding unit checks.
