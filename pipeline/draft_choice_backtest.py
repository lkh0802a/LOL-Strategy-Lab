"""Observed choice prediction, NOT a recommendation or a legal patch catalog.
First games only to avoid unverified Fearless carryover restrictions."""
import collections as co
from datetime import date
from itertools import groupby
import json
import math
import pathlib
import numpy as np
from ordered_draft_audit import run as load

TIERS={"top","development","regional_lower","academy_mixed","amateur","amateur_mixed","collegiate","open_qualifier"}
MODES=("uniform","slot","tier","team","prefix")
ALPHA=(5.,20.,80.)
HALF=180.

class Counts:
    def __init__(self,n,half_life=HALF):
        if half_life<=0:raise ValueError('Positive half life required')
        self.n=n;self.d={};self.h=half_life
    def get(self,k,day):
        if k not in self.d:return np.zeros(self.n)
        a,t=self.d[k]
        if day<t:raise ValueError("History read before update")
        return a*2**(-(day-t)/self.h)
    def add(self,k,day,i):
        a=self.get(k,day);a[i]+=1;self.d[k]=(a,day)

def blend(base,counts,alpha):
    return (counts+alpha*base)/(counts.sum()+alpha)

def normalize(p,legal):
    p=p*legal
    s=p.sum()
    if not s>0:raise ValueError("Empty candidate support")
    return p/s

def action_keys(r,i,side,kind,own,opp):
    team=r["blue" if side=="B" else "red"]
    return [("slot",i,side),("tier",r["tier"],i,side),("team",team,i,side),
            ("own_last",i,side,own[-1] if own else "-"),
            ("opp_last",i,side,opp[-1] if opp else "-")]

def metrics():
    return {"n":0,"loss":0.,"rr":0.,"top1":0,"top3":0,"top5":0,"top10":0}

def add(m,p,target):
    v=float(p[target]);greater=int((p>v+1e-14).sum());ties=int((abs(p-v)<=1e-14).sum())
    # Expected rank statistics under random tie-breaking, not alphabetical advantage.
    m["n"]+=1;m["loss"]-=math.log(max(1e-15,v))
    m["rr"]+=sum(1/r for r in range(greater+1,greater+ties+1))/ties
    for k in (1,3,5,10):m["top"+str(k)]+=min(ties,max(0,k-greater))/ties

def finish(m):
    n=m["n"]
    return {"actions":n,"logLoss":m["loss"]/n,"mrr":m["rr"]/n,**{k:v/n for k,v in m.items() if k.startswith("top")}} if n else {"actions":0}

def self_test():
    a=np.array([.5,.5,0.]);m=metrics();add(m,a,0)
    assert m["top1"]==.5 and m["rr"]==.75
    h=Counts(3);h.add(("a",),1,0)
    assert abs(h.get(("a",),181)[0]-.5)<1e-12
    assert np.allclose(normalize(blend(np.ones(3)/3,np.array([0.,2.,0.]),2),np.array([1,0,1])),[.5,0,.5])
    print("DRAFT_CHOICE_TEST passed")

def run():
    allrows,audit=load(return_rows=True)
    rows=[r for r in allrows if r["tier"] in TIERS and r["game"]==1]
    ids=sorted({c for r in rows for _,_,c in r["actions"]});index={c:i for i,c in enumerate(ids)}
    h=Counts(len(ids));seen=np.zeros(len(ids),dtype=bool);queue=co.deque()
    bins=co.defaultdict(metrics);coverage=co.Counter();games=co.Counter()
    for ds,group in groupby(sorted(rows,key=lambda r:(r["day"],r["id"])),key=lambda r:r["day"]):
        day=date.fromisoformat(ds).toordinal()
        while queue and queue[0][0]+3<=day:
            t,events=queue.popleft()
            for keys,j in events:
                seen[j]=True
                for k in keys:h.add(k,t,j)
        pending=[]
        period="validation" if "2025-09-01"<=ds<"2026-02-23" else "test" if ds>="2026-02-23" else "history"
        for r in group:
            games[period]+=1
            legal=seen.copy();picks={"B":[],"R":[]}
            for i,(s,kind,c) in enumerate(r["actions"]):
                j=index[c];other="R" if s=="B" else "B"
                keys=action_keys(r,i,s,kind,picks[s],picks[other])
                if period!="history":
                    coverage[period,kind,"all"]+=1
                    if legal[j]:
                        coverage[period,kind,"covered"]+=1
                        uniform=legal.astype(float)/legal.sum()
                        # Slot history shrinks to uniform over previously observed cards.
                        slot=normalize(blend(uniform,h.get(keys[0],day),20.),legal)
                        probs={("uniform",0.):uniform,("slot",0.):slot}
                        for alpha in ALPHA:
                            tier=normalize(blend(slot,h.get(keys[1],day),alpha),legal)
                            team=normalize(blend(tier,h.get(keys[2],day),alpha),legal)
                            # Average two separately shrunk conditional distributions.
                            own=normalize(blend(team,h.get(keys[3],day),alpha),legal)
                            opp=normalize(blend(team,h.get(keys[4],day),alpha),legal)
                            probs.update({("tier",alpha):tier,("team",alpha):team,("prefix",alpha):(own+opp)/2})
                        for (mode,alpha),p in probs.items():
                            for k in ("all",kind):
                                add(bins[period,k,mode,alpha],p,j)
                            if period=="test":add(bins[period,kind+":"+r["tier"],mode,alpha],p,j)
                legal[j]=False
                if kind=="pick":picks[s].append(c)
                pending.append((keys,j))
        queue.append((day,pending))
    result={"games":dict(games),"source":audit["source"],"roleSourceSha256":audit["roleSourceSha256"],
        "coverage":[{"period":p,"kind":k,"all":coverage[p,k,"all"],"covered":coverage[p,k,"covered"]} for p in ("validation","test") for k in ("ban","pick")],
        "models":{},"limitations":"First game only; no unverified Fearless restrictions. Candidate universe comprises champions observed in prior first games, excluding current actions. Not verified patch-specific availability or champion disables. Coverage exclusions shared by all models. Three-day delayed histories. No individual player IDs; team labels scoped by family. Observed choices are not optimal strategy labels. Reused historical test dates, no prospective validation."}
    for kind in ("all","ban","pick"):
        models={}
        for mode in MODES:
            grid=(0.,) if mode in ("uniform","slot") else ALPHA
            alpha=min(grid,key=lambda a:finish(bins["validation",kind,mode,a])["logLoss"])
            models[mode]={"alpha":alpha,"validation":finish(bins["validation",kind,mode,alpha]),"test":finish(bins["test",kind,mode,alpha])}
            if kind!="all":models[mode]["tiers"]={tier:finish(bins["test",kind+":"+tier,mode,alpha]) for tier in sorted(TIERS)}
        result["models"][kind]=models
    root=pathlib.Path("runtime/draft-choice");root.mkdir(parents=True,exist_ok=True)
    (root/"report.json").write_text(json.dumps(result,ensure_ascii=False,allow_nan=False,indent=2))
    print("DRAFT_CHOICE_REPORT "+json.dumps({"games":result["games"],"coverage":result["coverage"],"models":{k:{m:{a:b for a,b in z.items() if a!="tiers"} for m,z in v.items()} for k,v in result["models"].items()}},allow_nan=False))
if __name__=="__main__":self_test();run()
