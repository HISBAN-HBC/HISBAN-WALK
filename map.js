/* Offline vector atlas renderer, WGS84 coordinates, Web Mercator display only. */
(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory();else root.WalkMap=factory()})(globalThis,function(){
"use strict";
const CACHE="hisban-walk-atlas-v021",R=6378137,rad=Math.PI/180,clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),finite=x=>typeof x==="number"&&Number.isFinite(x);
const size=z=>256*2**z;
function project(lat,lon,z){let s=size(z),a=clamp(lat,-85.05112878,85.05112878)*rad;return [(lon+180)/360*s,(1-Math.log(Math.tan(a)+1/Math.cos(a))/Math.PI)/2*s]}
function unproject(x,y,z){let s=size(z);return {lon:x/s*360-180,lat:Math.atan(Math.sinh(Math.PI*(1-2*y/s)))/rad}}
function metersPerPixel(lat,z){return 2*Math.PI*R*Math.cos(lat*rad)/size(z)}
function cellKey(cx,cy){return cx+":"+cy}
function packKey(cx,cy){return Math.floor(cx/15)+"_"+Math.floor(cy/15)}
function viewCells(bounds){let result=[];for(let x=Math.floor(bounds.west*5);x<=Math.floor(bounds.east*5);x++)for(let y=Math.floor(bounds.south*5);y<=Math.floor(bounds.north*5);y++)result.push([x,y]);return result}
function normal(s){return String(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f\u064b-\u065f\u0670]/g,"").replace(/[أإآ]/g,"ا").replace(/ى/g,"ي").trim()}
function search(places,q,limit=12){let n=normal(q);if(!n)return [];let aliases=["تمنراست","تامنغست","tamanrasset","tamenghasset"];let alternatives=aliases.includes(n)?aliases:[n];let results=[];for(let p of places){let a=normal(p[2]),b=normal(p[3]);if(alternatives.some(t=>a.includes(t)||b.includes(t))){let exact=alternatives.some(t=>a===t||b===t||b.split(/\s+/).includes(t)),prefix=alternatives.some(t=>a.startsWith(t)||b.startsWith(t));results.push({p,score:(exact?0:prefix?10:20)+p[4]})}}results.sort((a,b)=>a.score-b.score);return results.slice(0,limit).map(({p})=>({lat:p[1]/1e5,lon:p[0]/1e5,name:p[2],source:"OSM",kind:p[5]}))}
function contains(bounds,lat,lon){return lon>=bounds.west&&lon<=bounds.east&&lat>=bounds.south&&lat<=bounds.north}
function niceDistance(m){let exp=10**Math.floor(Math.log10(Math.max(m,1)));let n=m/exp;return exp*(n>=5?5:n>=2?2:1)}
function kmLabel(m){return m>=1000?(m/1000).toLocaleString("ar-DZ")+" كم":Math.round(m).toLocaleString("ar-DZ")+" م"}
async function sha256(bytes){if(!globalThis.crypto?.subtle)throw Error("يتطلب تحقق الخريطة HTTPS");let h=await crypto.subtle.digest("SHA-256",bytes);return Array.from(new Uint8Array(h),v=>v.toString(16).padStart(2,"0")).join("")}
async function decode(bytes){if(typeof DecompressionStream!=="function")throw Error("المتصفح لا يدعم فك بيانات الخريطة المضغوطة");let buffer=new Uint8Array(bytes);if(buffer[0]!==31||buffer[1]!==139)throw Error("ملف الخريطة غير صالح");let stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));return JSON.parse(await new Response(stream).text())}
class PackStore{
 constructor(atlas){this.atlas=atlas;this.loaded=new Map;this.pending=new Map;this.errors=new Set}
 url(meta){return new URL(meta.file,document.baseURI).href}
 async cache(){if(!globalThis.caches)throw Error("التخزين المحلي للخرائط غير متاح");return caches.open(CACHE)}
 async getResponse(key,allowNetwork){let meta=this.atlas.packs[key];if(!meta)return null;let url=this.url(meta),cache=await this.cache(),r=await cache.match(url);if(r)return r;if(!allowNetwork)throw Error("المنطقة غير مخزنة مسبقًا");
  r=await fetch(url,{cache:"no-store"});if(!r.ok)throw Error(meta.file+" — HTTP "+r.status+"؛ تحقق من رفع الملف إلى جذر المستودع");let bytes=await r.arrayBuffer();if(bytes.byteLength!==meta.bytes||await sha256(bytes)!==meta.sha256)throw Error("لم تتطابق بصمة بيانات الخريطة");let checked=new Response(bytes,{headers:{"Content-Type":"application/octet-stream"}});await cache.put(url,checked.clone());return checked}
 async load(key,allowNetwork){if(this.loaded.has(key)){let p=this.loaded.get(key);this.loaded.delete(key);this.loaded.set(key,p);return p}if(this.pending.has(key))return this.pending.get(key);let promise=(async()=>{try{let r=await this.getResponse(key,allowNetwork);if(!r)return null;let data=await decode(await r.arrayBuffer());if(!data||Array.isArray(data)||typeof data!=="object")throw Error("خريطة تالفة");this.loaded.set(key,data);while(this.loaded.size>(this.atlas===globalThis.DZ8?8:4))this.loaded.delete(this.loaded.keys().next().value);this.errors.delete(key);return data}catch(e){this.errors.add(key);throw e}finally{this.pending.delete(key)}})();this.pending.set(key,promise);return promise}
 async count(){let c=await this.cache(),done=0;for(let m of Object.values(this.atlas.packs))if(await c.match(this.url(m)))done++;return done}
 async saveAll(progress,allowed=()=>true){let done=0,failed=0,bytes=0,lastError="",total=Object.keys(this.atlas.packs).length;for(let [k,v] of Object.entries(this.atlas.packs)){if(!allowed())return {done,failed,total,cancelled:true};try{await this.getResponse(k,true);done++;bytes+=v.bytes}catch(e){failed++;lastError=e.message}progress({done,failed,total,bytes,lastError})}return {done,failed,total,lastError}}
}
class View{
 constructor(canvas,atlas,options){this.canvas=canvas;this.ctx=canvas.getContext("2d");this.atlas=atlas;this.options=options;this.pack=new PackStore(atlas);this.center={lat:28.7,lon:2.7};this.z=4.35;this.data={};this.pin=null;this.frame=null;this.lastOrigin="";this.lastDest="";this.w=0;this.h=0;this.pointer=new Map;this.failed=new Set;this.loading=new Set;this.roadBoxes=new WeakMap;this.saveBusy=false;this.stopped=false;this.follow=true;this.setupEvents();this.schedule()}
 resize(){let r=this.canvas.getBoundingClientRect();if(r.width<10||r.height<10)return false;let d=Math.min(globalThis.devicePixelRatio||1,2),w=Math.round(r.width*d),h=Math.round(r.height*d);this.w=r.width;this.h=r.height;this.d=d;if(this.canvas.width!==w)this.canvas.width=w;if(this.canvas.height!==h)this.canvas.height=h;return true}
 schedule(){if(this.frame!==null)return;this.frame=requestAnimationFrame(()=>{this.frame=null;this.draw()})}
 focus(p,z=15){if(!p||!finite(p.lat)||!finite(p.lon))return;this.center={lat:p.lat,lon:p.lon};this.z=clamp(z,4,19);this.schedule()}
 followPosition(p){if(!this.follow)return;if(this.z<13){this.focus(p,17);return}let [x,y]=this.screen(p.lat,p.lon);if(x<this.w*.19||x>this.w*.81||y<this.h*.19||y>this.h*.81)this.focus(p,this.z)}
 national(){this.focus({lat:28.7,lon:2.7},4.35)}
 getBounds(){let c=project(this.center.lat,this.center.lon,this.z),a=unproject(c[0]-this.w/2,c[1]+this.h/2,this.z),b=unproject(c[0]+this.w/2,c[1]-this.h/2,this.z);return {west:a.lon,east:b.lon,south:a.lat,north:b.lat}}
 screen(lat,lon){let p=project(lat,lon,this.z),c=project(this.center.lat,this.center.lon,this.z);return [p[0]-c[0]+this.w/2,p[1]-c[1]+this.h/2]}
 location(x,y){let c=project(this.center.lat,this.center.lon,this.z);return unproject(c[0]+x-this.w/2,c[1]+y-this.h/2,this.z)}
 zoomBy(delta,x=this.w/2,y=this.h/2){let before=this.location(x,y);this.z=clamp(this.z+delta,4,19);let after=this.screen(before.lat,before.lon),c=project(this.center.lat,this.center.lon,this.z);this.center=unproject(c[0]+after[0]-x,c[1]+after[1]-y,this.z);this.clampCenter();this.schedule()}
 clampCenter(){this.center.lat=clamp(this.center.lat,-80,80);this.center.lon=clamp(this.center.lon,-179,179)}
 move(dx,dy){let c=project(this.center.lat,this.center.lon,this.z);this.center=unproject(c[0]-dx,c[1]-dy,this.z);this.clampCenter();this.schedule()}
 update(data){this.data=data||{};let o=data.origin,d=data.dest;let ok=o?o.lat+","+o.lon:"",dk=d?d.lat+","+d.lon:"";if(ok&&ok!==this.lastOrigin){this.focus(o,15);this.pin=null}if(dk&&dk!==this.lastDest){this.focus(d,15);this.pin=null}this.lastOrigin=ok;this.lastDest=dk;if(!this.options.canSelect?.()&&this.pin)this.pin=null;this.options.selection?.(this.pin,!this.options.canSelect?.());this.schedule()}
 setupEvents(){let c=this.canvas,point=e=>{let r=c.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}};
  c.addEventListener("pointerdown",e=>{let p=point(e);c.setPointerCapture(e.pointerId);this.pointer.set(e.pointerId,{...p,sx:p.x,sy:p.y,moved:false});if(this.pointer.size>1)for(let v of this.pointer.values())v.moved=true});
  c.addEventListener("pointermove",e=>{if(!this.pointer.has(e.pointerId))return;let prev=this.pointer.get(e.pointerId),p=point(e),all=Array.from(this.pointer.values());if(all.length===2){let other=all.find(v=>v!==prev),before=Math.hypot(prev.x-other.x,prev.y-other.y),after=Math.hypot(p.x-other.x,p.y-other.y);if(before>5&&after>5)this.zoomBy(Math.log2(after/before),(p.x+other.x)/2,(p.y+other.y)/2);prev.moved=true}else{if(Math.hypot(p.x-prev.sx,p.y-prev.sy)>5)prev.moved=true;if(prev.moved){this.follow=false;this.move(p.x-prev.x,p.y-prev.y)}}prev.x=p.x;prev.y=p.y});
  let end=(e,tap)=>{let p=this.pointer.get(e.pointerId);this.pointer.delete(e.pointerId);if(p&&tap&&!p.moved&&this.options.canSelect?.()){this.pin=this.location(p.x,p.y);this.options.selection?.(this.pin,false);this.schedule()}};
  c.addEventListener("pointerup",e=>end(e,true));c.addEventListener("pointercancel",e=>end(e,false));c.addEventListener("wheel",e=>{e.preventDefault();let p=point(e);this.zoomBy(e.deltaY<0?.5:-.5,p.x,p.y)},{passive:false});
  if(typeof ResizeObserver==="function")new ResizeObserver(()=>this.schedule()).observe(c);else window.addEventListener("resize",()=>this.schedule());
 }
 overlaps(flat,offset,quantum,bounds){let b=this.roadBoxes.get(flat);if(!b){let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;for(let i=offset;i<flat.length;i+=2){west=Math.min(west,flat[i]);east=Math.max(east,flat[i]);south=Math.min(south,flat[i+1]);north=Math.max(north,flat[i+1])}b=[west/quantum,east/quantum,south/quantum,north/quantum];this.roadBoxes.set(flat,b)}return b[0]<=bounds.east&&b[1]>=bounds.west&&b[2]<=bounds.north&&b[3]>=bounds.south}
 line(flat,offset,quantum,close=false){if(flat.length-offset<4)return;let ctx=this.ctx;for(let i=offset;i<flat.length;i+=2){let [x,y]=this.screen(flat[i+1]/quantum,flat[i]/quantum);if(i===offset)ctx.moveTo(x,y);else ctx.lineTo(x,y)}if(close)ctx.closePath()}
 draw(){if(!this.ctx||!this.resize())return;let ctx=this.ctx;ctx.setTransform(this.d,0,0,this.d,0,0);ctx.clearRect(0,0,this.w,this.h);ctx.fillStyle=this.z<10?"#d4e6e7":"#f4f1e6";ctx.fillRect(0,0,this.w,this.h);let bounds=this.getBounds(),detailed=this.z>=10,visible=detailed?viewCells(bounds):[],missing=new Set,active=!!this.data.trip&&this.data.trip.status==="active";
  if(!detailed){for(let [iso,polys] of this.atlas.countries){ctx.beginPath();for(let p of polys)this.line(p,0,1e4,true);ctx.fillStyle=iso==="DZ"?"#e5e4cb":"#edebdf";ctx.fill();ctx.strokeStyle="#a7ad95";ctx.lineWidth=.9;ctx.stroke()}}
  const detailStatus=globalThis.Details?.paint(this,bounds,active);let roadStyles=[["#bc852d",2.2],["#d3aa66",1.6],["#b0b7aa",1.3],["#a78b6d",1.3],["#5e8d75",1.5]];
  let lines=[];if(detailed){for(let [cx,cy] of visible){let key=packKey(cx,cy);if(!this.atlas.packs[key])continue;let p=this.pack.loaded.get(key);if(p){let ls=p[cellKey(cx,cy)];if(ls)for(let road of ls)if(this.overlaps(road,1,1e5,bounds))lines.push(road)}else{missing.add(key);if(!this.loading.has(key)&&!this.failed.has(key)){this.loading.add(key);this.pack.load(key,!active).then(()=>this.failed.delete(key)).catch(()=>this.failed.add(key)).finally(()=>{this.loading.delete(key);this.schedule()})}}}
    for(let k of [4,3,2,1,0,14,13,12,11,10]){if(this.z<12&&k%10>=3)continue;ctx.beginPath();for(let p of lines){if(p[0]!==k)continue;this.line(p,1,1e5)}ctx.strokeStyle=k>=10?"#aaa2a0":roadStyles[k][0];ctx.lineWidth=(k>=10?1:roadStyles[k][1])*(this.z>=16?1.7:1);ctx.setLineDash(k>=10||k===3||k===4?[3,3]:[]);ctx.stroke()}ctx.setLineDash([])
  }else{for(let k=1;k>=0;k--){ctx.beginPath();for(let p of this.atlas.overview)if(p[0]===k&&this.overlaps(p,1,1e4,bounds))this.line(p,1,1e4);ctx.strokeStyle=roadStyles[k][0];ctx.lineWidth=k===0?1.05:.65;ctx.stroke()}}
  globalThis.LocalPaths?.paint(this);
  // City and village labels, with collision prevention. The atlas index stays local.
  let taken=[[0,0,64,193],[this.w-55,0,this.w,34],[0,this.h-40,this.w,this.h]];ctx.font="600 12px system-ui, sans-serif";ctx.textAlign="center";ctx.textBaseline="bottom";
  let maxRank=this.z<7?0:this.z<9?1:this.z<12?2:this.z<14?3:this.z<15?4:this.z<16?5:this.z<17?6:7;for(let p of (globalThis.Details?.visible(this,bounds)||this.atlas.places)){if(p[4]>maxRank)break;let lat=p[1]/1e5,lon=p[0]/1e5;if(!contains(bounds,lat,lon))continue;let [x,y]=this.screen(lat,lon),w=ctx.measureText(p[2]).width+7,box=[x-w/2,y-18,x+w/2,y+5];if(box[0]<1||box[2]>this.w-1||box[1]<0||taken.some(b=>b[0]<box[2]&&b[2]>box[0]&&b[1]<box[3]&&b[3]>box[1]))continue;taken.push(box);ctx.fillStyle=p[4]>=4?(globalThis.Details?.color(p[5])||"#905532"):"#40564b";ctx.beginPath();ctx.arc(x,y,2.6,0,Math.PI*2);ctx.fill();ctx.lineWidth=3;ctx.strokeStyle="#fffef6";ctx.strokeText(p[2],x,y-4);ctx.fillText(p[2],x,y-4);if(taken.length>110)break}
  let s=this.data.trip,origin=s?.origin||this.data.origin,dest=s?.dest||this.data.dest,current=s?.pos;
  // Gold: frozen outward route. Blue: separately recorded actual return.
  // Missing intervals are never bridged, and sensor-derived segments are dashed.
  const drawTrail=(pts,color)=>{for(let i=1;i<pts.length;i++){
   let a=pts[i-1],b=pts[i];if(b.gap)continue;
   let [x,y]=this.screen(a.lat,a.lon),[u,v]=this.screen(b.lat,b.lon);
   ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.strokeStyle=color;ctx.setLineDash(a.src==="pdr"||b.src==="pdr"?[4,4]:[]);
   ctx.lineWidth=3.5;ctx.stroke()
  }ctx.setLineDash([])};
  if(s&&Array.isArray(s.measurements)){
   if(s.mode==="back"){drawTrail(s.returnPath||[],"#b87733");drawTrail([...(s.returnStart?[s.returnStart]:[]),...(s.returnTrail||[])],"#167f95")}
   else drawTrail([s.origin,...s.measurements],"#128079")
  }
  for(const k of s?.sketches||[]){
   for(const [pts,color] of [[k.out,"#b87733"],[k.back,"#087ead"]]){
    if(pts.length<2)continue;
    ctx.beginPath();
    pts.forEach((p,i)=>{const [x,y]=this.screen(p.lat,p.lon);if(!i)ctx.moveTo(x,y);else ctx.lineTo(x,y)});
    ctx.strokeStyle=color;ctx.lineWidth=color==="#087ead"?3:6;ctx.setLineDash([5,3]);ctx.stroke();ctx.setLineDash([]);
   }
  }
  // Purple dashed trail is a comparison estimate only, never the navigation source.
  if(this.data.shadow){let q=this.data.shadow;drawTrail([q.origin,...q.measurements],"#7050a0")}
  const dot=(p,c,name)=>{if(!p)return;let [x,y]=this.screen(p.lat,p.lon);ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.fillStyle=c;ctx.fill();ctx.strokeStyle="#fff";ctx.lineWidth=2;ctx.stroke();ctx.fillStyle="#153d3c";ctx.strokeStyle="#fff";ctx.lineWidth=3;ctx.font="700 12px system-ui";ctx.strokeText(name,x,y-11);ctx.fillText(name,x,y-11)};
  dot(origin,"#145953","انطلاق");dot(dest,"#b87733","وجهة");if(current){let [x,y]=this.screen(current.lat,current.lon),budget=this.options.budget?.(s);if(finite(budget)){let radius=budget/metersPerPixel(current.lat,this.z);ctx.fillStyle="#157e7b20";ctx.strokeStyle="#157e7b";ctx.setLineDash([3,3]);ctx.lineWidth=1;ctx.beginPath();ctx.arc(x,y,Math.min(radius,1e5),0,Math.PI*2);ctx.fill();ctx.stroke();ctx.setLineDash([])}dot(current,s.source==="lost"?"#9e694f":"#167f95",s.source==="gps"?"موقع الهاتف":s.source==="pdr"?"تقديري":"آخر موضع")}
  if(s?.sketches?.length){
   const k=s.sketches.at(-1),tip=k.back.at(-1)||k.out.at(-1);
   if(tip){const [x,y]=this.screen(tip.lat,tip.lon);ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fillStyle="#fff";ctx.fill();ctx.lineWidth=3;ctx.strokeStyle=k.back.length?"#087ead":"#b87733";ctx.stroke();ctx.font="bold 13px system-ui";ctx.strokeStyle="#fff";ctx.strokeText("أثر تقديري",x,y+23);ctx.fillStyle="#513718";ctx.fillText("أثر تقديري",x,y+23)}
  }
  if(this.data.directions){
   const d=this.data.directions,[x,y]=this.screen(d.pos.lat,d.pos.lon);
   if(finite(d.goal)){
    ctx.save();ctx.translate(x,y);ctx.rotate(d.goal*rad);ctx.beginPath();
    ctx.moveTo(0,-49);ctx.lineTo(7,-39);ctx.lineTo(0,-29);ctx.lineTo(-7,-39);ctx.closePath();
    ctx.fillStyle="#753f98";ctx.strokeStyle="#fff";ctx.lineWidth=2;ctx.fill();ctx.stroke();ctx.restore()
   }
   if(finite(d.move)){
    ctx.save();ctx.translate(x,y);ctx.rotate(d.move*rad);
    ctx.beginPath();ctx.moveTo(0,-25);ctx.lineTo(12,9);ctx.lineTo(0,4);ctx.lineTo(-12,9);ctx.closePath();
    ctx.fillStyle="#005e70";ctx.strokeStyle="#fff";ctx.lineWidth=2.6;ctx.fill();ctx.stroke();ctx.restore()
   }
  }else if(current&&s?.source!=="lost"&&finite(this.data.bearing)){
   let [x,y]=this.screen(current.lat,current.lon);ctx.save();ctx.translate(x,y);ctx.rotate(this.data.bearing*rad);
   ctx.beginPath();ctx.moveTo(0,-25);ctx.lineTo(9,-10);ctx.lineTo(0,-14);ctx.lineTo(-9,-10);ctx.closePath();
   ctx.fillStyle=s.source==="pdr"?"#b87733":"#167f95";ctx.strokeStyle="#fff";ctx.lineWidth=1.5;ctx.fill();ctx.stroke();ctx.restore()
  }
  if(this.data.autoPoint)dot(this.data.autoPoint,"#00769a","آخر موقع للهاتف");if(this.data.manualBase)dot(this.data.manualBase,"#176d62","موقعي المختار");if(this.data.manualAim)dot(this.data.manualAim,"#774396","المعلم");dot(this.pin,"#705395","نقطة مختارة");
  let metres=niceDistance(metersPerPixel(this.center.lat,this.z)*90),px=metres/metersPerPixel(this.center.lat,this.z);ctx.fillStyle="#fffef3";ctx.fillRect(8,this.h-31,px+12,24);ctx.fillStyle="#173d39";ctx.strokeStyle="#173d39";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(14,this.h-13);ctx.lineTo(14+px,this.h-13);ctx.stroke();ctx.font="11px system-ui";ctx.fillText(kmLabel(metres),14+px/2,this.h-16);ctx.fillStyle="#173d39";ctx.font="bold 15px system-ui";ctx.fillText("ش ↑",this.w-25,25);
  let status=!detailed?"عرض عام للجزائر · كبّر لرؤية الطرق":missing.size?"بعض تفاصيل المنطقة غير مخزنة أو قيد التحميل":"الطرق المتوفرة في المصدر (لا تعني صلاحية المرور)";if(detailed&&!lines.length&&!missing.size)status="لا تتوفر طرق مرسومة في هذا النطاق من البيانات؛ لا يعني ذلك عدم وجودها.";this.missingRoads=[...missing].some(k=>this.failed.has(k));
  if(this.missingRoads)status="حزمة الطرق غير متاحة. احفظ المنطقة مع الإنترنت.";
  if(this.missingBuildings&&this.missingRoads)status="حزم الطرق والمباني غير متاحة. احفظ المنطقة مع الإنترنت.";
  else if(this.missingBuildings||(!missing.size&&detailed&&detailStatus))status=detailStatus;
  this.options.status?.(status);
 }
 async saveAll(){if(this.saveBusy||this.data.trip?.status==="active")return;this.saveBusy=true;this.options.progress?.("جارٍ تجهيز الخرائط…",true);try{let r=await (this.combined||this.pack).saveAll(v=>this.options.progress?.(v.done+" / "+v.total+" منطقة · "+(v.bytes/1048576).toFixed(1)+" ميغابايت"+(v.failed?" · تعذر "+v.failed:""),true),()=>this.data.trip?.status!=="active");this.failed.clear();globalThis.Details?.failed.clear();globalThis.Details?.init(this);this.schedule();this.options.progress?.(r.cancelled?"أُلغي التنزيل عند بدء الرحلة.":r.failed?"لم تُحفظ "+r.failed+" منطقة. "+(r.lastError||"أعد المحاولة قبل الرحلة."):"حُفظت حزم الجزائر الـ83 على هذا المتصفح. اختبر وضع الطيران.",false)}catch(e){this.options.progress?.("تعذر التخزين: "+e.message,false)}finally{this.saveBusy=false}}
}
return {project,unproject,metersPerPixel,viewCells,cellKey,packKey,normal,search,contains,niceDistance,decode,PackStore,View,CACHE};
});
