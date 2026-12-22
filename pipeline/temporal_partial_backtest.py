"""Nested random prefixes; role-hidden and oracle comparison, not real pick order."""
import datetime as dt
import json
import pathlib
import sqlite3
import numpy as np
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import LogisticRegression
from temporal_draft import build
from draft_model_bundle import portable, probability, dump_history, Scorer
from temporal_partial import prefixes,features,PICK_COUNTS
from temporal_robustness import paired
from process_backtest import extract
from competitive_sample import catalog_map
from state_backtest import split,scores
from build_pro_baseline import SOURCES,LEAGUES
from download_pro import download
from pro_data import import_snapshot

def run():
    root=pathlib.Path("runtime/temporal-partial");root.mkdir(parents=True,exist_ok=True)
    catalog=json.loads(pathlib.Path("data/champions/catalog.json").read_text())
    db=root/"matches.sqlite";snaps=[]
    for i,src in enumerate(SOURCES):
        p=root/f"source-{i}.csv";download(src["url"],p);snaps.append(import_snapshot(p,db)["snapshot"])
    with sqlite3.connect(db) as conn:
        rows,excluded=extract(conn,list(reversed(snaps)),catalog_map(catalog),dt.datetime.now(dt.timezone.utc).date().isoformat(),leagues=None)
    parts=split(rows);y=[np.asarray([r["y"] for r in p]) for p in parts]
    if min(map(len,parts))<100 or any(len(set(z))<2 for z in y):raise ValueError("Insufficient cohort")
    report={"counts":list(map(len,parts)),"excluded":excluded,"seeds":{},"limitations":"Simulated nested prefixes; no real pick order or bans; actual final player-role roster assumed known. Role marginals are smoothed usage priors, not strategic opponent responses. Repeated exploratory holdout."}
    exported={}
    for seed in (2026,2027):
        histories={}
        def observer(r,h,day,context):
            stages=[]
            for picks,known in prefixes(r,seed):
                stages.append({"marginal":features(r,picks,h,day,context),"oracle":features(r,picks,h,day,context,known)})
            histories[r["id"]]=stages
        build(rows,180,delay_days=1,observer=observer)
        def fit(mode,idx,fields,C):
            data=[[{k:histories[r["id"]][idx][mode][k] for k in fields} for r in p] for p in parts]
            vec=DictVectorizer();x=[vec.fit_transform(data[0]),vec.transform(data[1]),vec.transform(data[2])]
            m=LogisticRegression(C=C,max_iter=2000).fit(x[0],y[0])
            if max(m.n_iter_)>=m.max_iter:raise ValueError("Nonconvergent")
            p=[m.predict_proba(x[i])[:,1] for i in (1,2)]
            pack=portable(vec,m)
            check=np.asarray([probability(pack,f) for f in data[2]])
            if not np.allclose(check,p[1],atol=1e-10,rtol=1e-10):raise ValueError("Portable prediction mismatch")
            return p,pack
        ctx=("side","team","player")
        base,_=fit("marginal",0,ctx,1.)
        stages={}
        for i,(b,a) in enumerate(PICK_COUNTS):
            results={}
            for mode in ("marginal","oracle"):
                for name,fields in (("champion",ctx+("champ",)),("full",ctx+("champ","patch","familiarity","matchup"))):
                    grid=[(C,fit(mode,i,fields,C)) for C in (1.,10.)]
                    C,(p,pack)=min(grid,key=lambda t:scores(y[1],t[1][0][0])["logLoss"])
                    if seed==2026 and mode=="marginal" and name=="full":exported[f"{b}-{a}"]=pack
                    top=np.asarray([r["region"] in LEAGUES for r in parts[2]])
                    results[mode+"_"+name]={"C":C,"validation":scores(y[1],p[0]),"test":scores(y[2],p[1]),"top":scores(y[2][top],p[1][top]),"vsContext":paired(y[2],p[1],base[1],parts[2])}
            stages[f"{b}-{a}"]=results
        report["seeds"][str(seed)]={"context":{"validation":scores(y[1],base[0]),"test":scores(y[2],base[1])},"stages":stages}
    # Research bundle: coefficients fitted on the original train split; history is
    # strictly as-of the day following the latest source match, not wall-clock freshness.
    asof=(dt.date.fromisoformat(max(r["day"] for r in rows))+dt.timedelta(days=1)).isoformat()
    _,h,side=build(rows,180,delay_days=1,snapshot_day=asof)
    bundle={"schema":1,"status":"research_only","asOf":asof,"latestMatch":max(r["day"] for r in rows),"sources":SOURCES,"catalogPatch":catalog["patch"],
        "champions":sorted({c for r in rows for s in ("B","R") for c in r[s]}),"history":dump_history(h),"sideHistory":dump_history(side),"models":exported,
        "limitations":["Repeated historical holdout","Simulated pick prefixes; no actual order or bans","No causal or deployment claim","Catalog eligibility must be supplied separately","As-of snapshot is not live"]}
    (root/"bundle.json").write_text(json.dumps(bundle,ensure_ascii=False,allow_nan=False))
    scorer=Scorer(json.loads((root/"bundle.json").read_text()))
    example={**parts[2][-1],"day":asof}
    demonstration=scorer.score(example,{"B":example["B"][:1],"R":example["R"][:1]},detail=True)
    report["bundle"]={"asOf":asof,"stages":len(exported),"demonstration":demonstration,"portableParity":"passed"}
    print("DRAFT_BUNDLE_REPORT "+json.dumps(report["bundle"],ensure_ascii=False,allow_nan=False))
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2))
    print("PARTIAL_TEMPORAL_REPORT "+json.dumps({seed:{"context":v["context"]["test"]["logLoss"],"stages":{s:{m:[z["validation"]["logLoss"],z["test"]["logLoss"],z["vsContext"]["weekBlockInterval95"]] for m,z in a.items()} for s,a in v["stages"].items()}} for seed,v in report["seeds"].items()},allow_nan=False))
if __name__=="__main__":run()
