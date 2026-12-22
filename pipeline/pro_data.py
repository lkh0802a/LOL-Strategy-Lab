"""Oracle's Elixir CSV -> local SQLite snapshot + draft replay JSON.
No API key. Never commit downloaded records or generated database.
"""
import argparse
import collections
import csv
import datetime as dt
import hashlib
import json
import pathlib
import sqlite3

SOURCE = "Oracle's Elixir"
VERSION = 1
ROLES = {"top", "jng", "mid", "bot", "sup"}
DRAFT_FIELDS = [f"{kind}{i}" for kind in ("pick", "ban") for i in range(1, 6)]
STATS = ["kills", "deaths", "assists", "dpm", "damageshare", "earnedgoldshare",
         "cspm", "vspm", "golddiffat10", "xpdiffat10", "csdiffat10",
         "golddiffat15", "xpdiffat15", "csdiffat15", "golddiffat20", "xpdiffat20", "csdiffat20",
         "dragons", "barons", "towers", "gamelength"] + [f"{metric}at{minute}" for metric in ("gold","xp","cs") for minute in (10,15,20)]
REQUIRED = {"gameid", "league", "year", "date", "patch", "side", "position",
            "teamname", "result", "champion", "playername"}
ORDER = [(side, "ban") for side in "BRBRBR"] + [(side, "pick") for side in "BRRBBR"] + \
        [(side, "ban") for side in "RBRB"] + [(side, "pick") for side in "RBBR"]
NULLS = {"", "none", "nan", "null", "na", "n/a", "-", "no ban"}

SCHEMA = """
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS snapshots(
 id TEXT PRIMARY KEY, source TEXT NOT NULL, filename TEXT NOT NULL,
 imported_at TEXT NOT NULL, schema_version INTEGER NOT NULL,
 report_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS games(
 snapshot TEXT NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
 game_key TEXT NOT NULL, league TEXT NOT NULL, season TEXT NOT NULL,
 source_gameid TEXT NOT NULL, played_at TEXT NOT NULL, patch TEXT NOT NULL,
 blue TEXT NOT NULL, red TEXT NOT NULL, winner TEXT NOT NULL,
 game_number TEXT, split TEXT, playoffs TEXT, completeness TEXT,
 draft_status TEXT NOT NULL, draft_json TEXT,
 PRIMARY KEY(snapshot,game_key)
);
CREATE TABLE IF NOT EXISTS observations(
 snapshot TEXT NOT NULL, game_key TEXT NOT NULL, side TEXT NOT NULL,
 position TEXT NOT NULL, teamname TEXT NOT NULL, teamid TEXT,
 playername TEXT, playerid TEXT, champion TEXT, stats_json TEXT NOT NULL,
 PRIMARY KEY(snapshot,game_key,side,position),
 FOREIGN KEY(snapshot,game_key) REFERENCES games(snapshot,game_key) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS games_filter ON games(snapshot,league,patch,played_at);
"""

def clean(value):
    return (value or "").strip()

def nullable(value):
    value = clean(value)
    return None if value.lower() in NULLS else value

def number(value):
    import math
    try:
        n = float(value)
        return n if math.isfinite(n) else None
    except (ValueError, TypeError):
        return None

def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024*1024), b""):
            h.update(chunk)
    return h.hexdigest()

def connect(path):
    db = sqlite3.connect(path)
    db.executescript(SCHEMA)
    return db

def normalized_date(value):
    # OE timestamps normally have no timezone; retain that fact. Never infer local time.
    parsed = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    return parsed.isoformat(sep="T")

