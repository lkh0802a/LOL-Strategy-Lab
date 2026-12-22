"""Pregame resource trajectories on matched 10/15/20-minute cohorts.
Conditional on all three snapshots being observed; not an unconditional forecast.
"""
import datetime as dt
import json
import pathlib
import sqlite3
import numpy as np
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import Ridge
from process_backtest import extract, finite
from competitive_backtest import ROLES
from competitive_sample import catalog_map
from state_backtest import split
from build_pro_baseline import SOURCES
from download_pro import download
from pro_data import import_snapshot
from role_power_bundle import row_features

HORIZONS=(10,15,20)
MODES=("role","hierarchical","interaction")

def experiment(parts):
    report={}
    for metric in ("gold","xp","cs"):
        samples=[]
        coverage=[]
        for part in parts:
            eligible=[(r,role,[r["targets"].get(f"{role}_{metric}{t}") for t in HORIZONS]) for r in part for role in ROLES]
            keep=[(r,role,y) for r,role,y in eligible if all(finite(v) for v in y)]
            coverage.append({"eligible":len(eligible),"complete":len(keep)})
            samples.append(keep)
        if any(sum(role==p for _,p,_ in part)<50 for part in samples for role in ROLES):
            report[metric]={"status":"insufficient","coverage":coverage}
            continue
        scales={role:np.maximum(1.,np.std([y for _,p,y in samples[0] if p==role],axis=0)) for role in ROLES}
        yy=[np.asarray([np.asarray(y)/scales[role] for _,role,y in part]) for part in samples]
        results={}
        for mode in MODES:
            vec=DictVectorizer()
            xx=[vec.fit_transform([row_features(r,role,mode) for r,role,_ in samples[0]])]
            xx.extend(vec.transform([row_features(r,role,mode) for r,role,_ in part]) for part in samples[1:])
            weights=np.asarray([0.5 if k.startswith(("playerRoleChamp:","rolePair:")) else 1. for k in vec.get_feature_names_out()])
            xx=[x.multiply(weights).tocsr() for x in xx]
            candidates=[]
            for alpha in (30.,300.):
                model=Ridge(alpha=alpha,solver="lsqr").fit(xx[0],yy[0])
                loss=float(np.abs(model.predict(xx[1])-yy[1]).mean())
                candidates.append((loss,alpha,model))
            loss,alpha,model=min(candidates,key=lambda x:x[0])
            pred=model.predict(xx[2])
            raw_scale=np.asarray([scales[role] for _,role,_ in samples[2]])
            raw_pred=pred*raw_scale
            raw_actual=yy[2]*raw_scale
            roles={}
            for role in ROLES:
                keep=np.asarray([p==role for _,p,_ in samples[2]])
                a,b=raw_actual[keep],raw_pred[keep]
                roles[role]={"n":int(keep.sum()),"levelMAE":np.abs(a-b).mean(axis=0).tolist(),
                    "changeMAE":np.abs(np.diff(a,axis=1)-np.diff(b,axis=1)).mean(axis=0).tolist(),
                    "zeroChangeMAE":np.abs(np.diff(a,axis=1)).mean(axis=0).tolist()}
            results[mode]={"alpha":alpha,"validationNormalizedMAE":loss,
                "testNormalizedMAE":float(np.abs(pred-yy[2]).mean()),"roles":roles}
        report[metric]={"status":"exploratory","coverage":coverage,"models":results,
            "selectedByValidation":min(results,key=lambda m:results[m]["validationNormalizedMAE"])}
    return report

def run():
    root=pathlib.Path("runtime/role-time");root.mkdir(parents=True,exist_ok=True)
    db=root/"matches.sqlite";snaps=[]
    for i,src in enumerate(SOURCES):
        p=root/f"source-{i}.csv";download(src["url"],p)
        snaps.append(import_snapshot(p,db)["snapshot"])
    names=catalog_map(json.loads(pathlib.Path("data/champions/catalog.json").read_text()))
    with sqlite3.connect(db) as conn:
        rows,excluded=extract(conn,list(reversed(snaps)),names,dt.datetime.now(dt.timezone.utc).date().isoformat(),leagues=None)
    parts=split(rows)
    report={"status":"research_only","horizons":HORIZONS,"counts":list(map(len,parts)),"excluded":excluded,
        "metrics":experiment(parts),"limitations":"Matched complete snapshots select games with available later data. Repeated holdout; resource trajectories are not total power or causal growth. No extrapolation beyond 20 minutes."}
    (root/"report.json").write_text(json.dumps(report,allow_nan=False,indent=2))
    print("ROLE_TIME_REPORT "+json.dumps(report,allow_nan=False))

if __name__=="__main__":run()
