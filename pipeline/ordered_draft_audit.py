"""Pinned external draft audit; no raw source records published or added to old game counts."""
import collections as co
import csv
import datetime as dt
import hashlib
import json
import pathlib
import urllib.request
from competitive_sample import catalog_map
from champion_data import normalize_name
from audit_external_sources import hf_audit
from amateur_sample import tier_for

REF="447d68cd5b5e770aba90979be9efe6b0c398a724"
BASE="https://raw.githubusercontent.com/DeusExMachina1993/LoL-Draft/"+REF+"/"
EXPECTED={2020:9026,2021:10782,2022:11475,2023:9797,2024:11089,2025:11961,2026:8848}
ORDER="b1 b2 b1 b2 b1 b2 P1 P2 P2 P1 P1 P2 b2 b1 b2 b1 P2 P1 P1 P2".split()

def fetch(root,path):
    out=root/path.replace("/","_")
    with urllib.request.urlopen(urllib.request.Request(BASE+path,headers={"User-Agent":"LOL-Strategy-Lab/0.1"}),timeout=120) as res:
        data=res.read(100*1024*1024+1)
    if not data or len(data)>100*1024*1024:raise ValueError("Invalid source size "+path)
    out.write_bytes(data)
    return out,{"path":path,"sha256":hashlib.sha256(data).hexdigest(),"bytes":len(data)}

def integer(v):
    x=float(v)
    if not x.is_integer():raise ValueError("Noninteger")
    return int(x)

def check(g,rows):
    if len(rows)!=20:return None,"action_count"
    try:
        a=sorted(rows,key=lambda r:integer(r["timestamp"]))
        if [integer(r["timestamp"]) for r in a]!=list(range(20)):return None,"slot_sequence"
        first={"blue":"B","red":"R"}[g["first_side"]]
        win={"blue":"B","red":"R"}[g["winner_side"]]
        epoch=dt.datetime.fromisoformat(g["start_time_utc"]).replace(tzinfo=dt.timezone.utc).timestamp()
        out=[]
        for i,r in enumerate(a):
            code=ORDER[i];side=first if code[1]=="1" else ("R" if first=="B" else "B")
            actual={"0":"B","1":"R"}[r["user_id"].rsplit("_",1)[1]]
            kind="ban" if code[0]=="b" else "pick"
            if actual!=side or r["action_type"]!=kind or integer(r["label"])!=int(kind=="pick"):return None,"order_mismatch"
            if r["user_id"].rsplit("_",1)[0]!=g["match_id"] or r["match_id"]!=g["match_id"]:return None,"identity_mismatch"
            if integer(r["first_team"])!=int(side==first) or integer(r["team_result"])!=int(side==win):return None,"side_result_mismatch"
            if r["series_id"]!=g["series_id"] or integer(r["game_number"])!=integer(g["game_number"]):return None,"series_mismatch"
            if integer(r["patch"])!=integer(g["patch"]) or r["tournament"]!=g["tournament"] or r["draft_format"]!="td20_10.1":return None,"metadata_mismatch"
            if abs(float(r["start_time"])-epoch)>=60:return None,"time_mismatch"
            c=str(integer(r["item_id"]))
            if int(c)<=0 or r["hero_action"]!="champion_"+c+"_"+kind:return None,"invalid_champion"
            out.append((side,kind,c))
        if len({c for s,k,c in out})!=20:return None,"duplicate_action_champion"
        return out,None
    except (ValueError,KeyError,IndexError,OverflowError):return None,"invalid_field"

def match_roles(g,actions,raw,names,id_by_name):
    if raw is None:return None,"no_game_id_match"
    if str(raw["datetime_utc"])[:10]!=g["start_time_utc"][:10]:return None,"date_mismatch"
    if raw["team_blue"]!=g["blue_team"] or raw["team_red"]!=g["red_team"]:return None,"team_mismatch"
    if raw["winner"]!=g["blue_team" if g["winner_side"]=="blue" else "red_team"]:return None,"winner_mismatch"
    role={}
    for side,field in (("B","picks_blue"),("R","picks_red")):
        picks=raw.get(field)
        if not isinstance(picks,list) or len(picks)!=5:return None,"invalid_roles"
        ids=[id_by_name.get(names.get(normalize_name(c))) if isinstance(c,str) else None for c in picks]
        if None in ids or len(set(ids))!=5:return None,"unmapped_role_champion"
        if set(ids)!={c for s,k,c in actions if s==side and k=="pick"}:return None,"pick_set_mismatch"
        role[side]=ids
    return role,None

