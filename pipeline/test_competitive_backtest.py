import unittest
from competitive_backtest import split_series,role_policy,feature_row,role_eligible,better

def row(i,day="2026-03-01",series=None):
    return dict(id=str(i),day=day,series=series or str(i),tournament="LCK",patch="26.05",region="KR",tier="top",
                blue="B"+str(i%5),red="R"+str(i%5),B=list("abcde"),R=list("fghij"),y=i%2)

class BacktestTests(unittest.TestCase):
    def test_series_crossing_boundary_removed(self):
        rows=[row(1,series="cross"),row(2,"2026-04-01","cross"),row(3),row(4,"2026-05-01"),row(5,"2026-07-01")]
        parts,n=split_series(rows)
        self.assertEqual(n,2)
        self.assertEqual([len(parts[k]) for k in ("train","validation","test")],[1,1,1])
    def test_train_only_rare_role_and_interactions(self):
        train=[row(i) for i in range(200)]
        train[0]["B"][0]="rare"
        p=role_policy(train)
        f=feature_row(train[0],"synergy",p)
        self.assertFalse(role_eligible(train[0],"top","rare",p))
        self.assertFalse(any("rare" in k for k in f))
        self.assertTrue(("champion","jng","b") in f)
        future=row(201,"2026-07-01");future["patch"]="26.13";future["B"][0]="future"
        self.assertFalse(role_eligible(future,"top","future",p))
    def test_side_swap_signs_except_side_terms(self):
        a=row(1);p=role_policy([a])
        b={**a,"blue":a["red"],"red":a["blue"],"B":a["R"],"R":a["B"]}
        x,y=feature_row(a,"synergy",p),feature_row(b,"synergy",p)
        for k,v in x.items():
            self.assertEqual(y[k],v if k[0] in ("intercept","patch_side") else -v)
    def test_gate_requires_both_metrics(self):
        self.assertFalse(better({"logLoss":0.5,"brier":0.3},{"logLoss":0.6,"brier":0.2}))
        self.assertTrue(better({"logLoss":0.5,"brier":0.19},{"logLoss":0.6,"brier":0.2}))
