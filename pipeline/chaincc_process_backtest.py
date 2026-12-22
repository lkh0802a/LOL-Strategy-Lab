"""Separate ChainCC cohort. No merge with Oracle's Elixir or claims of independent sources."""
import collections as co
import datetime as dt
import json
import math
import pathlib
import numpy as np
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import LogisticRegression,Ridge
from chaincc_audit import fetch,read
from competitive_sample import catalog_map,patch_key
from champion_data import normalize_name
from competitive_backtest import ROLES
from temporal_draft import build
from state_backtest import scores
from build_pro_baseline import LEAGUES

def number(v):
    try:x=float(v)
    except (ValueError,TypeError):return None
    return x if math.isfinite(x) else None
def outcome(v):
    s=str(v).strip().casefold()
    if s in ("1","1.0","win","won","victory","true","w"):return 1.
    if s in ("0","0.0","loss","lose","lost","defeat","false","l"):return 0.
    return None

def side(s):
    return {"blue":"B","red":"R","b":"B","r":"R"}.get(str(s).strip().lower())
def role(s):
    return {"top":"top","jng":"jng","jungle":"jng","mid":"mid","middle":"mid","bot":"bot","bottom":"bot","adc":"bot","sup":"sup","support":"sup"}.get(str(s).strip().lower())

def normalize(gid,p,t,names,year):
    if len(p)!=10 or len(t)!=2:return None,"row_count"
    tt={side(a["side"]):a for a in t}
    pp={(side(a["side"]),role(a["position"])):a for a in p}
    if set(tt)!={"B","R"} or set(pp)!={(s,r) for s in ("B","R") for r in ROLES}:return None,"roles"
    b,a=tt["B"],tt["R"]
    try:day=dt.date.fromisoformat(b["date"][:10])
    except ValueError:return None,"date"
    if day.year!=year or day>=dt.datetime.now(dt.timezone.utc).date():return None,"date_scope"
    if any(x["date"][:10]!=day.isoformat() or x["league"]!=b["league"] for x in p+t):return None,"metadata"
    patch=patch_key(b["patch"],year)
    if patch is None or any(patch_key(x["patch"],year)!=patch for x in p+t):return None,"patch"
    outcomes={s:outcome(x["result"]) for s,x in tt.items()}
    if set(outcomes.values())!={0.,1.}:return None,"outcomes"
    if not b["team_name"] or not a["team_name"] or b["team_name"]==a["team_name"]:return None,"teams"
    if any(x["team_name"]!=tt[s]["team_name"] or outcome(x["result"])!=outcomes[s] for (s,r),x in pp.items()):return None,"player_team_result"
    champs={(s,r):names.get(normalize_name(x["champion"])) for (s,r),x in pp.items()}
    if None in champs.values() or len(set(champs.values()))!=10:return None,"champions"
    targets={}
    for minute in (10,15):
        for metric in ("gold","xp","cs"):
            for pos in ROLES:
                v=number(pp["B",pos].get(f"{metric}at{minute}"))
                w=number(pp["R",pos].get(f"{metric}at{minute}"))
                targets[f"{pos}_{metric}{minute}"]=v-w if v is not None and w is not None and min(v,w)>=0 else None
            z=[targets[f"{pos}_{metric}{minute}"] for pos in ROLES]
            targets[f"{metric}{minute}"]=sum(z) if None not in z else None
    for k in ("dragons","towers","barons","void_grubs"):
        v,w=number(b.get(k)),number(a.get(k))
        targets[k]=v-w if v is not None and w is not None and min(v,w)>=0 else None
    # Scoreboard proxies, not observed tactical functions. Missing stays missing.
    for k in ("dpm","vspm","cspm","turretplates","killsat10","killsat15","heralds","inhibitors"):
        v,w=number(b.get(k)),number(a.get(k))
        targets[k]=v-w if v is not None and w is not None and min(v,w)>=0 else None
    for pos in ROLES:
        for k in ("dpm","damagetakenperminute","damagemitigatedperminute","damageshare","earnedgoldshare","vspm","damagetotowers"):
            v,w=number(pp["B",pos].get(k)),number(pp["R",pos].get(k))
            targets[pos+"_"+k]=v-w if v is not None and w is not None and min(v,w)>=0 else None
    # Names scoped to league; no invented persistent cross-league player ID.
    players={(s,r):b["league"]+"|"+x["playername"].strip().casefold() if x.get("playername","").strip() else None for (s,r),x in pp.items()}
    return {"id":gid,"day":day.isoformat(),"patch":patch,"region":b["league"],
        "blue":b["team_name"],"red":a["team_name"],"B":[champs["B",r] for r in ROLES],"R":[champs["R",r] for r in ROLES],
        "players":players,"y":int(outcomes["B"]),"targets":targets},None

