# SPDX-License-Identifier: GPL-3.0-or-later
"""Digitakt II steps 6–10. Called inside test:procedure's unit queue turn."""
import argparse
from contextlib import closing, contextmanager, nullcontext
import hashlib
import json
from pathlib import Path
import struct
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'sdk/machines/digitakt-ii/tools'))
import dt2_link as link

PORT = 'Digitakt II'
BUDGET = 666667
RESERVE = 100000


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def target(data, digest, module, receipt):
    require(sha(data) == digest, 'Package changed after step 3')
    if data.startswith(b'MWRM'):
        require(module and len(data) > 32 and data[28:32].hex() == sha(module.encode())[:8],
                'Wrong module or empty runtime package')
        return dict(sha256=digest, module=data[28:32].hex())
    require(not data.startswith(b'MWRE'), 'Use the full USB package, not the separate engine export')
    link.ramboot_args(data)  # parse the image locally, never RAM boot it
    require(receipt and receipt.get('sha256', receipt.get('image')) == digest,
            'Need link-image JSON or candidate.json for this exact .syx (--identity)')
    if module:
        require(f'digitakt-ii-{module}.elemod' in receipt.get('files', []),
                'The linked image receipt does not name this module')
    return dict(sha256=digest, run=receipt['run'])


def inventory(expected):
    h = link.hello(PORT)
    require(h['phase'] == 0 and h['known'], 'Loader busy or unknown. Finish the current trial first')
    v = link.ask_ident_once(PORT)
    require(v and len(v) >= 20, 'No complete USB identity. Check the connection')
    require(v[9] == 0 and v[16] and v[17], 'Need a flashed base with controller identity')
    run = dict(crc32=f'{v[16]:08x}', bytes=v[17])
    require(run == expected.get('run', run), 'Controller CRC or length differs from the linked image')
    require(v[18] & 255 in (1, 2, 6), 'Set unavailable: ' + link.stored(v[18]))
    modules = {}
    total = v[18] >> 8 & 255
    for first in range(0, max(1, total), 3):
        data = link.unpack7(link.ok('set', first, port=PORT))
        n = min(total - first, 3)
        require(len(data) == 8 + n * 24 and struct.unpack_from('>II', data) == (total, v[18]),
                'Incomplete inventory or saved set changed during pagination')
        for offset in range(8, len(data), 24):
            row = data[offset:offset+24]
            name = row[:4].hex()
            require(name not in modules and row[4] in (0, 1) and row[4] == row[5] and any(row[8:]),
                    'Duplicate, unrestored or unverified module ' + name)
            modules[name] = dict(live=bool(row[5]), hash=row[8:].hex())
    require(sum(row['live'] for row in modules.values()) == v[12], 'Live count differs from inventory')
    return dict(run=run, base=v[19], stored=v[18], modules=dict(sorted(modules.items())),
                active=h['active'].hex(), dropped=[v[2], v[15]])


def screen(case, out):
    rect = case.get('rect', [0, 0, 128, 64])
    x, y, w, h = rect
    require(all(type(i) is int for i in rect) and min(x, y) >= 0 and w > 0 and h > 0
            and x + w <= 128 and y + h <= 64, 'Invalid screen rectangle')
    rows = link.frame_rows(link.screen(PORT))
    (out / 'dt2-screen.png').write_bytes(link.png(rows))
    digest = sha(bytes(px for row in rows[y:y+h] for px in row[x:x+w]))
    require(digest == case['sha256'], 'Unexpected panel pixels. See dt2-screen.png (observed ' + digest + ')')
    return digest


def sample(line):
    _, _, status, raw = link.exchange(line, 'load')
    require(not status and len(raw) >= 50, 'No complete audio load reply')
    avg, high, peak, windows, frames, mean, maximum, worst, measured = (link.get32(raw, 5*i) for i in range(9))
    require(measured == 750 and 0 < mean <= maximum <= worst and 0 < avg <= high <= peak,
            'Incomplete or inconsistent CPU/DSP window')
    return dict(windows=windows, frames=frames, cpuTenths=avg, cpuHigh=high, cpuPeak=peak,
                dspAverage=mean, dspHigh=maximum, dspPeak=worst, measured=measured)


def audition(track, case, out):
    # An explicit audition is one trig, never transport, combo or encoder input.
    # Require the reviewed full frame immediately beforehand, not just a label.
    check = case.get('auditionScreen', {})
    require('sha256' in check and 'rect' not in check, 'Audition needs an exact full-screen reference')
    ident = link.ask_ident_once(PORT)
    require(ident and len(ident) >= 20, 'USB identity lost after opening the audio stream. No trig sent')
    require(ident[4] == 1 and not ident[5], 'Panel active or remote control off. No trig sent')
    screen(check, out)
    key = link.key_id('TRIG' + str(track))
    try:
        link.ok('key', key, link.DOWN, port=PORT)
        time.sleep(.1)
    finally:
        link.ok('key', key, link.RELEASE, port=PORT)


def monitor(seconds, log, heartbeat=None):
    require(1 <= seconds <= 86400, 'Use 1 to 86400 seconds for the Digitakt II soak')
    previous = None
    samples = 0
    with closing(link.MidiLine(PORT)) as line, log.open('w') as stream:
        start = time.monotonic()
        while True:
            if heartbeat:
                heartbeat(line)
            row = sample(line)
            elapsed = time.monotonic() - start
            print(json.dumps(dict(row, seconds=round(elapsed, 3))), file=stream, flush=True)
            samples += 1
            if previous:
                require(row['windows'] > previous['windows'] and row['frames'] > previous['frames']
                        and row['dspPeak'] >= previous['dspPeak'] and row['cpuPeak'] >= previous['cpuPeak'],
                        'Audio counters stalled or the unit restarted')
            previous = row
            if elapsed >= seconds and samples >= 2:
                break
            time.sleep(0.6)
    return dict(seconds=round(elapsed, 3), samples=samples, last=row)


