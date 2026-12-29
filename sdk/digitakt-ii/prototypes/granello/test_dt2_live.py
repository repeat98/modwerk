# SPDX-License-Identifier: GPL-3.0-or-later
"""Run the Digitakt II panel and Granello renderer together on a private emulator image."""

import argparse
from collections import Counter
import ctypes as ct
import hashlib
import json
import math
import os
from pathlib import Path
import shutil
import struct
import subprocess
from tempfile import TemporaryDirectory

from test_dt2_frame import HERE, REPO, build, replay, run_panel
from test_sharc import BLOCK, PCM, Controls, Sample, SharcKernel, TrackBlock, bind_voice_adapter, load_renderer

MAILBOX = '0x47ef8000'
ROWS = 128
SAMPLE_FRAMES = 8001
HEADER = struct.Struct('>4I')
FRAME = struct.Struct('>IIHHHhHH')


def configure(base, recipe):
    shutil.copyfile(HERE / 'dt2-live.c', base / 'base/machines-fixture.c')
    timing = base / 'base/insert-fx-time.c'
    source = timing.read_text()
    marker = '    core_voice_event_linked(record);'
    if source.count(marker) != 1:
        raise ValueError('The development base note hook has changed')
    source = source.replace(marker, marker + '\n    granello_live_note((const volatile uint32_t *)record);')
    timing.write_text(source.replace('#undef core_voice_event',
                                     'void granello_live_note(const volatile uint32_t *record);\n#undef core_voice_event'))
    for event, handler in [('ev_enc', 'encoder'), ('ev_frame_params', 'params'), ('ev_audio_frame', 'frame')]:
        recipe['subscribe'].append(dict(event=event, fn='granello_live_' + handler, order=1))


def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--stock', required=True, type=Path)
    parser.add_argument('--card', required=True, type=Path)
    parser.add_argument('--panel-drive', required=True, type=Path)
    parser.add_argument('--cf-script', type=Path, help='Prebuilt Digikit script runner with SSI support.')
    parser.add_argument('--digikit', required=True, type=Path)
    parser.add_argument('--native-lib', required=True, type=Path)
    parser.add_argument('--out', required=True, type=Path)
    return parser.parse_args()


def panel_setup(depth):
    steps = replay(depth)
    # Retain exactly the same stops, SRC edits and native note locks as the
    # read-only replay. Start the sequence separately in the live test.
    return steps[:steps.index('frame:lfo-depth') + 1]


def operation(name, **fields):
    return {'op': name, **fields}


class Script:
    """Panel operations with frame drains often enough to keep the ring bounded."""

    def __init__(self):
        self.ops = []

    def read(self, section):
        self.ops.append(operation('peek', addr=MAILBOX, len=HEADER.size + ROWS * FRAME.size, tag=section))

    def wait(self, millions, section):
        for start in range(0, millions, 4):
            self.ops.append(operation('run', insns=min(millions - start, 4) * 1_000_000))
            self.read(section)

    def button(self, code, down):
        self.ops.append(operation('button', code=code, down=down))

    def tap(self, code, section):
        self.button(code, True)
        self.wait(2, section)
        self.button(code, False)
        self.wait(2, section)

    def turn(self, detents, section):
        self.ops.append(operation('turn', enc=2, detents=detents))
        self.wait(8, section)


def native_setup():
    ops = []
    for step in panel_setup(4):
        op, _, arg = step.partition(':')
        if op == 'turn':
            encoder, detents = map(int, arg.split(':'))
            ops.append(operation('turn', enc=encoder, detents=detents))
        elif op == 'wait':
            ops.append(operation('run', insns=int(arg.removesuffix('M')) * 1_000_000))
        elif op in ('press', 'release'):
            ops.append(operation('button', code=int(arg), down=op == 'press'))
        elif op == 'tap':
            for down in (True, False):
                ops.append(operation('button', code=int(arg), down=down))
                ops.append(operation('run', insns=2_000_000))
        elif op != 'frame':
            raise ValueError(f'Unsupported panel command {step}')
    return ops


def live_script():
    script = Script()
    script.ops.extend(native_setup())
    script.read('start')
    # B on the AMP page stays with stock. Then enter the main SRC page.
    script.tap(4, 'amp-page')
    script.turn(1, 'amp-page')
    script.tap(2, 'src')
    script.turn(12, 'forward')
    script.button(25, True)
    script.wait(28, 'forward')
    # One movement across the center should stop at freeze.
    script.turn(-24, 'freeze')
    script.wait(32, 'freeze')
    script.turn(-12, 'reverse')
    script.wait(32, 'reverse')
    script.button(25, False)
    script.wait(20, 'release')
    script.turn(12, 'center')
    script.tap(20, 'sequence')
    script.wait(720, 'sequence')
    return script.ops


