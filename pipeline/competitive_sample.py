"""Leaguepedia competitive sample + complete descriptive indicators and anomaly handling.

The source supplies role-ordered lineups, not observed draft order. No raw rows
or unqualified extreme win rates are published. Source scope is an explicit
competition-family allowlist, not an assertion of each player's employment.
"""
import collections
import datetime as dt
import gzip
import hashlib
import itertools
import json
import math
import pathlib
import re
from audit_external_sources import hf_audit
from champion_data import normalize_name

ROLES=("top","jng","mid","bot","sup")
# Exact first component of Leaguepedia tournament path. Unknowns remain outside.
TOP={
 "lck":"KR","lpl":"CN","lec":"EMEA","lcs":"NA","lcp":"APAC","cblol":"BR",
 "lta":"Americas","lta north":"NA","lta south":"BR","msi":"international",
 "worlds":"international","world championship":"international",
 "first stand":"international","fst":"international","pcs":"APAC","vcs":"VN",
 "ljl":"JP","lla":"LATAM","lcl":"CIS","opl":"OCE","lco":"OCE","tcl":"TR"
}
SECOND={
 "lck cl":"KR","lck challengers league":"KR","challengers korea":"KR",
 "ldl":"CN","lpl academy":"CN","nacl":"NA","na academy":"NA","lcs academy":"NA",
 "north american challengers league":"NA","lfl":"FR","lfl division 1":"FR",
 "prime league":"DACH","prm":"DACH","superliga":"ES","lvp superliga":"ES",
 "lvp sl":"ES","ultraliga":"PL","nordic league":"Nordics","nlc":"Nordics",
 "elite series":"Benelux","esports premier league":"EMEA","hitpoint masters":"CZ/SK",
 "hitpoint":"CZ/SK","greek legends league":"GR","gll":"GR",
 "pg nationals":"IT","litaly league":"IT","italian league":"IT",
 "emea masters":"EMEA","european masters":"EMEA","eu masters":"EMEA",
 "cblol academy":"BR","circuito desafiante":"BR","lta academy":"Americas",
 "pcs academy":"APAC","vcs academy":"VN","ljl academy":"JP",
 "asia masters":"APAC","world star challengers invitational":"international",
 "wsci":"international","lck academy series":"KR"
}
# Major domestic leagues with known level changes. Conservative: post-change
# competitions are separate from historic top divisions.
def classify(tournament,year):
    prefix=tournament.split("/",1)[0].strip().casefold() if isinstance(tournament,str) else ""
    if prefix in SECOND:return "development",SECOND[prefix],prefix
    if prefix in TOP:
        if re.search(r"academy|challengers|promotion|amateur|qualifier|open qualifier|division [234]",tournament,re.I):
            return None,None,prefix
        if year>=2025 and prefix in {"pcs","vcs","ljl","lla","lco","tcl"}:
            return "development",TOP[prefix],prefix
        return "top",TOP[prefix],prefix
    return None,None,prefix

def catalog_map(catalog):
    result={}
    for c in catalog["champions"]:
        for name in (c["id"],c["name"],c["nameEn"]):
            norm=normalize_name(name)
            if norm in result and result[norm]!=c["name"]:raise ValueError("ambiguous catalog")
            result[norm]=c["name"]
    return result

def patch_key(p,year):
    # Preserve the published patch identity rather than guessing a version mapping.
    if not isinstance(p,str) or not re.fullmatch(r"\d{1,2}\.\d{1,2}[a-z]?",p):return None
    a,b=p.split(".")
    return str(int(a))+"."+b.zfill(2) if b.isdigit() else str(int(a))+"."+b

