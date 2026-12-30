# Digikit in Modwerk

[digikit by Em D - https://github.com/ElekLabs/digikit](https://github.com/ElekLabs/digikit)

Em D and the Digikit contributors published firmware tools, an emulator and
research that Modwerk used. Some code came through Elekloader. Other work used
Digikit to run tests or drew on its published findings.

## What came through Elekloader

On 4 October 2026 Modwerk [imported Elekloader’s Python tools](https://github.com/repeat98/modwerk/commit/4e782ebd473a1190f201f1641198e5338ed9f451)
with [their notice](https://github.com/repeat98/modwerk/blob/0a6f0fa0c290f683f31cc28af170f10334b0839a/vendor/elekloader/NOTICE#L14-L24).
The paths below are relative to [the imported `elekloader/` directory](https://github.com/repeat98/modwerk/tree/0a6f0fa0c290f683f31cc28af170f10334b0839a/vendor/elekloader/elekloader).
The source links show matching earlier work. The exact Digikit checkout used by Elekloader is unknown.

| Imported file | Original work |
| --- | --- |
| `codec/elz.py` | Em D’s [section decompressor](https://github.com/ElekLabs/digikit/blob/72faa59049f172cf2229b4861f358b21adfe0f79/dt2/elz.py). |
| `codec/aplib.py` | Em D’s [bitstream assembly](https://github.com/ElekLabs/digikit/blob/72faa59049f172cf2229b4861f358b21adfe0f79/dt2/aplib.py#L96-L127) and [reference decoder and self-test](https://github.com/ElekLabs/digikit/blob/72faa59049f172cf2229b4861f358b21adfe0f79/dt2/aplib.py#L142-L204). irpina added the match finder and compressed output. |
| `codec/transport.py` | Em D’s [transport encoding and checksums](https://github.com/ElekLabs/digikit/blob/72faa59049f172cf2229b4861f358b21adfe0f79/dt2/build.py#L45-L91) and [SysEx framing](https://github.com/ElekLabs/digikit/blob/72faa59049f172cf2229b4861f358b21adfe0f79/dt2/build.py#L154-L216), with changes by irpina. |
| `isa/coldfire.py` | irpina’s [ColdFire decoder](https://github.com/elekloader/digiemu/blob/152ea65f073877f08f240c8ab7d9355667202069/emu/cfisa.py) in Digiemu, a fork of Digikit. |

The [first browser reader](https://github.com/repeat98/modwerk/commit/876b722693e68a0d6abef1b4cc56e5f67c41682a)
also credited Digikit and Elekloader alongside Marcel Bierling’s
[elektron-firmware-tool](https://github.com/mischa85/elektron-firmware-tool) for the container and SysEx format.
repeat98 [ported irpina’s decoder to TypeScript](https://github.com/repeat98/modwerk/commit/a43d220faed1f9a94beb47192e8124a2494b84a2).
[Elekloader took that port back](https://github.com/elekloader/elekloader/blob/0487e717ce40f6659fc516c0632723fec5b1dd6a/js/src/isa/coldfire.ts#L1-L8).
Modwerk [adopted the TypeScript kit](https://github.com/repeat98/modwerk/commit/ef1ae2645a46796b947b1b7cc40dd2781bb6b845) on 6 October.

On 28 October Modwerk replaced the [TypeScript](https://github.com/repeat98/modwerk/commit/b88bd114ebe271f93c8b140976a29b1c90a47eba)
and [Python](https://github.com/repeat98/modwerk/commit/acdf6566d0750ddc78e32017b4b6b434e3bc98bf)
implementations, keeping the formats and testing compatibility against earlier outputs.
The corresponding files today are in the [browser codec](../../src/engine/elektron/codec)
and [Python codec](../firmware_codec/README.md). See the [builder history](ELEKLOADER.md#firmware-builders)
for the November changes.

The [September Digikit snapshot](https://github.com/ElekLabs/digikit/blob/72faa59049f172cf2229b4861f358b21adfe0f79/README.md#L224-L226)
and [Elekloader’s notice](../../vendor/licenses/elekloader.txt) identify the earlier Python code as GPL-2.0-or-later.
The notice also records the TypeScript kit’s use under GPLv3.
Digikit [changed its licence on 12 October](https://github.com/ElekLabs/digikit/commit/25719350f80e51b89d3a1075679409b6fcc4a24d).
Check the licence and [attribution terms](https://github.com/ElekLabs/digikit/blob/5c75513fc8c7d4ddbcc7050c4a305b21c445a161/NOTICE) of the revision you use.

## Research and emulator runs

Digikit is an external project by Em D and contributors. [Digiemu’s authors](https://github.com/elekloader/digiemu/blob/c1b5735835923e328f8b4950d6ba927875e5b669/README.md#L293-L302)
identify Digikit `a5643ba` as their starting point. The [capture guide](../../docs/MODULE_UI_CAPTURES.md)
pins Digiemu for Digitakt and Digitone. The [Model:Cycles tests](../../docs/verification/2026-11-23-model-cycles-base.md)
also used Digiemu. The [Syntakt research](../machines/syntakt/README.md) cites its Syntakt port.

Digitakt II contributors used Digikit to capture and test [Chord Arp](../digitakt-ii/modules/chord-arp/TESTING.md),
[Euclidean Scale](../digitakt-ii/modules/euclidean-scale/TESTING.md) and [Mute Latch](../digitakt-ii/modules/mute-latch/media/capture.json).
[Track Names](../digitakt-ii/modules/track-names/media/capture.json) used toonst’s Digikit fork.

- **Digitakt and Digitone.** The [first profiles](https://github.com/repeat98/modwerk/commit/7f4e378f7acff88375c036dd9ce48657d7626bd6)
  credited Digikit and Elekloader together for memory research. Elekloader documents the original 128 KiB area in its
  [Digitakt](https://github.com/elekloader/elekloader/blob/e4d8ba84841900db78144030a991e1d69816b6a4/elekloader/devices/digitakt_mk1.py#L17)
  and [Digitone](https://github.com/elekloader/elekloader/blob/e4d8ba84841900db78144030a991e1d69816b6a4/elekloader/devices/digitone_mk1.py#L29) profiles.
- **Digitone II.** The [OS 1.12 record](../../docs/DIGITONE_II_OS_RESEARCH.md) cites Digikit’s container analysis,
  memory map, panel codes and the ColdFire tools used to test boot, memory and menus.
- **Digitakt II.** Digikit provided the emulator for [sequencer and project tests](../machines/digitakt-ii/elekloader/modwerk/README.md),
  [machine experiments](../machines/digitakt-ii/elekloader/modwerk/MACHINES.md) and [render probes](../../docs/verification/2026-11-14-digitakt-ii-render-probe.md).
  Its work on DSP render order and track buses informed the [pre-send proposal](../../docs/verification/2026-11-10-digitakt-ii-pre-send-render.md).
  The [effects budget](../../docs/verification/2026-11-25-digitakt-ii-fx-slot.md) used Digikit’s cycle estimates.
  The [later idle measurement](../../docs/verification/2026-12-10-digitakt-ii-insert-fx.md) came from a physical Digitakt II.

When recording new work, link the original author and revision beside the finding, tool run or imported code.
Keep upstream notices intact and identify what you measured separately.
