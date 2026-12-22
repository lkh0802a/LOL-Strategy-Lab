"""Research-only bounded search. No implied causal value from predictive estimates."""
from functools import lru_cache
import math
from draft_search import Draft,ORDER

def search(state,evaluate,ban_priority,depth=3,width=5,budget=20000):
    """Ban priority is an external threat ordering, not a ban value.
    Extend cutoffs through bans to the next pick. Search is approximate and
    never claims all legal actions were considered after pruning.
    evaluate returns blue utility for the currently locked picks.
    """
    if min(depth,width,budget)<1:raise ValueError("Invalid bounds")
    calls=0;pruned=0;truncated=False
    @lru_cache(None)
    def value(s):
        nonlocal calls
        if calls>=budget:raise RuntimeError("Evaluation budget exhausted")
        calls+=1
        v=float(evaluate(s))
        if not math.isfinite(v):raise ValueError("Nonfinite utility")
        return v
    def candidates(s):
        nonlocal pruned
        legal=s.legal()
        actor,kind=s.order[len(s.actions)]
        if kind=="ban":
            ordered=list(ban_priority(s,legal))
            if len(set(ordered))!=len(ordered) or not set(ordered)<=set(legal):raise ValueError("Invalid ban ordering")
            ordered+=sorted(set(legal)-set(ordered))
        else:
            ordered=sorted(legal,key=lambda c:value(s.play(c)),reverse=actor=="B")
        pruned+=max(0,len(ordered)-width)
        return ordered[:width]
    def walk(s,d,need_pick=False):
        if s.complete or not s.legal():return value(s),()
        actor,kind=s.order[len(s.actions)]
        if d<=0 and not need_pick:return value(s),()
        best=None
        for c in candidates(s):
            v,path=walk(s.play(c),d-1,kind=="ban")
            if best is None or (v>best[0] if actor=="B" else v<best[0]):
                best=(v,(c,)+path)
        return best
    if state.complete or not state.legal():return {"candidates":[],"evaluations":0,"pruned":0,"budgetExhausted":False,"status":"research_only"}
    actor,kind=state.order[len(state.actions)]
    out=[]
    try:
        for c in candidates(state):
            v,path=walk(state.play(c),depth-1,kind=="ban")
            out.append({"champion":c,"blueUtility":v,"continuation":(c,)+path})
    except RuntimeError as e:
        if str(e)!="Evaluation budget exhausted":raise
        truncated=True
    return {"candidates":sorted(out,key=lambda x:x["blueUtility"],reverse=actor=="B"),
        "rootLegal":len(state.legal()),"evaluations":calls,"pruned":pruned,"budgetExhausted":truncated,
        "completeRootComparison":len(out)==len(state.legal()),"status":"research_only"}

def self_test():
    # Red's third ban immediately precedes blue's first pick.
    pool=frozenset(str(i) for i in range(30))
    s=Draft(pool)
    for c in ("0","1","2","3","4"):s=s.play(c)
    def eval(s):return 1. if "5" in s.picks("B") else 0.
    def priority(s,legal):return sorted(legal,key=lambda c:(c!="5",c))
    result=search(s,eval,priority,depth=1,width=3)
    assert result["candidates"][0]["champion"]=="5"
    assert result["candidates"][0]["blueUtility"]==0
    assert result["candidates"][0]["continuation"][1]!="5"
    assert not result["completeRootComparison"]
    result=search(s,eval,priority,depth=1,width=3,budget=1)
    assert result["budgetExhausted"]
    print("DRAFT_POLICY_SEARCH_TEST passed")
if __name__=="__main__":self_test()
