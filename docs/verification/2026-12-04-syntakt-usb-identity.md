# Syntakt USB identity development build, 4 December 2026

- `MWU1`, package version `0.1.1-usb-dev`, built from official Syntakt OS 1.42 with ColdFire GCC 13.2.0.
- SysEx SHA-256 `8951bbea718f3e8a914953f8ed4ec37ccf38e6e7b5bc2d3e3f032aebd6aac09e`.
- Development `.elemod` SHA-256 `641b0542782373cd37c807dbeb70ae865f0347bdccb6063f437cbec87c3cf776`.
- Seven guarded stock sites, 62,124 bytes free in the resident window and 16,363 bytes of in-place depack margin. The rebuilt container passed its preservation and size checks.
- The general Syntakt test procedure stopped at `sdk:check`. Windows reported missing symbolic-link privileges in the SDK suite. TypeScript and the 190 Elektron engine tests passed separately.

| Case | How run | Result |
| --- | --- | --- |
| USB mutex, ring data, descriptor pool, active descriptor, open stock SysEx and pending endpoint | Link the real callbacks into the private MAIN image. Boot-copy the base, inject requests through the stock SysEx dispatcher and run the stock UI call site. Clear one simulated busy state after a deferred tick. | Pass in Unicorn. All six cases returned with the stock redraw result, preserved the busy state, and emitted the original sequence once after the state cleared. |
| DIN and other commands | Send an identity request from DIN and a different command through the stock dispatcher | Pass in Unicorn. Both reached the stock handler. |
| USB mode change and ring wrap | Disable MIDI with a request pending. Re-enable, request again and place the empty ring cursor four bytes before its end. | Pass in Unicorn. The first request was discarded and the new reply used one complete transfer. |
| Stock sample streaming with the new resident build | Run `--verify-stream`, including 64 full stock slots and the native AUDIO parser | Pass in Unicorn. All five cases passed. |
| Host identity reader | Supply fragmented replies with a wrong sequence ahead of the correct reply. Also supply a malformed identity and an absent port. | Pass with simulated MIDI ports. |
| Real USB MIDI, playback and concurrent Transfer | Use this exact build on a Syntakt and observe identity while the USB host pauses and resumes endpoint reads, disconnects and reconnects. Measure the interrupt-masked section. | Not tested on a unit. |
