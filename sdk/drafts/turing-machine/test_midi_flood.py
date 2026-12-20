"""midi_flood.py: the stress run's schedule, its checks and its run through the real bridge's line handling, with no unit."""
import argparse, contextlib, io, socketserver, sys, threading, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import midi_flood as flood


def notes_in_order(case, events):
    """Every note-off closes an open note, no note opens twice, and none is left open. Returns the most held at once."""
    held, most = set(), 0
    for _, w in events:
        k, key = flood.kind(w), (w[1], w[2:4])
        if k == 'note on':
            case.assertNotIn(key, held, w)
            held.add(key)
            most = max(most, len(held))
        elif k == 'note off':
            case.assertIn(key, held, w)
            held.discard(key)
    case.assertEqual(held, set())
    return most


class Schedule(unittest.TestCase):
    def setUp(self):
        self.events = flood.schedule()
        self.kinds = flood.summary(self.events)

    def test_ten_seconds_at_the_wire_rate(self):
        self.assertEqual(self.events[0], (0.0, 'fa'))
        self.assertEqual(self.events[-1], (10.0, 'fc'))
        self.assertAlmostEqual(len(self.events) / 10.0, flood.WIRE_RATE, delta=flood.WIRE_RATE * 0.02)

    def test_clock_at_240_bpm(self):
        self.assertEqual(self.kinds['clock'], 959)  # 96 a second, the last tick before 10 s

    def test_stop_mid_run_and_two_real_part_changes_from_a01(self):
        self.assertIn((5.0, 'fc'), self.events)
        self.assertIn((5.5, 'fa'), self.events)
        self.assertEqual([(t, w) for t, w in self.events if w.startswith('c')], [(3.0, 'c001'), (7.0, 'c000')])
        self.assertEqual(self.kinds['stop'], 2)

    def test_program_changes_on_the_pc_channel(self):
        words = [w for _, w in flood.schedule(pc_channel=11, programs=(2,)) if w[0] == 'c']
        self.assertEqual(words, ['ca02', 'ca02'])

    def test_notes_overlap_and_several_are_held_at_stop(self):
        most = notes_in_order(self, self.events)
        self.assertEqual(most, flood.POLY)
        self.assertGreaterEqual(len(flood.open_at(self.events, 5.0)), 2)
        upto_stop = self.events[:self.events.index((5.0, 'fc')) + 1]
        self.assertGreaterEqual(len(flood.open_at(upto_stop, 10.0)), 2)  # still open when STOP is sent

    def test_notes_ccs_and_both_note_off_styles(self):
        self.assertGreater(self.kinds['note on'], 3000)
        self.assertGreater(self.kinds['cc'], 3000)
        self.assertEqual(self.kinds['note on'], self.kinds['note off'])
        self.assertTrue(any(w[0] == '8' for _, w in self.events))
        self.assertTrue(any(w[0] == '9' and w[4:6] == '00' for _, w in self.events))

    def test_one_channel_never_opens_a_note_twice(self):
        events = flood.schedule(chans=[1])
        self.assertEqual(notes_in_order(self, events), flood.POLY)
        self.assertTrue(all(w[1] == '0' for _, w in events if flood.kind(w) in ('note on', 'note off', 'cc')))

    def test_lines_parse_as_the_bridge_parses(self):
        parse = flood.bridge_module().parse
        plan = flood.lines(self.events)
        self.assertEqual(sum(len(parse(line)) for _, line in plan), len(self.events))
        self.assertLessEqual(len(plan), 1001)

    def test_a_word_outside_the_flood_is_refused(self):
        with self.assertRaises(ValueError):
            flood.summary([(0.0, 'd000')])


