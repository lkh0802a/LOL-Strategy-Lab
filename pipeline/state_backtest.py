"""Independent 15-minute win probability and draft-to-state bridge.
Research only. Same previously explored Oracle's Elixir mirror cohort.
No post-15-minute variables, final objective counts or results as inputs.
"""
import collections
import datetime as dt
import json
import pathlib
import sqlite3
from build_pro_baseline import SOURCES
from download_pro import download
from pro_data import import_snapshot
from competitive_sample import catalog_map
from competitive_backtest import role_policy, ROLES
from process_backtest import VALID, TEST, extract, finite, matrix, targets, fit_huber

STATE = ("gold10", "gold15", "xp15", "cs15")

def state_vector(row):
    t = row["targets"]
    values = [t.get(k) for k in STATE]
    return values if all(finite(v) for v in values) else None

def split(rows):
    return tuple([r for r in rows if (r["day"] < VALID if i == 0 else
        VALID <= r["day"] < TEST if i == 1 else r["day"] >= TEST)]
        for i in range(3))

def scores(y, p):
    import numpy as np
    from sklearn.metrics import log_loss, brier_score_loss
    p = np.asarray(p, dtype=float)
    if not np.isfinite(p).all() or ((p < 0) | (p > 1)).any():
        raise ValueError("invalid probability")
    bins = []
    for i in range(10):
        keep = (p >= i/10) & ((p < (i+1)/10) if i < 9 else (p <= 1))
        if keep.any():
            bins.append({"lower": i/10, "n": int(keep.sum()),
                "meanPrediction": float(p[keep].mean()), "winRate": float(y[keep].mean())})
    return {"games": len(y), "logLoss": float(log_loss(y,p,labels=[0,1])),
        "brier": float(brier_score_loss(y,p)), "calibrationBins": bins}

def bridge_predict(model, mu, residuals):
    """Marginalize over empirical joint errors, not independent target errors."""
    import numpy as np
    if len(residuals) == 0:
        raise ValueError("empty residual distribution")
    return np.asarray([model.predict_proba(m + residuals)[:,1].mean() for m in mu])

