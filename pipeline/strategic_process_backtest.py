"""Scoreboard proxy research, not direct measurement of 4+2 strategic functions."""
import collections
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

METRICS=("dpm","damagetakenperminute","damagemitigatedperminute","damageshare","earnedgoldshare","vspm","damagetotowers")
CTX=("side","team","player")
FULL=CTX+("shared","role","patch","matchup","familiarity")
def fit_reg(x,y):
    grid=[]
    for alpha in (.1,1.,10.,100.):
        m=Ridge(alpha=alpha,solver="lsqr").fit(x[0],y[0])
        grid.append((float(np.mean(abs(m.predict(x[1])-y[1]))),alpha,m))
    loss,a,m=min(grid,key=lambda v:v[0])
    return {"alpha":a,"validationMAE":loss,"testMAE":float(np.mean(abs(m.predict(x[2])-y[2])))}
def fit_bin(x,y):
    grid=[]
    for C in (.1,1.,10.):
        m=LogisticRegression(C=C,max_iter=2000).fit(x[0],y[0])
        if max(m.n_iter_)>=m.max_iter:continue
        grid.append((scores(y[1],m.predict_proba(x[1])[:,1])["logLoss"],C,m))
    if not grid:raise ValueError("No converged candidate")
    loss,C,m=min(grid,key=lambda v:v[0])
    return {"C":C,"validation":scores(y[1],m.predict_proba(x[1])[:,1]),"test":scores(y[2],m.predict_proba(x[2])[:,1])}

def run():
    root=pathlib.Path("runtime/strategic-process")
    rows,sources,bad,annual=load(root)
    parts=[[r for r in rows if r["day"]<"2026-02-23"],
           [r for r in rows if "2026-02-23"<=r["day"]<"2026-05-23"],
           [r for r in rows if r["day"]>="2026-05-23"]]
    win=build(rows,180,delay_days=3)
    report={"sources":sources,"counts":list(map(len,parts)),"excluded":bad,"roleProxies":{},"macro":{},"recovery":{},
        "limitations":"Retrospective repeated splits. Damage, gold shares, vision and objective totals are not engagement quality, resource efficiency, timing, lane priority or tactical opportunity. Final-scoreboard targets affected by duration, winning and allocation. Recovery events are descriptive conditional outcomes, not independent retries or coin counts. No causal interpretation."}
    for metric in METRICS:
        samples=[[(r,p,r["targets"].get(p+"_"+metric)) for r in part for p in ROLES if r["targets"].get(p+"_"+metric) is not None] for part in parts]
        n={p:[sum(role==p for _,role,_ in s) for s in samples] for p in ROLES}
        out={"counts":n,"models":{}}
        report["roleProxies"][metric]=out
        if min(v for ns in n.values() for v in ns)<100:
            out["status"]="insufficient";continue
        scales={p:max(1e-6,float(np.std([v for _,role,v in samples[0] if role==p]))) for p in ROLES}
        hist=history(rows,metric,scales)
        y=[np.array([v/scales[p] for r,p,v in s]) for s in samples]
        for mode,fields in (("context",CTX),("role",CTX+("shared","role")),("full",FULL)):
            def feat(r,p):
                h=hist[r["id"],p]
                return {"role:"+p:1.,**{k:h[k] for k in fields},**{p+":"+k:h[k] for k in fields}}
            vec=DictVectorizer();fs=[[feat(r,p) for r,p,_ in s] for s in samples]
            x=[vec.fit_transform(fs[0]),vec.transform(fs[1]),vec.transform(fs[2])]
            out["models"][mode]=fit_reg(x,y)
        out["selectedByValidation"]=min(out["models"],key=lambda k:out["models"][k]["validationMAE"])
    for target in ("dragons","towers","barons","void_grubs","turretplates","heralds","inhibitors","vspm"):
        # 15-minute state is observed, never a pregame feature. Final counts are
        # not post-15 increments because earlier objective counts are unavailable.
        cohort=[[r for r in part if all(r["targets"].get(k) is not None for k in (target,"gold15","xp15","cs15"))] for part in parts]
        out={"counts":list(map(len,cohort)),"models":{}}
        report["macro"][target]=out
        if min(map(len,cohort))<100:out["status"]="insufficient";continue
        y=[np.array([r["targets"][target] for r in p]) for p in cohort]
        def feat(r,mode):
            h=win[r["id"]]
            f=[h[k] for k in ("side","team","player")]
            if mode!="context":f.extend(h[k] for k in ("champ","patch","matchup","familiarity"))
            if mode=="observed15":f.extend(r["targets"][k]/s for k,s in (("gold15",3000),("xp15",3000),("cs15",50)))
            return f
        for mode in ("context","strategy","observed15"):
            x=[np.array([feat(r,mode) for r in p]) for p in cohort]
            out["models"][mode]=fit_reg(x,y)
    # Orient all records toward the trailing side, excluding close games.
    # Targets: reduce deficit by 15, erase deficit by 15, ultimately win.
    for threshold in (500,1000,2000):
        cohort=[]
        for part in parts:
            p=[]
            for r in part:
                a=r["targets"].get("gold10");b=r["targets"].get("gold15")
                if a is None or b is None or abs(a)<threshold:continue
                sign=1 if a<0 else -1
                if any(r["targets"].get(role+"_gold10") is None for role in ROLES):continue
                p.append((r,sign,{"reduce":int(sign*b>sign*a),"erase":int(sign*b>=0),"win":r["y"] if sign==1 else 1-r["y"]}))
            cohort.append(p)
        out={"counts":list(map(len,cohort)),"events":{}}
        report["recovery"][str(threshold)]=out
        for event in ("reduce","erase","win"):
            y=[np.array([z[event] for _,_,z in p]) for p in cohort]
            e={"rates":[float(v.mean()) if len(v) else None for v in y],"models":{}}
            out["events"][event]=e
            if min(map(len,cohort))<100 or any(len(set(z))<2 for z in y):e["status"]="insufficient";continue
            def feat(r,sign,mode):
                h=win[r["id"]]
                f=[sign*r["targets"]["gold10"]/1000]
                if mode!="deficit":f.extend(sign*r["targets"][p+"_gold10"]/1000 for p in ROLES)
                if mode in ("context","strategy"):f.extend(sign*h[k] for k in ("side","team","player"))
                if mode=="strategy":f.extend(sign*h[k] for k in ("champ","patch","matchup","familiarity"))
                return f
            for mode in ("deficit","roles","context","strategy"):
                x=[np.array([feat(r,s,mode) for r,s,_ in p]) for p in cohort]
                e["models"][mode]=fit_bin(x,y)
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2))
    print("STRATEGIC_PROCESS_REPORT "+json.dumps({"counts":report["counts"],"roleProxies":{k:{"counts":v["counts"],"models":v["models"]} for k,v in report["roleProxies"].items()},"macro":report["macro"],"recovery":{k:{"counts":v["counts"],"events":{e:{"rates":z["rates"],"test":{m:a["test"]["logLoss"] for m,a in z["models"].items()}} for e,z in v["events"].items()}} for k,v in report["recovery"].items()}},allow_nan=False))
if __name__=="__main__":run()
