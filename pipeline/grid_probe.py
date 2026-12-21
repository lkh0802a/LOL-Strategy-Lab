"""Read-only GRID Open Access connection and coverage probe.

Never print credentials, raw API responses, player records or error bodies.
Only aggregate availability counts are published in the Actions report.
"""
import collections
import datetime as dt
import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.request

CENTRAL="https://api-op.grid.gg/central-data/graphql"
STATE="https://api-op.grid.gg/live-data-feed/series-state/graphql"

class ProbeError(Exception):
    pass

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def query(endpoint, document, key):
    if endpoint not in (CENTRAL, STATE):
        raise ProbeError("unexpected_endpoint")
    req=urllib.request.Request(endpoint, data=json.dumps({"query":document}).encode(),
        headers={"x-api-key":key,"Content-Type":"application/json","Accept":"application/json"},method="POST")
    opener=urllib.request.build_opener(NoRedirect())
    for attempt in range(3):
        try:
            with opener.open(req,timeout=30) as response:
                raw=response.read(16*1024*1024+1)
                if len(raw)>16*1024*1024: raise ProbeError("response_too_large")
                payload=json.loads(raw)
            if not isinstance(payload,dict): raise ProbeError("invalid_response")
            if payload.get("errors"): raise ProbeError("graphql_errors")
            if not isinstance(payload.get("data"),dict): raise ProbeError("missing_data")
            return payload["data"]
        except urllib.error.HTTPError as e:
            status=e.code
            e.close()
            if status in (429,500,502,503,504) and attempt<2:
                time.sleep(2**(attempt+1));continue
            raise ProbeError("http_"+str(status)) from None
        except (urllib.error.URLError,TimeoutError,OSError):
            if attempt<2: time.sleep(2**(attempt+1));continue
            raise ProbeError("network_error") from None
        except (ValueError,TypeError):
            raise ProbeError("invalid_json") from None

def discover(key,start,end,max_pages=4):
    nodes={};cursor=None;total=None
    for _ in range(max_pages):
        after="" if cursor is None else ", after: "+json.dumps(cursor)
        q="""{ allSeries(first: 50%s, filter: {titleId: "3", startTimeScheduled: {gte: %s, lte: %s}}, orderBy: StartTimeScheduled) {
          totalCount edges { node { id startTimeScheduled tournament { id name } } }
          pageInfo { endCursor hasNextPage } } }"""%(after,json.dumps(start),json.dumps(end))
        result=query(CENTRAL,q,key).get("allSeries")
        if not isinstance(result,dict): raise ProbeError("missing_series_list")
        total=result.get("totalCount")
        for edge in result.get("edges",[]):
            node=edge.get("node")
            if isinstance(node,dict) and isinstance(node.get("id"),str): nodes[node["id"]]=node
        info=result.get("pageInfo",{})
        if info.get("hasNextPage") is False:return list(nodes.values()),total,True
        nxt=info.get("endCursor")
        if not isinstance(nxt,str) or not nxt or nxt==cursor:raise ProbeError("invalid_cursor")
        cursor=nxt
    return list(nodes.values()),total,False

def get_state(key,series_id,fields):
    return query(STATE,"{ seriesState(id: "+json.dumps(series_id)+") { "+fields+" } }",key).get("seriesState")

BASIC="id started finished valid games { id sequenceNumber started finished teams { id name side won players { id kills deaths } } }"
DRAFT="games { id draftActions { id type sequenceNumber drafter { id type } draftable { id type name } } }"
EXTRA="games { id externalLinks { externalEntity { id } dataProvider { name } } }"
def audit_state(key,node,report):
    sid=node["id"]
    state=get_state(key,sid,BASIC)
    if not isinstance(state,dict):raise ProbeError("missing_state")
    report["state_success"]+=1
    if state.get("finished") is True:report["finished_series"]+=1
    if state.get("valid") is False:report["invalid_series"]+=1
    games=state.get("games") or []
    report["games_returned"]+=len(games)
    valid={g.get("id"):g for g in games if g.get("finished") is True and state.get("valid") is True}
    report["finished_valid_games"]+=len(valid)
    report["games_with_two_sides_and_winner"]+=sum(len(g.get("teams") or [])==2 and
        {str(t.get("side")).lower() for t in g["teams"]}=={"blue","red"} and
        sum(t.get("won") is True for t in g["teams"])==1 for g in valid.values())
    report["games_with_ten_players"]+=sum(len(g.get("teams") or [])==2 and
        all(len(t.get("players") or [])==5 for t in g["teams"]) for g in valid.values())
    try:
        draft=get_state(key,sid,DRAFT)
        report["draft_query_success"]+=1
        for game in (draft or {}).get("games",[]):
            if game.get("id") not in valid:continue
            actions=game.get("draftActions") or []
            if actions:report["games_with_draft_actions"]+=1
            types=collections.Counter(str(a.get("type","")).lower() for a in actions)
            report["draft_action_types"].update(types)
            seq=[a.get("sequenceNumber") for a in actions]
            if len(actions)==20 and len(set(seq))==20 and None not in seq:report["games_with_20_distinct_action_sequences"]+=1
    except ProbeError as e:report["draft_errors"][str(e)]+=1

def main():
    key=os.environ.get("GRID_API_KEY","").strip()
    if not key:
        print('{"status":"secret_missing"}')
        return 1
    start="2026-11-01T00:00:00Z"
    end=dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    report={"status":"not_verified","source":"GRID Riot Open Access","window":{"from":start,"to":end}}
    try:
        nodes,total,complete=discover(key,start,end)
        report.update(status="central_connected",series_total_reported=total,series_listed=len(nodes),pagination_complete=complete)
        report["tournaments_count"]=len({(n.get("tournament") or {}).get("id") for n in nodes})
        days=sorted(n["startTimeScheduled"][:10] for n in nodes if isinstance(n.get("startTimeScheduled"),str))
        report["first_scheduled_day"]=days[0] if days else None
        report["last_scheduled_day"]=days[-1] if days else None
        # At most 8 state queries, prioritize the most recent scheduled series.
        selected=sorted(nodes,key=lambda n:n.get("startTimeScheduled") or "",reverse=True)[:8]
        report["state_attempts"]=len(selected)
        for k in ("state_success","finished_series","invalid_series","games_returned","finished_valid_games","games_with_two_sides_and_winner","games_with_ten_players","draft_query_success","games_with_draft_actions","games_with_20_distinct_action_sequences"):
            report[k]=0
        for k in ("state_errors","draft_errors","draft_action_types"):report[k]=collections.Counter()
        for n in selected:
            try:audit_state(key,n,report)
            except ProbeError as e:report["state_errors"][str(e)]+=1
        if report["state_success"]:report["status"]="state_connected"
    except ProbeError as e:
        report["status"]="central_failed";report["error"]=str(e)
    report["limitations"]="Bounded read-only sample. Scheduled coverage is not confirmed match availability; draft sequence count is not validation of champion selection or fearless rules. No raw responses saved, published or trained."
    print(json.dumps(report,ensure_ascii=False))
    path=pathlib.Path("runtime/grid-probe/report.json");path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    return 0 if report["status"] in ("central_connected","state_connected") else 1

if __name__=="__main__":sys.exit(main())
