"""Inspect raw scoreboard fields by patch. No automatic correction or assumed unit conversion."""
import collections as co
import json
import pathlib
import numpy as np
from chaincc_audit import fetch,read
from chaincc_process_backtest import number,side,role
from competitive_backtest import ROLES

def summarize(values):
    a=np.asarray(values,dtype=float)
    if not len(a):return {"n":0}
    return {"n":len(a),"min":float(a.min()),"p01":float(np.quantile(a,.01)),"median":float(np.median(a)),
        "p95":float(np.quantile(a,.95)),"p99":float(np.quantile(a,.99)),"max":float(a.max()),
        "negative":int((a<0).sum()),"nonInteger":int((abs(a-np.round(a))>1e-8).sum())}

def run():
    root=pathlib.Path("runtime/strategic-quality");root.mkdir(parents=True,exist_ok=True)
    obj=("turretplates","opp_turretplates","towers","dragons","barons","heralds","void_grubs","inhibitors","gamelength")
    player=("dpm","damagetakenperminute","damagemitigatedperminute","damageshare","earnedgoldshare","vspm","damagetotowers")
    patch=co.defaultdict(lambda:co.defaultdict(list));missing=co.Counter();bad=co.Counter();sources=[]
    for year in (2024,2025,2026):
        p,pm=fetch(root,year,"players");t,tm=fetch(root,year,"teams");sources.extend([pm,tm])
        pp,_=read(p);tt,_=read(t)
        for gid in set(pp)&set(tt):
            players=pp[gid];teams=tt[gid]
            if len(players)!=10 or len(teams)!=2:bad["row_count"]+=1;continue
            byside={side(x["side"]):x for x in teams}
            if set(byside)!={"B","R"}:bad["team_side"]+=1;continue
            b,a=byside["B"],byside["R"]
            k=str(year)+":"+str(b["patch"])
            if a["patch"]!=b["patch"] or any(x["patch"]!=b["patch"] for x in players):bad["patch"]+=1;continue
            for row in teams:
                for f in obj:
                    v=number(row.get(f))
                    if v is None:missing[k,"team:"+f]+=1
                    else:patch[k]["team:"+f].append(v)
            x,y=number(b.get("turretplates")),number(a.get("turretplates"))
            if x is not None and y is not None:patch[k]["plateDifference"].append(x-y)
            for row in players:
                for f in player:
                    v=number(row.get(f))
                    if v is None:missing[k,"player:"+f]+=1
                    else:patch[k]["player:"+f].append(v)
            for s in ("B","R"):
                group=[x for x in players if side(x["side"])==s]
                if len(group)!=5 or {role(x["position"]) for x in group}!=set(ROLES):bad["roles"]+=1;continue
                for f in ("damageshare","earnedgoldshare"):
                    v=[number(x.get(f)) for x in group]
                    if None not in v:patch[k]["sum:"+f].append(sum(v))
                own=byside[s];opp=byside["R" if s=="B" else "B"]
                for f in ("turretplates","towers","dragons","barons","heralds","void_grubs","inhibitors"):
                    v,w=number(own.get(f)),number(opp.get("opp_"+f))
                    if v is not None and w is not None and v!=w:bad["opponent_mismatch:"+f]+=1
    report={"sources":sources,"issues":dict(bad),"patches":{k:{f:{**summarize(v),"missing":missing[k,f]} for f,v in fields.items()} for k,fields in sorted(patch.items())},
        "limitations":"Raw units not inferred from ranges alone. Patch-specific game rules and upstream schema required to justify exclusions. Opponent mismatch counters are row-level, not unique games. No data repairs performed."}
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2))
    compact={}
    for k,fields in report["patches"].items():
        compact[k]={f:{a:z[a] for a in ("n","median","p99","max","negative","nonInteger") if a in z} for f,z in fields.items() if f in ("team:turretplates","plateDifference","sum:damageshare","sum:earnedgoldshare")}
    print("STRATEGIC_QUALITY_REPORT "+json.dumps({"issues":report["issues"],"patches":compact},allow_nan=False))
if __name__=="__main__":run()
