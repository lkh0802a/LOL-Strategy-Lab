"""Store original patch-pinned Data Dragon champion detail JSON, not inferred roles."""
import argparse
import collections
import datetime as dt
import hashlib
import json
import pathlib
import re
import sqlite3
from champion_data import HOST, get_bytes, sync, valid_version

SCHEMA="""
CREATE TABLE IF NOT EXISTS champion_abilities(
 version TEXT NOT NULL, champion_key TEXT NOT NULL, language TEXT NOT NULL,
 source_url TEXT NOT NULL, source_sha256 TEXT NOT NULL, retrieved_at TEXT NOT NULL,
 payload BLOB NOT NULL,
 PRIMARY KEY(version,champion_key,language),
 FOREIGN KEY(version,champion_key) REFERENCES champions(version,champion_key)
);
"""

def decode(raw,version,riot_id,key):
    obj=json.loads(raw)
    # Individual detail JSON does not necessarily contain a top-level version.
    if obj.get("version",version)!=version or not isinstance(obj.get("data"),dict) or set(obj["data"])!={riot_id}:
        raise ValueError("Unexpected detail payload")
    row=obj["data"][riot_id]
    if row.get("id")!=riot_id or row.get("key")!=key:
        raise ValueError("Champion identity mismatch")
    spells=row.get("spells")
    if not isinstance(row.get("stats"),dict) or not isinstance(row.get("passive"),dict) or not isinstance(spells,list) or len(spells)!=4:
        raise ValueError("Unexpected detail schema")
    if any(not isinstance(s,dict) or not s.get("id") or not s.get("name") for s in spells):
        raise ValueError("Missing spell identity")
    # Keep raw unresolved placeholders; do not infer numeric effects from prose.
    return row

def sync_details(version,db_path,language="en_US",champions=None,fetch=get_bytes):
    valid_version(version)
    if language not in ("en_US","ko_KR"):
        raise ValueError("Unsupported language")
    with sqlite3.connect(db_path) as db:
        db.execute("PRAGMA foreign_keys=ON")
        roster=dict(db.execute("SELECT riot_id,champion_key FROM champions WHERE version=?",(version,)))
        if not roster:
            raise ValueError("Import the summary catalog first")
        selected=sorted(roster if champions is None else set(champions))
        if not selected or any(c not in roster or not re.fullmatch(r"[A-Za-z0-9]+",c) for c in selected):
            raise ValueError("Unknown champion ID")
        db.executescript(SCHEMA)
        report={"version":version,"language":language,"catalog_size":len(roster),"requested":len(selected),
                "imported":0,"unchanged":0,"failed":{},"source":"Riot Data Dragon individual files",
                "limitations":"raw spell data; effects and functional annotations are not verified"}
        for riot_id in selected:
            key=roster[riot_id]
            url=f"{HOST}/cdn/{version}/data/{language}/champion/{riot_id}.json"
            try:
                raw=fetch(url)
                decode(raw,version,riot_id,key)
                digest=hashlib.sha256(raw).hexdigest()
                old=db.execute("SELECT source_sha256 FROM champion_abilities WHERE version=? AND champion_key=? AND language=?",(version,key,language)).fetchone()
                if old:
                    if old[0]!=digest:
                        raise ValueError("Same-version source changed; review before replacing")
                    report["unchanged"]+=1
                    continue
                with db:
                    db.execute("INSERT INTO champion_abilities VALUES(?,?,?,?,?,?,?)",
                      (version,key,language,url,digest,dt.datetime.now(dt.timezone.utc).isoformat(),raw))
                report["imported"]+=1
            except (OSError,ValueError,TypeError,KeyError) as e:
                report["failed"][riot_id]=str(e)
        report["stored"]=db.execute("SELECT count(*) FROM champion_abilities WHERE version=? AND language=?",(version,language)).fetchone()[0]
        return report

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--db",default="runtime/pro.sqlite")
    p.add_argument("--version",required=True)
    p.add_argument("--language",default="en_US")
    p.add_argument("--champion",action="append",help="Riot ID; repeat, or omit for full catalog")
    p.add_argument("--out",help="Write collection report")
    a=p.parse_args()
    sync(a.version,a.db)
    report=sync_details(a.version,a.db,a.language,a.champion)
    result=json.dumps(report,ensure_ascii=False,indent=2)
    if a.out:
        out=pathlib.Path(a.out);out.parent.mkdir(parents=True,exist_ok=True);out.write_text(result,encoding="utf8")
    print(result)
    if report["failed"]:
        raise SystemExit(1)
if __name__=="__main__":
    main()
