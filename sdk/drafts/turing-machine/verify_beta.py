#!/usr/bin/env python3
"""Private emulator check of beta runtime admission, generator UI and notes.

Uses the real USB wire and engine task on a private emulator bench.
No physical instrument is contacted. The musician paths use paused reads only.
An explicitly requested borrowed-call control reproduces the old fixture artifact.
"""
import argparse
import importlib.util
import json
import hashlib
from pathlib import Path
import os
import select
import subprocess
import struct
from emulator_test import module_symbols, ROOT

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('turing_arpgen_gate', HERE / 'verify_arpgen.py')
a = importlib.util.module_from_spec(spec)
spec.loader.exec_module(a)
v = a.v

# loader.h: struct runtime_module { uint32_t id, size; uintptr_t hook[RUNTIME_HOOKS];
#   const struct runtime_site *site; uint32_t sites; ... } with RUNTIME_HOOKS =
# RUNTIME_EVENTS (4: tick/draw/key/enc) + RUNTIME_SITE_EVENTS (events.json's events).
# Derive the offsets so the gate follows the base's event registry (0.8.5: 62 -> 272,
# 0.8.6: 87 -> 372) instead of hardcoding one release's layout.
OCTATRACK_EVENTS = ROOT / 'sdk' / 'machines' / 'octatrack' / 'events.json'
RUNTIME_EVENTS = 4
RUNTIME_MODULES = 128  # elekloader/build_core.py's Octatrack size


def site_offsets(events_path=OCTATRACK_EVENTS):
    hooks = RUNTIME_EVENTS + len(json.loads(Path(events_path).read_text())['events'])
    site_off = 8 + 4 * hooks
    return site_off, site_off + 4


SITE_OFF, SITES_OFF = site_offsets()


