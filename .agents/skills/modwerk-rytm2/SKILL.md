---
name: modwerk-rytm2
description: Review the latest Modwerk issues, pull requests and diagnostics for the Analog Rytm MKII. Use for a device maintainer pass with one short plan to fix and merge as much as possible.
---

# /modwerk-rytm2

Follow the [device maintenance guide](../../../docs/DEVICE_MAINTENANCE.md) for `analog-rytm-mkii`. Start with `node scripts/agent-device-queue.mjs analog-rytm-mkii` from the repository root.

Check unqualified Rytm reports against the affected model and paths. Include shared fixes that affect MKII. Leave MKI-only work out.

**Diagnostics.** Compare set-specific freezes, sustained CPU load and failed builds. Keep playback state when the log records it.

Aim to fix and merge as much as possible. Ask one **yes/no** question for the numbered plan when there is work to approve.
