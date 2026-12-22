"""Research-only neutral-context scenario export; no raw match/player records."""
import datetime as dt
import json
from process_history import PRIORS,keys
from competitive_backtest import ROLES

FAMILIES=("side","shared","role","patch","matchup")

def export_metric(h,day,scales,vec,model,mode,fields,errors,rows):
    d=dt.date.fromisoformat(day).toordinal()
    records=[]
    for key in sorted(h.data):
        family=key[0]
        if family not in FAMILIES:continue
        s,n=h.read(key,d)
        records.append([list(key),s/(n+(20 if family=="side" else PRIORS[family])),n])
    out={"mode":mode,"fields":list(fields),"scale":scales,"intercept":float(model.intercept_),
         "coefficients":dict(zip(vec.get_feature_names_out(),map(float,model.coef_))),
         "entries":records,"testMAE":errors}
    # Parity references use champion-role identities only, no player/team details.
    examples=[]
    for r in rows[-3:]:
        role=ROLES[0];f={"role:"+role:1.}
        groups=keys(r,role)
        for k in fields:
            v=h.mean(("side",role),d,20) if k=="side" else sum(s*h.mean(key,d,PRIORS[k]) for key,s in groups[k]) if k in FAMILIES else 0.
            f[k]=v;f[role+":"+k]=v
        examples.append({"role":role,"blue":r["B"][0],"red":r["R"][0],"patchYear":r["day"][:4],"patch":r["patch"],
                         "expected":float(model.predict(vec.transform([f]))[0])*scales[role]})
    out["parity"]=examples
    return out