class Inputs(unittest.TestCase):
    def test_schedule_refuses_what_it_cannot_send(self):
        for bad in ({'pc_channel': 0}, {'pc_channel': 17}, {'cc': -1}, {'cc': 128}, {'programs': (128,)},
                    {'programs': ()}, {'seconds': 0}, {'rate': 0}, {'bpm': 0}, {'chans': ()}, {'chans': (17,)},
                    {'stop_at': 0}, {'stop_at': 9.8}, {'part_changes': (0.0,)}, {'part_changes': (10.0,)},
                    {'restart_after': 0}):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                flood.schedule(**bad)
        self.assertNotIn('c', [w[0] for _, w in flood.schedule(part_changes=(), programs=())])

    def test_channels(self):
        self.assertEqual(flood.channels('1-3,9'), [1, 2, 3, 9])
        for bad in ('0', '17', '1-17', 'x', ''):
            with self.subTest(bad=bad), self.assertRaises(argparse.ArgumentTypeError):
                flood.channels(bad)

    def test_cli_exit_codes(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.assertEqual(flood.main(['--dry-run']), 0)
        self.assertIn('10400 messages', out.getvalue())
        self.assertIn('held at STOP', out.getvalue())
        for argv in (['--pc-channel', '17'], ['--cc', '128'], ['--programs', '1,200'], ['--programs', 'a'],
                     ['--seconds', '0'], ['--bpm', '0'], ['--rate', '0'], ['--stop-at', '12'],
                     ['--part-changes', '3,11'], ['--channels', '0'], ['--tail', '-1']):
            with self.subTest(argv=argv), contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as e:
                flood.main(argv + ['--dry-run'])
            self.assertEqual(e.exception.code, 2)


class Message:
    def __init__(self, type, channel=0, note=60, velocity=100):
        self.type, self.channel, self.note, self.velocity = type, channel, note, velocity


class FakeMido:
    def __init__(self, names, messages=()):
        self.names, self.messages, self.opened, self.closed = names, list(messages), None, False

    def get_input_names(self): return self.names

    def open_input(self, name):
        self.opened, mido = name, self

        class Port:
            def iter_pending(self):
                pending, mido.messages = mido.messages, []
                return iter(pending)

            def close(self): mido.closed = True
        return Port()


class Listening(unittest.TestCase):
    def test_counts_open_notes_by_channel_and_note(self):
        mido = FakeMido(['Elektron Octatrack MIDI 1'], [
            Message('note_on'), Message('note_on'), Message('note_on', note=61), Message('note_on', channel=3),
            Message('note_off'), Message('note_on', note=61, velocity=0), Message('control_change'),
            Message('note_off', note=99)])
        with flood.Listener('Octatrack', mido) as listener:
            listener.poll()
            self.assertEqual((listener.ons, listener.offs), (4, 3))
            self.assertEqual(listener.stuck(), ['ch1 note 60', 'ch4 note 60'])
        self.assertTrue(mido.closed)
        self.assertIsNone(listener.port)

    def test_finds_the_port_as_the_bridge_does(self):
        mido = FakeMido(['USB MIDI Device'])
        flood.Listener('Octatrack', mido).close()
        self.assertEqual(mido.opened, 'USB MIDI Device')
        for names, name in ((['USB MIDI Device', 'USB MIDI Device 2'], 'Octatrack'), (['USB MIDI Device'], 'Digitakt'),
                            ([], 'Octatrack')):
            with self.subTest(names=names), self.assertRaises(SystemExit):
                flood.Listener(name, FakeMido(names))


def result(**changes):
    base = {'sent': 100, 'lineErrors': 0, 'aborted': None, 'elapsedSeconds': 10.0, 'ratePerSecond': 1040.0,
            'unitNoteOns': None, 'stuckNotes': None}
    base.update(changes)
    return base


class Judge(unittest.TestCase):
    def failed(self, **changes):
        return [name for name, ok in flood.judge(result(**changes), 100, 10.0, 1040) if not ok]

    def test_a_clean_run_passes(self):
        self.assertEqual(self.failed(), [])
        self.assertEqual(self.failed(unitNoteOns=500, stuckNotes=[]), [])

    def test_each_criterion_fails_alone(self):
        self.assertEqual(self.failed(sent=99), ['whole schedule acknowledged'])
        self.assertEqual(self.failed(lineErrors=1), ['whole schedule acknowledged'])
        self.assertEqual(self.failed(elapsedSeconds=9.0), ['flood lasted 10 s'])
        self.assertEqual(self.failed(ratePerSecond=900.0), ['kept 1040 messages/s'])
        self.assertEqual(self.failed(aborted='interrupted'), ['run completed (interrupted)'])
        self.assertEqual(self.failed(unitNoteOns=500, stuckNotes=['ch1 note 60']), ['no stuck note after the final STOP'])

    def test_a_listen_that_heard_nothing_does_not_pass(self):
        self.assertEqual(self.failed(unitNoteOns=0, stuckNotes=[]),
                         ['the unit sent note-ons while listened to (0)', 'no stuck note after the final STOP'])


class Bridge:
    """The real bridge's `answer` on a local port, with a fake MIDI output; `close_after` lines, then it hangs up."""

    def __init__(self, close_after=None):
        bridge, self.got, self.lines = flood.bridge_module(), [], []
        outer = self

        class Out:
            def send(self, data): outer.got.append(bytes(data))

        class Handler(socketserver.StreamRequestHandler):
            def handle(self):
                for raw in self.rfile:
                    outer.lines.append(raw.decode().strip())
                    if close_after is not None and len(outer.lines) > close_after: return
                    self.wfile.write(bridge.answer(Out(), raw.decode()).encode())
                    self.wfile.flush()

        self.server = socketserver.TCPServer(('127.0.0.1', 0), Handler)
        self.address = '127.0.0.1:%d' % self.server.server_address[1]

    def __enter__(self):
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        return self

    def __exit__(self, *exc):
        self.server.shutdown()
        self.server.server_close()


class Wire(unittest.TestCase):
    def test_run_through_the_bridge(self):
        events = flood.schedule(seconds=0.3, part_changes=(0.1,), stop_at=0.15, restart_after=0.05)
        with Bridge() as bridge:
            got = flood.run(bridge.address, flood.lines(events))
        self.assertEqual((got['sent'], got['lineErrors'], got['aborted'], got['teardown']), (len(events), 0, None, None))
        self.assertEqual(len(bridge.got), len(events))
        self.assertIsNone(got['stuckNotes'])
        self.assertEqual([name for name, ok in flood.judge(got, len(events), 0.3, flood.WIRE_RATE) if not ok], [])

    def test_a_refused_line_is_counted(self):
        with Bridge() as bridge:
            got = flood.run(bridge.address, [(0.0, 'fa'), (0.0, '3c'), (0.0, 'fc')])
        self.assertEqual((got['sent'], got['lineErrors'], got['aborted']), (2, 1, None))
        self.assertTrue(got['errors'][0].startswith('error:'))

    def test_bridge_hang_up_ends_the_run(self):
        plan = [(0.0, 'fa 903c64'), (0.0, '913d64'), (0.0, '803c00'), (0.0, 'fc')]
        with Bridge(close_after=1) as bridge:
            got = flood.run(bridge.address, plan)
        self.assertEqual(got['aborted'], 'the bridge closed the connection')
        self.assertEqual(got['sent'], 2)
        self.assertLessEqual(len(bridge.lines), 3)
        self.assertIn('run completed (the bridge closed the connection)',
                      [name for name, ok in flood.judge(got, 6, 0.0, 1) if not ok])

    def test_an_interrupted_run_stops_the_unit_and_closes_its_notes(self):
        plan = [(0.0, 'fa 903c64 913d64'), (0.5, '803c00'), (1.0, 'fc')]
        def sleep(_): raise KeyboardInterrupt
        with Bridge() as bridge:
            got = flood.run(bridge.address, plan, sleep=sleep)
        self.assertEqual(got['aborted'], 'interrupted')
        self.assertEqual(got['teardown'], 'fc 803c00 813d00')
        self.assertEqual(bridge.lines, ['fa 903c64 913d64', 'fc 803c00 813d00'])

    def test_a_listened_run_reads_the_unit_after_the_tail(self):
        mido = FakeMido(['Octatrack'], [Message('note_on'), Message('note_off')])
        ticks = iter(range(1000))
        with Bridge() as bridge, flood.Listener('Octatrack', mido) as listener:
            got = flood.run(bridge.address, [(0.0, 'fa'), (0.0, 'fc')], listener, tail=3, clock=lambda: next(ticks),
                            sleep=lambda _: None)
        self.assertEqual((got['unitNoteOns'], got['unitNoteOffs'], got['stuckNotes']), (1, 1, []))
        self.assertTrue(mido.closed)


if __name__ == '__main__':
    unittest.main()
