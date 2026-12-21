import unittest
from competitive_sample import classify,gate,bucket,add,aggregate,patch_key,normalize

class CompetitiveSampleTest(unittest.TestCase):
    def test_rare_and_specialist_filtered(self):
        b=bucket()
        for i in range(40):add(b,"one",str(i),"KR",1)
        self.assertIn("team_concentration",gate(b,"champion"))
        self.assertIn("few_teams",gate(b,"champion"))
        a=bucket()
        for i in range(5):add(a,str(i),str(i),"KR",1)
        self.assertIn("rare",gate(a,"champion"))
    def test_common_included_and_patch_separated(self):
        rows=[]
        for i in range(30):
            rows.append(dict(patch="26.20",tier="top",region="KR",series=str(i),blue="B"+str(i%6),red="R"+str(i%6),y=i%2,B=list("abcde"),R=list("fghij")))
        rows.append(dict(rows[0],patch="26.21"))
        rows.append(dict(rows[0],tier="development"))
        r=aggregate(rows)
        self.assertEqual(r["acceptedCells"]["champion"],10)
        self.assertTrue(all(x["patch"]=="26.20" and x["tier"]=="top" for x in r["rows"]))
        self.assertEqual(r["excludedOccurrences"]["champion"],20)
    def test_competition_boundaries(self):
        self.assertEqual(classify("LCK/2026 Season/Rounds",2026)[0],"top")
        self.assertEqual(classify("LCK CL/2026 Season",2026)[0],"development")
        self.assertEqual(classify("LCK/2026 Amateur Qualifier",2026)[0],None)
        self.assertEqual(classify("Unknown Cup/2026",2026)[0],None)
        self.assertEqual(classify("LJL/2026 Season",2026)[0],"development")
        self.assertEqual(patch_key("26.1",2026),"26.01")
        self.assertNotEqual(patch_key("16.1",2026),patch_key("26.1",2026))
