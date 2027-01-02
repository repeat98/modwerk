# Analog Rytm MKII test runner

[`tools/rytm_test.py`](tools/rytm_test.py) runs case files on rytm-emu's `dtboot` or on a unit, over the
[development link](LINK.md), and judges the screens, memory and sound it gets back. One case drives both: it is
compiled to link requests on a timeline in milliseconds; the emulator gets them as USB MIDI events at instruction
clocks (200 million a second), the unit over USB MIDI at wall-clock times, and the same code judges the replies. Cases
live in [`tools/cases/`](tools/cases/README.md), a module's in a folder named by its id. Written by Nathaniel Pavel.

The [test-on-unit skill](../../../.claude/skills/modwerk-test-on-unit/SKILL.md) has the order of a session's work;
this file is the reference.

## Set up

- Python 3.12 or newer with `mido` and `python-rtmidi` (the link), and `numpy`, `soundfile`, `sounddevice` for cases with sound
  (`rytm_audio.py` loads only for those). A virtual environment outside the repository is fine; point `MODWERK_PYTHON` at
  its `python`, because `npm run test:procedure` runs the link with the first Python 3.12+ it finds (`scripts/python.mjs`) and skips
  an older one, and its unit steps then fail with `No module named 'mido'`.
- rytm-emu from `npm run upstream:tools`, built once with `cargo build --release` in its checkout: `dtboot` is the
  binary (`--emu` or `RYTM_EMU`).
- A test image: a development base (`npm run machine:base -- analog-rytm-mkii --stock STOCK.syx --dev --out DIR`,
  the variant the site would pick for the set: send-bus with a send effect, voices with a voice machine, else plain), linked with your module and those it must be tested beside by
  `node scripts/link-image.mjs --stock STOCK.syx --version XX01 --out IMAGE.syx --elemod DEV.elemod --module
  analog-rytm-mkii:<id> --lock-in RUNNING.store-lock.json --lock-out XX01.store-lock.json`. A new four-character label
  for every build; `ramSpare` 68 B or more. Images, lockfiles, reports and recordings stay outside Git.
- On the unit: a development base flashed once by hand (Transfer and YES, as any image). From then on test images
  RAM-boot over the link (`rytm_link.py ramboot IMAGE.syx --label XX01`, about 20 s, nothing written to the flash) and a
  power cycle brings the flashed base back. USB CONFIG: OVERBRIDGE for cases with sound.

## Run

```
rytm_test.py check CASE...                          # parse, print each timeline; touches nothing
rytm_test.py emu IMAGE.syx CASE... --emu DTBOOT     # emulator; --jobs 4
rytm_test.py unit CASE... --label FLSH --image IMAGE.syx --allow-state-change   # the unit; FLSH: the flashed label
```

