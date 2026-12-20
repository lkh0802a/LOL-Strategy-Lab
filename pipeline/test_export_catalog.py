import json
import pathlib
import tempfile
import unittest
from export_catalog import export_catalog

class ExportTests(unittest.TestCase):
    def test_bilingual_identity_and_complete_export(self):
        def fetch(url):
            return json.dumps({"version":"1.2.3","data":{"A":{"id":"A","key":"1","name":"가" if "ko_KR" in url else "Alpha","tags":["Mage"]},"B":{"id":"B","key":"2","name":"나" if "ko_KR" in url else "Beta","tags":[]}}}).encode()
        with tempfile.TemporaryDirectory() as d:
            out=pathlib.Path(d)/"catalog.json"
            r=export_catalog("1.2.3",pathlib.Path(d)/"db.sqlite",out,fetch)
            self.assertEqual(r["count"],2)
            self.assertEqual(r["champions"][0]["name"],"가")
            self.assertEqual(r["champions"][0]["nameEn"],"Alpha")
            self.assertEqual(json.loads(out.read_text()),r)
            self.assertTrue(r["complete"])
