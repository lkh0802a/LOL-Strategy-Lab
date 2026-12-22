"""Audit public ChainCC gzip CSV exports; never count row totals as unique matches."""
import collections as co
import csv
import datetime as dt
import gzip
import hashlib
import json
import pathlib
import urllib.request

BASE="https://chaincc.lol/data/"
YEARS=(2024,2025,2026)

def fetch(root,year,kind):
    filename=f"chaincc-{kind}-{year}.csv.gz"
    req=urllib.request.Request(BASE+filename,headers={"User-Agent":"LOL-Strategy-Lab/0.1"})
    with urllib.request.urlopen(req,timeout=90) as res:
        raw=res.read(40*1024*1024+1)
    if not raw.startswith(b"\x1f\x8b") or len(raw)>40*1024*1024:raise ValueError("Invalid gzip "+filename)
    path=root/filename;path.write_bytes(raw)
    return path,{"url":BASE+filename,"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}

def read(path):
    with gzip.open(path,"rt",encoding="utf-8-sig",newline="") as f:
        reader=csv.DictReader(f)
        fields=reader.fieldnames
        if not fields or not {"game_id","side"}<=set(fields):raise ValueError("Missing keys")
        groups=co.defaultdict(list);missing=co.Counter();n=0
        for row in reader:
            n+=1
            if not row["game_id"]:raise ValueError("Missing game identity")
            groups[row["game_id"]].append(row)
            for k in fields:
                if row[k] in ("",None):missing[k]+=1
        return groups,{"rows":n,"fields":fields,"missing":dict(missing)}

def normalized_side(s):
    return str(s).strip().lower()

def run():
    root=pathlib.Path("runtime/chaincc-audit");root.mkdir(parents=True,exist_ok=True)
    out={"source":"https://chaincc.lol/free/data","methodology":"https://chaincc.lol/about/methodology","licenseClaim":"CC BY 4.0",
         "years":{},"limitations":"Publisher attributes historical player and draft data to Oracle's Elixir. Not independent of our existing OE data. No external data merged, no causal claim, no assumption team pick columns encode order. Mutable source files hashed at retrieval."}
    allids=set()
    for year in YEARS:
        p,pm=fetch(root,year,"players");t,tm=fetch(root,year,"teams")
        players,ps=read(p);teams,ts=read(t)
        overlap=set(players)&set(teams);bad=co.Counter();leagues=co.Counter();patches=co.Counter();dates=[];after=0
        for gid in overlap:
            a,b=players[gid],teams[gid]
            if len(a)!=10 or len(b)!=2:bad["row_count"]+=1;continue
            sa=co.Counter(normalized_side(r["side"]) for r in a)
            sb=co.Counter(normalized_side(r["side"]) for r in b)
            if len(sa)!=2 or sorted(sa.values())!=[5,5] or set(sa)!=set(sb) or sorted(sb.values())!=[1,1]:bad["side_count"]+=1;continue
            if "position" in ps["fields"]:
                for side in sa:
                    roles={r["position"] for r in a if normalized_side(r["side"])==side}
                    if len(roles)!=5 or "" in roles:break
                else:roles=None
                if roles is not None:bad["position_count"]+=1;continue
            if gid in allids:bad["cross_year_duplicate"]+=1;continue
            allids.add(gid)
            r=b[0]
            leagues[r.get("league") or "(missing)"]+=1
            patches[r.get("patch") or "(missing)"]+=1
            rawdate=r.get("date") or r.get("game_date") or r.get("played_at")
            if rawdate:
                try:
                    day=dt.date.fromisoformat(rawdate[:10]).isoformat()
                    dates.append(day);after+=int(day>"2026-05-22")
                except ValueError:bad["unparsed_date"]+=1
        out["years"][str(year)]={"players":{**pm,**ps},"teams":{**tm,**ts},"playerGames":len(players),"teamGames":len(teams),
            "joinedGameIds":len(overlap),"validStructuralGames":sum(leagues.values()),"issues":dict(bad),
            "firstDate":min(dates,default=None),"lastDate":max(dates,default=None),"afterCurrentOE2026Cutoff":after,
            "leagues":dict(leagues),"patches":dict(patches)}
    out["uniqueStructuralGames"]=len(allids)
    (root/"report.json").write_text(json.dumps(out,ensure_ascii=False,indent=2))
    print("CHAINCC_REPORT "+json.dumps({"uniqueStructuralGames":out["uniqueStructuralGames"],"years":{y:{k:v for k,v in z.items() if k not in ("players","teams","patches")} for y,z in out["years"].items()},"playerFields":out["years"]["2026"]["players"]["fields"],"teamFields":out["years"]["2026"]["teams"]["fields"]},ensure_ascii=False))
if __name__=="__main__":run()
