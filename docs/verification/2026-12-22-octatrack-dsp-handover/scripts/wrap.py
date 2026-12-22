# Load base-bound packages before the 16-bit packet number wraps, wrap it, remove them. Run from q-fmcx: wrap.py SEQ_ADDR PKG,PKG
import subprocess,re,sys,time,signal
SH='/tmp/modwerk-share.sock'; A=int(sys.argv[1],16); T0=time.time()
def send(q,t=100):
    r=subprocess.run(['node','scripts/device.mjs','do',q,'--socket',SH],capture_output=True,text=True,timeout=t); return r.stdout+r.stderr
def seq():
    h=re.findall(r'^([0-9a-f]{8})$',send('mem:0x%x:4'%A),re.M)[-1]; return int(h[:4],16),int(h[4:],16)
def say(*a): print('%5.1f'%(time.time()-T0),*a,flush=True)
def storm(want,limit=14):
    for _ in range(limit):
        s=seq()
        if want(s): return s
        send('storm1 w2500 storm0 w200')
    return seq()
say('packet numbers',[hex(x) for x in seq()])
hi=lambda s: max(s)>=0xd800
s=storm(hi); say('before load',[hex(x) for x in s])
p=subprocess.Popen(['node','scripts/device.mjs','test-set',sys.argv[2],'--seconds','300','--socket',SH],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,start_new_session=True)
for _ in range(60):
    if 'active: yes' in send('w300 inventory') or len(re.findall('"handle"',send('inventory')))>=len(sys.argv[2].split(',')): break
    time.sleep(1)
i=seq(); say('loaded',re.findall(r'"name":"([^"]+)"',send('inventory')),[hex(x) for x in i])
core=0 if i[0]>i[1] else 1
s=storm(lambda s:s[core]<i[core]-0x4000 or s[core]<0x3000); say('after wrap',[hex(x) for x in s],'core',core)
say(send('health').strip()[-260:])
p.send_signal(signal.SIGINT)
try: out=p.communicate(timeout=60)[0]
except subprocess.TimeoutExpired: out='STILL RUNNING'; 
say('exit',p.returncode,' | '.join(out.strip().split('\n')[-7:])[-900:])
say('left',send('inventory saved').strip().split('\n')[-2:], [hex(x) for x in seq()])
