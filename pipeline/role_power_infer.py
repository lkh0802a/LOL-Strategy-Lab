"""Local research inference. No fitting, external calls or coefficient disclosure."""
import datetime as dt
import hashlib
import json
import pathlib
import re
import sys
from role_power_bundle import RolePower,ROLES
from competitive_sample import patch_key

def infer(bundle,request):
    ctx=request["context"]
    day=dt.date.fromisoformat(ctx["day"])
    if day.isoformat()!=ctx["day"] or day>dt.datetime.now(dt.timezone.utc).date():
        raise ValueError("Invalid analysis date")
    if not bundle["trainedThrough"]<=bundle["calibratedThrough"]<bundle["evaluationStart"]<=ctx["day"]:
        raise ValueError("Model calibration precedes analysis date required")
    patch=patch_key(ctx["patch"],day.year)
    if patch is None:raise ValueError("Explicit Oracle patch required")
    if not all(isinstance(ctx[k],str) and ctx[k].strip() for k in ("region","blue","red")):
        raise ValueError("Explicit league and team identity or unknown sentinel required")
    players={}
    for side,values in ctx.get("players",{}).items():
        if side not in ("B","R") or not isinstance(values,dict) or set(values)-set(ROLES):raise ValueError("Invalid player mapping")
        for role,pid in values.items():
            if not isinstance(pid,str) or not pid.strip():raise ValueError("Invalid source player ID")
            players[side,role]=pid
    scenarios=request["scenarios"]
    if not isinstance(scenarios,list) or not 1<=len(scenarios)<=48:raise ValueError("1–48 scenarios required")
    ids=[s["id"] for s in scenarios]
    if len(set(ids))!=len(ids) or not all(isinstance(i,str) and i for i in ids):raise ValueError("Invalid scenario IDs")
    scorer=RolePower(bundle)
    r={"day":ctx["day"],"patch":patch,"region":ctx["region"],"blue":ctx["blue"],"red":ctx["red"],"players":players}
    rows=[]
    for s in scenarios:
        b,a=s["B"],s["R"]
        if set(b)!=set(ROLES) or set(a)!=set(ROLES) or not all(isinstance(c,str) and c.strip() for c in [*b.values(),*a.values()]):
            raise ValueError("Full assigned lineups required")
        z=scorer.estimate(r,b,a)
        rows.append({"id":s["id"],"estimate":z})
    return {"status":"research_only","context":ctx,"rows":rows,
        "sourceAgeDays":(day-dt.date.fromisoformat(bundle["sourceThrough"])).days,
        "calibrationAgeDays":(day-dt.date.fromisoformat(bundle["calibratedThrough"])).days,
        "limitations":"Full lineup scenario estimates only. Unseen context and old patches are extrapolations in practice; role support alone does not establish validity."}

def main():
    if len(sys.argv)!=2:raise ValueError("Local bundle path required")
    raw=pathlib.Path(sys.argv[1]).read_bytes()
    request=json.loads(sys.stdin.read(150001))
    result=infer(json.loads(raw),request)
    result["bundleSha256"]=hashlib.sha256(raw).hexdigest()
    print(json.dumps(result,ensure_ascii=False,allow_nan=False))

if __name__=="__main__":main()
