# Digitakt II live diagnostics

The device log starts empty at boot. The site can preserve a last reading while the Digitakt II page is open, including when a freeze ends in a restart. No extra USB requests or storage writes on the unit are needed. A power cut away from a connected browser leaves no report.

## What a report means

- Status samples the half-second LOAD reply on its ordinary two-second poll. The first reading, a module change and a five-minute sample report CPU and DSP mean and peak in tenths of a percent. A peak at 90% or higher can trigger one extra report every five minutes. These are sampled windows. Short peaks between polls can be missed.
- A partial DSP window supplies its measured block count and peak only. Six seconds with the same completed audio window gives `meter-stalled`. A fresh window gives `meter-resumed`.
- After a MIDI pair disappears or two successive reads fail, the last reading is sent once with its age. A drop in the UI tick count on the same controller build produces `counter-reset`. If contact never dropped, `before-reset` preserves the previous reading. A different unit, a reflash or a power cycle can look the same.
- The completed audio window count gives approximate running time in half-seconds. It stops with the meter. Restore changes distinguish a pending load, an intentional skip, an incomplete set and an effect that failed to start. A skip alone stays out of Problems.
- The controller is identified by its CRC and size. Playback is unknown on 0.3.0. On bases advertising transport in IDENT word 23, a running sequencer includes recording. The kept list describes the time of the poll. Versions appear only when the installed package's digest prefix matches a published build. Other builds with the same public ID have an unknown version. Private IDs and module names stay local.
- The optional live choice uses consent text 2026-12-14.1. Both the upload and stored consent must match. Ordinary consent continues to cover the existing log only. Browser privacy settings, withdrawal, expiry and account changes apply to both.

## Verification

The synthetic MIDI, collector, report, API and DOM tests cover the connection and consent transitions. They cannot establish why a physical instrument stopped responding. For a hardware check, compare an idle start, a project load and a module sync in the first ten minutes on the same build. Check stopped, RECORD armed, playing and recording against the panel. Record any disconnect and compare the two readings without assigning a cause from the tick count alone.
