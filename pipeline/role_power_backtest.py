"""Pregame prediction of role-relative 15-minute resources; not causal lane strength."""
import datetime as dt
import json
import pathlib
import sqlite3
import numpy as np
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import Ridge
from process_backtest import extract,features,finite
from competitive_backtest import ROLES,role_policy
from competitive_sample import catalog_map
from state_backtest import split
from build_pro_baseline import SOURCES
from download_pro import download
from pro_data import import_snapshot
from role_power_bundle import row_features,portable,predict,support,RolePower,MODES

def run():
    root=pathlib.Path("runtime/role-power");root.mkdir(parents=True,exist_ok=True)
    catalog=json.loads(pathlib.Path("data/champions/catalog.json").read_text())
    db=root/"matches.sqlite";snaps=[]
    for i,src in enumerate(SOURCES):
        p=root/f"source-{i}.csv";download(src["url"],p)
        snaps.append(import_snapshot(p,db)["snapshot"])
    with sqlite3.connect(db) as conn:
        rows,excluded=extract(conn,list(reversed(snaps)),catalog_map(catalog),dt.datetime.now(dt.timezone.utc).date().isoformat(),leagues=None)
    parts=split(rows);policy=role_policy(parts[0])
    report={"counts":list(map(len,parts)),"excluded":excluded,"metrics":{},
            "limitations":"Role-relative resource differentials reflect team allocation, opponent, play, and champion effects. Not pure lane ability or causal swap gain. No actual pick order. Repeated holdout."}
    exported={}
    for metric in ("gold","xp","cs"):
        samples=[[(r,i,role,float(r["targets"][f"{role}_{metric}15"])) for r in part for i,role in enumerate(ROLES) if finite(r["targets"].get(f"{role}_{metric}15"))] for part in parts]
        scale={}
        for role in ROLES:
            z=np.asarray([v for _,_,p,v in samples[0] if p==role])
            if len(z)<100:raise ValueError("Insufficient role observations")
            scale[role]=max(1.,float(np.std(z)))
        yy=[np.asarray([v/scale[role] for _,_,role,v in part]) for part in samples]
        result={};packs={};test_errors={}
        counts=support(samples[0])
        def proficiency_count(x):
            r,_,role,_=x;i=ROLES.index(role)
            return min(counts.get("playerRoleChamp:"+str(r["players"].get((side,role)))+":"+role+":"+r[side][i],0) for side in ("B","R"))
        test_support=np.asarray([proficiency_count(x) for x in samples[2]])
        for mode in MODES:
            vec=DictVectorizer()
            xx=[vec.fit_transform([row_features(x[0],x[2],mode) for x in samples[0]])]
            xx.extend(vec.transform([row_features(x[0],x[2],mode) for x in p]) for p in samples[1:])
            candidates=[]
            # Feature-family shrinkage: rare player/champion effects need not share
            # the same penalty as stable team or champion effects.
            names=vec.get_feature_names_out()
            proficiency=np.asarray([k.startswith("playerRoleChamp:") for k in names])
            shared_proficiency=np.asarray([k.startswith("playerChamp:") for k in names])
            profiles=((1.,1.),(4.,1.),(16.,1.),(4.,4.),(16.,4.)) if mode in ("hierarchical","interaction","league_pool") else tuple((v,1.) for v in ((1.,4.,16.) if proficiency.any() else (1.,)))
            pairs=np.asarray([k.startswith("rolePair:") for k in names])
            league_effect=np.asarray([k.startswith("leagueEffect:") for k in names])
            for multiplier,shared_multiplier in profiles:
                weights=np.where(proficiency,1./np.sqrt(multiplier),np.where(shared_proficiency,1./np.sqrt(shared_multiplier),np.where(pairs,0.5,np.where(league_effect,0.25,1.))))
                train=xx[0].multiply(weights).tocsr()
                val=xx[1].multiply(weights).tocsr()
                for alpha in (3.,30.,300.):
                    m=Ridge(alpha=alpha,solver="lsqr").fit(train,yy[0])
                    pred=m.predict(val);loss=float(np.mean(abs(pred-yy[1])))
                    candidates.append((loss,alpha,m,multiplier,weights,shared_multiplier))
            loss,alpha,m,multiplier,weights,shared_multiplier=min(candidates,key=lambda a:a[0])
            # Fold feature scaling into coefficients for unchanged portable inference.
            m.coef_=m.coef_*weights
            result[mode]={"alpha":alpha,"proficiencyPenaltyMultiplier":multiplier,"sharedProficiencyPenaltyMultiplier":shared_multiplier,"validationNormalizedMAE":loss}
            pack=portable(vec,m)
            check=np.asarray([predict(pack,row_features(x[0],x[2],mode)) for x in samples[2]])
            if not np.allclose(check,m.predict(xx[2]),atol=1e-9,rtol=1e-9):raise ValueError("Portable prediction mismatch")
            if not np.isclose(np.mean(abs(m.predict(xx[1])-yy[1])),loss,atol=1e-9,rtol=1e-9):raise ValueError("Scaled validation prediction mismatch")
            residual=yy[1]-m.predict(xx[1])
            packs[mode]={"mode":mode,"model":pack,"scale":scale,
                "validationResidualQuantiles":{role:np.quantile(residual[np.asarray([p==role for _,_,p,_ in samples[1]])]*scale[role],[.1,.9]).tolist() for role in ROLES}}
            for i,label in ((1,"validation"),(2,"test")):
                error=abs(m.predict(xx[i])-yy[i])
                by_role={}
                for role in ROLES:
                    keep=np.asarray([p==role for _,_,p,_ in samples[i]])
                    if keep.any():by_role[role]={"n":int(keep.sum()),"mae":float(error[keep].mean()*scale[role])}
                result[mode][label]={"normalizedMAE":float(error.mean()),"normalizedRMSE":float(np.sqrt(np.mean(error**2))),"role":by_role}
                if i==2:
                    test_errors[mode]=error
                    result[mode][label]["proficiencySupport"]={}
                    for name,keep in (("zero",test_support==0),("oneToFour",(test_support>=1)&(test_support<5)),("fivePlus",test_support>=5)):
                        result[mode][label]["proficiencySupport"][name]={"n":int(keep.sum()),"normalizedMAE":float(error[keep].mean()) if keep.any() else None}
        # Recency-weighted challenger: fixed training cutoff, no validation outcomes in fit.
        mode="interaction"
        vec=DictVectorizer()
        xx=[vec.fit_transform([row_features(x[0],x[2],mode) for x in samples[0]])]
        xx.extend(vec.transform([row_features(x[0],x[2],mode) for x in p]) for p in samples[1:])
        cutoff=max(dt.date.fromisoformat(x[0]["day"]) for x in samples[0])
        ages=np.asarray([(cutoff-dt.date.fromisoformat(x[0]["day"])).days for x in samples[0]])
        names=vec.get_feature_names_out()
        candidates=[]
        for half_life in (90.,180.,365.,730.):
            sw=np.exp2(-ages/half_life)
            sw=sw/sw.mean()
            for multiplier in (4.,16.):
                weights=np.asarray([1./np.sqrt(multiplier) if k.startswith("playerRoleChamp:") else 0.5 if k.startswith("rolePair:") else 1. for k in names])
                for alpha in (30.,300.):
                    m=Ridge(alpha=alpha,solver="lsqr").fit(xx[0].multiply(weights).tocsr(),yy[0],sample_weight=sw)
                    loss=float(np.abs(m.predict(xx[1].multiply(weights).tocsr())-yy[1]).mean())
                    candidates.append((loss,half_life,multiplier,alpha,m,weights,float(sw.sum()**2/(sw@sw))))
        loss,half_life,multiplier,alpha,m,weights,ess=min(candidates,key=lambda a:a[0])
        m.coef_=m.coef_*weights
        pack=portable(vec,m)
        check=np.asarray([predict(pack,row_features(x[0],x[2],mode)) for x in samples[2]])
        if not np.allclose(check,m.predict(xx[2]),atol=1e-9,rtol=1e-9):raise ValueError("Recency portable mismatch")
        residual=yy[1]-m.predict(xx[1])
        error=np.abs(check-yy[2])
        recency={"halfLifeDays":half_life,"alpha":alpha,"proficiencyPenaltyMultiplier":multiplier,"effectiveTrainingObservations":ess,"validationNormalizedMAE":loss,"testNormalizedMAE":float(error.mean()),"validationDelta":loss-result[mode]["validationNormalizedMAE"],"testDelta":float((error-test_errors[mode]).mean())}
        chosen=min(result,key=lambda m:result[m]["validationNormalizedMAE"])
        exported[metric]={**packs[chosen],"support":support(samples[0])}
        baseline=min(("context","shared","role","patch","matchup"),key=lambda m:result[m]["validationNormalizedMAE"])
        challenger=min(("proficiency","proficiency_matchup"),key=lambda m:result[m]["validationNormalizedMAE"])
        league_delta=test_errors["league_pool"]-test_errors["interaction"]
        leagues=np.asarray([x[0]["region"] for x in samples[2]])
        league_report={"baseline":"interaction","validationDelta":result["league_pool"]["validationNormalizedMAE"]-result["interaction"]["validationNormalizedMAE"],"testDelta":float(league_delta.mean()),"leaguePenaltyMultiplier":16.0,"byLeague":{str(l):{"n":int((leagues==l).sum()),"delta":float(league_delta[leagues==l].mean())} for l in sorted(set(leagues))},"interpretation":"League codes are not skill tiers; repeated holdout."}
        interaction_delta=test_errors["interaction"]-test_errors["hierarchical"]
        interaction_report={"baseline":"hierarchical","validationDelta":result["interaction"]["validationNormalizedMAE"]-result["hierarchical"]["validationNormalizedMAE"],"testDelta":float(interaction_delta.mean()),"byRole":{role:float(interaction_delta[np.asarray([p==role for _,_,p,_ in samples[2]])].mean()) for role in ROLES},"pairPenaltyMultiplier":4.0}
        hierarchy_delta=test_errors["hierarchical"]-test_errors[challenger]
        report_hierarchy={"baseline":challenger,"validationDelta":result["hierarchical"]["validationNormalizedMAE"]-result[challenger]["validationNormalizedMAE"],"testDelta":float(hierarchy_delta.mean()),"supportStrata":{name:{"n":int(keep.sum()),"delta":float(hierarchy_delta[keep].mean()) if keep.any() else None} for name,keep in (("zero",test_support==0),("oneToFour",(test_support>=1)&(test_support<5)),("fivePlus",test_support>=5))}}
        delta=test_errors[challenger]-test_errors[baseline]
        # Cluster by match date to avoid treating five correlated lanes as independent.
        days=np.asarray([x[0]["day"] for x in samples[2]])
        unique_days,inv=np.unique(days,return_inverse=True)
        sums=np.bincount(inv,weights=delta);ns=np.bincount(inv)
        rng=np.random.default_rng(42)
        boot=[]
        for _ in range(1000):
            ix=rng.integers(0,len(unique_days),len(unique_days))
            boot.append(float(sums[ix].sum()/ns[ix].sum()))
        report["metrics"][metric]={"scale":scale,"models":result,"selectedByValidation":chosen,"hierarchyComparison":report_hierarchy,"interactionComparison":interaction_report,"leagueComparison":league_report,"recencyComparison":recency,
            "proficiencyComparison":{"baseline":baseline,"challenger":challenger,
                "validationDelta":result[challenger]["validationNormalizedMAE"]-result[baseline]["validationNormalizedMAE"],
                "testDelta":float(delta.mean()),"dateClusterBootstrap95":np.quantile(boot,[.025,.975]).tolist(),
                "testDates":len(unique_days),"interpretation":"Repeated holdout; negative delta favors proficiency; exploratory interval."}}
    bundle={"schema":1,"status":"research_only","trainedThrough":max(r["day"] for r in parts[0]),
        "calibratedThrough":max(r["day"] for r in parts[1]),"evaluationStart":min(r["day"] for r in parts[2]),
        "sourceThrough":max(r["day"] for r in rows),"metrics":exported}
    (root/"bundle.json").write_text(json.dumps(bundle,ensure_ascii=False,allow_nan=False))
    scorer=RolePower(json.loads((root/"bundle.json").read_text()))
    example=parts[2][0]
    test=scorer.estimate(example,dict(zip(ROLES,example["B"])),dict(zip(ROLES,example["R"])))
    if any(v["status"]!="estimated" for v in test["roles"].values()):raise ValueError("Incomplete bundle estimate")
    report["bundle"]={"portableParity":"passed","selected":{k:v["mode"] for k,v in exported.items()},"sourceThrough":bundle["sourceThrough"]}
    print("RECENCY_COMPARISON "+json.dumps({k:v["recencyComparison"] for k,v in report["metrics"].items()}))
    print("LEAGUE_POOL_COMPARISON "+json.dumps({k:v["leagueComparison"] for k,v in report["metrics"].items()}))
    print("INTERACTION_COMPARISON "+json.dumps({k:v["interactionComparison"] for k,v in report["metrics"].items()}))
    print("HIERARCHY_COMPARISON "+json.dumps({k:v["hierarchyComparison"] for k,v in report["metrics"].items()}))
    print("PROFICIENCY_COMPARISON "+json.dumps({k:v["proficiencyComparison"] for k,v in report["metrics"].items()}))
    print("ROLE_POWER_BUNDLE_REPORT "+json.dumps(report["bundle"]))
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2))
    print("ROLE_POWER_REPORT "+json.dumps({k:{m:{"validation":z["validationNormalizedMAE"],"test":z["test"],"alpha":z["alpha"],"proficiencyPenaltyMultiplier":z["proficiencyPenaltyMultiplier"]} for m,z in v["models"].items()} for k,v in report["metrics"].items()},allow_nan=False))
if __name__=="__main__":run()
