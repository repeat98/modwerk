# Syntakt 64 KiB base on a unit, 30 November 2026

- Build `MWB1` from official Syntakt OS 1.42. SysEx SHA-256 `a4dd78cec2f9671bd006b45f6c4565064637d679cb8ce97f7039fde1668ee0f0`.
- The contributor installed this build on their Syntakt and reported clean playback with a known drum sample copied to the stock slots. They heard clicks in some slots during an earlier listen with generated test tones. The known drum sample did not reproduce those clicks during the repeat, and their cause remains unverified.
- USB MIDI readback after the repeat confirmed 64 stock slots at 240,000 frames each. Full PCM from slots 1, 17 and 64 matched byte for byte, with names excluded from the comparison.
- The matching emulator run used varying PCM in every slot and compared all 15,001 mailbox pages and all 64 native AUDIO descriptors. Writes to resident code and unused reserve were checked through both MAIN DDR aliases.

| Unit case | Build | Date | Result |
| --- | --- | --- | --- |
| Boot and stock operation with empty slots | `MWB1` | 30 November 2026 | Pass. The contributor reported normal boot and stock operation. |
| Boot and playback with 64 five-second slots | `MWB1` | 30 November 2026 | Pass. The contributor reported normal boot and correct playback in every slot. USB MIDI confirmed all 64 lengths and the full PCM in slots 1, 17 and 64. |
| Full-window readback after playback with reverb and delay tails | `MWT1` diagnostic built from `MWB1` | 30 November 2026 | The contributor reported `RUN L0 A0`. All 65,536 bytes matched the test references through both DDR views at readback. |
| Boot after a power cycle | `MWB1` | 30 November 2026 | Pass. The contributor reported a successful cold boot. |
| Restore the official OS and verify normal operation | Official Syntakt OS 1.42 | 30 November 2026 | Pass. The contributor reported successful restoration and normal operation. |

The `MWT1` SysEx SHA-256 is `cb9546803cdd99e8d664ae1224d5fff6d563790a58eb1085976e77ef9da1daa5`. Its checker runs from SRAM. It compares the resident code with a boot-time copy, the live data with a reference captured after boot, and the spare memory with the address-based test pattern written at boot.
