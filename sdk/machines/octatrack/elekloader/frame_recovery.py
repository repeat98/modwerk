# SPDX-License-Identifier: GPL-3.0-or-later
"""Instrument a private dev build. The receiver's two-pass placer sizes the extra code and relocates its branches."""
from pathlib import Path
import hashlib

SOURCE = Path(__file__).with_suffix('.asm')
# Core A only. SHA-256 over the two little-endian P words at each call site.
HOOKS = ((0xeb, 'fr_check', '63be9c7a2a5700b959dec1eef0dcca8401216d3d3c967e680952b0364d246f49'),
         (0x35d, 'fr_keep', 'a0b5ecb722245d0453b9f2a04d507ade10f0a5ca2555f24760312d803f24712b'))


class Recovery:
    def __init__(self, assemble):
        self.assemble = assemble
        self.labels = {}

    def __call__(self, path):
        # Both sizing and linking pass through here. Never touch the staged
        # window instructions, payload B or the original receiver source.
        if Path(path).name != 'receiver-A.asm':
            return self.assemble(path)
        private = Path(path).read_text()
        if private.count('\ndltable:\n') != 1:
            raise ValueError('Review the receiver table before adding the frame probe.')
        enriched = Path(path).with_name('receiver-A-recovery.asm')
        enriched.write_text(private.replace('\ndltable:\n', '\n' + SOURCE.read_text() + '\ndltable:\n'))
        result = self.assemble(str(enriched))
        self.labels = result[1]
        return result

    def sites(self, image, device, dsp, layout):
        core = layout['A']
        if core['window'] != 0x37e00 or core['windowWords'] > 0x1f0:
            raise ValueError('Frame probe would overlap the receiver in the shared X/Y/P window.')
        for pc, label, digest in HOOKS:
            target = core['receiver'] + self.labels[label]
            if not core['receiver'] <= target < core['table']:
                raise ValueError('Frame probe outside private P.')
            address = dsp.p_span(image, device, 'A', pc, pc + 2)
            offset = address - device.main_load
            stock = image[offset:offset + 6]
            if hashlib.sha256(stock).hexdigest() != digest:
                raise ValueError('Frame probe guard failed at P:%x.' % pc)
            call = (0x0bf080).to_bytes(3, 'little') + target.to_bytes(3, 'little')
            yield dict(addr=hex(address), stock=stock.hex(), op='bytes', kind='data', new=call.hex())
