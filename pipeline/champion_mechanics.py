"""Collect raw spell evidence, not inferred strategic ratings."""
import argparse
import concurrent.futures
import hashlib
import json
import pathlib
from champion_data import HOST, get_bytes, decode, valid_version, LANGS

def collect(version, output, fetch=get_bytes):
    version=valid_version(version)
    base=f"{HOST}/cdn/{version}/data"
    catalogs={lang:decode(fetch(f"{base}/{lang}/champion.json"),version) for lang in LANGS}
    en,ko=(catalogs[l] for l in LANGS)
    if en.keys()!=ko.keys() or any(en[k]["id"]!=ko[k]["id"] for k in en):
        raise ValueError("Catalog identity mismatch")
    def one(key):
        riot_id=en[key]["id"]
        result={"key":key,"id":riot_id,"languages":{}}
        for lang in LANGS:
            url=f"{base}/{lang}/champion/{riot_id}.json"
            raw=fetch(url)
            payload=json.loads(raw)
            row=payload["data"][riot_id]
            if str(row["key"])!=key or row["id"]!=riot_id or len(row["spells"])!=4:
                raise ValueError("Invalid spell record: "+riot_id)
            result["languages"][lang]={"url":url,"sha256":hashlib.sha256(raw).hexdigest(),
                "passive":row["passive"],"spells":row["spells"],"stats":row["stats"],
                "tags":row["tags"]}
        return result
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        rows=list(pool.map(one,sorted(en,key=int)))
    out=pathlib.Path(output)
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps({"version":version,"source":"Riot Data Dragon","count":len(rows),
        "champions":rows,"strategicRatings":False,
        "limitations":"Raw tooltips may omit mechanics, contain unresolved placeholders, or describe alternate forms incompletely."},ensure_ascii=False,indent=2,allow_nan=False)+"\n")
    return {"version":version,"champions":len(rows),"languageRecords":len(rows)*2,"spellRecords":len(rows)*8}

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--version",required=True)
    p.add_argument("--output",default="runtime/mechanics/catalog.json")
    a=p.parse_args()
    print("MECHANICS_REPORT "+json.dumps(collect(a.version,a.output)))
