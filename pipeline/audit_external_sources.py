"""Inspect independent public sources. Do not pool observations or publish source rows."""
import argparse
import collections
import datetime as dt
import hashlib
import json
import pathlib
import urllib.request
from download_pro import download
from pro_data import import_snapshot
import sqlite3

HF = "https://huggingface.co/datasets/gptilt/lol-esports-matches/resolve/main/games/games.parquet"
OE = "https://oracleselixir-downloadable-match-data.s3.us-east-2.amazonaws.com/2026_LoL_esports_match_data_from_OraclesElixir.csv"

def hf_audit(root):
    import pyarrow.parquet as pq
    path=root/"leaguepedia.parquet"
    with urllib.request.urlopen(urllib.request.Request(HF,headers={"User-Agent":"LOL-Strategy-Lab/0.1"}),timeout=60) as res:
        data=res.read(50*1024*1024+1)
        if len(data)>50*1024*1024 or not data.startswith(b"PAR1") or not data.endswith(b"PAR1"):
            raise ValueError("Invalid or oversized parquet")
    path.write_bytes(data)
    table=pq.read_table(path)
    expected={"game_id","datetime_utc","patch","team_blue","team_red","winner","picks_blue","picks_red"}
    # Use actual column names, report schema separately if the source changes.
    columns=table.column_names
    if not {"game_id","datetime_utc","patch","team_blue","team_red","winner"}.issubset(columns):
        raise ValueError("Unexpected Leaguepedia schema: "+str(columns))
    seen=set();counts=collections.Counter();latest=None;first=None;duplicates=0;invalid=0
    for row in table.select(["game_id","datetime_utc","patch"]).to_pylist():
        gid=row["game_id"]
        try: day=dt.date.fromisoformat(str(row["datetime_utc"])[:10])
        except ValueError: invalid+=1;continue
        if not gid: invalid+=1;continue
        if gid in seen: duplicates+=1;continue
        seen.add(gid)
        if day.year!=2026:continue
        first=day if first is None else min(first,day)
        latest=day if latest is None else max(latest,day)
        counts[str(row["patch"])]+=1
    return {"status":"downloaded_audited","source":HF,"sha256":hashlib.sha256(data).hexdigest(),"bytes":len(data),"columns":columns,"rows":table.num_rows,"unique_2026_games":sum(counts.values()),"first_2026":str(first) if first else None,"last_2026":str(latest) if latest else None,"duplicates":duplicates,"invalid":invalid,"patch_counts":dict(counts),"license":"CC BY-SA 3.0; Leaguepedia via GPTilt; raw rows retained as local research data only","note":"All tiers; not directly comparable to filtered OE records. No draft order inferred."}

def oe_audit(root):
    path=root/"oe-2026.csv"
    acquired=download(OE,path)
    db=root/"oe.sqlite"
    report=import_snapshot(path,db)
    with sqlite3.connect(db) as conn:
        first,last,n=conn.execute("SELECT min(played_at),max(played_at),count(*) FROM games WHERE snapshot=?",(report["snapshot"],)).fetchone()
    return {"status":"downloaded_audited","source":OE,"sha256":acquired["sha256"],"bytes":acquired["bytes"],"first":first,"last":last,"games":n,"import_report":report,"note":"Candidate original distribution URL; provenance not independently authenticated."}

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--out",default="runtime/source-audit/report.json")
    a=p.parse_args();out=pathlib.Path(a.out);root=out.parent;root.mkdir(parents=True,exist_ok=True)
    result={"generated_at":dt.datetime.now(dt.timezone.utc).isoformat(),"sources":{},"merged":False}
    for name,fn in [("oracle_elixir_candidate",oe_audit),("leaguepedia_gptilt",hf_audit)]:
        try: result["sources"][name]=fn(root)
        except Exception as e:result["sources"][name]={"status":"failed","error":str(e)[:500]}
    out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
    print(json.dumps(result,ensure_ascii=False))
if __name__=="__main__":main()
