"""Export reconstructed drafts from the verified research artifact, not raw CSV."""
import datetime as dt
import json
import pathlib
import sqlite3
from build_pro_baseline import LEAGUES
from champion_data import normalize_name

def export(db_path, report_path, catalog_path, out):
    report=json.loads(pathlib.Path(report_path).read_text())
    catalog=json.loads(pathlib.Path(catalog_path).read_text())
    if catalog["patch"]!=report["catalogVersion"]:raise ValueError("Catalog mismatch")
    names={}
    for c in catalog["champions"]:
        for n in (c["name"],c["nameEn"],c["id"]):
            key=normalize_name(n)
            if key in names and names[key]!=c["name"]:raise ValueError("Ambiguous name")
            names[key]=c["name"]
    ids=[x["import"]["snapshot"] for x in report["sources"] if "import" in x]
    records=[];seen=set()
    with sqlite3.connect(db_path) as db:
        for snap in ids:
            for gid,league,date,patch,blue,red,winner,raw in db.execute("SELECT game_key,league,played_at,patch,blue,red,winner,draft_json FROM games WHERE snapshot=? AND draft_status='reconstructed_standard' ORDER BY played_at,game_key",(snap,)):
                if gid in seen or league not in LEAGUES or dt.datetime.fromisoformat(date).date().isoformat()>report["last"]:continue
                action_names=[names.get(normalize_name(x)) for x in json.loads(raw)]
                if len(action_names)!=20 or None in action_names or len(set(action_names))!=20:continue
                obs=db.execute("SELECT champion FROM observations WHERE snapshot=? AND game_key=? AND position<>'team'",(snap,gid)).fetchall()
                lineup={names.get(normalize_name(x[0])) for x in obs if x[0]}
                if len(obs)!=10 or lineup!=set(action_names[6:12]+action_names[16:20]):continue
                records.append({"id":gid,"league":league,"date":date,"patch":patch,"blue":blue,"red":red,"winner":winner,"actions":action_names,"snapshot":snap,"orderAssumption":"standard blue-first reconstructed; actual sequence and fearless format unverified"})
                seen.add(gid)
    records.sort(key=lambda r:(r["date"],r["id"]),reverse=True)
    out=pathlib.Path(out);out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(records,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf8")
    print(json.dumps({"games":len(records),"latest":records[0]["date"] if records else None,"oldest":records[-1]["date"] if records else None}))
    if not records:raise ValueError("No reconstructable records")

if __name__=="__main__":
    export("runtime/pro-research/matches.sqlite","data/pro/observations.json","data/champions/catalog.json","data/pro/replays.json")
