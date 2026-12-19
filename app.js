"use strict";
const $=id=>document.getElementById(id),M=NavMath,D=Desert,W=Walk,KEY="hisban-walk-desert-v03";
let trip=null,dest=null,watch=null,starting=false,selecting=false,storageOK=true,gpsError="",map=null,previousSource=null;
try{let p=JSON.parse(localStorage.getItem(KEY)||"null");if(p){trip=D.restore(p.trip);dest=p.dest||trip?.dest||null}}catch{storageOK=false}
let detector=new W.Detector(),raw=null,lastHead=0,lastMotion=0,candidate=null,sensorStarted=false;
const fmt=m=>!Number.isFinite(m)?"—":m>=1000?(m/1000).toFixed(2)+" كم":Math.round(m)+" م";
function save(){try{localStorage.setItem(KEY,JSON.stringify({trip,dest}));storageOK=true}catch{storageOK=false}}
function notice(s,lost=false){$("notice").textContent=s;$("notice").classList.toggle("lost",lost)}
function sensors(){return {ready:detector.ready&&Number.isFinite(raw),motion:lastMotion,heading:lastHead}}
function breakSensors(){let t=Date.now();detector.reset();raw=null;lastMotion=lastHead=0;candidate=null;D.interrupted(trip,t)}
function onHead(e){if(!trip||trip.status!=="active")return;if(e.absolute!==true)return;let h=W.heading(e);if(h===null){raw=null;return}raw=h;lastHead=Date.now()}
function onMotion(e){
 if(!trip||trip.status!=="active")return;
 let t=Date.now(),a=e.accelerationIncludingGravity;
 if(!a||![a.x,a.y,a.z].every(Number.isFinite)){breakSensors();return}
 if(lastMotion&&(t<lastMotion||t-lastMotion>1000))breakSensors();lastMotion=t;
 let r=detector.push(performance.now(),Math.hypot(a.x,a.y,a.z));
 if(r.gap||r.invalid){breakSensors();return}
 if(!r.step&&!r.candidate)return;
 if(raw===null||t-lastHead>1200){breakSensors();return}
 if(r.candidate){candidate={t,h:raw};return}
 if(candidate){D.addStep(trip,candidate.t,candidate.h);candidate=null}
 D.addStep(trip,t,raw);
}
async function enableSensors(){
 if(sensorStarted)return;
 try{
  for(let C of [window.DeviceMotionEvent,window.DeviceOrientationEvent])if(C&&typeof C.requestPermission==="function"&&await C.requestPermission()!=="granted")throw Error("denied");
  window.addEventListener("deviceorientationabsolute",onHead);window.addEventListener("deviceorientation",onHead);window.addEventListener("devicemotion",onMotion);sensorStarted=true;
 }catch{ $("sensor").textContent="لم يُسمح بالمستشعرات؛ يبقى التسجيل عبر GPS فقط."}
}
function setDest(p){dest=p;if(trip)trip.dest=p;selecting=false;$("choosePanel").hidden=true;if(map)map.pin=null;save();render()}
function render(){
 $("gps").disabled=starting;$("startLabel").textContent=starting?"جارٍ التثبيت…":trip?(trip.status==="active"?"موقع الانطلاق محفوظ":"استئناف GPS"):"تثبيت GPS";
 $("destLabel").textContent=dest?.name||"اختيار المكان";$("return").disabled=!trip;$("return").setAttribute("aria-pressed",String(trip?.mode==="back"));$("mapTitle").textContent=trip?.mode==="back"?"مسار العودة المسجّل":"مسار الرحلة";
 $("tripSummary").hidden=!trip;$("stop").hidden=!trip||trip.status!=="active";$("resume").hidden=!trip||trip.status==="active";$("reset").hidden=!trip;$("export").hidden=!trip;$("mapDownload").disabled=trip?.status==="active"||!!map?.saveBusy;
 if(trip){
  const target=trip.mode==="back"?trip.origin:dest;
  $("distanceLabel").textContent=trip.mode==="back"?"إلى الانطلاق (مباشر)":"إلى الوجهة (مباشر)";
  $("distance").textContent=target&&trip.source!=="lost"?fmt(M.inverse(trip.pos,target).distance):"—";
  $("locationState").textContent=trip.source==="gps"?"GPS":trip.source==="pdr"?"تقديري":"غير معروف";
  $("sensor").textContent=trip.cal?"المعايرة التلقائية الأولية متاحة؛ ليست تحققًا ميدانيًا.":"المعايرة لم تكتمل؛ لا يُستنتج الموقع عند فقد GPS.";
  $("routeNote").textContent=trip.mode==="back"?"المسار الذهبي هو سجل الذهاب، يُتّبع عكسًا عند معرفة موقعك. الأجزاء المتقطعة تقديرية، والفجوات غير مسجلة.":"الخط الأخضر سجل الذهاب؛ المتقطع تقديري. الفجوة تعني جزءًا لم يُسجّل.";
  if(!storageOK)notice("تعذر حفظ الرحلة على الهاتف. لا تعتمد على السجل.",true);
  else if(trip.source==="lost")notice(trip.reason||"الموقع الحالي غير معروف؛ المسار القديم محفوظ.",true);
  else if(trip.source==="pdr")notice("GPS غير متاح · موضع تقديري قصير من الخطوات والاتجاه، غير مضمون.",true);
  else notice(trip.mode==="back"?"العودة إلى نقطة الانطلاق · المسار الذهبي": "الانطلاق محفوظ · تسجيل مسار المشي");
 } else if(!starting)notice(gpsError||"ثبّت الانطلاق بـ GPS، ثم اختر وجهتك.",!!gpsError);
 if(map){map.update({origin:trip?.origin||null,dest,trip});if(trip&&trip.source!==previousSource&&trip.source!=="lost")map.focus(trip.pos,15)}
 previousSource=trip?.source||null;
}
function beginGps(){
 if(starting)return;
 if(trip?.status==="active"&&watch!==null){map?.focus(trip.pos,15);return}
 if(!navigator.geolocation||!window.isSecureContext){notice("يتطلب تثبيت الموقع HTTPS والسماح بالموقع.",true);return}
 enableSensors();gpsError="";starting=true;notice("جارٍ تثبيت الموقع… اسمح بالوصول للموقع وافتح السماء.");render();
 let first=true, timer=setTimeout(()=>{if(starting){gpsError="لم يُثبَّت موقع بدقة كافية (30 م). جرّب في مكان مكشوف.";starting=false;clearGps();render();notice(gpsError,true)}},30000);
 try{watch=navigator.geolocation.watchPosition(p=>{
  if(watch===null)return;
  let f={lat:p.coords.latitude,lon:p.coords.longitude,accuracy:p.coords.accuracy,t:p.timestamp};let n=Date.now();
  if(!D.validFix(f,n)){if(starting)notice("بانتظار تثبيت موقع أدق…");return}
  if(first){
   first=false;starting=false;clearTimeout(timer);
   if(!trip)trip=D.newTrip(f,dest);else{trip.status="active";trip.pendingGap=true;trip.cal=null;trip.source="lost";if(f.t<=trip.lastFix.t||!D.accept(trip,f,n)){trip.status="paused";starting=false;clearGps();notice("تعذر استئناف الموقع؛ أعد المحاولة.",true);return}}
   breakSensors();map?.focus(trip.origin,15);
  }else D.accept(trip,f,n);
  save();render();
 },err=>{
  if(err.code===1){clearTimeout(timer);starting=false;clearGps();gpsError="لم يُسمح بالموقع. فعّل الموقع في إعدادات الهاتف والمتصفح.";if(trip){trip.source="lost";trip.pendingGap=true;trip.reason=gpsError;trip.status="paused";save()}render();notice(gpsError,true)}
  else if(starting){notice("لا توجد قراءة موقع بعد؛ انتظر في مكان مكشوف.");}
 },{enableHighAccuracy:true,maximumAge:0,timeout:15000})}catch(e){starting=false;clearTimeout(timer);notice("تعذر تشغيل GPS.",true);render()}
}
function clearGps(){if(watch!==null){navigator.geolocation.clearWatch(watch);watch=null}}
$("gps").onclick=beginGps;$("resume").onclick=beginGps;
$("destination").onclick=()=>{selecting=!selecting;$("choosePanel").hidden=!selecting;if(selecting){$("search").focus();notice("اكتب اسم المكان أو اضغط نقطة على الخريطة.")}else{map.pin=null;render()}};
$("search").oninput=()=>{let box=$("results");box.replaceChildren();for(let p of WalkMap.search(HisbanAtlas.places,$("search").value)){let b=document.createElement("button");b.textContent=p.name;b.onclick=()=>setDest(p);box.append(b)}};
$("noDest").onclick=()=>setDest(null);
$("return").onclick=()=>{if(!trip)return;D.startReturn(trip);selecting=false;$("choosePanel").hidden=true;save();render();map?.focus(trip.pos,15)};
$("stop").onclick=()=>{if(!trip)return;clearGps();trip.status="paused";trip.source="lost";trip.pendingGap=true;trip.reason="توقف التسجيل؛ آخر موضع محفوظ.";breakSensors();save();render()};
$("reset").onclick=()=>{if(!confirm("حذف سجل الرحلة الحالية؟"))return;clearGps();trip=null;dest=null;breakSensors();save();render();map?.national()};
$("export").onclick=()=>{if(!trip)return;let blob=new Blob([JSON.stringify(trip,null,2)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="hisban-walk-trip.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500)};
if(window.HisbanAtlas){map=new WalkMap.View($("atlasCanvas"),HisbanAtlas,{canSelect:()=>selecting,selection:(p,blocked)=>{$("mapSelection").hidden=!p||blocked},status:t=>$("mapStatus").textContent=t,progress:(t,b)=>{$("mapProgress").textContent=t;$("mapDownload").disabled=b||trip?.status==="active"},budget:s=>s?.source==="gps"?s.pos.accuracy:s?.source==="pdr"?s.budget:null});$("mapPlus").onclick=()=>map.zoomBy(1);$("mapMinus").onclick=()=>map.zoomBy(-1);$("mapHome").onclick=()=>trip?map.focus(trip.pos,15):map.national();$("mapNational").onclick=()=>map.national();$("mapChoose").onclick=()=>{if(map.pin)setDest({...M.coord(map.pin),name:"نقطة على الخريطة"})};$("mapDownload").onclick=()=>map.saveAll();map.pack.count().then(n=>$("mapProgress").textContent=n+" / "+Object.keys(HisbanAtlas.packs).length+" مناطق محفوظة. اختبر الخريطة دون إنترنت قبل الرحلة.").catch(()=>$("mapProgress").textContent="التخزين المحلي غير متاح.");}
else $("mapStatus").textContent="ملفات الخريطة غير موجودة؛ احتفظ بملفات الإصدار السابق.";
document.addEventListener("visibilitychange",()=>{if(document.hidden&&trip?.status==="active"){breakSensors();trip.source="lost";trip.pendingGap=true;trip.reason="توقف القياس في الخلفية؛ انتظر تثبيت GPS.";save();render()}});
setInterval(()=>{if(!trip||trip.status!=="active")return;let old=trip.source,n=trip.measurements.length;
 // GPS contact is measured by age, never by the phone's network icon.
 D.refresh(trip,Date.now(),sensors());if(old!==trip.source||n!==trip.measurements.length)save();render();
},700);
if("serviceWorker" in navigator){navigator.serviceWorker.register("./sw.js").then(()=>navigator.serviceWorker.ready).then(()=>$("offline").textContent="التطبيق الأساسي مخزن. جهّز الخرائط واختبر وضع الطيران.").catch(()=>$("offline").textContent="تعذر التخزين دون إنترنت.");}
render();
