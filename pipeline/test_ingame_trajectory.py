import unittest
from ingame_trajectory import summarize, classify, gap, ROLES, overlap_report

def row(gid,gaps=(2000,3000,-1000),winner="B",seconds=1800):
    stats={(s,"team"):{"gamelength":seconds} for s in ("B","R")}
    for role in ROLES:
        for side in ("B","R"):
            d={}
            for minute,g in zip((10,15,20),gaps):
                diff=g if role=="top" else 0
                d[f"goldat{minute}"]=5000+(diff if side=="B" else 0)
                d[f"golddiffat{minute}"]=diff if side=="B" else -diff
            stats[side,role]=d
    return {"id":gid,"league":"LCK","day":"2026-04-01","patch":"16.7","winner":winner,"stats":stats}

class TrajectoryTest(unittest.TestCase):
    def test_categories(self):
        self.assertEqual(classify(-2000,-3000,1000),"widened")
        self.assertEqual(classify(-2000,-1000,1000),"narrowed")
        self.assertEqual(classify(2000,0,1000),"tied")
        self.assertEqual(classify(2000,-1,1000),"reversed")
        self.assertEqual(classify(2000,2000,1000),"unchanged")
        self.assertIsNone(classify(999,2000,1000))
        self.assertIsNone(classify(0,2000,0))
    def test_accounting_and_queue(self):
        out=summarize([row("a"),row("b",(-2000,-1000,-1000),"R"),row("c",(0,0,0))],{"a"})
        v=next(x for x in out["cohorts"] if (x["window"],x["scope"],x["threshold"])==("10-15","all",1000))
        self.assertEqual(v["eligibleGames"],3)
        self.assertEqual(v["initialLeaders"],2)
        self.assertEqual(v["leaderWins"],2)
        self.assertEqual(v["categories"]["narrowed"]["games"],1)
        self.assertEqual(v["categories"]["widened"]["games"],1)
        self.assertTrue(all(c["id"]=="a" for c in out["reviewQueue"]))
    def test_missing_inconsistent_and_short(self):
        missing=row("m")
        missing["stats"]["B","top"]["goldat20"]=None
        bad=row("b")
        bad["stats"]["B","top"]["golddiffat15"]=123
        out=summarize([missing,bad,row("s",seconds=1000)])
        self.assertEqual(out["coverage"]["15-20"]["missing_gold"],1)
        self.assertEqual(out["coverage"]["15-20"]["inconsistent_gold"],1)
        self.assertEqual(out["coverage"]["15-20"]["ended_before_landmark"],1)
        self.assertEqual(gap(bad["stats"],15),(None,"inconsistent_gold"))
    def test_concentration_denominator_and_fixed_main(self):
        def custom(gid,first,later,side=1):
            r=row(gid,winner="B" if side==1 else "R")
            for minute,values in ((15,first),(20,later)):
                for role,v in zip(ROLES,values):
                    d=side*v
                    for s in ("B","R"):
                        r["stats"][s,role][f"goldat{minute}"]=5000+(d if s=="B" else 0)
                        r["stats"][s,role][f"golddiffat{minute}"]=d if s=="B" else -d
            return r
        # 1600 / (1600+800) = 2/3, not 1600 / 2000.
        a=custom("a",[1600,800,-400,0,0],[1900,200,-400,0,0])
        b=custom("b",[1600,800,-400,0,0],[1200,1800,-400,0,0],-1)
        c=custom("c",[800,800,400,0,0],[900,900,400,0,0])
        out=summarize([a,b,c])
        rows=[r for r in out["concentration"]["rows"] if r["scope"]=="all"]
        primary=next(r for r in rows if r["cutoffPercent"]==60 and r["form"]=="concentrated")
        self.assertEqual(primary["games"],2)
        self.assertEqual(primary["mainDeltaSum"],-100)
        self.assertEqual(primary["otherDeltaSum"],400)
        self.assertEqual(primary["mainImprovedOtherDeclined"],1)
        self.assertEqual(primary["mainDeclinedOtherImproved"],1)
        self.assertEqual(primary["negativeGapSum"],800)
        self.assertEqual(primary["leaderWins"],2)
        self.assertEqual(primary["widened"],1)
        self.assertEqual(next(r for r in rows if r["cutoffPercent"]==70 and r["form"]=="distributed")["games"],2)
        self.assertFalse(next(r for r in rows if r["cutoffPercent"]==60 and r["form"]=="tied_main")["roleDeltaAvailable"])
    def test_overlap_common_support_and_weight(self):
        groups={
            (60,"1000-1999","gold_only",(2,0),"concentrated"):[10,8,7],
            (60,"1000-1999","gold_only",(2,0),"distributed"):[20,12,10],
            (60,"1000-1999","gold_only",(3,0),"concentrated"):[5,2,1],
            (60,"1000-1999","gold_only",(3,0),"distributed"):[5,3,3],
            (60,"1000-1999","gold_only",(3,1),"concentrated"):[100,100,100]}
        rows=overlap_report(groups)["rows"]
        a=next(x for x in rows if (x["cutoffPercent"],x["initialLeadBand"],x["specification"])==(60,"1000-1999","gold_only"))
        self.assertEqual(a["totalByArm"],[115,25])
        self.assertEqual(a["retainedByArm"],[15,25])
        self.assertEqual(a["weightSum"],15)
        self.assertEqual(a["matchedStrata"],2)
        self.assertAlmostEqual(a["winDifference"],1/15)
        self.assertAlmostEqual(a["widenedDifference"],0)
        self.assertIsNone(next(x for x in rows if x["specification"]=="gold_year_scope_role")["winDifference"])
    def test_duplicate_fails(self):
        with self.assertRaises(ValueError):summarize([row("a"),row("a")])
if __name__=="__main__":unittest.main()
