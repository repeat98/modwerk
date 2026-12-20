#!/usr/bin/env python3
"""The MIDI flood of docs/MODULE_PERFORMANCE.md (a stress run): notes, CC and clock at the wire rate for 10 s at 240 BPM,
STOP mid-note and Part changes while it runs, sent to the unit through scripts/octatrack-midi-bridge.py.

  python3 -B sdk/drafts/turing-machine/midi_flood.py --dry-run          # the schedule only; nothing is sent
  python3 -B sdk/drafts/turing-machine/midi_flood.py [--bridge 127.0.0.1:50124] [--listen Octatrack] [--log run.json]

Run the bridge first, on the computer the unit is plugged into: `python -B scripts/octatrack-midi-bridge.py`. With
--listen NAME (mido on that computer) the unit's own MIDI output is recorded and every note-on still open after the
final STOP and --tail seconds is reported as stuck; without it stuck notes are not measured. Clock the unit from this
one source only (docs/module-guides/midi-usb.md, the known issue with USB and DIN clock at once). The exit status is 0
only when every host-side criterion passed: whole schedule acknowledged, the wire rate kept, and no stuck note when
--listen measured it. Whether the unit hung is read on the unit (TESTING.md, the 0.8.8 checklist)."""
import argparse, importlib.util, json, socket, sys, time
from pathlib import Path

ROOT = next(p for p in Path(__file__).resolve().parents if (p / 'scripts/octatrack-midi-bridge.py').is_file())
WIRE_RATE = 1040        # three-byte messages a second at 31,250 baud (MODULE_PERFORMANCE.md)
SECONDS, BPM = 10.0, 240  # perf-audit-analysis.mjs LIMITS.midiSeconds; "240 BPM or more"
SLOT = 0.01             # one bridge line per 10 ms