def experiment(rows):
    import numpy as np
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler
    from xgboost import XGBClassifier
    parts_all = split(rows)
    parts = tuple([r for r in part if state_vector(r) is not None] for part in parts_all)
    counts = dict(zip(("train","validation","test"),map(len,parts)))
    total = dict(zip(("train","validation","test"),map(len,parts_all)))
    if min(counts.values()) < 100 or any(len({r["y"] for r in p}) != 2 for p in parts):
        raise ValueError("insufficient complete state cohort")
    train,val,test = parts
    s = [np.asarray([state_vector(r) for r in p],dtype=float) for p in parts]
    y = [np.asarray([r["y"] for r in p],dtype=int) for p in parts]
    # Fixed models; no final-test selection or refit on validation.
    gold = make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000))
    gold.fit(s[0][:,1:2],y[0])
    linear = make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000))
    linear.fit(s[0],y[0])
    tree = XGBClassifier(n_estimators=150,max_depth=3,learning_rate=.05,
        min_child_weight=10,subsample=.8,colsample_bytree=1,
        reg_lambda=5,random_state=17,n_jobs=1,eval_metric="logloss")
    tree.fit(s[0],y[0])
    observed = {}
    for name, model, cols in (("gold15_logistic",gold,[1]),
            ("state_logistic",linear,[0,1,2,3]),("state_xgboost",tree,[0,1,2,3])):
        observed[name] = {part:scores(y[i],model.predict_proba(s[i][:,cols])[:,1])
            for part,i in (("validation",1),("test",2))}
    # Compare role distribution on an identical complete-case cohort.
    role_keys = [f"{role}_{metric}15" for role in ROLES for metric in ("gold","xp","cs")]
    role_parts = [[r for r in part if all(finite(r["targets"].get(k)) for k in role_keys)] for part in parts]
    role_report = {"counts": list(map(len,role_parts)), "features": role_keys}
    if min(map(len,role_parts)) >= 100 and all(len({r["y"] for r in part}) == 2 for part in role_parts):
        ry = [np.asarray([r["y"] for r in part]) for part in role_parts]
        base = [np.asarray([state_vector(r) for r in part]) for part in role_parts]
        expanded = [np.column_stack((b, [[r["targets"][k] for k in role_keys] for r in part])) for b,part in zip(base,role_parts)]
        for label, arrays in (("aggregate",base),("role_distribution",expanded)):
            model = make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000))
            model.fit(arrays[0],ry[0])
            role_report[label] = {name:scores(ry[i],model.predict_proba(arrays[i])[:,1]) for name,i in (("validation",1),("test",2))}
        role_report["draftProcess"] = {}
        rp = role_policy(role_parts[0])
        for mode in ("player","champion","synergy"):
            rx,ri = matrix(role_parts[0],mode,rp)
            rv,_ = matrix(role_parts[1],mode,rp,ri)
            rt,_ = matrix(role_parts[2],mode,rp,ri)
            entry = {}
            for k in role_keys:
                w,ok,_ = fit_huber(rx,targets(role_parts[0],k),ri)
                entry[k] = {"converged":ok,"validationMAE":float(np.mean(abs(targets(role_parts[1],k)-rv@w))),"testMAE":float(np.mean(abs(targets(role_parts[2],k)-rt@w)))}
            role_report["draftProcess"][mode] = entry
    allocation_keys = [f"{side}_{role}_goldshare15" for side in ("B","R") for role in ROLES]
    absolute_keys = [f"{side}_{role}_gold15" for side in ("B","R") for role in ROLES]
    allocation_parts = [[r for r in part if all(finite(r["targets"].get(k)) for k in allocation_keys+absolute_keys)] for part in parts]
    allocation = {"counts":list(map(len,allocation_parts)), "coverage":{k:sum(finite(r["targets"].get(k)) for r in rows) for k in allocation_keys+absolute_keys}}
    if min(map(len,allocation_parts)) >= 100 and all(len({r["y"] for r in part}) == 2 for part in allocation_parts):
        ay = [np.asarray([r["y"] for r in part]) for part in allocation_parts]
        for label,keys in (("aggregate",[]),("absolute_gold",absolute_keys),("gold_shares",allocation_keys),("absolute_and_shares",absolute_keys+allocation_keys)):
            arrays = [np.asarray([state_vector(r)+[r["targets"][k] for k in keys] for r in part]) for part in allocation_parts]
            model = make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000))
            model.fit(arrays[0],ay[0])
            allocation[label] = {name:scores(ay[i],model.predict_proba(arrays[i])[:,1]) for name,i in (("validation",1),("test",2))}
    # Champion-specific state associations, with shrinkage and train-only vocabulary.
    from sklearn.feature_extraction import DictVectorizer
    growth = {"counts":list(map(len,allocation_parts))}
    if min(map(len,allocation_parts)) >= 100 and all(len({r["y"] for r in part}) == 2 for part in allocation_parts):
        support = collections.Counter((role,c) for r in allocation_parts[0] for side in ("B","R") for role,c in zip(ROLES,r[side]))
        def growth_features(r,mode):
            f = {k:float(v)/scale for k,v,scale in zip(STATE,state_vector(r),(1000,1000,1000,100))}
            for side,sign in (("B",1),("R",-1)):
                for role,c in zip(ROLES,r[side]):
                    gold = r["targets"][f"{side}_{role}_gold15"]/1000
                    share = r["targets"][f"{side}_{role}_goldshare15"]
                    f[f"gold:{side}:{role}"] = gold
                    f[f"share:{side}:{role}"] = share*10
                    if mode != "state" and support[role,c] >= 20:
                        key = f"{role}:{c}"
                        f["champ:"+key] = sign
                        if mode == "interaction":
                            f["champ_gold:"+key] = sign*gold
                            f["champ_share:"+key] = sign*share*10
            return f
        growth["minimumTrainingAppearances"] = 20
        growth["eligibleChampionRoles"] = sum(n>=20 for n in support.values())
        gy = [np.asarray([r["y"] for r in part]) for part in allocation_parts]
        for mode in ("state","champion","interaction"):
            vectorizer = DictVectorizer()
            gx = vectorizer.fit_transform([growth_features(r,mode) for r in allocation_parts[0]])
            model = LogisticRegression(C=.1,max_iter=2000)
            model.fit(gx,gy[0])
            growth[mode] = {name:scores(gy[i],model.predict_proba(vectorizer.transform([growth_features(r,mode) for r in allocation_parts[i]]))[:,1]) for name,i in (("validation",1),("test",2))}
            growth[mode]["converged"] = bool(max(model.n_iter_) < model.max_iter)
    # Predict subsequent resource changes from information available at 15 minutes.
    trajectory_keys = [f"{side}_{role}_gold{minute}" for side in ("B","R") for role in ROLES for minute in (10,15,20)]
    trajectory_parts = [[r for r in part if all(finite(r["targets"].get(k)) for k in trajectory_keys)] for part in parts]
    trajectory = {"counts":list(map(len,trajectory_parts)), "landmark":15,"targetMinute":20}
    if min(map(len,trajectory_parts)) >= 100:
        from sklearn.linear_model import Ridge
        from sklearn.feature_extraction import DictVectorizer
        support_t = collections.Counter((role,c) for r in trajectory_parts[0] for side in ("B","R") for role,c in zip(ROLES,r[side]))
        def trajectory_features(r,mode):
            f = {}
            for side,sign in (("B",1),("R",-1)):
                for role,c in zip(ROLES,r[side]):
                    g10 = r["targets"][f"{side}_{role}_gold10"]/1000
                    g15 = r["targets"][f"{side}_{role}_gold15"]/1000
                    f[f"{side}:{role}:gold15"] = g15
                    if mode != "state":
                        f[f"{side}:{role}:gain"] = g15-g10
                    if mode == "champion" and support_t[role,c]>=20:
                        f[f"{side}:{role}:champ:{c}"] = 1.
                        f[f"{side}:{role}:champgold:{c}"] = g15
            return f
        def trajectory_labels(r):
            return [r["targets"][f"B_{role}_gold20"]-r["targets"][f"R_{role}_gold20"]-r["targets"][f"B_{role}_gold15"]+r["targets"][f"R_{role}_gold15"] for role in ROLES]
        ty = [np.asarray([trajectory_labels(r) for r in part]) for part in trajectory_parts]
        def trajectory_metrics(actual,pred):
            return {"roleMAE":dict(zip(ROLES,map(float,np.mean(abs(actual-pred),axis=0)))),"teamMAE":float(np.mean(abs((actual-pred).sum(axis=1))))}
        trajectory["no_change"] = {name:trajectory_metrics(ty[i],np.zeros_like(ty[i])) for name,i in (("validation",1),("test",2))}
        for mode in ("state","momentum","champion"):
            vec = DictVectorizer()
            tx = vec.fit_transform([trajectory_features(r,mode) for r in trajectory_parts[0]])
            model = Ridge(alpha=30)
            model.fit(tx,ty[0])
            trajectory[mode] = {name:trajectory_metrics(ty[i],model.predict(vec.transform([trajectory_features(r,mode) for r in trajectory_parts[i]]))) for name,i in (("validation",1),("test",2))}
    policy = role_policy(train)
    draft = {}
    for mode in ("team","player","champion","synergy"):
        x,index = matrix(train,mode,policy)
        v,_ = matrix(val,mode,policy,index)
        t,_ = matrix(test,mode,policy,index)
        direct = LogisticRegression(C=.1,max_iter=1000)
        direct.fit(x,y[0])
        entry = {"direct":{part:scores(y[i],direct.predict_proba(z)[:,1])
            for part,i,z in (("validation",1,v),("test",2,t))}}
        weights = []
        for k in STATE:
            w,ok,_ = fit_huber(x,targets(train,k),index)
            if not ok:
                raise ValueError("process fit did not converge: "+mode+"/"+k)
            weights.append(w)
        w = np.column_stack(weights)
        mu_v,mu_t = v@w,t@w
        # Validation errors preserve cross-target covariance. No test-state inputs
        # in the bridge probability. Validation is calibration, not bridge test.
        errors = s[1]-mu_v
        entry["stateTestMAE"] = {k:float(a) for k,a in zip(STATE,np.mean(abs(s[2]-mu_t),axis=0))}
        entry["bridgeTest"] = {
            "linear_marginal":scores(y[2],bridge_predict(linear,mu_t,errors)),
            "xgboost_marginal":scores(y[2],bridge_predict(tree,mu_t,errors)),
            "xgboost_point":scores(y[2],tree.predict_proba(mu_t)[:,1])}
        draft[mode] = entry
    return {"counts":counts,"totalCounts":total,"stateFeatures":list(STATE),
        "observedStateModels":observed,"draftModels":draft,"roleDistribution":role_report,"allocation":allocation,"championGrowth":growth,"trajectory":trajectory,
        "testPatches":dict(collections.Counter(r["patch"] for r in test)),
        "testFirst":min(r["day"] for r in test),"testLast":max(r["day"] for r in test)}

