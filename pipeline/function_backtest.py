"""Exploratory function proxies; never interpret lexical matches as confirmed abilities."""
import collections
import datetime as dt
import json
import pathlib
import sqlite3
import numpy as np
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import LogisticRegression, Ridge
from champion_mechanics import collect
from mechanics_candidates import extract as candidates
from process_backtest import extract, finite, features
from competitive_backtest import ROLES, role_policy
from competitive_sample import catalog_map
from state_backtest import split, scores, state_vector, STATE
from build_pro_baseline import SOURCES, LEAGUES
from download_pro import download
from pro_data import import_snapshot

def run():
    root=pathlib.Path("runtime/function-backtest");root.mkdir(parents=True,exist_ok=True)
    catalog=json.loads(pathlib.Path("data/champions/catalog.json").read_text())
    collect(catalog["patch"],root/"mechanics.json")
    evidence=candidates(json.loads((root/"mechanics.json").read_text()))
    names={str(c["key"]):c["name"] for c in catalog["champions"]}
    funcs=collections.defaultdict(set)
    for e in evidence["candidates"]: funcs[names[e["championKey"]]].add(e["feature"])
    db=root/"matches.sqlite"; snaps=[]
    for i,src in enumerate(SOURCES):
        p=root/f"source-{i}.csv";download(src["url"],p)
        snaps.append(import_snapshot(p,db)["snapshot"])
    with sqlite3.connect(db) as conn:
        rows,excluded=extract(conn,list(reversed(snaps)),catalog_map(catalog),dt.datetime.now(dt.timezone.utc).date().isoformat(),leagues=None)
    parts=split(rows); policy=role_policy(parts[0])
    known=set(names.values())
    missing=sorted({c for r in rows for side in ("B","R") for c in r[side] if c not in known})
    if missing: raise ValueError("Unmapped champions: "+str(missing))
    def draft(r,mode):
        f={str(k):v for k,v in features(r,"player",policy).items()}
        if mode=="identity": return {str(k):v for k,v in features(r,"champion",policy).items()}
        if mode=="player": return f
        counts={}
        for side,sign in (("B",1),("R",-1)):
            count=collections.Counter()
            for role,c in zip(ROLES,r[side]):
                for k in funcs[c]:
                    f[f"role:{role}:{k}"]=f.get(f"role:{role}:{k}",0)+sign
                    count[k]+=1
            counts[side]=count
            for k,v in count.items(): f["count:"+k]=f.get("count:"+k,0)+sign*v
            if mode=="relations":
                keys=sorted(count)
                for i,k in enumerate(keys):
                    for j in keys[i:]:
                        v=count[k]*(count[k]-1)/2 if k==j else count[k]*count[j]
                        f[f"pair:{k}:{j}"]=f.get(f"pair:{k}:{j}",0)+sign*v
        if mode=="relations":
            for k,a in counts["B"].items():
                for j,b in counts["R"].items():
                    f[f"opposed:{k}:{j}"]=f.get(f"opposed:{k}:{j}",0)+a*b
                    f[f"opposed:{j}:{k}"]=f.get(f"opposed:{j}:{k}",0)-a*b
        return f
    report={"counts":list(map(len,parts)),"excluded":excluded,"catalogPatch":catalog["patch"],
        "coveredChampions":len([v for v in funcs.values() if v]),"models":{},
        "limitations":"Current-patch lexical proxies applied retrospectively; no causal or production claims; repeated holdout."}
    for mode in ("player","identity","functions","relations"):
        vec=DictVectorizer()
        x=vec.fit_transform([draft(r,mode) for r in parts[0]])
        model=LogisticRegression(C=.1,max_iter=2000).fit(x,[r["y"] for r in parts[0]])
        res={"converged":bool(max(model.n_iter_)<model.max_iter),"features":x.shape[1]}
        for label,part in zip(("validation","test"),parts[1:]):
            res[label]={}
            for group in ("all","top","other"):
                subset=[r for r in part if group=="all" or (r["region"] in LEAGUES)==(group=="top")]
                if not subset:continue
                res[label][group]=scores(np.asarray([r["y"] for r in subset]),model.predict_proba(vec.transform([draft(r,mode) for r in subset]))[:,1])
        res["process"]={}
        for target in ("gold10","gold15","goldDelta15to20","xp15","cs15","dragons","towers"):
            y=np.asarray([r["targets"].get(target) if finite(r["targets"].get(target)) else np.nan for r in parts[0]])
            keep=np.isfinite(y)
            if keep.sum()<100:continue
            reg=Ridge(alpha=30).fit(x[keep],y[keep])
            res["process"][target]={}
            for label,part in zip(("validation","test"),parts[1:]):
                subset=[r for r in part if finite(r["targets"].get(target))]
                if subset:
                    pred=reg.predict(vec.transform([draft(r,mode) for r in subset]))
                    res["process"][target][label]={"n":len(subset),"mae":float(np.mean(abs(pred-np.asarray([r["targets"][target] for r in subset]))))}
        report["models"][mode]=res
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2))
    print("FUNCTION_REPORT "+json.dumps(report,ensure_ascii=False,allow_nan=False))
if __name__=="__main__":run()
