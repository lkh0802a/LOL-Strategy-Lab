"""Regime-aware objective modeling; plate counts changed meaning in patch 26.1."""
import json
import pathlib
import numpy as np
from chaincc_process_backtest import load
from temporal_draft import build
from strategic_process_backtest import fit_reg

RULE_SOURCE="https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-1-notes/"

def cap(r):
    major=int(r["patch"].split(".")[0])
    if major in (14,15,24,25):return 15
    if major in (16,26) and r["day"][:4]=="2026":return 45
    return None

def run():
    root=pathlib.Path("runtime/plate-regime")
    rows,sources,bad,annual=load(root)
    history=build(rows,180,delay_days=3)
    usable=[r for r in rows if cap(r) is not None and r["targets"].get("turretplates") is not None and abs(r["targets"]["turretplates"])<=cap(r) and all(r["targets"].get(k) is not None for k in ("gold15","xp15","cs15"))]
    parts=[[r for r in usable if r["day"]<"2026-02-23"],
           [r for r in usable if "2026-02-23"<=r["day"]<"2026-05-23" and cap(r)==45],
           [r for r in usable if r["day"]>="2026-05-23" and cap(r)==45]]
    new_train=[r for r in parts[0] if cap(r)==45]
    if min(len(new_train),len(parts[1]),len(parts[2]))<100:raise ValueError("Insufficient permanent-plating cohort")
    result={"sourceRule":RULE_SOURCE,"sources":sources,"counts":list(map(len,parts)),"newRegimeTrain":len(new_train),"models":{},
        "limitations":"New regime has a different mechanic and game-long opportunity; dividing by maximum plate count does not make eras strategically equivalent. Pooled and new-only use identical 2026 validation/test. Actual 15-minute state used only in conditional model. Date split reused, no causal inference."}
    for mode in ("context","strategy","observed15"):
        def f(r):
            h=history[r["id"]];v=[h[k] for k in ("side","team","player")]
            if mode!="context":v.extend(h[k] for k in ("champ","patch","matchup","familiarity"))
            if mode=="observed15":v.extend(r["targets"][k]/s for k,s in (("gold15",3000),("xp15",3000),("cs15",50)))
            return v
        result["models"][mode]={}
        for protocol in ("pooled_raw","pooled_fraction","new_regime_only"):
            cohort=[new_train,*parts[1:]] if protocol=="new_regime_only" else parts
            x=[np.array([f(r) for r in p]) for p in cohort]
            y=[np.array([r["targets"]["turretplates"]/(cap(r)/45 if protocol=="pooled_fraction" else 1) for r in p]) for p in cohort]
            result["models"][mode][protocol]=fit_reg(x,y)
    (root/"report.json").write_text(json.dumps(result,ensure_ascii=False,allow_nan=False,indent=2))
    print("PLATE_REGIME_REPORT "+json.dumps({k:v for k,v in result.items() if k!="sources"},allow_nan=False))
if __name__=="__main__":run()
