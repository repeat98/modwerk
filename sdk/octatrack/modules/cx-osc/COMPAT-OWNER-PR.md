# Owner Fix PR: not required after FM take hooks

**Do not open a Fix that pastes the old ColdFire site list into `compatibility.json`.** After [#2352](https://github.com/repeat98/modwerk/pull/2352) (base 0.8.7, hooks 69–90), CX OSC and FM Synth subscribe to shared takes and no longer meet on those addresses. `modules:compat` already reports **0 problems** with empty `relations[]` when cx-osc is catalogue-active (`npm run modules:compat -- --with cx-osc`, 3 Dec 2026 on `module/cx-osc`).

Pasting the pre-hook group-owned row (22 sites, owner `synth`) fails with “nothing meets at … any more; remove the site” for every address.

Configurator `conflicts: ["synth"]` still refuses both machines in one set.

## Host proof (3 Dec 2026)

| relations[] | synth+cx problems |
|-------------|-------------------|
| empty (`base/octatrack-next`) | 0 |
| old group-owned 22-site row | 22 (stale sites) |

No same-window owner Fix is required for catalog listing of CX OSC 0.1.0-experimental on #2293.

**Guides:** nothing for this outcome; CATALOG-SHIP.md and this file were wrong while they still assumed a site relation after take hooks.
