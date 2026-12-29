# Beat Scope 0.1.0-experimental resource inventory

One system monitor, package 2773f730. Build with the flags in generate.py,
assemble unit.s with m68k-elf-as -mcpu=54455 and inspect the section
offsets with m68k-elf-objdump -h and m68k-elf-nm -nS. Offsets below
are relative to the relocated image. Ends are exclusive.

| Start | End | Bytes | Contents |
| --- | --- | ---: | --- |
| 000 | b24 | 2852 | ColdFire text |
| b24 | b5c | 56 | Labels including one alignment byte |
| b5c | c68 | 268 | Scale, font, keys, pointers and speeds including one alignment byte |
| c68 | c78 | 16 | Four validity masks |
| c78 | e78 | 512 | 128 signed peak pairs |
| e78 | ea6 | 46 | Grid and capture state |
| ea6 | ebc | 22 | UI state including two alignment bytes |

ABI 8 file size is 76 + 60 × 4 hook bytes + 3772 image bytes +
116 × 4 relocation bytes = 4552. The loader consumes the hook and
relocation tables at admission. Its SDRAM pool charges 4800 bytes.
On the 1.40C development twin, compiling sizeof(struct runtime_module)
with m68k-elf-gcc -mcpu=54455 -ffreestanding -DMODWERK_RUNTIME_EVENTS
and the generated loader.h (89 site events) gives 1024. The loader
rounds each of the descriptor and image to 16 bytes, adding four bytes
after the image. No private sites, DSP tail, BSS or heap. Fixed base
tables, upload staging, the caller's 1024-byte LCD and one borrowed
128-byte stereo block already exist independent of this module.

## Stack

Count saved registers, locals, live outgoing arguments and four bytes
per return PC in unit.s. No recursion. Peak depths below callback entry
matched minimum A7 in the isolated runs. There was no hardware canary.

- Draw uses 56 + 40 + 4 into signed_field, then 16 + 12 + 4 into text,
  then 32 + 12 + 4 into dot, which saves 4. Total 184 bytes. The tail
  branch to number releases the signed_field frame first. Key and
  encoder use at most 4 and 20 bytes below entry respectively.
- Frame uses 40 + 12 + 4 into edge, then 24 + 24 + 4 into swing,
  which saves 8. Total 116 bytes. Capture runs outside edge.
- Allow one UI call interrupted by one audio call, each with a four-byte
  incoming return PC. Total module demand including stack is bounded by
  4800 + 188 + 120 = 5108 bytes. Stack space belongs to existing tasks.
  Base dispatch, incoming arguments and interrupt context belong to the
  platform. No extra allocation per track, DSP core or FX slot.

## ColdFire instruction model

Count every instruction line, even mutually exclusive paths. The frame
callback has 176, two clears cost 2 × 7, edge 126, two swing calls
2 × 34 and capture 67 including one iteration of its only loop.
Add 15 × 15 for the remaining stereo pairs at .L24. Total 676.
At the Scope comparison factor of 2.49216 cycles per instruction
this gives 1685 rounded up. This bounds the model, not silicon timing.

For a separate UI ceiling allow 5120 instructions for clearing, 128 ×
(184 + 2 × 25 + 7 × 10) for columns including height and byte fills,
120 × (19 + 12) for grid dots, 24 × (32 × 8 + 15 × (19 + 24) + 100)
for glyph lookup and pixels, and 2048 for setup, field and number calls.
This is under 80000 instructions or 199373 model cycles per redraw.
The draw task has no audio deadline. The frame price excludes this work.

## Isolated replay

Use the pinned ot_emu Machine core with the image at 0x40b00000,
adding that base at each of the 116 big-endian relocation offsets.
Enter the four hook offsets from the package with interrupts masked,
a synthetic return PC on the stack and arguments above it. Step until
return, count instructions and check final A7. These are isolated calls,
independent of the whole-project emulator comparison.

| Callback | Cases | Maximum instructions | Stimulus |
| --- | ---: | ---: | --- |
| Frame | 14336 | 543 | Both sources × eight rates × seven speeds × global/local × 64 blocks, alternating step ticks, silence, signed rails and ramps |
| Draw | 144 | 41635 | All columns valid at both rails, eight rates, both sources, gains −36/0/+36 and offsets −64/0/+63 |
| Encoder | 1785 | 64 | Indices 0 through 6, all integer deltas −127 through +127 |
| Key | 135 | 29 | DOWN, TEMPO, NO and releases plus codes 0 through 63 pressed and released |
