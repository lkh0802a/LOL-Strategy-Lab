"""Research baseline: regularized pre-match outcome associations, not causal champion strength."""
import argparse
import collections
import datetime as dt
import hashlib
import json
import math
import pathlib
import sqlite3

from champion_data import mapping,normalize_name,valid_version

ROLES=("top","jng","mid","bot","sup")
MODES=("side","team","champion","matchup","synergy")
SCHEMA_VERSION=2

def key(*parts):
    return json.dumps(parts,ensure_ascii=False,separators=(",",":"))

def extract(db_path,snapshot,league,patch,version,before,aliases=None):
    valid_version(version)
    if version.rsplit(".",1)[0]!=patch or not league:
        raise ValueError("Require exact catalog patch and league")
    cutoff=dt.date.fromisoformat(before)
    rows=[]
    excluded=collections.Counter()
    with sqlite3.connect(db_path) as db:
        if not db.execute("SELECT 1 FROM snapshots WHERE id=?",(snapshot,)).fetchone():
            raise ValueError("Unknown snapshot")
        names=mapping(db,version,aliases)
        sql="""SELECT game_key,played_at,blue,red,winner
                 FROM games WHERE snapshot=? AND league=? AND patch=? ORDER BY played_at,game_key"""
        for gid,date,blue,red,winner in db.execute(sql,(snapshot,league,patch)):
            when=dt.datetime.fromisoformat(date)
            if when.tzinfo is not None:
                excluded["timezone_mismatch"]+=1;continue
            day=when.date()
            if day>=cutoff:
                excluded["at_or_after_cutoff"]+=1;continue
            obs=db.execute("""SELECT side,position,champion FROM observations
                   WHERE snapshot=? AND game_key=? AND position<>'team'""",(snapshot,gid)).fetchall()
            lineup={}
            for side,role,name in obs:
                champ=names.get(normalize_name(name)) if name else None
                if champ is not None:
                    lineup[side,role]=champ
            if set(lineup)!={(s,r) for s in ("B","R") for r in ROLES} or len(obs)!=10 or len(set(lineup.values()))!=10:
                excluded["invalid_or_unmapped_lineup"]+=1;continue
            if winner not in ("B","R"):
                excluded["invalid_winner"]+=1;continue
            rows.append({"id":gid,"day":day.isoformat(),"blue_team":blue,"red_team":red,
                         "B":[lineup["B",r] for r in ROLES],"R":[lineup["R",r] for r in ROLES],"y":int(winner=="B")})
    return rows,dict(excluded)

def features(row,mode):
    if mode not in MODES:
        raise ValueError("Unknown model")
    f=collections.Counter({"intercept":1})
    if mode!="side":
        f[key("team",row["blue_team"])]+=1
        f[key("team",row["red_team"])]-=1
    if mode in ("champion","matchup","synergy"):
        for role,b,r in zip(ROLES,row["B"],row["R"]):
            f[key("champion",role,b)]+=1
            f[key("champion",role,r)]-=1
            if mode in ("matchup","synergy"):
                lo,hi=sorted((b,r))
                f[key("opponent_pair",role,lo,hi)]+=1 if b==lo else -1
    if mode=="synergy":
        # Distinct position pairs, retaining which champion is assigned to which role.
        # The same pair contributes positively on blue and negatively on red.
        for side,sign in (("B",1),("R",-1)):
            for i in range(len(ROLES)):
                for j in range(i+1,len(ROLES)):
                    f[key("ally_pair",ROLES[i],row[side][i],ROLES[j],row[side][j])]+=sign
    return {k:v for k,v in f.items() if v}

def sigmoid(z):
    if z>=0:return 1/(1+math.exp(-z))
    e=math.exp(z);return e/(1+e)

def softplus(z):
    return max(z,0)+math.log1p(math.exp(-abs(z)))