class Player:
    def __init__(self, kernel, api):
        self.kernel = kernel
        self.api = api
        bind_voice_adapter(api)
        sample = Sample(*PCM, SAMPLE_FRAMES, 48000, 1)
        for side, address in enumerate(PCM):
            kernel.load_pcm(address, tuple((1 - side * 2) * (n - 4000) * 7 for n in range(sample.frames)))
        self.last = sample.frames - 1
        self.frame = (ct.c_int16 * 71)()
        self.controls = Controls(0, 0, 0, 0, 0, 1, 0, 1)
        self.tracks = [ct.create_string_buffer(api.granello_track_bytes()) for _ in range(2)]
        for track in self.tracks:
            assert api.granello_track_init(track, ct.byref(self.controls), 48000, 417)
            assert api.granello_track_sample(track, ct.byref(sample))
        api.granello_dt2_frame_controls.argtypes = [ct.POINTER(Controls), ct.POINTER(ct.c_int16),
                                                   ct.c_int, ct.c_uint, ct.c_uint16]
        api.granello_dt2_frame_controls.restype = ct.c_bool
        self.note = 0
        self.active = False
        self.previous = []

    def render(self, track):
        block = TrackBlock()
        self.api.granello_track_plan(track, BLOCK, ct.byref(block))
        grains = block.grains[:block.count]
        if not grains:
            return grains, ((0.0,) * BLOCK,) * 2
        self.kernel.start_stereo()
        for grain in grains:
            self.kernel.mix(self.last, grain.cursor, grain.stride, grain.window,
                            grain.advance, grain.frames, grain.offset)
        return grains, self.kernel.finish()[0]

    def read(self, section, data):
        seq, note, size, anchor, modulated, scan, active, play = data
        self.frame[27], self.frame[31] = size, anchor
        self.controls.scan = scan / 64
        rendered = []
        for track, sent in zip(self.tracks, (modulated, anchor)):
            assert self.api.granello_dt2_frame_controls(ct.byref(self.controls), self.frame, 71, 0, sent)
            self.api.granello_track_controls(track, ct.byref(self.controls))
            if note and note != self.note and active:
                assert self.api.granello_track_trig(track, note, 0, 0, None)
            elif self.active and not active:
                self.api.granello_track_release(track, self.note)
            rendered.append(self.render(track))
        (grains, audio), (fixed, control) = rendered
        continued = False
        if note == self.note:
            for grain in grains:
                if grain.window == 0:
                    continue
                # A sounding grain continues its own cursor even as the
                # packet position and the scan direction change around it.
                assert any(math.isclose(grain.window, old.window + old.advance * old.frames, abs_tol=1e-8)
                           and math.isclose(grain.cursor, (old.cursor + old.stride * old.frames) % (2 * self.last),
                                            abs_tol=1e-7)
                           for old in self.previous), (section, seq, grain.cursor, grain.window)
                continued = True
        self.previous = grains
        self.note, self.active = note, bool(active)
        new = [g.cursor for g in grains if g.window == 0]
        reference = [g.cursor for g in fixed if g.window == 0]
        assert len(new) == len(reference)
        return dict(section=section, sequence=seq, note=note, size=size, anchor=anchor, modulated=modulated,
                    scan=scan, active=bool(active), play=play, launch=new, reference=reference,
                    continues=continued, pcm_changed=audio != control,
                    pcm_peak=max(abs(x) for channel in audio for x in channel))


def read_stream(process, player, path):
    last = None
    headers = {}
    frames = []
    with path.open('w') as log:
        for line in process.stdout:
            response = json.loads(line)
            if response['op'] != 'peek':
                continue
            data = bytes.fromhex(response['hex'])
            count, page, turns, index = HEADER.unpack_from(data)
            section = response['tag']
            headers[section] = dict(page=page, turns=turns, index=index)
            if last is None:
                assert count, 'The native panel did not enter Granello on track 1'
                last = count
            assert 0 <= count - last < ROWS, (section, last, count)
            for seq in range(last + 1, count + 1):
                frame = FRAME.unpack_from(data, HEADER.size + (seq % ROWS) * FRAME.size)
                assert frame[0] == seq, (seq, frame)
                state = player.read(section, frame)
                frames.append(state)
                log.write(json.dumps(state) + '\n')
            last = count
    return headers, frames


