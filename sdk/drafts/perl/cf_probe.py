"""Execute the controller self-test in a disposable ot_emu process."""
import argparse
import hashlib
import sys
from pathlib import Path
import subprocess
import tempfile
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("emulator",type=Path)
parser.add_argument("stock_main",type=Path)
parser.add_argument("--capture",type=Path)
args=parser.parse_args()
assert hashlib.sha256(args.stock_main.read_bytes()).hexdigest()=="164f31224bf61181e3f50e7dec40df9afcae5b16dbf6e4c0d0cc5e986af0a84e"
root=Path(__file__).resolve().parent
# Isolated guest scratch in the empty sample pool. No hook or installed image.
base=0x42800000
with tempfile.TemporaryDirectory() as work:
    elf,blob=Path(work)/"probe.elf",Path(work)/"probe.bin"
    subprocess.run(["m68k-elf-gcc","-mcpu=54455","-msoft-float","-Os","-ffreestanding",
                    "-fno-builtin","-nostdlib",f"-Wl,-Ttext={base:#x},-e,probe,--build-id=none",
                    str(root/"cf_probe.c"),str(root/"perl.c"),str(root/"panel.c"),str(root/"display.c"),str(root/"freestanding.c"),"-lgcc","-o",str(elf)],check=True)
    subprocess.run(["m68k-elf-objcopy","-O","binary",str(elf),str(blob)],check=True)
    symbols=subprocess.check_output(["m68k-elf-nm",str(elf)],text=True)
    entry=next(int(s.split()[0],16) for s in symbols.splitlines() if s.endswith(" T probe"))
    plane=next(int(s.split()[0],16) for s in symbols.splitlines() if s.endswith(" b screenshot"))
    data=blob.read_bytes()
    sdk=Path(__file__).resolve().parents[2]/"octabam/tools/emu"
    if not sdk.is_dir(): sdk=Path.home()/"Developer/modwerk/sdk/octabam/tools/emu"
    sys.path.insert(0,str(sdk))
    import emu_card
    tree=Path(work)/"tree";tree.mkdir()
    card=Path(work)/"blank.img";card.write_bytes(emu_card.build_image(str(tree),32))
    stage=";".join(f"{base+i:#x}={b:#x}" for i,b in enumerate(data))
    proc=subprocess.run([str(args.emulator.resolve()),"--image",str(args.stock_main.resolve()),"--mkii",
                         "--mount","--card",str(card),"--no-post","--frame",
                         "--step","-:poke:"+stage,"--step",f"-:call:{entry:#x}","--step",f"-:dump:{plane:#x},1024={work}/screen.bin"],
                        text=True,capture_output=True,timeout=120,cwd=work)
    replies=[s for s in proc.stdout.splitlines() if s.startswith(("call ","load run"))]
    if not any("returned" in s and "5045524c" in s for s in replies):
        raise SystemExit(f"CF probe failed: {replies[-5:]}, {proc.stdout[-700:]}")
    if args.capture:
        import lcd_view
        data_plane=(Path(work)/"screen.bin").read_bytes()
        assert len(data_plane)==1024 and any(data_plane)
        lcd_view.ON,lcd_view.OFF=(240,240,240),(24,24,24)
        lcd_view.png(lcd_view.pixels(data_plane),str(args.capture),6)
    print(f"PASS_EMULATOR: linked ColdFire controller, eight tracks and gesture reversal, {len(data)} bytes including fixture")
