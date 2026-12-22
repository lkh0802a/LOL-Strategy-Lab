"""Human-in-the-loop swap support. Research estimates are evidence, not instructions."""
from math import isfinite
from partial_draft import assignments,ROLES
from draft_model_bundle import probability
from temporal_partial import features,PICK_COUNTS

STATUSES={"ready","conditional","unavailable","unknown"}

def role_evidence(scorer,r,side,role,champion,opponent=None):
    """Role-specific residual association and support, not a causal tier or competence."""
    if side not in ("B","R") or role not in ROLES:raise ValueError("Invalid side or role")
    h,d=scorer.h,scorer.day
    def entry(k,prior):
        _,n=h.read(k,d)
        return {"estimate":h.mean(k,d,prior) if n>0 else None,"weightedGames":n,"status":"observed" if n>0 else "unknown"}
    player=r["players"].get((side,role))
    out={"champion":champion,"role":role,"player":player,
         "roleEffect":entry(("champ",role,champion),20),
         "patchRoleEffect":entry(("patch",r["day"][:4],r["patch"],role,champion),20),
         "playerChampionRole":entry(("familiarity",player,role,champion),30) if player else None,
         "matchup":None}
    if opponent is not None:
        if opponent==champion:raise ValueError("Duplicate opponent champion")
        lo,hi=sorted((champion,opponent))
        e=entry(("matchup",role,lo,hi),30)
        if e["estimate"] is not None:e["estimate"]*=1 if champion==lo else -1
        out["matchup"]={"opponent":opponent,**e}
    return out

def assess(picks,allowed,roster,readiness,evaluate,current=None,evidence=None):
    """Roster maps role -> player. Readiness keyed by (player,role,champion).
    Only explicit readiness can establish ready; unavailable is excluded.
    Unknown and conditional are retained, separately from ready choices.
    evaluate returns comparable own-side estimated utility.
    """
    if set(roster)-set(ROLES):raise ValueError("Unknown role")
    ids=[p for p in roster.values() if p is not None]
    if len(ids)!=len(set(ids)):raise ValueError("Duplicate player")
    for k,e in readiness.items():
        if len(k)!=3 or k[1] not in ROLES or e.get("status") not in STATUSES:raise ValueError("Invalid readiness")
    out={"ready":[],"conditional":[],"excluded":[],"current":None,"status":"decision_support_only"}
    for lineup in assignments(picks,allowed):
        checks=[]
        for role,c in lineup.items():
            pid=roster.get(role)
            e=readiness.get((pid,role,c),{}) if pid is not None else {}
            checks.append({"player":pid,"role":role,"champion":c,"status":e.get("status","unknown"),"note":e.get("note"),
                           "roleEvidence":evidence(role,c) if evidence else None})
        statuses={x["status"] for x in checks}
        category="excluded" if "unavailable" in statuses else ("conditional" if statuses&{"conditional","unknown"} else "ready")
        row={"lineup":lineup,"checks":checks,"category":category,
             "moves":None if current is None else {c:role for role,c in lineup.items() if current.get(role)!=c}}
        if category!="excluded":
            v=float(evaluate(lineup))
            if not isfinite(v):raise ValueError("Invalid strategic evaluation")
            row["estimatedUtility"]=v
        out[category].append(row)
        if current is not None and lineup==current:out["current"]=row
    for category in ("ready","conditional"):
        out[category].sort(key=lambda x:x["estimatedUtility"],reverse=True)
        for row in out[category]:
            base=out["current"]
            row["estimatedDelta"]=None if base is None or "estimatedUtility" not in base else row["estimatedUtility"]-base["estimatedUtility"]
    out["readyOptionsAvailable"]=bool(out["ready"])
    out["requiresPlayerConfirmation"]=bool(out["conditional"])
    return out

