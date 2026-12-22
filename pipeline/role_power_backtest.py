"""Pregame prediction of role-relative 15-minute resources; not causal lane strength."""
import datetime as dt
import json
import pathlib
import sqlite3
import numpy as np
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import Ridge
from process_backtest import extract,features,finite
from competitive_backtest import ROLES,role_policy
from competitive_sample import catalog_map
from state_backtest import split
from build_pro_baseline import SOURCES
from download_pro import download
from pro_data import import_snapshot

def run():
    root=pathlib.Path("runtime/role-power");root.mkdir(parents=True,exist_ok=True)
    catalog=json.loads(pathlib.Path("data/champions/catalog.json").read_text())
    db=root/"matches.sqlite";snaps=[]
    for i,src in enumerate(SOURCES):
        p=root/f"source-{i}.csv";download(src["url"],p)
        snaps.append(import_snapshot(p,db)["snapshot"])
    with sqlite3.connect(db) as conn:
        rows,excluded=extract(conn,list(reversed(snaps)),catalog_map(catalog),dt.datetime.now(dt.timezone.utc).date().isoformat(),leagues=None)
    parts=split(rows);policy=role_policy(parts[0])
    report={"counts":list(map(len,parts)),"excluded":excluded,"metrics":{},
            "limitations":"Role-relative resource differentials reflect team allocation, opponent, play, and champion effects. Not pure lane ability or causal swap gain. No actual pick order. Repeated holdout."}
    for metric in ("gold","xp","cs"):
        samples=[[(r,i,role,float(r["targets"][f"{role}_{metric}15"])) for r in part for i,role in enumerate(ROLES) if finite(r["targets"].get(f"{role}_{metric}15"))] for part in parts]
        scale={}
        for role in ROLES:
            z=np.asarray([v for _,_,p,v in samples[0] if p==role])
            if len(z)<100:raise ValueError("Insufficient role observations")
            scale[role]=max(1.,float(np.std(z)))
        yy=[np.asarray([v/scale[role] for _,_,role,v in part]) for part in samples]
        def row_features(item,mode):
            r,i,role,_=item
            f={str(k):v for k,v in features(r,"player",policy).items()}
            f["role:"+role]=1.
            for side,sign in (("B",1),("R",-1)):
                c=r[side][i]
                pid=r["players"].get((side,role))
                if pid:f["focalPlayer:"+role+":"+pid]=sign
                if mode!="context":f["champ:"+c]=sign
                if mode in ("role","patch","matchup"):f["roleChamp:"+role+":"+c]=sign
                if mode in ("patch","matchup"):f["patchRoleChamp:"+r["day"][:4]+":"+r["patch"]+":"+role+":"+c]=sign
            if mode=="matchup":
                b,a=r["B"][i],r["R"][i];lo,hi=sorted((b,a))
                f["matchup:"+role+":"+lo+":"+hi]=1. if b==lo else -1.
            return f
        result={}
        for mode in ("context","shared","role","patch","matchup"):
            vec=DictVectorizer()
            xx=[vec.fit_transform([row_features(x,mode) for x in samples[0]])]
            xx.extend(vec.transform([row_features(x,mode) for x in p]) for p in samples[1:])
            candidates=[]
            for alpha in (3.,30.,300.):
                m=Ridge(alpha=alpha,solver="lsqr").fit(xx[0],yy[0])
                pred=m.predict(xx[1]);loss=float(np.mean(abs(pred-yy[1])))
                candidates.append((loss,alpha,m))
            loss,alpha,m=min(candidates,key=lambda a:a[0])
            result[mode]={"alpha":alpha,"validationNormalizedMAE":loss}
            for i,label in ((1,"validation"),(2,"test")):
                error=abs(m.predict(xx[i])-yy[i])
                by_role={}
                for role in ROLES:
                    keep=np.asarray([p==role for _,_,p,_ in samples[i]])
                    if keep.any():by_role[role]={"n":int(keep.sum()),"mae":float(error[keep].mean()*scale[role])}
                result[mode][label]={"normalizedMAE":float(error.mean()),"role":by_role}
        report["metrics"][metric]={"scale":scale,"models":result}
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2))
    print("ROLE_POWER_REPORT "+json.dumps({k:{m:{"validation":z["validationNormalizedMAE"],"test":z["test"]} for m,z in v["models"].items()} for k,v in report["metrics"].items()},allow_nan=False))
if __name__=="__main__":run()
