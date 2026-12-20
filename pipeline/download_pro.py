"""Download an explicitly provided public HTTPS CSV into a local file, with size bounds."""
import argparse
import hashlib
import json
import pathlib
import tempfile
import urllib.parse
import urllib.request

def download(url,out,max_bytes=250*1024*1024):
    parsed=urllib.parse.urlsplit(url)
    if parsed.scheme!="https" or not parsed.hostname or parsed.username or parsed.password:
        raise ValueError("A public HTTPS URL without credentials is required")
    out=pathlib.Path(out)
    out.parent.mkdir(parents=True,exist_ok=True)
    digest=hashlib.sha256()
    size=0
    temp=None
    try:
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"LOL-Strategy-Lab/0.1"}),timeout=45) as response:
            if urllib.parse.urlsplit(response.geturl()).scheme!="https":
                raise ValueError("Non-HTTPS redirect")
            if "html" in response.headers.get("Content-Type","").lower():
                raise ValueError("Expected CSV, received HTML")
            with tempfile.NamedTemporaryFile(dir=out.parent,delete=False) as f:
                temp=pathlib.Path(f.name)
                while True:
                    chunk=response.read(1024*1024)
                    if not chunk:
                        break
                    size+=len(chunk)
                    if size>max_bytes:
                        raise ValueError("CSV exceeds download size limit")
                    digest.update(chunk);f.write(chunk)
        if not size:
            raise ValueError("Empty CSV")
        with temp.open(encoding="utf-8-sig",newline="") as f:
            import csv
            header=next(csv.reader(f),[])
            if not {"gameid","league","patch","position","side"}.issubset(header):
                raise ValueError("Unexpected CSV header")
        temp.replace(out)
        return {"url":url,"file":str(out),"sha256":digest.hexdigest(),"bytes":size}
    finally:
        if temp is not None:
            temp.unlink(missing_ok=True)

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--url",required=True)
    p.add_argument("--out",required=True)
    a=p.parse_args()
    print(json.dumps(download(a.url,a.out),ensure_ascii=False,indent=2))
