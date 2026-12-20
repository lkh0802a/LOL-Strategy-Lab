"""Export verified patch-pinned champion detail files from the collected SQLite artifact."""
import argparse
import hashlib
import json
import pathlib
import sqlite3
from champion_data import valid_version
from champion_abilities import decode

def export_details(db_path, catalog_path, root):
    catalog=json.loads(pathlib.Path(catalog_path).read_text(encoding="utf8"))
    version=valid_version(catalog["patch"])
    expected={c["key"]:c for c in catalog["champions"]}
    if not catalog["complete"] or len(expected)!=catalog["count"]:
        raise ValueError("Incomplete catalog")
    root=pathlib.Path(root)/version
    data={}
    with sqlite3.connect(db_path) as db:
        hashes=db.execute("SELECT en_sha256,ko_sha256 FROM champion_catalogs WHERE version=?",(version,)).fetchone()
        if hashes!=(catalog["hashes"]["en_US"],catalog["hashes"]["ko_KR"]):
            raise ValueError("Catalog snapshot identity mismatch")
        rows=db.execute("SELECT champion_key,language,source_url,source_sha256,payload FROM champion_abilities WHERE version=?",(version,)).fetchall()
    if {(r[0],r[1]) for r in rows}!={(k,l) for k in expected for l in ("en_US","ko_KR")}:
        raise ValueError("Detail coverage mismatch")
    for key,lang,url,digest,raw in rows:
        c=expected[key]
        if hashlib.sha256(raw).hexdigest()!=digest:
            raise ValueError("Source digest mismatch")
        row=decode(raw,version,c["id"],key)
        record=data.setdefault(key,{"version":version,"champion":key,"riotId":c["id"],"name":c["name"],"languages":{}})
        record["languages"][lang]={"source":url,"sha256":digest,"data":row}
    root.mkdir(parents=True,exist_ok=True)
    for key,record in data.items():
        (root/(key+".json")).write_text(json.dumps(record,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf8")
    index={"version":version,"count":len(data),"complete":True,"languages":["en_US","ko_KR"],
           "champions":sorted(data,key=int),"functionalReview":"not_inferred"}
    (root/"index.json").write_text(json.dumps(index,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
    return index

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--db",default="runtime/pro.sqlite")
    p.add_argument("--catalog",default="data/champions/catalog.json")
    p.add_argument("--out",default="data/champions/details")
    a=p.parse_args()
    print(json.dumps(export_details(a.db,a.catalog,a.out),ensure_ascii=False))