def headroom(row):
    free = BUDGET - row['dspPeak']
    require(free >= RESERVE, f'Only {free} cycles remaining at the DSP peak since boot. Need {RESERVE}')
    return dict(dspPeak=row['dspPeak'], freeCycles=free, cpuPeakTenths=row['cpuPeak'])


@contextmanager
def trial(data):
    # Reuse the link's digest-bound trial. Never Undo somebody else's session.
    ident = link.ask_ident_once(PORT)
    require(ident and len(ident) >= 20 and not ident[5], 'Panel active or unavailable. Trial not started')
    tx, session = link.load(data, PORT, link.hello(PORT))
    digest = sha(data)

    def heartbeat(line):
        _, _, status, raw = link.exchange(line, 'upload', raw=link.pack7(link.frame('hello', 0, bytes(32))))
        require(not status, 'Trial heartbeat refused')
        verify_trial(link.response(link.unpack7(raw)), tx, session, digest)

    try:
        verify_trial(link.hello(PORT), tx, session, digest)
        yield heartbeat
        verify_trial(link.hello(PORT), tx, session, digest)
    finally:
        now = link.hello(PORT)
        if now['phase'] != 0:
            verify_trial(now, tx, session, digest)
            link.submit('enter', 0, session, port=PORT)
            link.submit('rollback', tx, session, port=PORT)
            link.submit('leave', tx, session, port=PORT)


def verify_trial(now, tx, session, digest):
    require(now['phase'] == 5 and now['session'] == session and now['current'] == tx
            and now['active'].hex() == digest, 'Trial ownership or digest changed. Check the unit')


def run(args):
    if args.step == 'soak' and args.audio:
        from dt2_usb_trace import observe
        with observe(args.out / 'dt2-usb.json') as trace:
            return measure(args, trace)
    return measure(args, None)


def measure(args, trace):
    out = args.out
    data = args.package.read_bytes()
    receipt = json.loads(args.identity.read_text()) if args.identity else None
    expected = target(data, args.sha256, args.module, receipt)
    if args.trig:
        require(args.audio and args.cases and not args.trial, 'A trig needs explicit capture and a screen case outside a runtime trial')
    if args.trial:
        require('module' in expected and not args.audio, 'Use trials only for runtime packages, separately from recording')
    case = json.loads(args.cases.read_text()) if args.cases else {}
    first = out / 'dt2-start.json'
    if args.step == 'unit-read':
        initial = inventory(expected)
        first.write_text(json.dumps(dict(target=expected, inventory=initial), indent=2))
        return initial

    start = json.loads(first.read_text())
    require(start['target'] == expected, 'Different build from step 6')
    current = inventory(expected)
    if args.step == 'restore':
        return current  # the shared runner compares the entire result with step 6
    require(current == start['inventory'], 'Controller, loader, saved set or USB drop counters changed')
    if 'module' in expected and not args.trial:
        row = current['modules'].get(expected['module'])
        require(row and row['live'] and row['hash'] == args.sha256[:32],
                'The exact runtime package is not live. Check the saved set or use an explicit trial')

    if args.step in ('unit-pass', 'soak'):
        probe = args.step == 'unit-pass'
        log = out / ('dt2-probe.jsonl' if probe else 'dt2-load.jsonl')
        with trial(data) if args.trial else nullcontext() as heartbeat:
            audio = args.audio and not probe
            if audio:
                from dt2_audio import capture
            recording = capture(out / 'dt2-main.wav', args.seconds, trace) if audio else nullcontext()
            with recording as take:
                if args.trig and not probe:
                    audition(args.trig, case, out)
                result = monitor(1 if probe else args.seconds, log, heartbeat)
            if audio:
                result.update(audio=take, trig=args.trig)
            if probe and 'screen' in case:
                result['screen'] = screen(case['screen'], out)
        require(inventory(expected) == current, 'Controller or set differs after the run. Check Undo')
        result.update(sha256=args.sha256, trial=args.trial)
        if not probe:
            (out / 'dt2-soak.json').write_text(json.dumps(result, indent=2))
        return result
    soak = json.loads((out / 'dt2-soak.json').read_text())
    require(soak['sha256'] == args.sha256, 'Soak and headroom builds differ')
    return headroom(soak['last'])


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('step', choices=['unit-read', 'unit-pass', 'soak', 'cost-unit', 'restore'])
    cli.add_argument('--out', type=Path, required=True)
    cli.add_argument('--package', type=Path, required=True)
    cli.add_argument('--sha256', required=True)
    cli.add_argument('--module')
    cli.add_argument('--identity', type=Path)
    cli.add_argument('--cases', type=Path)
    cli.add_argument('--trial', action='store_true')
    cli.add_argument('--audio', action='store_true')
    cli.add_argument('--trig', type=int, choices=range(1, 17))
    cli.add_argument('--seconds', type=int, default=120)
    try:
        print(json.dumps(run(cli.parse_args())))
    except (OSError, ValueError, KeyError, ImportError, link.LinkError) as error:
        sys.exit('Digitakt II: ' + str(error))