def run(args, trial_only=False):
    symbols = json.loads((args.base / 'symbols.json').read_text())
    v.ROOT, v.EMU = args.native.resolve(), args.emulator.resolve()
    v.elf_symbol = lambda name: symbols[name]
    args.output.mkdir()
    socket = args.output / 'a' / 'b.sock'
    extra = ('--max','400000000000','--usb-host',str(socket))
    if args.tree:
        home = next(args.tree.rglob('project.work')).parent
        extra += ('--mount','--set',home.parent.name,'--project',home.name)
    port = v.Port(args.base / 'MAIN.raw', args.output / 'a', writable=True,
                  tree=args.tree, card_megabytes=128 if args.tree else 32, extra=extra)
    wire = None
    def word(at):
        return int.from_bytes(port.peek(at,4),'big')

    def canonical(at):
        return at-0x08000000 if 0x48000400 <= at < 0x4ff00000 else at

    def live_records():
        return [at for i in range(RUNTIME_MODULES) if (at:=word(symbols['live']+4*i))]

    def live_turing():
        rows=live_records()
        assert len(rows)==1
        rec=rows[0]
        assert port.peek(rec,4)==package[28:32]
        # Compare the base's immutable owner ledger and all nine live site
        # bytes through paused reads, not borrowed main-stack function calls.
        count=word(symbols['owners'])
        identities=[port.peek(symbols['owner_identity']+88*i,88) for i in range(count)]
        own=[row for row in identities if canonical(int.from_bytes(row[8:12],'big'))==canonical(rec)]
        assert len(own)==1 and own[0][24:56]==hashlib.sha256(package).digest()
        sites,n=word(rec+SITE_OFF),word(rec+SITES_OFF)
        assert n==9
        for i in range(n):
            site=port.peek(sites+74*i,74)
            address,length=int.from_bytes(site[:4],'big'),int.from_bytes(site[4:8],'big')
            assert not site[72], 'Turing unexpectedly has a resting site'
            assert port.peek(address,length)==site[40:40+length], 'live site does not hold its patch'
        return rec

    def main_refs(label,rec):
        lo,hi=canonical(rec),canonical(rec)+word(rec+4)
        base=0x46c7ae90  # main's saved d0-d7/a0-a7 (runtime.c task table)
        regs={hex(base+i):hex(val) for i in range(0,64,4)
              if lo<=canonical(val:=word(base+i))<hi}
        print(label,'main saved owner references',regs,flush=True)
        return regs

    def reply():
        assert select.select([wire.stdout],[],[],180)[0], 'emulator wire timed out'
        line = wire.stdout.readline()
        assert line, 'emulator wire helper exited'
        return json.loads(line)

    def transaction(verb):
        port.cmd('pace on')
        try:
            wire.stdin.write(verb+'\n');wire.stdin.flush()
            result=reply()
            phases = ('normal','recovery','trial','pending') if verb == 'trial-rollback' else (
                ('trial',) if verb in ('trial-start','trial-poll') else ('normal',))
            assert result['verb']==verb and result['phase'] in phases, result
            print('USB engine transaction',verb,result,flush=True)
            return result
        finally:
            port.cmd('pace off')

    def reason():
        # Read the loader's own words directly while the emulator is paused.
        # In particular restore_context need not set a new refusal code.
        values = {name: int.from_bytes(port.peek(symbols[name],4),'big')
                  for name in ('refusal','refused_check')}
        print('Loader reason', values, flush=True)
        return values

    def traced(verb):
        names=('switch_locked.part.0','publish_context','restore_context','modwerk_machine_paused',
               'modwerk_machine_metadata_admit','modwerk_machine_dsp_admit','machine_ui_lifetime')
        watched = {symbols[name]:name for name in names if name in symbols}
        if args.trace_pcs and args.trace_pcs.exists():
            watched.update({int(line,16):line for line in args.trace_pcs.read_text().splitlines() if line.strip()})
        port.cmd('watch '+','.join(hex(at) for at in watched));port.cmd('hits',b'hits')
        try:
            outcome = transaction(verb)
        finally:
            records=[h.split(':') for h in port.cmd('hits',b'hits').split()[2:]]
            port.cmd('watch off')
            trace = args.output/(verb+'-trace.txt')
            with trace.open('a') as f:
                for at,name in watched.items():
                    hits=[h for h in records if int(h[1],16)==at]
                    print(f'{verb}: {name}: {len(hits)} hits',flush=True)
                    f.write(f'{name}: {len(hits)} hits\n')
                    for h in hits[:24]:f.write(':'.join(h)+'\n')
        outcome['loader'] = reason()
        return outcome

    def kept_slots():
        return {name:data for name,data in port.card_files().items()
                if name.upper().split('/')[-1] in ('MODWERK0.SET','MODWERK1.SET')}

    def newest_slot():
        # Check the actual card writer's newest file, not merely live inventory.
        slots=[]
        for data in kept_slots().values():
            magic,version,generation,count,used=struct.unpack_from('>5I',data)
            assert magic==0x4d575354 and version in (1,2) and 84<=used<=len(data)
            assert data[20:52]==bytes.fromhex(identity)
            assert hashlib.sha256(data[84:used]).digest()==data[52:84]
            slots.append((generation,count))
        return max(slots,default=(0,0))

    package = args.package.read_bytes()
    identity = json.loads((ROOT/'sdk/machines/octatrack/base-binding.json').read_text())['identity']

    def connect():
        port.cmd('pace on')
        try:
            return subprocess.Popen(['node',str(HERE/'beta_wire.mjs'),str(socket),str(args.package),identity],
                        cwd=ROOT,env={**os.environ,'MODWERK_UNIT':'emulator'},stdin=subprocess.PIPE,
                        stdout=subprocess.PIPE,text=True,bufsize=1)
        except BaseException:
            port.cmd('pace off')
            raise

    def stop_wire():
        if wire:
            wire.stdin.close()
            try: wire.wait(timeout=15)
            except subprocess.TimeoutExpired:
                wire.terminate();wire.wait(timeout=15)

    try:
        port.run(5000)
        if args.tree:
            v.mounted_startup(port)
        else:
            port.press('NO')
            v.new_project(port)
        if args.trace_pcs:
            # Private base bytes for diagnosis only; never checked in.
            start=symbols['switch_locked.part.0']
            (args.output/'switch.raw').write_bytes(port.peek(start,0x1000))
        baseline_slots = kept_slots()
        wire = connect()
        try:
            assert reply()['ready']
        finally:
            port.cmd('pace off')
        transaction('trial-start' if trial_only else 'install')
        v.check('Real USB RAM trial started' if trial_only else 'Real USB first install accepted',True)
        record=live_turing()
        v.check('One exact active owner and nine intact sites',True)
        main_refs('Before panel use',record)
        # The package is separately linked, so its labels are not in the base
        # symbol map. Resolve the exact installed module as the full gate does.
        offsets = module_symbols(package)
        descriptor = int.from_bytes(port.peek(record+8+4*31,4),'big')
        origin = descriptor - offsets['tm_generator']
        symbols.update({name: origin+offset for name,offset in offsets.items()})
        v.SETTINGS,v.TEST_SEED,v.RANDOM,v.CELLS = (symbols[name] for name in
                ('tm_settings','tm_test_seed','tm_random_states','tm_cells'))
        port.run(500)
        assert int.from_bytes(port.peek(symbols['tm_ready_events'],4),'big') >= 1
        # The emulator normally advances only on panel commands, so refresh
        # the same USB DIAG heartbeat as the CLI every few simulated seconds.
        original_run = port.run
        simulated = 0
        if trial_only:
            def trial_run(ms):
                nonlocal simulated
                original_run(ms)
                simulated += ms
                if simulated >= 3000:
                    transaction('trial-poll')
                    simulated = 0
            port.run = trial_run
        v.dismiss_windows(port)
        v.midi_mode(port)
        port.press('T1')
        a.open_turing(port)
        v.set_page(port,True,127,16,64,127)
        part = a.current_part(port)
        v.check('Beta registry selects TURING and stores S2 settings',
                port.peek(part+0x1822,2) == a.generator_signature(port) and port.peek(part+0x1832,4) == bytes((63,208,0,63)))
        port.enc('B', -63)  # LOCK 64
        port.key('FUNC', True, 60)
        v.drawn(port, lambda: port.enc('B', 1))
        v.check('Stock host yields held FUNC and leaves LOCK unchanged',
                port.peek(part+0x1832,1) == bytes((0,)) and word(symbols['mg_active'])==0)
        main_refs('Held FUNC before borrowed control',record)
        if args.borrowed_control:
            assert a.call(port,'mg_page',0x1234)==0x1234
            # The deliberate control reproduces the old problematic
            # instrumentation, not part of the musician-wire path.
            print('Deliberate borrowed mg_page control',flush=True)
        port.key('FUNC', False, 60)
        port.enc('B',63)
        channel = port.peek(0x46c76de0,1)[0]
        if not 1 <= channel <= 16:
            port.press('FUNC','SRC')
            port.enc('A',4)
            port.press('YES')
            port.press('NO')
            port.press('AMP')
            channel = port.peek(0x46c76de0,1)[0]
        assert 1 <= channel <= 16, f'invalid T1 channel {channel}'
        port.press('FUNC','AMP')
        port.enc('A',1)
        port.enc('B',2)
        port.press('NO')
        v.watch_midi_out(port)
        events = v.play_timed(port,4300)
        notes = v.onsets(events,channel-1)
        v.check('Beta note-key event applies own D major', len(notes)>=32
                and all((n-2)%12 in (0,2,4,5,7,9,11) for _,n,_ in notes),
                f'channel {channel}; {len(notes)} notes: {notes[:8]}')
        saved = port.peek(part+0x1832,16)
        refs=main_refs('After playback before retirement',record)
        if args.borrowed_control:
            v.check('Borrowed observer retains the exact generator descriptor in main saved registers',
                    refs.get('0x46c7aeb4') in (hex(descriptor),hex(canonical(descriptor))),str(refs))
        else:
            v.check('Musician route leaves no borrowed main owner references',not refs,str(refs))
        if trial_only:
            if args.trial_close:
                port.press('SRC');port.press('MIDI');v.dismiss_windows(port);port.run(1000)
                assert word(symbols['mg_active'])==0
            # Leave the used generator page open: this is the stronger case
            # at expiry/Ctrl-C after a musician has stopped playback.
            port.run = original_run
            outcome = traced('trial-rollback')
            print('Trial after-use rollback outcome',outcome,flush=True)
            if args.borrowed_control:
                v.check('Borrowed-control rollback is refused in recovery (no loader reason set)',
                        outcome['refused'] and outcome['phase']=='recovery' and not outcome['activeKnown']
                        and outcome['result']=='needs-recovery' and outcome['loader']=={'refusal':0,'refused_check':0})
                v.check('Refused trial rollback leaves intact module and Part',
                        live_turing()==record and port.peek(part+0x1832,16)==saved)
            else:
                v.check('After-use trial rollback succeeds, no refusal, exact original set',
                        not outcome['refused'] and not outcome['attempts']
                        and outcome['phase']=='normal' and outcome['after']==[]
                        and outcome['loader']=={'refusal':0,'refused_check':0} and not live_records())
            v.check('RAM-only trial leaves Kept card slots unchanged', kept_slots()==baseline_slots)
            # Reboot the actual scratch card; even a refused Undo must never
            # leave a kept Turing. Verify the card's natural restore, not a
            # backend cleanup call or freshly constructed blank card.
            stop_wire();wire=None
            port.quit()
            import emu_card
            tree=args.output/'trial-card'
            emu_card.extract_image(port.card.read_bytes(),str(tree))
            home=next(tree.rglob('project.work')).parent
            (home.parent/'AUDIO').mkdir(exist_ok=True)
            port=v.Port(args.base/'MAIN.raw',args.output/'reboot',writable=True,tree=tree,card_megabytes=128,
                        extra=('--max','400000000000','--mount','--set',home.parent.name,'--project',home.name))
            port.run(5000)
            v.check('Trial cold reboot restores original empty module set',
                    not live_records() and kept_slots()==baseline_slots)
            if v.failures: raise SystemExit('FAIL: beta trial checks')
            print('PASS: beta RAM trial use/rollback/card reboot checks')
            return
        port.press('SRC')  # close the generator page before replacing its owner
        port.press('MIDI')  # return to the stock audio page, leaving the Part choice intact
        v.dismiss_windows(port)
        port.run(1000)
        assert word(symbols['mg_active'])==0, 'generator UI layer still active'
        main_refs('Closed page before retirement',record)
        # Save the Part by the stock panel before exercising the safe refusal
        # or successful Undo of a module whose page has been used.
        v.project_menu(port,1);port.press('YES');v.settle_card(port,at_least_ms=8000);port.press('NO')
        import emu_card
        tree=args.output/'saved'
        emu_card.extract_image(port.card.read_bytes(),str(tree))
        assert any(f.name.upper() in ('MODWERK0.SET','MODWERK1.SET') for f in tree.iterdir())
        used = traced('replace-used')
        print('Kept after-use replacement outcome',used,flush=True)
        v.check('After-use replacement and Undo succeed without refusal',
                not used['refused'] and not used['attempts'] and used['loader']=={'refusal':0,'refused_check':0})
        v.check('After-use replacement preserves exact owner and Part settings',
                live_turing()==record and port.peek(part+0x1832,16)==saved)
        # Exercise the generator again before removing it through the site's
        # whole-set route, not merely the single-package removal verb.
        v.midi_mode(port);port.press('T1');a.open_turing(port)
        v.check('Second use of the Kept generator produces MIDI',len(v.onsets(v.play_timed(port,4300),channel-1))>=32)
        port.press('SRC');port.press('MIDI');v.dismiss_windows(port);port.run(1000)
        assert word(symbols['mg_active'])==0
        v.check('Second use also has no borrowed main owner references',
                not main_refs('Before whole-set removal',record))
        original_generation,original_count=newest_slot()
        assert original_count==1
        removed = traced('remove-used')
        print('Kept after-use Sync removal outcome',removed,flush=True)
        v.check('Kept after-use Sync removal succeeds without refusal',
                not removed['refused'] and not removed['attempts'] and removed['loader']=={'refusal':0,'refused_check':0})
        v.check('Kept after-use Sync removal leaves no module and preserves Part settings',
                not live_records() and port.peek(part+0x1822,2)==a.generator_signature(port)
                and port.peek(part+0x1832,16)==saved)
        final_generation,final_count=newest_slot()
        v.check('Sync removal writes a newer intact empty Kept set to the card',
                final_generation>original_generation and final_count==0)
        # The saved snapshot was captured after the real Keep and panel SAVE,
        # before removal; use that independent copy for the old fresh boot gate.
        stop_wire();wire=None
        port.quit()
        home=next(tree.rglob('project.work')).parent
        (home.parent/'AUDIO').mkdir(exist_ok=True)
        socket=args.output/'b'/'b.sock'
        extra=('--max','400000000000','--usb-host',str(socket),'--mount','--set',home.parent.name,'--project',home.name)
        port=v.Port(args.base/'MAIN.raw',args.output/'b',writable=True,tree=tree,card_megabytes=128,extra=extra)
        port.run(5000)
        v.check('Fresh boot naturally restores one intact module',
                bool(live_turing()))
        part=a.current_part(port)
        v.check('Fresh boot retains the exact saved Part settings',
                port.peek(part+0x1822,2)==a.generator_signature(port) and port.peek(part+0x1832,16)==saved)
        wire=connect()
        try:
            assert reply()['ready']
        finally:
            port.cmd('pace off')
        # Real engine task (TCB 0x460ddde4) has a 16 KiB stack. Include the compiler-split prepare body,
        # UI scan and deep site read; these are sampled entry SPs, not a watermark.
        names=('prepare_context','prepare_context.part.0','machine_ui_lifetime','ui_read_after',
               'modwerk_runtime_site_view','modwerk_machine_dsp_admit','modwerk_machine_unlock')
        watched={symbols[name]:name for name in names if name in symbols}
        port.cmd('watch '+','.join(hex(x) for x in watched));port.cmd('hits',b'hits')
        try:
            transaction('replace')
        finally:
            records=[h.split(':') for h in port.cmd('hits',b'hits').split()[2:]]
            port.cmd('watch off')
            engine_lo,engine_hi=0x460d9de4,0x460ddde4
            for addr,name in watched.items():
                entries=[int(h[6],16) for h in records if int(h[1],16)==addr]
                if entries: print(name,'hits',len(entries),'minimum entry SP',hex(min(entries)),flush=True)
            stack=[int(h[6],16) for h in records if engine_lo<=int(h[6],16)<engine_hi]
            prepare=[h for h in records if watched.get(int(h[1],16),'').startswith('prepare_context')]
            assert prepare and all(engine_lo<=int(h[6],16)<engine_hi for h in prepare), 'prepare did not run on engine stack'
            assert stack
            print(f'Engine stack: minimum watched entry SP {min(stack):#x}; sampled headroom {min(stack)-engine_lo} bytes (not an exhaustive watermark)')
        v.check('Real USB Undo keeps one intact module and Part settings',
                bool(live_turing()) and port.peek(part+0x1832,16) == saved)
        transaction('remove')
        port.run(500)
        v.check('Real USB removal leaves no active module; Part choice/settings retained',
                not live_records() and port.peek(part+0x1822,2) == a.generator_signature(port)
                and port.peek(part+0x1832,16) == saved)
    finally:
        stop_wire()
        if port.p.poll() is None:
            port.p.terminate();port.p.wait(timeout=60)
    if v.failures:
        raise SystemExit('FAIL: beta emulator checks')
    print('PASS: beta runtime USB engine checks; physical hardware not tested')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('base','package','emulator','native','output'):
        parser.add_argument('--'+name,required=True,type=Path)
    parser.add_argument('--tree',type=Path)
    parser.add_argument('--case',choices=('both','trial','kept'),default='both')
    parser.add_argument('--borrowed-control',action='store_true',help='Deliberately reproduce historical borrowed mg_page observer')
    parser.add_argument('--trial-close',action='store_true',help='Leave the MIDI page before Undo')
    parser.add_argument('--trace-pcs',type=Path,help='Optional private PC-list for diagnosis')
    args = parser.parse_args()
    for name in ('base','package','emulator','native','output'):
        setattr(args,name,getattr(args,name).resolve())
    if args.borrowed_control and args.case != 'trial':
        parser.error('--borrowed-control is only for a separate --case trial')
    if args.case == 'both':
        import copy
        args.output.mkdir()
        for case in ('trial','kept'):
            child=copy.copy(args);child.output=args.output/case
            run(child,trial_only=case=='trial')
    else:
        run(args,trial_only=args.case=='trial')
