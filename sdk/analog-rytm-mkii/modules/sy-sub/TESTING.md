# SY SUB: tests

## Host tests

`tools/run_host_test.sh` builds `ss_dsp.c` for the computer and runs `tools/host_test.c`: 30 checks, all passing on build SB11. They cover:

- **pitch**: note 60 at TUN 64 is C2, −12 is C1, and TUN holds at −24;
- **punch**: PNCH 127 starts four octaves up, and SWP sets how fast it returns;
- **drop**: DRP falls exactly one octave (0.5000000 of the note) and holds there, with no drop at engine value 0;
- **phase lock**: every layer starts at the zero crossing;
- **bounds**: peak 0.85 of full scale at every CORE, MOD and GRIT setting, never clipped, and DC under 0.005;
- **FM**: FM 2:1 keeps the pitch, with inharmonic energy under −80 dB;
- **REESE**: it leaves the subs steady (0.014 dB) while beating above;
- **GRIT**: TUBE, FUZZ and FOLD sit within 0.94 dB of each other and add nothing below the subs;
- **locks**: locking several knobs at once makes no step;
- **glide**: the fixed glide reaches the next note within 60 ms;
- **gate**: the AMP gate holds through the hit.

Aliasing, for information only: the worst is FOLD at full GRIT near 270 Hz, at −46 dB.

## On a unit

All of this ran on the author's Analog Rytm MKII, OS 1.74, from RAM, on the Modwerk base dev build d90eb8a9. The flash kept SK03. SB11 is this source: SB10 with the author's sound as the knob defaults.

- **SB01 (slot 34):** the page showed only A TUN, D SWP, E (type), G PCH and H LEV. Slot 34's stock page has only those knobs, so the module moved to slot 35 for testing.
- **SB02 to SB11 (slot 35):** all eight knobs show on the SYNTH page, and tapping E steps TUBE, FUZZ and FOLD (seen on the screen).
- **Listening:** the author's own reports, not measured. Each build changed with what they asked for:
  - the subs added;
  - the square sub darkened;
  - the triangle sub moved down to two octaves below the note;
  - DRP added;
  - the PCH and DRP ranges set;
  - the retrig click removed (SB10: "Ya no se oye");
  - the author's settings made the defaults (SB11, booted but not listened to again).
- **CPU:** not measured while SY SUB played. With the unit at rest, the Rytm's meter read 40.5 % on average.
- **Not tested:** saving and reloading a kit, sound locks of every knob, several SY SUB tracks at once, and a stock-flow comparison.
