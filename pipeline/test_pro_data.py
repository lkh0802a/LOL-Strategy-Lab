import csv
import json
import pathlib
import sqlite3
import tempfile
import unittest
from pro_data import DRAFT_FIELDS, import_snapshot, export_drafts

class PipelineTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.root=pathlib.Path(self.temp.name)
        self.db=self.root/"db.sqlite"
        self.csv=self.root/"source.csv"
        self.fields=["gameid","league","year","date","patch","side","position","teamname",
          "result","champion","playername","firstPick","dpm","game"]+DRAFT_FIELDS
    def tearDown(self):
        self.temp.cleanup()
    def teams(self,league="LCK",gid="g",first=("1","0")):
        out=[]
        for i,side in enumerate(["Blue","Red"]):
            out.append(dict(gameid=gid,league=league,year="2026",date="2026-01-01 10:00:00",
               patch="16.1",side=side,position="team",teamname=side,result=str(1-i),
               champion="",playername="",firstPick=first[i],game="1",
               **{k:side+k for k in DRAFT_FIELDS}))
        return out
    def write(self,rows):
        with self.csv.open("w",newline="",encoding="utf-8") as f:
            w=csv.DictWriter(f,fieldnames=self.fields);w.writeheader();w.writerows(rows)
    def test_snapshot_and_replay(self):
        self.write(self.teams()+self.teams("LEC"))
        r=import_snapshot(self.csv,self.db)
        self.assertEqual(r["games"],2)
        self.assertEqual(r["observations"],4)
        self.assertEqual(r["draft_status"]["reconstructed_standard"],2)
        self.assertTrue(import_snapshot(self.csv,self.db)["already_imported"])
        out=self.root/"drafts.json"
        self.assertEqual(export_drafts(self.db,r["snapshot"],out,league="LCK")["exported"],1)
        m=json.loads(out.read_text())[0]
        self.assertEqual(m["actions"][0],"Blueban1")
        self.assertEqual(m["actions"][6],"Bluepick1")
        self.assertEqual(len(m["actions"]),20)
        self.assertEqual(m["winner"],"B")
        with sqlite3.connect(self.db) as db:
            self.assertIsNone(json.loads(db.execute("SELECT stats_json FROM observations LIMIT 1").fetchone()[0])["dpm"])
    def test_missing_drafts_and_first_pick(self):
        rows=self.teams(gid="missing");rows[0]["pick3"]=""
        rows+=self.teams(gid="redfirst",first=("0","1"))
        rows+=self.teams(gid="duplicate");rows[-1]["pick1"]="Bluepick1"
        self.write(rows)
        r=import_snapshot(self.csv,self.db)
        self.assertEqual(r["games"],3)
        self.assertEqual(r["draft_status"],{"missing_pick_or_ban":1,"first_pick_unverified_or_nonstandard":1,"duplicate_champion":1})
        self.assertEqual(export_drafts(self.db,r["snapshot"],self.root/"out.json")["exported"],0)
    def test_duplicate_team_and_player_context(self):
        rows=self.teams();rows.append(dict(rows[0]))
        rows+=self.teams(gid="bad");rows[-1]["patch"]="16.2"
        self.write(rows)
        r=import_snapshot(self.csv,self.db)
        self.assertEqual(r["games"],0)
        self.assertEqual(sum(r["rejected_games"].values()),2)
    def test_distinct_snapshots(self):
        self.write(self.teams())
        a=import_snapshot(self.csv,self.db)
        rows=self.teams();rows[0]["dpm"]="500"
        self.write(rows)
        b=import_snapshot(self.csv,self.db)
        self.assertNotEqual(a["snapshot"],b["snapshot"])
        self.assertEqual(export_drafts(self.db,a["snapshot"],self.root/"a.json")["exported"],1)
        self.assertEqual(export_drafts(self.db,b["snapshot"],self.root/"b.json")["exported"],1)

if __name__=="__main__":
    unittest.main()
