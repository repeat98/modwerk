"""midi_flood.py: the stress run's schedule and its run through the real bridge's line handling, with no unit."""
import socketserver, threading, unittest
import midi_flood as flood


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

    def test_stop_mid_run_and_part_changes(self):
        self.assertIn((5.0, 'fc'), self.events)
        self.assertIn((5.5, 'fa'), self.events)
        self.assertEqual([w for t, w in self.events if w.startswith('c')], ['c000', 'c001'])
        self.assertEqual(self.kinds['stop'], 2)

    def test_notes_ccs_and_every_note_closed(self):
        self.assertGreater(self.kinds['note on'], 3000)
        self.assertGreater(self.kinds['cc'], 3000)
        self.assertEqual(self.kinds['note on'], self.kinds['note off'])
        open_notes = {}
        for t, w in self.events:
            s = int(w[:2], 16)
            if s >> 4 in (8, 9):
                key = (s & 15, w[2:4])
                on = s >> 4 == 9 and w[4:6] != '00'
                self.assertNotEqual(on, key in open_notes, w)
                if on: open_notes[key] = t
                else: del open_notes[key]
        self.assertEqual(open_notes, {})
        self.assertTrue(any(w[0] == '8' for _, w in self.events))
        self.assertTrue(any(w[0] == '9' and w[4:6] == '00' for _, w in self.events))

    def test_lines_parse_as_the_bridge_parses(self):
        parse = flood.bridge_module().parse
        plan = flood.lines(self.events)
        self.assertEqual(sum(len(parse(line)) for _, line in plan), len(self.events))
        self.assertLessEqual(len(plan), 1001)


class Wire(unittest.TestCase):
    def test_run_through_the_bridge(self):
        bridge = flood.bridge_module()
        got = []

        class Out:
            def send(self, data): got.append(bytes(data))

        class Handler(socketserver.StreamRequestHandler):
            def handle(self):
                for raw in self.rfile:
                    self.wfile.write(bridge.answer(Out(), raw.decode()).encode())
                    self.wfile.flush()

        with socketserver.TCPServer(('127.0.0.1', 0), Handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            events = flood.schedule(seconds=0.3, part_changes=(0.1,), stop_at=0.15, restart_after=0.05)
            result = flood.run('127.0.0.1:%d' % server.server_address[1], flood.lines(events))
            server.shutdown()
        self.assertEqual(result['sent'], len(events))
        self.assertEqual(result['lineErrors'], 0)
        self.assertEqual(len(got), len(events))
        self.assertIsNone(result['stuckNotes'])
        checks = dict(flood.judge(result, len(events), 0.3, flood.WIRE_RATE))
        self.assertTrue(checks['whole schedule acknowledged'])


if __name__ == '__main__':
    unittest.main()
