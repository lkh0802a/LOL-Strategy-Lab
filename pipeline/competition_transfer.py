"""Level-conditioned research on Leaguepedia lineups, without individual player labels."""
import collections
import datetime as dt
import json
import pathlib
import numpy as np
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import LogisticRegression
from amateur_sample import tier_for
from competitive_sample import catalog_map,normalize
import competitive_sample as cs
from competitive_backtest import split_series
from temporal_draft import build
from state_backtest import scores
from temporal_robustness import paired
from audit_external_sources import hf_audit

TIERS=("top","development","regional_lower","academy_mixed","amateur","amateur_mixed","collegiate","open_qualifier")

def load(root):
    import pyarrow.parquet as pq
    source=hf_audit(root)
    table=pq.read_table(root/"leaguepedia.parquet")
    names=catalog_map(json.loads(pathlib.Path("data/champions/catalog.json").read_text()))
    cutoff=dt.datetime.now(dt.timezone.utc).date()
    old=cs.classify
    cs.classify=lambda t,y:(*tier_for(t,y),str(t).split("/",1)[0].casefold())
    rows=[];ids=set();riot=set();excluded=collections.Counter()
    try:
        for raw in table.to_pylist():
            row,why=normalize(raw,names,cutoff)
            if why:excluded[why]+=1;continue
            if row["tier"] not in TIERS:excluded["unclassified"]+=1;continue
            if row["id"] in ids or (row["riot_id"] and row["riot_id"] in riot):
                excluded["duplicate"]+=1;continue
            ids.add(row["id"])
            if row["riot_id"]:riot.add(row["riot_id"])
            # No individual player IDs are available in this source.
            row["players"]={}
            # Restrict name-based team identity to the event family, avoiding
            # assumed identity across distinct leagues or regions.
            row["blue"]=row["family"]+"|"+row["blue"]
            row["red"]=row["family"]+"|"+row["red"]
            rows.append(row)
    finally:cs.classify=old
    return rows,source,dict(excluded)

def run():
    root=pathlib.Path("runtime/competition-transfer");root.mkdir(parents=True,exist_ok=True)
    rows,source,excluded=load(root)
    if not rows:raise ValueError("No rows")
    histories=build(rows,180,delay_days=3)
    local={}
    for tier in TIERS:
        cohort=[r for r in rows if r["tier"]==tier]
        if cohort:local.update(build(cohort,180,delay_days=3))
    families={"context":("side","team"),"champion":("side","team","champ"),
              "strategy":("side","team","champ","patch","matchup")}
    def f(r,mode):
        h=histories[r["id"]];l=local[r["id"]];tier=r["tier"]
        if mode in families:return {k:h[k] for k in families[mode]}
        z={k:h[k] for k in families["strategy"]}
        z["tier:"+tier]=1.
        for k in families["strategy"]:
            z["tier:"+tier+":"+k]=h[k]
            if mode=="adapted":z["local:"+k]=l[k]
        return z
    report={"source":source["source"],"sourceSha256":source["sha256"],"games":len(rows),"excluded":excluded,
            "byTier":dict(collections.Counter(r["tier"] for r in rows)),"windows":{},
            "limitations":"Event tier is not individual skill. Historical name-based team IDs scoped by family; no player familiarity or game process. Pooled versus tier-local decayed associations with 3-day delay. Repeated retrospective results, no causal claim. Not cross-source merged."}
    for name,valid,test in (("historical","2022-01-01","2024-01-01"),("recent","2026-04-01","2026-07-01")):
        parts,cross=split_series(rows,valid,test)
        train,val,testrows=(parts[k] for k in ("train","validation","test"))
        y=np.asarray([r["y"] for r in train]);vy=np.asarray([r["y"] for r in val]);ty=np.asarray([r["y"] for r in testrows])
        if min(map(len,(train,val,testrows)))<100:raise ValueError("Insufficient window")
        out={"counts":list(map(len,(train,val,testrows))),"boundaryGamesExcluded":cross,
             "tierCounts":{k:dict(collections.Counter(r["tier"] for r in p)) for k,p in parts.items()},"models":{}}
        predictions={}
        for mode in ("context","champion","strategy","conditioned","adapted"):
            vec=DictVectorizer()
            x=vec.fit_transform([f(r,mode) for r in train])
            vx=vec.transform([f(r,mode) for r in val]);tx=vec.transform([f(r,mode) for r in testrows])
            grid=[]
            for C in (.1,1.,10.):
                m=LogisticRegression(C=C,max_iter=2000).fit(x,y)
                if max(m.n_iter_)>=m.max_iter:continue
                pv=m.predict_proba(vx)[:,1];grid.append((scores(vy,pv)["logLoss"],C,m,pv))
            if not grid:raise ValueError("No converged "+mode)
            _,C,m,pv=min(grid,key=lambda a:a[0])
            pt=m.predict_proba(tx)[:,1]
            predictions[mode]=pt
            result={"C":C,"validation":scores(vy,pv),"test":scores(ty,pt),"tiers":{}}
            for tier in TIERS:
                mask=np.asarray([r["tier"]==tier for r in testrows])
                if mask.sum()<100:
                    result["tiers"][tier]={"games":int(mask.sum()),"status":"insufficient"};continue
                subset=[r for r in testrows if r["tier"]==tier]
                result["tiers"][tier]={**scores(ty[mask],pt[mask]),"vsContext":paired(ty[mask],pt[mask],predictions["context"][mask],subset)}
            out["models"][mode]=result
        report["windows"][name]=out
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2))
    compact={k:{"counts":v["counts"],"tierCounts":v["tierCounts"],"models":{m:{"validation":z["validation"]["logLoss"],"test":z["test"]["logLoss"],"tiers":{t:{"games":a["games"],"logLoss":a.get("logLoss"),"delta":a.get("vsContext",{}).get("deltaLogLoss")} for t,a in z["tiers"].items()}} for m,z in v["models"].items()}} for k,v in report["windows"].items()}
    print("TRANSFER_REPORT "+json.dumps({"games":len(rows),"byTier":report["byTier"],"windows":compact},allow_nan=False))
if __name__=="__main__":run()
