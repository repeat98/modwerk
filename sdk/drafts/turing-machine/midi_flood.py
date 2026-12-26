#!/usr/bin/env python3
"""The MIDI flood of docs/MODULE_PERFORMANCE.md (a stress run): notes, CC and clock at the wire rate for 10 s at 240 BPM,
STOP while notes are held and Part changes while it runs, sent to the unit through scripts/octatrack-midi-bridge.py.

  python3 -B sdk/drafts/turing-machine/midi_flood.py --dry-run          # the schedule only; nothing is sent
  python3 -B sdk/drafts/turing-machine/midi_flood.py [--bridge 127.0.0.1:50124] [--listen Octatrack] [--log run.json]

Run the bridge first, on the computer the unit is plugged into: `python -B scripts/octatrack-midi-bridge.py`. With
--listen NAME (mido on that computer) the unit's own MIDI output is recorded and every note-on still open after the
final STOP and --tail seconds is reported as stuck; a listen that hears no note-on at all fails, since it measured
nothing. Without --listen stuck notes are not measured. Clock the unit from this one source only
(docs/module-guides/midi-usb.md, the known issue with USB and DIN clock at once). The exit status is 0 only when every
host-side criterion passed: the run completed, the whole schedule was acknowledged, the wire rate was kept, and, with
--listen, the unit played notes and left none stuck. Whether the unit hung is read on the unit (TESTING.md, the 0.8.8
checklist). A run cut short (bridge gone, Ctrl-C) still sends STOP and a note-off for every note it left open."""
import argparse, heapq, importlib.util, json, socket, sys, time
from pathlib import Path

ROOT = next(p for p in Path(__file__).resolve().parents if (p / 'scripts/octatrack-midi-bridge.py').is_file())
WIRE_RATE = 1040        # three-byte messages a second at 31,250 baud (MODULE_PERFORMANCE.md)
SECONDS, BPM = 10.0, 240  # perf-audit-analysis.mjs LIMITS.midiSeconds; "240 BPM or more"
SLOT = 0.01             # one bridge line per 10 ms
POLY = 6                # notes held at once
HOLDS = (0.04, 0.07, 0.1, 0.13)  # note lengths in seconds, longer than a bridge line so notes overlap lines and STOP
LISTEN_NAME, LISTEN_FALLBACK = 'Octatrack', 'USB MIDI Device'  # as the bridge chooses its output


