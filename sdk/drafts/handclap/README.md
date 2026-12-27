# HANDCLAP

A short cluster of hand strikes over a tuned noise tail. The first prototype runs on a computer. It cannot yet be selected on an Octatrack.

Run `python3 -B reference.py /tmp/handclap.wav` from this folder. Listen for the default three strikes, a tight solo hit, a loose group and a high ringing clap. Each is one trig. The output is mono 16-bit PCM at 44.1 kHz.

## Planned controls

Double-tap the audio track key, select HANDCLAP and press YES. On SRC, try increasing CLPS from one to four and turning SPRD up slowly. TONE brightens the impact, SNAP accents it, BODY brings out the palm resonance and DEC extends the decay.

Press FUNC + SRC for SRC SETUP. PITC tunes the body and RES narrows its resonance. RAND varies the spacing, AIR adds treble and TAIL sets the noise after the last strike. FIXD repeats the same hit. The host model takes all settings at the start of a hit.

## Integration

Target the shared ot_machines chooser with a dedicated setup page. Keep custom SETUP values away from stock FLEX playback flags. The current dsp_track_source chain in sdk/machines/octatrack/dsp-sites.json admits only Analog BD. A live DSP implementation needs its own approved feature, controller and memory allocation. Never use Analog BD's allocation.