def run(return_rows=False):
    import pyarrow.parquet as pq
    root=pathlib.Path("runtime/ordered-draft");root.mkdir(parents=True,exist_ok=True)
    hf=hf_audit(root)
    catalog=json.loads(pathlib.Path("data/champions/catalog.json").read_text())
    names=catalog_map(catalog);id_by_name={c["name"]:str(c["key"]) for c in catalog["champions"]}
    hfrows={};ambiguous=set()
    for row in pq.read_table(root/"leaguepedia.parquet").to_pylist():
        gid=row["game_id"]
        if gid in hfrows:ambiguous.add(gid)
        hfrows[gid]=row
    for gid in ambiguous:hfrows.pop(gid,None)
    report={"source":BASE,"license":"CC BY-SA 4.0; Leaguepedia CC BY-SA 3.0; Riot Data Dragon champion IDs",
        "roleSource":hf["source"],"roleSourceSha256":hf["sha256"],"files":[],"years":{},"series":{},
        "limitations":"Same underlying Leaguepedia source; not independent corroboration. Exact ID joins only. Draft sequence reconstructed from recorded slots. Role data final only; no inferred intent or actual swaps. Cross-game pick repeats are descriptive, not inferred tournament rules. Missing/duplicate bans excluded from strict 20-distinct-action cohort."}
    allgames=[];ids=set();gids=set();research=[]
    for year,n in EXPECTED.items():
        gp,meta=fetch(root,f"{year}/games.csv");report["files"].append(meta)
        ap,meta=fetch(root,f"{year}/all_patches/all_patches.inter");report["files"].append(meta)
        with gp.open(encoding="utf-8-sig",newline="") as f: games=list(csv.DictReader(f))
        if len(games)!=n:raise ValueError("Release count mismatch "+str(year))
        grouped=co.defaultdict(list)
        with ap.open(encoding="utf-8-sig",newline="") as f:
            reader=csv.DictReader(f,delimiter="\t")
            for row in reader:
                a={k.split(":",1)[0]:v for k,v in row.items()}
                grouped[a["match_id"]].append(a)
        if sum(map(len,grouped.values()))!=20*n:raise ValueError("Interaction count mismatch "+str(year))
        bad=co.Counter();join=co.Counter();tiers=co.Counter();firsts=co.Counter();patch_pairs=co.Counter();joined=0;valid=0
        for g in games:
            mid,gid=g["match_id"],g["game_id"]
            if mid in ids or gid in gids:bad["duplicate_game"]+=1;continue
            ids.add(mid);gids.add(gid)
            a,why=check(g,grouped.pop(mid,[]))
            if why:bad[why]+=1;continue
            valid+=1;firsts[g["first_side"]]+=1
            raw=hfrows.get(gid)
            tier,region=tier_for(raw["tournament"],year) if raw else ("unmatched","unknown")
            tiers[tier]+=1
            roles,why=match_roles(g,a,raw,names,id_by_name)
            if why:join[why]+=1
            else:
                joined+=1
                patch_pairs[(str(raw.get("patch")),g["patch_label"])]+=1
                if return_rows:
                    family=str(raw["tournament"]).split("/",1)[0].strip().casefold()
                    research.append({"id":gid,"series":g["series_id"],"tournament":g["tournament"],
                        "game":integer(g["game_number"]),"day":g["start_time_utc"][:10],
                        "patch":str(g["patch"]),"tier":tier,"region":region,
                        "blue":family+"|"+g["blue_team"],"red":family+"|"+g["red_team"],
                        "y":int(g["winner_side"]=="blue"),"first": "B" if g["first_side"]=="blue" else "R",
                        "B":roles["B"],"R":roles["R"],"players":{},"actions":a})
            allgames.append({"series":g["series_id"],"game":integer(g["game_number"]),"day":g["start_time_utc"],"tier":tier,"actions":a})
        if grouped:bad["orphan_action_groups"]=len(grouped)
        report["years"][str(year)]={"metadataGames":n,"strictDrafts":valid,"joinedRoles":joined,"draftIssues":dict(bad),
            "joinIssues":dict(join),"firstSide":dict(firsts),"tiers":dict(tiers),
            "patchPairs":[{"roleSource":x,"draftSource":y,"games":v} for (x,y),v in patch_pairs.most_common()]}
    groups=co.defaultdict(list)
    for g in allgames:groups[g["series"]].append(g)
    series=co.defaultdict(co.Counter)
    for group in groups.values():
        group.sort(key=lambda r:r["game"]);seen=set();last=0
        for g in group:
            z=series[g["day"][:4]+":"+g["tier"]]
            if g["game"]!=last+1:z["nonconsecutive_games"]+=1;seen=set()
            picks={c for s,k,c in g["actions"] if k=="pick"}
            if g["game"]>1 and g["game"]==last+1:
                z["observed_consecutive_later_games"]+=1
                z["games_with_repeated_pick"]+=int(bool(seen&picks))
                z["repeated_pick_count"]+=len(seen&picks)
            seen|=picks;last=g["game"]
    report["series"]={k:dict(v) for k,v in series.items()}
    report["strictDrafts"]=sum(v["strictDrafts"] for v in report["years"].values())
    report["joinedRoles"]=sum(v["joinedRoles"] for v in report["years"].values())
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2))
    print("ORDERED_DRAFT_REPORT "+json.dumps({**{k:v for k,v in report.items() if k not in ("files","series","years")},"years":{y:{k:v for k,v in z.items() if k!="patchPairs"} for y,z in report["years"].items()}},ensure_ascii=False))
    if not report["joinedRoles"]:raise ValueError("No joined drafts")
    if return_rows:return research,report
if __name__=="__main__":run()
