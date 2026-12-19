# OT UI screenshots for module publication

## Write a short screenshot walkthrough

Every module gallery, on every machine, should teach a first useful task in
two to five essential screenshots. Order them as the user would work: find or
enable the module, adjust its controls, then check the expected result and
stop, reset or bypass it. Use extra screenshots only when needed for a
different route or control page; keep those under **More screenshots** on the
site so the main walkthrough stays short. All required capture evidence must
still be supplied, even when some pages are supplementary in the gallery.

Write one short sentence per caption, about 20 words, naming the button/menu/encoder
to use and what the change does. Name only the one or two controls that
matter for that step: the module page lists every control under **Controls &
defaults** below the gallery and sets each all-caps word as a key label, so a
caption full of labels reads as a row of boxes. Include a small concrete
example when it helps, such as “Try STEPS 16 and PULSE 5 for five evenly spaced
pulses per cycle.” A list such as “FREQ, RES, DEPTH, DEC, STEPS and PULSE” does
not teach usage. Neither does a description of the capture fixture. Keep capture
metadata in its evidence record and provenance line; mention a limitation in
the caption when it affects how the pictured step should be understood.

Describe only what the actual screen shows in alt text. Check visible labels
against the image, and distinguish a suggested control change from a value
already pictured. Explain OFF/inactive controls when users need to enable
them. Do not claim a stopped emulator image proves the resulting audio or
hardware behavior. The caption may explain the source-documented expected
result without presenting it as a new test result.

Before finishing, read the captions in gallery order with the screenshots
open. A first-time user should understand where to start, what to change and
what to expect without opening the README. Synchronize new release captions
with the module tutorial and control documentation. For website-only copy
improvements to retained releases, edit `src/catalog/module-media-guides.ts`;
bind each guide to the exact version and real declared paths, preserve media
credits/licences and evidence, and review the guide when that version changes.
A guide bound to an older version is ignored, so fold its wording into the new
release's manifest. Change captions there too when a reviewed recipe pins the
whole manifest (`standalone-recipes.json`, `candidate-recipes.json`: Play
Modes, Tape Echo, Euclid, Mute Modes): a manifest edit makes their package
rebuild refuse its inputs.


The steps for a whole module are in [Add or port a module](ADD_A_MODULE.md); this document defines the capture contract.

Every new module and update needs actual OT UI captures that explain where it
lives and how to reach it. Capture the module's chooser or enable location and
all relevant main, setup and control pages. One screenshot can cover both
location and controls when both are visible. Document alternate entry points,
machine/track prerequisites and hardware differences when applicable.

Use hardware LCD photographs/captures or the headless emulator's actual
framebuffer. Preserve the rendered pixels and use readable integer scaling.
A working framebuffer can be sampled during a redraw. For pixel comparisons,
observe completion of the actual renderer before reading it; a fixed delay alone
does not establish a complete frame. Retain failed comparisons for diagnosis.
Do not reconstruct labels, redraw the interface, generate mockups or present
an illustration as an OT capture. A selection cursor alone does not prove that
the module loaded: confirm it, then capture the resulting controls. Review
every image for error popups, stale parameters and unrelated UI.

## Manifest contract

`octamod.module.json` schema 2 accepts this additive `access` section. It is
required by PR publication checks for new or changed module folders and modules
newly added to the published catalog. An empty
`screenshots` list is allowed while developing a draft. Unchanged existing
publications remain readable.

```json
{
  "access": {
    "location": "Audio track FX2 SETUP; Mini Verb in the effect chooser.",
    "steps": [
      "Select an audio track with its TRACK key.",
      "Hold FUNC and press FX2 to open FX2 SETUP.",
      "Turn LEVEL to Mini Verb and press YES to assign it.",
      "Press FX2 to close SETUP and use DECAY, DAMP, MIX, MOD and RATE."
    ],
    "screenshots": ["media/ot-location.png", "media/ot-controls.png"]
  }
}
```

Each referenced path must be a declared hardware/emulator image in `media`,
with caption, meaningful alt text, credit, licence and `source` (`original` or
an HTTPS attribution URL). Add `otUi` to that media entry:

```json
{
  "page": "FX2 SETUP",
  "shows": "location",
  "firmware": "1.40C",
  "moduleVersion": "0.1.2-experimental",
  "imageSha256": "<64 lowercase hex digits: hash of the local MAIN OS build>",
  "setup": "Headless ot_emu, MKII panel, stopped transport; actual LCD pixels."
}
```