def run():
    root = pathlib.Path("runtime/state-backtest")
    root.mkdir(parents=True,exist_ok=True)
    db_path = root/"matches.sqlite"
    sources = []
    for i,src in enumerate(SOURCES):
        path = root/(str(i)+".csv")
        try:
            d = download(src["url"],path)
            a = import_snapshot(path,db_path)
            with sqlite3.connect(db_path) as db:
                last = db.execute("SELECT max(played_at) FROM games WHERE snapshot=?",(a["snapshot"],)).fetchone()[0]
            sources.append({"url":src["url"],"sha256":d["sha256"],"snapshot":a["snapshot"],"last":last})
        except (OSError,ValueError) as e:
            sources.append({"url":src["url"],"error":str(e)})
    snaps = [s["snapshot"] for s in sorted(sources,key=lambda x:x.get("last") or "",reverse=True) if "snapshot" in s]
    if not snaps:
        raise ValueError("no sources")
    names = catalog_map(json.loads(pathlib.Path("data/champions/catalog.json").read_text()))
    cutoff = dt.datetime.now(dt.timezone.utc).date().isoformat()
    with sqlite3.connect(db_path) as db:
        rows,excluded = extract(db,snaps,names,cutoff)
    with sqlite3.connect(db_path) as db:
        expanded, expanded_excluded = extract(db,snaps,names,cutoff,leagues=None)
    from build_pro_baseline import LEAGUES
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler
    import numpy as np
    cohorts = {"top":rows,"all":expanded,"other":[r for r in expanded if r["region"] not in LEAGUES]}
    scope = {"excluded":expanded_excluded,"leagues":dict(collections.Counter(r["region"] for r in expanded)),"cohorts":{}}
    complete = {k:[[r for r in part if state_vector(r) is not None] for part in split(v)] for k,v in cohorts.items()}
    for k,parts in complete.items():
        scope["cohorts"][k] = {"total":len(cohorts[k]),"completeCounts":list(map(len,parts))}
    scope["transfer"] = {}
    for train_scope in ("top","all","other"):
        train = complete[train_scope][0]
        if len(train)<100 or len({r["y"] for r in train})!=2: continue
        model = make_pipeline(StandardScaler(),LogisticRegression(max_iter=1000))
        model.fit([state_vector(r) for r in train],[r["y"] for r in train])
        scope["transfer"][train_scope] = {}
        for eval_scope in ("top","other"):
            scope["transfer"][train_scope][eval_scope] = {name:scores(np.asarray([r["y"] for r in part]),model.predict_proba([state_vector(r) for r in part])[:,1]) for name,part in zip(("validation","test"),complete[eval_scope][1:]) if len(part)>=100}
    # Compare pooled and league-conditioned state models on identical expanded cohorts.
    from sklearn.feature_extraction import DictVectorizer
    def domain_features(r,mode):
        vals = [v/s for v,s in zip(state_vector(r),(1000,1000,1000,100))]
        f = dict(zip(STATE,vals))
        if mode != "pooled":
            group = "top" if r["region"] in LEAGUES else "other"
            f["group:"+group] = 1.
            for k,v in zip(STATE,vals): f["group:"+group+":"+k] = v
        if mode == "league":
            f["league:"+r["region"]] = 1.
            for k,v in zip(STATE,vals): f["league:"+r["region"]+":"+k] = v
        return f
    scope["domainModels"] = {}
    train = complete["all"][0]
    for mode in ("pooled","group","league"):
        vec = DictVectorizer()
        x = vec.fit_transform([domain_features(r,mode) for r in train])
        model = LogisticRegression(C=.1,max_iter=2000)
        model.fit(x,[r["y"] for r in train])
        scope["domainModels"][mode] = {"converged":bool(max(model.n_iter_)<model.max_iter)}
        for group in ("top","other","all"):
            scope["domainModels"][mode][group] = {name:scores(np.asarray([r["y"] for r in part]),model.predict_proba(vec.transform([domain_features(r,mode) for r in part]))[:,1]) for name,part in zip(("validation","test"),complete[group][1:]) if len(part)>=100}
    # Current catalog tags are coarse retrospective descriptors, not historical mechanics.
    catalog = json.loads(pathlib.Path("data/champions/catalog.json").read_text())
    tags = {c["name"]:c.get("tags",[]) for c in catalog["champions"]}
    missing_tags = sorted({c for row in expanded for side in ("B","R") for c in row[side] if not tags.get(c)})
    if missing_tags: raise ValueError("Missing champion tags: "+str(missing_tags))
    tag_scope = {"catalogPatch":catalog["patch"],"historicalMechanics":False,"missingTags":missing_tags,"coveredChampions":len({c for row in expanded for side in ("B","R") for c in row[side]})}
    train = complete["all"][0]
    def tag_features(r,mode):
        f = domain_features(r,"group")
        for side,sign in (("B",1),("R",-1)):
            for role,c in zip(ROLES,r[side]):
                gold = r["targets"].get(f"{side}_{role}_gold15")
                for tag in tags.get(str(c),[]):
                    key = f"{role}:{tag}"
                    if mode != "state": f["tag:"+key] = f.get("tag:"+key,0.)+sign
                    if mode == "interaction" and finite(gold):
                        f["tag_gold:"+key] = f.get("tag_gold:"+key,0.)+sign*gold/1000
                if finite(gold): f[f"gold:{side}:{role}"] = gold/1000
        return f
    for mode in ("state","tags","interaction"):
        vec = DictVectorizer()
        x = vec.fit_transform([tag_features(r,mode) for r in train])
        model = LogisticRegression(C=.1,max_iter=2000)
        model.fit(x,[r["y"] for r in train])
        tag_scope[mode] = {"converged":bool(max(model.n_iter_)<model.max_iter)}
        for group in ("top","other","all"):
            tag_scope[mode][group] = {name:scores(np.asarray([r["y"] for r in part]),model.predict_proba(vec.transform([tag_features(r,mode) for r in part]))[:,1]) for name,part in zip(("validation","test"),complete[group][1:]) if len(part)>=100}
    report = {"tagGrowth":tag_scope,"expandedScope":scope,"status":"exploratory_only","sources":sources,"excluded":excluded,
        "games":len(rows),"validationStart":VALID,"testStart":TEST,
        **experiment(rows),"expandedExperiment":experiment(expanded),"productionRecommendation":False,
        "limitations":"Previously explored fixed-mirror cohort, complete cases only; no independent confirmation. Fixed 15-minute landmark, not official Riot model. No objective timestamps, buff timers, alive counts ; gold shares are available in allocation experiments. No series ID; date split. Joint residuals assumed transferable across drafts and periods; state-to-win relationship omits team and composition effects; marginal bridge is predictive, not causal. No production promotion."}
    (root/"report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2,allow_nan=False)+"\n")
    print("STATE_REPORT "+json.dumps(report,ensure_ascii=False,separators=(",",":"),allow_nan=False))

if __name__ == "__main__":
    run()
