# Midi Nrpn testing

0.1.1-experimental: the protocol core runs on the host; the Octatrack module is not built.

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## On the unit

Not tested. No NRPN send, receive, persistence or UI has run on a unit.

## Host

`python3 -B sdk/drafts/midi-nrpn/test_nrpn.py`: passed on the host. Exercises the C core's 7/14-bit messages,
per-channel selection, playback-start and project-load cache resets, RPN cancellation, scaling and project-line
validation. It does not test the
instrument's routing, wire timing, storage integration or panel.

The candidate four-column page was checked by calculation using a 4-pixel character pitch and all permitted field
values. Each fits its 26-pixel cell; this does not verify the actual font, available hook drawing area or legibility.
No NRPN page was rendered or run on a unit.

## Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

## Performance

Not measured. Listing it needs evidence/performance.json: npm run perf:audit -- template coldfire (docs/MODULE_PERFORMANCE.md).
