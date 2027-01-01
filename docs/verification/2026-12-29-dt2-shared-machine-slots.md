# Digitakt II shared USB machine preview

The four-slot preview reserves Granello (type 7) and ONESHOT XF (type 10) alongside Analog Drums (type 8) and LOOP (type 9). The temporary release version `0.4.2` was used for two private builds on OS 1.17. Both were built with the same toolchain and local stock image.

| Build | Controller CRC32 and bytes | Image SHA-256 |
| --- | --- | --- |
| Two-slot comparison | `ab615455`, 152,064 | `1b64168ca4bdd42422471adaaaa41e9b578a171edb6fdd150370846e63315a7b` |
| Four-slot candidate | `a48b7827`, 152,412 | `9eec4d1558a168b2ebe2f10350a5fd84189fd662e8f38eede8d33d80d79ab6b1` |
| Four-slot development boot | `5026e204`, 158,948 | `50bec36ed80b191e9909d07699c4b8f4e25a1e588f0dac8058ae65c2c174caa3` |

- All 73 Digitakt II TypeScript tests passed with the local OS. The host loader opened all four synthetic packages on the shared base. The two-slot base continued to accept types 8 and 9 and refused types 7 and 10.
- The receiver refused incomplete, misaligned and out-of-slot writes. A slot fell back to SAMPLE until acknowledgement, and the tests covered retries, rollback and timeout. The browser test covered simultaneous pending slots and reversion to the effects status layout.
- The development boot and SRC panel replay completed in Digikit. The separate Granello player fixture replayed 16 recorded POS values through the SHARC player. POS modulation moved new grains and kept the active grain playing at its original position.
- The hardware-free SDK procedure ran 1,222 cases with 147 skips. It flagged one regression in the private candidate script’s two-slot default. The default was restored and both candidate tests passed on rerun.

The full [release procedure](../../sdk/machines/digitakt-ii/RELEASE_TESTS.md) remains pending. Compare the next cumulative base candidate with the published base and verify kit recall, transfer recovery, Overbridge and DSP load with the real packages fitted together on a unit.
