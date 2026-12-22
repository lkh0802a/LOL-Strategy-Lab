"""Chronological real-slot research, not a causal evaluation of draft choices."""
import collections as co
import hashlib
import json
import pathlib
import numpy as np
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import LogisticRegression
from ordered_draft_audit import run as load
from competitive_backtest import ROLES,split_series
from temporal_draft import build
from temporal_partial import features
from temporal_robustness import paired
from state_backtest import scores

TIERS={"top","development","regional_lower","academy_mixed","amateur","amateur_mixed","collegiate","open_qualifier"}
STAGES=(0,3,6,7,9,11,12,16,17,19,20)
CTX=("side","team","firstBlue")
PICKS=("champ","patch","matchup")
BANS=("banStrength","banSupport")

def prefixes(r,random=False):
    orders={s:sorted(r[s],key=lambda c:hashlib.sha256(f"20261222|{r['id']}|{s}|{c}".encode()).digest()) for s in ("B","R")}
    picks={"B":[],"R":[]};bans={"B":[],"R":[]}
    yield 0,{"B":(),"R":()},{"B":(),"R":()}
    for i,(s,k,c) in enumerate(r["actions"],1):
        if k=="pick":picks[s].append(orders[s][len(picks[s])] if random else c)
        else:bans[s].append(c)
        if i in STAGES:
            yield i,{s:tuple(v) for s,v in picks.items()},{s:tuple(v) for s,v in bans.items()}

def ban_evidence(bans,h,day):
    z=n=0.
    for side,sign in (("B",1),("R",-1)):
        for c in bans[side]:
            w=[h.read(("champ",role,c),day)[1] for role in ROLES]
            z+=sign*sum((v+.5)*h.mean(("champ",role,c),day,20) for role,v in zip(ROLES,w))/(sum(w)+2.5)/5
            n+=sign*np.log1p(sum(w))/5
    return {"banStrength":z,"banSupport":n}

def self_test():
    r={"id":"1","B":list("ABCDE"),"R":list("FGHIJ"),"actions":[("R","ban","X"),("B","ban","Y"),("R","ban","Z"),("B","ban","Q"),("R","ban","T"),("B","ban","U"),("R","pick","F"),("B","pick","A"),("B","pick","B"),("R","pick","G"),("R","pick","H"),("B","pick","C"),("B","ban","V"),("R","ban","W"),("B","ban","O"),("R","ban","P"),("B","pick","D"),("R","pick","I"),("R","pick","J"),("B","pick","E")]}
    a=dict((i,(p,b)) for i,p,b in prefixes(r))
    assert a[6][0]=={"B":(),"R":()}
    assert a[7][0]=={"B":(),"R":("F",)}
    assert a[16][0]==a[12][0] and len(a[16][1]["B"])==5
    assert set(a[20][0]["B"])==set(r["B"])
    for i,p,b in prefixes(r,True):
        assert len(p["B"])==len(a[i][0]["B"]) and len(p["R"])==len(a[i][0]["R"])
    print("ORDERED_PREFIX_TEST passed")

def run():
    root=pathlib.Path("runtime/ordered-prefix");root.mkdir(parents=True,exist_ok=True)
    allrows,audit=load(return_rows=True)
    rows=[r for r in allrows if r["tier"] in TIERS]
    indexed={r["id"]:r for r in rows}
    if len(indexed)!=len(rows):raise ValueError("Duplicate game")
    parts,cross=split_series([r for r in rows if r["day"]>="2024-01-01"],"2025-09-01","2026-02-23")
    cohorts=[parts[k] for k in ("train","validation","test")]
    if min(map(len,cohorts))<100:raise ValueError("Insufficient cohort")
    eligible={r["id"] for part in cohorts for r in part}
    cache={}
    def observer(r,h,day,context):
        gid=r["id"]
        if gid not in eligible:return
        original=indexed[gid]
        base={**context,"firstBlue":float(original["first"]=="B")}
        out={}
        for mode,random in (("actual",False),("masked",True)):
            seen={}
            for i,p,b in prefixes(original,random):
                key=(p["B"],p["R"])
                if key not in seen:seen[key]=features(r,p,h,day,base)
                out[mode,i]={**seen[key],**ban_evidence(b,h,day)}
        cache[gid]=out
    build(rows,180,delay_days=3,observer=observer)
    y=[np.array([r["y"] for r in p]) for p in cohorts]
    def fit(stage,source,fields):
        fs=[[{k:cache[r["id"]][source,stage][k] for k in fields} for r in p] for p in cohorts]
        vec=DictVectorizer()
        x=[vec.fit_transform(fs[0]),vec.transform(fs[1]),vec.transform(fs[2])]
        grid=[]
        for C in (.1,1.,10.):
            m=LogisticRegression(C=C,max_iter=2000).fit(x[0],y[0])
            if max(m.n_iter_)>=m.max_iter:continue
            pv=m.predict_proba(x[1])[:,1]
            grid.append((scores(y[1],pv)["logLoss"],C,m,pv))
        if not grid:raise ValueError("No converged model")
        _,C,m,pv=min(grid,key=lambda z:z[0])
        pt=m.predict_proba(x[2])[:,1]
        return C,pv,pt
    _,_,baseline=fit(0,"actual",CTX)
    report={"source":audit["source"],"roleSourceSha256":audit["roleSourceSha256"],"joined":len(allrows),"classified":len(rows),"counts":list(map(len,cohorts)),"boundaryExcluded":cross,"stages":{},
        "limitations":"Real recorded slots, not coach intent. No player IDs; first selection and map side separate. Bans are observational signals not causal removal effects. Simulated prefixes may include subsequently banned champions only if source inconsistent (strict checks exclude that). Three-day delayed results; repeated retrospective tests. Unclassified tournaments excluded."}
    for stage in STAGES:
        z={}
        for name,source,fields in (("context","actual",CTX),("actual","actual",CTX+PICKS),("actual_bans","actual",CTX+PICKS+BANS),("masked","masked",CTX+PICKS)):
            C,pv,pt=fit(stage,source,fields)
            item={"C":C,"validation":scores(y[1],pv),"test":scores(y[2],pt),"vsContext":paired(y[2],pt,baseline,cohorts[2]),"firstSide":{}}
            for side in ("B","R"):
                mask=np.array([r["first"]==side for r in cohorts[2]])
                if mask.any():item["firstSide"][side]={"games":int(mask.sum()),**scores(y[2][mask],pt[mask])}
            z[name]=item
        report["stages"][str(stage)]=z
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2))
    print("ORDERED_PREFIX_REPORT "+json.dumps({"counts":report["counts"],"classified":len(rows),"stages":{s:{m:[v["validation"]["logLoss"],v["test"]["logLoss"],v["vsContext"]["weekBlockInterval95"]] for m,v in z.items()} for s,z in report["stages"].items()}},allow_nan=False))
if __name__=="__main__":self_test();run()
