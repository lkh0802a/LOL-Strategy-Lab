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

def reassess(picks,allowed,evaluate,current=None):
    """Re-enumerate every feasible allocation after new information.
    Current allocation is a comparison, never a restriction or a bonus.
    evaluate takes a role->champion mapping and returns own-side utility.
    """
    ranked=[]
    for lineup in assignments(picks,allowed):
        v=float(evaluate(lineup))
        if not math.isfinite(v):raise ValueError("Invalid utility")
        ranked.append({"lineup":lineup,"utility":v})
    ranked.sort(key=lambda x:x["utility"],reverse=True)
    baseline=next((x["utility"] for x in ranked if x["lineup"]==current),None)
    for x in ranked:
        x["changeFromCurrent"]=None if baseline is None else x["utility"]-baseline
        x["moves"]=None if current is None else {c:role for role,c in x["lineup"].items() if current.get(role)!=c}
    return ranked

def self_test():
    a={"A":{"top","mid"},"B":{"top"}}
    assert list(assignments(["A","B"],a))==[{"mid":"A","top":"B"}]
    assert list(assignments(["A"],a))==[{"top":"A"},{"mid":"A"}]
    assert list(assignments(["B","C"],a))==[]
    assert masked_features({"top":"A"},{"top":"B"})["champ:A"]==1
    current={"top":"A","mid":"B"}
    allowed={"A":{"top","mid"},"B":{"top","mid"}}
    result=reassess(["A","B"],allowed,lambda lineup: float(lineup["mid"]=="A"),current)
    assert result[0]["lineup"]=={"mid":"A","top":"B"}
    assert result[0]["changeFromCurrent"]==1.
    assert result[1]["changeFromCurrent"]==0.
    print("PARTIAL_DRAFT_TEST passed")
if __name__=="__main__":self_test()
