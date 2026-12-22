# Trial of machines WITHOUT saving the Part: nosave.py OUT MODE PKG... ; MODE alone (each on T5, T1) or fill (T1-T8 round the set). Run from q-fmcx.
import importlib.util,json,re,signal,statistics as st,subprocess,sys,time
SH='/tmp/modwerk-share.sock'; out,mode,*pk=sys.argv[1:]
sp=importlib.util.spec_from_file_location('q','scripts/octatrack-qualify.py'); Q=importlib.util.module_from_spec(sp); sys.argv=['q']; sp.loader.exec_module(Q)
def send(s):
    assert 'savepart' not in s
    p=subprocess.run(['node','scripts/device.mjs','do',s,'--socket',SH],capture_output=True,text=True,timeout=120); r='\n'.join(l for l in p.stdout.split('\n') if not l.startswith('OCTATRACK 1.40C'))
    if p.returncode or 'error:' in p.stdout+p.stderr: raise RuntimeError(s[:90]+': '+(p.stdout+p.stderr).strip()[-300:])
    return r
Q.send=send
S=re.compile(r'stats cpu (\d+) T1-4 (\d+)/(\d+) T5-8 (\d+)/(\d+) passes ([\d.]+) ([\d.]+)')
def read(n=5):
    v=[tuple(map(float,m.groups())) for m in S.finditer(send('w2300 '+'w2050 stats '*n))]; med=lambda i:st.median(x[i] for x in v)
    return dict(cpu=max(x[0] for x in v)/10,t14=med(1)/10,t58=med(3)/10,cyc58=round((72520-med(5)*20)/16))
def health():
    h=json.loads(re.search(r'\{"health".*\}',send('health')).group(0))['health']; return h['stalls'],h['errors'],h['crash'],h['stall'],h['frames']
def alive(what):
    a=health(); send('w200'); b=health()
    if a[4]==b[4] or b[:4]!=H0[:4]: print('STOPPED',what,H0,b,flush=True); raise SystemExit('stall or crash: '+what)
def note(**k): print(json.dumps(k),flush=True); open(out,'a').write(json.dumps(k)+'\n')
pkgs=[Q.package(p) for p in pk]; H0=health(); start=[Q.part_copy(0),Q.part_copy(0,True)]; assert start[0]==start[1]
log=open(out+'.set.log','w'); t=subprocess.Popen(['node','scripts/device.mjs','test-set',','.join(pk),'--seconds','540','--socket',SH],stdout=log,stderr=subprocess.STDOUT)
MAXK=' '.join('enc%s+127'%k for k in 'ABCDEF'); ok=True; used=set()
try:
    for _ in range(160):
        if 'running\n' in open(log.name).read(): break
        if t.poll() is not None: sys.exit('did not start: '+open(log.name).read()[-600:])
        time.sleep(.5)
    M=Q.Machines(pkgs); print('machine list',[r['label'] for r in M.rows],'unknown',M.unknown,flush=True)
    send('PLAY w5000'); note(id='none',**read()); send('STOP w400'); alive('start')
    if mode in('alone','quick'):
        for m in M.rows:
            for track in ((5,) if mode=='quick' else (5,1)):
                try: M.place(track-1,m)
                except RuntimeError as e: note(id=m['label'],track=track,refused=str(e)[:160],why=send('loader stats')[-160:]); continue
                used.add(track); Q.renders(); send('PLAY w1500'); r=read(3 if mode=='quick' else 5); r['where']=' / '.join(l.strip() for l in send('dspmap').split('\n') if l.strip()[:1].isupper() and '@' in l)[:300]; note(id=m['label'],track=track,knobs='as picked',render=(Q.renders() or [0]*8)[track-1],**r)
                if mode!='quick': send('T%d w200 SRC w300 %s w200 FUNC+SRC w300 %s NO w200'%(track,MAXK,MAXK)); 
                if mode!='quick': send('w800'); r=read(); note(id=m['label'],track=track,knobs='maximum',render=(Q.renders() or [0]*8)[track-1],**r)
                send('STOP w1500'); alive('%s T%d'%(m['label'],track)); M.pick(track-1,start[0][0x22+track-1]); send('PLAY w3000 STOP w300')
    else:
        got=[]
        for tr in range(8):
            m=M.rows[tr%len(M.rows)]
            try: M.place(tr,m); used.add(tr+1); got.append(m['label'])
            except RuntimeError as e: got.append('refused '+m['label'])
            send('PLAY w4000 STOP w300')
        send('PLAY w1500'); note(fill=got,**read(8),renders=Q.renders()); send('STOP w3000'); alive('fill')
finally:
    try:
        send('STOP w300 NO w200')
        for tr in sorted(used): M.pick(tr-1,start[0][0x22+tr-1])
        if Q.part_copy(0)!=start[0]: send('NO w200 reload w400 NO w200')
        now=Q.part_copy(0); sv=Q.part_copy(0,True); note(partWorkingAsStart=now==start[0],savedUntouched=sv==start[1],differs=[i for i in range(6322) if now[i]!=start[0][i]][:40])
    except Exception as e: print('restore:',e)
    # done
    if t.poll() is None: t.send_signal(signal.SIGINT)
    t.wait(90); print(open(log.name).read()[-330:].replace('\n',' | '))
