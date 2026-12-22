"""Next-action preference research, not an estimate of strategic value."""
import collections as co
from datetime import date
from itertools import groupby
import json
import pathlib
import numpy as np
from ordered_draft_audit import run as load
from draft_choice_backtest import Counts,TIERS,blend,normalize,metrics,add,finish

HALVES=(30.,90.,180.)
MODES=("slot","patch","team","prefix","role_half","role_full")
def open_roles(picks,prob):
    # Exact marginal probability of each role still being open, given
    # prior role-usage weights and distinct roles for already picked cards.
    states={0:1.}
    for c in picks:
        nxt=co.defaultdict(float)
        for mask,w in states.items():
            for r in range(5):
                if not mask&(1<<r):nxt[mask|1<<r]+=w*prob[c,r]
        states=nxt
    z=sum(states.values())
    if not z>0:raise ValueError("Empty assignment distribution")
    return np.array([sum(w for mask,w in states.items() if not mask&(1<<r))/z for r in range(5)])

def distribution(h,d,legal,keys,kind,own,roles):
    uniform=legal.astype(float)/legal.sum()
    slot=normalize(blend(uniform,h.get(keys[0],d),20.),legal)
    slot=normalize(blend(slot,h.get(keys[1],d),80.),legal)
    patch=normalize(blend(slot,h.get(keys[2],d),80.),legal)
    tier=normalize(blend(patch,h.get(keys[3],d),80.),legal)
    teamprob=normalize(blend(tier,h.get(keys[4],d),80.),legal)
    ownprob=normalize(blend(teamprob,h.get(keys[5],d),20. if kind=="pick" else 80.),legal)
    oppprob=normalize(blend(teamprob,h.get(keys[6],d),20. if kind=="pick" else 80.),legal)
    prefix=(ownprob+oppprob)/2
    fit=roles@open_roles(own,roles) if kind=="pick" else np.ones(n)
    probs=(slot,patch,teamprob,prefix,normalize(prefix*np.sqrt(fit),legal),normalize(prefix*fit,legal))
    return probs

def self_test():
    p=np.array([[1.,0.,0.,0.,0.],[.2]*5])
    assert np.allclose(open_roles([0],p),[0,1,1,1,1])
    assert np.allclose(open_roles([1],p),[.8]*5)
    assert np.allclose(open_roles([],p),np.ones(5))
    print("DRAFT_CHOICE_META_TEST passed")

def experiment(rows,ids,half,export=False):
    idx={c:i for i,c in enumerate(ids)};n=len(ids);h=Counts(n,half)
    seen=np.zeros(n,dtype=bool);queue=co.deque();bins=co.defaultdict(metrics);coverage=co.Counter()
    for ds,group in groupby(rows,key=lambda r:r["day"]):
        d=date.fromisoformat(ds).toordinal()
        while queue and queue[0][0]+3<=d:
            t,events=queue.popleft()
            for keys,j in events:
                seen[j]=True
                for k in keys:h.add(k,t,j)
        roles=np.stack([h.get(("role",r),d) for r in range(5)],axis=1)+.5
        roles/=roles.sum(axis=1,keepdims=True)
        pending=[]
        period="validation" if "2025-09-01"<=ds<"2026-02-23" else "test" if ds>="2026-02-23" else "history"
        for row in group:
            legal=seen.copy();picks={"B":[],"R":[]}
            for i,(side,kind,c) in enumerate(row["actions"]):
                j=idx[c];other="R" if side=="B" else "B"
                team=row["blue" if side=="B" else "red"]
                own=picks[side];opp=picks[other]
                keys=[("slot",i),("map",i,side),("patch",ds[:4],row["patch"],i),
                    ("tier",row["tier"],i),("team",team,i),
                    ("own_last",i,own[-1] if own else -1),("opp_last",i,opp[-1] if opp else -1)]
                if period!="history":
                    coverage[period,kind,"all"]+=1
                    if legal[j]:
                        coverage[period,kind,"covered"]+=1
                        probs=distribution(h,d,legal,keys,kind,own,roles)
                        for mode,p in zip(MODES,probs):
                            add(bins[period,kind,mode],p,j)
                            if period=="test":add(bins[period,kind+":"+row["tier"],mode],p,j)
                legal[j]=False
                if kind=="pick":picks[side].append(j)
                pending.append((keys,j))
            # Final roles used only in future dated history, never as current features.
            for side in ("B","R"):
                for role,c in enumerate(row[side]):pending.append(([("role",role)],idx[c]))
        queue.append((d,pending))
    result={"coverage":[{"period":p,"kind":k,"all":coverage[p,k,"all"],"covered":coverage[p,k,"covered"]} for p in ("validation","test") for k in ("ban","pick")],
      "results":{k:{m:{"validation":finish(bins["validation",k,m]),"test":finish(bins["test",k,m]),
        "tiers":{t:finish(bins["test",k+":"+t,m]) for t in sorted(TIERS)}} for m in MODES} for k in ("ban","pick")}}
    if export:
        # Freeze at last observed date + reporting delay, not current wall clock.
        snapshot=day_end=date.fromisoformat(rows[-1]["day"]).toordinal()+3
        while queue and queue[0][0]+3<=snapshot:
            t,events=queue.popleft()
            for keys,j in events:
                seen[j]=True
                for k in keys:h.add(k,t,j)
        roles=np.stack([h.get(("role",r),snapshot) for r in range(5)],axis=1)+.5
        roles/=roles.sum(axis=1,keepdims=True)
        # Aggregate counts only. Keep all positive entries to preserve parity.
        result["snapshot"]={"asOf":date.fromordinal(snapshot).isoformat(),"halfLife":half,
            "entries":[[list(k),[[int(i),float(a[i])] for i in np.flatnonzero(a)]] for k in sorted(h.d,key=str) if (a:=h.get(k,snapshot)).sum()>0],
            "seen":np.flatnonzero(seen).tolist(),"parity":[]}
        for r in rows[-2:]:
            legal=seen.copy();picks={"B":[],"R":[]};used=[]
            for i,(side,kind,c) in enumerate(r["actions"]):
                j=idx[c];other="R" if side=="B" else "B";team=r["blue" if side=="B" else "red"]
                own=picks[side];opp=picks[other]
                keys=[("slot",i),("map",i,side),("patch",r["day"][:4],r["patch"],i),("tier",r["tier"],i),("team",team,i),("own_last",i,own[-1] if own else -1),("opp_last",i,opp[-1] if opp else -1)]
                if i in (0,7,11,19):
                    probs=distribution(h,snapshot,legal,keys,kind,own,roles)
                    result["snapshot"]["parity"].append({"step":i,"side":side,"kind":kind,"year":r["day"][:4],"patch":r["patch"],"tier":r["tier"],"team":team,
                        "own":[ids[x] for x in own],"opp":[ids[x] for x in opp],"legal":[ids[x] for x in np.flatnonzero(legal)],
                        "expected":{m:[float(x) for x in p] for m,p in zip(MODES,probs)}})
                legal[j]=False
                if kind=="pick":own.append(j)
    return result

