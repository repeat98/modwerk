# Syntakt 64 KiB base on a unit, 30 November 2026

- Build `MWB1` from official Syntakt OS 1.42. SysEx SHA-256 `a4dd78cec2f9671bd006b45f6c4565064637d679cb8ce97f7039fde1668ee0f0`.
- The contributor installed this build on their Syntakt and reported clean playback with a known drum sample copied to the stock slots. They heard clicks in some slots during an earlier listen with generated test tones. The known drum sample did not reproduce those clicks during the repeat, and their cause remains unverified.
- USB MIDI readback after the repeat confirmed 64 stock slots at 240,000 frames each. Full PCM from slots 1, 17 and 64 matched byte for byte, with names excluded from the comparison.
- The matching emulator run used varying PCM in every slot and compared all 15,001 mailbox pages and all 64 native AUDIO descriptors. Writes to resident code and unused reserve were checked through both MAIN DDR aliases.