`shows` is `location`, `controls` or `location-and-controls`. Publication checks
require location evidence and, for modules declaring controls, control evidence.
Capture versions must match the manifest. The reviewer must additionally check
all relevant pages, current labels/behavior, instructions, authenticity and
rights. Metadata checks cannot establish those facts. Keep README instructions
and TESTING capture records synchronized with the manifest and version pin.

For a documentation/media-only version update, existing actual captures may be
reused only after comparing every native source file with the captured revision
and verifying that the relevant UI is unchanged. Preserve original pixels,
capture date, image hash and captured draft version in the capture record;
record the source-file hashes and publication-version binding. Do not relabel
old UI after a native source or control change. The reviewer checks this
binding as well as the current access steps.

A module that changes stock behaviour and draws nothing of its own (an
automatic USB output, a tempo LED that turns green on the pattern's 1, knob
turns dropped while a lock is edited) gives `access.noUiReason` in place of
screenshots, whatever its location: one sentence naming what it changes
instead. It keeps both `screenshots` lists empty, describes the gestures or
host steps in `access.steps`, and still has its README tutorial of at least
three steps. The contract accepts the reason only with no `controls`, no
`effectId` and no `screen:` claim in `compatibility.uiClaims`; key claims are
fine. Owner review checks that it really draws nothing; do not invent a menu
or use unrelated stock pages, or a photo of an LED, as evidence.

## Headless capture workflow

Use a reviewed, locally built `ot_emu` and a local MAIN OS build from your own
verified 1.40C. Native development and compilation follow the existing SDK
review/isolation rules. Never run pending/unreviewed sources on a trusted host.
This script operates an existing image; it does not build source, qualify
hardware or enable configurator downloads.

Create a JSON panel plan using `press`, `encoder`, `wait` and `capture` actions.
For scene editing, `hold` keeps panel keys down while turning an encoder;
`release` must release those keys before the plan ends. For example:
`{"hold":["SCENE A"]}`, `{"encoder":{"name":"A","delta":4}}`,
`{"capture":"ot-scene-lock.png"}`, `{"release":["SCENE A"]}`.
`{"fader":64}` sets the crossfader (0 is the scene A end, 127 the scene B
end) for scene morphs; the emulator otherwise boots with it at 0.
The supported UI keys also include `SCENE B`, `TRIG1`–`TRIG16`, MKII `AED`,
`PUSH A`–`PUSH F` and `PUSH LEVEL` for physical encoder presses.
`MIXER` opens the MIXER page.
Kit/pattern workflows also support `CUE`, `PTN`, `BANK`, `REC` (copy),
`PLAY` (clear) and `STOP` (paste); hold FUNC for clipboard actions.
Stock clears a message box (TEMP SAVED, ARM ALL) when FUNC is released: for a FUNC gesture, `hold` FUNC, `press` the key, capture within about 20 ms and `release` after it.

Example effect plan:

```json
[
  { "wait": 3000 },
  { "press": ["YES"] },
  { "wait": 2000 },
  { "press": ["NO"] },
  { "press": ["FUNC", "FX2"] },
  { "encoder": { "name": "LEVEL", "delta": -20 } },
  { "encoder": { "name": "LEVEL", "delta": 1 } },
  { "press": ["YES"] },
  { "capture": "ot-location.png" },
  { "press": ["FX2"] },
  { "capture": "ot-controls.png" }
]
```

This example assumes a fresh empty project and a chooser with Mini Verb as its
first effect. Adapt the plan to the actual build and inspect the results; menu
order depends on the composition. The first actions dismiss the initial date
prompt on a fresh emulator session. A custom card/project may boot differently.
Use `--key-ms 50` for track double taps; the default down/up interval is 150 ms.
The selected interval is recorded as `keyMs` in the capture metadata.

```sh
python3 -B scripts/capture-module-ui.py \
  --emulator /local/path/ot_emu \
  --image /local/private/mainos.bin \
  --image-sha256 <expected-local-image-sha256> \
  --plan /local/path/capture-plan.json \
  --output /local/path/new-screenshot-directory
```

