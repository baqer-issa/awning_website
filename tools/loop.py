"""Master-only task board. The Codex session launches workers and reviews evidence."""
from pathlib import Path
import argparse, json, datetime, os

ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / "docs/orchestration.json"
# Explicit prerequisites only. Decisions within a role are serialized.
PLAN = """
A01 master -
A02 platform A01
A04 data A01
B01 inventory A01
C01 orders A01
B03 frontend A01
A03 platform A02 B01 C01 B03
B02 inventory B01
C02 orders C01 A04
B04 frontend B03 B01 A03 A04
C03 orders C02 B02
D01 frontend B04
C04 orders C03
D02 frontend D01
C05 orders C04
D03 frontend D02 C02
D04 frontend D03 C04
D05 frontend D04 C05
B05 frontend B03
E01 qa A03 A04 B02 C05
E02 qa E01 D05 B05
E03 qa E02
E04 docs E03
E05 docs E04
"""
TASKS = {i:(owner,set(req)-{'-'}) for i,owner,*req in map(str.split,PLAN.strip().splitlines())}
EXCLUSIVE={'A01','E02','E03','E04','E05'}
ACTIVE={'running','review'}
def initial():
    return {k:dict(status='pending',failures=0,history=[]) for k in TASKS}

def ready(s,limit=5):
    busy=[k for k in s if s[k]['status'] in ACTIVE]
    if EXCLUSIVE.intersection(busy): return []
    roles={TASKS[k][0] for k in busy}
    done={k for k in s if s[k]['status']=='verified'}
    out=[]
    for k,(role,needs) in TASKS.items():
        if len(busy)+len(out)>=limit: break
        if s[k]['status']!='pending' or role in roles or not needs<=done: continue
        if k in EXCLUSIVE:
            if not busy and not out: return [k]
            continue
        roles.add(role)
        out.append(k)
    return out

def change(s,action,k,note):
    if not note.strip(): raise ValueError("Supply an assignment, evidence path or reason")
    t=s[k]
    old=t['status']
    rules={'start':({'pending'},'running'),'submit':({'running'},'review'),
           'accept':({'review'},'verified'),'fail':(ACTIVE,'pending'),
           'block':({'pending',*ACTIVE},'blocked'),'resume':({'blocked'},'pending'),
           'reopen':({'verified'},'pending')}
    valid,new=rules[action]
    if old not in valid: raise ValueError(f"{action} invalid for {old}")
    if action=='start' and k not in ready(s): raise ValueError('Not in next eligible batch')
    if action=='fail':
        t['failures']+=1
        if t['failures']>=3: new='blocked'
    if action=='resume': t['failures']=0
    affected={k}
    if action=='reopen':
        if any(x['status'] in ACTIVE for x in s.values()): raise ValueError('Drain active assignments before reopening')
        while True:
            more={i for i,(_,req) in TASKS.items() if req & affected}-affected
            if not more: break
            affected.update(more)
    for i in affected:
        row=s[i]
        if i!=k and row['status']!='verified': continue
        row['status']=new
        row['history'].append(dict(time=datetime.datetime.now(datetime.timezone.utc).isoformat(),
            action=action,source=k,note=note,status=new))

def main():
    p=argparse.ArgumentParser()
    p.add_argument('action',nargs='?',default='status',choices='status start submit accept fail block resume reopen'.split())
    p.add_argument('id',nargs='?',choices=TASKS)
    p.add_argument('note',nargs='?')
    a=p.parse_args()
    s=json.loads(STATE.read_text()) if STATE.exists() else initial()
    if set(s)!=set(TASKS): p.error('State and task list differ. Reconcile before proceeding.')
    if a.action!='status':
        if not a.id or not a.note: p.error('Expected ID and quoted note')
        try: change(s,a.action,a.id,a.note)
        except ValueError as e: p.error(str(e))
        STATE.parent.mkdir(parents=True,exist_ok=True)
        tmp=STATE.with_suffix('.tmp')
        tmp.write_text(json.dumps(s,indent=2)+'\n')
        os.replace(tmp,STATE)
    for status in ['running','review','blocked','verified','pending']:
        print(status, ' '.join(k for k in TASKS if s[k]['status']==status) or '-')
    print('Dispatch:', ', '.join(k+' '+TASKS[k][0] for k in ready(s)) or 'none')
    if all(v['status']=='verified' for v in s.values()): print('All feature checks recorded. Review human submission items separately.')
if __name__=='__main__': main()
