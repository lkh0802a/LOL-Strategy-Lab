"""Chronological competitive lineup model, with train-only rare role filtering.

No official draft order inferred. Fixed penalties, no final-test tuning.
No public player or game records; coefficients stay out of public outputs.
"""
import collections
import datetime as dt
import itertools
import json
import math
import pathlib
from competitive_sample import normalize,catalog_map,ROLES,rare_role,POLICY
from audit_external_sources import hf_audit

MODES=("side","team","champion","matchup","synergy")
START="2024-01-01"
VALID="2026-04-01"
TEST="2026-07-01"
# Absolute L2 precision, not a penalty multiplied by dataset size.
PRECISION={"team":8,"patch_side":20,"champion":12,"season_champion":24,
 "patch_champion":40,"matchup":50,"ally":50}
def split_series(rows,valid=VALID,test=TEST):
    if valid>=test:raise ValueError("invalid split")
    groups=collections.defaultdict(list)
    for r in rows:groups[(r["tournament"],r["series"])].append(r)
    parts={"train":[],"validation":[],"test":[]};cross=0
    def part(d):return "train" if d<valid else "validation" if d<test else "test"
    for games in groups.values():
        labels={part(r["day"]) for r in games}
        if len(labels)!=1:cross+=len(games);continue
        parts[next(iter(labels))].extend(games)
    return parts,cross

def role_policy(train):
    scope=collections.Counter();counts=collections.Counter();season_scope=collections.Counter();season_counts=collections.Counter()
    for r in train:
        p=r["patch"];year=r["day"][:4]
        scope[p]+=1;season_scope[year]+=1
        for side in ("B","R"):
            for role,c in zip(ROLES,r[side]):
                counts[p,role,c]+=1;season_counts[year,role,c]+=1
    return {"scope":scope,"counts":counts,"season_scope":season_scope,"season_counts":season_counts}

def role_eligible(r,role,c,policy):
    p=r["patch"];year=r["day"][:4];scope=policy["scope"][p]
    if scope>=POLICY["min_scope_games_for_rare"]:
        return not rare_role({"games":policy["counts"][p,role,c]},scope)
    n=policy["season_scope"][year]
    if n>=POLICY["min_scope_games_for_rare"]:
        return not rare_role({"games":policy["season_counts"][year,role,c]},n)
    # Small/unseen scopes: no rare claim; unseen feature stays zero.
    return True

def feature_row(r,mode,policy):
    if mode not in MODES:raise ValueError("unknown mode")
    p=r["patch"];year=r["day"][:4]
    f=collections.Counter({("intercept",):1,("patch_side",p):1})
    if mode!="side":
        for side,sign in (("B",1),("R",-1)):
            team=r["blue" if side=="B" else "red"]
            f["team",year,r["region"],team]+=sign
    if mode in ("side","team"):return {k:v for k,v in f.items() if v}
    eligible={side:[role_eligible(r,role,c,policy) for role,c in zip(ROLES,r[side])] for side in ("B","R")}
    for side,sign in (("B",1),("R",-1)):
        for i,(role,c) in enumerate(zip(ROLES,r[side])):
            if not eligible[side][i]:continue
            f["champion",role,c]+=sign
            f["season_champion",year,role,c]+=sign
            f["patch_champion",p,role,c]+=sign
    if mode in ("matchup","synergy"):
        for i,role in enumerate(ROLES):
            if not eligible["B"][i] or not eligible["R"][i]:continue
            b,a=r["B"][i],r["R"][i]
            lo,hi=sorted((b,a))
            f["matchup",role,lo,hi]+=1 if b==lo else -1
    if mode=="synergy":
        for side,sign in (("B",1),("R",-1)):
            for i,j in itertools.combinations(range(5),2):
                if eligible[side][i] and eligible[side][j]:
                    f["ally",ROLES[i],r[side][i],ROLES[j],r[side][j]]+=sign
    return {k:v for k,v in f.items() if v}

def matrix_for(rows,mode,policy,index=None):
    from scipy.sparse import csr_matrix
    build=index is None
    if build:index={}
    ii=[];jj=[];vv=[];known=collections.Counter();total=collections.Counter()
    for i,r in enumerate(rows):
        for k,v in feature_row(r,mode,policy).items():
            total[k[0]]+=1
            if build and k not in index:index[k]=len(index)
            if k in index:
                known[k[0]]+=1;ii.append(i);jj.append(index[k]);vv.append(v)
    return csr_matrix((vv,(ii,jj)),shape=(len(rows),len(index)),dtype=float),index,{"known":dict(known),"total":dict(total)}

