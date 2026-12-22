"""Portable resource predictions; do not equate gold, XP or CS with total champion power."""
import math
from collections import Counter
from competitive_backtest import ROLES
from process_backtest import features

METRICS=("gold","xp","cs")
MODES=("context","shared","role","patch","matchup","proficiency","proficiency_matchup","hierarchical","interaction","league_pool")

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
        if mode in ("role","patch","matchup","proficiency","proficiency_matchup","hierarchical","interaction","league_pool"):f["roleChamp:"+role+":"+c]=sign
        if mode in ("patch","matchup","proficiency","proficiency_matchup","hierarchical","interaction","league_pool"):f["patchRoleChamp:"+r["day"][:4]+":"+r["patch"]+":"+role+":"+c]=sign
        if pid and mode in ("proficiency","proficiency_matchup","hierarchical","interaction","league_pool"):f["playerRoleChamp:"+pid+":"+role+":"+c]=sign
        if pid and mode in ("hierarchical","interaction","league_pool"):
            f["playerChamp:"+pid+":"+c]=sign
            f["playerGlobal:"+pid]=sign
    if mode in ("matchup","proficiency_matchup","hierarchical","interaction","league_pool"):
        b,a=r["B"][i],r["R"][i];lo,hi=sorted((b,a))
        f["matchup:"+role+":"+lo+":"+hi]=1. if b==lo else -1.
    if mode in ("interaction","league_pool"):
        partners={"top":("jng",),"jng":("top","mid","sup"),"mid":("jng","sup"),"bot":("sup","jng"),"sup":("bot","jng","mid")}
        for side,sign in (("B",1),("R",-1)):
            focal=r[side][i]
            for partner in partners[role]:
                other=r[side][ROLES.index(partner)]
                if other:
                    key="rolePair:"+role+":"+focal+":"+partner+":"+other
                    f[key]=f.get(key,0.)+sign
    if mode=="league_pool":
        # Oracle league codes are environments, not verified skill tiers.
        league=r["region"]
        for key,value in list(f.items()):
            if key.startswith(("roleChamp:","matchup:","rolePair:")):
                f["leagueEffect:"+league+":"+key]=value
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
            if pid:
                counts["playerRoleChamp:"+pid+":"+role+":"+c]+=1
                counts["playerChamp:"+pid+":"+c]+=1
                counts["playerGlobal:"+pid]+=1
                counts["focalPlayer:"+role+":"+pid]+=1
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
        team_coverage={}
        for metric in METRICS:
            supported=[];missing=[];extrapolated=[]
            for role in affected:
                x,y=old["roles"][role],new["roles"][role]
                if x["status"]!="estimated" or y["status"]!="estimated":missing.append(role)
                elif x["metrics"][metric]["extrapolation"] or y["metrics"][metric]["extrapolation"]:extrapolated.append(role)
                else:supported.append(role)
            coverage[metric]={"supportedRoles":supported,"missingRoles":missing,"extrapolatedRoles":extrapolated,
                "affectedRoleResourceDelta":sum(changes[role]["ownRelativeResourceDelta"][metric] for role in supported) if not missing and not extrapolated else None}
            # Full-team comparison also captures modelled cross-role context changes.
            paired=[role for role in ROLES if role in current and role in opponent]
            unsupported=[role for role in paired if old["roles"][role]["metrics"][metric]["extrapolation"] or new["roles"][role]["metrics"][metric]["extrapolation"]]
            full=len(paired)==len(ROLES) and not unsupported
            team_coverage[metric]={"pairedRoles":paired,"extrapolatedRoles":unsupported,
                "teamResourceDelta":sum(changes[role]["ownRelativeResourceDelta"][metric] for role in paired) if full else None,
                "unchangedRoleDelta":sum(changes[role]["ownRelativeResourceDelta"][metric] for role in paired if role not in affected) if full else None}
        return {"before":old,"after":new,"changes":changes,"affectedRoles":affected,"coverage":coverage,"teamCoverage":team_coverage,"status":"research_only","noCausalDelta":True}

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

    def evaluate_grid(self,r,side,grid):
        """Consume swapScenarioGrid output without promoting conditional readiness."""
        if grid.get("interpretation")!="declared_readiness_scenarios_not_probabilities":
            raise ValueError("Invalid scenario grid")
        current=grid["current"]
        if grid["currentStatus"]!="ready":
            return {"status":"baseline_not_confirmed","rows":[]}
        groups=grid["opponentGroups"]
        ready=[o for g in groups for o in g["ready"]]
        possible=ready+[o for g in groups for o in g["conditional"]]
        if not possible:return {"status":"no_opponent_scenarios","rows":[]}
        rows=[]
        for category in ("ready","conditional"):
            for candidate in grid[category]:
                proposed=candidate["lineup"]
                scenarios={}
                team_scenarios={}
                for label,opponents in (("confirmed",ready),("possible",possible)):
                    # Different occupied role sets are evaluated independently.
                    buckets={}
                    for o in opponents:buckets.setdefault(tuple(sorted(o)),[]).append(o)
                    reports=[self.compare_responses(r,side,current,proposed,b) for b in buckets.values()]
                    metrics={}
                    for metric in METRICS:
                        summaries=[x["summary"][metric] for x in reports]
                        complete=bool(summaries) and all(x["worstCase"] is not None for x in summaries)
                        metrics[metric]={"worstCase":min(x["worstCase"] for x in summaries) if complete else None,
                            "bestCase":max(x["bestCase"] for x in summaries) if complete else None,
                            "supportedResponses":sum(x["supportedResponses"] for x in summaries),
                            "totalResponses":len(opponents)}
                    scenarios[label]=metrics
                    team_metrics={}
                    for metric in METRICS:
                        values=[row["comparison"]["teamCoverage"][metric]["teamResourceDelta"] for report in reports for row in report["responses"]]
                        known=[v for v in values if v is not None]
                        complete=bool(values) and len(known)==len(values)
                        team_metrics[metric]={"worstCase":min(known) if complete else None,"bestCase":max(known) if complete else None,
                            "supportedResponses":len(known),"totalResponses":len(values)}
                    team_scenarios[label]=team_metrics
                rows.append({"lineup":proposed,"readiness":category,"scenarios":scenarios,"teamScenarios":team_scenarios})
        # Pareto comparison of worst-case resource deltas only, on complete evidence.
        for scope,field in (("scenarios","resourceFront"),("teamScenarios","teamResourceFront")):
            eligible=[x for x in rows if x["readiness"]=="ready" and all(x[scope]["possible"][m]["worstCase"] is not None for m in METRICS)]
            def dominates(a,b):
                x=[a[scope]["possible"][m]["worstCase"] for m in METRICS]
                y=[b[scope]["possible"][m]["worstCase"] for m in METRICS]
                return all(i>=j for i,j in zip(x,y)) and any(i>j for i,j in zip(x,y))
            for row in rows:
                row[field]=None if row not in eligible else not any(dominates(x,row) for x in eligible)
        return {"status":"research_only","rows":rows,"limitations":"Resource-only Pareto front over declared possible responses; not a strategic recommendation or win probability."}

