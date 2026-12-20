(()=>{
"use strict";
let layer=null,enabled=false;
const get=id=>document.getElementById(id),key="hisban-overture-local-v1";
function parse(data){
 if(data?.type!=="FeatureCollection"||!Array.isArray(data.features))throw Error("يلزم ملف GeoJSON من نوع FeatureCollection");
 let polys=[],w=180,e=-180,s=90,n=-90,vertices=0;
 for(const f of data.features){
  const g=f?.geometry;
  if(!g||!["Polygon","MultiPolygon"].includes(g.type))continue;
  for(const poly of g.type==="Polygon"?[g.coordinates]:g.coordinates){
   if(!Array.isArray(poly)||!poly.length)throw Error("مضلّع غير صالح");
   const rings=poly.map(r=>{
    if(!Array.isArray(r)||r.length<4||r[0][0]!==r.at(-1)[0]||r[0][1]!==r.at(-1)[1])throw Error("حدود غير مغلقة");
    const a=[];
    for(const [x,y] of r){
     if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>180||Math.abs(y)>85||++vertices>600000)throw Error("ملف كبير أو إحداثيات غير صالحة");
     w=Math.min(w,x);e=Math.max(e,x);s=Math.min(s,y);n=Math.max(n,y);a.push(x,y)
    }return a
   });
   polys.push(rings)
  }
 }
 if(!polys.length)throw Error("لا توجد حدود مبانٍ في الملف");
 return {polys,center:{lat:(s+n)/2,lon:(w+e)/2}}
}
function paint(v,b){
 if(v.z<16||!enabled||!layer)return;
 const c=v.ctx;c.save();c.strokeStyle="#714297";c.fillStyle="rgba(144,94,171,.16)";c.lineWidth=1.3;
 for(const rings of layer.polys){
  if(!v.overlaps(rings[0],0,1,b))continue;
  c.beginPath();for(const r of rings)v.line(r,0,1,true);
  c.fill("evenodd");c.stroke()
 }c.restore()
}
function age(iso,now=Date.now()){
 const days=Math.floor((now-Date.parse(iso))/86400000);
 return !Number.isFinite(days)||days<0?"تاريخ غير مؤكد":iso.slice(0,10)+" · "+(days>180?"أقدم من ١٨٠ يومًا":days>90?"أقدم من ٩٠ يومًا":"ضمن ٩٠ يومًا")
}
function init(view){
 const state=get("extraState"),toggle=get("extraToggle"),file=get("extraFile");
 get("sourceAge").textContent="بيانات مباني OSM · "+age(DZ8.timestamp);
 const url=new URL("./local-overture.geojson",document.baseURI).href;
 const btn=get("expandSNTR"),msg=get("expandResult");
 const box={west:3.202,east:3.225,south:36.742,north:36.759};
 function validate(data){
  if(data.area!=="SNTR"||!Number.isFinite(Date.parse(data.prepared)))throw Error();
  const candidate=parse(data);
  for(const rings of candidate.polys){
   let w=180,e=-180,s=90,n=-90;
   for(const r of rings)for(let i=0;i<r.length;i+=2){
    const x=r[i],y=r[i+1];
    if(x<=3.15||x>=3.28||y<=36.69||y>=36.81)throw Error();
    w=Math.min(w,x);e=Math.max(e,x);s=Math.min(s,y);n=Math.max(n,y)
   }
   if(w>box.east||e<box.west||s>box.north||n<box.south)throw Error()
  }
  candidate.date=data.prepared;return candidate
 }
 function summary(){return layer.polys.length+" مضلّعًا بنفسجيًا · تجهيز "+layer.date.slice(0,10)+" · تاريخ التصوير غير معروف"}
 async function download(){
  const base=new URL(document.baseURI),repo=base.pathname.split("/")[1];
  const sources=[new URL("./maps/SNTR.geojson",base).href];
  if(base.hostname.endsWith(".github.io")&&/^[\w.-]+$/.test(repo))
   sources.unshift("https://raw.githubusercontent.com/"+base.hostname.split(".")[0]+"/"+repo+"/HEAD/maps/SNTR.geojson");
  for(const src of sources){
   const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),45000);
   try{
    const r=await fetch(src,{cache:"no-store",signal:ctrl.signal,credentials:"omit"});
    if(!r.ok||Number(r.headers.get("Content-Length"))>25000000)continue;
    const buffer=await r.arrayBuffer();if(buffer.byteLength>25000000)continue;
    const next=validate(JSON.parse(new TextDecoder().decode(buffer)));
    if(layer?.date&&Date.parse(next.date)<Date.parse(layer.date))continue;
    return {next,buffer}
   }catch{}finally{clearTimeout(timer)}
  }
 }
 btn.onclick=async()=>{
  if(btn.disabled||file.disabled)return;
  if(layer&&!layer.date&&!confirm("استبدال طبقة المباني المستوردة بطبقة منطقة SNTR؟"))return;
  btn.disabled=file.disabled=true;
  let base="تعذر حفظ الخريطة الأساسية",extra="تعذّر تنزيل مباني Overture. تحقّق من الاتصال وتجهيز الملف على GitHub.";
  msg.textContent="جارٍ حفظ طرق المنطقة ومبانيها…";
  try{
   const keys=Details.areaKeys({atlas:view.atlas,z:17,getBounds:()=>box});
   if(keys.length){
    const res=await Details.saveArea(view,keys,(n,t)=>msg.textContent="الخريطة الأساسية · "+n+" من "+t);
    base="حُفظت "+res.count+" من "+keys.length+" حزم أساسية"+(res.errors.length?" · الحفظ غير مكتمل":"")
   }
  }catch{}
  msg.textContent=base+" · جارٍ تحميل مباني Overture…";
  try{
   const result=await download();
   if(result){
    extra="تعذّر حفظ المباني الإضافية على الهاتف. تحقّق من مساحة التخزين.";
    await (await caches.open(key)).put(url,new Response(result.buffer,{headers:{"Content-Type":"application/geo+json"}}));
    layer=result.next;enabled=true;sync();extra=summary();go({lat:36.75045,lon:3.21315})
   }else if(layer?.date){enabled=true;sync();extra+=" بقيت النسخة المحفوظة. "+summary();go(layer.center)}
   else go({lat:36.75045,lon:3.21315})
  }finally{msg.textContent=base+" · "+extra;btn.disabled=file.disabled=false}
 };
 function sync(){
  btn.textContent=layer?.date?"تحديث الخريطة الموسعة · SNTR":"تحميل الخريطة الموسعة · SNTR";
  toggle.hidden=get("extraFocus").hidden=!layer;get("extraCredit").hidden=!enabled;
  toggle.textContent=enabled?"إخفاء المباني الإضافية":"إظهار المباني الإضافية";
  if(layer)state.textContent=layer.polys.length+" مضلّعًا محفوظًا · تاريخ التصوير غير مؤكد";
  view.schedule()
 }
 function go(p){view.follow=false;view.focus(p,17);get("atlasCanvas").scrollIntoView({block:"center"})}
 get("sntr").onclick=()=>go({lat:36.75045,lon:3.21315});
 get("extraFocus").onclick=()=>{enabled=true;sync();go(layer.center)};
 toggle.onclick=()=>{enabled=!enabled;sync()};
 file.disabled=true;
 (async()=>{try{
  const r=await (await caches.open(key)).match(url);
  if(r){const data=await r.json();layer=data.area==="SNTR"?validate(data):parse(data);if(layer.date)msg.textContent=summary();enabled=true;sync()}
 }catch{state.textContent="تعذرت استعادة الطبقة المحلية."}finally{btn.disabled=file.disabled=false}})();
 file.onchange=async()=>{
  const f=file.files[0];if(!f)return;
  file.disabled=true;
  try{
   if(f.size>25000000)throw Error("اختر منطقة أصغر من 25 ميغابايت");
   const text=await f.text(),next=parse(JSON.parse(text));
   if(layer&&!confirm("استبدال طبقة المباني المستوردة على هذا الهاتف؟"))return;
   await (await caches.open(key)).put(url,new Response(text,{headers:{"Content-Type":"application/geo+json"}}));
   msg.textContent="تم استيراد طبقة محلية";layer=next;enabled=true;sync();go(layer.center);
  }catch(e){state.textContent="تعذّر الاستيراد. "+e.message}finally{file.disabled=false;file.value=""}
 }
}
globalThis.ExtraBuildings={parse,paint,age,init}
})();