def load(root):
    root=pathlib.Path(root);root.mkdir(parents=True,exist_ok=True)
    names=catalog_map(json.loads(pathlib.Path("data/champions/catalog.json").read_text()))
    rows=[];seen=set();bad=co.Counter();sources=[];annual=co.Counter()
    for year in (2024,2025,2026):
        p,pm=fetch(root,year,"players");t,tm=fetch(root,year,"teams");sources.extend([pm,tm])
        players,_=read(p);teams,_=read(t)
        bad["unpaired_game_id"]+=len(set(players)^set(teams))
        for gid in sorted(set(players)&set(teams)):
            if gid in seen:bad["duplicate"]+=1;continue
            row,why=normalize(gid,players[gid],teams[gid],names,year)
            if why:bad[why]+=1;continue
            seen.add(gid);rows.append(row);annual[year]+=1
    return rows,sources,dict(bad),dict(annual)

def run():
    root=pathlib.Path("runtime/chaincc-process")
    rows,sources,bad,annual=load(root)
    parts=[[r for r in rows if r["day"]<"2026-02-23"],[r for r in rows if "2026-02-23"<=r["day"]<"2026-05-23"],[r for r in rows if r["day"]>="2026-05-23"]]
    if min(map(len,parts))<100:raise ValueError("Insufficient cohort: "+str(dict(bad)))
    histories=build(rows,180,delay_days=3)
    context=("side","team","player")
    modes={"context":context,"champion":context+("champ",),"strategy":context+("champ","patch","matchup","familiarity")}
    def matrix(fields):
        return [np.array([[histories[r["id"]][k] for k in fields] for r in p]) for p in parts]
    y=[np.array([r["y"] for r in p]) for p in parts]
    report={"sources":sources,"games":len(rows),"byYear":dict(annual),"excluded":dict(bad),"counts":list(map(len,parts)),
        "testFirst":min(r["day"] for r in parts[2]),"testLast":max(r["day"] for r in parts[2]),"wins":{},"process":{},
        "limitations":"Separate mutable scoreboard source, hashes retained; no cross-source merge. Player names scoped to league, not persistent IDs. Test after old process cutoff, prequential updates with 3-day delay; no independent future trial. No 20-minute fields imputed. Same-day split; source series identity not verified."}
    for mode,fields in modes.items():
        xx=matrix(fields);grid=[]
        for C in (.1,1.,10.):
            m=LogisticRegression(C=C,max_iter=2000).fit(xx[0],y[0])
            if max(m.n_iter_)>=m.max_iter:continue
            pv=m.predict_proba(xx[1])[:,1];grid.append((scores(y[1],pv)["logLoss"],C,m,pv))
        if not grid:raise ValueError("No converged "+mode)
        _,C,m,pv=min(grid,key=lambda z:z[0])
        pt=m.predict_proba(xx[2])[:,1]
        report["wins"][mode]={"C":C,"validation":scores(y[1],pv),"test":scores(y[2],pt)}
    targetkeys=list(rows[0]["targets"])
    for k in targetkeys:
        yy=[np.array([np.nan if r["targets"][k] is None else r["targets"][k] for r in p],dtype=float) for p in parts]
        mask=[np.isfinite(z) for z in yy];counts=[int(z.sum()) for z in mask]
        out={"counts":counts,"models":{}}
        report["process"][k]=out
        if min(counts)<100:out["status"]="insufficient";continue
        for mode,fields in modes.items():
            xx=matrix(fields);grid=[]
            for alpha in (.1,1.,10.,100.):
                m=Ridge(alpha=alpha).fit(xx[0][mask[0]],yy[0][mask[0]])
                pv=m.predict(xx[1][mask[1]]);grid.append((float(np.mean(abs(pv-yy[1][mask[1]]))),alpha,m))
            loss,alpha,m=min(grid,key=lambda z:z[0])
            err=m.predict(xx[2][mask[2]])-yy[2][mask[2]]
            out["models"][mode]={"alpha":alpha,"validationMAE":loss,"testMAE":float(np.mean(abs(err))),"testRMSE":float(np.sqrt(np.mean(err**2)))}
        out["selectedByValidation"]=min(out["models"],key=lambda k:out["models"][k]["validationMAE"])
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2))
    print("CHAINCC_PROCESS_REPORT "+json.dumps({k:v for k,v in report.items() if k not in ("sources","process")}|{"process":{k:v for k,v in report["process"].items() if k in ("gold10","gold15","xp15","cs15","dragons","towers","top_gold15","jng_gold15","mid_gold15","bot_gold15","sup_gold15")}},allow_nan=False))
if __name__=="__main__":run()
