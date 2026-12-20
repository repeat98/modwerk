; Ruiner -- original wavefold distortion insert (development draft).
; DSP ABI: init/proc insert effect. Current draft is passthrough (no audio processing yet).
; TODO: implement DRIVE/FOLD/OCTV/SUB/PHASE/ROUTE/NCH/TONE/BLEND/OUT processing.
; No `rep` instructions (use do loops). Keep DSP-only, no ColdFire audio work.
init:
        rts
proc:
        rts
