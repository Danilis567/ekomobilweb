import sqlite3,tempfile,unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from portal_query import query
from portal_normalize import seconds
class TimetableQueryTests(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.path=Path(self.temp.name)/'t.sqlite';db=sqlite3.connect(self.path)
  db.executescript('create table trips(id text,route text,service text,direction text,shape text,headsign text,wheelchair integer);create table times(trip text,arrival integer,departure integer,stop text,seq integer,pickup integer,dropoff integer);create table calendar(service text,start text,end text,weekdays text);')
  db.execute("insert into calendar values('weekday','20200101','21000101','1111100')");db.execute("insert into trips values('t1','10','weekday','0','s10','Varış',0)")
  db.executemany('insert into times values(?,?,?,?,?,?,?)',[('t1',seconds('24:05:00'),seconds('24:05:00'),'a',1,0,0),('t1',seconds('24:25:00'),seconds('24:25:00'),'b',2,0,0)]);db.commit();db.close()
 def tearDown(self):self.temp.cleanup()
 def test_previous_service_day_after_midnight(self):
  result=query(self.path,'stop',{'stop':'a','now':'2026-11-07T00:00:00+03:00'});self.assertEqual(result[0]['minutes'],5);self.assertTrue(result[0]['scheduled']);self.assertFalse(result[0]['accessible'])
 def test_real_trip_direction_and_duration(self):
  result=query(self.path,'plan',{'from':'a','to':'b','now':'2026-11-07T00:00:00+03:00'});self.assertEqual(result[0]['minutes'],25);self.assertEqual(result[0]['shapeId'],'s10');self.assertEqual(query(self.path,'plan',{'from':'b','to':'a','now':'2026-11-07T00:00:00+03:00'}),[])
 def test_missing_times_are_not_invented(self):self.assertIsNone(seconds(''))
 def test_time_values_above_24_hours(self):self.assertEqual(seconds('25:05:30'),90330)
 def test_no_service_outside_calendar(self):self.assertEqual(query(self.path,'stop',{'stop':'a','now':'2010-11-07T00:00:00+03:00'}),[])
 def add_trip(self,tid,route,rows):
  db=sqlite3.connect(self.path);db.execute('insert into trips values(?,?,?,?,?,?,?)',(tid,route,'weekday','0','shape-'+route,'Varış',1))
  db.executemany('insert into times values(?,?,?,?,?,?,?)',[(tid,arr,dep,stop,seq,pick,drop) for seq,(stop,arr,dep,pick,drop) in enumerate(rows)])
  db.commit();db.close()
 def test_multi_destination_chooses_real_served_stop_without_name_matching(self):
  self.add_trip('direct','A',[('a',300,300,0,0),('faculty',900,900,0,0)])
  r=query(self.path,'plan',{'origins':{'a':0},'targets':{'hospital':0,'faculty':120},'now':'2026-11-06T00:00:00+03:00'})
  self.assertEqual(r[0]['toStop'],'faculty');self.assertEqual(r[0]['minutes'],17);self.assertEqual(r[0]['walkEnd'],2)
 def test_missed_departure_is_excluded_when_access_walk_takes_longer(self):
  self.add_trip('early','A',[('a',300,300,0,0),('target',900,900,0,0)])
  self.add_trip('later','B',[('other',900,900,0,0),('target',1500,1500,0,0)])
  r=query(self.path,'plan',{'origins':{'a':600,'other':400},'targets':{'target':0},'now':'2026-11-06T00:00:00+03:00'})
  self.assertEqual(r[0]['lines'],['B']);self.assertEqual(r[0]['fromStop'],'other')
 def test_transfer_has_real_trip_order_and_minimum_change_time(self):
  self.add_trip('first','A',[('a',300,300,0,0),('x',600,600,0,0)])
  self.add_trip('tooEarly','B',[('x',720,720,0,0),('end',900,900,0,0)])
  self.add_trip('valid','C',[('x',840,840,0,0),('end',1200,1200,0,0)])
  r=query(self.path,'plan',{'from':'a','to':'end','now':'2026-11-06T00:00:00+03:00'})
  self.assertEqual(r[0]['lines'],['A','C']);self.assertEqual(r[0]['legs'][0]['toStop'],'x');self.assertEqual(r[0]['legs'][1]['fromStop'],'x')
  self.assertEqual(query(self.path,'plan',{'from':'end','to':'a','now':'2026-11-06T00:00:00+03:00'}),[])
 def test_forbidden_boarding_does_not_produce_a_route(self):
  self.add_trip('restricted','A',[('a',300,300,1,0),('end',900,900,0,0)])
  self.assertEqual(query(self.path,'plan',{'from':'a','to':'end','now':'2026-11-06T00:00:00+03:00'}),[])
 def test_dominated_transfer_is_hidden_when_direct_is_better(self):
  self.add_trip('first','A',[('a',300,300,0,0),('x',600,600,0,0)])
  self.add_trip('second','B',[('x',840,840,0,0),('end',1200,1200,0,0)])
  self.add_trip('direct','C',[('a',400,400,0,0),('end',1100,1100,0,0)])
  r=query(self.path,'plan',{'from':'a','to':'end','now':'2026-11-06T00:00:00+03:00'})
  self.assertTrue(all(len(j['legs'])==1 for j in r))
 def test_next_calendar_day_departures_are_included_near_midnight(self):
  db=sqlite3.connect(self.path)
  db.execute("insert into calendar values('saturday','20200101','21000101','0000010')")
  db.execute("insert into trips values('sat','Saturday','saturday','0','sat-shape','Varış',1)")
  db.executemany('insert into times values(?,?,?,?,?,?,?)',[('sat',60,60,'a',1,0,0),('sat',900,900,'b',2,0,0)])
  db.commit();db.close()
  r=query(self.path,'plan',{'from':'a','to':'b','now':'2026-11-06T23:55:00+03:00'})
  self.assertEqual(r[0]['lines'],['Saturday']);self.assertEqual(r[0]['minutes'],20)
if __name__=='__main__':unittest.main()
