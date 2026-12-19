# Octatrack core history

On 28 November 2026 Modwerk imported irpina’s Elekloader core-ot 0.3.1 and replaced
it later that day. The [import record](../../../../imports/core-ot-source-3b31ef3.json)
pins the four original files, their hashes and both Modwerk commits.

| Original | Modwerk | Role |
| --- | --- | --- |
| `core-ot.s` | `core.s` | Boot copier |
| `bus.s` | `bus.s` | Hook bus |
| `gate.s` | `drawgate.s` | Draw gate |
| `mod.json` | `mod.json` | Build recipe |
