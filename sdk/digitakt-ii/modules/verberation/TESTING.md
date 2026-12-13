# Verberation 0.1.0-experimental on Digitakt II

## Software

Run `python3 -B sdk/digitakt-ii/verberation/tests/simulator.py` from the repository root after `npm run selache:build`. Host and SHARC simulator matched on all ten SDK vectors, including changing controls, full scale, timing changes and reuse over NaNs. No nonfinite outputs.

## On the unit

Not tested. The connected unit identified as release base 0.3.0, set e7c906c9. This base has no slot 15. No trial or save performed.

On a matching development image, use a scratch kit. Compare the dry track, insert and all three sends against stock. Test each knob at both ends, locks, LFOs, gate reopening on repeated hits, mode changes, two different tracks plus a send, working kit recall, missing package fallback and Undo. Check changes between patterns and idle tails for clicks. Stage save and restart tests separately with permission.

## Performance

Not measured on hardware. Compare matched playback against the stock DT2 reverb and stress the most expensive settings with moving controls. SPRING REV is the Octatrack design target. Its cycle counts are not directly comparable across processors.