def run():
    allrows,audit=load(return_rows=True)
    rows=sorted((r for r in allrows if r["tier"] in TIERS and r["game"]==1),key=lambda r:(r["day"],r["id"]))
    ids=sorted({c for r in rows for _,_,c in r["actions"]})
    results={str(h):experiment(rows,ids,h,export=True) for h in HALVES}
    snapshots={k:v.pop("snapshot") for k,v in results.items()}
    selected={}
    for k in ("ban","pick"):
        half,mode=min(((h,m) for h in results for m in MODES),key=lambda x:results[x[0]]["results"][k][x[1]]["validation"]["logLoss"])
        selected[k]={"halfLife":float(half),"mode":mode,**results[half]["results"][k][mode]}
    report={"source":audit["source"],"roleSourceSha256":audit["roleSourceSha256"],"games":len(rows),"results":results,"selected":selected,
        "limitations":"Same first-game retrospective cohort as prior study. Observed candidate universe, not verified patch legality. Three-day delayed observations. Role probability is a prior-weighted distinct-role marginal, not coach intent or verified proficiency. Validation-selected half-life/mode; test reuse is exploratory. Role compatibility changes pick propensity only, not strategic value."}
    root=pathlib.Path("runtime/draft-choice-meta");root.mkdir(parents=True,exist_ok=True)
    chosen={k:{"halfLife":v["halfLife"],"mode":v["mode"]} for k,v in selected.items()}
    bundle={"schema":1,"status":"research_only","sourceThrough":rows[-1]["day"],"source":audit["source"],"champions":ids,
        "selected":chosen,"snapshots":{str(v["halfLife"]):snapshots[str(v["halfLife"])] for v in selected.values()},
        "patches":sorted({r["day"][:4]+":"+r["patch"] for r in rows}),
        "teams":sorted({r[s] for r in rows for s in ("blue","red")}),"tiers":sorted(TIERS)}
    (root/"choice-bundle.json").write_text(json.dumps(bundle,ensure_ascii=False,allow_nan=False,separators=(",",":")))
    print("CHOICE_EXPORT_REPORT "+json.dumps({"sourceThrough":bundle["sourceThrough"],"selected":chosen,"bytes":(root/"choice-bundle.json").stat().st_size}))
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2))
    print("DRAFT_CHOICE_META_REPORT "+json.dumps({"games":len(rows),"selected":selected,"grid":{h:{k:{m:[z["validation"]["logLoss"],z["test"]["logLoss"],z["test"]["top10"]] for m,z in v.items()} for k,v in q["results"].items()} for h,q in results.items()}},allow_nan=False))
if __name__=="__main__":self_test();run()
