# Octatrack CPU FULL advice during USB Audio

The source in `95b950c4d` adds a line below the meters when the guard says the pick would fit without the USB stream. The 0.8.11 draft uses the same CPU guard as the 0.8.10 package on `b608bc529`.

| Build | Base identity | SHA-256 of the entire BIN | Container |
|---|---|---|---|
| 0.8.10 | `0541c8f4461502acedbe176a92a829a436faf1fed78438400ea1d61892ae4e6d` | `770b3beda0dbf42e9fcf3ced1938aeb6a1c14d9fc64e7eaf3f6b07597b470192` | 851,472 bytes |
| 0.8.11 draft | `9a233273c4afaeed088d80e1dd8b2f8a35ff859f87fce9c9722baf58ef085261` | `0fed09b40a5d18edce81379f53940ec97af23d6a7fdf84e91d80b63899d7ef6e` | 851,592 bytes |

Built locally with the beta flags and the linked controller policies. The browser builder reproduced the native BIN byte for byte. The bootloader copy matched, BIN and SYX agreed and the changed sites passed the flash layout checks. The draft has 120 container bytes free. Its `.elemod` SHA-256 is `088f23c667a7792147922cf1521e6081d5bcacb929e23773a8a1f5cb89614a88`. All five base-bound packages name the new identity. The hosted file pin comes from the local dry run. No image was published.

`npm run test:procedure -- --base --no-unit` covers the SDK, compatibility, package identification and DSP cost checks. No emulator session or shared unit session was available.

| Case | Risk | Check | Result |
|---|---|---|---|
| Pick fits only after ending the stream | Wrong advice or text outside the box | Host status fixture, stream on and off, label coordinates and bottom border | Pass |
| Effect with CPU and DSP meters | Losing a meter or the recovery step | Host status fixture with DSP charge | Pass |
| Too busy even without USB | Misleading instruction to quit the DAW | Host status fixture at greater load | Pass |
| Physical display and recovery | Actual font, duration and playback | On MKI and MKII try both kinds of pick, stop streaming and retry | Pending |

Before release, check the display on a unit and run the hardware steps in the [base procedure](../TEST_PROCEDURE.md#what-a-base-adds), including recovery and the return of the original set. Recheck the size on every rebuild.
