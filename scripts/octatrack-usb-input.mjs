// SPDX-License-Identifier: GPL-3.0-or-later
// Modwerk USB Audio 0.4.1+: 15 input counters followed by the two trim counts
// (usb_audio_input.py and usb_audio_configurable.py). The upstream tool expects a different format.
const fields = ['produced', 'consumed', 'pkts', 'lastn', 'lastfill', 'underruns', 'overruns', 'reprimes',
  'bad', 'frames', 'seconds', 'minfill', 'maxfill', 'err', 'partial']

export async function usbAudioInput(bench) {
  // Device recipient, unlike the base's interface requests. One read, no change to the stream or its counters.
  const bytes = await bench.controlIn(0xc0, 0x56, 0, 0, 64)
  if (!bytes) throw new Error('USB Audio input counters did not answer. Check that USB Audio 0.4.1 or later is running.')
  if (bytes.byteLength !== 64) throw new Error(`USB Audio input counters returned ${bytes.byteLength} bytes. Expected 64 for USB Audio 0.4.1 or later.`)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return {
    ...Object.fromEntries(fields.map((field, i) => ['in_' + field, view.getUint32(i * 4)])),
    absorbed: view.getUint16(60), repeated: view.getUint16(62),
  }
}
