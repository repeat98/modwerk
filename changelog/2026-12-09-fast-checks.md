Development: `npm run check` and CI are faster. The module gates read the base in a fixed number of Git processes instead of one per module, unchanged sleeves are read from a cache, and the SDK suite runs in two shards in CI. When a check fails, it prints the exact command that reruns it.

Development: a run now ends with what it did not run (`Not run here, runs in CI job ...`), what a step did more than its budget allows (`Budget: ...`, `Headroom: ...`) and what a draft still owes before ready. These lines report and fail nothing new. `docs/CHECKS.md` explains every line, the policy switches and how to add a check.

Development: no gate got weaker. Every module is still judged on every pull request and a ready pull request is judged in full; the switches that would change that ship off.
