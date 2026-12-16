# Analog Four MKII parameter locks and modulation routes, 16 December 2026

[Issue #2608](https://github.com/repeat98/modwerk/issues/2608) affects the first modules that use the base’s parameter locks and modulation destinations. Euclid Notes uses neither.

## Stage 1

I compiled `core-a4/rows.c` and `core-a4/dests.c` from the cumulative base at `79bcbe41e` with m68k-elf GCC 16.2.0. I used the Analog Four MKII device flags and the additions from `elekloader/base.json`. I compared the disassembly with a second build that disabled `fold-mem-offsets` and checked that building with the updated recipe yielded those same two corrected objects byte for byte.

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| Parameter lock | A store can miss the intended value field | Compare both compiled copies of the store in `rows.c` | Pass. The stack-relative offset changes from −130 to +46 before the array index. |
| Modulation destination | A route can retain a stale code | Compare the store in `core_dst_push_routes` | Pass. The stack-relative offset changes from −148 to +40 before the array index. |
| Base recipe | A rebuild could lose the flag | Run `python3 -B -m unittest discover -s sdk/tests -p test_machine_base.py` | Pass. The new regression failed before the change. All 56 tests passed afterward. |
| Full base and Euclid Notes | Generated code size can move other sections | Build and link the OS 1.56 image and exercise both features | Not run. No local OS 1.56 file or Analog Four MKII was available. |

Corrected object SHA-256 prefixes are `a878a0f80e4c` for `rows.o` and `967b2d73a977` for `dests.o`. The shipped base binding is unchanged. Before release the maintainer needs to build and bind the actual image and run the complete procedure on that image.

## Stage 2

No unit results. On the named release candidate, check at least two different parameter locks and two different modulation routes, save and reload the project and verify each value and destination on the unit.
