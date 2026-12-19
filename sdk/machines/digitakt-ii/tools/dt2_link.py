#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""The Digitakt II development link's host (sdk/machines/digitakt-ii/elekloader/base/link.c).

    dt2_link.py ident                # link version, messages received and dropped, ticks
    dt2_link.py screen [--png F]     # the frame on the screen, as text (and a PNG)
    dt2_link.py press KEY [KEY...]   # press and let go, one after the other (dt2_link.py keys lists them, or an id)
    dt2_link.py hold KEY / let KEY   # press, or let go of, one key (FUNC + TRIG: hold FUNC, press TRIG1, let FUNC)
    dt2_link.py turn ENC DELTA       # an encoder (A-H, LEVEL) by DELTA detents, up to 8 a message
    dt2_link.py release / disarm     # let go of every key the link holds / and turn the arm off
    dt2_link.py load [--cycles]      # CPU and DSP load, optionally with exact DSP peak and remaining cycles
    dt2_link.py diag [--save F]      # the diagnostics log (the Octatrack's layout): its size, and its bytes into F
    dt2_link.py store-test           # armed: /MODWERK made or recognised, a test file written, read back, deleted
    dt2_link.py freeze SECONDS       # armed: the UI stands still that long (audio goes on), to test FREEZE logging
    dt2_link.py ramboot IMAGE.syx    # armed: upload, then boot it from RAM without writing the flash (LINK.md)
    dt2_link.py bootdiag             # what the boot gate found at the last start, and how far a RAM boot came
    dt2_link.py loader               # the runtime loader's state: phase, the live set's digest, staged bytes
    dt2_link.py mods                 # the module pool's free bytes and the installed modules by id and state
    dt2_link.py install MODULE.mwrm  # save to the +Drive and check the installed set
    dt2_link.py uninstall MODULE.mwrm   # remove from the +Drive and check the installed set
    dt2_link.py test MODULE.mwrm [--seconds N]  # hardware check in RAM, then restore the starting set
Keys and turns need SETTINGS > MODWERK > SETTINGS > REMOTE CTRL on (it is at every boot); a person at the panel stops them for about 2 s.

Identity, load and inventory work on release bases. Remote controls and RAM boot require a development base.
Use mido with a MIDI backend.
The wire format is the Analog Rytm MKII link's (sdk/machines/analog-rytm-mkii/LINK.md)."""
import argparse
import binascii
from contextvars import ContextVar
import hashlib
import struct
import sys
import time
import zlib

HEADER = bytes([0xF0, 0x7D, ord('M'), ord('W'), ord('L'), 1])
CMD = {'ident': 0x01, 'disarm': 0x02, 'key': 0x10, 'enc': 0x11, 'release': 0x12, 'ramboot': 0x14, 'screen': 0x20,
       'diag': 0x22, 'load': 0x23, 'log': 0x24, 'bootdiag': 0x25, 'freeze': 0x26, 'upload': 0x30, 'mods': 0x33, 'set': 0x35,
       'store-test': 0x34}
# The stored set's results (setstore.h, enum mw_set_result).
STORED = ['waiting', 'empty', 'restored', 'partly restored', 'skipped (SETTINGS held)', 'damaged', 'saved', 'not saved', 'foreign /MODWERK', 'full (64 MB reserve)', 'lost', 'I/O error',
          'stop playback first', 'refused', 'busy']


def stored(word):
    return '%s, %d modules, generation %d' % (STORED[word & 0xff] if word & 0xff < len(STORED) else word & 0xff,
                                              word >> 8 & 0xff, word >> 16)
STATUS = {0: 'ok', 1: 'not armed (SETTINGS > MODWERK > SETTINGS > REMOTE CTRL)', 2: 'bad request', 3: 'busy', 4: 'out of range',
          5: 'a person is at the unit', 6: 'an OS upload waits at UPGRADE OS NOW?: confirm it at the unit',
          7: 'no UPGRADE OS NOW? waits for this upload: nothing pressed'}
# Panel key ids as stock's messages carry them (OS 1.17), read from the diagnostics log's last keys on a unit
# (9 December 2026): the Digitone II's numbers for the keys both panels have.
KEYS = {'TRIGPAGE': 0x01, 'SRC': 0x02, 'FLTR': 0x03, 'AMP': 0x04, 'FX': 0x05, 'MOD': 0x06, 'PRESETKIT': 0x07,
        'SETTINGS': 0x08, 'TEMPO': 0x09, 'YES': 0x0a, 'UP': 0x0b, 'NO': 0x0c, 'LEFT': 0x0d, 'DOWN': 0x0e, 'RIGHT': 0x0f,
        'TRK': 0x10, 'FUNC': 0x11, 'KEYBOARD': 0x12, 'RECORD': 0x13, 'PLAY': 0x14, 'STOP': 0x15, 'PAGE': 0x16,
        'PTN': 0x17, 'SONG': 0x18, 'SAMPLING': 0x32, **{'TRIG%d' % (i + 1): 0x19 + i for i in range(16)}}
