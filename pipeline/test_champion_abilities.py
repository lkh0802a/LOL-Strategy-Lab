import json
import pathlib
import sqlite3
import tempfile
import unittest
from champion_data import sync
from champion_abilities import sync_details

VERSION="16.24.1"
def fake_summary(url):
    return json.dumps({"version":VERSION,"data":{"A":{"id":"A","key":"1","name":"A","tags":[]},
        "B":{"id":"B","key":"2","name":"B","tags":[]}}}).encode()
def fake_detail(url):
    champ=url.rsplit("/",1)[1].split(".")[0]
    return json.dumps({"data":{champ:{"id":champ,"key":{"A":"1","B":"2"}[champ],"stats":{},
       "passive":{"name":"Passive"},"spells":[{"id":x,"name":x,"tooltip":"{{ e1 }}"} for x in "QWER"]}}}).encode()
class DetailTests(unittest.TestCase):
    def test_snapshot_identity_and_partial_failure(self):
        with tempfile.TemporaryDirectory() as d:
            db=pathlib.Path(d)/"source.sqlite"
            sync(VERSION,db,fake_summary)
            def fetch(url):
                if url.endswith("/B.json"):
                    raise OSError("fixture source unavailable")
                return fake_detail(url)
            result=sync_details(VERSION,db,fetch=fetch)
            self.assertEqual((result["imported"],result["stored"]),(1,1))
            self.assertIn("B",result["failed"])
            result=sync_details(VERSION,db,fetch=fake_detail)
            self.assertEqual((result["imported"],result["unchanged"],result["stored"]),(1,1,2))
            changed=sync_details(VERSION,db,champions=["A"],fetch=lambda u:fake_detail(u)+b" ")
            self.assertIn("A",changed["failed"])
            with sqlite3.connect(db) as c:
                raw=c.execute("SELECT payload FROM champion_abilities WHERE champion_key='1'").fetchone()[0]
            self.assertIn("{{ e1 }}",raw.decode())
            with self.assertRaises(ValueError):
                sync_details(VERSION,db,champions=["missing"],fetch=fake_detail)
if __name__=="__main__":
    unittest.main()
