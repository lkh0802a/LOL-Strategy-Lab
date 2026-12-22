"""Compare frozen history and daily prospective updates on matched cohorts."""
import collections
import datetime as dt
import json
import pathlib
import sqlite3
import numpy as np
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import LogisticRegression
from temporal_draft import build
from process_backtest import extract,features
from competitive_backtest import role_policy
from competitive_sample import catalog_map
from state_backtest import split,scores
from build_pro_baseline import SOURCES,LEAGUES
from download_pro import download
from pro_data import import_snapshot

def run():
    root=pathlib.Path("runtime/temporal-draft");root.mkdir(parents=True,exist_ok=True)
    catalog=json.loads(pathlib.Path("data/champions/catalog.json").read_text())
    db=root/"matches.sqlite";snaps=[]
    for i,src in enumerate(SOURCES):
        p=root/f"source-{i}.csv";download(src["url"],p)
        snaps.append(import_snapshot(p,db)["snapshot"])
    with sqlite3.connect(db) as conn:
        rows,excluded=extract(conn,list(reversed(snaps)),catalog_map(catalog),dt.datetime.now(dt.timezone.utc).date().isoformat(),leagues=None)
    parts=split(rows);y=[np.asarray([r["y"] for r in part]) for part in parts]
    if min(map(len,parts))<100 or any(len(set(z))<2 for z in y):raise ValueError("Insufficient cohort")
    policy=role_policy(parts[0]);cutoff=min(r["day"] for r in parts[1])
    static=[[{str(k):v for k,v in features(r,"player",policy).items()} for r in part] for part in parts]
    families={"dynamic":("side","team","player"),
        "champion":("side","team","player","champ","champ_support"),
        "patch":("side","team","player","champ","champ_support","patch","patch_support"),
        "full":("side","team","player","champ","champ_support","patch","patch_support","familiarity","familiarity_support","matchup","matchup_support")}
    def evaluate(model,xx):
        out={}
        for i,label in ((1,"validation"),(2,"test")):
            p=model.predict_proba(xx[i])[:,1];out[label]={}
            for group in ("all","top","other"):
                mask=np.asarray([group=="all" or (r["region"] in LEAGUES)==(group=="top") for r in parts[i]])
                if mask.any():out[label][group]=scores(y[i][mask],p[mask])
        return out
    def fit_grid(fs):
        vec=DictVectorizer()
        xx=[vec.fit_transform(fs[0]),vec.transform(fs[1]),vec.transform(fs[2])]
        candidates=[]
        for C in (.001,.01,.1,1.,10.):
            m=LogisticRegression(C=C,max_iter=2000).fit(xx[0],y[0])
            if max(m.n_iter_)>=m.max_iter:continue
            loss=scores(y[1],m.predict_proba(xx[1])[:,1])["logLoss"]
            candidates.append((loss,C,m))
        if not candidates:raise ValueError("No converged model")
        loss,C,m=min(candidates,key=lambda x:x[0])
        return {"C":C,**evaluate(m,xx)}
    baseline=fit_grid(static)
    report={"counts":list(map(len,parts)),"excluded":excluded,"static":baseline,"protocols":{},
        "limitations":"Repeated exploratory holdout. Dynamic residuals are associations, not causal effects. Daily updates assume earlier dates have fully reported outcomes. Frozen history stops before validation."}
    for protocol in ("frozen","prospective"):
        candidates=collections.defaultdict(list)
        for h in (30,90,180):
            history=build(rows,h,freeze_day=cutoff if protocol=="frozen" else None)
            for mode,names in families.items():
                fs=[[{k:(float(np.log1p(history[r["id"]][k])) if k.endswith("_support") else history[r["id"]][k]) for k in names} for r in part] for part in parts]
                for prefix,source in (("","dynamic"),("hybrid_","static")):
                    data=fs if not prefix else [[{**s,**f} for s,f in zip(a,b)] for a,b in zip(static,fs)]
                    res=fit_grid(data);res["halfLife"]=h
                    candidates[prefix+mode].append(res)
        report["protocols"][protocol]={}
        for mode,options in candidates.items():
            best=min(options,key=lambda z:z["validation"]["all"]["logLoss"])
            report["protocols"][protocol][mode]={"selected":best,"validationGrid":[{"halfLife":z["halfLife"],"C":z["C"],"logLoss":z["validation"]["all"]["logLoss"]} for z in options]}
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2))
    print("TEMPORAL_REPORT "+json.dumps(report,ensure_ascii=False,allow_nan=False))
if __name__=="__main__":run()
