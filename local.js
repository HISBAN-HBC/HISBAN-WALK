'use strict';
const ui=id=>document.getElementById(id),key='hisban-relative-097',det=new Walk.Detector(),rad=Math.PI/180;
let trip=null,active=false,kind=null,head=null,stamp=0,motion=0,first=null,lock=null,error='',since=0;
try{trip=JSON.parse(localStorage.getItem(key));if(trip)ui('stride').value=Math.round(trip.len*100)}catch{}
function persist(){try{localStorage.setItem(key,JSON.stringify(trip));ui('warning').textContent=''}catch{ui('warning').textContent='تعذّر الحفظ. نزّل السجل قبل الخروج.'}}
function stop(reason){
 if(!active)return;
 active=false;trip.reason=reason;persist();lock?.release().catch(()=>{});lock=null;render()
}
function orientation(e){
 if(!active||document.hidden)return;
 const type=e.absolute||Number.isFinite(e.webkitCompassHeading)?'abs':'rel';
 if(kind&&kind!==type)return;
 const h=Number.isFinite(e.webkitCompassHeading)?e.webkitCompassHeading: Number.isFinite(e.alpha)?360-e.alpha:null;
 if(h===null||!Number.isFinite(e.beta)||!Number.isFinite(e.gamma)||Math.abs(e.beta)>30||Math.abs(e.gamma)>30){head=null;return}
 if(!kind&&type==='rel'&&performance.now()-since<800)return;
 kind=type;stamp=performance.now();head=h;
}
function step(angle){
 const leg=trip.back?'backSteps':'out';trip[leg]++;
 if(!Number.isFinite(angle)||trip.broken){trip.broken=true;return}
 if(first===null)first=angle;
 const r=(angle-first)*rad,prev=trip.points.at(-1);
 trip.points.push([prev[0]+Math.sin(r)*trip.len,prev[1]+Math.cos(r)*trip.len,trip.back])
}
function sample(e){
 if(!active||document.hidden)return;
 const a=e.accelerationIncludingGravity,t=performance.now();
 if(!a||![a.x,a.y,a.z].every(Number.isFinite))return;
 if(motion&&t-motion>1000&&trip.out){stop('انقطعت قراءات الحركة. حُفظ آخر أثر.');return}
 motion=t;const result=det.push(t,Math.hypot(a.x,a.y,a.z),t-stamp<=1200?head:null);
 if(result.beats?.length){for(const b of result.beats)step(b.meta);persist();render()}
}
function render(){
 const p=trip?.points||[[0,0,false]],last=p.at(-1),n=trip?trip.out+trip.backSteps:0,t=performance.now();
 ui('stride').disabled=!!trip;ui('start').textContent=active?'إنهاء وحفظ':trip?'سجل محفوظ':'ابدأ من هنا';
 ui('start').disabled=!!trip&&!active;ui('erase').disabled=active||!trip;ui('save').disabled=!trip;ui('back').disabled=!active||trip.back||!trip.out||trip.broken;
 ui('back').textContent=trip?.back?'العودة مفعّلة':'↶ العودة';
 ui('out').textContent=trip?.out||0;ui('in').textContent=trip?.backSteps||0;ui('meters').textContent=trip?(n*trip.len).toFixed(1)+' م':'—';
 const fresh=active&&head!==null&&t-stamp<=1200;
 ui('state').textContent=error||(!trip?'اضغط ابدأ من هنا وثبّت الهاتف ثانيتين.':!active?(trip.reason||'السجل محفوظ. توقّف التتبّع بعد إغلاق الصفحة.')+' لبدء مقطع جديد افتح سجل الرحلة أدناه.':trip.broken?'انقطع الاتجاه. يستمر العد فقط، ولا يمكن تقدير العودة.':!motion||t-motion>1100?'بانتظار الحركة · تأكّد من إذن المستشعرات.':!fresh?'انتظر إشارة الاتجاه قبل المشي. ضع الهاتف أفقيًا.':!det.ready?'اثبت لحظة لتجهيز العدّاد.':trip.back?'تسجيل العودة · اتبع الأثر بحذر':'جاهز للمشي · البداية عند الصفر المحلي');
 const distance=Math.hypot(...last.slice(0,2));
 ui('bearing').textContent=trip?.broken?'آخر أثر قبل الانقطاع':n?'البعد التقديري عن البداية '+distance.toFixed(1)+' م':'نقطة البداية · 0 م';
 ui('note').textContent='الرسم نسبي ولا يحدد موقعك الجغرافي';
 let delta=null;
 if(trip?.back&&fresh&&!trip.broken&&first!==null){
  delta=Math.atan2(-last[0],-last[1])/rad-(head-first);delta=((delta%360)+540)%360-180;
  ui('note').textContent=distance<3?'قرب الصفر التقديري · تحقّق من المكان':('اتجاه البداية المباشر · '+(Math.abs(delta)>150?'خلفك':Math.abs(delta)<25?'أمامك':delta>0?'يمينك':'يسارك'))
 }
 const canvas=ui('plot'),w=canvas.clientWidth||320,h=310,c=canvas.getContext('2d');canvas.width=w*2;canvas.height=h*2;c.scale(2,2);c.fillStyle='#f4f2e9';c.fillRect(0,0,w,h);
 let l=-3,r=3,b=-3,u=3;for(const [x,y] of p){l=Math.min(l,x);r=Math.max(r,x);b=Math.min(b,y);u=Math.max(u,y)}
 const k=Math.min((w-52)/(r-l),(h-60)/(u-b)),xy=([x,y])=>[w/2+(x-(l+r)/2)*k,h/2-(y-(b+u)/2)*k];
 c.lineWidth=1;c.strokeStyle='#e2e2d6';let grid=10**Math.ceil(Math.log10(22/k));
 for(let x=Math.ceil(l/grid)*grid;x<=r;x+=grid){c.beginPath();c.moveTo(...xy([x,b]));c.lineTo(...xy([x,u]));c.stroke()}
 for(let y=Math.ceil(b/grid)*grid;y<=u;y+=grid){c.beginPath();c.moveTo(...xy([l,y]));c.lineTo(...xy([r,y]));c.stroke()}
 c.fillStyle='#485c58';c.font='12px system-ui';c.textAlign='center';c.fillText('كل مربع '+grid+' م',w/2,h-6);
 for(let back of [false,true]){
  c.beginPath();c.strokeStyle=back?'#00769a':'#b56814';c.lineWidth=back?3:5;c.setLineDash(back?[7,4]:[]);
  for(let i=1;i<p.length;i++)if(p[i][2]===back){c.moveTo(...xy(p[i-1]));c.lineTo(...xy(p[i]))}c.stroke()
 }
 c.setLineDash([]);const [ox,oy]=xy(p[0]);c.fillStyle='#103b39';c.beginPath();c.arc(ox,oy,7,0,Math.PI*2);c.fill();c.fillText('البداية',ox,oy-12);
 if(n){c.translate(...xy(last));c.fillStyle='#00769a';c.beginPath();if(fresh&&!trip.broken&&first!==null){c.rotate((head-first)*rad);c.moveTo(0,-13);c.lineTo(8,9);c.lineTo(0,5);c.lineTo(-8,9);c.closePath()}else c.arc(0,0,5,0,Math.PI*2);c.fill();c.strokeStyle='white';c.lineWidth=1.5;c.stroke()}
}
ui('start').onclick=async()=>{
 if(active){stop('انتهى التسجيل وحُفظ الأثر.');return}
 if(trip)return;
 const len=Number(ui('stride').value)/100;
 if(!(len>=.3&&len<=1.3)){error='أدخل طول الخطوة من 30 إلى 130 سم';render();return}
 error='';ui('start').disabled=true;
 try{
  const grants=await Promise.all([window.DeviceMotionEvent,window.DeviceOrientationEvent].map(v=>v?.requestPermission?v.requestPermission():'granted'));
  if(grants.some(g=>g!=='granted'))throw Error()
 }catch{error='اسمح بمستشعرات الحركة والاتجاه ثم أعد المحاولة.';render();return}
 if(document.hidden){render();return}
 trip={started:Date.now(),len,out:0,backSteps:0,back:false,points:[[0,0,false]],broken:false};
 active=true;det.reset();kind=head=first=null;stamp=motion=0;since=performance.now();persist();render();
 try{const w=await navigator.wakeLock.request('screen');if(active)lock=w;else await w.release()}catch{}
};
ui('back').onclick=()=>{if(active&&!trip.broken&&trip.out&&!trip.back){trip.back=true;persist();render()}};
ui('erase').onclick=()=>{if(!active&&confirm('مسح هذا الأثر المحلي وبدء رحلة جديدة؟')){localStorage.removeItem(key);trip=null;render()}};
ui('save').onclick=()=>{if(!trip)return;const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({units:'meters',frame:'first step forward, right positive x, estimated',trip})],{type:'application/json'}));a.download='hisban-local.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)};
window.addEventListener('deviceorientationabsolute',orientation);window.addEventListener('deviceorientation',orientation);window.addEventListener('devicemotion',sample);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop('غابت الصفحة فتوقف التسجيل. تجنّب وصل فجوة مجهولة.')});
window.addEventListener('pagehide',()=>stop('توقف التسجيل عند مغادرة الصفحة.'));
window.addEventListener('resize',render);
setInterval(()=>{if(active)render()},750);render()
