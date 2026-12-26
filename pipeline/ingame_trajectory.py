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

# Exploratory, fixed before seeing results. One 15-20 interval per game.
CONCENTRATION_CUTS=(50,60,70)

def concentration_bucket():
    return {"games":0,"leaderWins":0,"widened":0,"reversed":0,
            "mainDeltaSum":0,"otherDeltaSum":0,"otherImproved":0,
            "mainImprovedOtherDeclined":0,"mainDeclinedOtherImproved":0,
            "initialLeadSum":0,"positiveGapSum":0,"negativeGapSum":0}

def concentration_add(groups,row,start,finish):
    if abs(start)<1000:return
    sign=1 if start>0 else -1
    first=[sign*int(row["stats"]["B",r]["golddiffat15"]) for r in ROLES]
    later=[sign*int(row["stats"]["B",r]["golddiffat20"]) for r in ROLES]
    positive=sum(max(0,v) for v in first)
    negative=sum(max(0,-v) for v in first)
    # Ties have no unique strongest role. Report as a separate group,
    # rather than assign a role arbitrarily.
    main=max(first);tied=first.count(main)>1
    band="1000-1999" if abs(start)<2000 else "2000-3999" if abs(start)<4000 else "4000+"
    for cutoff in CONCENTRATION_CUTS:
        form="concentrated" if main*100>=positive*cutoff else "distributed"
        if tied:form="tied_main"
        for scope in ("all","year:"+row["day"][:4],
                      "major_allowlist" if row["league"] in LEAGUES else "other_leagues"):
            k=(scope,band,cutoff,form)
            b=groups.setdefault(k,concentration_bucket())
            b["games"]+=1
            b["leaderWins"]+=int(row["winner"]==("B" if sign==1 else "R"))
            b["widened"]+=int(sign*finish>abs(start))
            b["reversed"]+=int(sign*finish<0)
            b["initialLeadSum"]+=abs(start)
            b["positiveGapSum"]+=positive
            b["negativeGapSum"]+=negative
            if not tied:
                i=first.index(main)
                main_delta=later[i]-first[i]
                other_delta=sum(later)-sum(first)-main_delta
                b["mainDeltaSum"]+=main_delta
                b["otherDeltaSum"]+=other_delta
                b["otherImproved"]+=int(other_delta>0)
                b["mainImprovedOtherDeclined"]+=int(main_delta>0 and other_delta<0)
                b["mainDeclinedOtherImproved"]+=int(main_delta<0 and other_delta>0)

def concentration_report(groups,expected):
    rows=[{"scope":scope,"initialLeadBand":band,"cutoffPercent":cut,"form":form,**b,
           "roleDeltaAvailable":form!="tied_main"}
          for (scope,band,cut,form),b in sorted(groups.items())]
    for cut in CONCENTRATION_CUTS:
        for scope_set in (["all"],["major_allowlist","other_leagues"]):
            if sum(r["games"] for r in rows if r["cutoffPercent"]==cut and r["scope"] in scope_set)!=expected:
                raise ValueError("concentration accounting")
    return {"status":"exploratory_association_only","window":"15-20","minInitialLead":1000,
            "cutoffs":list(CONCENTRATION_CUTS),"rows":rows,
            "definition":"Largest positive signed role gold gap / sum of positive signed role gold gaps at 15. Ties separate.",
            "limitations":["Not gold allocation, spending, map pressure, actual transfer or causal effect.",
                "Main role is fixed at 15, not reselected at 20. Role changes are arithmetic decomposition of total gap change.",
                "Tied main role groups have no role delta measures; zero sums must not be interpreted as observations.",
                "Initial lead bands, year and league scope are descriptive strata; composition, skill and remaining confounding are uncontrolled.",
                "Cutoff sensitivity is exploratory, not three independent tests. No strategy rating or recommendation."]}

