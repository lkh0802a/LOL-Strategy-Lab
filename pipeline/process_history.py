"""Delayed target-specific evidence. No outcomes from current game enter features."""
from collections import deque
from datetime import date
from itertools import groupby
from math import isfinite
from temporal_draft import History
from competitive_backtest import ROLES

def keys(r,role):
    i=ROLES.index(role)
    out={"team":[],"player":[],"shared":[],"role":[],"patch":[],"familiarity":[],"matchup":[]}
    for side,sign in (("B",1),("R",-1)):
        c=r[side][i];p=r["players"].get((side,role))
        out["team"].append((("team",r["region"],r["blue" if side=="B" else "red"],role),sign))
        if p:
            out["player"].append((("player",p,role),sign))
            out["familiarity"].append((("familiarity",p,role,c),sign))
        out["shared"].append((("shared",c),sign))
        out["role"].append((("role",role,c),sign))
        out["patch"].append((("patch",r["day"][:4],r["patch"],role,c),sign))
    b,a=r["B"][i],r["R"][i];lo,hi=sorted((b,a))
    out["matchup"].append((("matchup",role,lo,hi),1 if b==lo else -1))
    return out

PRIORS={"team":10,"player":15,"shared":20,"role":20,"patch":25,"familiarity":30,"matchup":30}

def history(rows,metric,scales,half_life=180,delay=3,snapshot_day=None):
    """Train scales fixed outside; current-game target only used in delayed queue."""
    if delay<1:raise ValueError("Positive delay required")
    h=History(half_life);q=deque();out={}
    if snapshot_day is not None:rows=[r for r in rows if r['day']<snapshot_day]
    for day,group in groupby(sorted(rows,key=lambda r:(r["day"],r["id"])),key=lambda r:r["day"]):
        d=date.fromisoformat(day).toordinal()
        while q and q[0][0]+delay<=d:
            played,entries=q.popleft()
            for key,v in entries:h.add(key,played,v,1)
        pending=[]
        for r in group:
            for role in ROLES:
                groups=keys(r,role)
                f={k:sum(s*h.mean(key,d,PRIORS[k]) for key,s in a) for k,a in groups.items()}
                f["side"]=h.mean(("side",role),d,20)
                for k,a in groups.items():
                    f[k+"_support"]=sum(h.read(key,d)[1] for key,s in a)
                out[r["id"],role]=f
                value=r["targets"].get(role+"_"+metric)
                if value is None or not isfinite(value):continue
                z=value/scales[role]
                # Limit influence of extreme observations in history only, not evaluation.
                z=max(-4.,min(4.,z))
                baseline=f["side"]+.5*(f["team"]+f["player"])
                pending.append((("side",role),z))
                for family,entries in groups.items():
                    residual=z-f["side"] if family in ("team","player") else z-baseline
                    pending.extend((key,s*residual) for key,s in entries)
        q.append((d,pending))
    if snapshot_day is not None:
        d=date.fromisoformat(snapshot_day).toordinal()
        while q and q[0][0]+delay<=d:
            played,entries=q.popleft()
            for key,v in entries:h.add(key,played,v,1)
        return out,h
    return out

def self_test():
    r={"id":"a","day":"2026-01-01","patch":"16.01","region":"L","blue":"A","red":"B","B":list("ABCDE"),"R":list("FGHIJ"),"players":{},"targets":{"top_gold15":100}}
    s={**r,"id":"b"}
    t={**r,"id":"c","day":"2026-01-04"}
    a=history([r,s,t],"gold15",dict.fromkeys(ROLES,100))
    b=history([{**r,"targets":{"top_gold15":-100}},s,t],"gold15",dict.fromkeys(ROLES,100))
    assert a["a","top"]==b["a","top"]==a["b","top"]
    assert a["c","top"]!=b["c","top"]
    assert a["c","mid"]["role_support"]==0
    _,h=history([r,s,t],"gold15",dict.fromkeys(ROLES,100),snapshot_day="2026-01-04")
    assert abs(h.read(("role","top","A"),date.fromisoformat("2026-01-04").toordinal())[1]-2*2**(-3/180))<1e-9
    _,h=history([r,s,t],"gold15",dict.fromkeys(ROLES,100),snapshot_day="2026-01-03")
    assert not h.data
    print("PROCESS_HISTORY_TEST passed")
if __name__=="__main__":self_test()
