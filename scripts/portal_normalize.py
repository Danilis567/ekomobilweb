"""Build a compact transit snapshot and a queryable timetable from official files."""
import csv,json,sqlite3,sys,hashlib,datetime,os,gzip
from pathlib import Path
import openpyxl

def text(path):
 b=Path(path).read_bytes()
 try:return b.decode('utf-8-sig')
 except UnicodeDecodeError:return b.decode('cp1254')
def table(path):
 import io
 return list(csv.DictReader(io.StringIO(text(path))))
def cells(path):return list(openpyxl.load_workbook(path,read_only=True,data_only=True).active.values)
def seconds(value):
 if not value or not value.strip():return None
 h,m,s=map(int,value.split(':'))
 if h<0 or not 0<=m<60 or not 0<=s<60:raise ValueError('Invalid GTFS time')
 return h*3600+m*60+s
def clock(value):return f'{value//3600:02d}:{value//60%60:02d}'
def main(raw_dir,out_dir):
 raw_dir,out_dir=Path(raw_dir),Path(out_dir);out_dir.mkdir(parents=True,exist_ok=True)
 manifest=json.loads((raw_dir/'manifest.json').read_text(encoding='utf8'))
 def resource(key,suffix):return next(r for r in manifest['resources'] if r['key']==key and r['fileName'].lower().endswith(suffix.lower()))['path']
 routes=table(resource('gtfs','routes.txt'));trips=table(resource('gtfs','trips.txt'));calendar=table(resource('gtfs','calendar.txt'))
 stops={s['stop_id']:{'id':s['stop_id'],'name':s['stop_name'],'lat':float(s['stop_lat']),'lon':float(s['stop_lon']),'area':'','mode':'Otobüs','smart':False,'display':False,'source':'Kocaeli Açık Veri / GTFS'} for s in table(resource('gtfs','stops.txt')) if s['stop_lat'] and s['stop_lon'] and not s['stop_name'].upper().startswith('TEST ')}
 def number(v):
  t=str(v or '').strip().replace(',','.')
  if '.' not in t and len(t)>2:t=t[:2]+'.'+t[2:]
  try:return float(t)
  except ValueError:return None
 import io
 for row in list(csv.reader(io.StringIO(text(resource('smart','.csv')))))[2:]:
  if len(row)<7:continue
  sid=row[4].strip();area=' · '.join(x.strip() for x in row[1:3] if x.strip());lat,lon=number(row[5]),number(row[6])
  if sid not in stops and sid.isdigit() and lat and lon and 39<lat<42 and 28<lon<32:stops[sid]={'id':sid,'name':row[3],'lat':lat,'lon':lon,'mode':'Otobüs','area':area,'display':False,'source':'Kocaeli Açık Veri / Akıllı Durak'}
  if sid in stops:stops[sid].update(smart=True,area=area)
 for row in cells(resource('displays','.xlsx'))[2:]:
  if row[4] is None:continue
  sid=str(row[4]).removesuffix('.0');lat,lon=number(row[5]),number(row[6]);area=' · '.join(str(x) for x in row[1:3] if x)
  if sid not in stops and lat and lon and 39<lat<42 and 28<lon<32:stops[sid]={'id':sid,'name':row[3],'lat':lat,'lon':lon,'smart':False,'mode':'Otobüs','area':area,'source':'Kocaeli Açık Veri / Durak Ekranı'}
  if sid in stops:stops[sid].update(display=True,area=area)
 print('Güzergâh geometrileri hazırlanıyor',flush=True)
 shapes={}
 for p in table(resource('gtfs','shapes.txt')):shapes.setdefault(p['shape_id'],[]).append((int(p['shape_pt_sequence']),float(p['shape_pt_lat']),float(p['shape_pt_lon'])))
 shapes={k:[[lat,lon] for _,lat,lon in sorted(v)] for k,v in shapes.items()}
 db_path=out_dir/'timetable.sqlite.tmp';db_path.unlink(missing_ok=True);db=sqlite3.connect(db_path)
 db.execute('pragma journal_mode=OFF');db.execute('pragma synchronous=OFF');db.execute('pragma temp_store=FILE')
 db.execute('create table trips(id text primary key, route text, service text, direction text, shape text, headsign text, wheelchair integer)')
 db.executemany('insert into trips values(?,?,?,?,?,?,?)',[(t['trip_id'],t['route_id'],t['service_id'],t['direction_id'],t['shape_id'],t.get('trip_headsign',''),int(t.get('wheelchair_accessible') or 0)) for t in trips])
 db.execute('create table times(trip text, arrival integer, departure integer, stop text, seq integer,pickup integer,dropoff integer)')
 trip_index={t['trip_id']:t for t in trips};batch=[];row_count=0
 # UTF-8 streamed in batches. No 100 MB whole-file string or per-stop widget list.
 with open(resource('gtfs','stop_times.txt'),encoding='utf-8-sig',newline='') as f:
  for p in csv.DictReader(f):
   if p['trip_id'] not in trip_index or p['stop_id'] not in stops:continue
   batch.append((p['trip_id'],seconds(p['arrival_time']),seconds(p['departure_time']),p['stop_id'],int(p['stop_sequence']),int(p.get('pickup_type') or 0),int(p.get('drop_off_type') or 0)))
   if len(batch)==20000:db.executemany('insert into times values(?,?,?,?,?,?,?)',batch);row_count+=len(batch);batch=[]
  if batch:db.executemany('insert into times values(?,?,?,?,?,?,?)',batch);row_count+=len(batch)
 print(f'{row_count} tarifeli duruş indeksleniyor',flush=True)
 db.execute('create index trip_sequence on times(trip,seq)');db.execute('create index stop_departure on times(stop,departure,trip)');db.execute('create table calendar(service text primary key, start text,end text,weekdays text)')
 db.executemany('insert into calendar values(?,?,?,?)',[(c['service_id'],c['start_date'],c['end_date'],''.join(c[d] for d in ['monday','tuesday','wednesday','thursday','friday','saturday','sunday'])) for c in calendar])
 patterns={};members={};trip_rows=[];last=None
 services={c['service_id']:c for c in calendar}
 def finish(tid,rows):
  if not rows:return
  trip=trip_index[tid];ids=[r[1] for r in rows];key=(trip['route_id'],trip['direction_id'],trip['shape_id'],tuple(ids))
  pattern=patterns.setdefault(key,{'id':trip['shape_id']+':'+hashlib.sha256(('|'.join(ids)).encode()).hexdigest()[:12],'shape':trip['shape_id'],'direction':trip['direction_id'],'headsign':trip.get('trip_headsign',''),'stops':ids,'departures':{'weekday':set(),'saturday':set(),'sunday':set()},'trips':0})
  pattern['trips']+=1;service=services.get(trip['service_id'],{});departure=clock(rows[0][2]) if rows[0][2] is not None else None
  for day,col in [('weekday','monday'),('saturday','saturday'),('sunday','sunday')]:
   if service.get(col)=='1' and departure is not None:pattern['departures'][day].add(departure)
  for sid in ids:members.setdefault(sid,set()).add(trip['route_id'])
 for tid,seq,sid,dep in db.execute('select trip,seq,stop,departure from times order by trip,seq'):
  if tid!=last:
   if last is not None:finish(last,trip_rows)
   last=tid;trip_rows=[]
  trip_rows.append((seq,sid,dep))
 if last is not None:finish(last,trip_rows)
 output_routes=[];route_modes={}
 for r in routes:
  mode={'0':'Tramvay','4':'Vapur','2':'Metro'}.get(r['route_type'],'Teleferik' if r.get('route_desc')=='Teleferik' else 'Otobüs');route_modes[r['route_id']]=mode
  vv=[]
  for key,p in patterns.items():
   if key[0]!=r['route_id'] or p['shape'] not in shapes:continue
   p['departures']={k:sorted(v) for k,v in p['departures'].items()};vv.append(p)
  vv.sort(key=lambda p:(p['direction'],-p['trips'],p['id']))
  if not vv:continue
  output_routes.append({'id':r['route_id'],'number':r['route_short_name'],'name':r['route_long_name'],'mode':mode,'variants':vv})
 for sid,ids in members.items():
  modes={route_modes.get(r) for r in ids}
  if 'Tramvay' in modes:stops[sid]['mode']='Tramvay'
  elif 'Vapur' in modes:stops[sid]['mode']='Vapur'
  elif 'Teleferik' in modes:stops[sid]['mode']='Teleferik'
 windows=[]
 for row in cells(resource('tramWindows','.xlsx'))[2:]:
  if row[0]:windows.append({'number':row[0],'name':row[1],'weekday':row[3],'weekend':row[4],'dailyTrips':row[5],'gtfsMatch':row[0]=='T1'})
 bikes=json.loads(text(resource('bikes','.json')))
 published=max(r['uploadedAt'] for r in manifest['resources'] if r['key']=='gtfs')
 meta={'sourceUrl':manifest['source'],'catalogUpdated':published[:10],'fetchedAt':manifest['fetchedAt'],'datasets':manifest['datasets'],'hasStopTimes':True,'hasLiveArrivals':False,'stopCount':len(stops),'routeCount':len(output_routes),'shapeCount':len(shapes),'stopTimeCount':row_count,'serviceCalendar':calendar,'license':'CC BY / Kocaeli Büyükşehir Belediyesi'}
 payload={'meta':meta,'stops':list(stops.values()),'routes':output_routes,'shapes':shapes,'tramWindows':windows,'bikes':bikes}
 if not output_routes or row_count<1:raise ValueError('Portal verisi eksik; önceki paket korunuyor')
 db.execute('create table meta(value text)');db.execute('insert into meta values(?)',(json.dumps(meta,ensure_ascii=False),));db.commit();db.close()
 data=json.dumps(payload,ensure_ascii=False,separators=(',',':')).encode('utf8')
 temp=out_dir/'snapshot.json.tmp';temp.write_bytes(data)
 (out_dir/'snapshot.json.gz.tmp').write_bytes(gzip.compress(data))
 # Node only publishes this directory after all files have completed successfully.
 os.replace(db_path,out_dir/'timetable.sqlite');os.replace(temp,out_dir/'snapshot.json');os.replace(out_dir/'snapshot.json.gz.tmp',out_dir/'snapshot.json.gz')
 print(json.dumps({'stops':len(stops),'routes':len(output_routes),'patterns':len(patterns),'stopTimes':row_count,'snapshotBytes':len(data)}),flush=True)
if __name__=='__main__':main(*sys.argv[1:3])
