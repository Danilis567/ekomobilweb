'use strict';
const $=id=>document.getElementById(id), norm=s=>s.toLocaleLowerCase('tr').replaceAll('ı','i').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
// Stable display colors identify lines, not transport categories.
const lineColors=['#226f9b','#9a4b24','#637d00','#76529b','#196b75','#b04b60','#846500','#3a639c','#417744','#955a85','#336f6c','#9c562f'];
function lineColor(number){let hash=0;for(const c of String(number))hash=(hash*31+c.charCodeAt(0))>>>0;return lineColors[hash%lineColors.length];}
function modeBadge(number){const badge=text('span',number,'badge');badge.style.background=lineColor(number);badge.style.color='white';return badge;}
const text=(tag,value,cls)=>{const e=document.createElement(tag);e.textContent=value;if(cls)e.className=cls;return e;};
let settings={markers:true,lessWalking:false};
try{const saved=JSON.parse(localStorage.getItem('ekomobil.web.settings')||'{}');if(typeof saved.markers==='boolean')settings.markers=saved.markers;if(typeof saved.lessWalking==='boolean')settings.lessWalking=saved.lessWalking;}catch{}
const map=L.map('map',{zoomControl:false}).setView([40.7656,29.9391],14);
L.control.zoom({position:'topright'}).addTo(map);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
const markers=L.layerGroup().addTo(map),paths=L.layerGroup().addTo(map),endpoints=L.layerGroup().addTo(map);
let selectedRouteStops=null,selectedRouteColor='#122d00';
let data,mode='Otobüs',routeIndex=new Map(),stopIndex=new Map(),stopRoutes=new Map(),origin={name:'İzmit merkez',key:'geo:40.7656:29.9391',lat:40.7656,lon:29.9391},destination=null;
let favorites=new Set();try{favorites=new Set(JSON.parse(localStorage.getItem('ekomobil.web.favorites')||'[]'));}catch{}
function status(message=''){$('status').textContent=message;}
async function api(path){const r=await fetch('/api/transit/'+path);if(!r.ok)throw Error('Veri servisine ulaşılamadı. Tekrar deneyebilirsin.');if(r.status===202)throw Error('Ulaşım verileri hazırlanıyor. Biraz sonra sayfayı yenile.');return r.json();}
function selectEndpoint(field,p){if(field==='from')origin=p;else destination=p;$(field).value=p.name;$(field+'-results').replaceChildren();$('journeys').replaceChildren();endpoints.clearLayers();for(const [label,point] of [['Başlangıç',origin],['Varış',destination]])if(point){L.circleMarker([point.lat,point.lon],{radius:8,color:'#122d00',weight:3,fillColor:label==='Varış'?'#b5e000':'white',fillOpacity:1}).bindTooltip(label+': '+point.name).addTo(endpoints);}map.setView([p.lat,p.lon],15);if(field==='from')renderNearby();status();}
function stopPoint(s){return {...s,key:s.id};}
function popupStop(s){
 const box=text('section','','stop-popup');box.setAttribute('aria-label',s.name+' durağı');
 box.append(text('h2',s.name),text('p','Durak '+s.id,'stop-popup-id'));
 const served=[...(stopRoutes.get(s.id)||[])].map(id=>routeIndex.get(id)).filter(Boolean)
   .sort((a,b)=>a.number.localeCompare(b.number,'tr',{numeric:true}));
 box.append(text('p','Bu duraktan geçen hatlar','stop-popup-label'));
 if(served.length){
   const routes=text('div','','stop-popup-routes');
   for(const r of served){
     const button=text('button',r.number,'stop-route');button.type='button';
     button.style.setProperty('--line-color',lineColor(r.number));
     button.title=r.number+' · '+r.name;button.setAttribute('aria-label',r.number+' · '+r.name+' hattını göster');
     button.onclick=()=>{map.closePopup();showLine(r);};routes.append(button);
   }
   box.append(routes);
 }else box.append(text('p','Kaynakta bu durak için hat eşleştirmesi yok.','stop-popup-empty'));
 const actions=text('div','','stop-popup-actions');
 for(const [field,label] of [['from','Buradan'],['to','Buraya']]){
   const button=text('button',label);button.type='button';
   button.onclick=()=>{selectEndpoint(field,stopPoint(s));map.closePopup();document.querySelector('[data-tab="plan"]').click();};
   actions.append(button);
 }
 box.append(actions);return box;
}
function renderMarkers(){if(!data)return;markers.clearLayers();if(!settings.markers)return;const bounds=map.getBounds(),zoom=map.getZoom(),cells=new Map();const source=mode==='KOBİS'?bikeStops():data.stops.filter(s=>selectedRouteStops?selectedRouteStops.has(s.id):s.mode===mode);for(const s of source){if(!bounds.contains([s.lat,s.lon]))continue;const p=map.latLngToContainerPoint([s.lat,s.lon]),cell=zoom>=17?s.id:Math.floor(p.x/55)+':'+Math.floor(p.y/55);if(!cells.has(cell))cells.set(cell,[]);cells.get(cell).push(s);}for(const group of cells.values()){const s=group[0],marker=L.circleMarker([s.lat,s.lon],{radius:group.length>1?13:6,color:'white',weight:2,fillColor:selectedRouteStops?selectedRouteColor:'#122d00',fillOpacity:.95});if(group.length>1){marker.bindTooltip(String(group.length),{permanent:true,direction:'center',className:'cluster-count'});marker.on('click',()=>map.setView([s.lat,s.lon],zoom+2));}else{marker.bindTooltip(s.name);marker.bindPopup(mode==='KOBİS'?text('div',s.name+' · KOBİS istasyonu · Canlı müsaitlik yok'):popupStop(s));}marker.addTo(markers);}}
function bikeStops(){return (data.bikes?.features||[]).map((f,i)=>{const p=f.properties||{},c=f.geometry?.coordinates||[];return {id:'bike'+i,name:p.ISTASYON_ADI||p.istasyon_adi||p.ADI||p.adi||p.name||'KOBİS istasyonu',lat:c[1],lon:c[0]};}).filter(s=>Number.isFinite(s.lat)&&Number.isFinite(s.lon));}
map.on('moveend',renderMarkers);
new ResizeObserver(()=>map.invalidateSize()).observe($('map'));
function star(id){const b=text('button',favorites.has(id)?'★':'☆','star'+(favorites.has(id)?' on':''));b.setAttribute('aria-label',favorites.has(id)?'Favorilerden çıkar':'Favorilere ekle');b.onclick=()=>{favorites.has(id)?favorites.delete(id):favorites.add(id);try{localStorage.setItem('ekomobil.web.favorites',JSON.stringify([...favorites]));}catch{}renderNearby();renderLines();renderSaved();};return b;}
function stopRow(s){const row=text('div','','row'),b=text('button','','row-main');b.append(text('b',s.name),text('small','Durak '+s.id));b.onclick=()=>{map.setView([s.lat,s.lon],17);L.popup().setLatLng([s.lat,s.lon]).setContent(popupStop(s)).openOn(map);};row.append(b,star(s.id));return row;}
function renderNearby(){if(!data||!origin)return;const list=[...data.stops].sort((a,b)=>dist(a,origin)-dist(b,origin)).slice(0,8);$('stops').replaceChildren(...list.map(stopRow));}
function dist(a,b){return Math.hypot((a.lat-b.lat)*111195,(a.lon-b.lon)*84000);}
function lineRow(r){
 const row=text('div','','row'),b=text('button','','row-main line-button');
 b.append(modeBadge(r.number,r.mode));
 const copy=text('span','','line-copy');copy.append(text('b',r.name),text('small',r.mode+' · '+r.variants.length+' güzergâh'));
 b.append(copy);b.setAttribute('aria-label',r.number+' · '+r.name+' · Güzergâhı göster');
 b.onclick=()=>showLine(r);row.append(b,star('line:'+r.id));return row;
}
function renderLines(){if(!data)return;const q=norm($('line-search').value);const list=data.routes.filter(r=>norm(r.number+' '+r.name).includes(q)).sort((a,b)=>{const rank=r=>norm(r.number)===q?0:norm(r.number).startsWith(q)?1:2;return rank(a)-rank(b)||a.number.localeCompare(b.number,'tr',{numeric:true});}).slice(0,60);$('line-list').replaceChildren(...list.map(lineRow));}
function renderSaved(){updateFavoriteCount();if(!data)return;const rows=[...favorites].map(id=>id.startsWith('line:')?routeIndex.get(id.slice(5)):stopIndex.get(id)).filter(Boolean).map(r=>r.variants?lineRow(r):stopRow(r));$('favorites').replaceChildren(...(rows.length?rows:[text('p','Bir durak veya hattın yanındaki yıldızla kaydedebilirsin.','empty')]));}
function drawVariants(variants){paths.clearLayers();const all=[];for(const v of variants){const points=data.shapes[v.shape]||[];if(!points.length)continue;L.polyline(points,{color:lineColor(v.lineNumber||v.headsign||v.shape),weight:5,opacity:.95}).addTo(paths);all.push(...points);}if(all.length)map.fitBounds(L.latLngBounds(all),{padding:[40,60]});}
function showLine(r){
 document.querySelector('[data-tab="lines"]').click();
 $('line-list').hidden=true;$('line-search').hidden=true;
 const body=$('line-detail');body.hidden=false;body.replaceChildren();
 const back=text('button','← Tüm hatlar','back-link');back.onclick=()=>{
   selectedRouteStops=null;paths.clearLayers();renderMarkers();body.hidden=true;$('line-list').hidden=false;$('line-search').hidden=false;
 };
 body.append(back,modeBadge(r.number,r.mode),text('h2',r.name),text('p',r.mode,'line-mode'));
 const label=text('label','Yön seç');label.htmlFor='line-direction';
 const select=document.createElement('select');select.id='line-direction';
 r.variants.forEach((v,i)=>{const o=text('option',(v.direction==='0'?'Gidiş':'Dönüş')+' · '+v.headsign);o.value=i;select.append(o);});
 const info=document.createElement('div');
 function update(){
   const v=r.variants[Number(select.value)||0];selectedRouteStops=new Set(v.stops);selectedRouteColor=lineColor(r.number);
   mode=r.mode;document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('active',x.dataset.mode===mode));
   drawVariants([{...v,lineNumber:r.number}]);renderMarkers();

   const weekday=new Intl.DateTimeFormat('en-US',{timeZone:'Europe/Istanbul',weekday:'short'}).format(new Date());
   const key=weekday==='Sun'?'sunday':weekday==='Sat'?'saturday':'weekday';
   info.replaceChildren(text('p','Bugünün tarifeli kalkışları','detail-label'));
   const times=text('div','','departure-times');for(const t of v.departures?.[key]||[])times.append(text('span',t));
   info.append(times.children.length?times:text('p','Kaynakta kalkış saati yok.','hint'));
   info.append(text('p','Durak sırası · '+v.stops.length+' durak','detail-label'));
   const list=text('ol','','stop-sequence');
   for(const [i,id] of v.stops.entries()){
     const stop=stopIndex.get(id);if(!stop)continue;
     const item=text('li','');const open=text('button',stop.name,'sequence-stop');
     open.onclick=()=>{map.setView([stop.lat,stop.lon],17);L.popup().setLatLng([stop.lat,stop.lon]).setContent(popupStop(stop)).openOn(map);};
     item.style.setProperty('--route-color',lineColor(r.number));item.append(open);list.append(item);
   }
   info.append(list,text('p','Durak seçerek haritada görebilir, buradan / buraya yolculuk planlayabilirsin. Saatler tarifelidir.','hint'));
 }
 select.onchange=update;body.append(label,select,info);update();$('lines').closest('aside').scrollTop=0;
}
for(const field of ['from','to']){let timer,serial=0;$(field).addEventListener('input',()=>{if(field==='from')origin=null;else destination=null;clearTimeout(timer);const token=++serial,q=$(field).value.trim(),box=$(field+'-results');box.replaceChildren();if(q.length<2)return;const add=(p,sub)=>{const b=text('button',p.name);b.append(text('small',sub));b.onclick=()=>selectEndpoint(field,p);box.append(b);};const local=(data?.stops||[]).filter(s=>norm(s.name+' '+s.id).includes(norm(q))).slice(0,5);local.forEach(s=>add(stopPoint(s),'Durak '+s.id));timer=setTimeout(async()=>{try{const places=await api('places?q='+encodeURIComponent(q));if(token!==serial)return;const fragment=document.createDocumentFragment();places.forEach(p=>{const b=text('button',p.name);b.append(text('small',p.address));b.onclick=()=>selectEndpoint(field,{...p,key:`geo:${p.lat}:${p.lon}`});fragment.append(b);});box.prepend(fragment);if(places.length)box.append(text('small','© OpenStreetMap · Photon','attribution'));}catch{if(token===serial)status('Yer araması şu an kullanılamıyor; gerçek durakları seçebilirsin.');}},650);});}
$('route-form').onsubmit=async e=>{e.preventDefault();if(!origin||!destination){status('Listeden bir başlangıç ve varış yeri seç.');return;}if(origin.key===destination.key){status('Başlangıç ve varış farklı olmalı.');return;}const a=origin,b=destination,button=$('calculate');button.disabled=true;button.textContent='Rotalar hesaplanıyor…';status();$('journeys').replaceChildren();try{const journeys=await api('plan?from='+encodeURIComponent(a.key)+'&to='+encodeURIComponent(b.key)+'&lessWalking='+settings.lessWalking);if(origin!==a||destination!==b)return;if(!journeys.length){$('journeys').append(text('p','Önümüzdeki 3 saat içinde uygun doğrudan veya tek aktarmalı sefer bulunamadı.','empty'));return;}$('journeys').append(text('h2','Yolculuk seçenekleri'));for(const j of journeys){if(j.lines.some(id=>!routeIndex.has(id)))continue;const card=text('button','','journey');card.append(text('strong',j.minutes+' dk'),text('small',j.lines.length>1?'1 aktarma':'Aktarmasız'));for(const id of j.lines)card.append(modeBadge(routeIndex.get(id).number,routeIndex.get(id).mode));card.append(text('small','Yaklaşık '+j.walk+' dk yürüyüş · Tarifeye göre'));card.onclick=()=>{document.querySelectorAll('.journey').forEach(c=>c.classList.remove('selected'));card.classList.add('selected');showJourney(j,a,b);};$('journeys').append(card);}}catch(error){status(error.message);}finally{button.disabled=false;button.innerHTML='Rotaları göster <span>→</span>';}};
function showJourney(j,a,b){selectedRouteStops=new Set((j.legs||[]).flatMap(l=>[l.fromStop,l.toStop]));const body=$('detail-body');body.replaceChildren(text('p','TARİFEYE GÖRE','eyebrow'),text('h2',j.minutes+' dakikalık yolculuk'),text('p',a.name+' → '+b.name));if(j.walkStart)body.append(text('p','Yaklaşık '+j.walkStart+' dk başlangıç durağına yürü.'));const variants=[];for(const [i,leg] of (j.legs||[]).entries()){const r=routeIndex.get(leg.lineId),start=stopIndex.get(leg.fromStop),end=stopIndex.get(leg.toStop);if(i)body.append(text('p','Aynı durakta aktarma · En az 3 dakika pay'));const row=text('div','','leg');row.append(text('b',leg.departureTime+' · '+r.number+' hattına bin'),text('small',start.name+' → '+leg.arrivalTime+' · '+end.name));body.append(row);const v=r.variants.find(v=>v.shape===leg.shapeId&&v.stops.indexOf(leg.fromStop)>=0&&v.stops.indexOf(leg.toStop)>v.stops.indexOf(leg.fromStop));if(v){const p=data.shapes[v.shape];let nearest=(point,offset)=>{let best=offset,d=Infinity;for(let n=offset;n<p.length;n++){const value=dist({lat:p[n][0],lon:p[n][1]},point);if(value<d){d=value;best=n;}}return best;};const first=nearest(start,0),last=nearest(end,first),key='journey:'+i;data.shapes[key]=p.slice(first,last+1);variants.push({shape:key,lineNumber:r.number});}}if(j.walkEnd)body.append(text('p','Yaklaşık '+j.walkEnd+' dk '+b.name+' yönüne yürü.'));body.append(text('p','Yürüyüş süreleri kuş uçuşu mesafeye %25 pay eklenerek tahmin edilir. Yaya yolu veya kapı erişimi doğrulanmaz. Araç saatleri canlı değildir.','hint'));drawVariants(variants);$('details').showModal();}
$('swap').onclick=()=>{const a=origin;origin=destination;destination=a;$('from').value=origin?.name||'';$('to').value=destination?.name||'';$('journeys').replaceChildren();};
$('close-detail').onclick=()=>$('details').close();
$('locate').onclick=()=>{if(!navigator.geolocation)return status('Tarayıcı konumu desteklemiyor.');navigator.geolocation.getCurrentPosition(p=>{selectEndpoint('from',{name:'Mevcut konumum',key:`geo:${p.coords.latitude}:${p.coords.longitude}`,lat:p.coords.latitude,lon:p.coords.longitude});renderNearby();},()=>status('Konum alınamadı. Başlangıç yerini arayarak seçebilirsin.'),{timeout:12000});};
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x===b));for(const id of ['plan','lines','saved','settings'])$(id).hidden=id!==b.dataset.tab;});
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;selectedRouteStops=null;paths.clearLayers();document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('active',x===b));renderMarkers();});$('line-search').oninput=renderLines;
(async()=>{try{data=await api('snapshot');routeIndex=new Map(data.routes.map(r=>[r.id,r]));stopIndex=new Map(data.stops.map(s=>[s.id,s]));for(const route of data.routes)for(const variant of route.variants)for(const stop of variant.stops){if(!stopRoutes.has(stop))stopRoutes.set(stop,new Set());stopRoutes.get(stop).add(route.id);}renderMarkers();renderNearby();renderLines();renderSaved();}catch(e){status(e.message);}})();