By default the script stages an empty scratch card, boots the MKII panel, runs
the DSP cores needed for normal effect selection, keeps transport stopped and
exports the firmware LCD including popup windows through `lcd_view.py`.
`--mki` selects the MKI panel; `--card` accepts a private local fixture.
When actual project state is required, pass `--card`, `--set-name` and
`--project-name` together. The tool mounts the disposable card, loads that
project and refuses captures unless LOAD PROJECT completed. Never use an
empty-card session as evidence of a project-dependent menu. The record includes
only its card fingerprint and neutral fixture names; keep the actual card local.
On Linux, the two DSP cores need 104 MiB of shared-memory backing before
project/audio work. Docker's default `/dev/shm` is only 64 MiB: memory mapping
succeeds, then touching the second core's buffer raises SIGBUS before DSP setup
finishes. Start the existing isolated container with `--shm-size 256m`, retaining
its read-only source mount, private output mount, disabled network and dropped
capabilities. This changes the shared-memory allowance within the container's
overall memory limit. The capture script checks for at least 128 MiB free before
starting the emulator and reports the required setting if space is insufficient.

On macOS the emulator needs shared-memory access. Do not capture a failed load
as a successful control page or bypass selection guards to manufacture it.

The renderer preserves every real LCD pixel and uses two grayscale colors
(24 and 240); this directly satisfies the monochrome style requirement.
The output contains PNGs at six times the 128×64 LCD resolution and a
`capture.json` record with image/emulator hashes, panel plan, setup and screenshot
hashes. Review the pictures, then copy only these files into the module's
`media/` folder and declare the PNGs. Record module version, source identity,
build/capture commands, configuration and limitations in TESTING.md. Capture
records must contain no firmware bytes, raw LCD/RAM dumps, card images, samples,
personal project names, credentials or private emulator logs. Temporary card
and framebuffer data are removed by the script.

### Driving ot_emu by hand

`ot_emu --interactive` answers one line a command on stdin; a session script (WAVE's draft,
`sdk/drafts/wave/tools/emu_session.py`) can then install a USB package over `--usb-host` with
`npm run device -- test FILE --emulator --socket SOCK`. What it takes:
- `key ROW MASK` pushes the panel link's two bytes as they are, so ROW is the frame's header `0x20 | row`
  (key code `row * 8 + bit`), and `knob` takes `0x30 | encoder` (A-F = 0-5). A bare row number does nothing.
- `--frame` is needed for a machine to render; `--mkii` opens SET DATE/TIME on a never-set clock (YES clears it).
- `peek` answers `peek HEX`, not `ok`. `audio start tracks` adds each track's stem to the capture (T1 L is the
  ninth of 24 words a frame).
- Without `--dsp` a session runs about ten times faster, for screens only (the firmware then shows DSP LOAD
  FAILED), and a package that carries a DSP engine (Analog BD) is refused at verify with loader refusal 3. Card samples do not play faithfully under the port, so compare levels against a sample on a unit.
