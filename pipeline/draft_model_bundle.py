"""Research-only portable scorer. No production or causal recommendation claim."""
import json
import math
import itertools
from datetime import date
from temporal_draft import History,sigmoid
from temporal_partial import features,PICK_COUNTS
from competitive_backtest import ROLES

def dump_history(h):
    return {"halfLife":h.h,"entries":[[list(k) if isinstance(k,tuple) else k,*v] for k,v in sorted(h.data.items(),key=lambda x:str(x[0]))]}
def load_history(d):
    h=History(d["halfLife"])
    for k,s,n,t in d["entries"]:
        key=tuple(k) if isinstance(k,list) else k
        if key in h.data or not math.isfinite(s) or not math.isfinite(n) or n<0 or not isinstance(t,int):raise ValueError("Invalid history")
        h.data[key]=(s,n,t)
    return h

def portable(vec,model):
    return {"intercept":float(model.intercept_[0]),"coefficients":dict(zip(vec.get_feature_names_out(),map(float,model.coef_[0])))}

def probability(model,f):
    z=model["intercept"]+sum(v*f.get(k,0.) for k,v in model["coefficients"].items())
    if not math.isfinite(z):raise ValueError("Invalid logit")
    return sigmoid(z)

def allocation_distribution(picks,h,day,allowed=None):
    picks=tuple(picks)
    if len(picks)>5 or len(set(picks))!=len(picks):raise ValueError("Invalid picks")
    values=[]
    for roles in itertools.permutations(ROLES,len(picks)):
        if allowed is not None and any(c in allowed and role not in allowed[c] for c,role in zip(picks,roles)):continue
        w=math.prod(h.read(("champ",role,c),day)[1]+.5 for c,role in zip(picks,roles))
        values.append((dict(zip(picks,roles)),w))
    total=sum(w for _,w in values)
    if total<=0:raise ValueError("No feasible role assignment")
    return [(a,w/total) for a,w in values]

class Scorer:
    def __init__(self,bundle):
        if bundle["schema"]!=1 or bundle["status"]!="research_only":raise ValueError("Unknown bundle")
        self.bundle=bundle
        self.h=load_history(bundle["history"])
        self.side=load_history(bundle["sideHistory"])
        self.day=date.fromisoformat(bundle["asOf"]).toordinal()
        self.known=set(bundle["champions"])
    def context(self,r,equal=False):
        if r["day"]!=self.bundle["asOf"]:raise ValueError("Use the bundle as-of date; rebuild for a different date")
        b=self.side.mean("blue",self.day,20)
        t=p=0.
        if not equal:
            for side,sign in (("B",1),("R",-1)):
                name=r.get("blue" if side=="B" else "red")
                if name:t+=sign*self.h.mean(("team",r["region"],name),self.day,10)
                for role in ROLES:
                    pid=r["players"].get((side,role))
                    if pid:p+=sign*self.h.mean(("player",role,pid),self.day,20)/5
        return {"side":b,"team":t,"player":p}
    def score(self,r,picks,equal=False,allowed=None,detail=False):
        stage=(len(picks["B"]),len(picks["R"]))
        if stage not in PICK_COUNTS:raise ValueError("Unsupported pick state")
        allp=list(picks["B"])+list(picks["R"])
        if len(set(allp))!=len(allp) or not set(allp)<=self.known:raise ValueError("Invalid champion identities")
        key=f"{stage[0]}-{stage[1]}"
        model=self.bundle["models"][key]
        ctx=self.context(r,equal)
        if equal:r={**r,"players":{}}
        if not detail and allowed is None:
            # This is the same sigmoid-of-expected-features estimator as the backtest.
            return {"estimate":probability(model,features(r,picks,self.h,self.day,ctx)),"method":"marginal_features","status":"research_only"}
        b=allocation_distribution(picks["B"],self.h,self.day,allowed)
        a=allocation_distribution(picks["R"],self.h,self.day,allowed)
        # Exact enumeration over the selected-champion allocations. Conditional
        # probabilities use the marginal-feature model, not a separately validated mixture.
        matrix=[]
        for blue,bw in b:
            row=[]
            for red,rw in a:
                f=features(r,picks,self.h,self.day,ctx,{"B":blue,"R":red})
                row.append(probability(model,f))
            matrix.append(row)
        mixture=sum(bw*rw*matrix[i][j] for i,(_,bw) in enumerate(b) for j,(_,rw) in enumerate(a))
        lows=[min(row) for row in matrix];upper=[max(row[j] for row in matrix) for j in range(len(a))]
        bi=max(range(len(b)),key=lambda i:lows[i]);ri=min(range(len(a)),key=lambda j:upper[j])
        return {"estimate":mixture,"method":"assignment_mixture_exploratory","min":min(map(min,matrix)),"max":max(map(max,matrix)),
            "blueMaximin":lows[bi],"redMinimax":upper[ri],"blueRobustAssignment":b[bi][0],"redRobustAssignment":a[ri][0],
            "assignments":[len(b),len(a)],"status":"research_only"}

def self_test():
    h=History(180);day=date.fromisoformat("2026-01-02").toordinal()
    h.add(("champ","top","A"),day,1,10)
    h2=load_history(dump_history(h))
    assert h2.data==h.data
    b={"schema":1,"status":"research_only","asOf":"2026-01-02","history":dump_history(h),"sideHistory":dump_history(History(180)),
        "champions":["A","B"],"models":{"1-1":{"intercept":0.,"coefficients":{"champ":10.}}}}
    s=Scorer(b);r={"day":b["asOf"],"patch":"16.01","region":"L","players":{}}
    z=s.score(r,{"B":["A"],"R":["B"]},detail=True)
    assert z["min"]<=z["estimate"]<=z["max"]
    assert z["blueMaximin"]<=z["redMinimax"]+1e-12
    assert z["assignments"]==[5,5]
    assert s.score(r,{"B":["A"],"R":["B"]},allowed={"A":{"top"},"B":{"mid"}},detail=True)["assignments"]==[1,1]
    print("DRAFT_BUNDLE_TEST passed")
if __name__=="__main__":self_test()
