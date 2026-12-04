# Master Thru testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## On the unit

**4 December 2026, MKI, OS 1.40C, base `ddb56b72`, prototype trial `a48f2bce` (the page only), RAM trial over USB, rolled back.** Reported by the developer (@takuhito-bit) from the unit's screen:

- With MASTER TRACK on, T8 → PLAYBACK opens the page (stock shows nothing there).
- INAB and INCD read as on a THRU track; the controls are named INAB, VOL, PAN, INCD, VOL, PAN, inside their frames.
- INAB > VOL > PAN and INCD > VOL > PAN are linked by stock's arrows.
- VOL and PAN show -64..+63 with 0 at the centre, as AMP's BAL.
- The knobs change their values, and a trig held while turning one takes a lock.

The trial's log: no crash, stall, freeze or skipped track (`device.mjs try` verdict).

**4 December 2026, MKI, OS 1.40C, base `ddb56b72`, prototype trial `07c177fc` (both pages, still no DSP part), RAM trial over USB, rolled back.** Reported by the developer from the unit:

- With MASTER TRACK on, T8 → AMP opens the page (stock shows nothing there), and its knobs turn.
- Moving the envelope knobs, and locking them on T8's trigs, changed nothing heard in the master's mix. So stock's AMP stage leaves the master alone with these slots set (they are stock's ATK, HOLD, REL, VOL, BAL and XVOL slots of T8), as Master Thru's design needs.

The trial's log: no crash, stall, freeze or skipped track.

An earlier trial the same day (`9f8e33d6`, built on FLEX's page) opened the page with numbers for INAB and names that crowded their frames; that is why the page is now THRU's.

Not tested: T1–T7's PLAYBACK and AMP pages and T8's with MASTER TRACK off under this build (the detour returns stock's path for them), LFOs on these slots, scenes, saving and reloading a project, the sound (no DSP part yet).

## Stock flows

Not tested beyond the above.

## Performance

Not measured. The page is built once, on the first PLAYBACK press on the master; nothing runs per frame.
