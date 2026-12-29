# Beat Scope

Select an audio track on an Octatrack MKI or MKII with Modwerk on OS 1.40C.
Hold DOWN and tap TEMPO. Release DOWN. Press NO to close.

Choose either Beat Scope or Scope. Both use DOWN + TEMPO and cannot
be selected together. TEMPO on its own opens the normal tempo window
when Beat Scope is closed.

- A sets display gain from −36 to +36 dB in 1 dB steps. Start at 0 dB.
- B moves the waveform and grid together by −64 to +63 pixels.
- C selects FREE, 1/16, 1/8, 1/4 (default), 1/2, 1, 2 or 4 bars.
  One bar means 16 track steps. FREE sweeps in about 93 ms.

- D selects the source. Turn right for MAIN, left for the selected track.
  The top right reads TRACK or MAIN. T1–T8 still identifies the timing reference.

A and C move one setting per three encoder counts. A fast turn advances
at most one setting per input event. Reversing clears partial motion.

TRACK is post-FX and pre-fader. MAIN reads the stereo output buffer after
mixing, including master-track processing. Both display the mono average. Opposite polarities can cancel.
The trace updates in place, with no decay. STOP holds the last trace.
PLAY starts a fresh sweep. Track steps keep rolling across pattern loops.
Changing tracks or patterns starts a new capture. Timing follows tempo,
track speed and swing. No FX slot, project writes or saved settings.

## Implementation

The base supplies module_key, module_enc, module_draw and ev_usb_frame.
The frame hook reads one 16-sample stereo block and keeps one signed pair
of extrema per column. The compositor draws the 128 × 64 one-bit overlay.
No stock patches. The card build needs the platform DRAM reserve.

Timing record references come from Euclid and louiskoehler's Duck.
Audio buffer layouts follow the USB Audio module's read-back documentation.