def bridge_module():
    spec = importlib.util.spec_from_file_location('octatrack_midi_bridge', ROOT / 'scripts/octatrack-midi-bridge.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def channels(text):
    out = []
    try:
        for part in text.split(','):
            a, _, b = part.partition('-')
            out += range(int(a), int(b or a) + 1)
    except ValueError:
        raise argparse.ArgumentTypeError('channels are numbers or ranges, like 1-4,9: ' + text)
    if not out or any(not 1 <= c <= 16 for c in out):
        raise argparse.ArgumentTypeError('channels are 1-16: ' + text)
    return out


def check(seconds, rate, bpm, chans, cc, stop_at, restart_after, part_changes, programs, pc_channel):
    """ValueError naming the first input the schedule cannot be built from."""
    def need(ok, text):
        if not ok: raise ValueError(text)
    need(seconds > 0, 'seconds must be above 0: %r' % seconds)
    need(rate > 0, 'rate must be above 0: %r' % rate)
    need(bpm > 0, 'bpm must be above 0: %r' % bpm)
    need(chans and all(1 <= c <= 16 for c in chans), 'channels are 1-16: %r' % (chans,))
    need(0 <= cc <= 127, 'cc is 0-127: %r' % cc)
    need(pc_channel is None or 1 <= pc_channel <= 16, 'pc-channel is 1-16: %r' % pc_channel)
    need(restart_after > 0, 'restart-after must be above 0: %r' % restart_after)
    need(0 < stop_at and stop_at + restart_after < seconds,
         'stop-at %r and its restart %r s later must lie inside the %r s run' % (stop_at, restart_after, seconds))
    need(all(0 < t < seconds for t in part_changes), 'part changes must lie inside the run: %r' % (part_changes,))
    need(not part_changes or programs, 'part changes need at least one program')
    need(all(0 <= p <= 127 for p in programs), 'programs are 0-127: %r' % (programs,))


def schedule(seconds=SECONDS, rate=WIRE_RATE, bpm=BPM, chans=tuple(range(1, 17)), cc=1, stop_at=5.0, restart_after=0.5,
             part_changes=(3.0, 7.0), programs=(1, 0), pc_channel=None):
    """[(time, hex word)] sorted by time: START, clock at bpm, a STOP while notes are held and START again, a program
    change at each of part_changes cycling through programs (from A01: to A02 at 3 s, back to A01 at 7 s), and notes and
    CCs filling the rest to `rate` messages a second. Up to POLY notes are held at once, each for one of HOLDS; every
    note-on gets its note-off (alternately 0x80 and a note-on with velocity 0) before the final STOP."""
    check(seconds, rate, bpm, chans, cc, stop_at, restart_after, part_changes, programs, pc_channel)
    events = [(0.0, 'fa')]
    tick = 60.0 / (bpm * 24)
    events += [(k * tick, 'f8') for k in range(1, int(seconds / tick) + 1) if k * tick < seconds]
    events += [(stop_at, 'fc'), (stop_at + restart_after, 'fa')]
    pc = (pc_channel or chans[0]) - 1
    events += [(t, '%02x%02x' % (0xc0 | pc, programs[k % len(programs)])) for k, t in enumerate(part_changes)]
    voice = max(0, int(seconds * rate) - len(events) - 1 - POLY)
    gap, held, notes, offs, t = seconds / max(1, voice), [], 0, 0, 0.0
    for k in range(voice):
        t = k * gap
        if held and (held[0][0] <= t or (k % 3 != 1 and len(held) == POLY)):
            _, c, n = heapq.heappop(held)
            events.append((t, '%02x%02x00' % ((0x80 if offs & 1 else 0x90) | c, n)))
            offs += 1
        elif k % 3 == 1:
            c = chans[k % len(chans)] - 1
            events.append((t, '%02x%02x%02x' % (0xb0 | c, cc, k % 128)))
        else:
            c = chans[notes % len(chans)] - 1
            n = 36 + notes * 5 % 49
            while any(h[1] == c and h[2] == n for h in held):  # one channel and a repeated note: take the next one
                n = 36 + (n - 35) % 49
            heapq.heappush(held, (t + HOLDS[notes % len(HOLDS)], c, n))
            events.append((t, '%02x%02x%02x' % (0x90 | c, n, 100)))
            notes += 1
    events += [(t, '%02x%02x00' % (0x80 | c, n)) for _, c, n in sorted(held)]  # after the last slot's word: sorting is stable
    events.append((seconds, 'fc'))
    return sorted(events, key=lambda e: e[0])


def lines(events, slot=SLOT):
    """The schedule as bridge lines, one per `slot` seconds: [(send time, 'w1 w2 ...')]."""
    out, current, words = [], None, []
    for t, word in events:
        at = int(t / slot)
        if at != current and words:
            out.append((current * slot, ' '.join(words)))
            words = []
        current = at
        words.append(word)
    if words:
        out.append((current * slot, ' '.join(words)))
    return out


def kind(word):
    s = int(word[:2], 16)
    if s == 0xf8: return 'clock'
    if s == 0xfa: return 'start'
    if s == 0xfc: return 'stop'
    if s >> 4 == 0xb: return 'cc'
    if s >> 4 == 0xc: return 'program'
    if s >> 4 == 0x9: return 'note on' if int(word[4:6], 16) else 'note off'
    if s >> 4 == 0x8: return 'note off'
    raise ValueError('not a message of the flood: ' + word)


def summary(events):
    kinds = dict.fromkeys(('clock', 'note on', 'note off', 'cc', 'program', 'start', 'stop'), 0)
    for _, w in events:
        kinds[kind(w)] += 1
    return kinds


def open_at(events, at):
    """The (channel, note) pairs a note-on has opened and no note-off closed before time `at`."""
    held = set()
    for t, w in events:
        if t >= at: break
        k = kind(w)
        if k == 'note on': held.add((int(w[1], 16), w[2:4]))
        elif k == 'note off': held.discard((int(w[1], 16), w[2:4]))
    return held


class Listener:
    """The unit's MIDI output through mido: note-ons not yet closed, per (channel, note). Close it, or use `with`."""

    def __init__(self, name, mido=None):
        if mido is None:
            try:
                import mido
            except ImportError:
                raise SystemExit('--listen needs mido on this computer (pip install mido python-rtmidi).')
        names = mido.get_input_names()
        found = [n for n in names if name.lower() in n.lower()]
        if not found and name == LISTEN_NAME:
            fallback = [n for n in names if LISTEN_FALLBACK.lower() in n.lower()]
            if len(fallback) == 1: found = fallback
        if not found:
            raise SystemExit('No MIDI input named like %r: %s' % (name, ', '.join(names) or 'none'))
        self.name, self.port, self.open, self.ons, self.offs = found[0], mido.open_input(found[0]), {}, 0, 0

    def __enter__(self): return self

    def __exit__(self, *exc): self.close()

    def close(self):
        port, self.port = self.port, None
        if port is not None: port.close()

    def poll(self):
        for m in self.port.iter_pending():
            if m.type == 'note_on' and m.velocity:
                self.ons += 1
                self.open[(m.channel, m.note)] = self.open.get((m.channel, m.note), 0) + 1
            elif m.type in ('note_off', 'note_on'):
                self.offs += 1
                key = (m.channel, m.note)
                if self.open.get(key):
                    self.open[key] -= 1
                    if not self.open[key]: del self.open[key]

    def stuck(self):
        return sorted('ch%d note %d' % (c + 1, n) for (c, n), count in self.open.items() for _ in range(count))


def teardown(sock, replies, held):
    """Best effort after a run cut short: STOP and a note-off for each note the run left open. Returns what it sent."""
    line = ' '.join(['fc'] + ['%02x%02x00' % (0x80 | c, int(n, 16)) for c, n in sorted(held)])
    try:
        sock.settimeout(1.0)
        sock.sendall((line + '\n').encode())
        replies.readline()
    except OSError:
        return None
    return line


def run(bridge, plan, listener=None, tail=2.0, clock=time.monotonic, sleep=time.sleep):
    host, _, port = bridge.rpartition(':')
    sent = errors = 0
    late = 0.0
    problems, held, aborted, cleanup = [], set(), None, None
    sock = socket.create_connection((host or '127.0.0.1', int(port)), timeout=5)
    replies = sock.makefile('r')
    start = clock()
    try:
        sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        for at, line in plan:
            wait = start + at - clock()
            if wait > 0: sleep(wait)
            else: late = max(late, -wait)
            sock.sendall((line + '\n').encode())
            for w in line.split():
                if len(w) != 6 or w[0] not in '89': continue  # the bridge answers for anything else
                if w[0] == '9' and w[4:6] != '00': held.add((int(w[1], 16), w[2:4]))
                else: held.discard((int(w[1], 16), w[2:4]))
            reply = replies.readline()
            if not reply:
                aborted = 'the bridge closed the connection'
                break
            reply = reply.strip()
            if reply.startswith('ok '): sent += int(reply[3:])
            else:
                errors += 1
                if len(problems) < 5: problems.append(reply)
            if listener: listener.poll()
    except KeyboardInterrupt:
        aborted = 'interrupted'
    except OSError as e:
        aborted = 'bridge connection failed: %s' % e
    finally:
        elapsed = clock() - start
        if aborted:
            cleanup = teardown(sock, replies, held)
        replies.close()
        sock.close()
    if listener and not aborted:
        end = clock() + tail
        while clock() < end:
            listener.poll()
            sleep(0.01)
    return {'sent': sent, 'lineErrors': errors, 'errors': problems, 'aborted': aborted, 'teardown': cleanup,
            'elapsedSeconds': round(elapsed, 3), 'latestLineSeconds': round(late, 4),
            'ratePerSecond': round(sent / elapsed, 1) if elapsed else 0.0,
            'unitNoteOns': listener.ons if listener else None, 'unitNoteOffs': listener.offs if listener else None,
            'stuckNotes': listener.stuck() if listener else None}


def judge(result, expected, seconds, rate):
    checks = [('run completed' + (' (%s)' % result['aborted'] if result['aborted'] else ''), not result['aborted']),
              ('whole schedule acknowledged', result['sent'] == expected and not result['lineErrors']),
              ('flood lasted %g s' % seconds, result['elapsedSeconds'] >= seconds * 0.98),
              ('kept %d messages/s' % rate, result['ratePerSecond'] >= rate * 0.95)]
    if result['stuckNotes'] is not None:
        checks.append(('the unit sent note-ons while listened to (%d)' % result['unitNoteOns'], result['unitNoteOns'] > 0))
        checks.append(('no stuck note after the final STOP', result['unitNoteOns'] > 0 and not result['stuckNotes']))
    return checks


def numbers(text, convert):
    try:
        return [convert(t) for t in text.split(',') if t.strip()]
    except ValueError:
        raise argparse.ArgumentTypeError('a comma-separated list of numbers: ' + text)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--bridge', default='127.0.0.1:50124')
    ap.add_argument('--seconds', type=float, default=SECONDS)
    ap.add_argument('--rate', type=int, default=WIRE_RATE)
    ap.add_argument('--bpm', type=int, default=BPM)
    ap.add_argument('--channels', type=channels, default=list(range(1, 17)))
    ap.add_argument('--cc', type=int, default=1)
    ap.add_argument('--stop-at', type=float, default=5.0)
    ap.add_argument('--part-changes', type=lambda t: numbers(t, float), default=[3.0, 7.0],
                    help='seconds at which a program change switches pattern (and Part)')
    ap.add_argument('--programs', type=lambda t: numbers(t, int), default=[1, 0],
                    help='program numbers cycled at each change, from A01: A02 is 1, A01 is 0')
    ap.add_argument('--pc-channel', type=int, help="the project's PROG CH RECV channel (default: the first of --channels)")
    ap.add_argument('--listen', metavar='NAME', help="record the unit's MIDI output (needs mido) and count stuck notes")
    ap.add_argument('--tail', type=float, default=2.0)
    ap.add_argument('--log', help='write the run record as JSON')
    ap.add_argument('--dry-run', action='store_true')
    a = ap.parse_args(argv)
    if a.tail < 0: ap.error('--tail must not be negative')
    try:
        events = schedule(a.seconds, a.rate, a.bpm, a.channels, a.cc, a.stop_at, 0.5, a.part_changes, a.programs,
                          a.pc_channel)
    except ValueError as e:
        ap.error(str(e))
    if a.bpm < BPM or a.seconds < SECONDS:
        print('note: below the stress run (%d BPM, %g s); a shorter or slower run is not the gate' % (BPM, SECONDS))
    parse = bridge_module().parse
    plan = lines(events)
    for _, line in plan:
        parse(line)
    kinds = summary(events)
    print('%d messages in %d lines over %g s (%.0f/s), %d notes held at STOP: %s' % (
        len(events), len(plan), a.seconds, len(events) / a.seconds, len(open_at(events, a.stop_at)),
        ', '.join('%s %d' % kv for kv in kinds.items())))
    if a.dry_run:
        return 0
    if a.listen:
        with Listener(a.listen) as listener:
            result = run(a.bridge, plan, listener, a.tail)
    else:
        result = run(a.bridge, plan, None, a.tail)
    checks = judge(result, len(events), a.seconds, a.rate)
    for name, ok in checks:
        print(('PASS ' if ok else 'FAIL ') + name)
    if result['stuckNotes'] is None:
        print('---- stuck notes not measured (no --listen)')
    if result['teardown']:
        print('---- sent after the abort: ' + result['teardown'])
    print(json.dumps(result))
    if a.log:
        Path(a.log).write_text(json.dumps({'schedule': {'seconds': a.seconds, 'bpm': a.bpm, 'rate': a.rate, **kinds},
                                           'result': result, 'checks': dict(checks)}, indent=1) + '\n')
    return 0 if all(ok for _, ok in checks) else 1


if __name__ == '__main__':
    sys.exit(main())
