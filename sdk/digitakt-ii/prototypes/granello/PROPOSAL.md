# Granello on the Digitakt II USB machine base

Granello is a stereo granular SRC machine for a project sample. It uses the shared SAMPLE registration, the native sample pool and mixer, and the sequencer's existing SIZE and POS paths.

## Shared base dependency

The shared base review covers Granello (proposed type 7) and ONESHOT XF (type 10) together as a follow-up to 0.4.1. Analog Drums (type 8) and LOOP (type 9) keep their slots. The base work lives in `codex/dt2-shared-machine-slots` and targets `base/digitakt-ii-next`. The Granello source and tests here build a separate USB package for `MODWERK_DT2_MACHINE_PREVIEW=2`.

The maintainer proposed SIZE on C and POS on E and asked whether the earlier Granula work is still active. [Issue #3137 discussion](https://github.com/repeat98/modwerk/issues/3137#issuecomment-8159143671)

The emulator confirmed that C and E locks are present in `ev_frame_params` and that the POS LFO appears in the outgoing DSP position. The player uses the former for the locked anchor and the latter for modulation. New grains follow the modulated origin while active grains retain their original cursor. [Parameter frame check](README.md#native-parameter-lock-and-lfo-check)

## Hardware qualification

The [USB preview test record](usb/TESTING.md) covers the exact package, the paired replay with all four machines loaded, and the controller rollback test. Use the same package and a matching receiver to test on a Digitakt II. Start with a stereo sample and check scan in both directions, freeze and retrigger, SIZE and POS locks, unlocked fallback and live POS modulation. Exercise short grains and sample endpoints, then check kit recall, DSP load with several voices, physical USB and rollback with the other packages loaded. [Digitakt II preview procedure](../../../machines/digitakt-ii/README.md#usb-machine-preview-for-developers)
