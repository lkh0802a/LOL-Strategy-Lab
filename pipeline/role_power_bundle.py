"""Portable resource predictions; do not equate gold, XP or CS with total champion power."""
import math
from collections import Counter
from competitive_backtest import ROLES
from process_backtest import features

METRICS=("gold","xp","cs")
MODES=("context","shared","role","patch","matchup")

def row_features(r,role,mode):
    if role not in ROLES or mode not in MODES:raise ValueError("Invalid role or mode")
    i=ROLES.index(role)
    f={str(k):v for k,v in features(r,"player",None).items()}
    f["role:"+role]=1.
    for side,sign in (("B",1),("R",-1)):
        c=r[side][i]
        if not c:raise ValueError("Both opposing roles must be assigned")
        pid=r["players"].get((side,role))
        if pid:f["focalPlayer:"+role+":"+pid]=sign
        if mode!="context":f["champ:"+c]=sign
        if mode in ("role","patch","matchup"):f["roleChamp:"+role+":"+c]=sign
        if mode in ("patch","matchup"):f["patchRoleChamp:"+r["day"][:4]+":"+r["patch"]+":"+role+":"+c]=sign
    if mode=="matchup":
        b,a=r["B"][i],r["R"][i];lo,hi=sorted((b,a))
        f["matchup:"+role+":"+lo+":"+hi]=1. if b==lo else -1.
    return f

def portable(vec,model):
    return {"intercept":float(model.intercept_),"coefficients":dict(zip(vec.get_feature_names_out(),map(float,model.coef_)))}

def predict(model,f):
    z=model["intercept"]+sum(model["coefficients"].get(k,0.)*v for k,v in f.items())
    if not math.isfinite(z):raise ValueError("Nonfinite estimate")
    return z

def support(samples):
    counts=Counter()
    for r,_,role,_ in samples:
        i=ROLES.index(role)
        for side in ("B","R"):
            c=r[side][i]
            counts["champ:"+c]+=1
            counts["roleChamp:"+role+":"+c]+=1
            counts["patchRoleChamp:"+r["day"][:4]+":"+r["patch"]+":"+role+":"+c]+=1
            pid=r["players"].get((side,role))
            if pid:counts["playerRoleChamp:"+pid+":"+role+":"+c]+=1
        lo,hi=sorted((r["B"][i],r["R"][i]))
        counts["matchup:"+role+":"+lo+":"+hi]+=1
    return dict(counts)

