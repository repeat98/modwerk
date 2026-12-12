"""Render a 44.1 kHz PCM16 stereo WAV through the interpreted DSP56300 kernels."""
import argparse
import array
import math
from pathlib import Path
import subprocess
import tempfile
import wave

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
parser.add_argument("--input", type=Path, help="Defaults to a generated stereo pad")
parser.add_argument("--mode", choices=["VOL", "LP", "HP", "PERL"], default="PERL")
parser.add_argument("--hp", action="store_true", help="Select high-pass in PERL mode")
parser.add_argument("--duration", type=int, choices=range(1,121), metavar="1..120", default=3)
parser.add_argument("--reverse-at", type=float, default=2.25, help="Seconds from start")
args = parser.parse_args()
if args.output.exists() or not math.isfinite(args.reverse_at) or not 0 <= args.reverse_at < 90000:
    parser.error("Choose a new output file and a finite reversal time between 0 and 90000 seconds")
rate = 44100
with tempfile.TemporaryDirectory() as work:
    dry, wet = [Path(work)/name for name in ("dry.raw", "wet.raw")]
    if args.input:
        with wave.open(str(args.input)) as src:
            if (src.getnchannels(),src.getsampwidth(),src.getframerate()) != (2,2,rate):
                parser.error("Input must be stereo PCM16 at 44100 Hz")
            with dry.open("wb") as stream:
                while data := src.readframes(65536):
                    stream.write(data)
    else:
        samples = array.array("h")
        for i in range(7*rate):
            t = i/rate
            edge = min(1,i/1024,(7*rate-i-1)/4096)
            for detune in (1,1.003):
                phase = 2*math.pi*t*detune
                samples.append(round(edge*sum(1900*math.sin(phase*hz) for hz in (110,165,220,329.63,880,1760,3520))))
        dry.write_bytes(samples.tobytes())
    subprocess.run(["sh",str(Path(__file__).with_name("verify-dsp.sh")),"--render",
                    str(dry),str(wet),str(["VOL","LP","HP","PERL"].index(args.mode)),
                    str(int(args.hp)),str(args.duration),str(round(rate*args.reverse_at))],check=True)
    with wave.open(str(args.output),"wb") as wav:
        wav.setparams((2,2,rate,0,"NONE","not compressed"))
        with wet.open("rb") as stream:
            while data := stream.read(262144):
                wav.writeframesraw(data)
