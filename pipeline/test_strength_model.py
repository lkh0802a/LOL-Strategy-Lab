import unittest
from strength_model import features,fit,predict,evaluate,backtest,key

def row(i,strong_blue):
    a=["1","2","3","4","5"];b=["6","7","8","9","10"]
    return {"id":str(i),"day":"2026-01-01" if i<60 else "2026-01-02",
            "blue_team":"A","red_team":"B","B":a if strong_blue else b,"R":b if strong_blue else a,
            "y":int(strong_blue) if i%10!=0 else int(not strong_blue)}

class StrengthTests(unittest.TestCase):
    def test_signed_features(self):
        a=row(1,True)
        b={**a,"B":a["R"],"R":a["B"],"blue_team":a["red_team"],"red_team":a["blue_team"]}
        x=features(a,"synergy");y=features(b,"synergy")
        self.assertEqual(x["intercept"],1)
        for k,v in x.items():
            if k!="intercept":self.assertEqual(y[k],-v)
    def test_fit_reduces_synthetic_loss(self):
        rows=[row(i,i%2==1) for i in range(80)]
        report=backtest(rows,"2026-01-02",min_train=50,min_test=20)
        base=report["results"]["team"]["test"]
        champion=report["results"]["champion"]
        self.assertLess(champion["test"]["log_loss"],base["log_loss"])
        self.assertGreater(champion["model"]["coefficients"][key("champion","top","1")],0)
        self.assertEqual(report["train_games"],60)
        self.assertEqual(report["test_games"],20)
        self.assertEqual(report["status"],"research_only")
    def test_test_only_champion_not_estimated(self):
        rows=[row(i,i%2==1) for i in range(80)]
        rows[-1]["B"][0]="future"
        result=backtest(rows,"2026-01-02",min_train=50,min_test=20)["results"]["champion"]
        self.assertNotIn(key("champion","top","future"),result["model"]["coefficients"])
        self.assertLess(result["test"]["feature_coverage"]["champion_estimated"],result["test"]["feature_coverage"]["champion_total"])
        with self.assertRaises(ValueError):
            backtest(rows,"2026-01-02")
    def test_ally_pair_effect_beyond_main_and_opponent_pairs(self):
        # XOR-like constructed outcome: neither of the two champions is
        # individually favorable; only their combination predicts the label.
        rows=[]
        for i in range(120):
            a,b=divmod(i%4,2)
            rows.append({"id":str(i),"day":"2026-01-01" if i<80 else "2026-01-02",
                "blue_team":"A","red_team":"B",
                "B":[str(1+10*a),str(2+10*b),"3","4","5"],
                "R":["6","7","8","9","10"],"y":int(a==b)})
        report=backtest(rows,"2026-01-02",min_train=50,min_test=20)
        synergy=report["results"]["synergy"]
        self.assertLess(synergy["test"]["log_loss"],report["results"]["matchup"]["test"]["log_loss"])
        self.assertGreater(synergy["model"]["coefficients"][key("ally_pair","top","1","jng","2")],0)
        self.assertLess(synergy["model"]["coefficients"][key("ally_pair","top","1","jng","12")],0)
        self.assertEqual(len([k for k in features(rows[0],"synergy") if k.startswith('["ally_pair",')]),20)
    def test_rare_and_unseen_features(self):
        rows=[row(i,i%2==1) for i in range(40)]
        rows[0]["B"][0]="rare"
        m=fit(rows,"matchup",min_support=5)
        self.assertNotIn(key("champion","top","rare"),m["coefficients"])
        self.assertEqual(m["support"][key("champion","top","rare")],1)
        self.assertTrue(0<predict(m,rows[0])<1)
        self.assertTrue(evaluate(m,rows)["log_loss"]>0)
if __name__=="__main__":
    unittest.main()