def fit(train,mode,policy):
    import numpy as np
    from scipy.optimize import minimize
    from scipy.special import expit
    if not train or {r["y"] for r in train}!={0,1}:raise ValueError("invalid training outcomes")
    X,index,_=matrix_for(train,mode,policy)
    y=np.asarray([r["y"] for r in train],dtype=float)
    penalty=np.zeros(len(index))
    for k,i in index.items():penalty[i]=PRECISION.get(k[0],0)
    n=len(train)
    def objective(w):
        z=X@w
        loss=(np.logaddexp(0,z)-y*z).sum()+0.5*np.dot(penalty*w,w)
        grad=X.T@(expit(z)-y)+penalty*w
        return float(loss/n),grad/n
    result=minimize(objective,np.zeros(len(index)),method="L-BFGS-B",jac=True,
      options={"maxiter":500,"gtol":1e-7,"ftol":1e-12,"maxls":40})
    return {"mode":mode,"index":index,"w":result.x,"converged":bool(result.success),"iterations":int(result.nit)}

def evaluate(model,rows,policy):
    import numpy as np
    from scipy.special import expit
    X,_,coverage=matrix_for(rows,model["mode"],policy,model["index"])
    y=np.asarray([r["y"] for r in rows],dtype=float)
    z=X@model["w"];p=expit(z)
    return {"games":len(rows),"logLoss":float(np.mean(np.logaddexp(0,z)-y*z)),
            "brier":float(np.mean((p-y)**2)),"accuracy":float(np.mean((p>=0.5)==y)),
            "coverage":coverage}

def better(a,b):
    return a["logLoss"]<b["logLoss"] and a["brier"]<=b["brier"]

def experiment(rows):
    parts,cross=split_series(rows)
    train,val,test=(parts[k] for k in ("train","validation","test"))
    counts={k:len(v) for k,v in parts.items()}
    if len(train)<100 or len(val)<100 or len(test)<100:
        return {"status":"insufficient","counts":counts,"boundaryGamesExcluded":cross}
    policy=role_policy(train);results={}
    for mode in MODES:
        model=fit(train,mode,policy)
        results[mode]={"validation":evaluate(model,val,policy),"converged":model["converged"],
            "features":len(model["index"])}
    # Select only from validation and only if better than the team comparator.
    candidates=[m for m in MODES[2:] if results[m]["converged"] and better(results[m]["validation"],results["team"]["validation"])]
    selected=min(candidates,key=lambda m:results[m]["validation"]["logLoss"]) if candidates else None
    # Refit on train+validation. Final test is never used to choose the mode.
    final_train=train+val;final_policy=role_policy(final_train)
    for mode in MODES:
        model=fit(final_train,mode,final_policy)
        results[mode]["test"]=evaluate(model,test,final_policy)
        results[mode]["refitConverged"]=model["converged"]
    gate=bool(selected and results["team"]["converged"] and results["team"]["refitConverged"] and results[selected]["refitConverged"] and better(results[selected]["test"],results["team"]["test"]))
    # Even a positive research gate does not prove draft policy value.
    return {"status":"holdout_improvement" if gate else "not_promoted",
       "counts":counts,"boundaryGamesExcluded":cross,"selectedByValidation":selected,
       "researchGate":gate,"results":results,"productionRecommendation":False,
       "testFirst":min(r["day"] for r in test),"testLast":max(r["day"] for r in test),
       "testPatches":dict(collections.Counter(r["patch"] for r in test))}

def run():
    root=pathlib.Path("runtime/competitive-backtest");root.mkdir(parents=True,exist_ok=True)
    source=hf_audit(root)
    import pyarrow.parquet as pq
    table=pq.read_table(root/"leaguepedia.parquet")
    names=catalog_map(json.loads(pathlib.Path("data/champions/catalog.json").read_text()))
    cutoff=dt.datetime.now(dt.timezone.utc).date();rows=[];ids=set();riot_ids=set();excluded=collections.Counter()
    for raw in table.to_pylist():
        row,reason=normalize(raw,names,cutoff)
        if reason:excluded[reason]+=1;continue
        if row["day"]<START:excluded["before_training_window"]+=1;continue
        if row["id"] in ids or (row["riot_id"] and row["riot_id"] in riot_ids):
            excluded["duplicate_identity"]+=1;continue
        ids.add(row["id"])
        if row["riot_id"]:riot_ids.add(row["riot_id"])
        rows.append(row)
    result={"status":"research_only","source":source["source"],"sourceSha256":source["sha256"],
        "window":{"start":START,"validationStart":VALID,"testStart":TEST,"cutoffExclusive":cutoff.isoformat()},
        "games":len(rows),"excluded":dict(excluded),"penaltyPrecision":PRECISION,
        "tiers":{tier:experiment([r for r in rows if r["tier"]==tier]) for tier in ("top","development")},
        "limitations":"Noncausal lineup-outcome associations. Team-year-region effects approximate skill, not player ratings. Global role and interaction coefficients share historical information; year and patch role deviations shrink toward global. No verified patch-mechanics transfer or full draft policy evaluation. Unknown tournament families excluded. Final model not published or wired into live recommendations."}
    (root/"report.json").write_text(json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False)+"\n")
    print("BACKTEST_REPORT "+json.dumps(result,ensure_ascii=False,separators=(",",":"),allow_nan=False))
if __name__=="__main__":run()
