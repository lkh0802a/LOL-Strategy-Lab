"""Simulated pick prefixes, not observed draft order. No hidden champion features."""
import itertools
import math
import hashlib
from competitive_backtest import ROLES
from temporal_draft import History

PICK_COUNTS=((0,0),(1,0),(1,1),(1,2),(2,2),(3,2),(3,3),(3,4),(4,4),(5,4),(5,5))
def role_marginals(picks,hist,day,known=None):
    if len(picks)>5 or len(set(picks))!=len(picks):raise ValueError("Invalid picks")
    if known is not None:
        if set(known)!=set(picks) or len(set(known.values()))!=len(picks) or not set(known.values())<=set(ROLES):raise ValueError("Invalid known roles")
        return {c:{role:float(role==known[c]) for role in ROLES} for c in picks}
    if not picks:return {}
    weights={c:{role:hist.read(("champ",role,c),day)[1]+.5 for role in ROLES} for c in picks}
    totals={c:dict.fromkeys(ROLES,0.) for c in picks};denom=0.
    for roles in itertools.permutations(ROLES,len(picks)):
        w=math.prod(weights[c][role] for c,role in zip(picks,roles))
        denom+=w
        for c,role in zip(picks,roles):totals[c][role]+=w
    return {c:{role:v/denom for role,v in a.items()} for c,a in totals.items()}

def features(r,picks,hist,day,context,known=None):
    """Both sides' locked champions only. Roster-by-role treated as known input."""
    f={**context,"champ":0.,"patch":0.,"familiarity":0.,"matchup":0.}
    marg={side:role_marginals(picks[side],hist,day,None if known is None else known[side]) for side in ("B","R")}
    for side,sign in (("B",1),("R",-1)):
        for c,dist in marg[side].items():
            for role,w in dist.items():
                if not w:continue
                f["champ"]+=sign*w*hist.mean(("champ",role,c),day,20)/5
                f["patch"]+=sign*w*hist.mean(("patch",r["day"][:4],r["patch"],role,c),day,20)/5
                pid=r["players"].get((side,role))
                if pid:f["familiarity"]+=sign*w*hist.mean(("familiarity",pid,role,c),day,30)/5
    for b,bd in marg["B"].items():
        for a,ad in marg["R"].items():
            lo,hi=sorted((b,a))
            for role in ROLES:
                f["matchup"]+=bd[role]*ad[role]*(1 if b==lo else -1)*hist.mean(("matchup",role,lo,hi),day,30)/5
    return f

def prefixes(r,seed):
    def order(side):
        return sorted(range(5),key=lambda i:hashlib.sha256(f"{seed}|{r['id']}|{side}|{i}".encode()).digest())
    indices={s:order(s) for s in ("B","R")}
    for b,a in PICK_COUNTS:
        known={s:{r[s][i]:ROLES[i] for i in indices[s][:n]} for s,n in (("B",b),("R",a))}
        yield {s:tuple(known[s]) for s in ("B","R")},known

def self_test():
    h=History(180);d=1
    h.add(("champ","top","A"),d,.8,10)
    m=role_marginals(["A","B"],h,d)
    assert all(abs(sum(v.values())-1)<1e-9 for v in m.values())
    assert all(sum(v[role] for v in m.values())<=1+1e-9 for role in ROLES)
    assert m["A"]["top"]>m["A"]["mid"]
    r={"day":"2026-01-01","patch":"16.01","players":{},"B":list("ABCDE"),"R":list("FGHIJ")}
    p={"B":["A"],"R":[]};c={"side":0.,"team":0.,"player":0.}
    before=features(r,p,h,d,c)
    assert before==features({**r,"B":list("AXYZQ"),"R":list("KLMNO")},p,h,d,c)
    assert before["matchup"]==0
    assert features(r,{"B":[],"R":[]},h,d,c)["champ"]==0
    print("TEMPORAL_PARTIAL_TEST passed")
if __name__=="__main__":self_test()