A CASE is a `.case` file or a folder of them. Options: `--out DIR` (report folder), `--cache DIR` (snapshots and runs,
default `~/.cache/rytm-test`), `--refs DIR` (references, default under the cache), `--record` (write references),
`--note-channel` (the unit's AUTO CHANNEL, default 14). For the unit: `--label` is the *flashed* image's label, also
while another image runs from RAM; `--image` makes the runner check by CRC that the unit runs exactly that image (leave
it out to test what is flashed); `--allow-state-change` lets cases not marked `state: safe` run; `--boot-settle S` (the
first case starts no sooner than S seconds after the boot, default 6: the first note right after a boot can be silent,
on stock too); `--audio` (audio device name part, default `Analog Rytm`); `--port`.

Exit 0 when every case passes, 1 otherwise (a run that stopped part way reports the rest as skipped), 2 for a case
that cannot be read or a run refused before its first case. Ctrl-C leaves without a report. The report
folder gets `report.txt`, `report.json`, and per case every screen as a PNG and a `diff-*.png` for each screen
compare that found a difference.

The emulator run boots the image once, arms REMOTE CTRL by panel presses and saves a snapshot; each case resumes it,
so cases do not see each other and run in parallel. A `FAULT vector` or `BREAK` from dtboot makes the case an error.
Check every new image answers there before the unit sees it.

The unit run reads `ident` before each case and refuses a wrong label, a disarmed unit, a person at the unit or a
playing sequencer; stops at the first refusal (`person at the unit`, `not armed`, a wrong label, a playing unit) or a
timeout and skips the rest; sends `release` when it leaves, also on Ctrl-C, SIGTERM and SIGHUP (not on SIGKILL or a
pulled cable: a held key then stays held until a person presses one). It sends no STOP: a run stopped inside a case
that pressed PLAY leaves the sequencer playing the pattern the case changed; marks a case an error when the link's person or drop counters moved while it ran. A request that cannot
go at its time goes late and moves the rest of the case by as much (`late_ms` in the report). It never flashes or
resets. Cases run one after another on the state the last one left. A run that stops on `no reply` is run again.

## A case

Header lines, then steps; `#` starts a comment.

```
name: my-case            # default: the file's name
state: safe              # or changes (default): may alter what the unit has saved
start: home              # or as-is: home presses NO three times first
transport: stopped       # or any: the unit run refuses a playing unit otherwise
settle: 250              # ms before a capture that follows input
target: any              # or emu, unit: the other target logs NOT RUN
ignore: 0 0 128 8        # X Y W H no screen compare looks at; more after commas

key TRIG                 # a tap; key FUNC+YES is a chord, key DOWN x8 repeats
hold FUNC                # down until `release FUNC` or `release all`
nudge A +2               # exactly two steps of knob A (A-H, LEVEL), up to 31
nudge B +6 per 3         # 3 counts a step (1 to 8; AMP and FILTER pages)
enc LEVEL +1             # one raw count message, up to 127: menus, tempo
nudge LEVEL +21 per 6 x4 # xN (1 to 64) repeats a nudge or enc
wait 3500
screen up                # capture the screen under a name
mem m 0x417e32b8 1       # capture 1 to 1024 bytes
ident i                  # capture the link's ident
note BD                  # a MIDI note for a track: velocity 100, held 100 ms
pad BD down 100          # a pad as the panel plays it (BD to CB): down with a velocity 1 to 127, pressure 0 to 255, up alone
pad BD pressure 60       #   the link lets go of a pad it holds at the end. Needs a base with the link's `pad`
pad BD up
note SD 64 250           # velocity 1 to 127, held 10 to 10000 ms
cc 79 42                 # a controller (0 to 119) on the auto channel: the active track's
nrpn 1:20 64 0           # an NRPN on the auto channel as a controller sends it: CC 99, 98, 6 (and 38)
nrpn 1:20 64 ch2         # cc and nrpn take a last chN: that channel instead (a track that is not active)
midi fb begin            # what the Rytm sends on MIDI from here (a link answer marks the place)
midi fb end              # to here: its non-SysEx, non-real-time messages, over USB on both targets
emu key GLOBAL           # key, cc, nrpn, note or wait for the emulator alone; the unit keeps the time
emu press LFO 800        # holds a key on the emulator's panel 800 ms (target: emu); & does not wait for it
audio hit BD 1200        # record 1200 ms (20 to 30000) from here: a track, MAIN or IN
expect up != rest                    # two captures of one kind
expect up == ref                     # a screen's recorded reference (never `!=`, never mem)
expect up == rest region 0 9 128 55  # only inside X Y W H
expect m == 00                       # bytes, hex
expect i.armed == 1                  # an ident field: == != < > (text fields: == !=)
expect after.refused == before.refused
expect hit.len20 > 50                # a measure of a sound: == != < >
expect long.len20 > short.len20 + 50 # or another sound's measure, + or - a number
expect a.onset == b.onset within 3   # == and != take a tolerance
expect hit == ref                    # every measure against the recorded ones
expect fb has nrpn 1:20 100          # a parameter the Rytm sent: nrpn MSB:LSB or cc N, with or without the
expect fb lacks cc 74                # value (an NRPN's data entry, 0 to 127)
expect fb has nrpn 5:0 1 ch2         # a last chN: only on that channel (rytm-emu sends on the auto channel)
expect fb.count == 0                 # how many parameter messages: == != < >
expect fb has polyat 36 30           # a note on (note N [VELOCITY]) or poly pressure (polyat N [PRESSURE]) it sent
expect fb.polyat > 1                 # how many poly pressure messages (fb.notes: note ons): == != < >
```

Every case starts with `release` and ends with the up of every key still held, then `release`. References are kept
per target, `<refs>/<case folder>/<case>/<emu|unit>/NAME.pbm`, screens and sound measures only: a memory reference
would be a memory dump, so `mem` compares with bytes written in the case or another capture. They are captures of the
unit's screen and never enter Git. Every screen compare skips x 126-127, y 2-6, where bases before 21 Nov 2026 drew
the link's armed mark, so references recorded with it still pass. `--record` writes a reference only when the case
had no problem and every other check passed, and says when it replaced a different one; it still records whatever
the screen shows, so look at the PNGs before keeping a reference: one recorded from a wrong screen passes for ever.
An `expect` that could not be checked (a failed capture, a short reply, no reference) makes the case an error, never
a pass. A case with no `expect` passes when every request was answered, marked `(no checks)`.

## Writing cases

- Take each claim from the module's README and write the case that would fail if the claim were false. One `.case`
  per behaviour. A case sets everything it shows (tempo, track, page, parameters, by `cc` where the parameter has
  one), puts back what it changed, and its header says what it changes and what it ends on.
- Compare screens by `region`: the rest of the frame depends on kit, tempo and what ran before.
- A comparison with stock needs numbers measured on a link image without the module (the same core and storage
  layout), RAM-booted in the same session with the same case; an ordering alone often passes on stock too.
- Find a gesture on the emulator first and look at the screen it gives.
- Stock remembers where you were. Coming from another page, a page key reopens the page it showed last, a mod's
  page behind it included, and a list opens on the row it was left on. Reach a mod's page from a known page (press
  another page key first, and end the case back on the key's first page), count presses for the set under test
  (with LFO RND, the LFO key steps LFO, LFO RND, then a mod's page), and pick a list row from its top (`UP x40`,
  then `DOWN`). Otherwise a case passes once and fails on the second run (seen on a unit).
- Have the cases reviewed independently (the cases, the module's README and code, and this file; not your
  conclusions) before the unit run. Reviews found real faults each time: a STOP racing the last trig, a count the
  take could not reach, a header claiming a path the case never exercised.
- On the unit, run plain first: new screens come back as "no reference". Look at the PNGs, run with `--record`, then
  plain again to see it pass.

## MIDI out

A `midi` window holds what the Rytm sent between the link's answers to its two markers: on the emulator cut from
dtboot's USB stream, on the unit from what the link's port received (`rytm_link.py` keeps every non-SysEx message
in `heard`, from the start of each case). The Rytm sends a parameter only as GLOBAL > MIDI CONFIG > PORT CONFIG says.
rytm-emu's defaults are PARAM OUTPUT CC and ENCODER DEST INT, and a turn sent nothing until ENCODER DEST was
INT+EXT: set them with `emu key` steps (`link-midi-out.case`; GLOBAL opens on the row it was left on, REMOTE CTRL
after the boot recipe, so press UP first, or YES turns the link off). On a unit, OUTPUT TO must include USB; leave the
owner's settings alone. The auto channel's track sent on channel 14 on the emulator and on the track's own channel
on the unit, so check a parameter without its channel. An NRPN number is MSB:LSB as stock's MIDI implementation
lists it (FRQ 1:20).

## Timing the runner keeps

The link's turns take stock's per-knob filter ([LINK.md](LINK.md#turns)):

- `nudge` waits until the knob has rested 3 s since its last turn, sends 16 counts the other way, then all steps as
  one turn. One unit is one step where the divisor is 4 (NOT, TUN); `per 3` makes it one step on the AMP and FILTER
  pages. Check a new parameter's step with a `screen` first.
- A turn comes at least 300 ms after the last key change, a key change 100 ms after the last turn.
- With `hold FUNC` down, the first `nudge` after a plain turn sends a throw-away nudge first (the one stock drops). On
  the unit the runner reads stock's FUNC-turn byte (0x417e32b8) before each case with a FUNC nudge and compiles the
  case to match; a FUNC `nudge` after a raw `enc` is refused. Keep FUNC nudges away from a value's ends. FUNC inside
  a `key` chord does not count for a turn: use `hold`.

Not kept for you:

- Stock shows the page's name in the title bar for a few seconds after a page key, and the value overlay for about
  2.3 s after a turn (a `cc` shows none). A screen meant to equal another is taken `wait 3500` after a page key and
  `wait 3000` after a turn; a screen meant to show a turn `wait 750` after it.
- TRIG pressed on its own page shows its second page, kept into the next case: press another page key first. SMPL
  pressed on its own page toggles the knob and waveform views, and the view survives the case: press AMP first. A
  boot shows the knob view again.
- Read a parameter by its target (0x8000e5b0 + 84 x track + 2 x index) or smoother state (0x8000eeec + 168 x track +
  4 x index, 16.16), not its effective word: the scratch project may modulate it.
- Stock lists open on the row they were left on: press UP before counting down.
- Notes faster than about one each 250 ms: on a MKII a run of `note LT 127 20` / `wait 105` fell 650 ms behind and
  reached the unit bunched (PE WOMP, 29 Dec 2026). Each `audio` window lands to about 100 ms on the unit, so compare
  onsets inside one window, never across two.

## Sound

A `note` goes as plain USB MIDI on the auto channel, its number the track's index (BD 0 to CB 11). A `cc` sets a
parameter of the active track whatever it was, so a sound case sets every parameter it depends on first: AMP ATK 78,
HLD 79, DEC 80, OVR 81, DEL 82, REV 83, PAN 10, VOL 7; FILTER ATK 70, DEC 71, SUS 72, REL 73, FRQ 74, RES 75, TYP 76,
ENV 77. An `audio` window is cut from the Rytm's 12 USB audio channels at 48 kHz (MAIN L/R, eight voice outputs,
AUDIO IN L/R; RS and CP, MT and HT, CH and OH, CY and CB share an output): rytm-emu's `--usb-wav` on the emulator, the
OVERBRIDGE audio device on the unit.

Measures: `peak` and `rms` in dBFS; `hits`, the runs above 20 dB under the peak (25 ms under it ends one); `dips`, the
times the level falls 30 dB under the peak for 1 ms or more inside a hit and comes back within 20 ms; `gapmin` and
`gapmax` between dips; of the first hit `onset`, `attack`, `len20`, `len40` in ms (0.5 ms bins), and `pitch` in Hz. A
window that peaks under -70 dBFS has 0 hits. Check silence as `x.peak < y.peak - 40`. The report keeps each window as
a WAV (never in Git); a sound reference is the measures only, compared within `AUDIO_TOL`. The emulator's voices
follow the unit's only roughly, so a case that checks how long or how loud is `target: unit`. On the unit the
driver's time stamps place a window to a few ms; `rytm_audio.py`'s `Recorder` counts the zero blocks the driver
inserts.

## Sequencer gestures

Seen on rytm-emu and a MKII, 10 November 2026. The unit takes PLAY and STOP 20 to 70 ms after they are sent: send a
STOP 130 ms or more before the trig it must come before. The tempo popup covers y 13 to 49 only: compare it as
`region 40 15 88 33`. In GRID RECORDING: `hold FUNC`, `key Tn` places a lock trig; `hold Tn`, then `key RIGHT` or
`LEFT` opens MICRO TIMING and moves the trig 1/384 of a bar a press; `hold Tn`, `key RTRG` opens the retrig menu, a
second `key RTRG` sets RETRIG on, UP or DOWN steps the RATE. A trig condition: on the TRIG page hold the trig and
`nudge D +1 per 6` shows the value, a second locks 100 %, and `nudge D +N per 6` moves N places in the list; a
re-hold shows 100 % whatever is locked, so compare before the release (`region 95 9 33 19`). A sound lock's list
(hold the trig, turn LEVEL) moves one sound for 9 turns of 4 only 400 ms or more apart. `cc 94 127` mutes the active
track, `cc 94 0` unmutes it. Stopped, `hold BANK_A`, `key T2` selects A02, with its own kit and tempo. A case never
stores sounds: a pool sound it needs is stored by hand to the project's pool, and the header says which.

## FX track, scenes and performances

Seen on rytm-emu and a MKII, 15 November 2026 (`cases/filter-hz/`). `key FX` is a toggle: pressed on the FX track it
goes back to the drum track, and the unit keeps the choice into the next case, so select a drum track first (`hold
TRK`, `key BD`, `release TRK`, `key FX`). The FX track's auto-channel CCs: DELAY HPF 20, LPF 21; REVERB FRQ 26, HPF 28,
LPF 29. A key the link holds makes no long press: `hold SCNE` or `hold PERF` never opens the edit. Open it with FUNC +
pad: `key SCNE` (or `PERF`), `hold FUNC`, `key BD`, `release FUNC` opens scene (macro) 1's edit. In the edit, `key
LEFT x3`, `key RIGHT x2`, `key YES` clears that scene or macro (CLEARED shows): do it at the start and the end, so the
case can run again. Hold the pad and turn to lock: a scene's first nudge moves the value one step up from the track's,
a macro's starts at depth 0 and shows signed. Then `release BD`, `key SCNE` (edit off), `key SCNE` (mode off). In
GRID RECORDING, holding a trig and nudging locks the shown value first, the second nudge moves it; a re-held trig shows
no locked values until a knob turns; `key T1` takes the lock trig and its locks off. A value overlay stays about
2.3 s, so a case that turns knob after knob waits 3 s after each screen. Two `key AMP` back to back landed on COMP, not
on a module page behind it; `wait 500` between the keys worked (rytm-emu and a MKII, 5 December 2026).

## Rules on the unit

- The unit is the developer's: run on it only with their go for this run, and tell them beforehand how long, how
  many restarts (every RAM boot shows OS UPGRADE and restarts), hands off, a scratch project open, REMOTE CTRL on.
- RAM boot only for a test; never `flash` without the developer asking for it.
- A scratch project: an image with other modules than the flashed one has another storage layout, and stamps the
  project and every sound and kit it edits; the flashed OS then reads those module settings as zeros. Load no other
  project and never write to the +Drive.
- `a person is at the unit` or `not armed` stops the run. Do not retry: tell the developer and wait. If it stopped
  inside a case that plays, the sequencer is still running: the case's header says what to put back.

## Soak

The runner has no soak yet (test procedure step 8). Until it does, a soak is a script of your own on the link,
kept outside the repository: play a pattern with the module working on several tracks and its values changing,
read `ident` and the audio load (`load`, tenths of a percent) every 20 s, and run the module's main action and its
undo every 2 minutes while it plays, comparing the bytes it writes and puts back. Read memory in blocks of at most
128 bytes (`mem: out of range` above that). At the end compare the base's diagnostics log with its start, and stop
the sequencer. Leave the pages and lists as the cases expect them ([Writing cases](#writing-cases)).

First record, TURING 0.1.0-experimental beside eight sequencing modules on an MKII, OS 1.74 (image TM02, run by the
rig, 30 December 2026): 20 minutes, 58 readings with no link error, audio load 46.6 % mean and 46.7 % at most,
window peak 56.2 % at most, 10 bakes and 10 undos with the locks back exactly, no new diagnostics incident
([its TESTING.md](../../analog-rytm-mkii/modules/turing/TESTING.md), #3298).

## What a pass does not show

How a sound is beyond the measures (nobody listens), the panel's own pad scan (a `pad` starts at the UI queue, after it), LEDs, anything the
128 x 64 frame or the read bytes do not hold, timing finer than about one UI frame, a power cycle, project save and
load, the +Drive and an external clock. An emulator pass is not hardware evidence. Write what the runner measured into
the module's TESTING.md as the rig's report, on the named image, labelled as run by the rig, not by a person, and list
what it could not cover.

## Not tested

The references hold for the kit, pattern and tempo they were recorded on; a pass after a power cycle or on another
kit was not tried. A `cc` followed at once by a `nudge` of the same knob; that note k plays track k for tracks other
than the BD; a sound reference (`== ref`) on the unit.
