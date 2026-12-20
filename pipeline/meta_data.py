"""Descriptive pre-cutoff pro champion observations, not a tier or predictive model."""
import argparse
import collections
import datetime as dt
import json
import pathlib
import sqlite3
from champion_data import mapping,normalize_name,valid_version

ROLES={"top","jng","mid","bot","sup"}

def summarize(db_path,snapshot,league,patch,version,before,aliases=None):
    if not league or not patch:
        raise ValueError("Explicit league and match patch required")
    valid_version(version)
    if version.rsplit(".",1)[0]!=patch:
        raise ValueError("Match and catalog patches differ; ambiguous legacy patches are unsupported")
    cutoff=dt.datetime.fromisoformat(before.replace("Z","+00:00"))
    if cutoff.tzinfo is not None:
        raise ValueError("Use a timezone-naive cutoff consistent with timezone-naive OE source timestamps")
    counts=collections.defaultdict(lambda:{"games":0,"wins":0,"draft_picks":0,"draft_bans":0,"roles":collections.Counter()})
    unmatched=collections.Counter()
    excluded=collections.Counter()
    samples=0
    full_draft=0
    with sqlite3.connect(db_path) as db:
        if not db.execute("SELECT 1 FROM snapshots WHERE id=?",(snapshot,)).fetchone():
            raise ValueError("Unknown snapshot")
        names=mapping(db,version,aliases)
        catalog={key:{"riot_id":rid,"name_en":en,"name_ko":ko} for key,rid,en,ko in db.execute("SELECT champion_key,riot_id,name_en,name_ko FROM champions WHERE version=?",(version,))}
        games=db.execute("SELECT game_key,played_at,winner,draft_json FROM games WHERE snapshot=? AND league=? AND patch=?",(snapshot,league,patch))
        for gid,date,winner,draft in games:
            when=dt.datetime.fromisoformat(date)
            if when.tzinfo is not None:
                excluded["timezone_mismatch"]+=1
                continue
            if when>=cutoff:
                excluded["at_or_after_cutoff"]+=1
                continue
            obs=db.execute("SELECT side,position,champion FROM observations WHERE snapshot=? AND game_key=? AND position<>'team'",(snapshot,gid)).fetchall()
            if len(obs)!=10 or any(pos not in ROLES or side not in {"B","R"} for side,pos,_ in obs):
                excluded["incomplete_lineup"]+=1
                continue
            keys=[names.get(normalize_name(c)) if c else None for _,_,c in obs]
            if any(k is None for k in keys):
                unmatched.update(c or "(missing)" for (_,_,c),k in zip(obs,keys) if k is None)
                excluded["unmapped_lineup"]+=1
                continue
            if len(set(keys))!=10:
                excluded["duplicate_champion"]+=1
                continue
            samples+=1
            for (side,role,_),key in zip(obs,keys):
                x=counts[key];x["games"]+=1;x["wins"]+=int(side==winner);x["roles"][role]+=1
            if not draft:
                excluded["draft_unavailable"]+=1
                continue
            actions=json.loads(draft)
            action_keys=[names.get(normalize_name(c)) if c else None for c in actions]
            if any(k is None for k in action_keys):
                unmatched.update(c or "(missing)" for c,k in zip(actions,action_keys) if k is None)
                excluded["unmapped_draft"]+=1
                continue
            if len(action_keys)!=20 or len(set(action_keys))!=20:
                excluded["invalid_draft"]+=1
                continue
            pickkeys=action_keys[6:12]+action_keys[16:20]
            if set(pickkeys)!=set(keys):
                excluded["draft_lineup_mismatch"]+=1
                continue
            full_draft+=1
            for i,key in enumerate(action_keys):
                counts[key]["draft_bans" if i<6 or 12<=i<16 else "draft_picks"]+=1
    rows=[]
    for key,x in counts.items():
        n=x["games"]
        rows.append({"champion_key":key,**catalog[key],**x,"roles":dict(x["roles"]),
                     "lineup_pick_rate":n/samples if samples else None,
                     "observed_win_rate":x["wins"]/n if n else None,
                     "draft_presence":(x["draft_picks"]+x["draft_bans"])/full_draft if full_draft else None})
    rows.sort(key=lambda x:(-x["games"],x["champion_key"]))
    return {"snapshot":snapshot,"league":league,"patch":patch,"catalog_version":version,"before_exclusive":before,
            "lineup_games":samples,"complete_draft_games":full_draft,"excluded":dict(excluded),
            "unmatched_names":dict(unmatched),"champions":rows,
            "interpretation":"observed selection and results only; not strength, causal effect or calibrated win probability"}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--db",default="runtime/pro.sqlite")
    for key in ("snapshot","league","patch","version","before","out"):
        p.add_argument("--"+key,required=True)
    p.add_argument("--aliases",help="Reviewed exact source name to Riot numeric ID JSON")
    a=p.parse_args()
    aliases=json.loads(pathlib.Path(a.aliases).read_text()) if a.aliases else None
    report=summarize(a.db,a.snapshot,a.league,a.patch,a.version,a.before,aliases)
    out=pathlib.Path(a.out);out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps({k:v for k,v in report.items() if k!="champions"},ensure_ascii=False,indent=2))
if __name__=="__main__":
    main()