class RolePower:
    def __init__(self,bundle):
        if bundle["schema"]!=1 or bundle["status"]!="research_only":raise ValueError("Invalid role power bundle")
        self.bundle=bundle
    def estimate(self,r,blue,red):
        """Role maps contain only disclosed/assigned champions. Unpaired roles stay unknown."""
        if r["day"]<self.bundle["evaluationStart"]:raise ValueError("Date precedes calibration window end")
        if set(blue)-set(ROLES) or set(red)-set(ROLES):raise ValueError("Invalid role")
        names=list(blue.values())+list(red.values())
        if len(set(names))!=len(names) or not all(names):raise ValueError("Invalid champion assignments")
        q={**r,"B":[blue.get(role) for role in ROLES],"R":[red.get(role) for role in ROLES]}
        out={}
        for role in ROLES:
            if role not in blue or role not in red:
                out[role]={"status":"opposing_role_unassigned"};continue
            b,a=blue[role],red[role];lo,hi=sorted((b,a))
            metrics={}
            for metric in METRICS:
                m=self.bundle["metrics"][metric]
                f=row_features(q,role,m["mode"])
                z=predict(m["model"],f)*m["scale"][role]
                n=m["support"]
                evidence={s:{"roleGames":n.get("roleChamp:"+role+":"+c,0),"championGames":n.get("champ:"+c,0),
                    "patchRoleGames":n.get("patchRoleChamp:"+r["day"][:4]+":"+r["patch"]+":"+role+":"+c,0),
                    "playerRoleChampionGames":n.get("playerRoleChamp:"+str(r["players"].get((s,role)))+":"+role+":"+c,0) if r["players"].get((s,role)) else None}
                    for s,c in (("B",b),("R",a))}
                residual=m["validationResidualQuantiles"][role]
                metrics[metric]={"blueMinusRed":z,"observedResidualRange80":[z+residual[0],z+residual[1]],
                    "evidence":evidence,"matchupGames":n.get("matchup:"+role+":"+lo+":"+hi,0),
                    "extrapolation":any(x["roleGames"]==0 for x in evidence.values()),"mode":m["mode"]}
            out[role]={"status":"estimated","blue":b,"red":a,"metrics":metrics}
        return {"roles":out,"trainedThrough":self.bundle["trainedThrough"],"calibratedThrough":self.bundle["calibratedThrough"],
            "sourceThrough":self.bundle["sourceThrough"],"status":"research_only",
            "limitations":"Observed residual ranges are descriptive, not swap-effect intervals. No causal gain or guaranteed coverage; stale coefficients and unfamiliar roles require caution."}

    def compare(self,r,side,current,proposed,opponent):
        if side not in ("B","R"):raise ValueError("Invalid side")
        if set(current)!=set(proposed):raise ValueError("Comparison must keep occupied roles unchanged")
        if sorted(current.values())!=sorted(proposed.values()):raise ValueError("Comparison must keep own picks unchanged")
        def evaluate(a):return self.estimate(r,a,opponent) if side=="B" else self.estimate(r,opponent,a)
        old,new=evaluate(current),evaluate(proposed)
        sign=1 if side=="B" else -1
        changes={}
        for role in ROLES:
            x,y=old["roles"][role],new["roles"][role]
            if x["status"]!="estimated" or y["status"]!="estimated":
                changes[role]={"status":"not_comparable"};continue
            changes[role]={"status":"estimated","from":current[role],"to":proposed[role],
                "ownRelativeResourceDelta":{metric:sign*(y["metrics"][metric]["blueMinusRed"]-x["metrics"][metric]["blueMinusRed"]) for metric in METRICS}}
        # Do not aggregate incomplete or extrapolated lane estimates into a team gain.
        affected=[role for role in ROLES if current.get(role)!=proposed.get(role)]
        coverage={}
        for metric in METRICS:
            supported=[];missing=[];extrapolated=[]
            for role in affected:
                x,y=old["roles"][role],new["roles"][role]
                if x["status"]!="estimated" or y["status"]!="estimated":missing.append(role)
                elif x["metrics"][metric]["extrapolation"] or y["metrics"][metric]["extrapolation"]:extrapolated.append(role)
                else:supported.append(role)
            coverage[metric]={"supportedRoles":supported,"missingRoles":missing,"extrapolatedRoles":extrapolated,
                "affectedRoleResourceDelta":sum(changes[role]["ownRelativeResourceDelta"][metric] for role in supported) if not missing and not extrapolated else None}
        return {"before":old,"after":new,"changes":changes,"affectedRoles":affected,"coverage":coverage,"status":"research_only","noCausalDelta":True}

    def compare_responses(self,r,side,current,proposed,opponents):
        """Sensitivity to declared opposing assignments, not predicted opponent behavior."""
        if not isinstance(opponents,list) or not 1<=len(opponents)<=120:
            raise ValueError("Provide 1 to 120 opposing assignments")
        first=opponents[0]
        if any(set(o)!=set(first) or sorted(o.values())!=sorted(first.values()) for o in opponents):
            raise ValueError("Opponent responses must preserve picks and occupied roles")
        keys=[tuple(sorted(o.items())) for o in opponents]
        if len(set(keys))!=len(keys):raise ValueError("Duplicate opposing assignment")
        rows=[{"opponent":o,"comparison":self.compare(r,side,current,proposed,o)} for o in opponents]
        summary={}
        for metric in METRICS:
            values=[row["comparison"]["coverage"][metric]["affectedRoleResourceDelta"] for row in rows]
            known=[v for v in values if v is not None]
            complete=len(known)==len(values)
            lo,hi=(min(known),max(known)) if known else (None,None)
            status=("incomplete" if not complete else "positive_all" if lo>0 else "negative_all" if hi<0
                    else "unchanged_all" if lo==hi==0 else "nonnegative_all" if lo>=0
                    else "nonpositive_all" if hi<=0 else "response_sensitive")
            summary[metric]={"status":status,"supportedResponses":len(known),"totalResponses":len(values),
                "supportedRange":[lo,hi],"worstCase":lo if complete else None,"bestCase":hi if complete else None}
        return {"responses":rows,"summary":summary,"status":"research_only",
                "limitations":"Declared responses only; no opponent probabilities, exhaustive coverage guarantee, causal effects or win probability."}

