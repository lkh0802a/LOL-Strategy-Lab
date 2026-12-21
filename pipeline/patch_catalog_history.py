"""Historical patch evidence. Never infer ambiguous match patch mappings."""
import json
import pathlib
import hashlib
import concurrent.futures
from champion_data import HOST,get_bytes,resolve_version,decode

def run():
    root=pathlib.Path("runtime/patch-history");root.mkdir(parents=True,exist_ok=True)
    versions=json.loads(get_bytes(HOST+"/api/versions.json"))
    patches=sorted({v.rsplit(".",1)[0] for v in versions if len(v.split("."))==3 and v.split(".")[0].isdigit() and int(v.split(".")[0]) in range(10,17)},key=lambda p:tuple(map(int,p.split("."))))
    def one(patch):
        version=resolve_version(patch,versions)
        try:
            result={"patch":patch,"version":version,"sources":{}}
            for name in ("champion","item"):
                url=f"{HOST}/cdn/{version}/data/en_US/{name}.json"
                raw=get_bytes(url)
                payload=json.loads(raw)
                if name=="champion":decode(raw,version)
                if not isinstance(payload.get("data"),dict) or not payload["data"]:raise ValueError("empty catalog")
                (root/f"{version}-{name}.json").write_bytes(raw)
                result["sources"][name]={"url":url,"sha256":hashlib.sha256(raw).hexdigest(),"count":len(payload["data"])}
            result["status"]="complete"
        except (OSError,ValueError,KeyError) as e:
            result={"patch":patch,"version":version,"status":"failed","error":str(e)}
        return result
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool: rows=list(pool.map(one,patches))
    report={"patches":rows,"complete":sum(r["status"]=="complete" for r in rows),"requested":len(rows),"limitations":"Latest Data Dragon revision within each exact patch; summary catalogs, not detailed spells; match patch mapping not established."}
    (root/"report.json").write_text(json.dumps(report,indent=2))
    print("PATCH_REPORT "+json.dumps({"complete":report["complete"],"requested":len(rows)}))
    if not report["complete"]:raise ValueError("No historical catalogs")
if __name__=="__main__":run()
