'use strict';
const ui=id=>document.getElementById(id),key='hisban-relative-0910',det=new Walk.Detector(),rad=Math.PI/180;
let trip=null,active=false,kind=null,head=null,stamp=0,motion=0,first=null,lock=null,error='',since=0;
try{trip=JSON.parse(localStorage.getItem(key));if(trip)ui('stride').value=Math.round(trip.len*100)}catch{}
const mapMode=typeof offlineWalkMap==='function'?offlineWalkMap(()=>trip):null;
let calibrated=false;
try{const saved=Number(localStorage.getItem('hisban-stride-cm'));if(!trip&&saved>=30&&saved<=130){ui('stride').value=saved;calibrated=true}}catch{}
function factor(){
 const n=trip?trip.out+trip.backSteps:0,cm=trip?trip.len*100:Number(ui('stride').value);
 ui('factor').textContent=n+' خطوة × '+Number(cm.toFixed(2))+' سم · '+((trip?trip.calibrated:calibrated)?'معاير':'طول تقديري');
}
ui('stride').oninput=()=>{calibrated=false;factor()};
ui('calibrate').onclick=()=>{
 if(trip)return;
 const d=Number(ui('known').value),n=Number(ui('count').value),cm=Math.round(d*10000/n)/100;
 if(!Number.isFinite(d)||d<10||!Number.isSafeInteger(n)||n<10||cm<30||cm>130){ui('calStatus').textContent='راجع القيم. يلزم 10 م و10 خطوات على الأقل وطول خطوة بين 30 و130 سم.';return}
 ui('stride').value=cm;calibrated=true;factor();ui('calStatus').textContent='طول الخطوة '+cm+' سم';
 try{localStorage.setItem('hisban-stride-cm',String(cm))}catch{ui('calStatus').textContent+=' · للجلسة فقط'}
};
function persist(){if(trip){trip.position=trip.points.at(-1).slice(0,2);if(trip.anchor)trip.mapEstimate=trip.discontinuous?null:projectStep(trip.anchor,trip.position);trip.stepMeters=(trip.out+trip.backSteps)*trip.len}try{localStorage.setItem(key,JSON.stringify(trip));ui('warning').textContent=''}catch{ui('warning').textContent='تعذّر الحفظ. نزّل السجل قبل الخروج.'}}
function stop(reason){
 if(!active)return;
 active=false;trip.reason=reason;persist();lock?.release().catch(()=>{});lock=null;render()
}
let gyroOK=false,gyroAngle=0,previousRate=null,tilted=false;
function reading(t){
 const age=t-stamp;
 if(!Number.isFinite(head)||age<0||age>2200||tilted)return null;
 if(age<=250)return {h:head,src:'sensor',age};
 if(gyroOK&&previousRate!==null&&motion&&t-motion<=150)return {h:head-gyroAngle,src:'gyro',age};
 if(age<=1300&&Math.abs(gyroAngle)<8)return {h:head,src:'hold',age};
 return null
}
function orientation(e){
 if(!active||document.hidden)return;
 const type=e.absolute||Number.isFinite(e.webkitCompassHeading)?'abs':'rel';
 if(kind&&kind!==type)return;
 const h=Number.isFinite(e.webkitCompassHeading)?e.webkitCompassHeading: Number.isFinite(e.alpha)?360-e.alpha:null;
 if(Number.isFinite(e.beta)&&Number.isFinite(e.gamma)){
  tilted=Math.abs(e.beta)>38||Math.abs(e.gamma)>38;
  if(tilted){head=null;gyroOK=false;return}
 }
 if(h===null||![e.beta,e.gamma].every(Number.isFinite))return;
 if(!kind&&type==='rel'&&performance.now()-since<800)return;
 kind=type;stamp=performance.now();head=h;gyroAngle=0;gyroOK=true;
}
function split(reason,hard=true){
 if(!trip)return;
 if(!trip.gapOpen){
  (trip.gaps??=[]).push({reason,at:Date.now(),index:trip.points.length-1,back:trip.back});
  trip.gapOpen=true
 }
 trip.gap=reason;trip.discontinuous=true;trip.cursor=null;
 if(hard){head=null;gyroOK=false;previousRate=null;trip.unbounded=true}
}
function step(obs){
 const back=trip.back&&(!trip.returnTime||obs.t>=trip.returnTime);
 trip[back?'backSteps':'out']++;
 const log=trip.log??=[];
 if(!Number.isFinite(obs.h)){
  trip.missing=(trip.missing||0)+1;split('خطوة بلا اتجاه',false);
  trip.allowance=(trip.allowance||0)+trip.len*1.2;
  log.push({t:obs.t,back,src:'missing',allowance:trip.allowance});return
 }
 if(first===null)first=angleRef(obs.h);
 const r=(obs.h-first)*rad,prev=trip.points.at(-1);
 const uncertain=obs.src!=='sensor';
 if(uncertain)trip.bridged=(trip.bridged||0)+1;
 const degrees=obs.src==='sensor'?10:obs.src==='gyro'?20:45;
 trip.allowance=(trip.allowance||0)+trip.len*(.15+2*Math.sin(degrees*rad/2));
 const pt=[prev[0]+Math.sin(r)*trip.len,prev[1]+Math.cos(r)*trip.len,back,obs.t,obs.src,trip.gapOpen||false];
 trip.points.push(pt);trip.gapOpen=false;
 log.push({t:obs.t,src:obs.src,h:obs.h,age:Math.round(obs.age),back,allowance:trip.allowance});
 if(trip.back&&!back)trip.cursor=trip.points.length-1;
 if(back&&!trip.discontinuous)Retrace.next(trip.points,trip,pt,obs.h-first)
}
function angleRef(h){trip.reference=h;trip.sensorFrame=kind;return h}
let trial=null;
function finishTest(){
 if(!trial)return;
 const n=trial.count;
 ui('trialResult').textContent=trial.det.ready?'العدّاد سجّل '+n+' خطوة. '+(Math.abs(n-20)>2?'إذا مشيت 20 خطوة، أعد الفحص والهاتف ثابت في يدك قبل اعتماد المسافة.':'قارنها بعدد خطواتك الفعلي.'):'لم تكتمل تهيئة حساس الحركة.';
 trial=null;ui('trial').textContent='فحص 20 خطوة';render()
}
ui('trial').onclick=async()=>{
 if(trial){finishTest();return}
 if(active||trip)return;
 try{
  if(window.DeviceMotionEvent?.requestPermission&&await window.DeviceMotionEvent.requestPermission()!=='granted')throw Error()
 }catch{ui('trialResult').textContent='اسمح بإذن الحركة.';return}
 if(trip)return;
 trial={det:new Walk.Detector(),count:0};
 ui('trial').textContent='إيقاف الفحص';ui('trialResult').textContent='اثبت ثانيتين حتى تصل قراءات الحركة.';ui('start').disabled=true
};
function sample(e){
 if(trial&&!document.hidden){
  const a=e.accelerationIncludingGravity;
  if(!a||![a.x,a.y,a.z].every(Number.isFinite))return;
  const r=trial.det.push(performance.now(),Math.hypot(a.x,a.y,a.z));
  trial.count+=r.beats?.length||0;
  if(trial.det.ready){const msg='جاهز · امشِ 20 خطوة · العداد '+trial.count;if(ui('trialResult').textContent!==msg)ui('trialResult').textContent=msg}
  return
 }
 if(!active||document.hidden)return;
 const a=e.accelerationIncludingGravity,t=performance.now();
 if(!a||![a.x,a.y,a.z].every(Number.isFinite))return;
 if(motion&&t-motion>1000){if(trip.out||trip.backSteps)split('انقطع تدفق الحركة');det.reset();stamp=0;head=null;since=t;persist()}
 const rate=e.rotationRate?.alpha,dt=t-Math.max(motion,stamp);
 if(!Number.isFinite(rate)||Math.abs(rate)>500||dt>150||dt<0){if(dt!==0)gyroOK=false;}
 else if(gyroOK&&motion&&dt>0)gyroAngle+=(previousRate===null?rate:(rate+previousRate)/2)*dt/1000;
 previousRate=Number.isFinite(rate)?rate:null;
 motion=t;const result=det.push(t,Math.hypot(a.x,a.y,a.z),{...reading(t),t:Date.now()});
 if(result.beats?.length){for(const b of result.beats)step(b.meta);persist();render()}
}
function render(){
 const p=trip?.points||[[0,0,false]],last=p.at(-1),n=trip?trip.out+trip.backSteps:0,t=performance.now();
 ui('stride').disabled=!!trip;ui('start').textContent=active?'إيقاف وحفظ':trip?'استئناف مع توثيق الفجوة':'ابدأ من هنا';
 ui('start').disabled=!!trial||!!mapMode&&!trip&&!mapMode.ready();ui('calbox').hidden=!!trip;factor();ui('erase').disabled=active||!trip;ui('save').disabled=!trip;ui('back').disabled=!active||trip.back||trip.points.length<2||trip.broken||trip.discontinuous;
 ui('back').textContent=trip?.back?'العودة مفعّلة':'↶ العودة';
 ui('out').textContent=trip?.out||0;ui('in').textContent=trip?.backSteps||0;ui('meters').textContent=trip?(n*trip.len).toFixed(1)+' م':'—';
 const obs=reading(t),fresh=active&&!!obs;
 ui('state').textContent=error||(!trip?'حدّد البداية والاتجاه أو اختر الرسم النسبي أسفل الخريطة.':!active?(trip.reason||'السجل محفوظ. توقّف التتبّع بعد إغلاق الصفحة.')+' يمكنك الاستئناف مع حفظ الفجوة.':trip.broken?'انقطع الاتجاه. يستمر العد فقط، ولا يمكن تقدير العودة.':!motion||t-motion>1100?'بانتظار الحركة · تأكّد من إذن المستشعرات.':!fresh?'انتظر إشارة الاتجاه قبل المشي. ضع الهاتف أفقيًا.':!det.ready?'اثبت لحظة لتجهيز العدّاد.':trip.back?'تسجيل العودة · اتبع الأثر بحذر':'جاهز للمشي · وجّه الهاتف نحو سيرك');
 const distance=Math.hypot(...last.slice(0,2));
 ui('bearing').textContent=trip?.broken?'آخر أثر قبل الانقطاع':n?'البعد التقديري عن البداية '+distance.toFixed(1)+' م':'نقطة البداية · 0 م';
 ui('note').textContent='الرسم نسبي ولا يحدد موقعك الجغرافي';
 const parts=trip?.gaps||[],gaps=parts.length,missing=trip?.missing||0;
 ui('quality').textContent=trip?'مقدّرة مؤقتًا '+(trip.bridged||0)+' · بلا اتجاه '+missing+' · فجوات '+gaps:'لا توجد قراءة موقع مطلقة';
 ui('uncertainty').textContent=trip?(trip.unbounded?'الخطأ الكلي مجهول بعد انقطاع القياس':'مؤشر خطأ افتراضي تراكمي '+(trip.allowance||0).toFixed(1)+' م · غير معاير'):'';
 ui('segments').hidden=!gaps;
 ui('history').textContent=parts.map((part,i)=>'فجوة '+(i+1)+' · '+part.reason).join(' | ');
 if(trip?.discontinuous){
   ui('bearing').textContent='البداية محفوظة · التوجيه متوقف';
   ui('note').textContent='توجد فجوة مجهولة. يستمر الرسم من آخر نقطة افتراضيًا، والموضع غير موثوق.';
   if(active)ui('state').textContent=(trip.back?'عداد العودة':'عداد الذهاب')+' · '+trip.gap;
 }
 if(trip?.back&&active&&!trip.broken&&!trip.discontinuous){
  const cue=Retrace.next(p,trip,last,fresh?obs.h-first:null);
  if(cue){
   ui('bearing').textContent=({right:'→',left:'←',ahead:'↑',back:'↶',none:''})[cue.dir]+' '+cue.label;
   ui('note').textContent='عودة تقديرية إلى بداية '+(gaps?'المقطع فقط':'الأثر')+' · المتبقي '+cue.meters.toFixed(1)+' م';
  }
 }
 if(mapMode&&!mapMode.update(active?obs:null)){
   if(!trip)ui('note').textContent='حدّد موقعك يدويًا دون GPS';
   else if(!trip.back&&!trip.discontinuous)ui('note').textContent='تقدير بالخطوات من نقطة الانطلاق المختارة';
   return
 }
 const canvas=ui('plot'),w=canvas.clientWidth||320,h=310,c=canvas.getContext('2d');canvas.width=w*2;canvas.height=h*2;c.scale(2,2);c.fillStyle='#f4f2e9';c.fillRect(0,0,w,h);
 let l=-3,r=3,b=-3,u=3;for(const [x,y] of p){l=Math.min(l,x);r=Math.max(r,x);b=Math.min(b,y);u=Math.max(u,y)}
 const k=Math.min((w-52)/(r-l),(h-60)/(u-b)),xy=([x,y])=>[w/2+(x-(l+r)/2)*k,h/2-(y-(b+u)/2)*k];
 c.lineWidth=1;c.strokeStyle='#e2e2d6';let grid=10**Math.ceil(Math.log10(22/k));
 for(let x=Math.ceil(l/grid)*grid;x<=r;x+=grid){c.beginPath();c.moveTo(...xy([x,b]));c.lineTo(...xy([x,u]));c.stroke()}
 for(let y=Math.ceil(b/grid)*grid;y<=u;y+=grid){c.beginPath();c.moveTo(...xy([l,y]));c.lineTo(...xy([r,y]));c.stroke()}
 c.fillStyle='#485c58';c.font='12px system-ui';c.textAlign='center';c.fillText('كل مربع '+grid+' م',w/2,h-6);
 for(let i=1;i<p.length;i++){
  const pt=p[i],uncertain=pt[4]!=='sensor'||pt[5]||(parts.length&&parts[0].index<i);
  c.strokeStyle=pt[2]?'#00769a':'#b56814';c.lineWidth=pt[2]?3:5;
  c.setLineDash(uncertain?[2,3]:[]);c.beginPath();c.moveTo(...xy(p[i-1]));c.lineTo(...xy(pt));c.stroke()
 }
 c.setLineDash([]);for(const g of parts){if(!p[g.index])continue;c.beginPath();c.strokeStyle='#a32719';c.lineWidth=2;c.arc(...xy(p[g.index]),8,0,Math.PI*2);c.stroke()}
 c.setLineDash([]);const [ox,oy]=xy(p[0]);c.fillStyle='#103b39';c.beginPath();c.arc(ox,oy,7,0,Math.PI*2);c.fill();c.fillText('البداية',ox,oy-12);
 if(p.length>1){c.translate(...xy(last));c.fillStyle='#00769a';c.beginPath();if(fresh&&!trip.broken&&!trip.discontinuous&&first!==null){c.rotate((obs.h-first)*rad);c.moveTo(0,-13);c.lineTo(8,9);c.lineTo(0,5);c.lineTo(-8,9);c.closePath()}else c.arc(0,0,5,0,Math.PI*2);c.fill();c.strokeStyle='white';c.lineWidth=1.5;c.stroke()}
}
ui('start').onclick=async()=>{
 if(trial){ui('state').textContent='أوقف فحص الخطوات أولًا';return}
 if(active){stop('انتهى التسجيل وحُفظ الأثر.');return}
 if(!trip&&mapMode&&!mapMode.ready())return;
 const len=Number(ui('stride').value)/100;
 if(!(len>=.3&&len<=1.3)){error='أدخل طول الخطوة من 30 إلى 130 سم';render();return}
 error='';ui('start').disabled=true;
 try{
  const grants=await Promise.all([window.DeviceMotionEvent,window.DeviceOrientationEvent].map(v=>v?.requestPermission?v.requestPermission():'granted'));
  if(grants.some(g=>g!=='granted'))throw Error()
 }catch{error='اسمح بمستشعرات الحركة والاتجاه ثم أعد المحاولة.';render();return}
 if(document.hidden){render();return}
 if(trip){if(trip.out+trip.backSteps)split(trip.reason||'استئناف بعد انقطاع');trip.reason=''}else trip={version:'0.9.17',calibrated,anchor:mapMode?.anchor()||null,origin:[0,0],errorModel:{strideFraction:.15,degrees:[10,20,45],missingFactor:1.2},started:Date.now(),len,out:0,backSteps:0,back:false,points:[[0,0,false]],broken:false};
 active=true;det.reset();kind=trip.sensorFrame||null;head=null;first=trip.reference??null;stamp=motion=0;previousRate=null;gyroOK=false;tilted=false;since=performance.now();persist();render();
 try{const w=await navigator.wakeLock.request('screen');if(active)lock=w;else await w.release()}catch{}
};
ui('back').onclick=()=>{if(active&&!trip.broken&&!trip.discontinuous&&trip.points.length>1&&!trip.back){trip.back=true;trip.returnTime=Date.now();trip.cursor=trip.points.length-1;persist();render()}};
ui('erase').onclick=()=>{if(!active&&confirm('مسح هذا الأثر المحلي وبدء رحلة جديدة؟')){localStorage.removeItem(key);trip=null;mapMode?.reset();render()}};
ui('save').onclick=()=>{if(!trip)return;const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({units:'meters',frame:'first step forward, right positive x, estimated',trip})],{type:'application/json'}));a.download='hisban-local.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)};
window.addEventListener('deviceorientationabsolute',orientation);window.addEventListener('deviceorientation',orientation);window.addEventListener('devicemotion',sample);
document.addEventListener('visibilitychange',()=>{if(document.hidden)finishTest();if(document.hidden)stop('غابت الصفحة فتوقف التسجيل. تجنّب وصل فجوة مجهولة.')});
window.addEventListener('pagehide',()=>stop('توقف التسجيل عند مغادرة الصفحة.'));
window.addEventListener('resize',render);
setInterval(()=>{if(active){if(motion&&performance.now()-motion>1200&&(trip.out||trip.backSteps)){split('انقطع تدفق الحركة');motion=0;det.reset();persist()}render()}},750);render()

try{
 const old99=localStorage.getItem('hisban-relative-099');
 if(old99){ui('log99').hidden=false;ui('log99').onclick=()=>{
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({trip:JSON.parse(old99),units:'meters'})],{type:'application/json'}));a.download='hisban-local-099.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 }}
 const old=localStorage.getItem('hisban-relative-097');
 if(old){ui('oldLog').hidden=false;ui('oldLog').onclick=()=>{
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({trip:JSON.parse(old),units:'meters'})],{type:'application/json'}));a.download='hisban-local-previous.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 }}
}catch{}