def self_test():
    r={"day":"2026-03-01","patch":"16.04","region":"L","blue":"b","red":"r","players":{}}
    metric={"mode":"role","model":{"intercept":0.,"coefficients":{"roleChamp:top:A":1.,"roleChamp:mid:A":-1.}},
        "scale":dict.fromkeys(ROLES,100.),"support":{"roleChamp:top:A":10},
        "validationResidualQuantiles":{role:[-100.,100.] for role in ROLES}}
    p=RolePower({"schema":1,"status":"research_only","evaluationStart":"2026-02-23","trainedThrough":"2025-08-31",
        "calibratedThrough":"2026-02-22","sourceThrough":"2026-05-22","metrics":dict.fromkeys(METRICS,metric)})
    out=p.compare(r,"B",{"top":"A","mid":"B"},{"top":"B","mid":"A"},{"top":"C","mid":"D"})
    assert out["changes"]["top"]["ownRelativeResourceDelta"]["gold"]==-100
    assert out["changes"]["mid"]["ownRelativeResourceDelta"]["gold"]==-100
    assert out["changes"]["jng"]["status"]=="not_comparable"
    assert out["before"]["roles"]["top"]["metrics"]["gold"]["evidence"]["B"]["roleGames"]==10
    assert out["after"]["roles"]["mid"]["metrics"]["gold"]["extrapolation"]
    assert out["affectedRoles"]==["top","mid"]
    assert out["coverage"]["gold"]["affectedRoleResourceDelta"] is None
    assert out["coverage"]["gold"]["extrapolatedRoles"]==["top","mid"]
    same=p.compare(r,"R",{"top":"C"},{"top":"C"},{"top":"A"})
    assert same["coverage"]["gold"]["affectedRoleResourceDelta"]==0
    try:p.compare(r,"B",{"top":"A"},{"mid":"A"},{"top":"C"})
    except ValueError:pass
    else:raise AssertionError("Changed occupied roles accepted")
    responses=p.compare_responses(r,"B",{"top":"A","mid":"B"},{"top":"B","mid":"A"},
        [{"top":"C","mid":"D"},{"top":"D","mid":"C"}])
    assert responses["summary"]["gold"]["status"]=="incomplete"
    assert responses["summary"]["gold"]["worstCase"] is None
    metric["support"].update({"roleChamp:"+role+":"+c:10 for role in ("top","mid") for c in ("A","B","C","D")})
    responses=p.compare_responses(r,"B",{"top":"A","mid":"B"},{"top":"B","mid":"A"},
        [{"top":"C","mid":"D"},{"top":"D","mid":"C"}])
    assert responses["summary"]["gold"]["status"]=="negative_all"
    assert responses["summary"]["gold"]["worstCase"]==-200
    try:p.compare_responses(r,"B",{"top":"A"},{"top":"A"},[{"top":"C"},{"top":"C"}])
    except ValueError:pass
    else:raise AssertionError("Duplicate response accepted")
    print("ROLE_POWER_BUNDLE_TEST passed")
if __name__=="__main__":self_test()
