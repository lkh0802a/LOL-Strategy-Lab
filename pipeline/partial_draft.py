"""Partial lineup evaluation research, not an observed draft-order model."""
import collections
import itertools
import math
from draft_search import Draft

ROLES=("top","jng","mid","bot","sup")

def assignments(picks,allowed):
    """Explicit role eligibility, no flex bonus. Unknown roles must be supplied."""
    picks=tuple(picks)
    if len(set(picks))!=len(picks) or len(picks)>5:raise ValueError("Invalid picks")
    for roles in itertools.permutations(ROLES,len(picks)):
        if all(role in allowed.get(c,()) for c,role in zip(picks,roles)):
            yield dict(zip(roles,picks))

def evaluate_assignments(state,allowed,evaluate):
    """Blue chooses its assignment, red responds; no claim of equilibrium."""
    b=list(assignments(state.picks("B"),allowed))
    r=list(assignments(state.picks("R"),allowed))
    if not b or not r:raise ValueError("No feasible role assignment")
    values=[]
    for blue in b:
        vals=[float(evaluate(blue,red)) for red in r]
        if not all(math.isfinite(v) for v in vals):raise ValueError("Invalid utility")
        values.append(min(vals))
    return max(values)

def masked_features(blue,red,mode="role"):
    f=collections.Counter({"intercept":1})
    for side,sign,lineup in (("B",1,blue),("R",-1,red)):
        for role,c in lineup.items():
            f["champ:"+c]+=sign
            if mode=="role":f["role:"+role+":"+c]+=sign
    return dict(f)

def self_test():
    a={"A":{"top","mid"},"B":{"top"}}
    assert list(assignments(["A","B"],a))==[{"mid":"A","top":"B"}]
    assert list(assignments(["A"],a))==[{"top":"A"},{"mid":"A"}]
    assert list(assignments(["B","C"],a))==[]
    assert masked_features({"top":"A"},{"top":"B"})["champ:A"]==1
    print("PARTIAL_DRAFT_TEST passed")
if __name__=="__main__":self_test()
