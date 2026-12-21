import unittest
from competitive_sample import classify,bucket,add,aggregate,patch_key,rare_role,summarize

class CompetitiveSampleTest(unittest.TestCase):
    def test_small_extreme_is_shrunk_not_erased(self):
        b=bucket()
        for i in range(3):add(b,"one",str(i),"KR",1)
        self.assertFalse(rare_role(b,20))
        r=summarize(b,20)
        self.assertEqual(r["observedWinRate"],1)
        self.assertAlmostEqual(r["descriptiveRate"],13/23)
        self.assertIn("team_concentration",r["flags"])
        self.assertIn("extreme_observed_rate",r["flags"])
        self.assertEqual(r["status"],"review")
    def test_rare_role_not_rare_combination(self):
        rows=[]
        for i in range(200):
            rows.append(dict(patch="26.20",tier="top",region="KR",series=str(i),blue="B"+str(i%6),red="R"+str(i%6),y=i%2,B=list("abcde"),R=list("fghij")))
        rows[0]["B"]=["rare","b","c","d","e"]
        rows[1]["R"]=["f","g","h","new","j"]
        # New role picks are rare in this scope, but other cells stay present.
        r=aggregate(rows)
        rare=next(x for x in r["rows"] if x["kind"]=="champion" and x["identity"]==["top","rare"])
        self.assertEqual(rare["status"],"quarantined")
        self.assertIsNone(rare["descriptiveRate"])
        self.assertEqual(rare["games"],1)
        self.assertEqual(r["allOccurrences"],{"champion":2000,"lane_matchup":2000,"ally_pair":4000})
        self.assertEqual(sum(r["allCells"].values()),len(r["rows"]))
        self.assertTrue(all(x["descriptiveRate"] is None for x in r["rows"] if "rare_role_member" in x["flags"]))
    def test_normal_picks_rare_pair_stays(self):
        rows=[]
        for i in range(100):
            b=list("abcde") if i<50 else list("klmno")
            if i==0:b[1]="l"
            rows.append(dict(patch="26.20",tier="top",region="KR",series=str(i),blue="B"+str(i%6),red="R"+str(i%6),y=i%2,B=b,R=list("fghij")))
        r=aggregate(rows)
        p=next(x for x in r["rows"] if x["kind"]=="ally_pair" and x["identity"]==["top","a","jng","l"])
        self.assertEqual(p["games"],1)
        self.assertEqual(p["status"],"review")
        self.assertIsNotNone(p["descriptiveRate"])
    def test_patch_and_tier_separation_and_stream(self):
        rows=[dict(patch="26.20",tier="top",region="KR",series="1",blue="B",red="R",y=1,B=list("abcde"),R=list("fghij"))]
        rows.append(dict(rows[0],patch="26.21"))
        rows.append(dict(rows[0],tier="development"))
        received=[];r=aggregate(rows,received.append)
        self.assertEqual(r["rows"],[])
        self.assertEqual(len(received),120)
        self.assertEqual(r["allOccurrences"],{"champion":30,"lane_matchup":30,"ally_pair":60})
        self.assertTrue(all(x["scopeGames"]==1 for x in received))
    def test_competition_boundaries(self):
        self.assertEqual(classify("LCK/2026 Season/Rounds",2026)[0],"top")
        self.assertEqual(classify("LCK CL/2026 Season",2026)[0],"development")
        self.assertEqual(classify("LCK/2026 Amateur Qualifier",2026)[0],None)
        self.assertEqual(classify("Unknown Cup/2026",2026)[0],None)
        self.assertEqual(classify("LJL/2026 Season",2026)[0],"development")
        self.assertEqual(patch_key("26.1",2026),"26.01")
        self.assertNotEqual(patch_key("16.1",2026),patch_key("26.1",2026))
