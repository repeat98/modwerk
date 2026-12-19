#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Carry the emulator bench's line protocol to a real unit over libusb.

    ~/.cache/modwerk-upstream/venv/bin/python scripts/octatrack-usb-bridge.py /tmp/modwerk-ot.sock &
    npm run device -- status      # or install/uninstall/test/lifecycle: scripts/device.mjs
    node scripts/verify-octatrack-vendor-client.mjs /tmp/modwerk-ot.sock PROOFS.json --hardware

    py scripts/octatrack-usb-bridge.py 47811    # Windows: TCP on 127.0.0.1; from WSL (mirrored networking), --socket 47811

A paired bench client then drives the unit as it drives ot_emu. Control transfers
only: a SETUP is held until its data stage ("in"/"out") performs the whole
transfer with libusb; the status stage the client sends next is answered
locally. Claims only the Modwerk vendor interface. Refuses SET_ADDRESS and
SET_CONFIGURATION and never resets the bus. Serves one client at a time and
answers any other with "err another client is using the bridge" while it is
connected. Needs pyusb in a venv outside
the repository (`python3 -m venv ...; pip install pyusb`; on Windows also
libusb-package, which brings libusb: the unit binds WinUSB by itself).
"""
import errno
import hashlib
import hmac
from pathlib import Path
import secrets
import stat
import tempfile
import os
import socket
import struct
import sys
import threading

import usb.core
import usb.util

try:  # Windows: libusb comes with the libusb-package wheel, not with the system
    import functools, libusb_package
    usb.core.find = functools.partial(usb.core.find, backend=libusb_package.get_libusb1_backend())
except ImportError:
    pass


def reply_for(dev, held, line):
    words = line.split()
    if words[0] == 'setup':
        setup = struct.unpack('<BBHHH', bytes.fromhex(words[1]))
        if setup[0] == 0 and setup[1] in (5, 9):
            return None, 'err the bridge never sends SET_ADDRESS or SET_CONFIGURATION'
        return [setup, False], 'ok'
    if words[0] in ('in', 'out') and words[1] == '0' and held:
        setup, done = held
        if done or (words[0] == 'in') != bool(setup[0] & 0x80):
            return held, words[0] + ' 0' + ('' if words[0] == 'in' else ' 0')  # status stage
        held[1] = True
        try:
            if words[0] == 'in':
                data = dev.ctrl_transfer(*setup[:4], setup[4], timeout=2000)
                return held, 'in 0 ' + bytes(data).hex() if len(data) else 'in 0'
            sent = dev.ctrl_transfer(*setup[:4], bytes.fromhex(words[2]) if len(words) > 2 else b'', timeout=2000)
            return held, 'out 0 %d' % sent
        except usb.core.USBError as error:
            if error.errno == errno.EPIPE:
                return held, words[0] + ' 0 stall'
            raise
    return held, 'err unsupported on hardware: ' + line


def dispose_device(dev):
    """Drop libusb's cached handle, including when unplugged during cleanup."""
    try:
        usb.util.dispose_resources(dev)
    except usb.core.USBError:
        pass  # a disappearing device must not terminate the listening socket


def open_unit():
    """(device, vendor interface), claimed; None while no unit runs the test base."""
    # The first Elektron device on the bus may be another instrument (an Analog Rytm on Overbridge): take the one
    # that offers the Modwerk vendor interface.
    def modwerk(d):
        try:
            return any((i.bInterfaceClass, i.bInterfaceSubClass, i.bInterfaceProtocol) == (0xff, 0x4d, 1) for c in d for i in c)
        except usb.core.USBError:
            return False
    dev = usb.core.find(idVendor=0x1935, custom_match=modwerk)
    if dev is None:
        return None
    claimed = False
    try:
        vendor = [i.bInterfaceNumber for i in dev.get_active_configuration()
                  if (i.bInterfaceClass, i.bInterfaceSubClass, i.bInterfaceProtocol) == (0xff, 0x4d, 1)]
        if len(vendor) != 1:
            return None
        usb.util.claim_interface(dev, vendor[0])
        claimed = True
        return dev, vendor[0]
    finally:
        if not claimed:
            dispose_device(dev)  # enumeration/claim failures may already hold a handle


def serve_request(unit, held, line):
    """One bounded acquisition/transfer attempt; never replay a hardware write."""
    try:
        unit = unit or open_unit()
        held, answer = reply_for(unit[0], held, line) if unit else (None, 'err the unit is away')
        return unit, held, answer
    except usb.core.USBError as error:
        if unit:
            dispose_device(unit[0])
        return None, None, 'err the unit went away: %s' % error


# The desktop app's bridge refuses a second client the same way (desktop/src/bridge.mjs).
BUSY = ('err another client is using the bridge (the developer MCP or another device command holds it): '
        'let it finish or close it, then try again')


