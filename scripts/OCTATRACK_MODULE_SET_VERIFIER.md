# Octatrack module-set verifier

`verify-octatrack-module-sets.mjs` uses the frontend MCP service's exported tool API. It defaults to read-only catalogue, package-integrity and connected-capability checks. It does not implement another USB transport. Use Node 24 and a checkout that includes `scripts/frontend-mcp.mjs` with its matching frontend bridge and catalogue. Select the source root at startup; it cannot be changed by a tool request.

Only one process may use the USB bridge at a time. Select an existing bridge explicitly; this runner does not start one, reset the bus or install a base. Stop other device clients before running it. Use an isolated private data directory, as required by the MCP service.

```sh
node scripts/verify-octatrack-module-sets.mjs \
  --mcp-server /private/checked-source/scripts/frontend-mcp.mjs \
  --frontend-root /private/checked-source \
  --socket /private/selected-usb-bridge.sock \
  --data-dir /private/verifier-workspace \
  --all-staged
```

Without `--all-staged`, it preflights E-Verb, Mini Verb, TapeHead and Air Chorus. With it, the selected frontend must also publish Preview Vol and Repitch. Requirements come from the actual connected base and packages; an older base receives no invented capabilities. Every preflight finishes before a check can start.

Add `--verify --expect-base <exact-64-character-IDENTIFY-hash>` only for an authorized hardware check. The verifier retains installed modules, adds each absent package in RAM and verifies restoration of the starting set before continuing. Use `--all-staged` for all staged packages and `--whole-set` to check them together on a compatible base. The runner never installs modules.

Receipts contain identities, package hashes and observed loader and restoration results. They contain no firmware or raw memory. A failed run produces no success receipt, stops the matrix and closes the service. A disconnect or failed recovery still needs an operator to inspect the unit before another check. The runner has no install, flash, reboot, panel-key, Part-save or API-write operation.

Loader and inventory checks do not establish audible behavior, isolation across tracks or slots, Part recall or persistence after reboot.
