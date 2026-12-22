"""Historical cohort-specific transfer evaluation. No claim of current amateur meta."""
import collections
import json
import pathlib
import numpy as np
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import LogisticRegression
from competition_transfer import load
from competitive_backtest import split_series
from temporal_draft import build
from temporal_robustness import paired
from state_backtest import scores

TARGETS=("amateur","amateur_mixed","collegiate","academy_mixed","regional_lower")
CONTEXT=("side","team")
STRATEGY=("champ","patch","matchup")

def run():
    root=pathlib.Path("runtime/amateur-transfer");root.mkdir(parents=True,exist_ok=True)
    rows,source,excluded=load(root)
    pooled=build(rows,180,delay_days=3)
    local={}
    for tier in {r["tier"] for r in rows}:
        local.update(build([r for r in rows if r["tier"]==tier],180,delay_days=3))
    report={"sourceSha256":source["sha256"],"games":len(rows),"excluded":excluded,"cohorts":{},
        "limitations":"Historical cohort-specific chronological splits, prequential updates with 3-day delay; dates differ across cohorts. No player identifiers, causal effects, or independent prospective trial. Cohort-specific intervals descriptive."}
    for tier in TARGETS:
        cohort=[r for r in rows if r["tier"]==tier]
        dates=sorted({r["day"] for r in cohort})
        if len(dates)<10:
            report["cohorts"][tier]={"status":"insufficient_dates","games":len(cohort)}
            continue
        valid=dates[int(.6*len(dates))];test=dates[int(.8*len(dates))]
        parts,cross=split_series(rows,valid,test)
        global_train=parts["train"]
        train,val,holdout=([r for r in parts[k] if r["tier"]==tier] for k in ("train","validation","test"))
        result={"counts":list(map(len,(train,val,holdout))),"pooledTrain":len(global_train),
                "validationStart":valid,"testStart":test,"boundaryGamesExcludedAllTiers":cross}
        report["cohorts"][tier]=result
        if min(map(len,(train,val,holdout)))<20 or any(len({r["y"] for r in part})<2 for part in (train,val,holdout)):
            result["status"]="insufficient";continue
        result["status"]="evaluated";result["models"]={}
        vy=np.array([r["y"] for r in val]);ty=np.array([r["y"] for r in holdout])
        def feat(r,mode):
            h=pooled[r["id"]];l=local[r["id"]]
            f={k:h[k] for k in CONTEXT}
            if mode!="context":f.update({k:h[k] for k in STRATEGY})
            if mode=="adapted":f.update({"local:"+k:l[k] for k in STRATEGY})
            return f
        predictions={}
        for name,mode,tr in (("pooled_context","context",global_train),("pooled_strategy","strategy",global_train),
                             ("local_context","context",train),("local_strategy","strategy",train),
                             ("pooled_adapted","adapted",global_train),("local_adapted","adapted",train)):
            vec=DictVectorizer()
            x=vec.fit_transform([feat(r,mode) for r in tr]);y=np.array([r["y"] for r in tr])
            vx=vec.transform([feat(r,mode) for r in val]);tx=vec.transform([feat(r,mode) for r in holdout])
            grid=[]
            for C in (.1,1.,10.):
                m=LogisticRegression(C=C,max_iter=2000).fit(x,y)
                if max(m.n_iter_)>=m.max_iter:continue
                pv=m.predict_proba(vx)[:,1]
                grid.append((scores(vy,pv)["logLoss"],C,m,pv))
            if not grid:raise ValueError("No converged candidate "+tier+" "+name)
            _,C,m,pv=min(grid,key=lambda t:t[0])
            pt=m.predict_proba(tx)[:,1];predictions[name]=pt
            result["models"][name]={"C":C,"validation":scores(vy,pv),"test":scores(ty,pt),
                "vsPooledContext":paired(ty,pt,predictions["pooled_context"],holdout)}
        chosen=min(result["models"],key=lambda k:result["models"][k]["validation"]["logLoss"])
        result["selectedByValidation"]=chosen
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2))
    print("AMATEUR_TRANSFER_REPORT "+json.dumps({k:{**{a:b for a,b in v.items() if a!="models"},"models":{m:[z["validation"]["logLoss"],z["test"]["logLoss"]] for m,z in v.get("models",{}).items()}} for k,v in report["cohorts"].items()},allow_nan=False))
if __name__=="__main__":run()
