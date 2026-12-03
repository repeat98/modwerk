        .text
        .balign 4
        .global cx_take_midi_note_on
cx_take_midi_note_on:
        .long   0, po_mon
        .global cx_take_midi_note_off
cx_take_midi_note_off:
        .long   0, po_moff
        .global cx_take_fm_lfo_depth
cx_take_fm_lfo_depth:
        .long   0, cx_lfo_standalone
        .global cx_take_fm_lfo_depth_frame
cx_take_fm_lfo_depth_frame:
        .long   0, cx_lfo_frame
        .global cx_take_fm_lfo_page
cx_take_fm_lfo_page:
        .long   0, cx_lfo_page
        .global cx_take_fm_amp_release
cx_take_fm_amp_release:
        .long   0, po_rel
        .global cx_take_fm_sequencer_retrig
cx_take_fm_sequencer_retrig:
        .long   0, po_retrig
        .global cx_take_fm_voice_kill
cx_take_fm_voice_kill:
        .long   0, po_kill
        .global cx_take_midi_live_record_event
cx_take_midi_live_record_event:
        .long   0, po_mrec
        .global cx_take_midi_live_record_trig
cx_take_midi_live_record_trig:
        .long   0, po_mtrig
        .global cx_take_fm_amp_setup_stage
cx_take_fm_amp_setup_stage:
        .long   0, po_ampstage
        .global cx_take_fm_amp_draw_names
cx_take_fm_amp_draw_names:
        .long   0, po_ampdraw1
        .global cx_take_fm_amp_draw_nibbles_a
cx_take_fm_amp_draw_nibbles_a:
        .long   0, po_ampdraw2
        .global cx_take_fm_amp_draw_nibbles_b
cx_take_fm_amp_draw_nibbles_b:
        .long   0, po_ampdraw3
        .global cx_take_fm_amp_edit
cx_take_fm_amp_edit:
        .long   0, po_ampedit
        .global cx_take_fm_amp_live_lane
cx_take_fm_amp_live_lane:
        .long   0, po_amplane
        .global cx_take_fm_octave_func
cx_take_fm_octave_func:
        .long   0, po_octave
        .global cx_take_fm_slot_assign
cx_take_fm_slot_assign:
        .long   0, po_assign
        .global cx_take_fm_load_selector
cx_take_fm_load_selector:
        .long   0, po_loadsel
        .global cx_take_fm_frame_source
cx_take_fm_frame_source:
        .long   0, po_fmsource
        .global cx_take_playback_page_resolve
cx_take_playback_page_resolve:
        .long   0, pg_resolve
        .global cx_fm_transport_stop
cx_fm_transport_stop:
        jmp     cx_hook_transport_stop
        .global cx_midi_chromatic_on_gate
cx_midi_chromatic_on_gate:
        jmp     cx_hook_midi_chromatic_on_gate
        .global cx_midi_chromatic_off_gate
cx_midi_chromatic_off_gate:
        jmp     cx_hook_midi_chromatic_off_gate
        .global cx_fmstart
        .type   cx_fmstart, @function
cx_fmstart:
        jmp     po_fmstart
        .size   cx_fmstart, .-cx_fmstart
        .balign 4
        .global cx_machine
cx_machine:
        .long   1                      | MODWERK_MACHINE_ABI
        .byte   'C', 'X', 1, 1
        .long   cx_machine_label
        .long   785                    | PROTECT | SETUP_ALL | START | NATIVE_FLEX
        .long   0
        .long   fm_defaults
        .long   0                      | base signs the Part and applies fm_defaults
        .long   0                      | admit_track
        .long   0                      | base resolves the CX signature
        .long   fm_track_page          | track_page (Modwerk registry; not fm_descriptor)
        .long   cx_ui_tick             | ui_tick (registry; not fm_tick)
        .long   0                      | leave
        .long   0                      | pool_open
        .long   0                      | pool_left
        .long   0                      | choice_left
        .long   0                      | list_draw
        .long   sy_render              | render
        .long   0                      | PROTECT lets the base validate FLEX safely
        .word   0, 0
        .byte   0, 0, 0, 0
cx_machine_label:
        .asciz  "CX OSC"
        .balign 4
        .global cx_machine_start
        .type   cx_machine_start, @object
        .size   cx_machine_start, 16
cx_machine_start:
        .long   1                      | MODWERK_MACHINE_START_ABI
        .long   16
        .long   cx_machine
        .long   cx_fmstart