def check_run(headers, frames):
    assert headers['amp-page']['turns'] == headers['start']['turns'], headers
    used = {}
    for section, sign in [('forward', 1), ('freeze', 0), ('reverse', -1)]:
        matching = [row for row in frames if row['section'] == section and row['active'] and
                    (row['scan'] > 0) - (row['scan'] < 0) == sign]
        assert matching and any(row['pcm_peak'] > 0 for row in matching), (section, headers)
        origins = [origin for row in matching for origin in row['reference']]
        assert len(origins) >= 3, (section, origins)
        used[section] = origins
    assert used['forward'][-1] > used['forward'][0]
    assert set(used['freeze']) == {used['freeze'][0]}
    assert used['reverse'][-1] < used['reverse'][0]
    held = [row for row in frames if row['section'] in used]
    assert len({row['play'] for row in held}) == 1

    last_held = max(row['note'] for row in held)
    sequence = [row for row in frames if row['section'] == 'sequence' and row['note'] > last_held]
    notes = sorted({row['note'] for row in sequence})
    assert len(notes) == 4, notes
    steps = [[row for row in sequence if row['note'] == note and row['active']] for note in notes]
    assert all(steps)
    anchors = [Counter((row['size'], row['anchor']) for row in step).most_common(1)[0][0]
               for step in steps]
    base, first_lock, fallback, second_lock = anchors
    assert base == fallback and len({base, first_lock, second_lock}) == 3, anchors
    locked = [row for row in steps[1] if (row['size'], row['anchor']) == first_lock]
    modulated = {row['modulated'] for row in locked}
    assert len(modulated) > 4, modulated
    launches = [row for row in locked if row['launch']]
    assert launches and any(row['launch'] != row['reference'] for row in launches)
    for row in launches:
        expected = min(row['modulated'], 0x7800) / 0x7800 * (SAMPLE_FRAMES - 1)
        assert all(math.isclose(cursor, expected, abs_tol=1e-7) for cursor in row['launch'])
    assert any(row['continues'] and row['modulated'] != row['anchor'] and row['pcm_changed'] for row in locked)
    print(f'Modwerk Granello live: {len(frames)} complete frames, B forward/freeze/reverse, four native trigs')
    print(f'Step 5 held its SIZE/POS lock across {len(modulated)} outgoing POS values. New grain origins and stereo PCM changed.')


def cold_runner(args, out):
    if args.cf_script:
        return args.cf_script
    # The stock script runner does not enable the SSI clock of a panel
    # snapshot. Compile its source with that one setting in the private run
    # directory, reusing the libraries from this Digikit build.
    dependencies = args.native_lib.resolve().parent
    original = args.digikit / 'packages/emulator/boot/examples/cf_script.rs'
    code = original.read_text()
    marker = '    let state = flag(&args, "--state");'
    if code.count(marker) != 1:
        raise ValueError('Digikit cf_script has changed. Supply an SSI-enabled runner with --cf-script.')
    module = out / 'cf_live.rs'
    module.write_text(code.replace(marker, '    emu.enable_ssi_diagnostic(96_000).unwrap();\n' + marker))
    executable = out / 'cf_live'
    command = ['rustc', '--edition=2024', '-O', str(module), '-o', str(executable), '-L', f'dependency={dependencies}']
    for name in ('elektron_native_boot', 'emmc_card', 'serde_json'):
        libraries = sorted(dependencies.glob(f'lib{name}*.rlib'))
        if len(libraries) != 1:
            raise ValueError(f'Expected one {name} library next to --native-lib. Supply an SSI-enabled runner instead.')
        command.extend(['--extern', f'{name}={libraries[0]}'])
    subprocess.run(command, check=True)
    return executable


def run_live(args, image, checksum, ready, out):
    ops = out / 'live-ops.json'
    ops.write_text(json.dumps(live_script()))
    with TemporaryDirectory(prefix='granello-live-player-') as work:
        api = load_renderer(work, HERE / 'voice-adapter.c', HERE / 'dt2-src.c')
        player = Player(SharcKernel(args.digikit, args.native_lib, 0x200D0000), api)
        cmd = [cold_runner(args, out), image, ops, '--base-sha', checksum, '--card', args.card, '--state', ready]
        with (out / 'coldfire.log').open('w') as errors, subprocess.Popen(
            cmd, stdout=subprocess.PIPE, stderr=errors, text=True, env={**os.environ, 'DIGI_INTC_FORCE': '1'}
        ) as process:
            try:
                headers, frames = read_stream(process, player, out / 'audio-frames.jsonl')
            except BaseException:
                process.terminate()
                raise
            if process.wait():
                raise RuntimeError(f'ColdFire emulator failed. See {out / "coldfire.log"}')
    (out / 'panel-state.json').write_text(json.dumps(headers, indent=2))
    check_run(headers, frames)


def main():
    args = arguments()
    out = args.out.resolve()
    if out.is_relative_to(REPO) or out.exists():
        raise ValueError('Choose a new private output directory outside the checkout')
    out.mkdir(mode=0o700)
    image = build(args.stock.resolve(strict=True), out, configure)
    with args.stock.open('rb') as stock:
        checksum = hashlib.file_digest(stock, 'sha256').hexdigest()
    panel = [args.panel_drive.resolve(strict=True), image, '--base', checksum,
             '--card-image', args.card.resolve(strict=True), '--ssi-hz', '96000', '--hold', '2000000']
    ready = out / 'ready.snap'
    run_panel(panel, out, 'boot', ['frame:boot'], '--after', '600000000', '--save-state', ready)
    run_live(args, image, checksum, ready, out)


if __name__ == '__main__':
    main()
