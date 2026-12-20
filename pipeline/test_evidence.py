import datetime as dt
import json
import pathlib
import tempfile
import sqlite3
import unittest
from evidence import ingest,query,screen,validate

class EvidenceTests(unittest.TestCase):
    def test_seed_and_temporal_separation(self):
        seed=pathlib.Path(__file__).resolve().parents[1]/"data/reference/historical_evidence.json"
        with tempfile.TemporaryDirectory() as root:
            db=pathlib.Path(root)/"evidence.sqlite"
            self.assertEqual(ingest(seed,db)["records"],14)
            self.assertEqual(ingest(seed,db)["training_labels"],0)
            before=query(db,"14.18","2024-09-25")["evidence"]
            ids={r["id"] for group in before.values() for r in group}
            self.assertIn("1418-aurora",ids)
            self.assertNotIn("1418-supa",ids)
            self.assertNotIn("1418-strafe",ids)
            self.assertIn("1418-yone-community",ids)
            self.assertIn("revision_or_source_review",before)
            after=query(db,"14.18","2024-09-26")["evidence"]
            self.assertIn("1418-supa",{r["id"] for r in after["revision_or_source_review"]})
            refs=query(db,"25.S1.1","2025-01-15")["evidence"]
            self.assertEqual(refs["link_only"][0]["id"],"2501-media-day")
    def test_research_database_isolation(self):
        seed=pathlib.Path(__file__).resolve().parents[1]/"data/reference/historical_evidence.json"
        with tempfile.TemporaryDirectory() as root:
            db=pathlib.Path(root)/"matches.sqlite"
            with sqlite3.connect(db) as conn:
                conn.execute("CREATE TABLE games(id TEXT)")
            with self.assertRaises(ValueError):
                ingest(seed,db)
            with self.assertRaises(ValueError):
                query(db,"14.18","2024-09-25")
            with sqlite3.connect(db) as conn:
                self.assertEqual(conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall(),[("games",)])
    def test_no_opinion_as_mechanics(self):
        row=dict(id="x",patch="14.18",kind="community",source="test",url="https://example.com",published="2024-09-01",topics=["Yone"],note="example",revision_status="unverified",use="mechanics_reference")
        with self.assertRaises(ValueError):
            validate(row)
        row["use"]="human_review_only"
        self.assertEqual(screen(validate(row),dt.date(2024,9,1)),"time_excluded")
if __name__=="__main__":
    unittest.main()
