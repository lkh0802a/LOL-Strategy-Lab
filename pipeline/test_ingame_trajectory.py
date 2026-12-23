import unittest
from ingame_trajectory import summarize, classify, gap, ROLES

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
    def test_duplicate_fails(self):
        with self.assertRaises(ValueError):summarize([row("a"),row("a")])
if __name__=="__main__":unittest.main()
