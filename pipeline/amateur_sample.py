"""Separate amateur research cohort. Classifications are event-level proxies, not individual skill."""
import collections
import datetime as dt
import gzip
import json
import pathlib
import re
from competitive_sample import normalize,catalog_map,classify
from audit_external_sources import hf_audit

# Exact family aliases. Ambiguous leagues and generic cups are review-only.
COLLEGE={"clol","collegiate league of legends","college league of legends","college championship","university esports","university esports masters","university league of legends","nse","nexus collegiate"}
AMATEUR={"keg","presidential amateur esports tournament","korea esports games","nacl qualifiers","nacl open qualifiers","lck academy series open tournament"}
MIXED={"lck academy series","lck as","lck academy series open tournament"}

def tier_for(t,year):
    t=t if isinstance(t,str) else ""
    p=t.split("/",1)[0].strip().casefold()
    if p in MIXED:
        if re.search(r"open tournament|open qualifier|오픈 토너먼트",t,re.I):return "amateur","KR"
        return "academy_mixed","KR"
    if p in {"prime league 2nd division","lfl division 2","nlc 2nd division"}:
        return "regional_lower",{"prime league 2nd division":"DACH","lfl division 2":"FR","nlc 2nd division":"Nordics"}[p]
    if p=="risen champions league":return "amateur","NA"
    if p in {"upsurge premier league","unified premier league"}:return "amateur_mixed","NA"
    if p in COLLEGE:return "collegiate","NA" if p in {"clol","college league of legends","collegiate league of legends"} else "unknown"
    if p in AMATEUR:return "amateur","unknown"
    if re.search(r"\b(nacl|north american challengers league)\b",t,re.I) and re.search(r"open qualifier|qualifiers",t,re.I):
        return "open_qualifier","NA"
    tier,region,_=classify(t,year)
    if tier:return tier,region
    if re.search(r"\bamateur\b|collegiate|university|college|open qualifier|academy|division [234]|아마추어|대학",t,re.I):return "review","unknown"
    return "unclassified","unknown"

def run():
    import pyarrow.parquet as pq
    root=pathlib.Path("runtime/amateur-sample");root.mkdir(parents=True,exist_ok=True)
    source=hf_audit(root)
    table=pq.read_table(root/"leaguepedia.parquet")
    names=catalog_map(json.loads(pathlib.Path("data/champions/catalog.json").read_text()))
    cutoff=dt.datetime.now(dt.timezone.utc).date()
    # Validate using existing normalizer without altering its historical classification.
    import competitive_sample as cs
    old=cs.classify
    cs.classify=lambda tournament,year: (*tier_for(tournament,year),str(tournament).split("/",1)[0].casefold())
    rows=[];ids=set();riot=set();excluded=collections.Counter();inventory=collections.Counter();families=collections.Counter();annual=collections.Counter();overlap=collections.Counter()
    try:
        for raw in table.to_pylist():
            t=str(raw.get("tournament") or "")
            try:year=dt.date.fromisoformat(str(raw.get("datetime_utc"))[:10]).year
            except ValueError:excluded["invalid_date"]+=1;continue
            if year<2020:continue
            tier,_=tier_for(t,year)
            inventory[tier,t.split("/",1)[0]]+=1
            if tier not in {"amateur","amateur_mixed","collegiate","academy_mixed","open_qualifier","regional_lower"}:continue
            row,reason=normalize(raw,names,cutoff)
            if reason:excluded[reason]+=1;continue
            if row["id"] in ids or (row["riot_id"] and row["riot_id"] in riot):
                excluded["duplicate"]+=1;continue
            ids.add(row["id"])
            if row["riot_id"]:riot.add(row["riot_id"])
            rows.append(row)
            prior,_,_=old(t,year)
            if prior:overlap[row["tier"],prior]+=1
            families[row["tier"],row["family"]]+=1;annual[row["tier"],row["day"][:4]]+=1
    finally:cs.classify=old
    # Publish only aggregate evidence, no raw source rows.
    review=[{"family":f,"rawRows":n,"classification":t} for (t,f),n in inventory.most_common() if t in {"review","unclassified"}]
    result={"source":source["source"],"sourceSha256":source["sha256"],"rawRows":table.num_rows,
            "eligibleGames":len(rows),"byTier":dict(collections.Counter(r["tier"] for r in rows)),
            "familyCounts":[{"tier":t,"family":f,"games":n} for (t,f),n in families.most_common()],
            "byYear":[{"tier":t,"year":y,"games":n} for (t,y),n in sorted(annual.items())],
            "exclusions":dict(excluded),"candidateFamilies":review,
            "existingCohortOverlap":[{"tier":a,"previousTier":b,"games":n} for (a,b),n in sorted(overlap.items())],
            "newlyEligibleByClassification":len(rows)-sum(overlap.values()),
            "latest":max((r["day"] for r in rows),default=None),
            "classificationEvidence":{"Prime League 2nd Division":"https://www.youtube.com/watch?v=haglWbB6uZQ","LFL Division 2":"https://fr.webedia-group.com/news/networks/la-lfl-lance-sa-5eme-saison-des-le-18-janvier-2023","NLC 2nd Division":"https://www.leagueoflegends.com/en-gb/news/esports/nlc-national-league-launch/","LCK Academy Series":"https://www.leagueoflegends.com/ko-kr/news/esports/lck-academy-series-announcement/","Risen Champions League":"https://lolesports.com/en-US/news/lcs-amateur-schedule-updates","Upsurge and Unified Premier League":"https://uea.gg/news/article/40"},
            "limitations":"Separate event cohorts, mixed academy and amateur-mixed not pure amateur. Exact event aliases require source review. Counts not additive to earlier development cohort. No game timeline or true pick order. No new raw external source beyond refreshed Leaguepedia mirror."}
    (root/"report.json").write_text(json.dumps(result,ensure_ascii=False,indent=2))
    print("AMATEUR_REPORT "+json.dumps({**result,"candidateFamilies":review[:40]},ensure_ascii=False))
    if not rows:raise ValueError("No validated amateur candidates")
def self_test():
    assert tier_for("LCK Academy Series/2025/Open Tournament 1",2025)==("amateur","KR")
    assert tier_for("LCK Academy Series/2025/Academy League",2025)==("academy_mixed","KR")
    assert tier_for("LCK/2025/Summer",2025)==("top","KR")
    assert tier_for("CLOL/2025/Championship",2025)[0]=="collegiate"
    assert tier_for("Unknown Amateur Cup/2025",2025)[0]=="review"
    assert tier_for("Risen Champions League/2021/Spring",2021)==("amateur","NA")
    assert tier_for("Upsurge Premier League/2020/Summer",2020)==("amateur_mixed","NA")
    assert tier_for("NACL/2025/Open Qualifiers",2025)==("open_qualifier","NA")
    assert tier_for("Prime League 2nd Division/2024/Summer",2024)==("regional_lower","DACH")
    assert tier_for("LFL Division 2/2025/Summer",2025)==("regional_lower","FR")
    print("AMATEUR_CLASSIFICATION_TEST passed")
if __name__=="__main__":self_test();run()

