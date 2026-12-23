"""Descriptive landmark trajectories; not observed actions or causal validation."""
import collections
import json
import math
import pathlib
import sqlite3
from build_pro_baseline import SOURCES, LEAGUES
from download_pro import download
from pro_data import import_snapshot

ROLES=("top","jng","mid","bot","sup")
WINDOWS=((10,15),(15,20))
THRESHOLDS=(0,1000,2000)
CUTOFF="2026-12-20"
CATEGORIES=("widened","unchanged","narrowed","tied","reversed")

def numeric(v):
    return isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v)

def gap(stats,minute):
    """Check both signed role gaps and absolute gold; absence is not zero."""
    total=0
    for role in ROLES:
        b,r=stats.get(("B",role),{}),stats.get(("R",role),{})
        x,y=b.get(f"golddiffat{minute}"),r.get(f"golddiffat{minute}")
        a,z=b.get(f"goldat{minute}"),r.get(f"goldat{minute}")
        if not all(numeric(v) for v in (x,y,a,z)):
            return None,"missing_gold"
        if min(a,z)<0 or any(v!=int(v) for v in (x,y,a,z)) or abs(x+y)>1e-5 or abs(a-z-x)>1e-5:
            return None,"inconsistent_gold"
        total+=int(x)
    return total,None

def duration(stats):
    a,b=(stats.get((s,"team"),{}).get("gamelength") for s in ("B","R"))
    if not numeric(a) or not numeric(b):
        return None,"missing_duration"
    if a!=b or a<=0 or a!=int(a):
        return None,"inconsistent_duration"
    return int(a),None

def classify(start,finish,threshold):
    if start==0 or abs(start)<threshold:
        return None
    sign=1 if start>0 else -1
    final=sign*finish
    if final<0:return "reversed"
    if final==0:return "tied"
    if final>abs(start):return "widened"
    if final==abs(start):return "unchanged"
    return "narrowed"

def bucket():
    return {"eligibleGames":0,"noInitialLeadAtThreshold":0,"initialLeaders":0,"leaderWins":0,
            "categories":{c:{"games":0,"leaderWins":0} for c in CATEGORIES}}

def add(b,start,finish,winner,threshold):
    b["eligibleGames"]+=1
    category=classify(start,finish,threshold)
    if category is None:
        b["noInitialLeadAtThreshold"]+=1
        return
    won=int((start>0 and winner=="B") or (start<0 and winner=="R"))
    b["initialLeaders"]+=1
    b["leaderWins"]+=won
    b["categories"][category]["games"]+=1
    b["categories"][category]["leaderWins"]+=won

def summarize(rows,replay_ids=frozenset()):
    # One initial-leading side per game/window, not two pseudo-independent teams.
    seen=set()
    coverage={f"{a}-{b}":collections.Counter() for a,b in WINDOWS}
    cohorts={}
    cases={}
    for row in rows:
        gid=row["id"]
        if gid in seen:raise ValueError("duplicate game in analysis input")
        seen.add(gid)
        if row["winner"] not in ("B","R"):raise ValueError("invalid winner")
        stats=row["stats"]
        length,err=duration(stats)
        for a,b in WINDOWS:
            window=f"{a}-{b}"
            c=coverage[window];c["inputGames"]+=1
            if err:c[err]+=1;continue
            if length<b*60:c["ended_before_landmark"]+=1;continue
            start,e1=gap(stats,a);finish,e2=gap(stats,b)
            if e1 or e2:c[e1 or e2]+=1;continue
            c["eligibleGames"]+=1
            labels=("all","major_allowlist" if row["league"] in LEAGUES else "other_leagues",
                    "league:"+row["league"],"year:"+row["day"][:4])
            for label in labels:
                for threshold in THRESHOLDS:
                    k=(window,label,threshold)
                    if k not in cohorts:cohorts[k]=bucket()
                    add(cohorts[k],start,finish,row["winner"],threshold)
            # A reproducible review queue, not a representative sample or proof of
            # the underlying play. Only use IDs already published in replay index.
            category=classify(start,finish,1000)
            if gid in replay_ids and category:
                k=(window,category)
                item={"id":gid,"league":row["league"],"day":row["day"],"patch":row["patch"],"window":window,
                      "category":category,"initialLeader":"B" if start>0 else "R"}
                old=cases.get(k)
                if old is None or (item["day"],item["id"])>(old["day"],old["id"]):cases[k]=item
    for c in coverage.values():
        if c["inputGames"]!=sum(v for k,v in c.items() if k!="inputGames"):raise ValueError("coverage accounting")
    for v in cohorts.values():
        if v["eligibleGames"]!=v["initialLeaders"]+v["noInitialLeadAtThreshold"] or v["initialLeaders"]!=sum(x["games"] for x in v["categories"].values()) or v["leaderWins"]!=sum(x["leaderWins"] for x in v["categories"].values()):
            raise ValueError("cohort accounting")
    return {"status":"descriptive_resource_trajectory_only","uniqueGames":len(seen),"thresholds":list(THRESHOLDS),
            "coverage":{k:dict(v) for k,v in coverage.items()},
            "cohorts":[{"window":w,"scope":s,"threshold":t,**v} for (w,s,t),v in sorted(cohorts.items())],
            "reviewQueue":[cases[k] for k in sorted(cases)],
            "limitations":["Gold gap is a resource measure, not effective power.",
                "Windows overlap within games; do not pool as independent observations.",
                "Only games surviving to both landmarks with consistent complete gold data enter each window.",
                "No actions, vision, cooldowns, choices, intentions, or counterfactual outcomes observed.",
                "Reversal and narrowing are descriptive outcomes, not evidence of specific successful strategies.",
                "Other leagues are not a verified amateur or development classification. No causal effects or strategy ratings."]}

