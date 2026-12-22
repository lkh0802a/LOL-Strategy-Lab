"""Retrospective robustness; no independent future holdout or causal claim."""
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

def losses(y,p):
    p=np.clip(np.asarray(p),1e-12,1-1e-12)
    return -y*np.log(p)-(1-y)*np.log1p(-p)

def paired(y,p,base,rows):
    d=losses(y,p)-losses(y,base)
    groups={}
    for i,r in enumerate(rows):
        day=dt.date.fromisoformat(r["day"])
        key=day.toordinal()//7
        groups.setdefault(key,[]).append(i)
    sums=np.asarray([d[ix].sum() for ix in groups.values()])
    counts=np.asarray([len(ix) for ix in groups.values()])
    rng=np.random.default_rng(20261222)
    sample=rng.integers(0,len(sums),size=(2000,len(sums)))
    draws=sums[sample].sum(axis=1)/counts[sample].sum(axis=1)
    return {"deltaLogLoss":float(d.mean()),"weekBlockInterval95":np.quantile(draws,[.025,.975]).tolist(),"weeks":len(groups)}

def run():
    root=pathlib.Path("runtime/temporal-robustness");root.mkdir(parents=True,exist_ok=True)
    catalog=json.loads(pathlib.Path("data/champions/catalog.json").read_text())
    db=root/"matches.sqlite";snaps=[]
    for i,src in enumerate(SOURCES):
        p=root/f"source-{i}.csv";download(src["url"],p)
        snaps.append(import_snapshot(p,db)["snapshot"])
    with sqlite3.connect(db) as conn:
        rows,excluded=extract(conn,list(reversed(snaps)),catalog_map(catalog),dt.datetime.now(dt.timezone.utc).date().isoformat(),leagues=None)
    original=split(rows)
    dates=sorted({r["day"] for r in rows})
    folds=[]
    for fraction in (.4,.6,.8):
        a=dates[int(len(dates)*fraction)]
        b=dates[int(len(dates)*(fraction+.199))] if fraction<.8 else "9999-12-31"
        folds.append((str(fraction),[r for r in rows if r["day"]<a],[r for r in rows if a<=r["day"]<b]))
    folds.append(("original_test",original[0],original[2]))
    families={"context":("side","team","player"),"champion":("side","team","player","champ","champ_support"),
        "support_only":("side","team","player","champ_support","patch_support","familiarity_support","matchup_support"),
        "effects_only":("side","team","player","champ","patch","familiarity","matchup"),
        "full":("side","team","player","champ","champ_support","patch","patch_support","familiarity","familiarity_support","matchup","matchup_support")}
    report={"excluded":excluded,"folds":{},"limitations":"Fixed prior research settings; overlapping retrospective evaluation, not new holdout. Week-block intervals are descriptive, no multiple comparison adjustment; delayed outcome simulations do not prove historical feed availability."}
    def train_predict(a,b,y,mode,C):
        v=DictVectorizer();x=v.fit_transform(a)
        m=LogisticRegression(C=C,max_iter=2000).fit(x,y)
        if max(m.n_iter_)>=m.max_iter:raise ValueError("Nonconvergent "+mode)
        return m.predict_proba(v.transform(b))[:,1]
    histories={d:build(rows,180,delay_days=d) for d in (1,3,7)}
    for name,train,test in folds:
        if min(len(train),len(test))<100:raise ValueError("Insufficient fold")
        y=np.asarray([r["y"] for r in train]);z=np.asarray([r["y"] for r in test])
        policy=role_policy(train)
        def static(part):return [{str(k):v for k,v in features(r,"player",policy).items()} for r in part]
        baseline=train_predict(static(train),static(test),y,"static",.1)
        out={"counts":[len(train),len(test)],"testFirst":min(r["day"] for r in test),"testLast":max(r["day"] for r in test),"static":scores(z,baseline),"delays":{}}
        for delay,history in histories.items():
            predictions={}
            for mode,fields in families.items():
                def fs(part):return [{k:float(np.log1p(history[r["id"]][k])) if k.endswith("_support") else history[r["id"]][k] for k in fields} for r in part]
                predictions[mode]=train_predict(fs(train),fs(test),y,mode,1. if mode=="context" else 10.)
            result={}
            for mode,p in predictions.items():
                group={}
                for groupname in ("all","top","other"):
                    mask=np.asarray([groupname=="all" or (r["region"] in LEAGUES)==(groupname=="top") for r in test])
                    if mask.any():group[groupname]=scores(z[mask],p[mask])
                result[mode]={"scores":group,"vsStatic":paired(z,p,baseline,test),"vsContext":paired(z,p,predictions["context"],test)}
            out["delays"][str(delay)]=result
        report["folds"][name]=out
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2))
    # Compact log avoids truncation; complete report remains an artifact.
    compact={k:{"counts":v["counts"],"static":v["static"]["logLoss"],"delays":{d:{m:{"logLoss":z["scores"]["all"]["logLoss"],"vsContext":z["vsContext"]} for m,z in a.items()} for d,a in v["delays"].items()}} for k,v in report["folds"].items()}
    print("ROBUST_REPORT "+json.dumps(compact,allow_nan=False))
if __name__=="__main__":run()