def draft(teams):
    # The original team picks remain observations even when the global sequence
    # is not verified. Only reconstruct the ordinary blue-first draft.
    if any(nullable(t.get(k)) is None for t in teams.values() for k in DRAFT_FIELDS):
        return "missing_pick_or_ban", None
    picks = [t[k] for t in teams.values() for k in DRAFT_FIELDS]
    if len({x.casefold() for x in picks}) != 20:
        return "duplicate_champion", None
    first = [teams[s].get("firstPick", "") for s in ("B", "R")]
    if first != ["1", "0"]:
        return "first_pick_unverified_or_nonstandard", None
    counters = collections.Counter()
    actions = []
    for side, kind in ORDER:
        counters[side, kind] += 1
        actions.append(teams[side][f"{kind}{counters[side, kind]}"])
    return "reconstructed_standard", actions

def side_key(value):
    return {"blue": "B", "red": "R"}.get(value.lower())

def import_snapshot(csv_path, db_path):
    csv_path, db_path = pathlib.Path(csv_path), pathlib.Path(db_path)
    snapshot = sha256(csv_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    db = connect(db_path)
    try:
        old = db.execute("SELECT report_json FROM snapshots WHERE id=?", (snapshot,)).fetchone()
        if old:
            return {**json.loads(old[0]), "already_imported": True}
        groups = collections.defaultdict(list)
        report = {"snapshot": snapshot, "source": SOURCE, "file": csv_path.name,
                  "input_rows": 0, "malformed_rows": 0, "games": 0, "observations": 0,
                  "rejected_games": {}, "draft_status": {}, "missing_optional_columns": []}
        with csv_path.open(encoding="utf-8-sig", newline="") as f:
            reader = csv.DictReader(f, strict=True)
            headers = reader.fieldnames or []
            if not REQUIRED.issubset(headers) or len(set(headers)) != len(headers):
                raise ValueError("Required columns missing or duplicate: "+str(sorted(REQUIRED-set(headers))))
            report["missing_optional_columns"] = sorted(set(DRAFT_FIELDS+STATS+["firstPick","teamid","playerid","datacompleteness"])-set(headers))
            # Project columns only; the raw source is retained separately on disk.
            selected = REQUIRED.union(DRAFT_FIELDS, STATS, {"firstPick","teamid","playerid",
                "datacompleteness","game","split","playoffs"})
            for raw in reader:
                report["input_rows"] += 1
                if None in raw or any(v is None for v in raw.values()):
                    report["malformed_rows"] += 1
                    continue
                row = {k: clean(raw.get(k)) for k in selected}
                if not all(row[k] for k in ("league", "year", "gameid")):
                    report["malformed_rows"] += 1
                    continue
                groups[(row["league"], row["year"], row["gameid"])].append(row)
        report["game_groups"] = len(groups)
        rejected = collections.Counter()
        status = collections.Counter()
        with db:
            db.execute("INSERT INTO snapshots VALUES(?,?,?,?,?,?)",
                (snapshot, SOURCE, csv_path.name, dt.datetime.now(dt.timezone.utc).isoformat(), VERSION, "{}"))
            for (league, season, gid), rows in groups.items():
                teams = {}
                observations = {}
                invalid = False
                for r in rows:
                    s = side_key(r["side"])
                    pos = r["position"].lower()
                    if s is None or pos not in ROLES|{"team"} or (s,pos) in observations:
                        invalid = True
                        break
                    observations[s,pos] = r
                    if pos == "team":
                        teams[s] = r
                if invalid or set(teams) != {"B","R"}:
                    rejected["duplicate_invalid_or_missing_team_row"] += 1
                    continue
                b,r = teams["B"],teams["R"]
                if not b["teamname"] or not r["teamname"] or b["teamname"] == r["teamname"] or \
                   {b["result"],r["result"]} != {"0","1"} or not b["patch"] or b["patch"] != r["patch"] or \
                   not b["date"] or b["date"] != r["date"]:
                    rejected["inconsistent_team_context"] += 1
                    continue
                try:
                    date = normalized_date(b["date"])
                except ValueError:
                    rejected["invalid_date"] += 1
                    continue
                if any(x["teamname"] != teams[s]["teamname"] or x["patch"] != b["patch"] or
                       x["date"] != b["date"] or x["result"] != teams[s]["result"]
                       for (s,_),x in observations.items()):
                    rejected["inconsistent_observation_context"] += 1
                    continue
                # Team-only records are usable; missing player rows are explicitly counted.
                if len(observations) != 12:
                    report["games_with_missing_player_rows"] = report.get("games_with_missing_player_rows",0)+1
                key = json.dumps([league,season,gid], ensure_ascii=False,separators=(",",":"))
                state, actions = draft(teams)
                status[state] += 1
                db.execute("INSERT INTO games VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (snapshot,key,league,season,gid,date,b["patch"],b["teamname"],r["teamname"],
                     "B" if b["result"]=="1" else "R",nullable(b["game"]),nullable(b["split"]),
                     nullable(b["playoffs"]),nullable(b["datacompleteness"]),state,
                     json.dumps(actions,ensure_ascii=False) if actions else None))
                for (s,pos),x in observations.items():
                    # Keep missing numeric data as JSON null; never fill with zero.
                    stats = {k:number(x.get(k)) for k in STATS}
                    db.execute("INSERT INTO observations VALUES(?,?,?,?,?,?,?,?,?,?)",
                        (snapshot,key,s,pos,x["teamname"],nullable(x["teamid"]),
                         nullable(x["playername"]),nullable(x["playerid"]),nullable(x["champion"]),
                         json.dumps(stats,allow_nan=False)))
                report["games"] += 1
                report["observations"] += len(observations)
            report["rejected_games"] = dict(rejected)
            report["draft_status"] = dict(status)
            db.execute("UPDATE snapshots SET report_json=? WHERE id=?",
                       (json.dumps(report,ensure_ascii=False),snapshot))
        return report
    finally:
        db.close()

