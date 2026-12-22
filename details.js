/* HISBAN WALK – local OSM details, coordinates in degrees × 1e6 for buildings. */
(function(){
'use strict';
const meta=globalThis.DZ8,store=new WalkMap.PackStore(meta),index=new Map(),pending=new Set(),failed=new Set();
let places=null,view=null,loading=false,poifailed=false;
const types={townhall:'بلدية',government:'إدارة',suburb:'حي',kindergarten:'روضة',tram_stop:'محطة ترام',fire_station:'حماية مدنية',courthouse:'محكمة',library:'مكتبة',hospital:'مستشفى',pharmacy:'صيدلية',place_of_worship:'دار عبادة',school:'مدرسة',university:'جامعة',college:'كلية',clinic:'عيادة',doctors:'طبيب',bank:'بنك',fuel:'محطة وقود',bus_stop:'موقف حافلة',station:'محطة',bus_station:'محطة حافلات',police:'شرطة',post_office:'بريد',restaurant:'مطعم',cafe:'مقهى',supermarket:'سوبرماركت',mall:'مركز تجاري',hotel:'فندق',park:'حديقة',street:'شارع',museum:'متحف',marketplace:'سوق',spring:'نبع',airport:'مطار',aerodrome:'مطار',neighbourhood:'حي',city:'مدينة',town:'بلدة',village:'قرية',shop:'متجر',building:'مبنى',bakery:'مخبزة',dentist:'طبيب أسنان',stadium:'ملعب',mosque:'مسجد',railway:'سكة حديد',water_well:'بئر',drinking_water:'مياه'};
const key=(x,y)=>x+'_'+y;
async function init(v){
 view=v;if(loading||places)return;
 loading=true;
 try{
  const data=await store.load('places',true);
  if(!Array.isArray(data.places))throw Error();
  places=data.places;poifailed=false;
  for(const p of places){
   const k=key(Math.floor(p[0]/10000),Math.floor(p[1]/10000));
   if(!index.has(k))index.set(k,[]);
   index.get(k).push(p);
  }
  if(document.getElementById('search')?.value)document.getElementById('search').oninput();
 }catch{poifailed=true;document.getElementById('search')?.oninput?.()}finally{loading=false;v.schedule()}
}
function visible(v,b){
 if(!places||v.z<10)return v.atlas.places;
 let a=[];
 for(let i=Math.floor(b.west*10);i<=Math.floor(b.east*10);i++)
 for(let j=Math.floor(b.south*10);j<=Math.floor(b.north*10);j++){
  let list=index.get(key(i,j));if(list)for(let p of list)if(WalkMap.contains(b,p[1]/1e5,p[0]/1e5))a.push(p)
 }
 return a.sort((a,b)=>a[4]-b[4])
}
function decodeCell(s){
 const bytes=atob(s),out=[];let pos=0,x=0,y=0;
 function num(){let n=0,shift=0,v;do{if(pos>=bytes.length||shift>28)throw Error('بيانات غير صالحة');v=bytes.charCodeAt(pos++);n|=(v&127)<<shift;shift+=7}while(v&128);return n>>>0}
 function delta(){let n=num();return (n>>>1)^-(n&1)}
 while(pos<bytes.length){
  let rings=[],n=num();for(let j=0;j<n;j++){let ring=[],m=num();for(let i=0;i<m;i++){x+=delta();y+=delta();ring.push(x,y)}rings.push(ring)}
  out.push(n===1?rings[0]:rings)
 }
 return out;
}
function paint(v,b,active){
 let ctx=v.ctx,missing=false,absent=false,drawn=0;
 if(v.z>=16){
 ctx.save();ctx.lineWidth=.8;ctx.strokeStyle='#b4a28d';ctx.fillStyle='#e0d3c2';
 for(let i=Math.floor((b.west-.003)*50);i<=Math.floor((b.east+.003)*50);i++)
 for(let j=Math.floor((b.south-.003)*50);j<=Math.floor((b.north+.003)*50);j++){
  const k=key(i,j),id=meta.cells[k];if(!id)continue;
  const pack=store.loaded.get(id);
  if(!pack){
   missing=true;if(failed.has(id))absent=true;
   if(!pending.has(id)&&!failed.has(id)){
    pending.add(id);store.load(id,!active).catch(()=>failed.add(id)).finally(()=>{pending.delete(id);v.schedule()})
   }
   continue;
  }
  if(typeof pack[k]==="string")pack[k]=decodeCell(pack[k]);
  for(let poly of pack[k]||[]){
   let multi=Array.isArray(poly[0]),outer=multi?poly[0]:poly;
   if(!v.overlaps(outer,0,1e6,b))continue;
   ctx.beginPath();if(multi){for(let ring of poly)v.line(ring,0,1e6,true)}else v.line(poly,0,1e6,true);
   ctx.fill('evenodd');ctx.stroke();drawn++;
  }
 }
 ctx.restore()
 }
 v.detailCount=drawn;
 v.missingBuildings=absent;
 return v.z<16?'كبّر لرؤية حدود المباني':absent?'حزمة المباني غير متاحة. احفظ المنطقة مع الإنترنت.':missing?'جارٍ فتح حدود المباني…':drawn?'حدود المباني من OpenStreetMap':'لا توجد حدود مبانٍ مرسومة هنا في هذه النسخة' 
}
const norm=WalkMap.normal;
const isArea=k=>/^(city|town|village|neighbourhood|suburb|quarter|hamlet|district|locality)$/.test(k);
function group(k){
 for(const [g,list] of groups)if(list.has(k))return g;
 return 'other'
}
const groups=Object.entries({
 school:'school kindergarten driving_school language_school',university:'university college institute',
 admin:'government townhall courthouse public_building embassy municipal',faith:'mosque place_of_worship',
 hospital:'hospital',clinic:'clinic doctors dentist healthcare laboratory',pharmacy:'pharmacy',
 travel:'station tram_stop bus_stop bus_station airport aerodrome taxi ferry_terminal stop_position platform',
 public:'police fire_station',money:'bank atm post_office',shops:'mall marketplace supermarket convenience shop bakery',
 food:'cafe restaurant fast_food'
}).map(([g,t])=>[g,new Set(t.split(' '))]);
function nearby(c,r,kind,text){
 const result=[],seen=new Set(),terms=norm(text).split(/\s+/).filter(Boolean);
 const x=Math.floor(c.lon*10),y=Math.floor(c.lat*10),w=Math.ceil(r/8)+1;
 for(let i=x-w;i<=x+w;i++)for(let j=y-w;j<=y+w;j++)
 for(const p of index.get(key(i,j))||[]){
  const k=p[5];
  if(isArea(k)||k==='street'||(kind&&group(k)!==kind))continue;
  const lat=p[1]/1e5,lon=p[0]/1e5;
  if(Math.abs(lat-c.lat)>r/110||Math.abs(lon-c.lon)>r/80)continue;
  const dist=NavMath.inverse(c,{lat,lon}).distance/1000;
  if(dist>r)continue;
  const name=p[2],category=types[k]||'',id=p[0]+'|'+p[1]+'|'+name;
  if(seen.has(id)||terms.length&&!terms.every(t=>norm(name+' '+p[3]+' '+category).includes(t)))continue;
  seen.add(id);result.push({name,lat,lon,kind:k,category,dist,source:'OSM'})
 }
 return result.sort((a,b)=>a.dist-b.dist)
}
function search(q,ref){
 const query=norm(q);
 const needle=new Map([['تمنراست','تامنغست'],['تامنراست','تامنغست'],['تيسمسيلت','تسمسيلت'],['عين قزام','ان قزام'],['tamenghasset','تامنغست']]).get(query)||query;
 if(!places||!needle)return WalkMap.search(view.atlas.places,q);
 const a=[],terms=needle.split(/\s+/);
 for(let p of places){
  const name=p.cacheName??=norm(p[2]),hay=p.cacheOther??=norm(p[3]+' '+(types[p[5]]||'')+' '+p[5]);
  if(!terms.every(t=>name.includes(t)||hay.includes(t)))continue;
  const lat=p[1]/1e5,lon=p[0]/1e5,dist=ref?Math.hypot((ref.lat-lat)*111,(ref.lon-lon)*90):0;
  let score=(name===needle?0:name.startsWith(needle)?1:2)+p[4]*.25+(ref?Math.log1p(dist)*2:0);
  const aliasMatch=isArea(p[5])&&(query!==needle&&name===needle||norm(p[3]).split(/[^a-z0-9 '’-]+/).some(part=>part.trim()===needle));
  if(isArea(p[5])&&(name===needle||aliasMatch))score-=name===needle?60:50;
  a.push({name:p[2],lat,lon,kind:p[5],aliasMatch,source:'OSM',score,dist,category:types[p[5]]||''})
 }
 return a.sort((a,b)=>a.score-b.score).slice(0,15)
}
function color(t){return /hospital|pharmacy|doctors|clinic|dentist/.test(t)?'#ad4240':/school|university|college/.test(t)?'#535c9a':/place_of_worship|mosque/.test(t)?'#106e60':/station|bus_stop|fuel/.test(t)?'#286584':t==='street'?'#655c4d':'#854b28'}
function areaKeys(v){
 const b=v.getBounds(),keys=new Set();
 if(v.z<15)return [];
 const pad=.003;
 for(let i=Math.floor((b.west-pad)*50);i<=Math.floor((b.east+pad)*50);i++)
 for(let j=Math.floor((b.south-pad)*50);j<=Math.floor((b.north+pad)*50);j++){
  let id=meta.cells[key(i,j)];if(id)keys.add(id);
 }
 for(const [x,y] of WalkMap.viewCells(b)){
  const id=WalkMap.packKey(x,y);if(v.atlas.packs[id])keys.add(id)
 }
 if(keys.size)keys.add("places");
 return [...keys]
}
async function saveArea(v,keys,progress){
 const errors=[];let count=0;
 for(const id of keys){
  const src=meta.packs[id]?store:v.pack,m=src.atlas.packs[id];
  try{
   const cache=await src.cache(),url=src.url(m);
   let r=await cache.match(url);
   if(r){
    const bytes=await r.arrayBuffer();
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
    if(bytes.byteLength!==m.bytes||hash!==m.sha256){await cache.delete(url);src.loaded.delete(id)}
   }
   await src.getResponse(id,true);
   if(!(await cache.match(url)))throw Error("لم يثبت الحفظ على الهاتف");
   if(src.pending.has(id))await src.pending.get(id).catch(()=>{});
   failed.delete(id);v.failed.delete(id);
   if(id==="places")await init(v);
   count++
  }catch(e){errors.push(m.file+" · "+(e.message||"تعذر الحفظ"))}
  progress(count,keys.length);v.schedule()
 }
 return {count,errors}
}

window.Details={nearby,isArea,get unavailable(){return poifailed},areaKeys,saveArea,init,paint,visible,search,color,store,failed,meta,get ready(){return !!places}};
})();
