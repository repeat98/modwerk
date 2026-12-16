# Runtime shared by Digitakt II and Model:Cycles

These eleven files are the exact loader and upload inputs from `b4171718bdb71b7cba4381d4c4a8150e08b6541c`. They match both release trees, Digitakt II `9efa4516f` and Model:Cycles `4362c7f49`. Their base recipes use this revision so the Octatrack can advance without changing either released package.

Keep this snapshot immutable. Make changes in `sdk/runtime/loader` and `sdk/runtime/upload`. When qualifying a machine against the current runtime, point its `elekloader/base.json` shared inputs back to those directories, rebuild from stock, update dependent packages and test the new identity. Remove the snapshot once no recipe uses it.

To verify a pinned build, run `npm run machine:base -- <machine> --stock <OS.syx> --out <new-private-directory>` and compare the resulting file byte for byte with the package of the same name under `sdk/imports/packages/modwerk-base-<machine>/`. The two published SHA-256 prefixes are `7747115e` and `6ecdd4b9` respectively.
