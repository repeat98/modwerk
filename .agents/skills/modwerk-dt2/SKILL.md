---
name: modwerk-dt2
description: Review the latest Modwerk issues, pull requests and diagnostics for the Digitakt II. Use for a device maintainer pass with one short plan to fix and merge as much as possible.
---

# /modwerk-dt2

Follow the [device maintenance guide](../../../docs/DEVICE_MAINTENANCE.md) for `digitakt-ii`. Start with `node scripts/agent-device-queue.mjs digitakt-ii` from the repository root.

Include DT2/DTII effects in `sdk/effects/` and shared Digitone II work only where it affects the Digitakt II. Exclude the original Digitakt.

**Diagnostics.** Check setup failures, restores and UI gaps. A missing reply, stalled meter or reset counter alone cannot prove a crash.

Aim to fix and merge as much as possible. Ask one **yes/no** question for the numbered plan when there is work to approve.
