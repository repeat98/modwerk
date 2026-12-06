"""Build only an emulator MAIN, using the stock-verified SDK linker."""
import argparse
import hashlib
import json
import sys
import subprocess
import shutil
from pathlib import Path
import tempfile
sys.path.append(str(Path(__file__).resolve().parents[2]))  # sdk/, for firmware_codec
import firmware_codec  # noqa: E402
firmware_codec.use_elekloader()
from elekloader import elemod, formats, link  # noqa: E402
from elekloader.sdk import build  # noqa: E402

ap=argparse.ArgumentParser(description=__doc__)
ap.add_argument("stock",type=Path)
ap.add_argument("base",type=Path,help="A core-ot source directory or Modwerk base .elemod")
ap.add_argument("main",type=Path)
ap.add_argument("--probe-map",type=Path,help="Private observer symbol addresses")
ap.add_argument("--allocator-probe",action="store_true",help="Include the private two-core reservation fixture")
ap.add_argument("--command-transport",action="store_true",help="Include the Modwerk native P mailbox transport")
ap.add_argument("--fixed-binding",action="store_true",help="Require the privately linked PERL-owned span on both cores")
ap.add_argument("--native-vol",action="store_true",help="Publish Q1.23 phase increments to the bound VOL image")
args=ap.parse_args()
if args.native_vol and not args.fixed_binding:
    ap.error("--native-vol requires --fixed-binding")
if args.fixed_binding and not args.command_transport:
    ap.error("--fixed-binding requires --command-transport")
if args.main.exists():ap.error("Choose a fresh emulator output path")
src=Path(__file__).resolve().parent
with tempfile.TemporaryDirectory() as work:
    module=src
    if args.allocator_probe or args.command_transport:
        module=Path(work)/"module"
        module.mkdir()
        manifest=json.loads((src/"mod.json").read_text())
        for name in [*manifest["sources"], "panel.h","perl.h","cutoff_hz.h","exp.inc","release_record.h"]:
            shutil.copyfile(src/name,module/name)
        if args.allocator_probe:
            shutil.copyfile(src/"sprint04/area_probe.c",module/"area_probe.c")
            manifest["sources"].append("area_probe.c")
            manifest["subscribe"].append({"event":"ev_tick","fn":"perl_area_probe","order":90})
        if args.command_transport:
            re=src.parents[2]
            if not (re/"sdk/octabam").is_dir():
                re=Path.home()/".codex/worktrees/perl-performance/modwerk"
            shutil.copyfile(re/"sdk/octabam/platform/dsp-dynload-transport/transfer.h",module/"transfer.h")
            shutil.copyfile(src/"sprint04/command_transport.c",module/"command_transport.c")
            shutil.copyfile(src/"sprint04/spectral_coeffs.h",module/"spectral_coeffs.h")
            manifest["sources"].append("command_transport.c")
            if args.fixed_binding:
                manifest.setdefault("cflags",[]).append("-DPERL_FIXED_BINDING")
                if args.native_vol: manifest["cflags"].append("-DPERL_VOL_BINDING")
            if args.native_vol:
                owner_source=args.base.parent/"source/resident_engines.c"
                if not owner_source.is_file():
                    raise ValueError("fixed binding requires the generated allocator source")
                owner=owner_source.read_text()
                if "n!=44 || !at || areas[c][0].count!=44" in owner:
                    manifest["cflags"].append("-DPERL_SPECTRAL_BINDING")
                elif "n!=24 || !at || areas[c][0].count!=24" not in owner:
                    raise ValueError("unknown PERL command record geometry")
            manifest["subscribe"].append({"event":"ev_tick","fn":"perl_transfer_tick","order":91})
        (module/"mod.json").write_text(json.dumps(manifest))
    package,ui=build.build(str(module),str(args.stock),work)
    if args.base.is_dir():
        base=build.build(str(args.base),str(args.stock),work)[1]
    else:
        sdk=src.parents[1] if (src.parents[1]/"firmware_builder").exists() else Path.home()/".codex/worktrees/perl-performance/modwerk/sdk"
        sys.path.insert(0,str(sdk))
        from firmware_builder import link,elemod
        raw=Path(work)/"stock.raw"
        parsed,device,release=formats.load(str(args.stock))
        raw.write_bytes(formats.main_image(parsed,device))
        hydrated=Path(work)/"hydrated.elemod"
        subprocess.run(["node",str(src/"fill_base.mjs"),str(sdk.parent),str(raw),str(args.base),str(hydrated)],check=True)
        base=elemod.load_any(str(hydrated))
        # The two freestanding libc helpers are local implementation details.
        # Internal relocations retain their symbols; only callbacks are public.
        doc=json.loads(Path(package).read_text())
        doc["exports"]=[e for e in doc["exports"] if e.startswith("perl_")]
        private_package=Path(work)/"private-ui.elemod"
        private_package.write_text(json.dumps(doc))
        ui=elemod.load_any(str(private_package))
    stock,device,release=formats.load(str(args.stock))
    original=formats.main_image(stock,device)
    assert hashlib.sha256(original).hexdigest()==release.main_sha256
    result=link.link([base,ui],original)
    if args.probe_map:
        names = ("modwerk_controller_registry", "modwerk_keybus_readers", "core:kb_wanted", "modwerk_controller_write_begin", "modwerk_controller_write_end", "perl:command_trace","perl:receipt","perl:lanes","perl:perl_releases", "dl_pool_base", "dl_pool_words", "dl_frames", "dl_accepted", "dl_errors", "mw_engines_area_claim", "mw_engines_area_free", "mw_engines_view")
        probe={k:result.map[k] for k in names if k in result.map}
        owner=args.base.parent/"perl-owner.json"
        if args.base.is_file() and owner.is_file():
            observed=json.loads(owner.read_text())
            for key,field in (("post_tap","last_track"),("receipt","receipt")):
                if all(field in observed[tag] for tag in "AB"):
                    probe[key]=[observed[tag][field] for tag in "AB"]
        proofs=args.base.parent/"proofs.json"
        if args.base.is_file() and proofs.is_file():
            loader=json.loads(proofs.read_text()).get("dspLoader") or {}
            if all("meter" in loader.get(tag,{}) for tag in "AB"):
                probe["meter"]=[int(loader[tag]["meter"],16) for tag in "AB"]
        args.probe_map.write_text(json.dumps(probe,indent=2))
    if args.base.is_file():
        linked=Path(work)/"linked.raw"
        layout=Path(work)/"layout.json"
        linked.write_bytes(result.image)
        layout.write_text(json.dumps(result.layout))
        subprocess.run(["node",str(src/"pack_run.mjs"),str(sdk.parent),str(linked),str(layout),str(args.main)],check=True)
    else:
        args.main.write_bytes(result.image)
    print("Emulator UI MAIN",hashlib.sha256(args.main.read_bytes()).hexdigest(),result.order)
