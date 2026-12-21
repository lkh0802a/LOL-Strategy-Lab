import unittest
from process_backtest import make_targets,features,ROLES
from competitive_backtest import role_policy

class ProcessTest(unittest.TestCase):
    def test_missing_and_inconsistent_targets(self):
        stats={(s,r):{"golddiffat10":100 if s=="B" else -100,"golddiffat15":200 if s=="B" else -200} for s in ("B","R") for r in (*ROLES,"team")}
        stats["B","team"]["dragons"]=3;stats["R","team"]["dragons"]=1
        a=make_targets(stats)
        self.assertEqual(a["gold10"],500)
        self.assertEqual(a["goldDelta10to15"],500)
        self.assertIsNone(a["goldDelta15to20"])
        self.assertEqual(a["dragons"],2)
        stats["R","top"]["golddiffat15"]=0
        self.assertIsNone(make_targets(stats)["gold15"])
    def test_no_postgame_features(self):
        r=dict(day="2026-01-01",patch="26.01",region="LCK",blue="A",red="B",B=list("abcde"),R=list("fghij"),players={("B","top"):"p"},y=1,targets={"gold10":3000})
        p=role_policy([r])
        a=features(r,"synergy",p)
        r["y"]=0;r["targets"]={"gold10":-3000};r["gamelength"]=999
        self.assertEqual(a,features(r,"synergy",p))
        self.assertIn(("player_role","top","p"),a)