def normalize(row,names,cutoff):
    try:day=dt.date.fromisoformat(str(row["datetime_utc"])[:10])
    except (ValueError,TypeError):return None,"invalid_date"
    if day.year<2020 or day>=cutoff:return None,"outside_window"
    tier,region,family=classify(row.get("tournament"),day.year)
    if tier is None:return None,"unclassified_competition"
    patch=patch_key(row.get("patch"),day.year)
    if patch is None:return None,"invalid_patch"
    blue,red,winner=(row.get(k) for k in ("team_blue","team_red","winner"))
    if not all(isinstance(x,str) and x.strip() for x in (blue,red,winner)) or blue==red or winner not in (blue,red):return None,"invalid_result"
    if not row.get("game_id") or not row.get("match_id"):return None,"missing_id"
    line=[]
    for side in ("blue","red"):
        raw=row.get("picks_"+side)
        if not isinstance(raw,list) or len(raw)!=5 or not all(isinstance(x,str) for x in raw):return None,"invalid_lineup"
        mapped=[names.get(normalize_name(x)) for x in raw]
        if None in mapped:return None,"unmapped_champion"
        line+=mapped
    if len(set(line))!=10:return None,"duplicate_champion"
    return {"id":row["game_id"],"riot_id":row.get("riot_game_id") or None,"series":row["match_id"],"day":day.isoformat(),"patch":patch,
            "tier":tier,"region":region,"family":family,"tournament":row["tournament"],"blue":blue,"red":red,"y":int(winner==blue),"B":line[:5],"R":line[5:]},None

def bucket():
    return {"games":0,"wins":0,"teams":collections.Counter(),"series":set(),"regions":set()}
def add(b,team,series,region,win):
    b["games"]+=1;b["wins"]+=win;b["teams"][team]+=1;b["series"].add(series);b["regions"].add(region)

# Operational review policy, not an estimated threshold or causal model.
# Rare means low prevalence in the current role/patch/tier, not low pair count.
POLICY={"rare_role_share":0.005,"min_scope_games_for_rare":100,
        "prior_games":20,"prior_win_rate":0.5,"low_support_games":10,
        "high_team_share":0.6,"extreme_low":0.15,"extreme_high":0.85}

def rare_role(b,scope_games,policy=POLICY):
    # There are 2 team slots for each role in every validated game.
    return scope_games>=policy["min_scope_games_for_rare"] and b["games"]/(2*scope_games)<policy["rare_role_share"]

def summarize(b,scope_games,quarantined=False,policy=POLICY):
    n=b["games"];w=b["wins"];rate=w/n
    share=max(b["teams"].values())/n
    prior=policy["prior_games"];mu=policy["prior_win_rate"]
    shrunk=(w+prior*mu)/(n+prior)
    flags=[]
    if n<policy["low_support_games"]:flags.append("low_support")
    if share>policy["high_team_share"]:flags.append("team_concentration")
    if len(b["series"])==1:flags.append("single_series")
    if rate<=policy["extreme_low"] or rate>=policy["extreme_high"]:flags.append("extreme_observed_rate")
    if quarantined:flags.append("rare_role_member")
    return {"games":n,"wins":w,"teams":len(b["teams"]),"series":len(b["series"]),"regions":len(b["regions"]),
        "scopeGames":scope_games,"maxTeamShare":share,"observedWinRate":rate,"shrunkWinRate":shrunk,
        "descriptiveRate":None if quarantined else shrunk,
        "status":"quarantined" if quarantined else "review" if flags else "descriptive",
        "flags":flags}

def aggregate(rows,emit=None):
    groups=collections.defaultdict(bucket)
    scope=collections.Counter()
    for r in rows:
        k=(r["patch"],r["tier"]);scope[k]+=1
        for side,enemy,win,team in (("B","R",r["y"],r["blue"]),("R","B",1-r["y"],r["red"])):
            line=r[side]
            for i,c in enumerate(line):
                add(groups[k+("champion",ROLES[i],c)],team,r["series"],r["region"],win)
                add(groups[k+("lane_matchup",ROLES[i],c,r[enemy][i])],team,r["series"],r["region"],win)
            for i,j in itertools.combinations(range(5),2):
                add(groups[k+("ally_pair",ROLES[i],line[i],ROLES[j],line[j])],team,r["series"],r["region"],win)
    rare={k for k,b in groups.items() if k[2]=="champion" and rare_role(b,scope[k[:2]])}
    all_rows=[];cell_counts=collections.Counter();occurrences=collections.Counter()
    statuses=collections.defaultdict(collections.Counter);status_occ=collections.defaultdict(collections.Counter)
    flags=collections.Counter();extremes=collections.Counter()
    for key,b in groups.items():
        p,t,kind,*identity=key
        base=(p,t,"champion")
        if kind=="champion":
            members=[base+tuple(identity)]
        elif kind=="lane_matchup":
            role,a,c=identity
            members=[base+(role,a),base+(role,c)]
        else:
            role,a,other,c=identity
            members=[base+(role,a),base+(other,c)]
        item={"patch":p,"tier":t,"kind":kind,"identity":identity,
              **summarize(b,scope[p,t],any(m in rare for m in members))}
        if kind=="champion":
            item["rolePickShare"]=b["games"]/(2*scope[p,t])
        cell_counts[kind]+=1;occurrences[kind]+=b["games"]
        statuses[kind][item["status"]]+=1;status_occ[kind][item["status"]]+=b["games"]
        for flag in item["flags"]:flags[kind+":"+flag]+=1
        if "extreme_observed_rate" in item["flags"]:
            extremes[kind+":raw"]+=1
            if item["shrunkWinRate"]<=POLICY["extreme_low"] or item["shrunkWinRate"]>=POLICY["extreme_high"]:extremes[kind+":after_shrinkage"]+=1
        if emit is None:all_rows.append(item)
        else:emit(item)
    return {"rows":all_rows,"scope":[{"patch":p,"tier":t,"games":n} for (p,t),n in sorted(scope.items())],
        "allCells":dict(cell_counts),"allOccurrences":dict(occurrences),
        "statusCells":{k:dict(v) for k,v in statuses.items()},
        "statusOccurrences":{k:dict(v) for k,v in status_occ.items()},
        "flagCounts":dict(flags),"extremeCounts":dict(extremes),
        "rareChampionCells":len(rare)}

