# Hosted base images and OS files

Modwerk serves what the site builds from, so a musician never needs their own OS file: prebuilt base images, and the
stock OS file of each machine's newest supported release. The own-file route stays open on every machine. Other makers'
devices (Zoom and the rest) build only from the musician's own file.

| What | Where |
| --- | --- |
| Machines | Every Elektron machine whose downloads are on (`digiDownloadsEnabled`) and the Octatrack |
| Files | The Octatrack's base and step base as prebuilt images (no module sets), and the unmodified stock OS file of each machine's newest supported release, as Elektron's support pages distribute it: OS 1.40C for the Octatrack, the newest `.syx` in `LINK_DEVICES` for the others (`stock: true`, identity = its SHA-256). An older release Elektron no longer offers is optional |
| Built | Only on the owner's computer, from the owner's own OS files, with the same builder the site uses: `npm run base:publish` |
| Stored | The private R2 bucket `modwerk-base-images` (binding `BASES`), never in Git, GitHub Actions or the site's assets |
| Served | `GET /api/bases` (the manifest: machine, identity, layout or OS, SHA-256, size; public) and `GET /api/bases/<machine>/<identity>` (the file; verified members), `server/base-images.ts` |
| Checked | The site (`src/config/hosted-bases.ts`) refuses a file whose bytes differ from the manifest, an image whose identity is not the published one for its layout, and an OS file that is not a supported release; the Octatrack's IDENTIFY then confirms the base on the unit |
| Octatrack | The install guide offers the prebuilt base; when the current base has none yet, it builds the base in the browser from Modwerk's copy of OS 1.40C. "Use my own OS 1.40C file" stays |
| Other machines | The Configuration page takes Modwerk's copy of the newest supported OS (a verified member's browser, never saved), with the other hosted releases to pick and "Use my own file". A musician's own saved file wins |

## Publish

```sh
npm run base:publish -- --stock /path/to/OCTATRACK_OS1.40C.bin --os /path/to/DIGITAKT_1.54.syx --os …
```

It builds every image the site asks for (the base and its step base, both with USB Audio off while USB Audio is a module) with the browser's own path
(`published-base.ts`), checks each identity against the committed pins, recognises each OS file by its SHA-256, and
uploads files and manifest entries with the owner's `wrangler` login (`--dry-run` builds and checks without uploading).
Create the bucket once with `npx wrangler r2 bucket create modwerk-base-images`. An entry already in the bucket with the
same identity and SHA-256 is skipped, and so is a base whose deciphered firmware is the same but for the container's
10-character label (`ELEKLOADER` before the own core, `MODWERK` since): its entry stays. Any other difference under the
same identity stops it. Contributors never run it and CI has no access to the bucket.

Every base release provides its files before it merges: run it from the release branch (identities are deterministic,
so the branch builds what `main` will publish). `npm run hosted-bases:check` reads the public manifest and lists what
this checkout offers but the bucket lacks; the `Hosted bases` workflow runs it on every pull request that changes a base
pin or a supported OS, and stays red until the files are up. A newly supported OS release or a machine whose downloads
turn on needs its `--os` file the same way. The step is in [Ship a base](OWNER_OPERATIONS.md#ship-a-base).

## Rules this changes

The rule "firmware never enters Git or CI" holds as before. The one exception is these files, built or chosen and
uploaded by the owner. `MODDING_GUIDELINES.md`, `AGENTS.md`, `sdk/machines/AGENTS.md` and the
[machine recipe](MACHINE_RECIPE.md) say so; the stock-free scanners and CI gates are unchanged, because nothing stock
enters the checkout.