def export_drafts(db_path, snapshot, out, league=None, patch=None):
    # Explicit snapshot selection prevents mixing revised copies of a game.
    db = connect(db_path)
    try:
        if not db.execute("SELECT 1 FROM snapshots WHERE id=?",(snapshot,)).fetchone():
            raise ValueError("Unknown snapshot")
        sql = """SELECT game_key,league,played_at,patch,blue,red,winner,draft_json
                 FROM games WHERE snapshot=? AND draft_status='reconstructed_standard'"""
        args = [snapshot]
        if league:
            sql += " AND league=?"; args.append(league)
        if patch:
            sql += " AND patch=?"; args.append(patch)
        sql += " ORDER BY played_at,game_key"
        records = [dict(id=k,league=l,date=d,patch=p,blue=b,red=r,winner=w,actions=json.loads(a),
                    source=SOURCE,snapshot=snapshot,
                    orderAssumption="standard blue-first tournament reconstruction; format unverified")
                   for k,l,d,p,b,r,w,a in db.execute(sql,args)]
        out = pathlib.Path(out)
        out.parent.mkdir(parents=True,exist_ok=True)
        out.write_text(json.dumps(records,ensure_ascii=False),encoding="utf-8")
        return {"exported":len(records),"snapshot":snapshot,"output":str(out)}
    finally:
        db.close()

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--db",default="runtime/pro.sqlite")
    sub=p.add_subparsers(dest="command",required=True)
    i=sub.add_parser("import");i.add_argument("csv")
    e=sub.add_parser("export");e.add_argument("--snapshot",required=True);e.add_argument("--out",required=True)
    e.add_argument("--league");e.add_argument("--patch")
    s=sub.add_parser("snapshots")
    a=p.parse_args()
    if a.command=="import":
        result=import_snapshot(a.csv,a.db)
    elif a.command=="export":
        result=export_drafts(a.db,a.snapshot,a.out,a.league,a.patch)
    else:
        db=connect(a.db)
        try: result=[json.loads(r[0]) for r in db.execute("SELECT report_json FROM snapshots ORDER BY imported_at")]
        finally: db.close()
    print(json.dumps(result,ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
