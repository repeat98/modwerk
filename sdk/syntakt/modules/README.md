# Syntakt modules

The [MAIN hook registry](../../machines/syntakt/HOOKS.md) and [machine profile](../../machines/syntakt/machine.json)
describe the Syntakt development ABI and budgets. The MWH3 development image admits the exact bundled probe.
The first standalone module needs its own private Trial and Keep build qualified on a Syntakt.

For a C module using the first four hooks, use Syntakt's `modwerk_events.h`
for the signatures of `module_tick`, `module_draw`, `module_key` and
`module_enc`. Those symbols populate MWRM words 0 through 3 in the shared
runtime builder. The callback's API pointer may be treated as opaque.
The legacy declarations of those symbols in the shared `modwerk_module.h`
use the Octatrack ABI.

Use the [pinned SDK toolchain](../../build/Dockerfile) to build the package.
