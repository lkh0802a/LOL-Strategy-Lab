"""Lexical evidence candidates, not confirmed mechanics or absence labels."""
import argparse
import json
import pathlib
import re
import html

PATTERNS={
 "stun":r"\bstun(?:s|ned|ning)?\b",
 "root":r"\broot(?:s|ed|ing)?\b",
 "slow":r"\bslow(?:s|ed|ing)?\b",
 "knockup":r"\bknock(?:s|ed|ing)? (?:them |enemies |targets? )?(?:up|airborne)\b|\bairborne\b",
 "silence":r"\bsilenc(?:e|es|ed|ing)\b",
 "shield":r"\bshield(?:s|ed|ing)?\b",
 "heal":r"\bheal(?:s|ed|ing)?\b",
 "dash":r"\bdash(?:es|ed|ing)?\b",
 "teleport":r"\bteleport(?:s|ed|ing)?\b",
 "untargetable":r"\buntargetable\b",
 "true_damage":r"\btrue damage\b",
 "movement_speed":r"\bmovement speed\b",
 "attack_speed":r"\battack speed\b",
 "stealth":r"\b(?:stealth|invisible|camouflage)\b",
 "terrain":r"\b(?:terrain|wall|walls)\b",
 "stack":r"\bstack(?:s|ed|ing)?\b",
}
def extract(payload):
    rows=[]
    for champ in payload["champions"]:
        lang=champ["languages"]["en_US"]
        for slot,spell in zip(("P","Q","W","E","R"),[lang["passive"],*lang["spells"]]):
            for field in ("description","tooltip"):
                raw=spell.get(field)
                if not isinstance(raw,str): continue
                text=html.unescape(re.sub(r"<[^>]*>"," ",raw))
                for feature,pattern in PATTERNS.items():
                    for match in re.finditer(pattern,text,re.I):
                        rows.append({"championKey":champ["key"],"riotId":champ["id"],"slot":slot,
                            "feature":feature,"field":field,"match":match.group(),
                            "evidence":text[max(0,match.start()-100):match.end()+100],
                            "source":lang["url"],"sha256":lang["sha256"],"status":"unreviewed"})
    return {"version":payload["version"],"candidates":rows,"count":len(rows),
        "limitations":"Lexical matches can refer to enemies, conditions, negation or other abilities. Missing matches are unknown, not absence. No strength ratings."}
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--input",default="runtime/mechanics/catalog.json")
    p.add_argument("--output",default="runtime/mechanics/candidates.json")
    a=p.parse_args()
    result=extract(json.loads(pathlib.Path(a.input).read_text()))
    pathlib.Path(a.output).write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
    print("CANDIDATE_REPORT "+json.dumps({"version":result["version"],"count":result["count"],"champions":len({r["championKey"] for r in result["candidates"]})}))
