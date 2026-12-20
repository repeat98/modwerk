# Johnson Johnson 0.1.0-experimental

## Host

Run `python3 -B verify.py`, `python3 -B generate.py --check` and `python3 -B perf.py` from this folder. The host checks use synthetic stream inputs. The ColdFire clock tests exercise swing, the seven track speeds, tempo-scaled frame deltas, transport reset and all 4,096 pairs of track and cycle lengths. The map test compares 49,920 positions to the assembled DSP.

## Hardware

Not yet tested. Pending checks include the seven voices, menu and live map, locks, scenes, independent tracks, transport, load, saved project and power cycle.
