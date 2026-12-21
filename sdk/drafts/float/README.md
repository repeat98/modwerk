# DRSYNTH · 0.1.0-experimental

An original four-voice synth inspired by Ableton's Drift. It has no link to Ableton and none of its code. It was
called FLOAT: the module id, the FL signature, the file names and the rest of these notes keep that name, so tracks
made with it keep working. The build number is on the bottom line of the SRC page, such as "V11" beside the name.

Native DSP and ColdFire draft plus a separate computer preview. Private emulator build only. No package for a released base.

## Native Dusk milestone

Run `python3 -B verify_native.py` from this folder with m68k-elf GCC, a host C/C++
compiler and the pinned Octabam DSP tools built outside Git (npm run upstream:tools,
then build dsp_asm and dsp56kEmu in that checkout). The script builds a fresh voice
harness unless passed --host, checks the controller and compares the assembled DSP against a floating-point model.
The private base checkout must include the FLOAT ledger change. Set FLOAT_SDK to its
absolute sdk folder, ELEKLOADER_DSP56300 to the patched vendor/dsp56300 directory
and ELEKLOADER_DSP_ASM to its built dsp_asm. Run python3 -B verify_chain.py for both
cores. It uses the SDK's resident engine harness and the real Analog BD source.

For the private ABI 10 package, build the unbound development twin and generate its
standard controller rows first. Use the same board options for both builds.

```sh
python3 -B build_native.py --symbols "$EMPTY/symbols.json" \
  --policies "$ROWS/controller-policies.json" --output "$NEW"
```

Rebuild the development twin with --controller-layout "$EMPTY/symbols.json" and
--controller-policies "$NEW/controller-policies.json". Use its MAIN.raw with the
DSP emulator only. Keep all artifacts outside Git. Never flash this build.

The unit plays four voices, each with two oscillators (sine, triangle, saw, pulse), shared
noise, a resonant two-pole low-pass and its own drift.

- SRC: PTCH, OCT1, OCT2, FREQ, RES, ENV (how far the filter envelope moves the cutoff, either way).
  These six take parameter locks and scenes.
- Hold FUNC on SRC for NOIS, LEV1, LEV2, FATK, FDEC, FSUS. With a trig or scene held the knobs lock SRC as usual.
  This replaces stock's FUNC + knob jumps on this page.
- FUNC + SRC opens three more pages. LEFT and RIGHT turn them (the number is beside MACHINE); SRC steps on, then leaves:
  1. oscillators: WAV1, SHAP, LEV1, WAV2, DET (cents), LEV2. SHAP bends any wave the way a pulse's width does
  2. filter envelope: FATK, FDEC, FSUS, FREL, then NOIS and DRFT
  3. character: HPF (high-pass for the whole sound, 20 Hz to 5 kHz, off at 0), PMOD (the filter envelope moves the pitch,
     up to four octaves either way), VOIC (POLY, MONO, UNI), KEY (higher notes open the filter envelope further;
     nothing changes at or below note 36, or once the envelope has fallen to zero. It works with ENV centred too),
     GLID (ms) and TUNE (semitones, oscillator 2)
- MONO plays the newest key and goes back to the one before it when you let go. UNI does the same with all four voices
  on the note, 4 and 10 cents apart. A step's chord then plays its lowest note.
- Volume is the track's AMP page: every voice fades in by ATK and out by REL on its own, locks included. REL at INF,
  where a new track starts, is a short tail of about 0.3 s. There is no decay or sustain.
- DRSYNTH plays on one track of a Part at a time. Picking it on a second one shows DRSYNTH IS ON T1 (its track).
- A note starts one frame (0.36 ms) after its trig, so its start does not add to the frame every track's step falls in.
- A chord's notes start one after another, 0.36 ms apart, which spreads the work of starting them.
- PTCH transposes everything, sounding notes included. Five steps are a semitone.
- The same note again takes the voice still fading from it. Two copies would partly cancel each other.
- In CHROMATIC trig mode up to four keys hold as a chord, with the pattern stopped or playing. STOP silences.
- Live recording puts the chord on one trig: keys struck within 50 ms, or added to held keys within the same step.
  PTCH's lock holds the lowest note, the step's unused lock byte 30 the notes above it, so copying, pasting and
  clearing the trig carry the chord. The panel shows only the lowest note. Recorded notes last 600 ms, not as long as
  the keys were held. Any two notes fit, three within an octave, four within 11 semitones, and eight common four-note
  chords with the octave on top; a wider chord is stored without its highest notes. MIDI records one note.
