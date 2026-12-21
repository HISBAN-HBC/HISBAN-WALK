'use strict';
function projectStep(anchor,p){
 const distance=Math.hypot(p[0],p[1]);
 return distance?NavMath.forward(anchor.start,NavMath.wrap(anchor.bearing+Math.atan2(p[0],p[1])*180/Math.PI),distance):anchor.start
}
function offlineWalkMap(getTrip){
 const $=id=>document.getElementById(id);
 let anchor=getTrip()?.anchor||null,relative=!!getTrip()&&!anchor,obs=null,focused=false;
 const view=new WalkMap.View($('streets'),HisbanAtlas,{
  canSelect:()=>!getTrip()&&!relative,
  selection:p=>{
   if(!p)return;
   if(view.z<16){view.focus(p,17);view.pin=null;$('mapHelp').textContent='اضغط مكانك مرة أخرى بعد التكبير.';return}
   $('accept').hidden=false;$('accept').textContent=anchor?'اعتماد اتجاه أول خطواتي':'تثبيت نقطة الانطلاق هنا'
  },status:t=>{$('coverage').textContent=t}
 });
 // Restrict the independent view to previously downloaded road and building packs.
 for(const store of [view.pack,Details.store]){
  const get=store.getResponse.bind(store);store.getResponse=id=>get(id,false)
 }
 Details.init(view);
 const original=view.draw.bind(view);
 function overlay(){
  const trip=getTrip();if(!trip?.anchor||relative)return;
  const c=view.ctx,points=trip.points,floor=trip.gaps?.[0]?.index??Infinity;
  const screen=p=>{const q=projectStep(trip.anchor,p);return view.screen(q.lat,q.lon)};
  c.save();c.lineCap='round';c.lineJoin='round';
  let last=screen(points[0]);
  for(let i=1;i<points.length;i++){
   const p=points[i],next=screen(p),weak=p[4]!=='sensor'||p[5]||i>floor;
   c.beginPath();c.moveTo(...last);c.lineTo(...next);c.setLineDash(weak?[2,6]:[]);
   c.strokeStyle=p[2]?'#00789e':'#b96904';c.lineWidth=p[2]?3:5;c.stroke();last=next
  }
  c.setLineDash([]);
  for(const g of trip.gaps||[]){if(!points[g.index])continue;c.beginPath();c.arc(...screen(points[g.index]),8,0,Math.PI*2);c.strokeStyle='#bc3829';c.lineWidth=2;c.stroke()}
  c.translate(...last);c.strokeStyle='#fff';c.lineWidth=2;c.fillStyle=trip.discontinuous?'#873e26':'#006781';c.beginPath();
  if(obs&&Number.isFinite(trip.reference)&&!trip.discontinuous){
   c.rotate((trip.anchor.bearing+obs.h-trip.reference)*Math.PI/180);c.moveTo(0,-17);c.lineTo(9,9);c.lineTo(0,5);c.lineTo(-9,9);c.closePath()
  }else c.arc(0,0,6,0,Math.PI*2);
  c.fill();c.stroke();c.restore()
 }
 view.draw=()=>{original();overlay()};
 function update(o){
  obs=o;const trip=getTrip();
  if(trip){anchor=trip.anchor||null;relative=!anchor}
  $('mapBody').hidden=relative;$('plot').hidden=!relative;
  $('pick').hidden=!!trip||relative;$('modeBtn').hidden=!!trip;
  $('modeBtn').textContent=relative?'استخدام الخريطة المحفوظة':'لا أعرف موقعي · رسم نسبي فقط';
  $('retryPin').hidden=!anchor;$('accept').hidden=!view.pin;
  $('mapHelp').textContent=relative?'اتجاه أول خطوة هو أعلى الرسم.':trip?'أثر تقديري · الشمال أعلى الخريطة':!anchor?'ابحث عن الحي ثم كبّر واضغط مكان وقوفك.':!anchor.aim?'اضغط معلمًا يبعد 15 م على الأقل أمامك في اتجاه أول خطواتك.':'ابدأ المشي نحو المعلم المحدّد والهاتف موجّه أمامك.';
  if(!relative){
   view.data={manualBase:anchor?.start,manualAim:trip?null:anchor?.aim};
   if(trip&&anchor){
    const tip=projectStep(anchor,trip.points.at(-1));
    if(!focused){view.focus(tip,19);focused=true}
    else if(view.follow&&!trip.discontinuous)view.followPosition(tip)
   }
   view.schedule()
  }
  return relative
 }
 $('search').oninput=()=>{
  const q=$('search').value.trim(),list=$('placeHits');list.replaceChildren();
  if(q.length<2)return;
  const results=Details.search(q,view.z>12?view.center:null).slice(0,6);
  if(!results.length)list.textContent='لم يظهر الاسم. حدّد المكان على الخريطة.';
  for(const p of results){
   const b=document.createElement('button');b.textContent=p.name+' · '+(p.category||'مكان');
   b.onclick=()=>{view.focus(p,17);view.pin=null;list.replaceChildren();$('search').value='';update(null)};
   list.appendChild(b)
  }
 };
 $('accept').onclick=()=>{
  const p=view.pin;if(!p)return;
  if(!anchor){anchor={start:p};view.focus(p,18)}
  else{
   const d=NavMath.inverse(anchor.start,p);
   if(d.distance<15||d.distance>1500){$('mapHelp').textContent='اختر معلمًا بين 15 و1500 م من البداية.';return}
   anchor.aim=p;anchor.bearing=d.bearing;view.focus(anchor.start,18)
  }
  view.pin=null;update(null);$('start').disabled=!anchor.aim
 };
 $('modeBtn').onclick=()=>{relative=!relative;view.pin=null;update(null);$('start').disabled=!ready()};
 $('retryPin').onclick=()=>{anchor=null;view.pin=null;update(null);$('start').disabled=true};
 $('zoomIn').onclick=()=>view.zoomBy(1);$('zoomOut').onclick=()=>view.zoomBy(-1);
 $('follow').onclick=()=>{const t=getTrip();view.follow=true;view.focus(t?.anchor?projectStep(t.anchor,t.points.at(-1)):anchor?.start||view.center,18)};
 function ready(){return relative||!!anchor?.aim}
 return {update,ready,anchor:()=>relative?null:anchor,reset(){anchor=null;view.pin=null;relative=false;focused=false}}
}
