"""Prequential research. All same-day features precede all outcome updates."""
from collections import deque
from datetime import date
from itertools import groupby
from math import exp,log,isfinite
from competitive_backtest import ROLES

class History:
    def __init__(self,half_life):
        if half_life<=0:raise ValueError("positive half life")
        self.h=half_life
        self.data={}
    def read(self,key,day):
        s,n,t=self.data.get(key,(0.,0.,day))
        if day<t:raise ValueError("history read before last update")
        w=exp(-log(2)*(day-t)/self.h)
        return s*w,n*w
    def add(self,key,day,s,n):
        a,b=self.read(key,day)
        self.data[key]=(a+s,b+n,day)
    def mean(self,key,day,prior):
        s,n=self.read(key,day)
        return s/(n+prior)

def sigmoid(z):
    return 1/(1+exp(-max(-30,min(30,z))))

def keys(r):
    context=[];champ=[];match=[]
    for side,sign in (("B",1),("R",-1)):
        team=r["blue" if side=="B" else "red"]
        if team:context.append((("team",r["region"],team),sign))
        for role,c in zip(ROLES,r[side]):
            pid=r["players"].get((side,role))
            if pid:context.append((("player",role,pid),sign))
            champ.extend([(("champ",role,c),sign),(("patch",r["day"][:4],r["patch"],role,c),sign)])
            if pid:champ.append((("familiarity",pid,role,c),sign))
    for role,b,a in zip(ROLES,r["B"],r["R"]):
        lo,hi=sorted((b,a))
        match.append((("matchup",role,lo,hi),1 if b==lo else -1))
    return context,champ,match

def build(rows,half_life=90,update=True,freeze_day=None,delay_days=1,observer=None,snapshot_day=None):
    """Results enter history after each complete date group.
    With freeze_day, no outcome at or after that date enters history.
    delay_days is minimum calendar-day age before an outcome is visible."""
    if not isinstance(delay_days,int) or delay_days<1:raise ValueError('delay must be a positive integer')
    queue=deque()
    hist=History(half_life)
    side=History(half_life)
    result={}
    if snapshot_day is not None:
        date.fromisoformat(snapshot_day)
        rows=[r for r in rows if r['day']<snapshot_day]
    for daystr,group in groupby(sorted(rows,key=lambda r:(r["day"],r["id"])),key=lambda r:r["day"]):
        day=date.fromisoformat(daystr).toordinal()
        while queue and queue[0][0]+delay_days<=day:
            played,entries=queue.popleft()
            for context,extra,residual,blue in entries:
                side.add('blue',played,blue,1)
                for k,s in context+extra:hist.add(k,played,s*residual,1)
        pending=[]
        for r in group:
            context,champ,match=keys(r)
            t=sum(s*hist.mean(k,day,10) for k,s in context if k[0]=="team")
            p=sum(s*hist.mean(k,day,20) for k,s in context if k[0]=="player")/5
            b=side.mean("blue",day,20)
            base=sigmoid(4*(b+t+p))
            f={"side":b,"team":t,"player":p}
            for family,prior in (("champ",20),("patch",20),("familiarity",30),("matchup",30)):
                selected=[(k,s) for k,s in champ+match if k[0]==family]
                f[family]=sum(s*hist.mean(k,day,prior) for k,s in selected)/5
                f[family+"_support"]=sum(hist.read(k,day)[1] for k,s in selected)/max(1,len(selected))
            result[r["id"]]=f
            if observer is not None:
                observer({k:r[k] for k in ("id","day","patch","region","blue","red","B","R","players")},hist,day,{k:f[k] for k in ("side","team","player")})
            residual=r["y"]-base
            pending.append((context,champ+match,residual,r["y"]-.5))
        if update and (freeze_day is None or daystr<freeze_day):
            queue.append((day,pending))
    if snapshot_day is not None:
        day=date.fromisoformat(snapshot_day).toordinal()
        while queue and queue[0][0]+delay_days<=day:
            played,entries=queue.popleft()
            for context,extra,residual,blue in entries:
                side.add("blue",played,blue,1)
                for k,s in context+extra:hist.add(k,played,s*residual,1)
        return result,hist,side
    return result

def self_test():
    r={"id":"1","day":"2026-01-01","region":"L","patch":"1","blue":"a","red":"b","B":list("ABCDE"),"R":list("FGHIJ"),"players":{},"y":1}
    s={**r,"id":"2","y":0}
    t={**r,"id":"3","day":"2026-01-02"}
    a=build([r,s,t]);b=build([{**r,"y":0},s,t])
    assert a["1"]==a["2"]==b["1"]==b["2"]
    assert a["3"]!=b["3"]
    assert build([r,t],freeze_day="2026-01-01")["3"]["team"]==0
    assert all(isfinite(v) for f in a.values() for v in f.values())
    u={**r,"id":"4","day":"2026-01-04"}
    delayed=build([r,t,u],delay_days=3)
    assert delayed["3"]["team"]==0
    assert delayed["4"]["team"]!=0
    _,h,_=build([r,t,u],snapshot_day="2026-01-02")
    assert h.read(("team","L","a"),date.fromisoformat("2026-01-02").toordinal())[1]>0
    _,h2,_=build([r,t,u],snapshot_day="2026-01-02",delay_days=3)
    assert not h2.data
    print("TEMPORAL_DRAFT_TEST passed")
if __name__=="__main__":self_test()
