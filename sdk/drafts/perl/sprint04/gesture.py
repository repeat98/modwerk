"""Observe native panel releases and loader discovery on a private Flex card."""
import json
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import wave

emu, image, card, symbols, out = map(Path, sys.argv[1:6])
playing="--play" in sys.argv[6:]
out.mkdir(exist_ok=False, parents=True)
shutil.copyfile(card,out/"card.img")
symbols=json.loads(symbols.read_text())
args=[emu,"--image",image,"--card",out/"card.img","--mount","--set","PERL","--project","SIGNAL",
      "--mkii","--frame","--dsp","--interactive","--ms","3000","--max","4000000000","--rtc","off","--main-level","64"]
if "--cs1" in sys.argv:
    args.extend(["--cs1-in",sys.argv[sys.argv.index("--cs1")+1]])
with (out/"boot.log").open("w") as log, subprocess.Popen(args,stdin=subprocess.PIPE,stdout=subprocess.PIPE,
        stderr=log,text=True) as p:
    def reply(prefix):
        for line in p.stdout:
            if line.startswith(prefix): return line.strip()
            log.write(line)
            if line.startswith("err"): raise RuntimeError(line)
        raise RuntimeError(f"boot stopped: {p.wait()}")
    def send(s,prefix="ok"):
        p.stdin.write(s+"\n");p.stdin.flush()
        return reply(prefix)
    def advance(ms):
        assert "stop=time" in send(f"run {ms}")
    def key(code,down):
        send(f"key {32+code//8} {(1<<(code%8)) if down else 0}")
        advance(150)
    def press(code):
        key(code,True);key(code,False)
    def peek(addr,n):
        return bytes.fromhex(send(f"peek {addr} {n}","peek ")[5:])
    evidence={}
    def snapshot(label):
        if "--main-only" in sys.argv:
            evidence[label]=dict(sample=int.from_bytes(peek(0x46104cf8,4),"big"),
                    head=list(peek(0x800064e0,8)),fx=list(peek(0x80000ec4,16)))
            (out/"events.json").write_text(json.dumps(evidence,indent=2))
            return
        raw=peek(symbols.get("perl:perl_releases",symbols.get("perl:releases")),8*28)
        boxes=[]
        for i in range(8):
            seq=struct.unpack_from(">I",raw,i*28+24)[0]
            data=struct.unpack_from(">IIBBBB",raw,i*28+(seq%2)*12)
            boxes.append([seq,*data])
        evidence[label]=dict(boxes=boxes,fx=list(peek(0x80000ec4,16)),
            pool=list(struct.unpack(">II",peek(symbols["dl_pool_words"],8))),
            frames=int.from_bytes(peek(symbols["dl_frames"],4),"big"))
        evidence[label]["master_flag"]=peek(0x80000034,4).hex()
        if "modwerk_controller_registry" in symbols:
            base=symbols["modwerk_controller_registry"]
            evidence[label]["controllers"]=[[peek(base+180*i+64,4).hex(),peek(base+180*i+172,1)[0]] for i in range(6)]
            if "core:kb_wanted" in symbols:
                evidence[label]["keybus_wanted"]=peek(symbols["core:kb_wanted"],1)[0]
            evidence[label]["t5_fx2_setup"]=list(peek(0x80000810+4*72+0x38,6))
            evidence[label]["compressor_key_labels"]=peek(0x400d5a82+70,24).hex()
        if "meter" in symbols:
            evidence[label]["idle_meter"]=[[int(v,16) for v in send(f"dsp peek {c} P {addr} 5","dsp ").split()[1:]] for c,addr in enumerate(symbols["meter"])]
        if "perl:command_trace" in symbols:
            evidence[label]["command_trace"]=[struct.unpack(">7I",peek(symbols["perl:command_trace"]+i*28,28)) for i in range(8)]
        if "receipt" in symbols:
            evidence[label]["receipt"]=[[int(v,16) for v in send(f"dsp peek {c} P {addr} 4","dsp ").split()[1:]]
                for c,addr in enumerate(symbols["receipt"])]
        if "post_tap" in symbols:
            evidence[label]["post_tap"]=[int(send(f"dsp peek {c} P {addr} 1","dsp ").split()[1],16)
                for c,addr in enumerate(symbols["post_tap"])]
        if "jobs" in symbols:
            evidence[label]["loader"]={k:int.from_bytes(peek(symbols[k],4),"big")
                for k in ("phase","waiting","journal_generation","owned_lease","queued_token","cursor")}
            evidence[label]["jobs_raw"]=peek(symbols["jobs"],60).hex()
        if "dl_errors" in symbols:
            evidence[label]["errors"]=int.from_bytes(peek(symbols["dl_errors"],4),"big")
            evidence[label]["accepted"]=struct.unpack(">II",peek(symbols["dl_accepted"],8))
        if "perl:lanes" in symbols:
            core_data=[]
            for core in range(2):
                lane=struct.unpack(">33I",peek(symbols["perl:lanes"]+132*core,132))
                words=[]
                if lane[1]:
                    words=[int(v,16) for v in send(f"dsp peek {core} P 0x{lane[1]:x} 24","dsp ").split()[1:]]
                core_data.append(dict(phase=lane[0],address=lane[1],ack=lane[3:7],words=words))
            evidence[label]["cores"]=core_data
        if "perl:receipt" in symbols:
            evidence[label]["allocator"]=list(struct.unpack(">12I2i",peek(symbols["perl:receipt"],56)))
        (out/"events.json").write_text(json.dumps(evidence,indent=2))
    try:
        reply("ready ");advance(3000);press(0x31);advance(2000);press(0x32)
        press(0x23);advance(500);snapshot("ready")
        if playing:
            send("audio start main")
            press(0x28)
            advance(500)
            msg=send("audio read","audio ").split()
            raw=bytes.fromhex(msg[2])
            assert len(raw)==int(msg[1])*4 and any(raw)
            with wave.open(str(out/"control.wav"),"wb") as w:
                w.setparams((2,2,44100,0,"NONE","not compressed"))
                w.writeframes(raw)
            send("audio stop")
            snapshot("playing")
            if "--main-only" in sys.argv: sys.exit(0)
        if "--reverse" in sys.argv:
            press(0x12)
            send("knob 53 -1");advance(150)
            send("knob 53 9");advance(150)
            press(0x3d)
            for value in (1,1,-9):
                send(f"knob 53 {value}");advance(24)
            addr=symbols["receipt"][1]-44+22
            def history():
                raw=send(f"dsp peek 1 P {addr} 11","dsp ").split()[1:]
                return [int.from_bytes(peek(0x46104cf8,4),"big"),*[int(v,16) for v in raw]]
            key(0x3d,True)
            seq=[history()]
            send(f"key {32+0x3d//8} 0")
            for ms in [1]*30+[25]*48:
                advance(ms);seq.append(history())
            snapshot("reversed")
            s=evidence["reversed"]
            s["history"]=seq
            (out/"events.json").write_text(json.dumps(evidence,indent=2))
            assert s["receipt"][1][2]==2 and s["boxes"][2][2:]==[44100,2,1,0,0]
            assert 0x800000<seq[-1][9]<0x1000000 and seq[-1][8]==0x800000 and seq[-1][6]==0
            sys.exit(0)
        if "--supported-only" in sys.argv:
            press(0x12)
            def change_mode(delta):
                key(0x2d,True);press(0x23);key(0x2d,False)
                press(0x3d)
                send(f"knob 50 {delta}");advance(150)
                press(0x32);press(0x23)
            send("knob 53 -1");advance(150)
            change_mode(1);press(0x3d);snapshot("lp")
            assert evidence["lp"]["boxes"][2][0]==0
            change_mode(-1);press(0x3d);advance(500);snapshot("vol")
            assert evidence["vol"]["receipt"][1][2]==1
            sys.exit(0)
        if "--master" in sys.argv:
            assert int(evidence["playing"]["master_flag"][:2],16)!=0
            press(0x17)
            send("knob 53 -1");advance(150)
            press(0x3d);advance(500)
            snapshot("master")
            assert evidence["master"]["boxes"][7][0]==0
            assert evidence["master"]["receipt"]==[[0]*4,[0]*4]
            sys.exit(0)
        if "--eight" in sys.argv:
            for track in range(1,9):
                press(0x10+track-1)
                send("knob 53 -1");advance(150)
                press(0x3d)
            advance(500);snapshot("eight")
            s=evidence["eight"]
            assert s["receipt"]==[[1]*4,[1]*4] and s["fx"]==[0]*16
            remaining=[]
            for core,addr in enumerate(symbols["receipt"]):
                remaining.append([int(send(f"dsp peek {core} P {addr-44+11*i+5} 1","dsp ").split()[1],16) for i in range(4)])
            assert all(0<left<441000 for half in remaining for left in half),remaining
            s["remaining"]=remaining
            (out/"events.json").write_text(json.dumps(evidence,indent=2))
            sys.exit(0)
        if "--ramps" in sys.argv:
            def observe_ramp(track,label):
                core=int(track<5)
                addr=symbols["receipt"][core]-44+11*((track-1)%4)
                def state():
                    return [int(v,16) for v in send(f"dsp peek {core} P {addr} 11","dsp ").split()[1:]]
                if "--control" in sys.argv: advance(150)
                else: key(0x3d,True)
                send("audio start tracks")
                origin=int.from_bytes(peek(0x46104cf8,4),"big")
                receipt=[]
                send(f"key {32+0x3d//8} 0")
                with (out/(label+".s16le")).open("wb") as stream:
                    for tick in range(50):
                        advance(25 if tick<12 else 50)
                        msg=send("audio read","audio ").split()
                        if int(msg[1]):
                            samples=bytes.fromhex(msg[2])
                            assert len(samples)==48*int(msg[1])
                            stream.write(samples)
                        receipt.append([int.from_bytes(peek(0x46104cf8,4),"big"),state()])
                        if "perl:command_trace" in symbols:
                            cnow=evidence.setdefault(label+" wire",[])
                            lane=struct.unpack(">33I",peek(symbols["perl:lanes"]+132*core,132))
                            word=lane[1]+6*((track-1)%4)+5
                            commit=int(send(f"dsp peek {core} P {word} 1","dsp ").split()[1],16) if lane[1] else 0
                            cnow.append([receipt[-1][0],lane[0],commit,*struct.unpack(">7I",peek(symbols["perl:command_trace"]+(track-1)*28,28))])
                send("audio stop")
                snapshot(label)
                evidence[label]["origin"]=origin
                evidence[label]["samples"]=receipt
                (out/"events.json").write_text(json.dumps(evidence,indent=2))
            for track in ((3,) if "--key-test" in sys.argv else (3,5)):
                press(0x10+track-1)
                send("knob 53 -1");advance(150)
                send("knob 53 9");advance(150)
                observe_ramp(track,f"T{track} close")
            if "--key-test" in sys.argv: sys.exit(0)
            send("knob 53 1");advance(150)
            send("knob 53 1");advance(150)
            send("knob 53 -9");advance(150)
            observe_ramp(5,"T5 open")
            sys.exit(0)
        for track,delta in ((3,-1),(5,1)):
            press(0x10+track-1);send(f"knob 53 {delta}");advance(150)
            key(0x3d,True);snapshot(f"T{track} down")
            key(0x3d,False);snapshot(f"T{track} release")
            key(0x3d,True);send("knob 53 1");advance(150);key(0x3d,False)
            snapshot(f"T{track} push turn release")
        if "perl:lanes" in symbols:
            for i in range(8):
                advance(250)
                snapshot(f"drain {i+1}")
                if evidence[f"drain {i+1}"]["cores"][0]["ack"][0]:
                    break
        for track,opening in ((3,0),(5,1)):
            before=evidence[f"T{track} down"]["boxes"]
            after=evidence[f"T{track} release"]["boxes"]
            assert before[track-1][0]==0 and after[track-1][0]==1
            assert after[track-1][2:]==[441000,track-1,opening,0,0]
            assert all(a==b for i,(a,b) in enumerate(zip(before,after)) if i!=track-1)
            assert evidence[f"T{track} push turn release"]["boxes"]==after
    finally:
        if p.poll() is None: p.stdin.write("quit\n");p.stdin.flush();p.wait(timeout=20)
