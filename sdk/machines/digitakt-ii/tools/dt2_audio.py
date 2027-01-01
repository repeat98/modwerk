# SPDX-License-Identifier: GPL-3.0-or-later
"""Optional stereo capture for a Digitakt II hardware observation."""
from contextlib import contextmanager, ExitStack
import hashlib
from queue import Empty, Full, Queue
import threading
import time
import wave

RATE = 48000


def endpoint(devices):
    matches = [i for i, d in enumerate(devices) if d['name'] in ('Elektron Digitakt II', 'Digitakt II')
               and d['max_input_channels'] == 2 and d['default_samplerate'] == RATE]
    if len(matches) != 1:
        raise ValueError('Need one Digitakt II stereo input at 48 kHz. No fallback to a system input')
    return matches[0]


def levels(path):
    import array
    import sys
    # Bounded memory even for the hour-long release take.
    peak = [0, 0]
    digest = hashlib.sha256()
    with wave.open(str(path), 'rb') as wav:
        if (wav.getframerate(), wav.getnchannels(), wav.getsampwidth()) != (RATE, 2, 2):
            raise ValueError('Unexpected USB audio format')
        frames = 0
        while raw := wav.readframes(RATE):
            y = array.array('h', raw)
            if sys.byteorder == 'big':
                y.byteswap()
            for channel in range(2):
                block = y[channel::2]
                peak[channel] = max(peak[channel], max(block), -min(block))
            frames += len(y) // 2
            digest.update(raw)
        if frames != wav.getnframes() or frames < RATE or min(peak) < 4:
            raise ValueError('Incomplete stereo capture or a silent channel. Check playback and audio access')
    return dict(frames=frames, peak=[value / 32768 for value in peak], pcmSha256=digest.hexdigest())


@contextmanager
def capture(path, seconds, trace=None):
    import sounddevice as sd
    if not 1 <= seconds <= 7200:
        raise ValueError('Capture 1 to 7200 seconds at a time')
    index = endpoint(sd.query_devices())
    queue = Queue(maxsize=128)
    errors = []

    def callback(data, frames, timing, status):
        if trace is not None:
            trace.callback(frames, status, timing)
        if status:
            errors.append(str(status))
            raise sd.CallbackAbort
        try:
            queue.put_nowait(bytes(data))
        except Full:
            errors.append('USB audio writer fell behind')
            raise sd.CallbackAbort

    def writer(wav):
        try:
            while True:
                block = queue.get(timeout=3)
                if block is None:
                    return
                wav.writeframesraw(block)
        except Empty:
            errors.append('No USB input for three seconds')
        except OSError as error:
            errors.append(str(error))

    result = {}
    if path.exists():
        raise ValueError('Choose a new --out directory for each capture')
    pending = path.with_suffix('.partial.wav')
    with ExitStack() as cleanup, pending.open('xb') as f, wave.open(f, 'wb') as wav:
        wav.setparams((2, 2, RATE, 0, 'NONE', ''))
        if trace is not None:
            cleanup.callback(trace.mark, 'closed')
            trace.mark('opening')
        with sd.RawInputStream(device=index, channels=2, samplerate=RATE, dtype='int16',
                               blocksize=2048, callback=callback) as stream:
            start = time.monotonic()
            if trace is not None:
                trace.mark('started')
            worker = threading.Thread(target=writer, args=(wav,), daemon=True)
            worker.start()
            try:
                yield result
            finally:
                if trace is not None:
                    trace.mark('stopRequested')
                stream.stop()
                if trace is not None:
                    trace.mark('stopped')
                elapsed = time.monotonic() - start
                if worker.is_alive():
                    queue.put(None, timeout=3)
                worker.join(timeout=5)
                if worker.is_alive():
                    raise ValueError('USB writer did not finish')
    if errors:
        raise ValueError('USB audio stream interrupted: ' + errors[0])
    result.update(levels(pending))
    if abs(result['frames'] / RATE - elapsed) > max(.2, elapsed * .005):
        raise ValueError('Captured USB frame count differs from elapsed time')
    pending.rename(path)
