`npm run pr:ready` now takes a minute or two: it runs the contract checks, and the pull request's CI runs full Vitest and the SDK suite. `--full` runs them on your computer first.
The own-builder parity tests run only when `sdk/firmware_builder` or those tests change, which takes about fifteen minutes off a full check on a computer with the stock files.
