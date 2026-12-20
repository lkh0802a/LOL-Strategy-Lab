"""Temporary design-research index. Never a model training or runtime data source."""
import argparse
import datetime as dt
import json
import pathlib
import sqlite3
from urllib.parse import urlsplit

KINDS={"patch_change","rule_change","developer_intent","player_interview","coach_interview","analyst","community"}
USES={"human_review_only","mechanics_reference","link_only"}
DEFAULT_RESEARCH_DB="runtime/research/evidence.sqlite"
PRODUCTION_TABLES={"snapshots","games","observations","champion_catalogs","champions"}
SCHEMA="""
CREATE TABLE IF NOT EXISTS historical_evidence(
 id TEXT PRIMARY KEY, patch TEXT NOT NULL, kind TEXT NOT NULL,
 published TEXT, last_modified TEXT, source TEXT NOT NULL,
 url TEXT NOT NULL, payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS historical_patch ON historical_evidence(patch,kind);
"""

def require_research_db(db,db_path):
    if pathlib.Path(db_path).resolve()==pathlib.Path("runtime/pro.sqlite").resolve():
        raise ValueError("Research evidence must not use the production database")
    tables={r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if tables & PRODUCTION_TABLES:
        raise ValueError("Research evidence must be isolated from match/catalog databases")

def day(v):
    return dt.date.fromisoformat(v) if v is not None else None

def validate(row):
    for k in ("id","patch","source","url","note","revision_status"):
        if not isinstance(row.get(k),str) or not row[k].strip():
            raise ValueError("Missing evidence field: "+k)
    if urlsplit(row["url"]).scheme!="https" or not urlsplit(row["url"]).hostname:
        raise ValueError("Evidence requires HTTPS source")
    if row.get("kind") not in KINDS or row.get("use") not in USES:
        raise ValueError("Unknown evidence type/use")
    if not isinstance(row.get("topics"),list) or not all(isinstance(x,str) and x for x in row["topics"]):
        raise ValueError("Invalid topics")
    published,modified,event=(day(row.get(k)) for k in ("published","last_modified","event_date"))
    if published and modified and modified<published:
        raise ValueError("Revision before publication")
    if row.get("phase")=="post_match" and (not event or not published or published<event):
        raise ValueError("Post-match date mismatch")
    if row["use"]=="mechanics_reference" and row["kind"] not in {"patch_change","rule_change"}:
        raise ValueError("Opinions cannot be mechanics")
    if row["kind"]=="patch_change" and not row.get("changes"):
        raise ValueError("Structured changes required")
    for change in row.get("changes",[]):
        if not {"target","field","before","after","unit"}.issubset(change):
            raise ValueError("Invalid change")
    return row

def ingest(path,db_path):
    rows=json.loads(pathlib.Path(path).read_text(encoding="utf-8"))
    if not isinstance(rows,list):
        raise ValueError("Expected evidence array")
    rows=[validate(r) for r in rows]
    if len({r["id"] for r in rows})!=len(rows):
        raise ValueError("Duplicate evidence ID")
    if pathlib.Path(db_path).resolve()==pathlib.Path("runtime/pro.sqlite").resolve():
        raise ValueError("Research evidence must not use the production database")
    pathlib.Path(db_path).parent.mkdir(parents=True,exist_ok=True)
    with sqlite3.connect(db_path) as db:
        require_research_db(db,db_path)
        db.executescript(SCHEMA)
        for row in rows:
            payload=json.dumps(row,ensure_ascii=False,sort_keys=True)
            old=db.execute("SELECT payload FROM historical_evidence WHERE id=?",(row["id"],)).fetchone()
            if old and old[0]!=payload:
                raise ValueError("Evidence changed; use a new revision ID: "+row["id"])
            db.execute("INSERT OR IGNORE INTO historical_evidence VALUES(?,?,?,?,?,?,?,?)",(row["id"],row["patch"],row["kind"],row.get("published"),row.get("last_modified"),row["source"],row["url"],payload))
    return {"records":len(rows),"training_labels":0}

def screen(row,before):
    # Date-only evidence: never assume publication time or use same-day material.
    published=day(row.get("published"))
    modified=day(row.get("last_modified"))
    if not published or published>=before or (modified and modified>=before):
        return "time_excluded"
    if row.get("phase")=="post_match" and day(row["event_date"])>=before:
        return "time_excluded"
    if row["use"]=="link_only":
        return "link_only"
    if row["revision_status"]!="official_change_section":
        return "revision_or_source_review"
    if row["use"]=="mechanics_reference":
        return "mechanics_reference_only"
    return "human_review_only"

def query(db_path,patch,before,topic=None):
    cutoff=day(before)
    if cutoff is None:
        raise ValueError("Required cutoff date")
    with sqlite3.connect(db_path) as db:
        require_research_db(db,db_path)
        rows=[json.loads(r[0]) for r in db.execute("SELECT payload FROM historical_evidence WHERE patch=? ORDER BY published,id",(patch,))]
    if topic:
        rows=[r for r in rows if topic.casefold() in {x.casefold() for x in r["topics"]}]
    result={}
    for row in rows:
        status=screen(row,cutoff)
        if status=="time_excluded":
            continue
        result.setdefault(status,[]).append(row)
    return {"patch":patch,"before_exclusive":before,"evidence":result,"training_labels":0,
            "note":"Temporary design reference only. Never use as training input or production evidence."}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--db",default=DEFAULT_RESEARCH_DB)
    sub=p.add_subparsers(dest="command",required=True)
    i=sub.add_parser("import");i.add_argument("path")
    q=sub.add_parser("query");q.add_argument("--patch",required=True);q.add_argument("--before",required=True);q.add_argument("--topic")
    a=p.parse_args()
    result=ingest(a.path,a.db) if a.command=="import" else query(a.db,a.patch,a.before,a.topic)
    print(json.dumps(result,ensure_ascii=False,indent=2))
if __name__=="__main__":
    main()