def serve_client(conn, state, key):
    """One client's control transfers, in order, until it hangs up."""
    held = None
    try:
        with conn, conn.makefile('rw', newline='\n') as stream:
            conn.settimeout(3)
            nonce = secrets.token_hex(32)
            stream.write('challenge ' + nonce + '\n')
            stream.flush()
            expected = hmac.new(key.encode(), nonce.encode(), hashlib.sha256).hexdigest()
            if not hmac.compare_digest(stream.readline(71).encode(), ('auth ' + expected + '\n').encode()):
                stream.write('err bridge authentication required\n')
                stream.flush()
                return
            conn.settimeout(None)
            stream.write('ok\n')
            stream.flush()
            while True:
                line = stream.readline(65537)
                if not line or len(line) > 65536 or not line.endswith('\n'):
                    return
                # A RAM boot or a replug takes the unit away: answer that, and
                # find it again on the next request.
                state['unit'], held, answer = serve_request(state['unit'], held, line.strip())
                stream.write(answer + '\n')
                stream.flush()
    except (ConnectionError, OSError, UnicodeError):  # the client hung up (Windows resets the socket)
        pass


def refuse_client(conn):
    """A client arriving while another is served: answer each line it sends with BUSY until it hangs up.

    Its transfers never reach the unit, and it fails at once and by name. Left unread in the listen
    queue, it would wait out its reply timeout ("No reply to setup ...") with no word on why."""
    try:
        with conn, conn.makefile('rw', newline='\n') as stream:
            for _ in stream:
                stream.write(BUSY + '\n')
                stream.flush()
    except (ConnectionError, OSError, UnicodeError):
        pass


ADMIT_WAIT = 1.0  # seconds a new client waits for the last one to finish hanging up


def serve_clients(server, state, key, stop=None):
    """Serve one client at a time and refuse the others while it is connected.

    Returns once the server closes, or at the next connection after `stop` (a threading.Event) is set."""
    busy = threading.Lock()

    def serve(conn):
        try:
            serve_client(conn, state, key)
        finally:
            busy.release()

    def admit(conn):
        # A client that only checks the bridge listens (device.mjs serve) hangs up at once, and the next one can
        # arrive before its thread has let go: wait briefly for that before refusing, so only a real holder is refused.
        if busy.acquire(timeout=ADMIT_WAIT):
            serve(conn)
        else:
            refuse_client(conn)

    while True:
        try:
            conn, _ = server.accept()
        except OSError:  # the listening socket was closed
            return
        if stop is not None and stop.is_set():
            conn.close()
            return
        threading.Thread(target=admit, args=(conn,), daemon=True).start()


def listen(path):
    if path.isdigit():
        return socket.create_server(('127.0.0.1', int(path)))
    if os.path.lexists(path):
        old = os.lstat(path)
        if not stat.S_ISSOCK(old.st_mode) or old.st_uid != os.getuid():
            raise ValueError('Refusing to replace this path')
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as probe:
            if probe.connect_ex(path) != errno.ECONNREFUSED or not os.path.samestat(old, os.lstat(path)):
                raise ValueError('Another bridge may already be listening')
        os.unlink(path)
    server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    server.bind(path)
    os.chmod(path, 0o600)
    server.listen(8)
    return server


def publish_key(address, key):
    directory = Path.home() / '.modwerk-bridge'
    directory.mkdir(mode=0o700, exist_ok=True)
    info = directory.lstat()
    if not stat.S_ISDIR(info.st_mode) or (os.name != 'nt' and (info.st_uid != os.getuid() or info.st_mode & 0o077)):
        raise ValueError('Bridge directory must be private to this user')
    name = 'tcp:' + str(int(address)) if address.isdigit() else os.path.abspath(address)
    path = directory / (hashlib.sha256(name.encode()).hexdigest() + '.key')
    with tempfile.NamedTemporaryFile(dir=directory, delete=False) as f:
        f.write(key.encode())
    os.replace(f.name, path)
    return path


def main():
    path = sys.argv[1]
    state = {'unit': None}  # Open the device only after the handshake.
    key = secrets.token_hex(32)
    with listen(path) as server:
        address = str(server.getsockname()[1]) if path.isdigit() else path
        original = None if path.isdigit() else os.lstat(path)
        credential = publish_key(address, key)
        print('bridge ready on %s' % address, flush=True)
        try:
            serve_clients(server, state, key)
        finally:
            if credential.exists() and credential.read_text() == key:
                credential.unlink()
            if original and os.path.lexists(path) and os.path.samestat(original, os.lstat(path)):
                os.unlink(path)
            unit = state['unit']
            if unit:
                try:
                    usb.util.release_interface(*unit)
                except usb.core.USBError:
                    pass
                finally:
                    dispose_device(unit[0])


if __name__ == '__main__':
    main()