# Not pressed alone on a unit: an encoder's push, which stock reads as is_key_held(encoder + 40) when a turn arrives.
KEYS.update({'PUSH' + name: number + 40 for name, number in {**{chr(ord('A') + i): i + 1 for i in range(8)}, 'LEVEL': 9}.items()})
ENCODERS = {**{chr(ord('A') + i): i + 1 for i in range(8)}, 'LEVEL': 9}
DOWN, RELEASE = 0x01, 0x10


def u32(v):
    return bytes((v >> (7 * i)) & 0x7f for i in range(5))


def get32(b, at):
    return b[at] | b[at + 1] << 7 | b[at + 2] << 14 | b[at + 3] << 21 | (b[at + 4] & 0x0f) << 28


def unpack7(b):
    out = bytearray()
    for i in range(0, len(b), 8):
        top = b[i]
        for k, c in enumerate(b[i + 1:i + 8]):
            out.append(c | (0x80 if top & (0x40 >> k) else 0))
    return bytes(out)


# A frame is 128x64 pixels, 1 bit each, 1024 bytes; the unit sends it in eight parts. It copies the frame when part 0
# is asked for and sends every part from that copy, each with the copy's number. No request names an address.
FRAME_BYTES = 1024
SCREEN_PART = 128


def frame_rows(fb):
    """The 1024-byte frame as 64 rows of 128 pixels, top row first (the Analog Rytm MKII's layout)."""
    return [[(fb[(7 - y // 8) + 8 * x] >> (y % 8)) & 1 for x in range(128)] for y in range(64)]


def ascii_art(rows):
    chars = {(1, 1): '\u2588', (1, 0): '\u2580', (0, 1): '\u2584', (0, 0): ' '}
    return '\n'.join(''.join(chars[(a, b)] for a, b in zip(rows[y], rows[y + 1])) for y in range(0, len(rows), 2))


def png(rows, scale=3):
    raw = b''.join((bytes([0]) + bytes(255 if px else 0 for px in row for _ in range(scale))) * scale for row in rows)
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', binascii.crc32(t + d) & 0xffffffff)
    head = struct.pack('>IIBBBBB', len(rows[0]) * scale, len(rows) * scale, 8, 0, 0, 0, 0)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', head) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')


def request(seq, name, *values, raw=b''):
    return HEADER + bytes([seq & 0x7f, CMD[name]]) + b''.join(u32(v) for v in values) + raw + b'\xF7'


def pack7(data):
    """The link's byte blocks: groups of up to seven, each led by a byte holding their top bits (the first's in bit 6)."""
    out = bytearray()
    for i in range(0, len(data), 7):
        chunk = data[i:i + 7]
        out.append(sum(0x40 >> k for k, b in enumerate(chunk) if b & 0x80))
        out.extend(b & 0x7f for b in chunk)
    return bytes(out)


def parse(msg):
    """A reply's (seq, cmd, status, payload) or None."""
    if len(msg) < len(HEADER) + 4 or msg[:len(HEADER)] != HEADER or msg[-1] != 0xF7 or not msg[len(HEADER) + 1] & 0x40:
        return None
    return msg[6], msg[7] & 0x3f, msg[8], msg[9:-1]


class LinkError(Exception):
    """No acceptable reply: the caller decides whether that ends the command."""


# The sequence number: advanced for every request, so a late reply to an earlier one (this run or the last) never
# matches the current one. Seeded from the clock so two runs in a row start apart.
_seq = [int(time.time() * 10)]
exchange_observer = ContextVar('dt2_exchange_observer', default=None)


class MidiLine:
    """The unit's USB MIDI pair, through mido."""

    def __init__(self, port):
        import mido
        self.mido = mido
        pick = lambda names: [n for n in names if port.lower() in n.lower()]
        ins, outs = pick(mido.get_input_names()), pick(mido.get_output_names())
        if len(ins) != 1 or len(outs) != 1:
            sys.exit('Need exactly one MIDI input and output named like %r.' % port)
        self.inp, self.out = mido.open_input(ins[0]), mido.open_output(outs[0])

    def drain(self):
        for _ in self.inp.iter_pending():
            pass

    def send(self, frame):
        self.out.send(self.mido.Message('sysex', data=frame[1:-1]))

    def poll(self):
        """The next SysEx message as F0..F7 bytes, or None."""
        m = self.inp.poll()
        while m is not None and m.type != 'sysex':
            m = self.inp.poll()
        return None if m is None else bytes([0xF0]) + bytes(m.data) + b'\xF7'

    def close(self):
        self.inp.close()
        self.out.close()


def exchange(line, name, *values, timeout=2.0, accept=None, raw=b''):
    """Send one request on line and return the first reply with its sequence number, its command and, if given,
    accept(reply) true. Anything else (a late reply to an earlier request, a short reply) is skipped."""
    _seq[0] += 1
    seq = _seq[0] & 0x7f
    line.drain()
    observe = exchange_observer.get()
    if observe:
        observe('send', name, seq)
    line.send(request(seq, name, *values, raw=raw))
    end = time.time() + timeout
    while time.time() < end:
        msg = line.poll()
        if msg is None:
            time.sleep(0.002)
            continue
        got = parse(msg)
        if got and got[0] == seq and got[1] == CMD[name] and (accept is None or accept(got)):
            if observe:
                count = get32(got[3], 5) if name == 'ident' and not got[2] and len(got[3]) >= 10 else None
                observe('reply', name, seq, got[2], count)
            return got
    if observe:
        observe('timeout', name, seq)
    raise LinkError('No answer: is a development base with the link on the unit, and USB MIDI connected?')


def ask(name, *values, port='Digitakt II', timeout=2.0, accept=None, line=None, raw=b''):
    own = line is None
    line = MidiLine(port) if own else line
    try:
        return exchange(line, name, *values, timeout=timeout, accept=accept, raw=raw)
    except LinkError as e:
        sys.exit(str(e))
    finally:
        if own:
            line.close()


def packed_len(n):
    """The length of n bytes packed 7 in 8, as link.c's pack() writes them."""
    return n + (n + 6) // 7


def screen_reply_fits(off, number=None):
    """A screen reply is this request's only if it echoes off, carries exactly one part and, after part 0, the number
    of part 0's copy (or is a refusal)."""
    def fits(got):
        _, _, status, p = got
        if status:
            return True
        return len(p) == 10 + packed_len(SCREEN_PART) and get32(p, 0) == off and (number is None or get32(p, 5) == number)
    return fits


def screen_part(off, port, line=None, number=None):
    """(the copy's number, the part's bytes)."""
    _, _, status, p = ask('screen', off, port=port, accept=screen_reply_fits(off, number), line=line)
    if status:
        sys.exit('refused: ' + STATUS.get(status, str(status)))
    return get32(p, 5), unpack7(p[10:])[:SCREEN_PART]


def screen(port, line=None):
    """The frame on the screen: part 0 makes the unit copy it, the other seven come from that copy, so it never tears."""
    own = line is None
    line = MidiLine(port) if own else line
    try:
        number, first = screen_part(0, port, line)
        return first + b''.join(screen_part(at, port, line, number)[1] for at in range(SCREEN_PART, FRAME_BYTES, SCREEN_PART))
    finally:
        if own:
            line.close()


# The boot gate's limits (link.c): the unpacked OS ends below the mailbox at 0x403a0ed0, and the container fits the
# copy at 0x47000000 below the mod area.
IMAGE_MAX, CONTAINER_MAX = 0x3a0ad0, 0x300000
BOOT_STATUS = {0: 'the flashed OS, no RAM boot asked', 1: 'booted from RAM', 2: 'a mailbox, but not after a software reset',
               3: "the mailbox's check word", 4: 'lengths out of bounds', 5: "the copied container's CRC",
               6: 'no MAIN OS section', 8: 'the unpacked image was wrong (reset, flashed OS)'}
STAGES = {1: 'the command was taken', 2: "stock's job reached the flash call", 3: "stock's wait returned",
          4: 'the drain returned', 5: 'the data cache was off', 6: 'the container was copied'}


def rytm_link():
    import importlib.util
    from pathlib import Path
    spec = importlib.util.spec_from_file_location(
        'rytm_link', Path(__file__).resolve().parents[2] / 'analog-rytm-mkii/tools/rytm_link.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def ramboot_args(syx):
    """(unpacked length, CRC32, container length, CRC32) of the image's MAIN OS, as the Rytm link computes them,
    refused where the Digitakt II's gate would refuse it."""
    ulen, ucrc, clen, ccrc = rytm_link().ramboot_args(syx)
    if ulen > IMAGE_MAX or clen > CONTAINER_MAX:
        raise ValueError('the image unpacks to %d bytes (limit %d) from a %d-byte container (limit %d)'
                         % (ulen, IMAGE_MAX, clen, CONTAINER_MAX))
    return ulen, ucrc, clen, ccrc


BOOT_RAM = 1


def ramboot_result(v, want_crc):
    """(success, message) from an ident reply's values after a RAM boot: success only for status 1 (booted from RAM)
    with the image CRC asked for. A fallback to the flashed OS, a short reply or another CRC is a failure."""
    if len(v) < 11:
        return False, 'the unit answered without a boot status (%d values): not a RAM boot' % len(v)
    message = 'boot status %d: %s; image crc %08x (wanted %08x)' % (v[9], BOOT_STATUS.get(v[9], '?'), v[10], want_crc)
    return v[9] == BOOT_RAM and v[10] == want_crc, message


def ask_ident_once(port):
    """ident's values, or None when nothing (or a refusal) came back within a second, or while the port is gone or
    still appearing: it vanishes in the RAM boot's reset, and the MIDI backend can fail while it enumerates (on a unit,
    5 December 2026: rtmidi's InvalidPortError, after the RAM boot had gone through)."""
    try:
        line = MidiLine(port)
    except (SystemExit, Exception):
        return None
    try:
        _, _, status, p = exchange(line, 'ident', timeout=1.0)
    except LinkError:
        return None
    finally:
        line.close()
    return None if status else [get32(p, 5 * i) for i in range(len(p) // 5)]


def wait_ramboot(want_crc, ident, tries=60, pause=1.0):
    """Wait for the unit after a RAM boot's reset: (success, message), success only as ramboot_result says."""
    for _ in range(tries):
        try:
            v = ident()
        except SystemExit:
            v = None
        if v is None:
            time.sleep(pause)
            continue
        return ramboot_result(v, want_crc)
    return False, 'The unit did not answer within a minute after the reset; power cycle it to get the flashed OS back.'


def upload(syx, port):
    """Stock's OS upgrade over USB (os-upgrade.ts's messages): returns once the unit asks UPGRADE OS NOW?."""
    import mido
    rl = rytm_link()
    pick = lambda names: [n for n in names if port.lower() in n.lower()]
    msgs = rl.ek_upgrade_messages(syx)
    with mido.open_input(pick(mido.get_input_names())[0]) as inp, mido.open_output(pick(mido.get_output_names())[0]) as out:
        for _ in inp.iter_pending():
            pass
        for i, (seq, req) in enumerate(msgs):
            out.send(mido.Message('sysex', data=req[1:-1]))
            reply, end = None, time.time() + 10
            while reply is None and time.time() < end:
                m = inp.poll()
                if m is None:
                    time.sleep(0.001)
                    continue
                if m.type == 'sysex' and bytes(m.data[:5]) == rl.EK_HEADER[1:]:
                    d = rl.ek_decode(bytes([0xF0]) + bytes(m.data) + b'\xF7')
                    if len(d) > (9 if i else 5) and (d[2] << 8 | d[3]) == seq and d[4] == (0xD0 if i == 0 else 0xD1):
                        reply = d
            if reply is None:
                sys.exit('No answer to upgrade message %d of %d: the unit stays on its OS.' % (i + 1, len(msgs)))
            status = reply[5] if i == 0 else reply[9]
            if (i == 0 and status) or status > 1:
                sys.exit('The unit refused message %d (status %d): it stays on its OS.' % (i + 1, status))
            if i and status == 1:
                if i != len(msgs) - 1:
                    sys.exit('The unit said done early; nothing confirmed.')
                return
    sys.exit('The unit never said the upload was complete; nothing confirmed.')


# ---- the runtime loader: its upload controller's wire v1 (sdk/runtime/upload/README.md) over the link's upload ------
REFUSALS = ['ok', 'malformed', 'memory', 'conflict', 'full', 'busy', 'cycles', 'in use', 'stock (the bytes under a site are not the stock bytes its hash names)',
            'event (a site meets a stock site the base owns as an event)', 'feature', 'ui open', 'buffer']  # loader.h runtime_refusal
MU = {'hello': 0, 'enter': 1, 'begin': 2, 'chunk': 3, 'verify': 4, 'commit': 5, 'accept': 6, 'rollback': 7, 'abort': 8,
      'leave': 9}
MU_RESULT = ['ok', 'state', 'unsafe (the unit plays: stop it)', 'identity', 'limit', 'stale', 'length', 'conflict',
             'hash', 'rejected', 'backend (the loader refused the package)', 'needs recovery', 'progress']
MU_PHASE = ['normal', 'ready', 'receiving', 'verified', 'pending', 'trial', 'recovery', 'publishing']
CHUNK = 2048                            # bytes a frame: about 2.4 KB of SysEx, well inside what stock passes on
FIELDS = ('result', 'phase', 'known', 'generation', 'last', 'current', 'received', 'capacity')


def removal(module):
    """The package that removes a module: ABI 4 with no image, hooks or sites, and the module's id
    (sdk/runtime/loader/README.md), taken from an ABI 4 file of it."""
    if len(module) < 32 or module[:4] != b'MWRM' or struct.unpack('>H', module[4:6])[0] < 4:
        raise ValueError('not an ABI 4 runtime module')
    return b'MWRM' + struct.pack('>H', 4) + bytes(22) + module[28:32]


def frame(command, transaction, session, body=b''):
    return b'MWUP' + struct.pack('>HHII', 1, MU[command], transaction, len(body)) + session + body


def response(data):
    if len(data) < 144 or data[:4] != b'MWUR':
        raise ValueError('not a controller response')
    r = dict(zip(FIELDS, struct.unpack('>8I', data[16:48])))
    r.update(command=struct.unpack('>H', data[6:8])[0], base=data[48:80], session=data[80:112], active=data[112:144])
    return r


def submit(command, transaction, session, body=b'', port='Digitakt II', want=(0,)):
    """One controller frame and its response; exits when the result is not one of `want`."""
    _, _, status, p = ask('upload', raw=pack7(frame(command, transaction, session, body)), port=port, timeout=10.0)
    if status:
        sys.exit('%s: %s' % (command, STATUS.get(status, str(status))))
    r = response(unpack7(p))
    if r['command'] != MU[command]:
        sys.exit('%s: the response is for another command' % command)
    if r['result'] not in want:
        sys.exit('%s: %s (phase %s)' % (command, MU_RESULT[r['result']] if r['result'] < len(MU_RESULT) else r['result'],
                                        MU_PHASE[r['phase']] if r['phase'] < len(MU_PHASE) else r['phase']))
    return r


def hello(port):
    return submit('hello', 0, bytes(32), port=port)


def load(package, port, h):
    """Abort rejected uploads without waiting for the controller's idle timeout."""
    if h['phase'] != 0:
        sys.exit('loader busy, wait for the transfer to finish')
    session, tx = h['session'], h['last'] + 1
    try:
        return stage_and_publish(package, session, tx, h, port)
    except SystemExit:
        now = hello(port)
        if now['phase'] in (2, 3):                  # receiving, verified: drop what was staged
            submit('abort', tx, session, port=port, want=range(13))
            now = hello(port)
        if now['phase'] == 1:                       # ready: out of upload mode
            submit('leave', now['current'], session, port=port, want=range(13))
        raise


def stage_and_publish(package, session, tx, h, port):
    submit('enter', 0, session, port=port)
    digest = hashlib.sha256(package).digest()
    submit('begin', tx, session, h['base'] + digest + struct.pack('>II', h['generation'], len(package)), port=port)
    for at in range(0, len(package), CHUNK):
        submit('chunk', tx, session, struct.pack('>I', at) + package[at:at + CHUNK], port=port)
    submit('verify', tx, session, port=port)
    r = submit('commit', tx, session, port=port, want=(0, 12))
    for _ in range(400):
        if r['result'] != 12:
            break
        time.sleep(0.05)
        r = submit('commit', tx, session, port=port, want=(0, 12))
    if r['phase'] != 4 or r['active'] != digest:
        sys.exit('commit: the unit did not report the package active (phase %s)' % MU_PHASE[r['phase']])
    r = submit('leave', tx, session, port=port)
    if r['phase'] != 5:
        sys.exit('leave: package did not start (phase %s)' % MU_PHASE[r['phase']])
    return tx, session


def installed(port):
    """Read one consistent +Drive generation, including disabled modules."""
    modules, first, snapshot = {}, 0, None
    while True:
        page = unpack7(ok('set', first, port=port))
        total, state = struct.unpack('>2I', page[:8])
        if snapshot is not None and snapshot != (total, state):
            sys.exit('the module list changed while reading it')
        snapshot = total, state
        count = min(3, total - first)
        if total > 255 or len(page) < 8 + count * 24 or (state >> 8 & 255) != total:
            sys.exit('incomplete +Drive module list')
        for i in range(count):
            row = page[8 + 24 * i:32 + 24 * i]
            key = bytes(row[:4])
            if key in modules or max(row[4:6]) > 1 or not any(row[8:24]):
                sys.exit('could not verify the installed packages')
            modules[key] = (row[4], row[5], bytes(row[8:24]))
        first += count
        if first == total:
            return state, modules


def wait_ready(port, activating=False, machine=False):
    """Wait for the sound chip, including the two development machine slots.
    Word 21 returns from D to E on the last acknowledgement. Word 22 is
    just a send cursor, even when it reports the complete byte count.
    """
    end = time.monotonic() + 5
    while time.monotonic() < end:
        ident = ok('ident', port=port)
        if len(ident) < 95:
            sys.exit('this base cannot confirm +Drive saves')
        state = get32(ident, 90)
        fx = get32(ident, 100) if len(ident) >= 105 else 0
        if fx >> 28 == 0xd:
            if fx & 0x0ffffffc:
                sys.exit('the sound chip could not load a machine')
            if not (fx & 3):
                sys.exit('missing machine acknowledgement')
            time.sleep(0.1)
            continue
        if machine and fx >> 28 != 0xe:
            sys.exit('missing machine acknowledgement')
        bits = 15 if fx >> 30 == 2 else 14 if fx >> 28 == 14 else 0
        mask = (1 << bits) - 1
        if fx >> bits & mask:
            sys.exit('the sound chip could not load an effect')
        if not (fx & mask) and (activating or (state & 255) not in (0, 7)):
            return state
        time.sleep(0.1)
    sys.exit('the +Drive or sound chip is still busy, check the installed modules')


MODULE_COMMANDS = ('install', 'uninstall', 'test')


def change_module(command, package, port, seconds=0):
    if command not in MODULE_COMMANDS:
        raise ValueError('Expected install, uninstall or test')
    # Preserve the ABI 9 feature before uninstall replaces the package with its removal record.
    machine = package[:6] == b'MWRM\x00\x09' and package[76:78] == b'\x40\x00'
    before = hello(port)
    if command != 'test':
        empty = removal(package)  # validate the id before any write
        state = wait_ready(port, machine=machine)
        if state & 255 not in (1, 2, 6):
            sys.exit('check the +Drive before changing modules: ' + stored(state))
        read, expected = installed(port)
        if read != state:
            sys.exit('the installed set changed, check again')
        key = package[28:32]
        if command == 'uninstall':
            if key not in expected:
                sys.exit('module is not installed')
            del expected[key]
            package = empty
        else:
            if len(package) == 32:
                sys.exit('use uninstall to remove a module')
            expected[key] = (1, 1, hashlib.sha256(package).digest()[:16])
    tx, session = load(package, port, before)
    save = False
    try:
        if machine or command != 'test':
            wait_ready(port, activating=True, machine=machine)
        if command != 'test':
            save = True
        else:
            end = time.monotonic() + seconds
            while time.monotonic() < end:
                ident = ok('ident', port=port)
                if len(ident) >= 70:
                    print('  modules live %d, test value %08x' % (get32(ident, 60), get32(ident, 65)))
                hello(port)
                time.sleep(1)
    finally:
        now = hello(port)
        if (now['phase'] != 5 or now['session'] != session or now['current'] != tx
                or now['active'] != hashlib.sha256(package).digest() or now['generation'] != before['generation'] + 1):
            sys.exit('transfer changed, check the installed modules')
        submit('enter', 0, session, port=port)
        submit('accept' if save else 'rollback', tx, session, port=port)
        after = submit('leave', tx, session, port=port)
        if after['phase'] != 0 or after['active'] != (now if save else before)['active']:
            sys.exit('could not confirm the active set')
    if command == 'test':
        if machine:
            wait_ready(port, activating=True, machine=True)
        print('starting set restored')
        return
    saved = wait_ready(port, machine=machine)
    if saved & 255 != 6 or installed(port) != (saved, expected):
        sys.exit('could not confirm the requested +Drive set: ' + stored(saved))
    print('installed set verified on the +Drive')


def ok(name, *values, port):
    _, _, status, p = ask(name, *values, port=port)
    if status:
        sys.exit('%s: %s' % (name, STATUS.get(status, str(status))))
    return p


def key_id(name):
    return KEYS[name.upper()] if name.upper() in KEYS else int(name, 0)


# The log's header (struct diag_log up to freeze_state): diag.c raises its seq, and loads or incidents, with every
# record it finishes, and changes freeze_state as a freeze starts and ends, so an unchanged header means no record
# was written in between. Every log part also carries the seq.
LOG_HEADER = 40
LOG_PART = 128
LOG_TRIES = 3


def log_reply_fits(off, n):
    """A log reply is this request's only if it echoes off and carries exactly the n bytes of that part (or is a
    refusal)."""
    def fits(got):
        _, _, status, p = got
        if status:
            return True
        return len(p) == 10 + packed_len(n) and get32(p, 0) == off
    return fits


def log_part(off, size, port, line):
    """(the log's seq, the part's bytes): the unit reads its own log; the host names only the offset."""
    n = min(LOG_PART, size - off)
    _, _, status, p = ask('log', off, port=port, accept=log_reply_fits(off, n), line=line)
    if status:
        sys.exit('log: ' + STATUS.get(status, str(status)) + ': nothing saved')
    return get32(p, 5), unpack7(p[10:])[:n]


def read_stable_log(size, port, line):
    """The log's size bytes, read while it stood still: part 0 (the header) before the rest and again after it, the
    same header and the same seq in every part, or the read is repeated (LOG_TRIES in all). A log that keeps changing
    exits nonzero; a capture is never a header from before a write with records from after it."""
    for _ in range(LOG_TRIES):
        seq, first = log_part(0, size, port, line)
        parts = [log_part(o, size, port, line) for o in range(LOG_PART, size, LOG_PART)]
        seq_after, again = log_part(0, size, port, line)
        if all(s == seq for s, _ in parts) and seq_after == seq and again[:LOG_HEADER] == first[:LOG_HEADER]:
            data = first + b''.join(b for _, b in parts)
            if len(data) != size:
                sys.exit('the log came back %d bytes of %d: nothing saved' % (len(data), size))
            return data
    sys.exit('the log changed during each of %d reads (a record was written): nothing saved; try again' % LOG_TRIES)


def save_log(size, path, port, line=None):
    """The log's size bytes into path, only when every part came back whole (each reply is checked) and no record was
    written during the read (read_stable_log): the file is written beside path and renamed over it, so a failed read
    leaves an earlier capture as it was."""
    import os
    import tempfile
    own = line is None
    line = MidiLine(port) if own else line
    try:
        data = read_stable_log(size, port, line)
    finally:
        if own:
            line.close()
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(os.path.abspath(path)), prefix='.dn2-diag-')
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(data)
        os.replace(tmp, path)
    except BaseException:
        os.unlink(tmp)
        raise
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--port', default='Digitakt II')
    sub = parser.add_subparsers(dest='cmd', required=True)
    sub.add_parser('ident')
    for name in ('press', 'hold', 'let'):
        sub.add_parser(name).add_argument('keys', nargs='+')
    turn = sub.add_parser('turn')
    turn.add_argument('enc')
    turn.add_argument('delta', type=int)
    sub.add_parser('release')
    sub.add_parser('disarm')
    sub.add_parser('keys')
    sub.add_parser('store-test')
    sub.add_parser('freeze').add_argument('seconds', type=float)
    sub.add_parser('ramboot').add_argument('image')
    sub.add_parser('bootdiag')
    sub.add_parser('loader')
    sub.add_parser('mods')
    sub.add_parser('set')
    for name in MODULE_COMMANDS:
        change = sub.add_parser(name)
        change.add_argument('module')
        if name == 'test':
            change.add_argument('--seconds', type=float, default=5)
    sub.add_parser('load').add_argument('--cycles', action='store_true', help='show the exact DSP peak and observed margin')
    diag = sub.add_parser('diag')
    diag.add_argument('--save', help='write the log, read in parts with log, to this file')
    shot = sub.add_parser('screen')
    shot.add_argument('--png', help='also write the frame as a PNG here')
    a = parser.parse_args()
    if a.cmd == 'screen':
        rows = frame_rows(screen(a.port))
        print(ascii_art(rows))
        if a.png:
            open(a.png, 'wb').write(png(rows))
        return
    if a.cmd == 'ramboot':
        syx = open(a.image, 'rb').read()
        args = ramboot_args(syx)
        print('image: unpacked %d bytes, crc %08x; container %d bytes, crc %08x' % args)
        upload(syx, a.port)
        print('uploaded; asking for a RAM boot (the base presses YES; nothing is written to the flash)')
        time.sleep(0.5)
        ok('ramboot', *args, port=a.port)
        time.sleep(8)
        good, message = wait_ramboot(args[1], lambda: ask_ident_once(a.port))
        print(message) if good else sys.exit(message)
        return
    if a.cmd == 'bootdiag':
        _, _, status, p = ask('ident', port=a.port)
        v = [get32(p, 5 * i) for i in range(len(p) // 5)]
        g = ok('bootdiag', port=a.port)                # the gate's 15 words and the two marks, as the unit sends them
        d = [get32(g, 5 * i) for i in range(17)]
        print('boot status %d: %s' % (v[9], BOOT_STATUS.get(v[9], '?')))
        print('mailbox as found: ' + ' '.join('%08x' % w for w in d[:8]))
        print('staged struct: ' + ' '.join('%08x' % w for w in d[8:12]))
        print('marks: %08x %08x (%s); RSR %02x' % (d[12], d[13], STAGES.get(d[13] & 0xff, 'none') if d[13] >> 8 == 0x4d5754 else 'none', d[14] & 0xff))
        print('marks now: %08x %08x' % (d[15], d[16]))
        return
    if a.cmd == 'loader':
        r = hello(a.port)
        print('phase %s, generation %d, last transaction %d, staged %d of %d bytes; live set %s' % (
            MU_PHASE[r['phase']], r['generation'], r['last'], r['received'], r['capacity'],
            r['active'].hex()[:16] if r['known'] else 'unknown'))
        return
    if a.cmd == 'mods':
        # The older bases have room for the counters but not a full page of names.
        # First = 255 skips names even if more modules start before the reply. SET lists IDs and flags.
        b = unpack7(ok('mods', 255, port=a.port))
        free, largest, why, live = struct.unpack('>4I', b[:16])
        print('pool %d bytes free, largest run %d; %d live; last refusal %s'
              % (free, largest, live, REFUSALS[why] if why < len(REFUSALS) else why))
        if not live:
            return
    if a.cmd in ('set', 'mods'):
        first = 0
        while True:
            b = unpack7(ok('set', first, port=a.port))
            total, state = struct.unpack('>2I', b[:8])
            if first == 0:
                print('%d modules; stored set: %s' % (total, stored(state)))
            count = min(3, max(0, total - first))
            for i in range(count):
                e = b[8 + 24 * i:32 + 24 * i]
                print('  %08x %s %s %s' % (struct.unpack('>I', e[:4])[0], 'on ' if e[4] else 'off', 'live' if e[5] else '    ',
                                          e[8:24].hex() if any(e[8:24]) else 'unsaved'))
            first += count
            if count < 3:
                return
    if a.cmd in MODULE_COMMANDS:
        with open(a.module, 'rb') as file:
            change_module(a.cmd, file.read(), a.port, getattr(a, 'seconds', 0))
        return
    if a.cmd == 'store-test':
        b = unpack7(ok('store-test', port=a.port))
        r = int.from_bytes(b[0:4], 'big')
        print('store test: %s; stored set: %s' % ('ok' if r == 0 else STORED[r] if r < len(STORED) else r, stored(int.from_bytes(b[4:8], 'big'))))
        return
    if a.cmd == 'freeze':
        ok('freeze', int(a.seconds * 1500), port=a.port)
        return
    if a.cmd == 'load':
        p = ok('load', port=a.port)
        avg, wmax, peak, windows, frames = (get32(p, 5 * i) for i in range(5))
        print('audio %.1f %% of the CPU (last half second), dearest frame %.1f %%, since boot %.1f %%; %d windows, %d frames'
              % (avg / 10, wmax / 10, peak / 10, windows, frames))
        if len(p) >= 5 * 10:            # base 0.2.1 on: the sound chip's own block time, in cycles of 666,667 a block
            davg, dmax, dpeak, measured = (get32(p, 5 * i) for i in range(5, 9))
            share = lambda c: 100.0 * c / 666667
            print('sound chip %.1f %% a block (last half second, %d blocks measured), dearest block %.1f %%, since boot %.1f %%'
                  % (share(davg), measured, share(dmax), share(dpeak)))
            if a.cycles:
                if measured != 750 or not 0 < davg <= dmax <= dpeak:
                    raise SystemExit('Incomplete DSP reading. Check for 750 measured blocks and a valid peak.')
                print('DSP cycles: window peak %d, peak since boot %d, remaining at that peak %d of 666667'
                      % (dmax, dpeak, 666667 - dpeak))
        elif a.cycles:
            raise SystemExit('No DSP measurements on this controller.')
        return
    if a.cmd == 'diag':
        p = ok('diag', port=a.port)
        at, size, frames, ticks = (get32(p, 5 * i) for i in range(4))
        print('log at 0x%08x, %d bytes; %d frames, %d ticks' % (at, size, frames, ticks))
        if a.save:
            save_log(size, a.save, a.port)
            print('saved %d bytes to %s' % (size, a.save))
        return
    if a.cmd == 'keys':
        print(' '.join(sorted(KEYS, key=KEYS.get)) + '; encoders ' + ' '.join(ENCODERS))
        return
    if a.cmd in ('press', 'hold', 'let'):
        for name in a.keys:
            if a.cmd != 'let':
                ok('key', key_id(name), DOWN, port=a.port)
            if a.cmd != 'hold':
                time.sleep(0.08)
                ok('key', key_id(name), RELEASE, port=a.port)
            time.sleep(0.15)
        return
    if a.cmd == 'turn':
        enc = ENCODERS[a.enc.upper()] if a.enc.upper() in ENCODERS else int(a.enc, 0)
        left = a.delta                  # in turns of up to 8, as the panel sends a fast turn (it went to 11)
        while left:
            step = max(-8, min(8, left))
            ok('enc', enc, step & 0xffffffff, port=a.port)
            left -= step
            time.sleep(0.06)
        return
    if a.cmd in ('release', 'disarm'):
        ok(a.cmd, port=a.port)
        return
    if a.cmd == 'ident':
        _, _, status, p = ask('ident', port=a.port)
        if status:
            sys.exit('refused: ' + STATUS.get(status, str(status)))
        v = [get32(p, 5 * i) for i in range(len(p) // 5)]
        line = 'link %d, received %d, dropped %d, ticks %d' % tuple(v[:4])
        if len(v) >= 9:
            line += ', armed %d, person %d, presses by a person %d, posted %d, refused %d' % tuple(v[4:9])
        if len(v) >= 11:
            line += '; boot %d (%s), image crc %08x' % (v[9], BOOT_STATUS.get(v[9], '?'), v[10])
        if len(v) >= 14:
            line += '; modules live %d, test value %08x' % (v[12], v[13])
        if len(v) >= 15 and v[14]:
            line += '; last refusal %s' % (REFUSALS[v[14]] if v[14] < len(REFUSALS) else v[14])
        if len(v) >= 16 and v[15]:
            line += '; replies dropped (USB ring full) %d' % v[15]
        if len(v) >= 18 and v[17]:
            line += '; set %08x, %d bytes' % (v[16], v[17])
        if len(v) >= 19:
            line += '; stored set: %s' % stored(v[18])
        if len(v) >= 20:
            line += '; base %d.%d.%d' % (v[19] >> 16 & 0xff, v[19] >> 8 & 0xff, v[19] & 0xff)
        print(line)


if __name__ == '__main__':
    main()
