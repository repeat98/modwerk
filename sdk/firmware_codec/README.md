# Firmware codec credits

The original Elekloader tools used Em D’s Digikit compression and transport code,
with changes by irpina, and irpina’s ColdFire decoder from the Digiemu fork.
See [Digikit in Modwerk](../imports/DIGIKIT.md) for the original sources, the
TypeScript port and the October 2026 replacements. These notes sit beside the
Python files because Octatrack builds pin their exact bytes.

| Python | [Browser codec](../../src/engine/elektron/codec) | Earlier work |
| --- | --- | --- |
| `elz.py` | `depack.ts` | Em D’s section decompressor |
| `aplib.py` | `pack.ts` | Em D’s bitstream routines and irpina’s compressor |
| `transport.py` | `transport.ts` | Em D’s SysEx encoders and checksums, with changes by irpina |
| `coldfire.py` | `coldfire.ts` and `coldfire-kit.ts` | irpina’s instruction decoder |

The [separate browser codec](../../src/engine/aplib.ts) credits Marcel Bierling’s
MIT-licensed elektron-firmware-tool.
