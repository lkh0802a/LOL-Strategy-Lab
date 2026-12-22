import datetime as dt
import unittest
from role_power_infer import infer
from role_power_bundle import ROLES

class InferTests(unittest.TestCase):
    def test_full_lineup(self):
        b=dict(zip(ROLES,["a","b","c","d","e"]))
        r=dict(zip(ROLES,["f","g","h","i","j"]))
        support={"roleChamp:"+role+":"+c:3 for lineup in (b,r) for role,c in lineup.items()}
        metric={"mode":"role","model":{"intercept":1.,"coefficients":{"roleChamp:top:a":2.}},"scale":{p:100. for p in ROLES},"validationResidualQuantiles":{p:[-10.,10.] for p in ROLES},"support":support}
        bundle={"schema":1,"status":"research_only","trainedThrough":"2025-01-01","calibratedThrough":"2025-02-01","evaluationStart":"2025-02-02","sourceThrough":"2025-03-01","metrics":{k:metric for k in ("gold","xp","cs")}}
        req={"context":{"day":"2025-04-01","patch":"15.4","region":"LCK","blue":"B","red":"R"},"scenarios":[{"id":"x","B":b,"R":r}]}
        out=infer(bundle,req)
        self.assertEqual(out["rows"][0]["estimate"]["roles"]["top"]["metrics"]["gold"]["blueMinusRed"],300.)
        self.assertEqual(out["sourceAgeDays"],31)
        with self.assertRaises(ValueError):infer(bundle,{**req,"scenarios":[{"id":"x","B":{"top":"a"},"R":r}]})
        with self.assertRaises(ValueError):infer(bundle,{**req,"context":{**req["context"],"day":"2025-01-01"}})

if __name__=="__main__":unittest.main()
