"""Replay panel gestures and decode the emulator's real UART display stream."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
emu,image,out=(Path(arg).resolve() for arg in sys.argv[1:4])
root=Path(__file__).resolve().parents[2]/"scripts/capture-module-ui.py"
if not root.is_file():root=Path.home()/"Developer/modwerk/scripts/capture-module-ui.py"
spec=importlib.util.spec_from_file_location("capture",root)
capture=importlib.util.module_from_spec(spec);spec.loader.exec_module(capture)
tools=Path(os.environ.get("OCTABAM","/Volumes/HARD DISC 03/Modwerk Hardware Lab/upstream/octabam"))/"tools"
sys.path.extend([str(tools/"panel"),str(tools/"emu")])
from panel_link import PanelLink
import emu_card
plan=json.loads(Path(__file__).with_name("capture-panel.json").read_text())
out.mkdir(exist_ok=False)
with tempfile.TemporaryDirectory() as work:
    work=Path(work);tree=work/"empty";tree.mkdir()
    card=work/"scratch.img";card.write_bytes(emu_card.build_image(str(tree),32))
    panel=PanelLink();rows=[0]*8
    args=[str(emu),"--image",str(image),"--card",str(card),"--mkii","--frame","--dsp","--interactive",
          "--ms","3000","--main-level","off","--max","4000000000"]
    with subprocess.Popen(args,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=(out/"emulator-stderr.log").open("w"),
                          text=True,cwd=work) as p:
        def reply(prefix):
            last=[]
            for line in p.stdout:
                last=(last+[line.strip()])[-8:]
                if line.startswith("err"):raise RuntimeError(line.strip())
                if line.startswith(prefix):return line.rstrip("\n")
            raise RuntimeError(f"emulator closed ({p.wait()}): {last}")
        def command(line,prefix="ok"):
            p.stdin.write(line+"\n");p.stdin.flush()
            return reply(prefix)
        def advance(ms):
            result=command(f"run {ms}")
            if "stop=time" not in result:raise RuntimeError(result)
            panel.feed(bytes.fromhex(command("tx","tx ")[3:]))
        try:
            reply("ready ");advance(1)
            for item in plan:
                name,value=next(iter(item.items()))
                if name=="wait":advance(value)
                elif name=="encoder":
                    command(f"knob {48+capture.ENCODERS[value['name']]} {value['delta']&255}");advance(200)
                elif name=="capture":
                    (out/value).write_bytes(panel.render_png(scale=6,dark=24,light=240))
                else:
                    for down in ([True,False] if name=="press" else [name=="hold"]):
                        for key in (value if down else reversed(value)):
                            code=capture.KEYS[key];row=code//8;bit=1<<(code%8)
                            rows[row]=(rows[row]|bit) if down else (rows[row]&~bit)
                            command(f"key {32+row} {rows[row]}")
                            advance(150)
        finally:
            if p.poll() is None:
                p.stdin.write("quit\n");p.stdin.flush();p.wait(timeout=10)
record={"method":"ot_emu MKII UART TX decoded with Octabam PanelLink","plan":plan,
        "imageSha256":hashlib.sha256(image.read_bytes()).hexdigest(),
        "emulatorSha256":hashlib.sha256(emu.read_bytes()).hexdigest(),
        "screenshots":{f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in out.glob("*.png")}}
(out/"capture.json").write_text(json.dumps(record,indent=2)+"\n")
