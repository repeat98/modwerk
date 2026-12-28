# Reading Digitakt II diagnostics

The [0.3.0 controller](../../src/engine/elektron/dt2-base.ts) identifies its build by CRC32 and byte count. Both belong together. The identifier says nothing about which modules were installed.

The [device log](../../sdk/machines/digitakt-ii/elekloader/base/diag.c) records the longest gap between UI ticks in each five-minute window. At 1,500 audio blocks per second, 7,500 blocks trigger a freeze incident when the UI resumes. A restart clears the log. A gap alone cannot establish an audio dropout. CPU, DSP and playback fields in this log are placeholders. Live meters come from the separate [LOAD command](../../sdk/machines/digitakt-ii/LINK.md).

[Setup](../../src/components/Dt2BaseDialog.tsx) counts each step once per run. A retry in one run can count both a failed send and a confirmation. These totals cannot be linked to a particular log.

The [summary tests](../../scripts/diagnostics-pull.test.mjs) use synthetic uploads across builds and repeated pages of setup counts. They exercise the report only. No instrument was used.