def run():
    root=pathlib.Path("runtime/competitive-sample");root.mkdir(parents=True,exist_ok=True)
    source=hf_audit(root)
    import pyarrow.parquet as pq
    table=pq.read_table(root/"leaguepedia.parquet")
    names=catalog_map(json.loads(pathlib.Path("data/champions/catalog.json").read_text()))
    cutoff=dt.datetime.now(dt.timezone.utc).date()
    exclusions=collections.Counter();unknown=collections.Counter();rows=[];ids=set();riot_ids=set()
    for raw in table.to_pylist():
        row,reason=normalize(raw,names,cutoff)
        if reason:
            exclusions[reason]+=1
            if reason=="unclassified_competition":unknown[str(raw.get("tournament") or "").split("/")[0]]+=1
            continue
        if row["id"] in ids or row["riot_id"] and row["riot_id"] in riot_ids:
            exclusions["duplicate_identity"]+=1;continue
        ids.add(row["id"])
        if row["riot_id"]:riot_ids.add(row["riot_id"])
        rows.append(row)
    if not rows:raise ValueError("No eligible competitive rows")
    # Stream complete aggregates to compressed JSONL; no per-game rows published.
    with gzip.open(root/"all-indicators.jsonl.gz","wt",encoding="utf-8") as stream:
        data=aggregate(rows,lambda item:stream.write(json.dumps(item,ensure_ascii=False,separators=(",",":"))+"\n"))
    summary={"status":"descriptive_anomaly_review","source":source["source"],"sourceSha256":source["sha256"],"rawRows":table.num_rows,
     "cutoffExclusive":cutoff.isoformat(),"first":min(x["day"] for x in rows),"last":max(x["day"] for x in rows),
     "games":len(rows),"byTier":dict(collections.Counter(x["tier"] for x in rows)),
     "byYear":dict(collections.Counter(x["day"][:4] for x in rows)),
     "by2026Tier":dict(collections.Counter(x["tier"] for x in rows if x["day"].startswith("2026"))),
     "familyCounts":dict(collections.Counter(x["family"] for x in rows)),"tournaments":len({x["tournament"] for x in rows}),
     "exclusions":dict(exclusions),"largestUnclassified":unknown.most_common(25),"policy":POLICY,
     **{k:v for k,v in data.items() if k not in ("rows","scope")},
     "scopeCount":len(data["scope"]),"latestScopes":[x for x in data["scope"] if x["patch"].startswith("26.")],
     "limitations":"Competition-family proxy, not individual skill certification. Exact published patches, tier-separated; region pooling within tier remains confounded. Role order as documented by dataset, not draft order. All valid aggregate cells retained for audit; rare role picks and their interactions have no general descriptive rate. Small and concentrated samples flagged, not discarded. Fixed neutral shrinkage is descriptive, not a team-adjusted or causal estimate. No model retraining."}
    (root/"report.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2)+"\n")
    print("COMPETITIVE_REPORT "+json.dumps(summary,ensure_ascii=False,separators=(",",":")))
if __name__=="__main__":run()
