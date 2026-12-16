# Elekloader contributions to Modwerk

Modwerk maintains the releases below. A package’s author field alone does not describe the history of the code it contains.
The people who wrote the earlier cores, shared hooks and builders are credited here.
The import records list the original paths and SHA-256 digests at import. Later Modwerk
changes have their own commits. The package links identify the exact files served.

## Cores

- **Digitakt II** · irpina wrote the original core. Toon Stegen (toonst) added the
  [1.1 work](core-dt2-source-0df8409.json). On [8 December 2026](https://github.com/repeat98/modwerk/commit/efd4814727ba5b0d065616d56e41b4b991c638f1)
  Modwerk replaced the frame, LED, PERSONALIZE, firmware, row and storage sources in
  [core-dt2](../machines/digitakt-ii/elekloader/core-dt2) and the SDK header, retaining
  the event interface and saved formats. The [USB build](modwerk-base-digitakt-ii-2026-12-16-boot-animation.json)
  is `7747115e`.
- **Analog Rytm MKII** · irpina and Iced-Cream wrote [core-ar2 0.7](core-ar2-source-fb58292.json).
  The [page, machine and load headers](core-ar2-headers-fb58292.json) and
  [storage header](core-ar2-store-header-769d9aa.json) have separate records.
  On [28 November 2026](https://github.com/repeat98/modwerk/commit/80d98c2a8ec56ee05cdb6bae6020ef040651a472)
  Modwerk replaced [core-ar2](../machines/analog-rytm-mkii/elekloader/core-ar2) and
  the headers, keeping the interfaces and storage format. This history covers
  [plain `1ff3ad57`, send-bus `9e3a63be` and voices `93c5cf27`](elekloader-modwerk-base-analog-rytm-mkii-2026-11-06.json).
- **Model:Cycles** · drumkilla wrote [core-mc 0.3](core-mc-source-f20ffda.json) on
  irpina’s hook bus. On [28 November 2026](https://github.com/repeat98/modwerk/commit/871513319b948060c731023e8af9b228244e7681)
  Modwerk replaced the [boot hook, firmware symbols and recipe](../machines/model-cycles/elekloader/core-mc)
  and the C and assembly headers. The [full lock-file build](elekloader-modwerk-base-model-cycles-2026-12-01-full-lock-file.json)
  is `6ecdd4b9`.
- **Octatrack** · Modwerk [imported](https://github.com/repeat98/modwerk/commit/607cb058fc13f3739691b082f962b0f574fb102a)
  irpina’s [core-ot 0.3.1](core-ot-source-3b31ef3.json) on 28 November 2026 and
  [replaced it later that day](https://github.com/repeat98/modwerk/commit/ab3387d6035928f1a874e69acb44bb82db690a77).
  The [file map](../machines/octatrack/elekloader/core/README.md) connects the original
  boot copier, hook bus, draw gate and recipe to their current paths.

## Shared hooks

On [28 November 2026](https://github.com/repeat98/modwerk/commit/a30af9c70ddb2a1bf1ee12ead325fa1e86293535)
Modwerk replaced the shared assembly under each machine’s `elekloader/core/`, keeping
the hook interfaces. The machine import records above pin the original files in
Elekloader’s `mods/core/`.

| File | Elekloader contributors | Machines |
| --- | --- | --- |
| `core.s` | irpina’s boot copier and event bus, with revisions by toonst, Iced-Cream, Simon Johansson and durchgemacht | Digitakt II, Analog Rytm MKII, Model:Cycles |
| `settings.s` | toonst, irpina and Simon Johansson | Digitakt II and Analog Rytm MKII |
| `render.s` | toonst | Analog Rytm MKII |
| `fast.s` | toonst | Digitakt II |

## Firmware builders

irpina and contributors built Elekloader’s [TypeScript kit](https://github.com/elekloader/elekloader/tree/3b31ef3c0e43c810e3acd0be6257e2484b20fc40/js)
and [Python SDK](https://github.com/elekloader/elekloader/tree/3b31ef3c0e43c810e3acd0be6257e2484b20fc40/elekloader).
Modwerk used the kit in the browser and the Python tools to build packages.
On [27 November 2026](https://github.com/repeat98/modwerk/commit/1f7a21a85f52f4fbf9cf474d2ce9d5362f8cde58)
Modwerk switched to the [in-tree TypeScript builder](../../src/engine/elektron),
keeping the worker protocol, catalog, package and firmware formats. On
[28 November 2026](https://github.com/repeat98/modwerk/commit/2e33d1c6a75dfd9ff62a3d55ade13fc940e11c49)
Modwerk added the [Python builder](../firmware_builder) with compatible device
profiles, packaging, linking and patching. The [Python file map](../firmware_builder/README.md)
and TypeScript headers identify the corresponding Elekloader sources at the kit revision. The [Digikit history](DIGIKIT.md)
traces Em D’s compression and SysEx code through Elekloader, irpina’s changes
and the ColdFire decoder from the Digiemu fork. The [original notice](../../vendor/licenses/elekloader.txt)
records the direction of the TypeScript ColdFire port.

## Recording a package

Commit the package before setting `source.commit`. Verify that `git show <commit>:<path>`
has the recorded SHA-256. A build revision can predate the package file. Keep the
original source import and any later replacement commits separate from that download link.