def bridge_module():
    spec = importlib.util.spec_from_file_location('octatrack_midi_bridge', ROOT / 'scripts/octatrack-midi-bridge.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def channels(text):
    out = []
    for part in text.split(','):
        a, _, b = part.partition('-')
        out += range(int(a), int(b or a) + 1)
    if not out or any(not 1 <= c <= 16 for c in out):
        raise argparse.ArgumentTypeError('channels are 1-16: ' + text)
    return out


def schedule(seconds=SECONDS, rate=WIRE_RATE, bpm=BPM, chans=tuple(range(1, 17)), cc=1, stop_at=5.0, restart_after=0.5,
             part_changes=(3.0, 7.0), programs=(0, 1), pc_channel=None):
    """[(time, hex word)] sorted by time: START, clock at bpm, a STOP mid-run and START again, a program change at each
    of part_changes cycling through programs, and notes and CCs filling the rest to `rate` messages a second. Every
    note-on gets its note-off (alternately 0x80 and a note-on with velocity 0) before the final STOP."""
    events = [(0.0, 'fa')]
    tick = 60.0 / (bpm * 24)
    events += [(k * tick, 'f8') for k in range(1, int(seconds / tick) + 1) if k * tick < seconds]
    events += [(stop_at, 'fc'), (stop_at + restart_after, 'fa')]
    pc = (pc_channel or chans[0]) - 1
    events += [(t, '%02x%02x' % (0xc0 | pc, programs[k % len(programs)])) for k, t in enumerate(part_changes)]
    voice = max(0, int(seconds * rate) - len(events) - 1)
    gap, held, k = seconds / max(1, voice), [], 0
    while k < voice:
        t = k * gap
        if held and (len(held) >= 8 or k % 3 == 2):
            c, n, style = held.pop(0)
            events.append((t, '%02x%02x00' % (0x80 | c, n) if style else '%02x%02x00' % (0x90 | c, n)))
        elif k % 3 == 1:
            c = chans[k % len(chans)] - 1
            events.append((t, '%02x%02x%02x' % (0xb0 | c, cc, k % 128)))
        else:
            c, n = chans[k % len(chans)] - 1, 36 + k % 49
            if any(h[0] == c and h[1] == n for h in held):
                n = 36 + (n - 35) % 49
            held.append((c, n, k & 1))
            events.append((t, '%02x%02x%02x' % (0x90 | c, n, 100)))
        k += 1
    end = seconds - gap
    events += [(end, '%02x%02x00' % (0x80 | c, n)) for c, n, _ in held]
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


def summary(events):
    kinds = {'clock': 0, 'note on': 0, 'note off': 0, 'cc': 0, 'program': 0, 'start': 0, 'stop': 0}
    for _, w in events:
        s = int(w[:2], 16)
        if s == 0xf8: kinds['clock'] += 1
        elif s == 0xfa: kinds['start'] += 1
        elif s == 0xfc: kinds['stop'] += 1
        elif s >> 4 == 0xb: kinds['cc'] += 1
        elif s >> 4 == 0xc: kinds['program'] += 1
        elif s >> 4 == 0x9 and int(w[4:6], 16): kinds['note on'] += 1
        else: kinds['note off'] += 1
    return kinds


class Listener:
    """The unit's MIDI output through mido: note-ons not yet closed, per (channel, note)."""

    def __init__(self, name):
        import mido
        found = [n for n in mido.get_input_names() if name.lower() in n.lower()]
        if not found:
            raise SystemExit('No MIDI input named like %r: %s' % (name, ', '.join(mido.get_input_names()) or 'none'))
        self.port, self.open, self.ons, self.offs = mido.open_input(found[0]), {}, 0, 0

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


def run(bridge, plan, listener=None, tail=2.0, clock=time.monotonic, sleep=time.sleep):
    host, _, port = bridge.rpartition(':')
    sock = socket.create_connection((host or '127.0.0.1', int(port)), timeout=5)
    sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    replies = sock.makefile('r')
    sent = errors = 0
    late = 0.0
    problems = []
    start = clock()
    for at, line in plan:
        wait = start + at - clock()
        if wait > 0: sleep(wait)
        else: late = max(late, -wait)
        sock.sendall((line + '\n').encode())
        reply = replies.readline().strip()
        if reply.startswith('ok '): sent += int(reply[3:])
        else:
            errors += 1
            if len(problems) < 5: problems.append(reply or 'no reply')
        if listener: listener.poll()
    elapsed = clock() - start
    sock.close()
    if listener:
        end = clock() + tail
        while clock() < end:
            listener.poll()
            sleep(0.01)
    return {'sent': sent, 'lineErrors': errors, 'errors': problems, 'elapsedSeconds': round(elapsed, 3),
            'latestLineSeconds': round(late, 4), 'ratePerSecond': round(sent / elapsed, 1) if elapsed else 0.0,
            'unitNoteOns': listener.ons if listener else None, 'unitNoteOffs': listener.offs if listener else None,
            'stuckNotes': listener.stuck() if listener else None}


def judge(result, expected, seconds, rate):
    checks = [('whole schedule acknowledged', result['sent'] == expected and not result['lineErrors']),
              ('flood lasted %g s' % seconds, result['elapsedSeconds'] >= seconds * 0.98),
              ('kept %d messages/s' % rate, result['ratePerSecond'] >= rate * 0.95)]
    if result['stuckNotes'] is not None: checks.append(('no stuck note after the final STOP', not result['stuckNotes']))
    return checks


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--bridge', default='127.0.0.1:50124')
    ap.add_argument('--seconds', type=float, default=SECONDS)
    ap.add_argument('--rate', type=int, default=WIRE_RATE)
    ap.add_argument('--bpm', type=int, default=BPM)
    ap.add_argument('--channels', type=channels, default=list(range(1, 17)))
    ap.add_argument('--cc', type=int, default=1)
    ap.add_argument('--stop-at', type=float, default=5.0)
    ap.add_argument('--part-changes', default='3,7', help='seconds at which a program change switches pattern (and Part)')
    ap.add_argument('--programs', default='0,1', help='program numbers cycled at each change: A01 0, A02 1')
    ap.add_argument('--pc-channel', type=int, help="the project's PROG CH RECEIVE channel (default: the first of --channels)")
    ap.add_argument('--listen', metavar='NAME', help="record the unit's MIDI output (needs mido) and count stuck notes")
    ap.add_argument('--tail', type=float, default=2.0)
    ap.add_argument('--log', help='write the run record as JSON')
    ap.add_argument('--dry-run', action='store_true')
    a = ap.parse_args(argv)
    if a.bpm < BPM or a.seconds < SECONDS:
        print('note: below the stress run (%d BPM, %g s); a shorter or slower run is not the gate' % (BPM, SECONDS))
    events = schedule(a.seconds, a.rate, a.bpm, a.channels, a.cc, a.stop_at, 0.5,
                      [float(t) for t in a.part_changes.split(',') if t], [int(p) for p in a.programs.split(',') if p],
                      a.pc_channel)
    parse = bridge_module().parse
    plan = lines(events)
    for _, line in plan:
        parse(line)
    kinds = summary(events)
    print('%d messages in %d lines over %g s (%.0f/s): %s' % (len(events), len(plan), a.seconds, len(events) / a.seconds,
                                                             ', '.join('%s %d' % kv for kv in kinds.items())))
    if a.dry_run:
        return 0
    listener = Listener(a.listen) if a.listen else None
    result = run(a.bridge, plan, listener, a.tail)
    checks = judge(result, len(events), a.seconds, a.rate)
    for name, ok in checks:
        print(('PASS ' if ok else 'FAIL ') + name)
    if result['stuckNotes'] is None:
        print('---- stuck notes not measured (no --listen)')
    print(json.dumps(result))
    if a.log:
        Path(a.log).write_text(json.dumps({'schedule': {'seconds': a.seconds, 'bpm': a.bpm, 'rate': a.rate, **kinds},
                                           'result': result, 'checks': dict(checks)}, indent=1) + '\n')
    return 0 if all(ok for _, ok in checks) else 1


if __name__ == '__main__':
    sys.exit(main())
