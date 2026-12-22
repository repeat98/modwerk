# Machine on T5 of the current pattern: each second's longest render, longest frame. Run from q-fmcx. No save.
import json,os,re,sys
src=open('$SCRATCH/nosave.py').read()
out=os.path.expanduser('~/.cache/modwerk-local/ot/q-trials/sustain.jsonl'); pkg,tag=sys.argv[1],sys.argv[2]
sys.argv=['x',out,'alone',pkg]; head,tail=src.split("    if mode=='alone':",1); fin=tail[tail.index('finally:'):]
body='''    M.place(4,M.rows[0]); used.add(5); send('PLAY w2500'); send('cpu guard')
    for i in range(6):
        q=send('w1000 cpu guard stats'); r=re.search(r'T5 ([0-9.]+)',q); note(tag=%r,second=i,render=float(r.group(1)) if r else None,guard=' '.join(l.strip() for l in q.split('\\n') if 'longest' in l and 'guarded' not in l)[:260])
    send('STOP w1000')
''' % tag
exec(compile(head+body+fin,'sustain','exec'))
