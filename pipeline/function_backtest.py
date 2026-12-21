"""Exploratory function proxies; never interpret lexical matches as confirmed abilities."""
import collections
import datetime as dt
import json
import pathlib
import sqlite3
import numpy as np
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import LogisticRegression, Ridge
from champion_mechanics import collect
from mechanics_candidates import extract as extract_candidates
from process_backtest import extract, finite, features
from competitive_backtest import ROLES, role_policy
from competitive_sample import catalog_map
from state_backtest import split, scores, state_vector, STATE
from build_pro_baseline import SOURCES, LEAGUES
from download_pro import download
from pro_data import import_snapshot

def run():
    root=pathlib.Path("runtime/function-backtest");root.mkdir(parents=True,exist_ok=True)
    catalog=json.loads(pathlib.Path("data/champions/catalog.json").read_text())
    collect(catalog["patch"],root/"mechanics.json")
    evidence=extract_candidates(json.loads((root/"mechanics.json").read_text()))
    names={str(c["key"]):c["name"] for c in catalog["champions"]}
    funcs=collections.defaultdict(set)
    for e in evidence["candidates"]: funcs[names[e["championKey"]]].add(e["feature"])
    db=root/"matches.sqlite"; snaps=[]
    for i,src in enumerate(SOURCES):
        p=root/f"source-{i}.csv";download(src["url"],p)
        snaps.append(import_snapshot(p,db)["snapshot"])
    with sqlite3.connect(db) as conn:
        rows,excluded=extract(conn,list(reversed(snaps)),catalog_map(catalog),dt.datetime.now(dt.timezone.utc).date().isoformat(),leagues=None)
    parts=split(rows); policy=role_policy(parts[0])
    known=set(names.values())
    missing=sorted({c for r in rows for side in ("B","R") for c in r[side] if c not in known})
    if missing: raise ValueError("Unmapped champions: "+str(missing))
    def draft(r,mode):
        f={str(k):v for k,v in features(r,"player",policy).items()}
        if mode=="identity": return {str(k):v for k,v in features(r,"champion",policy).items()}
        if mode=="player": return f
        counts={}
        for side,sign in (("B",1),("R",-1)):
            count=collections.Counter()
            for role,c in zip(ROLES,r[side]):
                for k in funcs[c]:
                    f[f"role:{role}:{k}"]=f.get(f"role:{role}:{k}",0)+sign
                    count[k]+=1
            counts[side]=count
            for k,v in count.items(): f["count:"+k]=f.get("count:"+k,0)+sign*v
            if mode=="relations":
                keys=sorted(count)
                for i,k in enumerate(keys):
                    for j in keys[i:]:
                        v=count[k]*(count[k]-1)/2 if k==j else count[k]*count[j]
                        f[f"pair:{k}:{j}"]=f.get(f"pair:{k}:{j}",0)+sign*v
        if mode=="relations":
            for k,a in counts["B"].items():
                for j,b in counts["R"].items():
                    f[f"opposed:{k}:{j}"]=f.get(f"opposed:{k}:{j}",0)+a*b
                    f[f"opposed:{j}:{k}"]=f.get(f"opposed:{j}:{k}",0)-a*b
        return f
    # Nested regularized deviations: shared champion, role, patch, and player familiarity.
    def hierarchical(r,mode):
        f=draft(r,"player")
        for side,sign in (("B",1),("R",-1)):
            for role,c in zip(ROLES,r[side]):
                pid=r["players"].get((side,role))
                keys=[("champ",c),("role",role,c)]
                if mode!="shared": keys.append(("patch",r["day"][:4],r["patch"],role,c))
                if mode=="familiarity" and pid: keys.append(("familiarity",pid,role,c))
                for key in keys:
                    scale={"champ":1.,"role":.7,"patch":.35,"familiarity":.35}[key[0]]
                    k=str(key);f[k]=f.get(k,0)+sign*scale
        return f
    hierarchy={}
    for mode in ("shared","patch","familiarity"):
        vec=DictVectorizer()
        x=vec.fit_transform([hierarchical(r,mode) for r in parts[0]])
        val=vec.transform([hierarchical(r,mode) for r in parts[1]])
        vy=np.asarray([r["y"] for r in parts[1]])
        candidates=[]
        for C in (.01,.1,1.):
            model=LogisticRegression(C=C,max_iter=2000).fit(x,[r["y"] for r in parts[0]])
            candidates.append((scores(vy,model.predict_proba(val)[:,1])["logLoss"],C,model))
        _,C,model=min(candidates,key=lambda t:t[0])
        hierarchy[mode]={"C":C,"validationGrid":[{"C":c,"logLoss":loss} for loss,c,_ in candidates],"converged":bool(max(model.n_iter_)<model.max_iter)}
        for label,part in zip(("validation","test"),parts[1:]):
            hierarchy[mode][label]={}
            for group in ("all","top","other"):
                subset=[r for r in part if group=="all" or (r["region"] in LEAGUES)==(group=="top")]
                if subset:hierarchy[mode][label][group]=scores(np.asarray([r["y"] for r in subset]),model.predict_proba(vec.transform([hierarchical(r,mode) for r in subset]))[:,1])
    # Randomly masked final lineups are a proxy, not actual observed draft prefixes.
    from partial_draft import masked_features
    rng=np.random.default_rng(2026)
    def masked(part,n):
        result=[]
        for r in part:
            sides=[]
            for side in ("B","R"):
                ix=rng.choice(5,n,replace=False)
                sides.append({ROLES[i]:r[side][i] for i in ix})
            result.append(masked_features(*sides))
        return result
    partial={}
    for n in (1,2,3,4,5):
        vec=DictVectorizer()
        x=vec.fit_transform(masked(parts[0],n))
        model=LogisticRegression(C=.1,max_iter=2000).fit(x,[r["y"] for r in parts[0]])
        partial[str(n)]={label:scores(np.asarray([r["y"] for r in part]),model.predict_proba(vec.transform(masked(part,n)))[:,1]) for label,part in zip(("validation","test"),parts[1:])}
    # Matched masks across all variants; tune on validation only.
    partial_repair={}
    for n in (1,2,3,4,5):
        masks=[masked(part,n) for part in parts]
        yy=[np.asarray([r["y"] for r in part]) for part in parts]
        variants={"constant":{"validation":scores(yy[1],np.full(len(yy[1]),yy[0].mean())),"test":scores(yy[2],np.full(len(yy[2]),yy[0].mean()))}}
        for mode in ("context","champion","context_champion"):
            fs=[]
            for part,mask in zip(parts,masks):
                fs.append([{**({str(k):v for k,v in features(r,"player",policy).items()} if mode!="champion" else {}),**(m if mode!="context" else {})} for r,m in zip(part,mask)])
            vec=DictVectorizer();xx=[vec.fit_transform(fs[0]),vec.transform(fs[1]),vec.transform(fs[2])]
            grid=[]
            for C in (.0001,.001,.01,.1):
                model=LogisticRegression(C=C,max_iter=2000).fit(xx[0],yy[0])
                grid.append((scores(yy[1],model.predict_proba(xx[1])[:,1])["logLoss"],C,model))
            _,C,model=min(grid,key=lambda t:t[0])
            variants[mode]={"C":C,"validation":scores(yy[1],model.predict_proba(xx[1])[:,1]),"test":scores(yy[2],model.predict_proba(xx[2])[:,1])}
        partial_repair[str(n)]=variants
    from role_evidence import evidence,query
    role_report={}
    for label,part in zip(("validation","test"),parts[1:]):
        history=parts[0] if label=="validation" else parts[0]+parts[1]
        cutoff=min(r["day"] for r in part)
        role_report[label]={}
        for half in (30,90,180):
            idx=evidence(history,cutoff,half)
            obs=[query(idx,c,pos,r["players"].get((side,pos))) for r in part for side in ("B","R") for pos,c in zip(ROLES,r[side])]
            role_report[label][str(half)]={"appearances":len(obs),"unseenRole":sum(x["status"]=="unknown" for x in obs),"unseenPlayerRoleChampion":sum(x.get("playerEvidence")=="unknown" for x in obs),"missingPlayer":sum("playerEvidence" not in x for x in obs),"roleLogLoss":float(-np.mean(np.log([x["roleUsage"] for x in obs])))}
    report={"partialRepair":partial_repair,"roleEvidence":role_report,"partialMasked":partial,"hierarchy":hierarchy,"counts":list(map(len,parts)),"excluded":excluded,"catalogPatch":catalog["patch"],
        "coveredChampions":len([v for v in funcs.values() if v]),"models":{},
        "limitations":"Current-patch lexical proxies applied retrospectively; no causal or production claims; repeated holdout."}
    for mode in ("player","identity","functions","relations"):
        vec=DictVectorizer()
        x=vec.fit_transform([draft(r,mode) for r in parts[0]])
        model=LogisticRegression(C=.1,max_iter=2000).fit(x,[r["y"] for r in parts[0]])
        res={"converged":bool(max(model.n_iter_)<model.max_iter),"features":x.shape[1]}
        for label,part in zip(("validation","test"),parts[1:]):
            res[label]={}
            for group in ("all","top","other"):
                subset=[r for r in part if group=="all" or (r["region"] in LEAGUES)==(group=="top")]
                if not subset:continue
                res[label][group]=scores(np.asarray([r["y"] for r in subset]),model.predict_proba(vec.transform([draft(r,mode) for r in subset]))[:,1])
        res["process"]={}
        for target in ("gold10","gold15","goldDelta15to20","xp15","cs15","dragons","towers"):
            y=np.asarray([r["targets"].get(target) if finite(r["targets"].get(target)) else np.nan for r in parts[0]])
            keep=np.isfinite(y)
            if keep.sum()<100:continue
            reg=Ridge(alpha=30).fit(x[keep],y[keep])
            res["process"][target]={}
            for label,part in zip(("validation","test"),parts[1:]):
                subset=[r for r in part if finite(r["targets"].get(target))]
                if subset:
                    pred=reg.predict(vec.transform([draft(r,mode) for r in subset]))
                    res["process"][target][label]={"n":len(subset),"mae":float(np.mean(abs(pred-np.asarray([r["targets"][target] for r in subset]))))}
        report["models"][mode]=res
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2))
    print("FUNCTION_REPORT "+json.dumps(report,ensure_ascii=False,allow_nan=False))
if __name__=="__main__":run()
