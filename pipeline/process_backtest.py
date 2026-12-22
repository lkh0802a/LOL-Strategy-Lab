"""Predict observed game-process targets using only pre-game lineup/context.

Public report contains metrics, not rows, player identities, or weights.
Outcome targets are never input features. Historical catalog is identity only.
"""
import collections
import json
import math
import pathlib
import sqlite3
import datetime as dt
from build_pro_baseline import SOURCES,LEAGUES
from download_pro import download
from pro_data import import_snapshot
from competitive_backtest import role_policy,feature_row,PRECISION,ROLES
from competitive_sample import catalog_map,patch_key
from champion_data import normalize_name

VALID="2025-09-01"
TEST="2026-02-23"
MODES=("team","player","champion","synergy")
TARGETS={
 "gold10":("초반 팀 골드 격차 10분","gold"),
 "gold15":("초반 팀 골드 격차 15분","gold"),
 "goldDelta10to15":("10~15분 골드 격차 변화","gold"),
 "goldDelta15to20":("15~20분 골드 격차 변화","gold"),
 "xp15":("15분 팀 경험치 격차","xp"),
 "cs15":("15분 팀 CS 격차","cs"),
 "dragons":("종료 시 드래곤 획득 격차","count"),
 "towers":("종료 시 포탑 획득 격차","count"),
}
def finite(x):
    return isinstance(x,(int,float)) and not isinstance(x,bool) and math.isfinite(x)

def paired_diff(b,r,k):
    a,z=b.get(k),r.get(k)
    # Both sides must agree with opposite sign; missing stays missing.
    return float(a) if finite(a) and finite(z) and abs(a+z)<1e-5 else None

def sum_role_diff(stats,k):
    values=[paired_diff(stats["B",r],stats["R",r],k) for r in ROLES]
    return sum(values) if all(v is not None for v in values) else None

def count_diff(b,r,k):
    a,z=b.get(k),r.get(k)
    return float(a-z) if finite(a) and finite(z) and a>=0 and z>=0 and a==int(a) and z==int(z) else None

def allocation_targets(stats):
    out = {}
    for side in ("B","R"):
        for minute in (10,15,20):
            for metric in ("gold","xp","cs"):
                key = f"{metric}at{minute}"
                values = [stats[side,role].get(key) for role in ROLES]
                valid = all(finite(v) and v >= 0 for v in values)
                total = sum(values) if valid else None
                for role,v in zip(ROLES,values):
                    out[f"{side}_{role}_{metric}{minute}"] = v if finite(v) and v >= 0 else None
                    out[f"{side}_{role}_{metric}share{minute}"] = v/total if total is not None and total > 0 else None
    return out

def make_targets(stats):
    g10,g15,g20=(sum_role_diff(stats,"golddiffat"+str(t)) for t in (10,15,20))
    return {**allocation_targets(stats), **{f"{role}_{metric}{minute}": paired_diff(stats["B",role],stats["R",role],metric+"diffat"+str(minute)) for role in ROLES for metric in ("gold","xp","cs") for minute in (10,15,20)}, "gold10":g10,"gold15":g15,
        "goldDelta10to15":g15-g10 if g10 is not None and g15 is not None else None,
        "goldDelta15to20":g20-g15 if g15 is not None and g20 is not None else None,
        "xp15":sum_role_diff(stats,"xpdiffat15"),"cs15":sum_role_diff(stats,"csdiffat15"),
        "dragons":count_diff(stats["B","team"],stats["R","team"],"dragons"),
        "towers":count_diff(stats["B","team"],stats["R","team"],"towers")}