def fit(rows,mode,penalty=0.02,pair_penalty=0.10,min_support=5,max_iter=600,optimizer='gradient'):
    if not rows or penalty<=0 or pair_penalty<=0 or min_support<1 or max_iter<1:
        raise ValueError("Invalid fit parameters or empty data")
    if {r["y"] for r in rows}!={0,1}:
        raise ValueError("Training requires both outcomes")
    raw=[features(r,mode) for r in rows]
    support=collections.Counter(k for f in raw for k in f)
    # Rare categories are not individually estimated; unknowns shrink to zero.
    active=sorted(k for k,n in support.items() if k=="intercept" or n>=min_support)
    index={k:i for i,k in enumerate(active)}
    x=[[(index[k],v) for k,v in f.items() if k in index] for f in raw]
    y=[r["y"] for r in rows]
    penalties=[0.0 if k=="intercept" else pair_penalty if k.startswith(('["opponent_pair",','["ally_pair",')) else penalty for k in active]
    n=len(x)
    if optimizer=='lbfgs':
        import numpy as np
        from scipy.sparse import csr_matrix
        from scipy.optimize import minimize
        from scipy.special import expit
        ii=[];jj=[];vv=[]
        for row_no,row in enumerate(x):
            for j,v in row:ii.append(row_no);jj.append(j);vv.append(v)
        matrix=csr_matrix((vv,(ii,jj)),shape=(n,len(active)),dtype=float)
        labels=np.asarray(y,dtype=float);p=np.asarray(penalties,dtype=float)
        def objective_sparse(w):
            z=matrix@w
            loss=np.mean(np.logaddexp(0,z)-labels*z)+0.5*np.dot(p*w,w)
            grad=(matrix.T@(expit(z)-labels))/n+p*w
            return float(loss),grad
        result=minimize(objective_sparse,np.zeros(len(active)),method='L-BFGS-B',jac=True,
            options={'maxiter':max_iter,'gtol':1e-8,'ftol':1e-14,'maxls':40})
        cost,g=objective_sparse(result.x)
        return {'mode':mode,'coefficients':dict(zip(active,map(float,result.x))),'support':dict(support),
          'training_games':n,'penalty':penalty,'pair_penalty':pair_penalty,'min_support':min_support,
          'iterations':int(result.nit),'converged':bool(result.success),'objective':cost,'optimizer':'L-BFGS-B',
          'max_abs_gradient':float(np.max(np.abs(g))),'termination':str(result.message)}
    if optimizer!='gradient':raise ValueError("Unknown optimizer")
    w=[0.0]*len(active)
    def objective(weights,gradient=False):
        cost=0.0
        g=[0.0]*len(active) if gradient else None
        for row,label in zip(x,y):
            z=sum(weights[i]*v for i,v in row)
            cost+=softplus(z)-label*z
            if gradient:
                residual=sigmoid(z)-label
                for i,v in row:g[i]+=residual*v/n
        cost/=n
        for i,p in enumerate(penalties):
            cost+=0.5*p*weights[i]**2
            if gradient:g[i]+=p*weights[i]
        return cost,g
    converged=False
    for iteration in range(max_iter):
        cost,g=objective(w,True)
        norm=sum(v*v for v in g)
        if norm<1e-12:
            converged=True;break
        step=1.0
        while step>1e-10:
            nxt=[a-step*b for a,b in zip(w,g)]
            if objective(nxt)[0]<=cost-1e-4*step*norm:
                break
            step*=0.5
        if step<=1e-10:
            break
        w=nxt
    final_cost,grad=objective(w,True)
    converged=converged or sum(v*v for v in grad)<1e-12
    return {"mode":mode,"coefficients":dict(zip(active,w)),"support":dict(support),
            "training_games":n,"penalty":penalty,"pair_penalty":pair_penalty,"min_support":min_support,
            "iterations":iteration+1,"converged":converged,"objective":final_cost}

def predict(model,row):
    f=features(row,model["mode"])
    weights=model["coefficients"]
    return sigmoid(sum(weights.get(k,0.0)*v for k,v in f.items()))

def evaluate(model,rows):
    if not rows:raise ValueError("Empty evaluation data")
    loss=brier=correct=0.0
    coverage=collections.Counter()
    for r in rows:
        p=min(1-1e-15,max(1e-15,predict(model,r)))
        y=r["y"]
        loss-=y*math.log(p)+(1-y)*math.log1p(-p)
        brier+=(p-y)**2
        correct+=int((p>=0.5)==bool(y))
        for k in features(r,model["mode"]):
            if k=="intercept":continue
            family=json.loads(k)[0]
            coverage[family+"_total"]+=1
            if k in model["coefficients"]:coverage[family+"_estimated"]+=1
    n=len(rows)
    return {"games":n,"log_loss":loss/n,"brier":brier/n,"accuracy":correct/n,"feature_coverage":dict(coverage)}

def backtest(rows,split_day,min_train=100,min_test=30,**fit_options):
    dt.date.fromisoformat(split_day)
    train=[r for r in rows if r["day"]<split_day]
    test=[r for r in rows if r["day"]>=split_day]
    if len(train)<min_train or len(test)<min_test:
        raise ValueError(f"Insufficient sample: train={len(train)}, test={len(test)}; required {min_train}/{min_test}")
    if len({r["id"] for r in rows})!=len(rows):
        raise ValueError("Duplicate games")
    results={}
    for mode in MODES:
        model=fit(train,mode,**fit_options)
        results[mode]={"model":model,"test":evaluate(model,test)}
    return {"schema_version":SCHEMA_VERSION,"split_day":split_day,"train_games":len(train),"test_games":len(test),
            "train_days":sorted({r["day"] for r in train}),"test_days":sorted({r["day"] for r in test}),
            "results":results,"status":"research_only",
            "interpretation":"conditional outcome association, not causal strength, lane matchup or validated draft recommendation"}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--db",default="runtime/pro.sqlite")
    for k in ("snapshot","league","patch","version","before","split-day","out"):
        p.add_argument("--"+k,required=True)
    p.add_argument("--aliases")
    a=p.parse_args()
    if dt.date.fromisoformat(a.split_day)>=dt.date.fromisoformat(a.before):
        raise ValueError("Split date must precede cutoff")
    aliases=json.loads(pathlib.Path(a.aliases).read_text(encoding="utf-8")) if a.aliases else None
    rows,excluded=extract(a.db,a.snapshot,a.league,a.patch,a.version,a.before,aliases)
    result=backtest(rows,a.split_day)
    result.update(snapshot=a.snapshot,league=a.league,patch=a.patch,catalog_version=a.version,before_exclusive=a.before,
                  excluded=excluded,alias_sha256=hashlib.sha256(json.dumps(aliases or {},sort_keys=True).encode()).hexdigest())
    out=pathlib.Path(a.out);out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False),encoding="utf-8")
    print(json.dumps({"train":result["train_games"],"test":result["test_games"],
                      "scores":{k:v["test"] for k,v in result["results"].items()},
                      "status":result["status"]},ensure_ascii=False,indent=2))
if __name__=="__main__":
    main()
