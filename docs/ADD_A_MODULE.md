# Add or port a module

For contributors and their coding agents: read this, then your machine's section. Open the other module documents, field references, only when a step links to one.

Start with the [developer workflow and distribution context](DEVELOPER_WORKFLOW.md) for submission, release verification, report handling and catalogue boundaries. Instruments without an SDK follow [Add a machine](ADD_A_MACHINE.md) before module scaffolding.

For an existing published module, start with [author updates](MODULE_AUTHOR_UPDATES.md). Telling a coding agent “fix issue <link>” in your fork starts the guided fix, version, hardware-test and release flow. Device reviewers or repository maintainers approve first releases; registered authors can publish their own later updates after checks pass.

## Read the guide for your category first

Every module follows [the guide for its category](module-guides/README.md): effects, machines, playback, scenes, MIDI & USB, system or standalone. They say how a module must behave beside parameter locks, LFOs, scenes, saved projects and other modules, and anything that acts in time follows [sequencing.md](module-guides/sequencing.md): the instrument's own transport, tempo, track speed and swing, never a clock of your own. `npm run module:doctor -- <id>` checks the integration points a program can see.

## Choose your path

| You want to | Go to | Start with |
| --- | --- | --- |
| Port an octabam module | [Octatrack](#octatrack) | the module's folder in octabam at an exact commit |
| Write a new Octatrack module | [Octatrack](#octatrack) | `npm run module:new -- my-filter --kind dsp --author <github-login>` (`--kind coldfire` for a CPU module), then `npm run module:dev -- my-filter` to hear it ([the fast loop](#the-fast-loop)); DSP gates import `sdk/octatrack/tools/dsp_gate.py`; an Airwindows port adds `--port airwindows --upstream <folder>` ([how](../sdk/templates/dsp-port/README.md)) |
| Bring an elekloader mod to Digitakt or Digitone | [Digitakt and Digitone](#digitakt-and-digitone) | the author's released `.elemod` files |
| Write a new Digitakt or Digitone mod | [Digitakt and Digitone](#digitakt-and-digitone) | `npm run module:new -- my-mod --machine digitakt --author <github-login>` |
| Write or port an Analog Rytm MKII mod | [the Rytm guide](../sdk/machines/analog-rytm-mkii/README.md) | `npm run module:new -- my-mod --machine analog-rytm-mkii --author <github-login>` |
| Write or list a Zoom MS-70CDR effect | [Zoom MultiStomp](#zoom-multistomp) | "Create an effect" in [the MS-70CDR guide](../sdk/machines/zoom-ms-70cdr/README.md#create-an-effect) |

## Rules that always apply

- Never commit firmware, extracted stock code or tables, memory dumps, emulator cards or built images. Firmware stays on your computer. Stock code is referenced by address, length and SHA-256 and copied from each user's own OS file when they build.
- Keep every author's credit and full licence text. Pin ported source to an exact commit. Both module contracts accept an optional `author.contributors` array of `{ "github": "handle", "name": "Display name" }` entries (`name` is optional). Each appears on its own line below the primary author; describe their contribution in `author.credits` and the README. List only people whose work is in the module; thank others, such as someone who investigated a port, in the README or the release notes. This attribution does not grant module ownership, report access or release authority; those continue to use the primary author and declared maintainers.
- Ask the author first. Before you change the code, behaviour or wording of a module that names someone else as its author, get their OK on GitHub or Discord and link it in the pull request ([Ask the author first](DEVELOPER_WORKFLOW.md#ask-the-author-first)). When you import someone's module, @mention them on the pull request (or open an issue on their repository) before it merges. Say what was imported or changed and give them a chance to review: Modwerk lists them as the author, and users bring their problems to them. The licence may not require it; do it anyway.
- Code or behaviour changes inside a module folder need a higher semantic `version` in its manifest, and the same version in `sdk/catalog.json` once listed. Documentation/media/prose-only edits need a version bump only when requesting automatic author publication.
- No module depends on another. Each builds, installs and works when it is the only module chosen: no `requires`, no hooks into another module's code, no "needs X" selection rule, no pull request stacked on another module's. Shared code goes into the base or the shared SDK first, or the features ship as one module. Review refuses a dependent module, with no exception ([cross-compatibility](module-guides/README.md#cross-compatibility)).
- One module per pull request. An assigned device reviewer or repository maintainer approves the first release. Later scoped updates can use automatic author publication after evidence verification and required checks.

## Persistence and multiple instances

For every stateful module, saving and reload/reboot survival are
essential acceptance checks. Always exercise multiple simultaneous instances
with different settings: different tracks, both FX slots when supported and
both DSP cores when applicable. Verify that editing, replacing or resetting one
instance does not change another.

Check Part save/reload, project save/load/reload and a restart with volatile RAM
discarded, retaining only the card and battery-backed RAM. After each operation,
verify every instance's machine/FX assignment, sample or engine selection,
parameters and usable audio. Include a saved baseline followed by unsaved edits
so reload must restore the expected baseline. An emulator that explicitly loads
the project after a fresh boot proves project loading, not power-cycle survival.
Bind results to the exact source/image and record physical reboot evidence
separately; failures or unavailable paths remain explicit qualification gaps.

Every byte an Octatrack module stores in a Part must be one stock's Part check
accepts on its own: 0 to 127 in an unused slot, or inside the stock range of the
slot it reuses. The check runs when the module is not there: at power-on, before
the base has the kept modules back, and on a unit without the module. One refused
byte drops the whole bank (every track STATIC, no trigs; VECTOR, #1533). A wrapper
around the check does not help then.

## Setup

- Node 24 (see `.nvmrc`), then `npm ci`. This is all you need for documentation, metadata and the website.
- Octatrack native work also needs Python 3.12+, Docker and your own Octatrack OS 1.40C update file, kept outside the repository. Build the pinned toolchain image once ([command](ELEMOD_SOURCE_BUILDS.md#build-isolation)). In WSL, Docker Desktop's `credsStore` (rewritten on reconnect) fails it with "error getting credentials": set `DOCKER_CONFIG` to your own folder whose `config.json` is `{}`. After `usermod -aG docker`, restart running agent sessions.

## The fast loop

Keep unqualified Octatrack work under `sdk/drafts/<id>/`, with its draft
release notes in `CHANGELOG.json`; `npm run module:new` starts it there. Every
folder in `sdk/octatrack/modules/` is validated for publication even when absent
from `sdk/catalog.json`, so a draft there blocks catalogue generation for
everyone. List it there with `npm run module:list` ([step 4](#octatrack))
only when the publication requirements are met. A listed module's update
waits as a draft PR, where CI and `pr:ready -- --draft` warn about its missing
evidence; marking it ready requires it.

**Hear it.** `npm run module:dev -- <id>` builds the module from its source and
runs a timed hardware test in RAM. It restores the starting set at the end or on
Ctrl-C. To install and save a package, use `npm run device -- install FILE`.
`--watch` rebuilds and tests again on every save. `--build-only` stops at the package,
written outside the checkout. `--pick T1:FX2` selects the effect at the start of
each test. The test fails if the selection does not take. The runner stages a draft
where the builders look and uses the site’s package builder. A listed effect
builds byte for byte as published once `modules:generate` has run (the package takes its name from it). A draft effect gets its page
from its manifest (stepped knobs show numbers until it is listed) and generous
DSP figures; give `--cycles` and `--state` once measured. It needs the unit on
a Modwerk base with the USB bridge ([driving the Octatrack](OCTATRACK_DRIVING.md)),
`m68k-elf` binutils for ColdFire code and Octabam's `dsp_asm` for DSP code
(`npm run upstream:tools`, then `make setup-mac` or `make setup-linux` in
that octabam checkout), and
no firmware. Hooks, entry points and state: [OCTATRACK_API.md](OCTATRACK_API.md).
A draft of C alone (`package.c` and `runtime.json`, no DSP code or ColdFire units)
has "nothing to build" here: build it with `python3 -B sdk/runtime/loader/build.py
<draft>/package.c --subscribe EVENT:FN:ORDER -o <id>.mwrm`, then `npm run device -- test <id>.mwrm`.
A crash, DSP stall, frozen UI or skipped track in the unit's log fails the
check (exit 1) and restores the previous set before any save.
`npm run device -- do diaglog` shows it, each incident with its boot and
seconds since.

**Two tiers.** `module:doctor -- --draft <id>` judges a draft as experimental:
the checks needed for a hardware test (category, DSP sources, cross-compatibility,
UI claims, the board claim) must be green, and the release lines read as still
to do (○). Share an experimental draft as a branch; a tester runs
`npm run module:dev -- <id>` on it. `--draft <id> --release` judges every line,
as listing it does.

### Host tests

A test that needs no firmware, unit or emulator goes in the module's folder as
`test_*.py`, at any depth. It runs with no arguments from the checkout root
(`python3 -B FILE`) and skips with `unittest.skipUnless` when a tool is missing.
`module:doctor -- <id>` runs them (a draft's as a release line), and
`npm run sdk:check` runs every listed module's on each pull request. Name an
emulator or hardware script otherwise, such as `emulator_test.py`.
Run this after every edit: no firmware, no module code run.

```sh
npm run modules:generate                      # regenerate the catalog from the module folders
npm run check -- --base origin/main            # scopes docs to metadata/provenance; code runs the full app suite
npm run module:doctor -- <id>                 # fits every workflow? each gap and its fix
npm run module:doctor -- --draft <id>         # the same for sdk/drafts/<id>/ (plain <id> says "No module named")
npm run modules:check -- --base origin/main   # version and publication rules for the folders you changed
npm run modules:compat -- <id>                # Octatrack: installs beside every other active module and the base? each clash and its fix (unlisted or a draft: --with <id>)
```

## What CI runs

- **Documentation-only pull requests:** licence, generated catalogue, release-note coverage, module contract, tutorial and screenshot-provenance validation, plus the catalogue tests (`src/catalog`), which check the guides' links. No full application test suite, bundle, Windows runner or native compiler.
- **Application or behaviour changes:** the full `npm run check` (lint, tests, types, build).
- **Only a pull request that changes module source, the module build or the committed packages:** the Docker compile that must reproduce the committed packages. Changes to module folders or their path handling also run the Windows check. These are the same inputs the release uses to decide whether to rebuild the modules.
- **After the merge:** the release verifies the merge approval, re-verifies the generated files, licences and module records, then type-checks and bundles what the pull request already tested. It rebuilds the modules only if module inputs changed.

## Optional creator support

Once your module is in the reviewed catalog, you can link your own Ko-fi page without changing its source or publishing a new module version. On Modwerk, open **Your account → Developer account**, verify the author/maintainer GitHub identity, claim the module, and save its HTTPS Ko-fi profile URL in **Developer workspace → Your Ko-fi page**. Visitors can then click the small cup beside your name to open an embedded tip dialog. Support links are stored per module ID. See [the developer workspace](DEVELOPER_WORKSPACE.md) for ownership rules.

## Release notes (required for every fix and module version)

Every module fix includes its changelog entry in the same PR, never after it. Before publishing a new module or version, add an entry to the module's file in `src/community/module-changelogs/`, named by its community ID: the module ID on the Octatrack (`euclid.json`), machine and ID on Digitakt and Digitone (`digitakt-digihealth.json`, `digitone-digihealth.json`). Keep earlier entries: the file is the module's list of releases. `npm run check` combines these files into the generated `src/community/module-changelogs.json`, so two module PRs never edit the same file. The module page's Changelog tab shows the notes.

```json
{
  "version": "0.1.5-experimental",
  "date": "2026-10-08",
  "changes": ["Fixes the step lights staying lit after STOP (#123)."]
}
```

Use the exact catalog/manifest version and the source-update date (`YYYY-MM-DD`). An optional `sourceCommit` is a full 40-character repository commit SHA; omit it until the referenced commit exists. Write for the people who play the module: they read these notes on the module page and in the update email. Use at most five lines, each one plain sentence of at most 200 characters about what changed for them: a new feature, a fixed bug with its issue number, a changed control, something to redo after updating. “Updated module” is not enough. A first release lists the version it ships, not the versions players never had; a port keeps upstream's history. Leave out how it was done, measurements, addresses, internal names, test evidence or status and owner waivers; they belong in the pull request and the verification record (`npm run check` refuses test status). When players need to know a limit, add one line that starts with `Known issue:` in plain words, for example `Known issue: three heavy tracks can crackle.` For an imported release, say in a few words whether upstream changed the module or Modwerk only repackaged it.

```json
{
  "version": "0.3.1-experimental",
  "date": "2026-10-23",
  "changes": [
    "Fixes the Octatrack freezing while POLY8 plays (#646). When the CPU runs short, POLY8 now drops voices: release tails first, then the oldest notes.",
    "Uses much less CPU on the beta base. The sound is unchanged.",
    "Known issue: how many voices play at once depends on your base."
  ]
}
```

`npm run check -- --base origin/main` and `npm run build` reject missing, duplicate or malformed notes, unknown module IDs and entries past five lines or 200 characters a line. Notes live outside module source folders so adding them does not invalidate retained qualification records or trigger native compilation.

The published release inventory includes these notes. A published version emails the module's followers, eligible prior downloaders included, in the daily module digest (on by default; members can unfollow or opt out), whatever a legacy `announce` flag says. Equal-version media or documentation edits and superseded inventories announce nothing. Before pushing a module update, the coding agent tells the maintainer in chat that publication will email followers as their preferences say; a push alone sends no mail.

Documentation/media-only fixes add a clearly marked documentation-only or media-only note to the current entry in the same PR. Every new version, a deliberately published metadata-only one included, has its own entry.

## Documentation-only updates

Local module `README.md`, `TESTING.md` and `CPU.md` can be edited without updating import checksums. Their recorded hashes remain import history. Code, licences, archived snapshots and preserved `upstream/` documentation retain exact checksums. `npm run sdk:imports:check` applies this on documentation PRs, as the SDK check does at publication.

Fixing the README, tutorial, captions or screenshots of a module that has its qualification record needs none of the heavy steps: no version bump, rebuilt packages, fresh approval or Docker compile in CI when only README, Markdown, `media/`, `presentation/` or `evidence/` files change. Compiled packages bind to the module’s code fingerprint (`moduleSourceFingerprint` in `scripts/module-source.mjs`), which ignores those files and the manifest’s prose (`presentation`, `access`, `controls`, `tests`, `media`, and on Digitakt, Digitone, Rytm and Four the credited names and `compatibility.conflicts`). Any other manifest field, the `evidence` block included, still needs a greater version, so record a new hardware run in `TESTING.md`, `evidence/*.json` and `tests.summary`; older native evidence can also bind the thumbnail, so replace it through the [shared preview artwork path](#module-thumbnail-style). Open a normal pull request and run `npm run check -- --base origin/main`. The frozen baseline modules, `cc-map` and `previewvol` keep their older exact-folder rules (see [retained evidence](MODULE_QUALIFICATION.md#risk-based-update-checks--3-october-2026)).

For imported files outside the three editable local guides, refresh affected `vendoredSha256` records in `sdk/imports/` after reviewed media or attribution edits, and record the local update while preserving upstream source fingerprints. Instrument capture checks must select `otUi` media; audio previews share the media list.

## What a finished module contains

Its folder, `sdk/<platform>/modules/<id>/`, holds:

- the source and its native declaration: `manifest.py` on the Octatrack, `build.json` on Digitakt and Digitone (a Zoom effect's source stays in its author's repository);
- the manifest, `octamod.module.json` on the Octatrack or `modwerk.module.json` on Digitakt, Digitone and the Zoom pedals. It lists every control, how to reach the module on the unit, compatibility and conflicts, resource gauges, test evidence, licence and media;
- `README.md` with the sections Overview, Controls, Usage, Compatibility and limitations, Tests and measurements, Authorship and licences, and Screens and audio. It also has a tutorial of at least three steps (set it up and select it, use one control, hear the result and stop or bypass it), which must match the manifest;
- `TESTING.md` with the commands, the exact source revision and every result;
- `LICENSE` with every author's terms;
- `media/` with real black-and-white screenshots of where the module is selected and of its control pages, and their provenance in `capture.json`. A module that draws nothing of its own gives `access.noUiReason` instead ([rule](MODULE_UI_CAPTURES.md#manifest-contract));
- an original 320×192 SVG thumbnail: `presentation/thumbnail.svg` on the Octatrack, `media/thumbnail.svg` on the elemod machines, where `npm run pr:ready` refuses the template's placeholder.

The checks reject missing sections, coloured screenshots and a version that did not increase. They cannot tell whether the documentation is true; a device reviewer or repository maintainer reviews first releases and registered authors verify their scoped updates.

## Module thumbnail style

The library shows the module's [sleeve](MODULE_SLEEVES.md), not this thumbnail;
draw both to that recipe so they stay consistent.

- Use a `320×192` viewBox, the shared dark preview surface (or transparency in
  the preview component), and the faint grid at y=52/97/142 and x=64/128/192/256.
- Use the module/category `--signal` accent from the shared styles. Primary,
  secondary and ghost strokes follow the existing widths and opacity levels;
  use the shared dot and rhythm classes for filled marks.
- Draw a clear signal, routing, rhythm or control diagram that explains the
  module. Keep it readable at card size, with quiet space around the drawing.
- Use small monospace labels with the shared letter spacing. The preview
  already carries the module title; avoid oversized repeated titles, unrelated
  colours, heavy frames, decorative badges and generic placeholder waveforms.
- Keep diagrams conceptual. They must not imply measured audio, processor
  load, hardware verification or instrument-screen authenticity.

Native qualification fingerprints and owner-approved updates' `sourceSha256`
include `presentation/thumbnail.svg`; the package fingerprint and performance
stamp do not. Changing it makes `modules:generate` fail with "does not cover
this exact native source": change the displayed art in its sleeve
and keep the bound file; never rewrite evidence hashes
for art. They read text with Git's LF endings, so CRLF on Windows matches CI.

## Screenshot walkthroughs

Make the gallery a short usage tutorial for every machine: two to five
essential images in find/enable → control example → expected result and
stop/reset/bypass order. Each caption is one short sentence (about 20 words)
naming the one or two buttons or encoders that matter and what they do, with
one thing to try. Controls & defaults below the gallery lists every control, so
label inventories and fixture descriptions do not belong in a caption.
Keep alt text about the visible screen and reserve extra pages for supplementary
screenshots. Read the complete gallery as a first-time user and follow the
[screenshot caption standard](MODULE_UI_CAPTURES.md#write-a-short-screenshot-walkthrough).

A module that makes or changes sound can also carry one short [audio preview](MODULE_AUDIO_PREVIEWS.md): an isolated sample comparison or an explicitly requested musical phrase that makes its controls audible.

## Octatrack base and USB lifecycle

New Octatrack development must deliver the browser-built base and USB module
lifecycle alongside its card build. Plan common companions before writing
code: stock FX, Analog BD and common custom machines/effects, on both DSP
cores. Record shared hook/data ownership, contiguous P/X/Y placement, live
stock tenants and fixed/instance cycle costs. A native composition or a
standalone package that links is not completion.

Release evidence must cover the exact source-built browser/runtime packages,
regeneration, base compatibility and truthful inventory,
installation, the self-test of the running set, save verification, replacement/removal, missing-module
fallback and distinct instances through Part/project reload and physical
reboot where applicable. Give hardware steps and record actual results;
emulator/host tests do not fill missing hardware qualification. With
`npm run device -- serve` running, `npm run device:qualify -- --writes-ok
--testing-entry run.md <package>` installs the package, places it alone on
each DSP core (a machine through the machine list, playing, its render read
against its CPU price) and then beside itself on every track, sweeps its knobs, switches
Parts and banks, optionally soaks (`--soak`) and crashes on purpose
(`--crash`), restores the Part and removes the package. It writes what it saw,
with the package's SHA-256, as an entry to paste into TESTING.md. The
self-test is the session's `selftest` step while the package is installed;
listening, the power cycle and persistence stay yours. Preserve the
previous approved download while preparing candidates.

**The same run without saving.** With `npm run device -- serve --share
/tmp/modwerk-share.sock` running, `npm run device:test -- --testing-entry
run.md <package>` runs that exercise on one package in
RAM (`npm run device -- test FILE`) and rolls it back at the
end, so the card's set and the flashed base's modules stay as they were and
it needs no `--writes-ok`. It also reads the self-test with the package
installed and checks that the inventory at the end equals the one before; it
has no crash test. Its entry lists what it leaves for the developer at the
unit. It is the agent's own test before a developer gets a build
(`/modwerk-test-on-unit`); a release still needs `device:qualify`.

**A private USB package of a draft.** `npm run module:dev -- <id> --build-only`
builds it ([the fast loop](#the-fast-loop)); it refuses a machine module, whose
package the site's builder makes (`octatrack:module-packages`). Its `Gate` must be
`modules/<id>/verify.py`: the schema takes only `tools/` or `modules/` paths.

**Growing a stock table over USB.** A runtime package carries no `TableGrow`
(`sdk/runtime/loader/build.py --octabam` refuses `tables`). Keep the grown
table in the module's own unit instead: zero placeholders that `StockCopy`
fills from the guarded stock entries at install, your entries after them,
and a `SymbolRef` on every stock reference to the table. One stock copy
spans at most 32 bytes (`SITE_BYTES` in `loader.h`), so split a longer table
into chunks with their own symbols. Card builds take the same growth as
`TableGrow`: Modwerk's card builder accepts a stock copy only where it
replays instructions a detour displaced, and refuses table copies at import.
Elekloader's port runs a manifest as `octabam_<name>`, so a manifest can
pick the form by `__name__` (`sdk/octatrack/modules/dejavu/manifest.py`).

**No `Keep` over USB.** A runtime package and a stock-hook controller package
refuse `keeps`, as they refuse `requires`, `tables`, DRAM regions, overrides
and caves (`sdk/runtime/loader/build.py`, `module-adapters/stock_hook_controllers.py`).
List the stock words your code relies on as `stockGuards` in the module's
import record and assert them in your own builder. No tool checks those notes
at install (Sidechain Compressor 0.2.4).

**Your own code may match stock.** No scan refuses a package whose instructions
coincide with the stock OS. A stock copy's source must pass the machine glue's
`modwerk_machine_patchable` bounds; an identical span in protected bootloader
storage is refused even for copying ([source-bound reconstruction](OCTATRACK_RECONSTRUCTION.md)).

A new module version rebuilds its USB package in the same pull request:
`npm run octatrack:module-packages` with the m68k-elf toolchain on PATH,
then `-- --check` until every
package says identical. Without a toolchain (CI) `--check` still fails on a
package older than the catalogue. A deliberate lag names the catalogue version
in `lagsBehind` and the reason with its issue in `lagReason`, which the module
page and sync dialog show, so write it for players; remove both when
the package is rebuilt. The standalone and table recipes in
`sdk/machines/octatrack/module-adapters/` pin whole shared files (the engine
asset JSON, the remix tools, `module_packages.py`, the Elekloader checkout),
so any import of rebuilt packages can stop the full run on them. Re-pin only
the asset hashes that moved; `--check` must then call every package identical.
`sdk/runtime/loader/build.py` and `module_packages.py` are base inputs too
(`src/engine/assets/octatrack-base-sources.json`): a change to how packages are
published goes in the host wrapper `scripts/octatrack-module-packages.py`.
In the toolchain image set `ELEKLOADER_DSP_ASM`; restore old versions it deletes.

**C/assembly USB source recipes.** A package row's `sourceRecipe` opts into `scripts/source-runtime-package.py`. Its `base` declares only reviewed `imports` (export names) and `runOrigin`; identity, package hash and addresses are read from the committed base at each build, never embedded as runtime identity guards. `python3 -B scripts/source-runtime-package.py --recipe <runtime-build.json> --check` rebuilds and validates without writing output. Reconstruction review pins authored module inputs, explicitly compiled shared units and the linked image with only linker-proven import words normalized; `baseImports` pins those words' offsets, names and addends. Other SDK/base inputs remain in build provenance. Compatible base changes need no recipe recapture; missing/non-runtime exports, changed authored code or overlapping reconstruction spans still fail. Capture with a private original OS is a separate review step, not a scan waiver.

**A first release on an owner approval** (`sdk/approvals/<id>-build-approval.json`, which only the owner writes).
It binds the native source hash: every file in the folder but `octamod.module.json`, `media/`, Markdown and licences,
so `evidence/performance.json`, the thumbnail and `manifest.py` are final before the owner signs. Without it
`modules:generate` refuses the module, and the package builder takes the display name from the generated documents:
folder complete, approval, `modules:generate`, then the package. List the module in `module-qualification.test.ts`'s owner-approved releases and `resource-indicators.test.ts`'s
exceptions. A module back after removal counts as new: one changelog entry. Taking an id off `REMOVED_MODULE_IDS`
moves `src/catalog/modules.ts`, which Tape Echo's and Euclid's standalone recipes pin.

A newly developed module selectable in beta module sets must have a working
USB path: the card composer and its card-only approvals were removed on
12 November 2026. An unavoidable compatibility limit needs its actual
resource/ownership reason and explicit owner review. This does not
assert that pending loader ABI work (ABI 7), shared machine registration,
table support or hooked DSP work is released: those adapters and new bases
remain private staging until their checks and qualification are complete. See
the [loader compatibility guide](../sdk/machines/octatrack/elekloader/README.md#runtime-compatibility-and-the-card-builder).

## Octatrack

1. **Create the folder.**
   - *Porting:* copy the module's files from octabam at an exact commit into the draft `npm run module:new` makes (`sdk/drafts/<id>/`), the author's originals it depends on under `upstream/`. Record each with its source path and SHA-256 in the draft's `import-record.json`, which `module:list` moves to `sdk/imports/` (example: `sidechain-compressor-f80ecfe.json`). Add the licence to `sdk/octabam/licenses/manifest.json`, then run `npm run licenses:generate`.
   - *New:* `npm run module:new` creates the draft in `sdk/drafts/<id>/`. Keep its effect ID (the base assigns one), and replace `verify.py`, which fails on purpose until you do.
   - Either way, read the traps in [octabam's AGENTS.md](../sdk/octabam/AGENTS.md) before writing DSP or ColdFire code. The DSP assembler silently mis-encodes some instructions, and several of these traps assemble cleanly into the wrong machine code.
2. **Fill in the manifest** from [the template](../public/module-repository.example.json): every control, the access steps, compatibility and conflicts. The [gauges](MODULE_RESOURCE_GAUGES.md) and [`tests.qualification`](MODULE_QUALIFICATION.md) come from the evidence (step 3).
3. **Measure and test.**
   - Record the worst-case cycles for each processor and the exact memory regions and totals. New FX should aim for DSP cost in the same ballpark as worst-case stock SPRING REV, measured under matched conditions on both cores ([the design target](MODULE_QUALIFICATION.md#worst-case-cycle-counts)).
   - For an effect, also check how it sounds: aliasing, clipping, DC and idle behaviour (`npm run fx:audit`, [effects guide](module-guides/effects.md#sound-quality)). Paste the table into TESTING.md, or write "not tested". No gate in CI runs it.
   - Name its CPU price in `resources.cpuPrice`, measured on a unit: what one playing track of a machine adds (`npm run device -- do`, `guard`), also its descriptor's `reserved[0]`; any other module's frame-interrupt share with `npm run device:price`. `modules:check` refuses a module without one ([format](MODULE_PERFORMANCE.md)). Every release proves its cost on a unit too ([what](TEST_PROCEDURE.md#what-a-release-measures)).
   - Run [the test procedure](TEST_PROCEDURE.md) on a real unit, then write the record from its evidence, never by hand: `npm run module:qualify -- <id> --procedure DIR --base TEXT --write` ([how](MODULE_QUALIFICATION.md#write-the-record-from-the-evidence)). The hardware report states the model, what was tested and the limitations; there is no minimum duration or track count.
   - A fix for a stock bug can be regressed in the emulator: `ot_emu`'s `call <address> [args]` runs a stock routine on a booted image, after `poke` has set up the state (Direct Jump Kyoti's `verify.py`, part 6, runs the MIDI Plays-Free stall on the original OS and on the module image).
   - If you could not test on hardware, say so in the pull request. Only the owner can waive this, for one exact version.
4. **List it and compile the packages without firmware.** The build compiles every module in `sdk/catalog.json`, so list yours first: for a DSP effect or a hybrid FX2 effect (ColdFire code beside it, as BBD), `npm run module:list -- <id>` moves the draft into place and writes its listing (`--dry-run` shows what; it prints what stays by hand); for any other, add `id`, `version` and `addedAt` (UTC) to the catalogue. Qualify the draft first: `module:list` refuses one without step 3's record (or the owner's approval above), since a listed module's `modules:check` requires it, its documentation and screenshots. Commit, then run this from the clean checkout. The output folder must not exist yet.
   ```sh
   image=$(docker image inspect modwerk-source-tools --format '{{.Id}}')
   bash scripts/build-modules-isolated.sh . ../module-packages "$image"
   npm run modules:import -- ../module-packages/packages --development
   ```
   Commit what the import changes. CI compiles the same packages again and fails if they differ. Every import also needs Tape Echo's and Euclid's standalone recipes re-pinned to the new asset files; `npm run check` fails until they are. Any change under `sdk/octabam/tools`, the emulator included, moves the packages' source fingerprint and needs the same steps.
   Build the USB packages without `--stock`: with it, an `octabam` entry builds its private port, not the package that ships.
   A new ColdFire USB module also needs its id in `REQUESTED` in `scripts/build-module-packages.py` (the tests read their lists from it and the catalogue); unit labels no other module links (two `unit`s clash); an entry in `src/engine/assets/octatrack-module-packages.json` with `id`, `version` and `path`, which `octatrack:module-packages` completes.
5. **Build its package for the Modwerk base** and test it on a unit ([Octatrack base and USB lifecycle](#octatrack-base-and-usb-lifecycle)). The package is the only way a module reaches an Octatrack, over USB or in the module file for the card; `module:doctor` fails without one at the module's version. No firmware with modules in it is built any more, so there is no comparison with a native octabam build.
6. **Capture the screenshots** in the headless emulator with `scripts/capture-module-ui.py` ([how](MODULE_UI_CAPTURES.md)). Open every image before keeping it.
7. **Check how it shows on the site.** The catalog entry puts the module in the library and the configurator; `npm run dev` shows it.
   - The library card and the module's page show its [sleeve](MODULE_SLEEVES.md).
   - Analog BD admits only the custom DSP effects named in `analogBdCompanions` in `src/catalog/selection-conflicts.ts` and refuses every other module with an `effectId`. Add yours there only after native/browser placement evidence on both cores. If your effect builds beside the stock FX2 effects, add it to `FITS_BESIDE_STOCK_FX2` in the same file. Both lists describe baked card placement, not the USB arena; see the [USB lifecycle](#octatrack-base-and-usb-lifecycle).
8. **Open the pull request.** Say what you tested, what you did not test and why.

## Digitakt and Digitone

Firmware for these machines is built by elekloader's builder, vendored unchanged and run in the browser ([vendor/elekloader](../vendor/elekloader/README.md)). It decides which mods combine, so there is no comparison with a native builder to run.

New library versions pass the [publication gate](SDK.md): `author-hardware` evidence, measured memory and load, and screenshots of where the mod appears, or [an owner waiver](MODULE_UI_CAPTURES.md#digitakt-and-digitone). Modwerk imports released `.elemod` files; it does not package mods for elekloader.

**Porting an elekloader mod:**

1. Take `elekloader-catalog.json` (and the kit zip when the kit changes) from an elekloader release, then run `npm run elekloader:update -- [elekloader-kit-<version>.zip --sha256 <hash>] elekloader-catalog.json [--library]`. It downloads each mod from its author's release, checks every hash, writes `vendor/elekloader/catalog/` and the lock, and prints what is left by hand. Details: [vendor/elekloader/README.md](../vendor/elekloader/README.md#updating). A module's id is its catalog id.
2. Create `sdk/<machine>/modules/<id>/` with the same layout as [CC Recall](../sdk/digitakt/modules/cc-recall/):
   - `modwerk.module.json`, with `source` pinned to the author's commit;
   - the author's source under `src/`, and `build.json`;
   - README, TESTING, and LICENSE with the author's own licence text;
   - `upstream/` for the author's own README;
   - `media/`.
3. Record the import in `sdk/imports/`, as in `elemod-2026-10-04.json`.
4. Build it in `npm run dev` with your own stock OS file, flash it and test it. Then set `evidence.tier` to what you actually did ([tiers](SDK.md#evidence-tiers)).

**Writing a new mod:** `npm run module:new -- my-mod --machine digitakt --author <github-login>` creates the folder (`--machine digitone` for Digitone).
- Write `src/`, and subscribe to core hooks in `build.json` ([hooks and budgets](../sdk/machines/digitakt/README.md)). Look at the core's hooks and newer upstream core releases first. A stock site several mods will need is proposed as a core hook before the mod ([propose a hook](module-guides/README.md#propose-a-hook-on-the-digitakt-digitone-or-digitakt-ii)); a site only this mod needs, it patches and claims ([choose how a module hooks in](module-guides/README.md#choose-how-a-module-hooks-in)).
- Modwerk compiles the source in its pinned toolchain ([source builds](ELEMOD_SOURCE_BUILDS.md)).
- The browser builds only from the `.elemod` files in elekloader's catalog, so to appear in the configurator a new mod needs an `.elemod` release pinned in its own record, `sdk/imports/elekloader-<id>-<date>.json`, and downloaded with `npm run elekloader:update -- --overlay <that record>`. From a fork, run it only once the pull request is open: the record pins your fork's commit, which raw.githubusercontent.com answers 404 for under repeat98/modwerk until a pull request names it ([source builds](ELEMOD_SOURCE_BUILDS.md)). Before that, try the mod in a local image: `node scripts/link-image.mjs --stock <stock.syx> --version XX01 --out test.syx --elemod vendor/elekloader/catalog/<core>.elemod --module <machine>:<id>` compiles it and links it with the core for your OS (`core-4.4.elemod` is the Digitakt's for 1.53). Never edit `vendor/elekloader/catalog/catalog.json`: it is generated from the upstream catalog and the records.
- `npm run module:doctor -- <id>` checks the module's manifest, category guide, catalog pin and module rules.

## Zoom MultiStomp

A Zoom effect is a `.ZDL` file built and released in its author's repository; Modwerk lists it on contract v3 with the `zdl` platform ([contract](ZDL_MODULE_CONTRACT.md)) and keeps no source or build in `sdk/zoom/modules/<id>/`. [The MS-70CDR guide](../sdk/machines/zoom-ms-70cdr/README.md#create-an-effect) walks the road:

1. Build it in ZoomMultistompZDL with the linker's own runtime, so it carries no Zoom code, and check it with `build/check_no_stock.py` and Ziddle.
2. Try it on the pedal from the pedal page (Choose a .ZDL file), then release it on GitHub.
3. `npm run module:new -- <id> --machine zoom-ms-70cdr --author <login>`, pin the release in `platform.binary`, and `npm run zdl:vendor -- <id> --checker <ZoomMultistompZDL checkout> --stock-dir <stock blobs>`, which keeps the file only without Zoom code.

Screenshots of the effect's own screen come from ZoomMultistompZDL's `src/custom/common/zvis_host.py` (emulator captures) or the pedal. Publication needs a confirmed run on the pedal it is listed for.

## Reference

| Topic | Document |
| --- | --- |
| How to write a module that behaves like the instrument, per category | [module-guides/](module-guides/README.md) |
| Octatrack manifest fields | [MODULE_REPOSITORIES.md](MODULE_REPOSITORIES.md) |
| Qualification record: cycles, memory, hardware, exceptions | [MODULE_QUALIFICATION.md](MODULE_QUALIFICATION.md) |
| Screenshots and the capture tool | [MODULE_UI_CAPTURES.md](MODULE_UI_CAPTURES.md) |
| Resource gauges | [MODULE_RESOURCE_GAUGES.md](MODULE_RESOURCE_GAUGES.md) |
| Contract v3 and evidence tiers | [SDK.md](SDK.md) |
| Writing native Octatrack code | [MODULES.md](../sdk/octabam/docs/remixer/MODULES.md) and [PLACEMENT.md](../sdk/octabam/docs/remixer/PLACEMENT.md) |
| Assembler and hardware traps that already cost real work | [octabam's AGENTS.md](../sdk/octabam/AGENTS.md) |
| Where results and records go, and every other document | [docs/README.md](README.md) |
