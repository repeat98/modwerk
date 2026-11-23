# Octatrack USB Audio 0.4.1 output ring, 23 November 2026

Source `7fb050b9f` on top of USB Audio 0.4.0-experimental (`2d234c770`), OS 1.40C. No unit has run this build yet.

## What changed

The configurable producer used to write all twenty channels of every frame into a cached 80-byte ring, whatever
the layout sent. Each packet was then copied into a DMA buffer, by `mwua_copy` (C) outside the twenty-channel
layout. Now each 16-frame block writes only the pairs the setting routes, in the stream's channel order, through
the uncached alias into the ring the high-speed packets are read from. Each dTD points into that ring, and a packet
past its end continues in twelve spill frames copied from the ring's start. EP3 IN's four dTDs are in on-chip SRAM at
`0x800079c0`–`0x80007a3f`: the stock OS's static SRAM use ends at `0x80007874`, the USB input stage the base sends to
the DSP is `0x80007880`–`0x800079bf`, and the input receiver's buffers start at `0x80007c00`. Full speed keeps its
8-byte ring and its copy; the ring holds the stereo sum or the one routed pair. The ring is aligned to whole cache
lines and reached only through the uncached alias. The idea is Bryan T's USB OUT speedup; the code is Modwerk's
adapter.

| Package | SHA-256 | Bytes |
| --- | --- | --- |
| 0.4.1 release (input build, kind 8) | `45f1f469941f9741d36aab26cecc43f1cd9bf5d93a709ba9f40498496974efb8` | 19,996 |
| Output-only build (kind 7, not published) | `cb63f6d01e1507d522b0a6d0d726eea86ba4d5096578d8a1454f90650666dae0` | 11,856 |

Both build stock-free from the recaptured reconstruction recipes and match the owner's OS file. They copy the same
three and four stock spans as before, each 12 bytes later.

## Under Unicorn's ColdFire V4e

A harness ran the package's `mwua_frame` once per block on synthetic track, MAIN and CUE words. A modelled EP3 IN
controller primed and followed the dTD chain, and a host polled it every 250 µs at high speed and every 1 ms at full
speed. The CPU model lacks ISA_C `byterev`, which the harness performs. Main's adapter (`4c35b504a`) and this one
each ran 220 blocks a case, which wraps the 1,024-frame ring more than three times.

- **Identical packets.** All 19 static output cases and all 21 static input-build cases sent byte-identical packets
  to main's, with the same underrun, overrun and reprime counters. The cases cover the six layouts, PRE and POST,
  MAIN + CUE ONLY, OFF, Outbox 8 with duplicate and silent pairs, MASTER TRACK's CUE lag, a closed and reopened
  stream, full speed, and the input build's AB and ABCD profiles.
- **Live setting changes.** Seven cases change a setting while streaming: tap, mode, Outbox sources, MAIN against
  TRACK 8, and MASTER TRACK. Each differs from main's only in the packets around the change, because the new
  route applies from the next produced frame instead of at packet time. In every packet, the samples come from
  consecutive frames (plus the designed 32-frame CUE offset with MASTER TRACK on). Main's adapter sent audio
  1,034 frames old after a MASTER TRACK toggle, and leftover samples in MAIN + CUE; this one sends silence there.
- **Instructions a block**, before any memory stall:

| Layout | Main's | 0.4.1 |
| --- | ---: | ---: |
| 20 channels | 4,445 | 3,276 |
| 20 channels POST | 6,488 | 5,526 |
| 16 channels | 6,703 | 2,775 |
| MAIN + CUE | 5,063 | 1,268 |
| MAIN, TRACK 8 | 4,790 | 1,015 |
| Outbox 8 | 5,578 | 1,645 |
| Full speed, MAIN | 5,075 | 985 |
| OFF | 1,688 | 1,686 |

Both versions issue about the same number of uncached stores: each writes exactly the bytes that go out.
`sdk/tests/test_usb_audio_producer.py` keeps a short form of this check: it checks ten cases' packets against a
model of the routes and lags. It passed on both adapters and failed when MAIN's lag was removed.

## In the emulator

On a development twin of base 0.8.1 (beta flags plus `--dev`, without controller rows), the native `ot_emu` with
`--usb-host --frame --mkii` passed `scripts/verify-octatrack-usb-audio-package.mjs` for both builds. The package
installed as a trial, the base reconnected with AudioControl 4 and AudioStreaming 5, and the stream sent 16 packets
of 800 or 880 bytes with no overruns or underruns. The rollback restored the four base interfaces.

## Not tested

The frame interrupt's share on a unit, before and after, is not measured yet. Audio content on a unit, Windows and
Linux hosts, the MKI, a loaded project and a Keep across a power cycle are untested as well.
