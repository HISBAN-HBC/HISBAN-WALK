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
 function sync(){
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
  if(r){layer=parse(await r.json());enabled=true;sync()}
 }catch{state.textContent="تعذرت استعادة الطبقة المحلية."}finally{file.disabled=false}})();
 file.onchange=async()=>{
  const f=file.files[0];if(!f)return;
  file.disabled=true;
  try{
   if(f.size>25000000)throw Error("اختر منطقة أصغر من 25 ميغابايت");
   const text=await f.text(),next=parse(JSON.parse(text));
   if(layer&&!confirm("استبدال طبقة المباني المستوردة على هذا الهاتف؟"))return;
   await (await caches.open(key)).put(url,new Response(text,{headers:{"Content-Type":"application/geo+json"}}));
   layer=next;enabled=true;sync();go(layer.center);
  }catch(e){state.textContent="تعذّر الاستيراد. "+e.message}finally{file.disabled=false;file.value=""}
 }
}
globalThis.ExtraBuildings={parse,paint,age,init}
})();