- A USB test needs `--dsp --dsp-rt`, or no `--dsp` at all: under plain `--dsp` the session runs slower than real time and
  `try` stops at "hello was not confirmed … Upload acknowledgement timed out" (Arr Rows' draft, 17 November 2026).
- On macOS a Unix socket path is limited to 104 characters: with a longer `--usb-host` path (a scratch directory's
  often is) the emulator logs "cannot listen" and exits. Put the socket in `/tmp`.
- A session that holds the bench itself ends after 120 wall seconds; `--usb-hold-ms` raises that.
- From base 0.8, a package that reconnects USB (USB Audio) loses its test package about two seconds in under a scripted
  host: the attach watchdog (#1985) takes the twin off the bus, which restores the original set, and SETTINGS reads "NO MODULE
  HAS A SETTING". Keep the package on the emulator's scratch card before capturing its pages (USB Audio 0.4.0,
  23 November 2026).

### Capturing the base's own screens

`capture-module-ui.py` reads stock's LCD plane, so it misses everything a base draws through `ev_draw`: the startup,
the CUE + PROJ status, the MODWERK pages' dialogs, the update and sync screens. A base image also runs past the
emulator's default instruction budget before it is ready (`BUDGET -- instruction budget exhausted`); pass `--max 4000000000` to `ot_emu`, or `scripts/capture-module-ui.py --boot-max N` for the same limit on scripted captures.
Capture those screens from a development twin (`build_core.py` with the release flags plus `--dev`) under `--usb-host`
and `pace on`: `npm run device -- do 'PROJ w500 … png:FILE' --emulator --socket SOCK`, or the emulator's `peek` of the
`screen` symbol (dev.c's composed frame) while `npm run device -- boot DIR` runs, which shows the real BASE UPDATE screen.
The startup's last frame comes from `scripts/verify-startup-base.py --png`.

A module's own `module_draw` overlay (marks drawn over a stock page) is missed the same way. Without a development twin,
rebuild the screen from what the panel link receives: after each `run`, send `tx` and feed its bytes to Octabam's
`tools/panel/panel_link.py` (`PanelLink.feed`), then save `render_png(scale=6, dark=24, light=240)`, the documentation
palette. Say so in `capture.json`'s method, as Arr Rows' draft does.

## Rights and release review

Provide an accurate contributor declaration for original captures and preserve
underlying Elektron/third-party rights and attribution. An original photograph
or framebuffer export does not make every depicted UI element yours to license.
Retain the applicable media licence/declaration and have the reviewer verify
reuse rights; review is not automatic legal clearance.

PNG/JPEG/WebP images are limited to 5 MiB each; audio previews remain optional
(12 MiB for WAV/MP3/Ogg); at most eight declared media assets per module.
Submit source, instructions, screenshots and evidence together through a PR,
increase the module semantic version and synchronize `sdk/catalog.json`.
Run `npm run modules:generate`, `npm run check` and
`npm run modules:check -- --base origin/main` on the latest revision. Owner merge
approves the version; pending/rejected updates preserve the current publication.
Capturing the UI does not establish audio safety, native/browser parity or
hardware qualification, and never authorizes uploading firmware.

## Release documentation gate — 2 October 2026

New modules and updates must include complete documentation and a short practical tutorial, with real screenshots in the same black-and-white/gray style as the online modules. Yellow or colored captures do not qualify. Declare PNG screenshot paths and `screenshotStyle: "black-and-white"` under `tests.qualification.documentation`; release validation inspects actual pixels, requires the tutorial and complete README sections, and checks the OT location/control evidence even without `--base`. Preserve actual captured labels and controls; never replace them with a reconstruction. The owner verifies page coverage, exact access steps, tutorial usefulness and provenance. Automatic no-OT-UI modules still need real host setup/routing screenshots and a tutorial. See [the full qualification and documentation gates](MODULE_QUALIFICATION.md).

An owner-approved experimental update may retain an earlier version's UI captures when its exact-source approval explicitly names `retainedUiVersion` and waives release documentation. The screenshots retain their original capture version, date and image hashes; this grants no current hardware evidence. Other updates still require current-version UI evidence.

## Digitakt and Digitone

The Digi modules use the same seven README sections, a matching short tutorial,
real monochrome selection/control captures, and `media/capture.json`. Declare
`tests.documentation` in `modwerk.module.json`: `tutorial` has `title` and at
least three `steps` matching `presentation.usage`, `screenshots` lists the
module-relative PNGs, and `captureRecord` points to the provenance JSON. Each
screenshot's `media.capture.type` identifies `emulator` or `hardware`.
`modules:check -- --base origin/main` requires this record for new or updated Digi modules; existing unchanged imports remain readable during migration.
`modules:check` checks those links, current module version, firmware/build
identity, PNG hashes and monochrome pixels.
The owner can release one exact Digitakt II version without its hardware test
or new captures in `sdk/approvals/digi-release-waivers.json`. The entry binds the
version and the package SHA-256 and lists what it waives. `author-hardware`
publishes the version's emulator evidence and shows the card as hardware
untested. `current-version-screenshots` keeps the captures of
`retainedUiVersion`, an earlier version whose screens the update did not change.
Name that version in `tests.documentation.retainedUiVersion` and keep its PNGs,
capture record and media metadata unchanged. UI documentation does not upgrade
the module's hardware/audio/timing qualification.

For native encoder regressions, send successive small `turn A 1 40` events
rather than assuming one large-delta packet represents repeated detents.
A parameter regression needs successive events to demonstrate a change through
the pinned emulator's native panel driver. Compare structured parameter values
before/after actual panel input and check other tracks for isolation; do not
inject parameter state.
These readbacks establish software parameter mapping, not audible behavior,
hardware timing or save/reboot persistence.

[Digiemu](https://github.com/elekloader/digiemu/blob/c1b5735835923e328f8b4950d6ba927875e5b669/README.md#L293-L302) is based on Em D’s [Digikit](https://github.com/ElekLabs/digikit). The [emulator credits](../sdk/imports/DIGIKIT.md#research-and-emulator-runs) also cover Digitakt II captures made directly with Digikit.

For local emulator captures, use digiemu revision
`c1b5735835923e328f8b4950d6ba927875e5b669` with its six pinned Unicorn patches.
Install them with digiemu's `tools/install-patched-unicorn.sh`, then run
`.venv/bin/python -m emu.unicorn_compat` from the digiemu folder; the script's
own final check fails when started from elsewhere. Run the capture with that
`.venv/bin/python`. Build the author's pinned catalog release with Modwerk's firmware builder and your
own supported stock OS file: the site's builder, or
`build(stock, mods, 'D001')` from `src/engine/elektron/firmware-build.ts` with the
core and module packages in `vendor/elekloader/catalog/`, under Node 24. Then run the
capture script in an isolated sandbox with network and user credentials denied
(on macOS, `sandbox-exec` with a `(deny network*)` profile):

```sh
python3 scripts/capture-digi-module-ui.py \
  --emulator /path/to/reviewed/digiemu \
  --firmware /private/capture/custom.syx \
  --plan sdk/digitakt/modules/digistring/media/capture-plan.txt \
  --out /private/capture/new-session --fixture-loop
```

Use a new private output directory, and add `--prune` unless you need the firmware, +Drive or snapshots afterwards: each run otherwise leaves about 0.4 GB, and a few dozen runs fill a disk. Panel traps on the Digitakt that cost reruns: an encoder's first turn after a page opens is swallowed, so start with `turn X -127` (or a second turn) before the turn you capture; SETTINGS opens on the last submenu used, and GLOBAL inside SETTINGS closes it; the first-boot project refuses a temp save (FUNC + YES shows "Prj must be re-saved!"), so save it once through SETTINGS > PROJECT > SAVE PROJECT AS and `wait 15000` before the next input; on a MIDI track, FLTR is CC Value and AMP is CC Select.

`--fixture-loop` seeds an original synthetic
`DOC_LOOP` on the disposable +Drive before boot; the plan still has to load it
through the instrument's sample browser. It does not write RAM, menu selection
or parameter state. The script runs firmware-native drawing (`hle=False`),
collects the firmware-rendered LCD buffer at flushes and selects one complete
unmodified frame from the final 250 ms after the last panel action at each `snap`. It scales the 128×64
pixels by six without interpolation. Open every PNG and keep only complete,
correct pages. Retain the panel-input plan, capture timestamps and PNG hashes,
built-image/stock/catalog/kit/emulator identities, module source pin and
conditions in `media/capture.json`. Keep firmware, cards, extracted sections,
raw frames and snapshots in private storage. Credit the capture contribution
separately from Elektron's underlying interface rights, as for the OT captures.

## Analog Rytm MKII

Rytm modules use the same manifest fields and `media/capture.json` as the
Digitakt and Digitone. Capture them in
[rytm-emu](https://github.com/trigcondition/rytm-emu) (MIT), from the
checkout `npm run upstream:tools` keeps at the commit `sdk/upstream-tools.json`
pins (`-- --update` moves it to upstream main), built there with
`cargo build --release --bin dtboot`; a hand-made clone falls behind its fixes.
Record the revision in `capture.json`. Its headless
`dtboot` runs your own build of stock OS 1.74 with core-ar2 and the module, and
writes the firmware-rendered 128×64 screen as a PNG at 3× without
interpolation: `DTBOOT_STEPS=1` with `DTBOOT_PNG_DIR` after each key release,
`DTBOOT_TURN_PNG` after each encoder turn. The command line is the panel-input
plan; keep it in `capture.json` with the PNG hashes and the built `.syx` hash.

- Keep events off the `--every` grid. dtboot runs in chunks of `--every`
  instructions (10M by default). Before rytm-emu `951dcbc`
  ([trigcondition/rytm-emu#3](https://github.com/trigcondition/rytm-emu/pull/3))
  it silently dropped a press, release or turn on a chunk boundary whenever
  the CPU had run a few instructions past it, which depends on code layout:
  Send FX's boot plan lost its NO presses
  ([repeat98/modwerk#878](https://github.com/repeat98/modwerk/pull/878)), and a
  FLTR press at 11900M with `--every 100M` looked like a build that failed
  only past a certain size. A dropped key press logs `no key named "SMPL" on
  this machine` for a key the Rytm has. The pinned revision runs such an event a few
  instructions late instead; plans still place events 3M off the boundaries,
  so they replay on older revisions too.
- Keep key presses short. From rytm-emu `e914f46` the PIT divides the bus
  clock as the unit does, so the firmware's timers run twice as fast for the
  same instructions as on older revisions. A 40M press of FX now reads as a
  hold and leaves the track unchanged, while 12M selects the FX track.
  Replay a capture on the revision its `capture.json` names.
- Without the unit's analog calibration the OS opens with notices. Clear them
  with held NO presses before the first real step, for example
  `--press NO@4503M:80M --press NO@5303M:80M --press NO@6103M:80M --press NO@6903M:80M`
  (clocks are instruction counts, about 200M a second).
- Keys use the panel's names (`FLTR`, `AMP`, `TRIG`, `FUNC`, `T1`…`T16`).
  Encoders are numbered 0 to 7: the top row A–D, then E–H, so FRQ on the
  FILTER page is `4`. Encoder `8` is LEVEL/DATA, which sets the tempo on the
  TEMPO screen.
- Turns of delta 1 move a parameter one step every five to nine turns. Use a
  larger delta for coarse moves (37 turns of `-6`, 20M apart, moved FRQ from
  127 to 61: `--turn 4:-6@8003Mx37/20M`), then turns of `-1` or `1` 40M
  apart to land on an exact value.
- The analog voices are stubbed, so a capture shows the screen, never the
  sound. Compare the same plan on stock 1.74 to confirm that only the
  module's pixels changed.
- `--break ADDR` stops at a PC and prints the registers and stack. Do not
  add `--break-after`: it runs the machine to that clock before the card is
  attached and before any `--press` or `--turn` happens, so the state it stops
  in is not the plan's. Leave out the turns you do not want to stop on
  instead. `--trace N` adds the last N PCs to a fault report.
- `--profile-after` never samples a mod's own code; to measure it, see
  [the audio block](../sdk/machines/analog-rytm-mkii/README.md#the-audio-block).

## Model:Cycles

Model:Cycles modules use the same manifest fields and `media/capture.json` as
the Digitakt and Digitone, with `hardware` as the capture type: the unit sends
its own screen over USB. Stock OS 1.13 answers Elektron's screenshot request,
so this works on stock and on every base, and popups are in the picture. The
request only reads.

Open the page or popup on the unit, keep it open, and run this from the
repository root (Python 3 with `mido` and `python-rtmidi`). It writes
`screen.png`, 128×64 at six times the size in the documentation grays:

```python
import struct, sys, time, zlib
import mido
sys.path.insert(0, 'sdk/machines/model-cycles/tools')
from mc_link import pack, unpack  # Elektron's 7-bit coding

HEAD = [0x00, 0x20, 0x3C, 0x10, 0x00]
def port(names):
    return next((n for n in names if 'model:cycles' in n.lower()), None) or sys.exit(f'No Model:Cycles among the MIDI ports {names}')

with mido.open_input(port(mido.get_input_names())) as unit, mido.open_output(port(mido.get_output_names())) as out:
    out.send(mido.Message('sysex', data=HEAD + pack([0, 1, 0, 0, 0x04])))  # message ID 1, reply to 0, command 0x04
    body, end = b'', time.time() + 2
    while not body and time.time() < end:
        m = unit.poll()
        if m and m.type == 'sysex' and list(m.data[:5]) == HEAD:
            data = m.data[5:]
            body = unpack(data, len(data) * 7 // 8)
            body = body if body[4] == 0x84 else b''
        time.sleep(0.002)
if not body:
    sys.exit('No screenshot reply within 2 s')
width, height, size = struct.unpack('>HHI', body[6:14])
assert (width, height, size) == (128, 64, 1024)
columns = struct.unpack('>128Q', body[14:14 + size])
rows = [bytes(24 if column >> y & 1 else 240 for column in columns for _ in range(6)) for y in range(64)]
chunk = lambda kind, d: struct.pack('>I', len(d)) + kind + d + struct.pack('>I', zlib.crc32(kind + d))
with open('screen.png', 'wb') as f:
    f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 768, 384, 8, 0, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(b''.join((b'\0' + row) * 6 for row in rows))) + chunk(b'IEND', b''))
```

- The reply (command `0x84`) holds a version byte, width, height, the length
  and the pixels, all big-endian: column by column from the left, 64 bits a
  column, bit 0 the top row.
- **A set bit is a dark pixel** on the Model:Cycles.
  [screendump](https://github.com/jakobbak/screendump) (MIT), which documents
  the format, reads a set bit as lit on the Digitakt; its colours come out
  inverted here. Compare your first picture with the unit's screen.
- In `capture.json`, `imageSha256` is the image flashed on the unit. For a
  module loaded over USB that image does not contain it, so also record the
  package's SHA-256 and how it was loaded. Each capture's `plan` names the
  keys held and the knobs turned.
