"""Observed usage evidence, not a claim of viability or causal skill."""
from collections import Counter
from datetime import date
from math import exp,log
from competitive_backtest import ROLES

def evidence(rows,cutoff,half_life=90):
    if half_life<=0:raise ValueError("Positive half life required")
    day=date.fromisoformat(cutoff)
    role=Counter();champ=Counter();player=Counter();player_role=Counter();pair=Counter()
    raw=Counter()
    for r in rows:
        age=(day-date.fromisoformat(r["day"])).days
        if age<=0:continue
        w=exp(-log(2)*age/half_life)
        for side in ("B","R"):
            for pos,c in zip(ROLES,r[side]):
                role[c,pos]+=w;champ[c]+=w;raw[c,pos]+=1
                pid=r["players"].get((side,pos))
                if pid:
                    player[pid]+=w;player_role[pid,pos]+=w;pair[pid,pos,c]+=w
    return role,champ,player,player_role,pair,raw

def query(index,c,pos,pid=None,prior=5):
    if prior<=0:raise ValueError("Positive prior required")
    role,champ,player,player_role,pair,raw=index
    result={"champion":c,"role":pos,"observedGames":raw[c,pos],"weightedGames":role[c,pos],
        "weightedChampionGames":champ[c],"roleUsage":(role[c,pos]+prior/5)/(champ[c]+prior),
        "status":"observed" if raw[c,pos] else "unknown"}
    if pid:
        result.update({"playerWeightedGames":player[pid],"playerRoleGames":player_role[pid,pos],
            "playerChampionRoleGames":pair[pid,pos,c],"playerEvidence":"observed" if pair[pid,pos,c]>0 else "unknown"})
    return result

def self_test():
    r={"day":"2026-01-01","B":list("ABCDE"),"R":list("FGHIJ"),"players":{("B","top"):"p"}}
    idx=evidence([r],"2026-01-02")
    assert query(idx,"A","top","p")["observedGames"]==1
    assert query(idx,"A","mid","p")["status"]=="unknown"
    assert query(evidence([r],"2026-01-01"),"A","top")["observedGames"]==0
    print("ROLE_EVIDENCE_TEST passed")
if __name__=="__main__":self_test()