def extract(db,snaps,names,cutoff,leagues=LEAGUES):
    seen=set();rows=[];excluded=collections.Counter()
    for snap in snaps:
        for gid,league,date,patch,b,r,winner in db.execute("SELECT game_key,league,played_at,patch,blue,red,winner FROM games WHERE snapshot=? ORDER BY played_at,game_key",(snap,)):
            day=date[:10]
            if (leagues is not None and league not in leagues) or day>=cutoff:excluded["scope"]+=1;continue
            if gid in seen:excluded["duplicate"]+=1;continue
            p=patch_key(patch,int(day[:4]))
            if p is None:excluded["patch"]+=1;continue
            obs=db.execute("SELECT side,position,champion,playerid,stats_json FROM observations WHERE snapshot=? AND game_key=?",(snap,gid)).fetchall()
            stats={(side,role):json.loads(raw) for side,role,c,pid,raw in obs}
            if set(stats)!={(s,role) for s in ("B","R") for role in (*ROLES,"team")}:
                excluded["missing_roles"]+=1;continue
            champs={(s,role):names.get(normalize_name(c)) if c else None for s,role,c,pid,raw in obs if role!="team"}
            if None in champs.values() or len(set(champs.values()))!=10:
                excluded["invalid_champions"]+=1;continue
            players={(s,role):pid for s,role,c,pid,raw in obs if role!="team"}
            seen.add(gid)
            rows.append({"id":gid,"day":day,"patch":p,"region":league,"blue":b,"red":r,
                "B":[champs["B",role] for role in ROLES],"R":[champs["R",role] for role in ROLES],
                "players":players,"y":int(winner=="B"),"targets":make_targets(stats)})
    return rows,dict(excluded)

def features(r,mode,policy):
    # Explicit input whitelist: no observed process target, winner, length or statistics.
    context={k:r[k] for k in ("day","patch","region","blue","red","B","R")}
    f=collections.Counter(feature_row(context,mode if mode in ("champion","synergy") else "team",policy))
    for s,sign in (("B",1),("R",-1)):
        f["stable_team",r["region"],r["blue" if s=="B" else "red"]]+=sign
        if mode!="team":
            for role in ROLES:
                pid=r["players"].get((s,role))
                if pid:f["player_role",role,pid]+=sign
    return {k:v for k,v in f.items() if v}

def matrix(rows,mode,policy,index=None):
    from scipy.sparse import csr_matrix
    build=index is None
    if build:index={}
    rr=[];cc=[];vv=[]
    for i,r in enumerate(rows):
        for k,v in features(r,mode,policy).items():
            if build and k not in index:index[k]=len(index)
            if k in index:rr.append(i);cc.append(index[k]);vv.append(v)
    return csr_matrix((vv,(rr,cc)),shape=(len(rows),len(index)),dtype=float),index

def targets(rows,k):
    import numpy as np
    return np.asarray([float(r["targets"][k]) if r["targets"][k] is not None else np.nan for r in rows])

def fit_huber(X,y,index):
    import numpy as np
    from scipy.optimize import minimize
    mask=np.isfinite(y)
    X=X[mask];y=y[mask]
    center=float(np.median(y))
    scale=max(1.,float(1.4826*np.median(np.abs(y-center))))
    # Do not clip evaluation outcomes. Huber loss limits extreme residual influence in fitting.
    y=y/scale
    penalty=np.asarray([0 if k[0]=="intercept" else {"stable_team":8,"player_role":16}.get(k[0],PRECISION.get(k[0],30)) for k in index])
    n=len(y)
    def objective(w):
        d=X@w-y;ad=np.abs(d);cap=1.5
        loss=np.where(ad<=cap,.5*d*d,cap*(ad-.5*cap)).sum()+.5*np.dot(penalty*w,w)
        grad=X.T@np.clip(d,-cap,cap)+penalty*w
        return float(loss/n),grad/n
    result=minimize(objective,np.zeros(X.shape[1]),method="L-BFGS-B",jac=True,options={"maxiter":400,"gtol":1e-7,"ftol":1e-12})
    return result.x*scale,bool(result.success),scale

def metrics(y,p):
    import numpy as np
    keep=np.isfinite(y);y=y[keep];p=p[keep]
    if not len(y):return None
    return {"games":len(y),"mae":float(np.mean(abs(y-p))),"rmse":float(np.sqrt(np.mean((y-p)**2))),
            "meanError":float(np.mean(p-y))}