def self_test():
    r={"day":"2026-03-01","patch":"16.04","region":"L","blue":"b","red":"r","players":{}}
    metric={"mode":"role","model":{"intercept":0.,"coefficients":{"roleChamp:top:A":1.,"roleChamp:mid:A":-1.}},
        "scale":dict.fromkeys(ROLES,100.),"support":{"roleChamp:top:A":10},
        "validationResidualQuantiles":{role:[-100.,100.] for role in ROLES}}
    p=RolePower({"schema":1,"status":"research_only","evaluationStart":"2026-02-23","trainedThrough":"2025-08-31",
        "calibratedThrough":"2026-02-22","sourceThrough":"2026-05-22","metrics":dict.fromkeys(METRICS,metric)})
    q={**r,"B":["A","E","B","F","G"],"R":["C","H","D","I","J"],"players":{("B","top"):"p1"}}
    assert row_features(q,"top","proficiency")["playerRoleChamp:p1:top:A"]==1
    assert "playerRoleChamp:p1:top:A" not in row_features(q,"top","patch")
    out=p.compare(r,"B",{"top":"A","mid":"B"},{"top":"B","mid":"A"},{"top":"C","mid":"D"})
    assert out["changes"]["top"]["ownRelativeResourceDelta"]["gold"]==-100
    assert out["changes"]["mid"]["ownRelativeResourceDelta"]["gold"]==-100
    assert out["changes"]["jng"]["status"]=="not_comparable"
    assert out["before"]["roles"]["top"]["metrics"]["gold"]["evidence"]["B"]["roleGames"]==10
    assert out["after"]["roles"]["mid"]["metrics"]["gold"]["extrapolation"]
    assert out["affectedRoles"]==["top","mid"]
    assert out["teamCoverage"]["gold"]["teamResourceDelta"] is None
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
    grid={"interpretation":"declared_readiness_scenarios_not_probabilities","current":{"top":"A","mid":"B"},"currentStatus":"ready",
        "ready":[{"lineup":{"top":"A","mid":"B"}},{"lineup":{"top":"B","mid":"A"}}],"conditional":[],
        "opponentGroups":[{"ready":[{"top":"C","mid":"D"}],"conditional":[{"top":"D","mid":"C"}]}]}
    evaluated=p.evaluate_grid(r,"B",grid)
    assert evaluated["rows"][0]["resourceFront"] is True
    assert evaluated["rows"][1]["resourceFront"] is False
    assert evaluated["rows"][1]["scenarios"]["possible"]["gold"]["totalResponses"]==2
    full_own={"top":"A","mid":"B","jng":"E","bot":"F","sup":"G"}
    full_opp={"top":"C","mid":"D","jng":"H","bot":"I","sup":"J"}
    metric["support"].update({"roleChamp:"+role+":"+c:10 for lineup in (full_own,full_opp) for role,c in lineup.items()})
    full=p.compare(r,"B",full_own,{**full_own,"top":"B","mid":"A"},full_opp)
    assert full["teamCoverage"]["gold"]["teamResourceDelta"]==-200
    assert full["teamCoverage"]["gold"]["unchangedRoleDelta"]==0
    assert evaluated["rows"][0]["teamResourceFront"] is None
    full_grid={**grid,"current":full_own,"ready":[{"lineup":full_own},{"lineup":{**full_own,"top":"B","mid":"A"}}],
        "opponentGroups":[{"ready":[full_opp],"conditional":[]}]}
    full_eval=p.evaluate_grid(r,"B",full_grid)
    assert full_eval["rows"][0]["teamResourceFront"] is True
    assert full_eval["rows"][1]["teamResourceFront"] is False
    grid["currentStatus"]="conditional"
    assert p.evaluate_grid(r,"B",grid)["status"]=="baseline_not_confirmed"
    print("ROLE_POWER_BUNDLE_TEST passed")
if __name__=="__main__":self_test()
