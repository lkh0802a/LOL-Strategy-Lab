"""Chronological CatBoost challenger; no observed in-game inputs."""
import datetime as dt
import json
import pathlib
import sqlite3
import numpy as np
from catboost import CatBoostRegressor
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import Ridge
from process_backtest import extract,finite
from competitive_backtest import ROLES
from competitive_sample import catalog_map
from state_backtest import split
from build_pro_baseline import SOURCES
from download_pro import download
from pro_data import import_snapshot
from role_power_bundle import row_features

def categorical(r,role):
    # Fixed columns, missing identity explicit; never encode targets or winner.
    out=[role,r["region"],r["day"][:4]+":"+r["patch"],r["blue"],r["red"]]
    for side in ("B","R"):
        for p,c in zip(ROLES,r[side]):
            out.extend([c or "__missing__",str(r["players"].get((side,p)) or "__missing__")])
    return list(map(str,out))

def experiment(parts):
    report={}
    for metric in ("gold","xp","cs"):
        samples=[[(r,p,float(r["targets"][f"{p}_{metric}15"])) for r in part for p in ROLES if finite(r["targets"].get(f"{p}_{metric}15"))] for part in parts]
        if any(sum(p==role for _,p,_ in part)<50 for part in samples for role in ROLES):raise ValueError("Insufficient role samples")
        scale={p:max(1.,float(np.std([y for _,role,y in samples[0] if role==p]))) for p in ROLES}
        yy=[np.asarray([y/scale[p] for _,p,y in part]) for part in samples]
        vec=DictVectorizer()
        xx=[vec.fit_transform([row_features(r,p,"interaction") for r,p,_ in samples[0]])]
        xx.extend(vec.transform([row_features(r,p,"interaction") for r,p,_ in part]) for part in samples[1:])
        names=vec.get_feature_names_out()
        ridge=[]
        for exact in (1.,4.,16.):
            w=np.asarray([1/np.sqrt(exact) if k.startswith("playerRoleChamp:") else .5 if k.startswith("rolePair:") else 1. for k in names])
            x=[z.multiply(w).tocsr() for z in xx]
            for alpha in (3.,30.,300.):
                m=Ridge(alpha=alpha,solver="lsqr").fit(x[0],yy[0])
                pv=m.predict(x[1])
                ridge.append((float(np.abs(pv-yy[1]).mean()),alpha,exact,pv,m.predict(x[2])))
        loss,alpha,exact,rv,rt=min(ridge,key=lambda a:a[0])
        cat=[[categorical(r,p) for r,p,_ in part] for part in samples]
        # Sort training observations chronologically for ordered categorical statistics.
        order=sorted(range(len(samples[0])),key=lambda i:samples[0][i][0]["day"])
        train=[cat[0][i] for i in order];target=yy[0][order]
        grid=[]
        for depth in (4,6):
            for reg in (3,20):
                m=CatBoostRegressor(iterations=500,depth=depth,l2_leaf_reg=reg,learning_rate=.05,loss_function="RMSE",random_seed=42,thread_count=2,verbose=False,allow_writing_files=False,has_time=True)
                m.fit(train,target,cat_features=list(range(len(train[0]))))
                pv=m.predict(cat[1])
                grid.append((float(np.abs(pv-yy[1]).mean()),depth,reg,pv,m))
        cl,depth,reg,cv,model=min(grid,key=lambda a:a[0])
        ct=model.predict(cat[2])
        # Select blend on validation only, including both pure endpoints.
        blend=min((0.,.25,.5,.75,1.),key=lambda w:float(np.abs((1-w)*rv+w*cv-yy[1]).mean()))
        bt=(1-blend)*rt+blend*ct
        delta=np.abs(ct-yy[2])-np.abs(rt-yy[2])
        days=np.asarray([r["day"] for r,_,_ in samples[2]])
        _,inv=np.unique(days,return_inverse=True)
        sums=np.bincount(inv,weights=delta);ns=np.bincount(inv)
        rng=np.random.default_rng(42)
        boot=[]
        for _ in range(1000):
            ix=rng.integers(0,len(ns),len(ns));boot.append(float(sums[ix].sum()/ns[ix].sum()))
        report[metric]={"counts":list(map(len,samples)),"ridge":{"alpha":alpha,"exactPenalty":exact,"validationMAE":loss,"testMAE":float(np.abs(rt-yy[2]).mean())},"catboost":{"depth":depth,"l2":reg,"validationMAE":cl,"testMAE":float(np.abs(ct-yy[2]).mean())},"blend":{"catboostWeight":blend,"validationMAE":float(np.abs((1-blend)*rv+blend*cv-yy[1]).mean()),"testMAE":float(np.abs(bt-yy[2]).mean())},"testDelta":float(delta.mean()),"dateClusterBootstrap95":np.quantile(boot,[.025,.975]).tolist(),"byRole":{p:float(delta[np.asarray([role==p for _,role,_ in samples[2]])].mean()) for p in ROLES}}
    return report

def run():
    root=pathlib.Path("runtime/role-nonlinear");root.mkdir(parents=True,exist_ok=True)
    db=root/"matches.sqlite";snaps=[]
    for i,src in enumerate(SOURCES):
        p=root/f"source-{i}.csv";download(src["url"],p);snaps.append(import_snapshot(p,db)["snapshot"])
    names=catalog_map(json.loads(pathlib.Path("data/champions/catalog.json").read_text()))
    with sqlite3.connect(db) as conn:
        rows,excluded=extract(conn,list(reversed(snaps)),names,dt.datetime.now(dt.timezone.utc).date().isoformat(),leagues=None)
    report={"status":"research_only","excluded":excluded,"metrics":experiment(split(rows)),"limitations":"Repeated holdout. CatBoost ordered statistics may use earlier observations from the same training date; no validation/test outcomes used in fitting. Not a causal effect or production model."}
    (root/"report.json").write_text(json.dumps(report,allow_nan=False,indent=2))
    print("ROLE_NONLINEAR_REPORT "+json.dumps(report,allow_nan=False))

if __name__=="__main__":run()
