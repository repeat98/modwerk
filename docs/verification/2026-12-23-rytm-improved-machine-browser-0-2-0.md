# Analog Rytm MKII: Improved Machine Browser 0.2.0-experimental package — 23 December 2026

Improved Machine Browser (`improved-machine-browser`) 0.2.0, by Nathaniel Pavel (@npp1993), adds FUNC + YES to the machine list: it loads the outlined machine and leaves the list open. NO, the page keys and a change of track then keep the machine loaded last. Its source-only OS 1.74 package is pinned in `sdk/imports/elekloader-improved-machine-browser-2026-12-23.json` and recorded in `sdk/imports/improved-machine-browser-0.2.0-2026-12-23.json`, replacing 0.1.0's pin.

- **Build:** `scripts/build-elemod-isolated.sh` in `modwerk-source-tools` (image `c1872977…`), from a clean checkout of `d5c8c6a4c`. Exported with `package-elemod-recipe.mjs`.
- **Package:** `improved-machine-browser-0.2.0-experimental-os1.74.elemod` `e693920b…b0ec`. The same bytes are in `sdk/imports/packages/improved-machine-browser/` and in the vendored catalogue.
- **Image:** the published plain base 8c2aecf9 with this package, and with this source, links to BP02 `0430ce70…7a61`, byte for byte the same (ramSpare 3,693,544; the base alone 3,695,068). The four screenshots are one run of BP02; browse, section jump and Confirmed! are byte for byte 0.1.0's.
- **Hooks:** the same two subscriptions as 0.1.0 (`ev_key`, `ev_enc`) and no stock site. New stock addresses in `src/ar2-1.74.h`, called or read, never patched: the page header's text (0x40035fe8) and the string constructor and destructor (0x401bcff0, 0x401bb540).
- **Review:** two independent reviews found no code fault; the second also read the key handlers of every public Rytm module. Their notes on the documents are fixed.
- **Checks:** `module:doctor` is green. `test:procedure --no-unit` with BP02 passed steps 1 and 3; its record is in the module's TESTING.md.
- **On a unit:** the author's automated rig on the author's MKII, from RAM. Alone on a development base with a USB test link (BP01 `9647faf4…e045`): 7 of 7 cases. The same source in a private set of 45 modules (BY04 `36ad715f…`): the same 7. The published base's image has not run on a unit, nothing was flashed, and no person played it yet.
