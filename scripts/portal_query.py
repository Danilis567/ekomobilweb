"""Read-only, multi-stop, timetable routing with one same-stop transfer.
Access/egress walking costs are estimates provided by our local endpoint resolver.
"""
import datetime,json,sqlite3,sys

def query(db_path,kind,args):
 db=sqlite3.connect('file:'+str(db_path)+'?mode=ro',uri=True);db.row_factory=sqlite3.Row
 now=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3)))
 if args.get('now'):now=datetime.datetime.fromisoformat(args['now']).astimezone(now.tzinfo)
 def active(date):
  day=date.strftime('%Y%m%d');idx=date.weekday()
  return [r['service'] for r in db.execute('select * from calendar where start<=? and end>=?',(day,day)) if r['weekdays'][idx]=='1']
 def marks(values):return ','.join('?'*len(values))
 if kind=='plan':
  origins=args.get('origins') or {s:0 for s in args['from'].split(',')}
  targets=args.get('targets') or {s:0 for s in args['to'].split(',')}
  if not origins or not targets:db.close();return []
  db.execute('create temp table origins(stop text primary key,walk integer)')
  db.execute('create temp table targets(stop text primary key,walk integer)')
  db.executemany('insert into origins values(?,?)',origins.items());db.executemany('insert into targets values(?,?)',targets.items())
 route_clause=''
 if args.get('routes'):
  db.execute('create temp table valid_routes(id text primary key)')
  db.executemany('insert into valid_routes values(?)',[(r,) for r in args['routes']])
  route_clause='and tr.route in (select id from valid_routes)'
 result=[];clock=now.hour*3600+now.minute*60+now.second
 service_days=[0,-1]
 if clock+10800>=86400:service_days.append(1)
 for delta in service_days:
  date=now.date()+datetime.timedelta(days=delta);services=active(date)
  if not services:continue
  offset=clock-delta*86400;service_marks=marks(services)
  def leg(row):
   def fmt(t):return f'{t//3600%24:02d}:{t//60%60:02d}'
   return {'tripId':row['trip'],'lineId':row['route'],'shapeId':row['shape'],
     'fromStop':row['origin'],'toStop':row['target'],'departure':row['departure'],
     'arrival':row['arrival'],'departureTime':fmt(row['departure']),
     'arrivalTime':fmt(row['arrival']),'headsign':row['headsign']}
  def journey(legs):
   first,last=legs[0],legs[-1];access=origins[first['fromStop']];egress=targets[last['toStop']]
   return {'id':'|'.join(x['tripId'] for x in legs),'lines':[x['lineId'] for x in legs],
     'minutes':max(1,(last['arrival']+egress-offset+59)//60),'walk':(access+59)//60+(egress+59)//60,
     'walkStart':(access+59)//60,'walkEnd':(egress+59)//60,
     'explanation':('Aktarma: '+legs[0]['toStop']) if len(legs)>1 else last['headsign'],
     'shapeId':first['shapeId'],'fromStop':first['fromStop'],'toStop':last['toStop'],
     'departure':first['departure'],'arrival':last['arrival'],'scheduled':True,'legs':legs}
  if kind=='stop':
   rows=db.execute(f'''select t.trip,t.departure,tr.route,tr.headsign,tr.wheelchair from times t join trips tr on tr.id=t.trip where t.stop=? and t.pickup!=1 and t.departure>=? and t.departure<=? and tr.service in ({service_marks}) {route_clause} order by t.departure limit 30''',(args['stop'],offset,offset+7200,*services))
   for r in rows:result.append({'lineId':r['route'],'vehicle':r['headsign'],'minutes':max(0,(r['departure']-offset+59)//60),'accessible':r['wheelchair']==1,'scheduled':True,'tripId':r['trip']})
  elif kind=='plan':
   columns='a.trip,a.stop origin,b.stop target,a.departure,b.arrival,tr.route,tr.shape,tr.headsign'
   rows=db.execute(f'''select {columns} from origins o join times a on a.stop=o.stop join times b on b.trip=a.trip and b.seq>a.seq join targets d on d.stop=b.stop join trips tr on tr.id=a.trip where a.pickup!=1 and b.dropoff!=1 and b.arrival is not null and b.arrival>=a.departure and a.departure>=?+o.walk and a.departure<=? and tr.service in ({service_marks}) {route_clause} order by b.arrival+d.walk limit 40''',(offset,offset+10800,*services))
   result.extend(journey([leg(r)]) for r in rows)
   if args.get('directOnly'):continue
   # Earliest first-ride arrival at every interchange; at least 3 minutes to
   # change vehicles at the same real stop, at most 60 minutes waiting.
   reach={}
   rows=db.execute(f'''select {columns} from origins o join times a on a.stop=o.stop join times b on b.trip=a.trip and b.seq>a.seq join trips tr on tr.id=a.trip where a.pickup!=1 and b.dropoff!=1 and b.arrival is not null and b.arrival>=a.departure and a.departure>=?+o.walk and a.departure<=? and b.arrival<=? and tr.service in ({service_marks}) {route_clause}''',(offset,offset+10800,offset+14400,*services))
   for r in rows:
    if r['target'] in origins or r['target'] in targets:continue
    previous_leg=reach.get(r['target'])
    if previous_leg is None or r['arrival']<previous_leg['arrival']:reach[r['target']]=leg(r)
   db.execute('drop table if exists temp.reach')
   db.execute('create temp table reach(stop text primary key,arrival integer,trip text,route text)')
   db.executemany('insert into reach values(?,?,?,?)',[(s,l['arrival'],l['tripId'],l['lineId']) for s,l in reach.items()])
   rows=db.execute(f'''select {columns} from targets d join times b on b.stop=d.stop join times a on a.trip=b.trip and a.seq<b.seq join reach x on x.stop=a.stop join trips tr on tr.id=a.trip where a.pickup!=1 and b.dropoff!=1 and b.arrival is not null and b.arrival>=a.departure and a.departure>=x.arrival+180 and a.departure<=x.arrival+3600 and b.arrival<=? and tr.id!=x.trip and tr.route!=x.route and tr.service in ({service_marks}) {route_clause} order by b.arrival+d.walk limit 40''',(offset+18000,*services))
   result.extend(journey([reach[r['origin']],leg(r)]) for r in rows)
 db.close()
 result.sort(key=lambda r:(r['minutes'],len(r.get('lines',[])),r.get('walk',0)))
 if kind=='plan':
  direct=[r for r in result if len(r['legs'])==1]
  result=[r for r in result if len(r['legs'])==1 or not any(
   d['minutes']<=r['minutes'] and d['walk']<=r['walk'] for d in direct)]
 seen=set();unique=[]
 for r in result:
  key=(r['lineId'],r['minutes']) if kind=='stop' else tuple((l['lineId'],l['shapeId']) for l in r['legs'])
  if key not in seen:unique.append(r);seen.add(key)
 return unique[:12 if kind=='stop' else 5]
if __name__=='__main__':print(json.dumps(query(sys.argv[1],sys.argv[2],json.loads(sys.argv[3])),ensure_ascii=False))
