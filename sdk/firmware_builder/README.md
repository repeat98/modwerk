# Python firmware builder credits

Modwerk used the Python SDK by irpina and the Elekloader contributors to build
packages. The [Modwerk builder](https://github.com/repeat98/modwerk/commit/2e33d1c6a75dfd9ff62a3d55ade13fc940e11c49)
was added on 28 November 2026. It preserves the package and firmware formats and
provides the device profiles, build tools and linker in this tree.

These files correspond to the same relative paths in
[Elekloader’s Python SDK at the pinned kit revision](https://github.com/elekloader/elekloader/tree/3b31ef3c0e43c810e3acd0be6257e2484b20fc40/elekloader).
The Octatrack recipes pin the Python source bytes, so this file keeps attribution
beside those inputs.

| Component | Files in both trees |
| --- | --- |
| Profile lookup | `devices/__init__.py` |
| Analog profiles | `devices/analog_four_mk2.py`, `devices/analog_rytm_mk2.py` |
| Digi profiles | `devices/digitakt_mk1.py`, `devices/digitakt_mk2.py`, `devices/digitone_mk1.py` |
| Other profiles | `devices/model_cycles.py`, `devices/model_samples.py`, `devices/octatrack.py` |
| OS containers and format selection | `elek.py`, `syx.py`, `formats.py` |
| Package format, storage and DSP payloads | `elemod.py`, `store.py`, `dsp.py` |
| Building and reading object files | `mkmod.py`, `sdk/build.py`, `sdk/elf.py`, `sdk/octabam.py` |
| Linking and patching | `link.py`, `patch.py` |

The `codec/` and `isa/` modules here expose [firmware_codec](../firmware_codec/README.md).
The [Digikit file history](../imports/DIGIKIT.md) links each earlier implementation.
The [original notice](../../vendor/licenses/elekloader.txt) credits Em D’s Digikit
compression and transport work, irpina’s changes and the ColdFire decoder.
See also the [browser builder and core history](../imports/ELEKLOADER.md).
