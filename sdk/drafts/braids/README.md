# Braids

Braids is Mutable Instruments' open-source macro oscillator, by Emilie Gillet, brought to the Octatrack: simple synths, yet very versatile, from virtual analog to FM, wavetables, vowels, Karplus-Strong strings, drums and noise. Each model is shaped with a handful of controls, which fit the six knobs of an Octatrack page very well.

**Many models are light: they use only 7 to 8 percent of the CPU per track.**

Not affiliated with or endorsed by Mutable Instruments.

## Controls

- **PTCH**: The note: 64 is C4, a semitone a detent, one octave each way. FUNC + turn jumps an octave.
- **MODL**: The synthesis model. RIGHT on the machine list, or a double tap of the track key, opens the list.
- **TIMB**: The model's first tone control.
- **COLR**: The model's second tone control.
- **ENV**: How much the envelope moves TIMB or COLR, -64 to +63.
- **OCT**: Octave.
- **EDST**: Where ENV goes.
- **PENV**: Pitch drop on each trig.
- **FINE**: Fine tuning.

ENV and PENV fall with the AMP page's RELEASE; played from the keys it works as a decay.

## CPU per track

A sample track is about 4 percent. Measured on one MKI with a private build of the same oscillator.

- Light, 7 to 8 percent: CSAW, CLKN, SQSB, SAW3, TOY, VOSM, FM, FBFM, WTFM, WTBL, WMAP, TWNQ, QPSK
- Medium, 9 to 10 percent: SWSQ, MORF, BUZZ, SWSB, SQSY, SWSY, SQR3, TRI3, SIN3, RING, SWRM, COMB, ZLPF, ZPKF, ZBPF,
  ZHPF, VOWL, BOWD, BLOW, WLIN, WTX4, NOIS, PRTC
- Heavy, 11 to 16 percent: FOLD, VFOF, HARM, PLUK, FLUT, BELL, DRUM, KICK, CYMB, SNAR, CLOU

## Building

`python3 generate.py` rebuilds braids_core.s from braids_machine.c. The braids_*.s files are the upstream C++
(github.com/pichenettes/eurorack, commit 08460a6) with the speed changes in engine/aligera.py, compiled by
`python3 engine/regen.py <eurorack>`, which needs m68k-linux-gnu-g++ (not in Modwerk's tool image).
