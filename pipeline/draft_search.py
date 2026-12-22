"""Model-independent tournament draft search. Evaluator must return blue utility."""
from dataclasses import dataclass, replace
import math

ORDER=(("B","ban"),("R","ban"))*3+(("B","pick"),("R","pick"),("R","pick"),("B","pick"),("B","pick"),("R","pick"),("R","ban"),("B","ban"),("R","ban"),("B","ban"),("R","pick"),("B","pick"),("B","pick"),("R","pick"))
@dataclass(frozen=True)
class Draft:
    pool:frozenset
    fearless:frozenset=frozenset()
    actions:tuple=()
    first_side:str="B"
    def __post_init__(self):
        if self.first_side not in ("B","R"):raise ValueError("Invalid first selection side")
        if len(self.actions)>len(self.order):raise ValueError("Too many actions")
        if any((s,k)!=self.order[i] for i,(s,k,c) in enumerate(self.actions)):raise ValueError("Invalid action sequence")
        picked=[c for _,_,c in self.actions]
        if len(set(picked))!=len(picked) or not set(picked)<=self.pool-self.fearless:raise ValueError("Invalid draft history")
    @property
    def order(self):
        return ORDER if self.first_side=="B" else tuple(("R" if s=="B" else "B",k) for s,k in ORDER)
    def legal(self):
        if len(self.actions)>=len(self.order):return ()
        return tuple(sorted(self.pool-self.fearless-{c for _,_,c in self.actions}))
    def play(self,c):
        if c not in self.legal():raise ValueError("Illegal draft action")
        return replace(self,actions=self.actions+((*self.order[len(self.actions)],c),))
    def picks(self,side):
        return tuple(c for s,k,c in self.actions if s==side and k=="pick")
    @property
    def complete(self):return len(self.actions)==len(self.order)

def search(state,evaluate,depth=3,width=6):
    """Beam-limited minimax; evaluator must support incomplete drafts.
    Not an exact game solution. No invented scoring or automatic role assignment."""
    if depth<1 or width<1:raise ValueError("Positive search bounds required")
    def value(s):
        v=float(evaluate(s))
        if not math.isfinite(v):raise ValueError("Nonfinite evaluation")
        return v
    def visit(s,d):
        if d==0 or s.complete or not s.legal():return value(s),()
        blue=s.order[len(s.actions)][0]=="B"
        children=[(value(s.play(c)),c) for c in s.legal()]
        children.sort(key=lambda x:x[0],reverse=blue)
        results=[]
        for _,c in children[:width]:
            v,path=visit(s.play(c),d-1);results.append((v,(c,)+path))
        return (max if blue else min)(results,key=lambda x:x[0])
    if state.complete:return []
    blue=state.order[len(state.actions)][0]=="B"
    ranked=sorted(((value(state.play(c)),c) for c in state.legal()),key=lambda x:x[0],reverse=blue)
    result=[]
    for _,c in ranked[:width]:
        v,path=visit(state.play(c),depth-1)
        result.append({"champion":c,"blueUtility":v,"continuation":(c,)+path})
    return sorted(result,key=lambda x:x["blueUtility"],reverse=blue)

def self_test():
    s=Draft(frozenset(map(str,range(30))),frozenset({"0"}))
    assert len(ORDER)==20 and "0" not in s.legal()
    for _ in ORDER:s=s.play(s.legal()[0])
    assert s.complete and len(s.picks("B"))==len(s.picks("R"))==5
    assert not s.legal()
    t=Draft(frozenset(map(str,range(25))))
    assert len(search(t,lambda x:0.,depth=2,width=3))==3
    red=Draft(frozenset(map(str,range(30))),first_side="R")
    for _ in range(6):red=red.play(red.legal()[0])
    assert red.order[6]==("R","pick")
    red=red.play(red.legal()[0])
    assert len(red.picks("R"))==1 and not red.picks("B")
    for _ in range(13):red=red.play(red.legal()[0])
    assert red.complete and len(red.picks("B"))==len(red.picks("R"))==5
    print("DRAFT_SEARCH_TEST passed")
if __name__=="__main__":self_test()