function updateFavoriteCount(){const count=favorites.size;$('favorite-count').textContent=count?count+' kayıtlı hat / durak':'Henüz favorin yok.';$('clear-favorites').disabled=count===0;}
function saveSettings(){try{localStorage.setItem('ekomobil.web.settings',JSON.stringify(settings));$('settings-message').textContent='Tercihin kaydedildi.';}catch{$('settings-message').textContent='Tercih uygulandı; tarayıcıda saklanamadı.';}}
$('setting-markers').checked=settings.markers;
$('setting-walking').checked=settings.lessWalking;
$('setting-markers').onchange=e=>{settings.markers=e.target.checked;renderMarkers();saveSettings();};
$('setting-walking').onchange=e=>{settings.lessWalking=e.target.checked;$('journeys').replaceChildren();saveSettings();};
let clearConfirmation=null;
$('clear-favorites').onclick=()=>{
 if(!clearConfirmation){$('clear-favorites').textContent='Emin misin?';$('settings-message').textContent='Tüm favorileri temizlemek için tekrar bas.';clearConfirmation=setTimeout(()=>{clearConfirmation=null;$('clear-favorites').textContent='Temizle';$('settings-message').textContent='';},5000);return;}
 clearTimeout(clearConfirmation);clearConfirmation=null;favorites.clear();
 try{localStorage.setItem('ekomobil.web.favorites','[]');}catch{}
 renderNearby();renderLines();renderSaved();$('clear-favorites').textContent='Temizle';$('settings-message').textContent='Favoriler temizlendi.';
};
updateFavoriteCount();