def experiment(rows):
    import numpy as np
    # Source does not expose stable series ID. Entire date groups stay together;
    # cross-day series may overlap boundaries; explicitly a limitation.
    train=[r for r in rows if r["day"]<VALID]
    val=[r for r in rows if VALID<=r["day"]<TEST]
    test=[r for r in rows if r["day"]>=TEST]
    result={}
    for k,(label,unit) in TARGETS.items():
        y=[targets(x,k) for x in (train,val,test)]
        n=[int(np.isfinite(z).sum()) for z in y]
        result[k]={"label":label,"unit":unit,"counts":dict(zip(("train","validation","test"),n))}
        if min(n)<50:
            result[k]["status"]="insufficient";continue
        result[k]["status"]="exploratory";result[k]["models"]={}
    for mode in MODES:
        p=role_policy(train);x,index=matrix(train,mode,p);v,_=matrix(val,mode,p,index)
        final=train+val;p2=role_policy(final);x2,index2=matrix(final,mode,p2);t,_=matrix(test,mode,p2,index2)
        for k,res in result.items():
            if res["status"]=="insufficient":continue
            y,vy,ty=(targets(part,k) for part in (train,val,test))
            w,ok,scale=fit_huber(x,y,index)
            w2,ok2,scale2=fit_huber(x2,targets(final,k),index2)
            res["models"][mode]={"validation":metrics(vy,v@w),"test":metrics(ty,t@w2),"converged":ok and ok2,"trainRobustScale":scale}
    for res in result.values():
        if res["status"]=="insufficient":continue
        models=res["models"];baseline=models["player"]
        selected=min((m for m in ("champion","synergy") if models[m]["converged"] and models[m]["validation"]["mae"]<baseline["validation"]["mae"] and models[m]["validation"]["rmse"]<=baseline["validation"]["rmse"]),key=lambda m:models[m]["validation"]["mae"],default=None)
        res["selectedByValidation"]=selected
        res["exploratoryImprovement"]=bool(selected and baseline["converged"] and models[selected]["test"]["mae"]<baseline["test"]["mae"] and models[selected]["test"]["rmse"]<=baseline["test"]["rmse"])
    return {"counts":dict(zip(("train","validation","test"),map(len,(train,val,test)))),"targets":result}

def run():
    root=pathlib.Path("runtime/process-backtest");root.mkdir(parents=True,exist_ok=True)
    db_path=root/"matches.sqlite";sources=[]
    for i,src in enumerate(SOURCES):
        try:
            path=root/(str(i)+".csv")
            d=download(src["url"],path);a=import_snapshot(path,db_path)
            with sqlite3.connect(db_path) as db:
                last=db.execute("SELECT max(played_at) FROM games WHERE snapshot=?",(a["snapshot"],)).fetchone()[0]
            sources.append({"url":src["url"],"sha256":d["sha256"],"snapshot":a["snapshot"],"last":last})
        except (OSError,ValueError) as e:sources.append({"url":src["url"],"error":str(e)})
    snaps=[s["snapshot"] for s in sorted(sources,key=lambda x:x.get("last") or "",reverse=True) if "snapshot" in s]
    if not snaps:raise ValueError("no sources")
    names=catalog_map(json.loads(pathlib.Path("data/champions/catalog.json").read_text()))
    cutoff=dt.datetime.now(dt.timezone.utc).date().isoformat()
    with sqlite3.connect(db_path) as db:rows,excluded=extract(db,snaps,names,cutoff)
    if not rows:raise ValueError("no eligible games")
    result={"status":"exploratory_process_prediction","source":"Oracle's Elixir attributed pinned CSV mirrors","sources":sources,
        "games":len(rows),"first":min(r["day"] for r in rows),"last":max(r["day"] for r in rows),
        "validationStart":VALID,"testStart":TEST,"excluded":excluded,
        "playerIdCoverage":sum(bool(p) for r in rows for p in r["players"].values())/(10*len(rows)),
        **experiment(rows),"productionRecommendation":False,
        "limitations":"Retrospective exploratory evaluation; earlier source and holdout period already studied, not a new independent final test. Date-group split, no stable series ID. Historical team and player effects approximate ability. Actual process values are labels only. Gold difference change is not resource efficiency; final dragons/towers are not direct operation quality. No causal effect, mechanics transfer, fight/coin/difficulty labels, or actual draft policy evaluation."}
    (root/"report.json").write_text(json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False)+"\n")
    print("PROCESS_REPORT "+json.dumps(result,ensure_ascii=False,separators=(",",":"),allow_nan=False))
if __name__=="__main__":run()
