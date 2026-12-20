"""Reproducible retrospective pro observations + date holdout baseline.
No external opinion labels; no claim of causal strength or current meta.
"""
import collections
import datetime as dt
import json
import pathlib
import sqlite3
from download_pro import download
from pro_data import import_snapshot
from strength_model import backtest, ROLES
from champion_data import normalize_name

SOURCES=[
 {"year":2025,"url":"https://raw.githubusercontent.com/cbplexiglass/LoL-Esports-Regional-Analyses/ff34a9f935070b7a9c9610cff423eac1fd6deddc/2025_LoL_esports_match_data_from_OraclesElixir.csv"},
 {"year":2026,"url":"https://raw.githubusercontent.com/chrisvu1007/league-of-legends-match-predictor/29838abc074d60a83c7a9638a456a2d366b5546d/data/2026_LoL_esports_match_data_from_OraclesElixir.csv"},
 {"year":2026,"url":"https://raw.githubusercontent.com/twodotone/finalLOL/192a8783278f7d1fb6e688d5525b702b8bbe6ec1/data/csv/2026_LoL_esports_match_data_from_OraclesElixir.csv"}
]
LEAGUES={"LCK","LCK Cup","LPL","LEC","LCS","LTA N","LTA S","LTA","MSI","WCS","Worlds","FST","LCP","LTA North","LTA South"}
def extract(db, snapshots, catalog, before="2026-12-20"):
    names={}
    for c in catalog["champions"]:
        for n in (c["id"],c["name"],c["nameEn"]):
            k=normalize_name(n)
            if k in names and names[k]!=c["key"]:raise ValueError("ambiguous name")
            names[k]=c["key"]
    # This catalog is a retrospective identity dictionary, NOT historical skill stats.
    counts=collections.defaultdict(lambda:{"n":0,"wins":0,"sum":collections.Counter(),"observed":collections.Counter()})
    role_counts=collections.Counter()
    by_patch=collections.Counter()
    excluded=collections.Counter();unmatched=collections.Counter()
    records=[];seen=set()
    for snapshot in snapshots:
        for gid,league,played,patch,blue,red,winner in db.execute("SELECT game_key,league,played_at,patch,blue,red,winner FROM games WHERE snapshot=? ORDER BY played_at,game_key",(snapshot,)):
            day=dt.datetime.fromisoformat(played).date().isoformat()
            if day>=before:excluded["cutoff"]+=1;continue
            if league not in LEAGUES:excluded["other_league"]+=1;continue
            if gid in seen:excluded["duplicate_game"]+=1;continue
            rows=db.execute("SELECT side,position,champion,stats_json FROM observations WHERE snapshot=? AND game_key=? AND position<>'team'",(snapshot,gid)).fetchall()
            lineup={}
            for side,role,name,stats in rows:
                key=names.get(normalize_name(name)) if name else None
                if key is None:unmatched[name or "(missing)"]+=1
                else:lineup[side,role]=(key,json.loads(stats))
            if len(rows)!=10 or set(lineup)!={(s,r) for s in ("B","R") for r in ROLES} or len({v[0] for v in lineup.values()})!=10:
                excluded["invalid_lineup"]+=1;continue
            seen.add(gid);by_patch[league,patch]+=1
            records.append({"id":gid,"day":day,"league":league,"patch":patch,"blue_team":blue,"red_team":red,"B":[lineup["B",r][0] for r in ROLES],"R":[lineup["R",r][0] for r in ROLES],"y":int(winner=="B")})
            for (side,role),(key,stats) in lineup.items():
                role_counts[key,role]+=1
                x=counts[league,patch,key,role];x["n"]+=1;x["wins"]+=int(winner==side)
                for stat in ("golddiffat10","xpdiffat10","csdiffat10","golddiffat15","xpdiffat15","csdiffat15","dpm","cspm","vspm"):
                    if stats.get(stat) is not None:
                        x["sum"][stat]+=stats[stat];x["observed"][stat]+=1
    observations=[]
    for (league,patch,key,role),x in sorted(counts.items()):
        observations.append({"league":league,"patch":patch,"champion":key,"role":role,"games":x["n"],"wins":x["wins"],"metrics":{k:{"mean":v/x["observed"][k],"n":x["observed"][k]} for k,v in x["sum"].items()}})
    return records,observations,role_counts,by_patch,excluded,unmatched

def build():
    root=pathlib.Path("runtime/pro-research");root.mkdir(parents=True,exist_ok=True)
    catalog=json.loads(pathlib.Path("data/champions/catalog.json").read_text())
    db_path=root/"matches.sqlite"; reports=[]
    for i,src in enumerate(SOURCES):
        try:
            path=root/(str(src["year"])+"-"+str(i)+".csv")
            acquired=download(src["url"],path)
            imported=import_snapshot(path,db_path)
            with sqlite3.connect(db_path) as db:
                first,last=db.execute("SELECT min(played_at),max(played_at) FROM games WHERE snapshot=?",(imported["snapshot"],)).fetchone()
            reports.append({"year":src["year"],"download":acquired,"import":imported,"first":first,"last":last})
        except (OSError,ValueError) as e:
            reports.append({"year":src["year"],"url":src["url"],"error":str(e)})
    reports.sort(key=lambda r:(r['year'],not bool(r.get('last')),r.get('last') or ''),reverse=True)
    snaps=[r["import"]["snapshot"] for r in reports if "import" in r]
    if not snaps:raise ValueError("No verified CSV source downloaded: "+json.dumps(reports))
    with sqlite3.connect(db_path) as db:
        rows,observations,roles,patches,excluded,unmatched=extract(db,snaps,catalog)
    if not rows:raise ValueError("No eligible real matches")
    days=sorted({r["day"] for r in rows})
    # Predeclared 80% unique-date split, not chosen by test accuracy.
    split=days[max(1,min(len(days)-1,int(len(days)*0.8)))]
    # Same league and patch mixture across date split is not guaranteed.
    try:
        model=backtest(rows,split,min_support=10,max_iter=1000,optimizer='lbfgs')
        metrics={k:{"test":v["test"],"converged":v["model"]["converged"]} for k,v in model["results"].items()}
        (root/"model.json").write_text(json.dumps(model,ensure_ascii=False,allow_nan=False))
        evaluation={"status":"research_only","split":split,"train":model["train_games"],"test":model["test_games"],"metrics":metrics}
    except ValueError as e:
        evaluation={"status":"unavailable","reason":str(e)}
    out=pathlib.Path("data/pro");out.mkdir(parents=True,exist_ok=True)
    report={"source":"Oracle's Elixir attributed public CSV mirrors, not verified original downloads",
        "catalogVersion":catalog["patch"],"sources":reports,"games":len(rows),"first":days[0],"last":days[-1],
        "excluded":dict(excluded),"unmatched":dict(unmatched),"leaguePatchCounts":[{"league":l,"patch":p,"games":n} for (l,p),n in sorted(patches.items())],
        "roleObservations":[{"champion":c["key"],"roles":{r:roles[c["key"],r] for r in ROLES}} for c in catalog["champions"]],
        "observations":observations,"evaluation":evaluation,
        "limitations":"Overlapping source copies deduplicated by game key; latest-ending copy first. Retrospective identity mapping; cross-patch outcome associations; not current-patch strength, not causal, not win-probability recommendation."}
    (out/"observations.json").write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,separators=(",",":"))+"\n")
    print(json.dumps({k:v for k,v in report.items() if k not in ("observations","roleObservations","leaguePatchCounts")},ensure_ascii=False))
if __name__=="__main__":build()
