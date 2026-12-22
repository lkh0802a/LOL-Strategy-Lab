"""Compare exact Data Dragon snapshots; catalog changes are not balance-note semantics."""
import json
import pathlib
import re

def by_id(payload,kind):
    data=payload["data"]
    out={}
    for k,v in data.items():
        key=str(v["key"]) if kind=="champion" else str(k)
        if key in out:raise ValueError("Duplicate catalog identity")
        out[key]=v
    return out

def changes(old,new,kind):
    a=by_id(old,kind);b=by_id(new,kind)
    fields=("stats","tags","partype","info") if kind=="champion" else ("stats","gold","maps","tags","from","into","description","effect")
    modified={}
    for k in sorted(a.keys()&b.keys()):
        diffs={}
        for f in fields:
            x=a[k].get(f);y=b[k].get(f)
            if x!=y:diffs[f]={"before":x,"after":y}
        if diffs:modified[k]=diffs
    return {"added":sorted(b.keys()-a.keys()),"removed":sorted(a.keys()-b.keys()),"modified":modified}

def run(root="runtime/patch-history"):
    root=pathlib.Path(root)
    audit=json.loads((root/"report.json").read_text())
    all_patches=audit["patches"]
    report={"patchCount":len(all_patches),"transitions":[],"skipped":[],"limitations":"Only consecutive available catalog versions in the ordered source list; no inference of ability mechanics, item text semantics, patch release dates, or tournament patch mapping."}
    for a,b in zip(all_patches,all_patches[1:]):
        if a["status"]!="complete" or b["status"]!="complete":
            report["skipped"].append([a["patch"],b["patch"]]);continue
        row={"from":a["patch"],"to":b["patch"],"versions":[a["version"],b["version"]]}
        for kind in ("champion","item"):
            old=json.loads((root/f"{a['version']}-{kind}.json").read_text())
            new=json.loads((root/f"{b['version']}-{kind}.json").read_text())
            row[kind]=changes(old,new,kind)
        report["transitions"].append(row)
    (root/"changes.json").write_text(json.dumps(report,ensure_ascii=False,indent=2))
    print("PATCH_CHANGES_REPORT "+json.dumps({"patches":report["patchCount"],"transitions":len(report["transitions"]),"skipped":len(report["skipped"]),"championModified":sum(len(x["champion"]["modified"]) for x in report["transitions"]),"itemModified":sum(len(x["item"]["modified"]) for x in report["transitions"])}))
    if not report["transitions"]:raise ValueError("No comparable patches")

def self_test():
    a={"data":{"A":{"key":"1","stats":{"hp":500}}}}
    b={"data":{"Renamed":{"key":"1","stats":{"hp":510}},"B":{"key":"2"}}}
    d=changes(a,b,"champion")
    assert d["added"]==["2"] and not d["removed"]
    assert d["modified"]["1"]["stats"]["after"]["hp"]==510
    print("PATCH_CHANGES_TEST passed")
if __name__=="__main__":self_test();run()