- AMP's envelope belongs to the whole track. It starts with a note from silence and stays open while notes sound;
  restarting it at every key cut into the others. So the first note from silence passes both attacks and
  starts softer than the knob says. An LFO or scene on ATK or REL does not reach the voices' own fades.
- A sample slot's trig quantize does not delay FLOAT's keys.

An LFO on PTCH is ignored. A pitch lock that equals the knob's own value plays the knob's note.
The setup pages take no locks. One FLOAT a Part.

The setup pages' 18 values sit in Part bytes of the same track that belong to NEIGHBOR, THRU and PICKUP
and that stock shows as "---" (`setting_at` in `machine.c`). Stock's check of a Part allows 0 to 127 there,
with or without FLOAT installed. Each is kept as its difference from the starting value, and cleared when the
track leaves FLOAT.

`gen_tables.py` writes `tables.h`. `voice.asm` documents the record the controller sends.

## Computer preview

The default saw and pulse start slightly detuned. Play A D G J together for Cmaj7,
open FREQ, and turn up DRFT to hear the sustained notes move against each other.

## Build and play

Use Node 24, the repository's npm ci and Zig 0.13.0 on PATH (or set ZIG to its executable).
Run these from this directory. The output prefix must be in an existing folder outside Git.

```sh
node build.mjs /tmp/float-preview
node test-preview.mjs /tmp/float-preview.html
node test-preview.mjs /tmp/float-preview.html --file
```

Open the HTML in Chrome, press Start audio, then use the displayed keys.
Connect MIDI requests browser permission for note input. All input ports listen
on all channels. Same channel and note share an identity across ports.
Use Escape to silence everything. If the browser restricts local files,
serve the HTML and float-worklet.js together on localhost from a dedicated folder. The local HTML embeds the same worklet as a data URL.

- SRC 1 controls pitch, oscillator 1 shape, oscillator balance, cutoff, resonance and drift.
  Shape moves sine toward triangle, triangle toward saw and saw toward sine.
  On pulse it changes width. DRFT adds independent slow pitch motion, tuning offsets,
  filter variation and envelope timing variation.
- SRC 2 selects waveforms and sets oscillator 2 interval and fine tuning, noise and glide.
- SRC 3 sets independent filter ADSR timing and level, bipolar amount and key tracking.
- Load Dusk or open FLOAT.html#dusk for a low saw/sine patch. It transposes both oscillators
  down an octave. The preset uses a 36% sine mix, 81 Hz base cutoff, light drift and a
  fast filter sweep. Its shape, filter response and gain are approximations. The demo
  ending in -Dusk.wav plays the four chords an octave higher on the keyboard to compensate.
- AMP adds computer-only decay, sustain and velocity depth alongside attack, hold and
  release. These times are independent of stock timing.
- The editor saves settings in browser storage when available. Hold 1–4 panel keys within
  11 semitones, press Capture held chord, release and toggle Play chord. Capture is temporary.
  The shape index is private to this preview. It must never be written to a hardware pattern.

## What must happen before hardware

The private base adds feature 16 to site 5 after Analog BD. It reserves 264 X words
on each core from 0x3700 to 0x3807 for voice state, scratch and expanded parameters. USB streaming starts at 0x3840. This needs owner review,
including the FL signature, signal routing, resource measurements, lease and controller
policy. The draft does not register a production recipe. Check the combined set and
removal, then measure both cores under load against FLEX before qualifying a release.

Also pending are Part switch and copy handling, sample-accurate note delivery,
recording on native step events, modulation, scene and lock handling, and safe storage
for the third page. A third display alone supplies no extra Part bytes. Verify all
18 values across copy, save, reload, reboot and removal before making persistence claims.
The proposed third SRC press is scoped to FLOAT tracks. There are no installed UI hooks yet.
