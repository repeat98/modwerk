# Digitone II development link

Piece 4 of the [goal](GOAL.md): diagnostics over USB MIDI SysEx and, while armed, panel keys and encoders, in the
[Analog Rytm MKII link's](../analog-rytm-mkii/LINK.md) wire format, so one host can speak to both. It is in
development bases only (`npm run machine:base -- digitone-ii --dev`, base.json's `dev`), never in a release.

```sh
python3 sdk/machines/digitone-ii/tools/dn2_link.py ident
python3 sdk/machines/digitone-ii/tools/dn2_link.py screen --png screen.png
python3 sdk/machines/digitone-ii/tools/dn2_link.py press PLAY      # keys: FUNC PLAY STOP TRIG1-16, or an id
python3 sdk/machines/digitone-ii/tools/dn2_link.py turn A 8        # encoders A-H, LEVEL
```

| Request | cmd | What comes back |
| --- | --- | --- |
| `ident` | 0x01 | the link's own counters: link version, link messages received, dropped (ring full or too long), ticks, armed, a person at the unit, presses and turns by a person, events posted, requests refused |
| `disarm` | 0x02 | turns the arm off and lets go of every key the link holds; a release the UI queue cannot take yet follows from the UI tick |
| `key ID FLAGS` | 0x10 | armed: a panel key message, flags 0x01 press, 0x10 release; a held key reads as held to stock's is_key_held |
| `enc N DELTA` | 0x11 | armed: an encoder turn, 1-8 A-H, 9 LEVEL |
| `release` | 0x12 | armed: lets go of every key the link holds |
| `screen OFF` | 0x20 | OFF, the copy's number, then 128 bytes of the frame on the screen from OFF (0, 128 … 896) |
| `diag` | 0x22 | the diagnostics log's size, frame interrupts and UI ticks so far (and where the log is, for reference) |
| `freeze N` | 0x23 | armed: the next UI tick stands still N frames (at most 15 s), to test FREEZE logging |
| `log OFF` | 0x24 | OFF, the log's seq, then up to 128 bytes of the diagnostics log from OFF (0, 128 …; the last part shorter) |

**The unit chooses what each request returns.** No request names an address, so a USB client reads the link's counters
the screen and the diagnostics log, posts keys and turns while armed, and reaches nothing else of the instrument's
state. Every other
command, the earlier `mem` (0x21) included, is refused with status 2 and nothing but the status.

`screen 0` copies the frame on the screen and sends its first part; `screen 128` to `screen 896` send the rest of that
copy, each with the copy's number, so the eight parts are one frame even if stock draws in between, and the host checks
the number. A part before any `screen 0`, an offset past the frame or between parts, or a frame pointer that does not
lie wholly in DDR is refused with status 4. Stock keeps two frame pointers side by side at 0x402a10c8 and sends the
first to the display, then swaps them (0x40131fd2), so the frame on the screen is the second; 128x64 pixels, 1 bit each,
in the Analog Rytm MKII's layout.

Status 0 ok, 1 not armed, 2 bad request, 3 busy, 4 out of range, 5 a person at the unit, 6 an OS upload waits at UPGRADE OS NOW? (key and enc refused, and stock's is_key_held stops seeing the link's holds, until the next boot: a flash needs a person's YES). A press, release or turn the link posted, still in stock's queue when the prompt opens or posted by `release` after it, is taken at `ev_key`/`ev_enc` before stock sees it and counted as refused: stock answers the prompt on YES's release as on its press (on a unit, 26 November 2026, a link holding YES and then `release` started the flash). The link's events stay held back at the prompt however late stock dispatches them. After the link has given up an event (stock had not taken it within about a second), a person's press of the same key can be held back once: their first YES may do nothing, so they press it again. Otherwise a person's YES and NO reach stock. USB only: a link message from DIN is never acted on.

`sdk/tests/dn2_link_host.c` compiles `link.c` for the host and checks every request and refusal (`test_dn2_link.py`
runs it). This version ran on a unit over USB: `ident`, a whole frame through `screen`, the refusals, `mem` included,
keys and turns, and the prompt cases with a person at the unit
([5 December 2026](../../../docs/verification/2026-12-05-digitone-ii-dev-stack-on-a-unit.md)). The first version's
`mem` answered on 19 November ([record](../../../docs/verification/2026-11-19-digitone-ii-link-on-a-unit.md)).

## Where it runs (OS 1.12)

- **Receive.** `link.s` observes stock's SysEx router at 0x4012197a (MIDI task), the site core-dn2 0.3's `ev_sysex`
  uses: the message in a1, its length in d1, the source in d2 (2 or 4 USB). The link copies its own messages
  (`F0 7D 'MWL'`) into a ring; every register comes back as it was and stock routes every message as before.
- **Work.** `ev_tick` (UI task) answers up to four a tick through stock's `sysex_send` (0x401236d2) on USB.
- **Waits for stock.** A tick answers nothing while stock is mid-SysEx on USB: the status byte of stock's USB MIDI
  receive parser (0x4011f3c0, the function the USB driver is given) at 0x445090ac reads 0xF0 then. The Rytm's is a word.
- **Keys and encoders.** Posted on the UI task's queue (getter 0x4013747a, queue_put 0x40001896) as the panel's
  messages are, so the UI loop plays them through the core's ev_key/ev_enc sites and stock, and modules see them too.
  A key the link holds also reads as held to stock's is_key_held (0x4011fac4, which base.json points at
  mw_link_held). Key ids and encoders were read from the panel's own messages on a unit
  ([record](../../../docs/verification/2026-11-19-digitone-ii-link-keys-on-a-unit.md)).
- **Arm.** SETTINGS > REMOTE CTRL, ON at every boot of a development base. Keys and turns need it; reads do not. A
  press or turn from a person at the panel refuses the host for about two seconds (60 UI ticks) and lets go of what
  it held; the YES that turns the row on does not count. OFF stops the host until the next boot.
- **Diagnostics.** The Octatrack's log ([`diag.c`](elekloader/base/diag.c), its layout `diag.h` byte for byte), so
  the site reads it with `device-log.ts`: a START at each start, a FREEZE when the UI tick stands still five seconds
  while the frame interrupt goes on (1,500 a second, measured), each with the last 16 keys, and a load window every
  five minutes with the longest run of frames without a tick. No meters, machines or tempo yet, and the log lives in
  .bss, so it starts empty at every start ([record](../../../docs/verification/2026-11-19-digitone-ii-diagnostics-on-a-unit.md)).
  `log OFF` sends it in parts the unit reads itself; every part carries the log's `seq`. `dn2_link.py diag --save F`
  and the site's `readLog` read part 0, the rest, then part 0 again, and keep the capture only when the header and
  the `seq` stayed the same (no record was written in between), reading again up to three times.
- **A host that floods.** Stock's MIDI task takes every SysEx before the UI task runs again, so SysEx arriving at full
  USB speed stands the UI still for as long as it comes in, whoever it is for. On a unit (5 December 2026), 250,000
  nine-byte messages, about 29,000 a second, stood it still 6.7 s when the link ignored them and 6.8 s when they were
  link requests. The link drops what its ring cannot hold and answers four a tick; `dn2_link.py` waits for every
  answer, so it never floods.
- **Not yet.** The Rytm link's remote YES and RAM boot; the diagnostics' upload from the page.