def evaluate_with_scorer(scorer,r,side,picks,allowed,readiness,opponent_lineup,current=None,role_power=None):
    """Own-side role reassessment against an explicitly supplied opponent allocation.
    No assumption that opponent will actually use this allocation."""
    if side not in ("B","R"):raise ValueError("Invalid side")
    other="R" if side=="B" else "B"
    allp=list(picks[side])+list(picks[other])
    if len(set(allp))!=len(allp) or not set(allp)<=scorer.known:raise ValueError("Invalid champions")
    if set(opponent_lineup)-set(ROLES) or sorted(opponent_lineup.values())!=sorted(picks[other]):raise ValueError("Invalid opponent allocation")
    stage=(len(picks["B"]),len(picks["R"]))
    if stage not in PICK_COUNTS:raise ValueError("Invalid stage")
    model=scorer.bundle["models"][f"{stage[0]}-{stage[1]}"]
    ctx=scorer.context(r)
    def evaluate(lineup):
        by_side={side:lineup,other:opponent_lineup}
        known={s:{c:role for role,c in a.items()} for s,a in by_side.items()}
        p=probability(model,features(r,picks,scorer.h,scorer.day,ctx,known))
        return p if side=="B" else 1-p
    roster={role:r["players"].get((side,role)) for role in ROLES}
    result=assess(picks[side],allowed,roster,readiness,evaluate,current,
                  lambda role,c:role_evidence(scorer,r,side,role,c,opponent_lineup.get(role)))
    if role_power is not None:
        for category in ("ready","conditional"):
            for row in result[category]:
                lineup=row["lineup"]
                if current is not None and sorted(current.values())==sorted(lineup.values()):
                    row["resourceTradeoffs"]=role_power.compare(r,side,current,lineup,opponent_lineup)
                else:
                    row["resourceTradeoffs"]={"status":"no_comparable_current_assignment"}
        result["resourceEvidenceUsedForRanking"]=False
    result["opponentScenario"]=opponent_lineup
    result["estimateType"]="exploratory fixed-allocation score; not a validated causal gain"
    return result

def self_test():
    from draft_model_bundle import Scorer,dump_history
    from temporal_draft import History
    from datetime import date
    picks=["A","B"];allowed={c:{"top","mid"} for c in picks};roster={"top":"t","mid":"m"}
    current={"top":"A","mid":"B"}
    readiness={("t","top","A"):{"status":"ready"},("m","mid","B"):{"status":"ready"},
               ("t","top","B"):{"status":"unavailable"},("m","mid","A"):{"status":"ready"}}
    eval_fn=lambda a:float(a["mid"]=="A")
    result=assess(picks,allowed,roster,readiness,eval_fn,current)
    assert result["ready"][0]["lineup"]==current and len(result["excluded"])==1
    del readiness[("t","top","B")]
    result=assess(picks,allowed,roster,readiness,eval_fn,current)
    assert result["conditional"][0]["estimatedDelta"]==1 and result["ready"][0]["lineup"]==current
    readiness[("t","top","B")]={"status":"ready"}
    assert assess(picks,allowed,roster,readiness,eval_fn,current)["ready"][0]["lineup"]=={"mid":"A","top":"B"}
    day=date.fromisoformat("2026-01-02").toordinal();h=History(180)
    h.add(("champ","top","A"),day,4,20);h.add(("champ","mid","A"),day,-2,20)
    bundle={"schema":1,"status":"research_only","asOf":"2026-01-02","history":dump_history(h),
            "sideHistory":dump_history(History(180)),"champions":["A","B","C"],"models":{"1-1":{"intercept":0.,"coefficients":{"champ":10.}}}}
    scorer=Scorer(bundle);r={"day":bundle["asOf"],"patch":"16.01","region":"L","players":{("B","top"):"t",("B","mid"):"m"}}
    top=role_evidence(scorer,r,"B","top","A")
    mid=role_evidence(scorer,r,"B","mid","A")
    assert top["roleEffect"]["estimate"]>mid["roleEffect"]["estimate"]
    assert role_evidence(scorer,r,"B","sup","A")["roleEffect"]["estimate"] is None
    out=evaluate_with_scorer(scorer,r,"B",{"B":["A"],"R":["C"]},{"A":{"top","mid"}},{("t","top","A"):{"status":"ready"}},{"mid":"C"})
    assert len(out["ready"])==1 and len(out["conditional"])==1
    assert out["ready"][0]["checks"][0]["roleEvidence"]["role"]=="top"
    class ResourceStub:
        def compare(self,r,side,current,proposed,opponent):
            return {"status":"research_only","current":current,"proposed":proposed}
    ready={("t","top","A"):{"status":"ready"}}
    q=evaluate_with_scorer(scorer,r,"B",{"B":["A"],"R":["C"]},{"A":{"top","mid"}},ready,{"mid":"C"},current={"top":"A"},role_power=ResourceStub())
    assert q["ready"][0]["resourceTradeoffs"]["status"]=="research_only"
    assert q["conditional"][0]["resourceTradeoffs"]["proposed"]=={"mid":"A"}
    assert q["resourceEvidenceUsedForRanking"] is False
    print("SWAP_SUPPORT_TEST passed")
if __name__=="__main__":self_test()
