import unittest
from state_backtest import state_vector, split, STATE

class StateTest(unittest.TestCase):
    def test_whitelist_and_missing(self):
        row = {"targets":dict(zip(STATE,[100,200,300,40])), "y":1}
        row["targets"]["dragons"]=5
        self.assertEqual(state_vector(row),[100,200,300,40])
        row["y"]=0
        row["targets"]["dragons"]=0
        self.assertEqual(state_vector(row),[100,200,300,40])
        row["targets"]["xp15"]=None
        self.assertIsNone(state_vector(row))
    def test_split(self):
        rows=[{"day":d} for d in ("2025-08-31","2025-09-01","2026-02-22","2026-02-23")]
        self.assertEqual(list(map(len,split(rows))),[1,2,1])
