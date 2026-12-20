"""Fetch and validate patch-pinned Riot Data Dragon champion catalogs."""
import argparse
import datetime as dt
import hashlib
import json
import pathlib
import re
import sqlite3
import unicodedata
import urllib.request

HOST="https://ddragon.leagueoflegends.com"
VERSION=re.compile(r"^\d+\.\d+\.\d+$")
LANGS=("en_US","ko_KR")
SCHEMA="""
CREATE TABLE IF NOT EXISTS champion_catalogs(
 version TEXT PRIMARY KEY, patch TEXT NOT NULL, retrieved_at TEXT NOT NULL,
 en_sha256 TEXT NOT NULL, ko_sha256 TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS champions(
 version TEXT NOT NULL REFERENCES champion_catalogs(version),
 champion_key TEXT NOT NULL, riot_id TEXT NOT NULL,
 name_en TEXT NOT NULL, name_ko TEXT NOT NULL, tags_json TEXT NOT NULL,
 PRIMARY KEY(version,champion_key), UNIQUE(version,riot_id)
);
"""

def get_bytes(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"LOL-Strategy-Lab/0.1"}),timeout=30) as response:
        data=response.read(10*1024*1024+1)
    if len(data)>10*1024*1024:
        raise ValueError("Catalog response too large")
    return data

def valid_version(v):
    if not isinstance(v,str) or not VERSION.fullmatch(v):
        raise ValueError("Expected a three-component Data Dragon version")
    return v

def resolve_version(patch,versions):
    # Do not guess numeric conversion for ambiguous old OE patch strings (e.g. 6.1).
    if not re.fullmatch(r"\d+\.\d+",patch):
        raise ValueError("Expected a verified major.minor patch")
    candidates=[v for v in versions if isinstance(v,str) and VERSION.fullmatch(v) and v.rsplit(".",1)[0]==patch]
    if not candidates:
        raise ValueError("No exact patch match: "+patch)
    return max(candidates,key=lambda v:tuple(map(int,v.split("."))))

def decode(raw,version):
    payload=json.loads(raw)
    if payload.get("version")!=version or not isinstance(payload.get("data"),dict):
        raise ValueError("Catalog version/schema mismatch")
    rows={}
    for riot_id,row in payload["data"].items():
        key=row.get("key")
        if row.get("id")!=riot_id or not isinstance(key,str) or not key.isdigit() or not row.get("name") or not isinstance(row.get("tags"),list):
            raise ValueError("Invalid champion identity or tags")
        if key in rows:
            raise ValueError("Duplicate champion key")
        rows[key]=row
    if not rows:
        raise ValueError("Empty catalog")
    return rows

def sync(version,db_path,fetch=get_bytes):
    version=valid_version(version)
    raw={lang:fetch(f"{HOST}/cdn/{version}/data/{lang}/champion.json") for lang in LANGS}
    catalogs={lang:decode(raw[lang],version) for lang in LANGS}
    en,ko=(catalogs[lang] for lang in LANGS)
    if en.keys()!=ko.keys() or any(en[k]["id"]!=ko[k]["id"] for k in en):
        raise ValueError("English/Korean catalog identities differ")
    hashes={lang:hashlib.sha256(raw[lang]).hexdigest() for lang in LANGS}
    db_path=pathlib.Path(db_path)
    db_path.parent.mkdir(parents=True,exist_ok=True)
    with sqlite3.connect(db_path) as db:
        db.execute("PRAGMA foreign_keys=ON")
        db.executescript(SCHEMA)
        old=db.execute("SELECT en_sha256,ko_sha256 FROM champion_catalogs WHERE version=?",(version,)).fetchone()
        if old and tuple(hashes[lang] for lang in LANGS)!=old:
            raise ValueError("Same version changed; preserve original and review source")
        if not old:
            db.execute("INSERT INTO champion_catalogs VALUES(?,?,?,?,?)",(version,version.rsplit(".",1)[0],dt.datetime.now(dt.timezone.utc).isoformat(),*(hashes[lang] for lang in LANGS)))
            db.executemany("INSERT INTO champions VALUES(?,?,?,?,?,?)",
                [(version,k,en[k]["id"],en[k]["name"],ko[k]["name"],json.dumps(en[k]["tags"])) for k in en])
    return {"version":version,"champions":len(en),"already_imported":bool(old),"hashes":hashes,"source":"Riot Data Dragon"}

def normalize_name(name):
    # Exact name after Unicode normalization and case folding, not fuzzy similarity.
    return unicodedata.normalize("NFKC",name).strip().casefold()

def mapping(db,version,aliases=None):
    entries={}
    rows=db.execute("SELECT champion_key,riot_id,name_en,name_ko FROM champions WHERE version=?",(valid_version(version),)).fetchall()
    if not rows:
        raise ValueError("Catalog not imported: "+version)
    def add(name,key):
        norm=normalize_name(name)
        if norm in entries and entries[norm]!=key:
            raise ValueError("Ambiguous champion mapping: "+name)
        entries[norm]=key
    for key,riot_id,en,ko in rows:
        for name in (riot_id,en,ko):
            add(name,key)
    known={r[0] for r in rows}
    for name,key in (aliases or {}).items():
        if key not in known:
            raise ValueError("Alias refers to unavailable champion: "+name)
        add(name,key)
    return entries

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--db",default="runtime/pro.sqlite")
    group=p.add_mutually_exclusive_group(required=True)
    group.add_argument("--version")
    group.add_argument("--patch")
    args=p.parse_args()
    version=args.version
    if not version:
        versions=json.loads(get_bytes(HOST+"/api/versions.json"))
        version=resolve_version(args.patch,versions)
    print(json.dumps(sync(version,args.db),ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
