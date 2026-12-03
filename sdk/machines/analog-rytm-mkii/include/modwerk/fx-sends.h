/* SPDX-License-Identifier: GPL-2.0-or-later */
/* Modwerk's Analog Rytm MKII base: the delay and reverb sends' hook. Once an audio block, after stock's send mixer
 * has filled both sends and before the delay runs, the base calls each C handler subscribed to ev_fx_sends, lowest
 * order first (build.json: "subscribe": [{"event": "ev_fx_sends", "fn": "my_sends", "order": 50}]). Each send is
 * 32 stereo frames, L R interleaved, 32-bit words as stock's send mixer writes them; a handler may add to them, and
 * the delay and the reverb then read what it left (stock adds the delay's REV output into the reverb send after
 * the delay). Audio interrupt: short, no call that blocks, little stack (audio-stack.json). The base puts the EMAC
 * back after the handlers (MACSR, MASK, the four accumulators clear). Every variant (base/fxsends.s). */
#ifndef MODWERK_FX_SENDS_H
#define MODWERK_FX_SENDS_H

typedef void mw_fx_sends_fn(int *delay_send, int *reverb_send);

#endif