# Follow-up exploratory comparison on the same cohort. Restrict to common
# support; the estimand is an overlap-weighted descriptive contrast.
def overlap_add(groups,row,start,finish):
    if abs(start)<1000:return
    sign=1 if start>0 else -1
    gaps=[sign*int(row["stats"]["B",r]["golddiffat15"]) for r in ROLES]
    maximum=max(gaps)
    if gaps.count(maximum)>1:return
    positive=sum(max(0,v) for v in gaps)
    negative=sum(max(0,-v) for v in gaps)
    band="1000-1999" if abs(start)<2000 else "2000-3999" if abs(start)<4000 else "4000+"
    base=(abs(start)//500,negative//500)
    extended=base+(row["day"][:4],row["league"] in LEAGUES,ROLES[gaps.index(maximum)])
    for cut in CONCENTRATION_CUTS:
        form="concentrated" if maximum*100>=positive*cut else "distributed"
        for specification,key in (("gold_only",base),("gold_year_scope_role",extended)):
            k=(cut,band,specification,key,form)
            b=groups.setdefault(k,[0,0,0])
            b[0]+=1
            b[1]+=int(row["winner"]==("B" if sign==1 else "R"))
            b[2]+=int(sign*finish>abs(start))

def overlap_report(groups,min_per_arm=5):
    results=[]
    for cut in CONCENTRATION_CUTS:
        for band in ("1000-1999","2000-3999","4000+"):
            for spec in ("gold_only","gold_year_scope_role"):
                cells={}
                for (c,b,s,key,form),counts in groups.items():
                    if (c,b,s)==(cut,band,spec):
                        cells.setdefault(key,{})[form]=counts
                total=[0,0]; eligible=[0,0]; weighted=[[0.0,0.0],[0.0,0.0]]
                weight=0; matched=0
                for cell in cells.values():
                    a,b=(cell.get(f,[0,0,0]) for f in ("concentrated","distributed"))
                    total[0]+=a[0];total[1]+=b[0]
                    if min(a[0],b[0])<min_per_arm:continue
                    matched+=1
                    w=min(a[0],b[0]);weight+=w
                    for i,arm in enumerate((a,b)):
                        eligible[i]+=arm[0]
                        for j in (0,1):weighted[i][j]+=w*arm[j+1]/arm[0]
                rates=[[x/weight if weight else None for x in arm] for arm in weighted]
                results.append({"cutoffPercent":cut,"initialLeadBand":band,"specification":spec,
                    "totalByArm":total,"retainedByArm":eligible,"matchedStrata":matched,"weightSum":weight,
                    "winRateByArm":[a[0] for a in rates],"widenedRateByArm":[a[1] for a in rates],
                    "winDifference":rates[0][0]-rates[1][0] if weight else None,
                    "widenedDifference":rates[0][1]-rates[1][1] if weight else None})
    return {"status":"exploratory_overlap_association_only","minPerArm":min_per_arm,
        "armOrder":["concentrated","distributed"],"rows":results,
        "limitations":["500-gold bins for initial net lead and total negative role gaps; residual differences remain.",
            "Extended strata add year, major-league scope and strongest role, not exact patch, team skill or composition.",
            "Only cells with minimum counts in both groups contribute, weighted by smaller arm size; targets differ by specification.",
            "Ties excluded. Same historical cohort as discovery; not independent validation, causal allocation effect or recommendation."]}

def summarize(rows,replay_ids=frozenset()):
    # One initial-leading side per game/window, not two pseudo-independent teams.
    seen=set()
    coverage={f"{a}-{b}":collections.Counter() for a,b in WINDOWS}
    cohorts={}
    cases={}
    concentration={}
    overlap={}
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
            if a==15 and b==20:
                concentration_add(concentration,row,start,finish)
                overlap_add(overlap,row,start,finish)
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
    expected=cohorts.get(("15-20","all",1000),bucket())["initialLeaders"]
    concentration_result=concentration_report(concentration,expected)
    return {"status":"descriptive_resource_trajectory_only","uniqueGames":len(seen),
            "concentration":concentration_result,"concentrationOverlap":overlap_report(overlap),"thresholds":list(THRESHOLDS),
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
    print(json.dumps({"concentrationPrimary":[r for r in report["concentration"]["rows"] if r["scope"]=="all" and r["cutoffPercent"]==60],"concentrationSensitivity":[r for r in report["concentration"]["rows"] if r["scope"]=="all" and r["cutoffPercent"]!=60]},ensure_ascii=False))
    print(json.dumps({"concentrationOverlap":report["concentrationOverlap"]},ensure_ascii=False))
    print(json.dumps({"uniqueGames":report["uniqueGames"],"coverage":report["coverage"],"allLeagueCohorts":[x for x in report["cohorts"] if x["scope"]=="all"],"reviewQueue":report["reviewQueue"]},ensure_ascii=False))
if __name__=="__main__":run()
