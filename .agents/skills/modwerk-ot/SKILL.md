---
name: modwerk-ot
description: Review the latest Modwerk issues, pull requests and diagnostics for the Octatrack. Use for a device maintainer pass with one short plan to fix and merge as much as possible.
---

# /modwerk-ot

Follow the [device maintenance guide](../../../docs/DEVICE_MAINTENANCE.md) for `octatrack`. Start with `node scripts/agent-device-queue.mjs octatrack` from the repository root.

Cover MKI and MKII. Keep model-specific failures separate. Modules live in `sdk/octatrack/modules`, with shared base work under `sdk/octabam`.

**Diagnostics.** Check card saves and restores, USB refusals, load, stalls and crashes. Separate updates and USB disk mode from hangs.

Aim to fix and merge as much as possible. Ask one **yes/no** question for the numbered plan when there is work to approve.
