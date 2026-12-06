# SPDX-License-Identifier: GPL-3.0-or-later
"""ELE2 OS files (.syx), the Analog Rytm MKI's: parse, rebuild with a new main OS, verify.

The SysEx transport is the ELE3 files' (syx.py). The container has no section table and no seal: a 0x18-byte header
(the magic, a build field, the 4-character version at 0x10, the main OS's load address at 0x14), then the main OS as
one packed stream (its length, its byte sum, the stream), the whole padded with zeros to 4 bytes. A rebuild changes
the stream, the version field and the framing messages' count; the rest is the stock file's, so given a stock file's
own stream, write() reproduces that file byte for byte. Layout: docs/RYTM_MKI_OS_RESEARCH.md; the browser's reader is
src/engine/elektron/ele2.ts.
"""
import struct

from . import syx
from .codec import elz, transport

HEADER, VERSION, LOAD_AT = 0x18, (0x10, 0x14), 0x14
MAIN = 3                  # the id a profile gives the main OS, as in ELE3 files; an ELE2 file holds nothing else
UPDATE_MAX = 0x1F0000     # most decoded bytes (preamble and container) the MKI's in-OS upgrade takes: ele2.ts' updateMax

SyxError = syx.SyxError


class Ele2File:
    """A parsed ELE2 OS file, from its bytes; the attributes syx._check_messages reads are named as Syx's."""

    def __init__(self, raw):
        self.raw = bytes(raw)
        self.sha256 = syx.sha(self.raw)
        msgs = syx._messages(self.raw)
        if len(msgs) < 3 or len(msgs[0]) != 16 or len(msgs[-1]) != 16:
            raise SyxError('no 16-byte framing messages at both ends')
        self.framing, self.data = (msgs[0], msgs[-1]), msgs[1:-1]
        if any(len(m) != 128 for m in self.data):
            raise SyxError('a data message is not 128 bytes')
        if any(m[1:4] != transport.MFR for m in msgs):
            raise SyxError('manufacturer id is not Elektron')
        self.device_id, self.k = msgs[0][4], msgs[0][8]
        stream = syx._decode(self.data)
        if len(stream) < 8 + HEADER + 8 or stream[8:12] != b'ELE2':
            raise SyxError('no ELE2 container')
        self.total, self.checksum = struct.unpack_from('>II', stream, 0)
        if self.total < HEADER + 8 or 8 + self.total > len(stream):
            raise SyxError('no ELE2 container')
        self.container = stream[8:8 + self.total]
        self.tail = stream[8 + self.total:]
        self.header = self.container[:HEADER]
        self.load = struct.unpack_from('>I', self.container, LOAD_AT)[0]
        end = HEADER + 8 + struct.unpack_from('>I', self.container, HEADER)[0]
        if end > self.total:
            raise SyxError('the main OS stream runs past the container')
        self.stored = self.container[HEADER:end]

    @property
    def version(self):
        return self.header[VERSION[0]:VERSION[1]].decode('ascii', 'replace')

    def section(self, sid):
        """The main OS, unpacked."""
        if sid != MAIN:
            raise KeyError(sid)
        if syx.classify(self.stored) != 'packed':
            raise SyxError('the main OS is not a packed stream with a valid byte sum')
        return elz.depack_section(self.stored)


def write(stock, stored_main, version=None):
    """-> .syx bytes: `stock` (an Ele2File) with its main OS stream replaced by `stored_main` and the version field set
    when `version` is given."""
    header = bytearray(stock.header)
    if version is not None:
        text = version.encode('ascii')
        if len(text) != 4:
            raise SyxError('the version field is exactly 4 characters')
        header[VERSION[0]:VERSION[1]] = text
    container = bytes(header) + bytes(stored_main)
    container += bytes(-len(container) % 4)
    stream = struct.pack('>II', len(container), transport.content_checksum(container)) + container
    return transport.encode_syx(stream, stock.device_id, stock.framing[0], stock.framing[1])


def verify(out, stock, want_main, dev, version=None):
    """Refuse (SyxError) unless `out` is `stock` (an Ele2File) with only the main OS stream and the version field
    changed, unpacking in place to `want_main` within the flash and the in-OS upgrade's buffer. -> the output's facts."""
    o = Ele2File(out)
    syx._check_messages(o, stock)
    got = transport.content_checksum(o.container)
    if got != o.checksum:
        raise SyxError('content checksum 0x%08x != preamble 0x%08x' % (got, o.checksum))
    if len(o.tail) >= syx.CHUNK or any(o.tail):
        raise SyxError('%d bytes after the container, or not zero' % len(o.tail))
    end = HEADER + len(o.stored)
    if o.total != end + (-end % 4) or any(o.container[end:]):
        raise SyxError('the container is not its stream padded with zeros to 4 bytes')
    if dev.flash_at + o.total > dev.flash_limit:
        raise SyxError('the container ends at flash 0x%x > 0x%x' % (dev.flash_at + o.total, dev.flash_limit))
    if 8 + o.total > UPDATE_MAX:
        raise SyxError('the update is %d bytes decoded, more than the upgrade buffer takes (%d)'
                       % (8 + o.total, UPDATE_MAX))
    changed = [i for i in range(HEADER) if o.header[i] != stock.header[i]]
    if any(not VERSION[0] <= i < VERSION[1] for i in changed):
        raise SyxError('ELE2 header differs outside the version field: %s' % changed)
    if version is not None and o.version != version:
        raise SyxError('version field %r, not %r' % (o.version, version))
    if o.load != dev.main_load:
        raise SyxError('the main OS loads at 0x%08x, not 0x%08x' % (o.load, dev.main_load))
    if syx.classify(o.stored) != 'packed':
        raise SyxError('the main OS is not a packed stream with a valid byte sum')
    img, gap = syx.inplace_depack(o.stored, dev)
    if img != bytes(want_main):
        raise SyxError('the main OS does not depack to the patched image')
    if elz.depack_section(o.stored) != img:
        raise SyxError('the main OS: the depacker disagrees with the in-place depack')
    if gap <= 0:
        raise SyxError('the main OS: the in-place depack overwrites unread input (gap %d)' % gap)
    return {
        'sha256': syx.sha(out), 'bytes': len(out), 'messages': len(o.data) + 2,
        'content_checksum': '0x%08x' % o.checksum, 'container_len': o.total,
        'flash_end': '0x%06x' % (dev.flash_at + o.total),
        'flash_headroom': dev.flash_limit - dev.flash_at - o.total,
        'update_headroom': UPDATE_MAX - 8 - o.total,
        'ele2_version': o.version,
        'main': {'section': MAIN, 'stored': len(o.stored), 'image': len(img), 'sha256': syx.sha(img),
                 'staged_to': '0x%08x' % (dev.stage + len(o.stored)), 'inplace_min_gap': gap},
        'untouched': ['the ELE2 header but for the version field'],
    }
