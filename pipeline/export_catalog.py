"""Build the complete version-pinned bilingual champion roster for all three sites."""
import argparse
import json
import pathlib
import sqlite3
from champion_data import HOST,get_bytes,sync,valid_version

def export_catalog(version,db_path,out,fetch=get_bytes):
    valid_version(version)
    report=sync(version,db_path,fetch)
    with sqlite3.connect(db_path) as db:
        rows=db.execute("SELECT champion_key,riot_id,name_en,name_ko,tags_json FROM champions WHERE version=? ORDER BY CAST(champion_key AS INTEGER)",(version,)).fetchall()
    if len(rows)!=report["champions"] or len({r[3] for r in rows})!=len(rows):
        raise ValueError("Incomplete or ambiguous Korean roster")
    payload={"patch":version,"source":"Riot Data Dragon","complete":True,"count":len(rows),
        "hashes":report["hashes"],"champions":[{"key":k,"id":rid,"name":ko,"nameEn":en,"tags":json.loads(tags)} for k,rid,en,ko,tags in rows]}
    out=pathlib.Path(out);out.parent.mkdir(parents=True,exist_ok=True)
    temp=out.with_suffix(".tmp")
    temp.write_text(json.dumps(payload,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
    temp.replace(out)
    return payload
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--version")
    p.add_argument("--db",default="runtime/pro.sqlite")
    p.add_argument("--out",default="data/champions/catalog.json")
    a=p.parse_args()
    version=a.version or json.loads(get_bytes(HOST+"/api/versions.json"))[0]
    result=export_catalog(version,a.db,a.out)
    print(json.dumps({k:result[k] for k in ("patch","count","complete","hashes")},ensure_ascii=False))
