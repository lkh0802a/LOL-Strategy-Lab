import csv
import json
import pathlib
import sqlite3
import tempfile
import unittest
from champion_data import sync,resolve_version,mapping
from meta_data import summarize
from pro_data import import_snapshot,DRAFT_FIELDS

class CatalogMetaTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.root=pathlib.Path(self.temp.name)
        self.db=self.root/"data.sqlite"
    def tearDown(self):
        self.temp.cleanup()
    def fake(self,url):
        ko="/ko_KR/" in url
        version="16.1.2"
        data={f"C{i}":{"id":f"C{i}","key":str(i),"name":f"챔피언{i}" if ko else f"Champion {i}","tags":["Mage"]} for i in range(1,21)}
        return json.dumps({"version":version,"data":data}).encode()
    def test_catalog_pinning_and_mapping(self):
        self.assertEqual(resolve_version("16.1",["16.1.1","16.1.10","16.2.1"]),"16.1.10")
        self.assertRaises(ValueError,resolve_version,"16.3",["16.2.1"])
        self.assertEqual(sync("16.1.2",self.db,self.fake)["champions"],20)
        self.assertTrue(sync("16.1.2",self.db,self.fake)["already_imported"])
        with sqlite3.connect(self.db) as db:
            result=mapping(db,"16.1.2",{"special":"1"})
            self.assertEqual(result["champion 1"],"1")
            self.assertEqual(result["챔피언1"],"1")
            self.assertEqual(result["special"],"1")
            with self.assertRaises(ValueError):
                mapping(db,"16.1.2",{"Champion 1":"2"})
        def changed(url):
            return self.fake(url)+b" "
        with self.assertRaises(ValueError):
            sync("16.1.2",self.db,changed)
    def test_cutoff_denominators_and_missing_names(self):
        sync("16.1.2",self.db,self.fake)
        fields=["gameid","league","year","date","patch","side","position","teamname","result","champion","playername","firstPick"]+DRAFT_FIELDS
        def game(gid,date,unknown=False,missingdraft=False):
            rows=[]
            for j,side in enumerate(["Blue","Red"]):
                base=dict(gameid=gid,league="LCK",year="2026",date=date,patch="16.1",side=side,teamname=side,result=str(1-j))
                team=dict(base,position="team",firstPick=str(1-j))
                for i in range(1,6):
                    team["pick"+str(i)]="Champion "+str(j*5+i)
                    team["ban"+str(i)]="Champion "+str(10+j*5+i)
                if missingdraft:
                    team["ban1"]=""
                rows.append(team)
                for i,role in enumerate(["top","jng","mid","bot","sup"],1):
                    rows.append(dict(base,position=role,playername=f"p{j}{i}",champion="unknown" if unknown and j==0 and i==1 else "Champion "+str(j*5+i)))
            return rows
        csvpath=self.root/"games.csv"
        with csvpath.open("w",newline="",encoding="utf8") as f:
            w=csv.DictWriter(f,fieldnames=fields);w.writeheader()
            w.writerows(game("a","2026-01-01 00:00:00")+game("b","2026-01-02 00:00:00",missingdraft=True)+game("c","2026-01-03 00:00:00",unknown=True)+game("d","2026-01-04 00:00:00"))
        report=import_snapshot(csvpath,self.db)
        result=summarize(self.db,report["snapshot"],"LCK","16.1","16.1.2","2026-01-04T00:00:00")
        self.assertEqual(result["lineup_games"],2)
        self.assertEqual(result["complete_draft_games"],1)
        self.assertEqual(result["unmatched_names"],{"unknown":1})
        self.assertEqual(result["excluded"]["at_or_after_cutoff"],1)
        rows={x["champion_key"]:x for x in result["champions"]}
        self.assertEqual(rows["1"]["games"],2)
        self.assertEqual(rows["1"]["draft_picks"],1)
        self.assertEqual(rows["1"]["observed_win_rate"],1)
        self.assertEqual(rows["11"]["draft_presence"],1)
        self.assertIsNone(rows["11"]["observed_win_rate"])
        self.assertEqual(rows["11"]["lineup_pick_rate"],0)
        with self.assertRaises(ValueError):
            summarize(self.db,report["snapshot"],"LCK","16.2","16.1.2","2026-01-04T00:00:00")
if __name__=="__main__":
    unittest.main()