def records(db,snaps):
    seen=set()
    for snap in snaps:
        for gid,league,played,patch,winner in db.execute("SELECT game_key,league,played_at,patch,winner FROM games WHERE snapshot=? ORDER BY played_at,game_key",(snap,)):
            if gid in seen or played[:10]>=CUTOFF:continue
            seen.add(gid)
            stats={(s,r):json.loads(raw) for s,r,raw in db.execute("SELECT side,position,stats_json FROM observations WHERE snapshot=? AND game_key=?",(snap,gid))}
            yield {"id":gid,"league":league,"day":played[:10],"patch":patch,"winner":winner,"stats":stats}

def run():
    root=pathlib.Path("runtime/ingame-trajectory")
    root.mkdir(parents=True,exist_ok=True)
    db_path=root/"matches.sqlite"
    sources=[]
    # Fail rather than silently treat a failed source as an exhaustive cohort.
    for i,src in enumerate(SOURCES):
        dest=root/(str(i)+".csv")
        downloaded=download(src["url"],dest)
        imported=import_snapshot(dest,db_path)
        if downloaded["sha256"]!=imported["snapshot"]:raise ValueError("source identity mismatch")
        with sqlite3.connect(db_path) as db:
            first,last=db.execute("SELECT min(played_at),max(played_at) FROM games WHERE snapshot=?",(imported["snapshot"],)).fetchone()
        if not last:raise ValueError("source has no accepted games")
        sources.append({"url":src["url"],"sha256":downloaded["sha256"],"games":imported["games"],"first":first,"last":last,"rejectedGames":imported["rejected_games"]})
    snaps=[x["sha256"] for x in sorted(sources,key=lambda x:x["last"],reverse=True)]
    replay_ids={r["id"] for r in json.loads(pathlib.Path("data/pro/replays.json").read_text())}
    with sqlite3.connect(db_path) as db:
        report=summarize(records(db,snaps),replay_ids)
    if not report["uniqueGames"] or any(not report["coverage"][f"{a}-{b}"].get("eligibleGames") for a,b in WINDOWS):
        raise ValueError("empty eligible landmark cohort")
    report.update({"sources":sources,"cutoffExclusive":CUTOFF,"sourceAttribution":"Oracle's Elixir attributed pinned public CSV mirrors","majorLeagueAllowlist":sorted(LEAGUES)})
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2)+"\n",encoding="utf8")
    print(json.dumps({"uniqueGames":report["uniqueGames"],"coverage":report["coverage"],"allLeagueCohorts":[x for x in report["cohorts"] if x["scope"]=="all"],"reviewQueue":report["reviewQueue"]},ensure_ascii=False))
if __name__=="__main__":run()
