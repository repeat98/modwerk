# Digitakt II Midiverb checks

## 12 December 2026 · local USB package

The experimental MVRB package built in memory at 59,552 bytes. Its SHA-256 was `6f5b1be4c5c3af47d3e3ab120134380eba2dd992f9cce768986260240a27832e`. The loader allocates 11,796 bytes for code, 37,412 for initialized data and 1,536 for zeroed scratch in its 64 KiB slot. Each instance has 35,520 bytes of private state. This includes all 15,608 16-bit delay words.

After the [one-time bank import](README.md#local-bank-for-the-developer-build), run these from the repository root with Node 24, Python 3 and a host C compiler with AddressSanitizer and UndefinedBehaviorSanitizer. Selache uses the pinned toolchain from the repository. The tests generate their headers and executables in temporary directories.

```sh
npm run selache:build
python3 -B sdk/digitakt-ii/midiverb/tests/host_test.py
python3 -B sdk/digitakt-ii/midiverb/tests/sel_vectors.py --quick --sets 1,3 --blocks 64 --limit 175000
python3 -B sdk/digitakt-ii/midiverb/tests/sel_vectors.py --quick --limit 175000
for program in 54 76 143
do
  python3 -B sdk/digitakt-ii/midiverb/tests/sel_vectors.py --sets 1 --program "$program" --limit 175000
done
```

- The host and the integer reference agreed on the output hashes of all 225 programs for 1,024 blocks each, both at full LEVL and MIX and with fractional modulation through MIX zero. The delay wraps during each case. The 240-change run with fades and simulated kills matched too. Decoding the packed table reproduced all 225 reference hashes.
- After the one-time bank import, the generator ran independently of the reference checkout and refused a wrong digest. The rebuilt package matched the original SHA-256. A paired controller and sound-chip simulation verified all 59,456 payload bytes in the slot and acknowledged Undo. The short host suite passed again.
- All four sanitizer runs passed. Two instances rendered separately and interleaved for 1,560 blocks each gave matching hashes, including changes while preparing a program, independent resets and a simulated kill. The test starts each run with different junk in the states. The dispatcher must render tracks sequentially because decoding and sorting each use shared scratch within a call. Work carried across blocks is private.
- SHARC simulation used the 16-bit ring in L1 and the effect code, constants and shared scratch in L2. The compiler emitted no SIMD regions. The 64-block modulation sweep matched the host for all 225 programs and peaked at 139,690 simulated cycles at index 143. All indices here are zero-based, independent of the PROG label.
- The 256-block SHARC runs matched the host for all 225 programs at full LEVL and MIX and again with modulation. The 60-change run and all 225 packed program hashes also matched. Observed peaks were 130,903 cycles at full settings, 139,690 with modulation and 136,466 during the switch run.
- Targeted SHARC runs of 1,024 blocks each matched through delay wrap. Index 54 has the longest run of reads and peaked at 137,762 cycles. Index 76 has 60 compiled elements and peaked at 141,202 cycles. Index 143 exercises both LFOs and peaked at 139,587 cycles.

EMUCLK measures individual effect calls in this simulation. It excludes the dispatcher, other tracks and stock rendering. Timing changes with code placement and the hardware cache. The cycle price remains provisional. The model covers the Octatrack program arithmetic using the Digitakt II block size and selector. It does not establish that the instruments sound identical.

## Digitakt II over USB

On [the development builds](../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md), the package transferred independently, received an acknowledgement from the DSP and returned to an empty set on Undo. With controller `11b8e192` in RAM, the Delay and Reverb slots accepted two different programs after playback. The third pick was refused. The header showed the new insert values, but the stock widget drew unrelated symbols below. On controller `f2422041` the FX page showed program 2 and MV2 after the header cleared and after leaving and reopening FX.

The 48 kHz stereo USB output of the scratch loop reached exact zero 1.12 seconds after the start of the two-send tail capture. All 192,000 samples in the following two seconds were zero. Three separate recordings with one or two Midiverbs each repeated exactly at a one-second offset during playback. These checks cover only that loop and the digital path. A repeating artifact would also repeat exactly.

The local engine produced zero output from reset for one second of silence at LEVL 64 on all 225 programs. On MV1 program 1 at full MIX, a five-second 1 kHz sine at −36 dBFS peak gave a residual 22.5 dB below the tone at LEVL 32 and 29.6 dB below it at 64. At −6 dBFS peak the same comparison went from 46.4 to 35.7 dB below the tone. Measured over the last second after subtracting DC and the 1 kHz component, this includes harmonics and interpolation images. It does not measure broadband hiss. No level-matched original Alesis unit was available for comparison.

For a decay comparison, the host played a −30 dBFS peak synthetic pluck through MV1 program 28 at full MIX. The 220, 440 and 1,100 Hz partials had relative amplitudes of 1, 0.36 and 0.15 with a 200 ms exponential decay. With each return matched to −23 dBFS RMS from 50 to 400 ms after onset, power above 6.5 kHz measured −60.39, −65.50 and −68.52 dBFS respectively at LEVL 32, 64 and 96 from 550 to 1,050 ms after onset. This is the energy of the entire high band, including any desired effect sound.

A temporary comparison build filtered only the wet outputs at 24 kHz, averaging the current sample with the previous filtered output and rounding toward zero. It left the feedback path and program bank alone. At LEVL 64 the high band of the same matched pluck fell from −65.50 to −74.00 dBFS. The SHARC simulator and host agreed across 225 programs for 64 blocks with modulation, peaking at 141,386 cycles. The [USB update and Undo](../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md#replacing-just-the-sound-code) kept Mackity live. After comparison the owner chose the unchanged reference sound. Only that engine is in the beta.

A one-second 1 kHz burst at −18 dBFS peak, LEVL 64, left a residual in five FEX programs after the tail. After 22 seconds FEX 3, 4 and 62 had a constant offset. FEX 9 and 15 had an alternating component at −72.5 dBFS RMS after subtracting DC. Test those programs separately before release. The remaining MV1 tails reached silence by 24 seconds. MV2 was silent in the tenth second. No gate or change to the original arithmetic was applied.

All 13 effects including Midiverb survived a +Drive restore on a warm restart with controller `f2422041`. Removing Midiverb and using Undo restored its engine in that set. The test ended with an empty inventory again. Two stock controls on the scratch track had to be restored after a warm restart. See [the full result](../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md#whole-set-on-the-unit).

On controller `3fe36c4e` in RAM, loading a second scratch project restored A04 track 16 to MV2 program 3. Removing the package left the missing-insert message. Turning B and F and reinstalling brought back the same panel. Loading the first project restored stock. See [the unit record](../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md#two-saved-projects-and-an-absent-insert).

## Still to check on a unit

- Try a track and a send in a disposable project. Check dry passthrough, wet return, modulation, changes between all three banks and the transition between tracks with different settings.
- Measure worst block load when cycling programs, including MV2 chorus and flange. Where the load guard admits a second instance, combine two different programs and check both tails. Check a third pick is refused safely.
- Save again with an absent effect and another assignment edited. Confirm locks and send levels after reinstall and cold startup.

The automated engine tests do not establish listening quality, persistent storage or recovery.
