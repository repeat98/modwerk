# SPDX-License-Identifier: GPL-3.0-or-later
"""Cold-boot a private linked Digitakt II image with Digikit's paired engines."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile


def actions(config):
    # Some local sharc_live builds support panel events. Never pass a path,
    # snapshot, arbitrary executable or shell command from a case file.
    events = config.get('actions', [])
    if not isinstance(events, list) or not all(isinstance(op, str) and re.fullmatch(
            r'wait:[0-9]{1,4}|(?:up|down):[0-9]{1,2}|turn:[1-9]:-?[0-9]{1,3}|frame:check', op) for op in events):
        raise ValueError('Expected emulator wait, up, down, turn or frame:check actions')
    if events and (events.count('frame:check') != 1 or not re.fullmatch('[a-f0-9]{64}', config.get('frameSha256', ''))):
        raise ValueError('A panel case needs one frame:check and its raw frameSha256')
    return ','.join(events or ['wait:1'])


def verify(log, audio, config):
    if not (re.search(r'^ready_at=\d+', log, re.M) and re.search(r'^end cf_icount=\d+ error=None$', log, re.M)
            and re.search(r'^dsp_busy .* frames_never_idle=0$', log, re.M)
            and re.search(r'^nonzero_replies=[1-9]\d* missing_blocks=0 halted=None$', log, re.M)):
        raise ValueError('Incomplete boot, controller error, DSP overrun, missing blocks or halted engine')
    frames = re.search(r'^frames=([1-9]\d*) ', log, re.M)
    if not frames or not audio.stat().st_size or audio.stat().st_size % 8:
        raise ValueError('Missing or truncated stereo render')
    if config.get('actions'):
        frame = (audio.parent / 'check.raw').read_bytes()
        if len(frame) != 1024 or hashlib.sha256(frame).hexdigest() != config['frameSha256']:
            raise ValueError('Unexpected emulator panel frame')
    if config.get('audible'):
        # Q31 interleaved stereo. Check both channels after the panel is ready.
        import array
        samples = array.array('i')
        with audio.open('rb') as f:
            f.seek(-min(48000 * 8, audio.stat().st_size), 2)
            samples.frombytes(f.read())
        if not all(any(samples[side::2]) for side in range(2)):
            raise ValueError('Silent channel in the last second of emulator audio')
    return int(frames[1])


def verify_render(log, audio, config):
    # Digikit counts DSPI blocks, each carrying 32 stereo Q31 samples.
    blocks = verify(log, audio, config)
    if audio.stat().st_size != blocks * 32 * 2 * 4:
        raise ValueError('Stereo length differs from the DSP block count')
    return blocks


def rehearse(args, folder):
    from tools.patchkit import dsp_patch
    from tools.sharc_dev import sharc_bootcheck, sharc_cold_state, sharc_transpile_run, sharcldr

    config = json.loads(args.cases.read_text()).get('emulator', {}) if args.cases else {}
    sequence = actions(config)
    stock = hashlib.sha256(args.stock.read_bytes()).hexdigest()
    digest = hashlib.sha256(args.package.read_bytes()).hexdigest()
    if digest != args.sha256:
        raise ValueError('Linked image changed after step 3')
    # Generate both inputs from this exact image. A previous run's snapshot
    # could contain a different player even if its controller was identical.
    stream = dsp_patch.section_blob(args.package, 7)
    errors = sharc_bootcheck.check(stream).errors
    if errors:
        raise ValueError(str(errors))
    memory = sharcldr.LoadedMemory.from_stream(stream, sharcldr.parse_blocks(stream))
    image, start = folder / 'image.bin', folder / 'cold.state'
    image.write_bytes(sharc_transpile_run.pack_image(memory))
    start.write_bytes(sharc_cold_state.cold_blob_for_memory(memory)[0])
    env = {k: v for k, v in os.environ.items() if not k.startswith(('CF_', 'DSP_', 'CARD_', 'NOTE_', 'AUDIO'))}
    env.update(DSP_DEVICE='dt2', DSP_SAMPLE_LINK='lp0', SAVE_QUIET_FRAMES='400',
               SHARC_FAST_REGIONS='', DIGI_INTC_FORCE='0', BASE_SHA256=stock, ACTIONS=sequence,
               CF_SNAPSHOT=str(folder / 'boot.snap'))
    if config.get('card'):
        card = args.cases.parent / config['card']
        env['CARD_IMAGE'] = str(shutil.copyfile(card, folder / 'test.img'))
    idle, state = folder / 'idle.dsp', folder / 'live.state'
    subprocess.run([args.emu.with_name('dsp_cold'), image, start, idle], env=env, cwd=folder, check=True, timeout=180)
    data = idle.read_bytes()
    if data[:8] != b'DT2DSP01' or data[24:28] != b'SHRD':
        raise ValueError('Unexpected cold DSP state')
    state.write_bytes(data[24:])
    env['DSP_CLOCK_BASE'] = str(int.from_bytes(data[8:16], 'little'))
    if config.get('actions'):
        # Boot with Digikit's standard example. The panel driver always
        # starts from the fresh controller/DSP pair produced above.
        boot = folder / 'boot.wav'
        proc = subprocess.run([args.emu.with_name('sharc_live'), args.package, state, image, boot, '1000000'],
                              cwd=folder, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                              text=True, timeout=900)
        print(proc.stdout, flush=True)
        proc.check_returncode()
        verify_render(proc.stdout, folder / 'boot.wav.q31', {})
        if not (folder / 'boot.snap').is_file() or not (folder / 'boot.snap.dsp').is_file():
            raise ValueError('Missing fresh coupled controller/DSP pair')
    extra = sum(int(op[5:]) for op in sequence.split(',') if op.startswith('wait:')) + 5
    if not config.get('actions'):
        env['NOTE_EVENTS'] = 'trig'
        extra = 220
    output = folder / 'render.wav'
    proc = subprocess.run([args.emu, args.package, state, image, output, str(extra * 1_000_000)],
                          cwd=folder, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          text=True, timeout=1200)
    print(proc.stdout, flush=True)
    proc.check_returncode()
    frames = verify_render(proc.stdout, folder / 'render.wav.q31', config)
    ready = int(re.search(r'^ready_at=(\d+)', proc.stdout, re.M)[1])
    end = int(re.search(r'^end cf_icount=(\d+)', proc.stdout, re.M)[1])
    if end - ready < extra * 1_000_000:
        raise ValueError('Emulator stopped before the end of the requested case')
    if hashlib.sha256(args.package.read_bytes()).hexdigest() != digest:
        raise ValueError('Image changed during rehearsal')
    print(json.dumps(dict(emulator=True, sha256=digest, blocks=frames, stereoFrames=frames*32, panel=bool(config.get('actions')),
                          stereoActivity=bool(config.get('audible')))))


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    for key in ('emu', 'stock', 'package', 'cases'):
        cli.add_argument('--' + key, type=lambda s: Path(s).absolute(), required=key != 'cases')
    cli.add_argument('--sha256', required=True)
    with tempfile.TemporaryDirectory(prefix='dt2-rehearsal-') as tmp:
        rehearse(cli.parse_args(), Path(tmp))
