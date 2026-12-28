---
name: modwerk-cycles
description: Review the latest Modwerk issues, pull requests and diagnostics for the Model:Cycles. Use for a device maintainer pass with one short plan to fix and merge as much as possible.
---

# /modwerk-cycles

Follow the [device maintenance guide](../../../docs/DEVICE_MAINTENANCE.md) for `model-cycles`. Start with `node scripts/agent-device-queue.mjs model-cycles` from the repository root.

Check M:C and MC against the actual instrument. CPU cycle counts and Model:Samples alone are unrelated.

**Diagnostics.** Check freezes and CPU peaks. The log does not record playback state.

Aim to fix and merge as much as possible. Ask one **yes/no** question for the numbered plan when there is work to approve.
