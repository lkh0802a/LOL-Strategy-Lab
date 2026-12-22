"""Separate pregame resource predictions and in-game conditional conversion.
No causal interpretation of scoreboards or observed outcomes."""
import datetime as dt
import json
import pathlib
import numpy as np
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import Ridge,LogisticRegression
from chaincc_process_backtest import load
from competitive_backtest import ROLES
from temporal_draft import build
from process_history import history
from state_backtest import scores
from process_export import export_metric

METRICS=("gold10","gold15","xp15","cs15","goldDelta")
FAMILIES={"context":("side","team","player"),
    "shared":("side","team","player","shared"),
    "role":("side","team","player","shared","role"),
    "full":("side","team","player","shared","role","patch","matchup","familiarity")}

def run():
    root=pathlib.Path("runtime/target-process")
    rows,sources,bad,annual=load(root)
    for r in rows:
        for role in ROLES:
            a=r["targets"][role+"_gold10"];b=r["targets"][role+"_gold15"]
            r["targets"][role+"_goldDelta"]=None if a is None or b is None else b-a
    parts=[[r for r in rows if r["day"]<"2026-02-23"],
           [r for r in rows if "2026-02-23"<=r["day"]<"2026-05-23"],
           [r for r in rows if r["day"]>="2026-05-23"]]
    win=build(rows,180,delay_days=3)
    report={"sources":sources,"counts":list(map(len,parts)),"excluded":bad,"targets":{},"conversion":{},
        "limitations":"Fixed historical splits reused; no independent confirmation. Target histories use train-period scale and 3-day delayed results; train-scale is a fixed retrospective preprocessing constant, not a live historical estimate. In-game conditional models use measured 10/15-minute state and are never pregame predictors. Scoreboard differences are not causal mechanics, lane priority, or true conversion opportunities."}
    exported={}
    asof=dt.datetime.now(dt.timezone.utc).date().isoformat()
    for metric in METRICS:
        samples=[[(r,role,r["targets"][role+"_"+metric]) for r in part for role in ROLES if r["targets"][role+"_"+metric] is not None] for part in parts]
        scales={role:max(1.,float(np.std([v for r,p,v in samples[0] if p==role]))) for role in ROLES}
        yy=[np.array([v/scales[p] for r,p,v in part]) for part in samples]
        out={"scale":scales,"counts":list(map(len,samples)),"models":{}}
        hist,snapshot=history(rows,metric,scales,snapshot_day=asof)
        packs={}
        def feat(r,role,mode):
            base={"role:"+role:1.}
            if mode=="win_proxy":
                h=win[r["id"]]
                fields=("side","team","player","champ","patch","matchup","familiarity")
            else:
                h=hist[r["id"],role];fields=FAMILIES[mode]
            for k in fields:
                base[k]=h[k];base[role+":"+k]=h[k]
            return base
        for mode in ("win_proxy",*FAMILIES):
            vec=DictVectorizer();fs=[[feat(r,p,mode) for r,p,v in part] for part in samples]
            xx=[vec.fit_transform(fs[0]),vec.transform(fs[1]),vec.transform(fs[2])]
            grid=[]
            for alpha in (.1,1.,10.,100.):
                m=Ridge(alpha=alpha,solver="lsqr").fit(xx[0],yy[0])
                pv=m.predict(xx[1]);grid.append((float(np.mean(abs(pv-yy[1]))),alpha,m))
            loss,alpha,m=min(grid,key=lambda z:z[0]);pred=m.predict(xx[2]);err=abs(pred-yy[2])
            if mode!="win_proxy":packs[mode]=(vec,m)
            out["models"][mode]={"alpha":alpha,"validationMAE":loss,"testMAE":float(err.mean()),
                "byRole":{role:float(err[np.array([p==role for r,p,v in samples[2]])].mean()*scales[role]) for role in ROLES}}
        out["selectedByValidation"]=min(out["models"],key=lambda m:out["models"][m]["validationMAE"])
        selected=min(packs,key=lambda m:out["models"][m]["validationMAE"])
        vec,m=packs[selected]
        exported[metric]=export_metric(snapshot,asof,scales,vec,m,selected,FAMILIES[selected],out["models"][selected]["byRole"],sorted(rows,key=lambda r:r["day"]))
        report["targets"][metric]=out
    # In-game forecast of next observed state and eventual outcome; distinct from draft.
    statekeys=[role+"_"+metric+str(t) for role in ROLES for metric in ("gold","xp","cs") for t in (10,15)]
    complete=[[r for r in p if all(r["targets"][k] is not None for k in statekeys)] for p in parts]
    if min(map(len,complete))<100:raise ValueError("Insufficient complete states")
    scale={k:max(1.,float(np.std([r["targets"][k] for r in complete[0]]))) for k in statekeys}
    def state(r,t,mode):
        h=win[r["id"]]
        f=[r["targets"][metric+str(t)]/max(1.,sum(scale[role+"_"+metric+str(t)] for role in ROLES)) for metric in ("gold","xp","cs")]
        if mode in ("roles","roles_context","roles_strategy"):f.extend(r["targets"][k]/scale[k] for k in statekeys if k.endswith(str(t)))
        if mode in ("roles_context","roles_strategy"):f.extend(h[k] for k in ("side","team","player"))
        if mode=="roles_strategy":f.extend(h[k] for k in ("champ","patch","matchup","familiarity"))
        return f
    for t in (10,15):
        ys=[np.array([r["y"] for r in p]) for p in complete]
        target={}
        for mode in ("aggregate","roles","roles_context","roles_strategy"):
            x=[np.array([state(r,t,mode) for r in p]) for p in complete]
            grid=[]
            for C in (.1,1.,10.):
                m=LogisticRegression(C=C,max_iter=2000).fit(x[0],ys[0])
                if max(m.n_iter_)>=m.max_iter:continue
                grid.append((scores(ys[1],m.predict_proba(x[1])[:,1])["logLoss"],C,m))
            if not grid:raise ValueError("No converged model")
            loss,C,m=min(grid,key=lambda z:z[0])
            target[mode]={"C":C,"validationLogLoss":loss,"testLogLoss":scores(ys[2],m.predict_proba(x[2])[:,1])["logLoss"]}
        report["conversion"][str(t)+"_win"]=target
    y=[np.array([r["targets"]["gold15"]-r["targets"]["gold10"] for r in p]) for p in complete]
    report["conversion"]["gold10to15"]={"no_change":{"validationMAE":float(abs(y[1]).mean()),"testMAE":float(abs(y[2]).mean())}}
    for mode in ("aggregate","roles","roles_context","roles_strategy"):
        x=[np.array([state(r,10,mode) for r in p]) for p in complete];grid=[]
        for alpha in (.1,1.,10.,100.):
            m=Ridge(alpha=alpha).fit(x[0],y[0])
            grid.append((float(abs(m.predict(x[1])-y[1]).mean()),alpha,m))
        loss,alpha,m=min(grid,key=lambda z:z[0])
        report["conversion"]["gold10to15"][mode]={"alpha":alpha,"validationMAE":loss,"testMAE":float(abs(m.predict(x[2])-y[2]).mean())}
    report["completeStateCounts"]=list(map(len,complete))
    bundle={"schema":1,"status":"research_only","scope":"neutral_context","asOf":asof,"sourceThrough":max(r["day"] for r in rows),"delayDays":3,
        "trainedThrough":max(r["day"] for r in parts[0]),"validatedThrough":max(r["day"] for r in parts[1]),
        "patches":sorted({r["day"][:4]+":"+r["patch"] for r in rows}),"champions":sorted({c for r in rows for side in ("B","R") for c in r[side]}),
        "metrics":exported,"sources":sources,"limitations":"Neutral context sets team/player/familiarity to zero; this is not a validated equal-skill causal model. Historical associations, not a recommendation. Test MAE measured with full context; not an uncertainty interval for neutral estimates."}
    (root/"process-bundle.json").write_text(json.dumps(bundle,ensure_ascii=False,allow_nan=False,separators=(",",":")))
    print("PROCESS_EXPORT_REPORT "+json.dumps({"asOf":asof,"sourceThrough":bundle["sourceThrough"],"metrics":{k:{"mode":v["mode"],"entries":len(v["entries"])} for k,v in exported.items()}}))
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2))
    print("TARGET_PROCESS_REPORT "+json.dumps({"counts":report["counts"],"completeStateCounts":report["completeStateCounts"],"targets":{k:{"selected":v["selectedByValidation"],"models":{m:[z["validationMAE"],z["testMAE"]] for m,z in v["models"].items()}} for k,v in report["targets"].items()},"conversion":report["conversion"]},allow_nan=False))
if __name__=="__main__":run()
