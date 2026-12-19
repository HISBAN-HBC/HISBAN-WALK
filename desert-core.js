(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory(require("./nav-math.js"));else root.Desert=factory(root.NavMath)})(globalThis,function(M){
"use strict";
const MAX_FIX=30, MAX_AGE=8000, MAX_PDR=100, MAX_PDR_TIME=90000, MAX_BUDGET=35, MAX_TRACE=16000;
const finite=Number.isFinite, distance=(a,b)=>M.inverse(a,b).distance;
const point=(p,src="gps",gap=false)=>({...M.coord(p),t:p.t,accuracy:p.accuracy,src,gap});
function meanAngle(a){let x=0,y=0;for(let h of a){x+=Math.cos(h*Math.PI/180);y+=Math.sin(h*Math.PI/180)}return M.wrap(Math.atan2(y,x)*180/Math.PI)}
function newTrip(f,dest=null){let p=point(f);return {version:3,origin:p,pos:p,lastFix:p,dest,source:"gps",status:"active",mode:"out",measurements:[],returnPath:[],cal:null,legs:[],calPoints:[p],steps:[],lastBad:f.t,anchorBad:false,estimated:0,budget:p.accuracy,pendingGap:false,reason:""}}
function validFix(f,now){try{M.coord(f);return finite(f.accuracy)&&f.accuracy>=0&&f.accuracy<=MAX_FIX&&finite(f.t)&&f.t<=now+1000&&now-f.t<=5000}catch{return false}}
function append(s,p,force=false){let last=s.measurements.at(-1)||s.origin;if(!force&&!p.gap&&distance(last,p)<Math.max(3,Math.min(12,((last.accuracy||0)+(p.accuracy||0))/4)))return;
 if(s.measurements.length>=MAX_TRACE){s.status="paused";s.source="lost";s.reason="امتلأ سجل الرحلة؛ توقف التسجيل.";s.pendingGap=true;return}
 s.measurements.push(p);
}
function addStep(s,t,h){if(s.status!=="active"||!finite(t)||!finite(h))return;if(s.steps.length&&s.steps.at(-1).t>=t)return;s.steps.push({t,h:M.wrap(h)});while(s.steps.length>2400||s.steps.length&&t-s.steps[0].t>240000)s.steps.shift()}
function interrupted(s,t){if(!s)return;s.lastBad=t;s.calPoints=[];s.legs=[];s.cal=null;s.anchorBad=true;if(s.source==="pdr"){s.source="lost";s.pendingGap=true;s.reason="انقطعت قياسات الحركة؛ آخر موضع فقط."}}
function calibrate(s,p){
 if(p.accuracy>8||s.anchorBad){s.calPoints=[];return}
 let a=s.calPoints[0];if(!a||a.t<s.lastBad||p.t-a.t>120000){s.calPoints=[p];return}
 let r=M.inverse(a,p);if(r.distance<45)return void s.calPoints.push(p);
 let st=s.steps.filter(q=>q.t>a.t&&q.t<=p.t);
 // Two independently oriented, straight, GPS-observed walks with a flat phone.
 let length=r.distance/st.length,h=st.length?meanAngle(st.map(q=>q.h)):null;
 let straight=s.calPoints.every(q=>{let z=M.inverse(a,q);return z.distance<5||Math.abs(z.distance*Math.sin(M.lon(z.bearing-r.bearing)*Math.PI/180))<=8});
 if(r.distance<=100&&st.length>=35&&length>=.35&&length<=1.2&&straight&&st.every(q=>M.ang(q.h,h)<18)){
  let leg={bearing:r.bearing,raw:h,length,offset:M.lon(r.bearing-h)};
  let match=s.legs.find(q=>M.ang(q.bearing,leg.bearing)>=45&&M.ang(q.offset,leg.offset)<=12&&Math.abs(q.length-leg.length)/Math.min(q.length,leg.length)<=.15);
  if(match)s.cal={length:(match.length+leg.length)/2,offset:M.lon(meanAngle([match.offset,leg.offset]))};
  s.legs.push(leg);s.legs=s.legs.slice(-6);
 }
 s.calPoints=[p];
}
function accept(s,f,now){
 if(!validFix(f,now)||s.status!=="active"||f.t<=s.lastFix.t)return false;
 let p=point(f),dt=(p.t-s.lastFix.t)/1000;
 if(dt<=60&&distance(s.lastFix,p)>4*dt+s.lastFix.accuracy+p.accuracy+10)return false;
 let gap=s.pendingGap||s.source==="lost"||((p.t-s.lastFix.t)>MAX_AGE&&s.source!=="pdr");
 // Never draw a GPS segment over an unobserved gap.
 if(gap){p.gap=true;s.calPoints=[];s.legs=[];s.cal=null}
 s.anchorBad=false;calibrate(s,p);s.lastFix=p;s.pos=p;s.source="gps";s.estimated=0;s.budget=p.accuracy;s.reason="";s.pendingGap=false;append(s,p,gap);return true;
}
function refresh(s,now,sensors){
 if(!s||s.status!=="active"||now-s.lastFix.t<=MAX_AGE)return;
 const lose=reason=>{s.source="lost";s.pendingGap=true;s.reason=reason};
 if(s.source==="lost")return;
 let anchor=s.lastFix, st=s.steps.filter(q=>q.t>anchor.t&&q.t<=now);
 if(!s.cal||s.anchorBad||s.lastBad>anchor.t||!sensors||!sensors.ready||now-sensors.motion>1000||now-sensors.heading>1200||now-anchor.t>MAX_PDR_TIME||now-anchor.t<0){lose("لا توجد قياسات كافية لتحديث الموقع دون GPS.");return}
 let travelled=st.length*s.cal.length,budget=anchor.accuracy+travelled*.55;
 if(travelled>MAX_PDR||budget>MAX_BUDGET){lose("بلغ التقدير حد التجربة؛ لا يوجد موقع حالي موثوق.");return}
 let pos=anchor;for(let q of st)pos=M.forward(pos,M.wrap(q.h+s.cal.offset),s.cal.length);
 s.source="pdr";s.estimated=travelled;s.budget=budget;s.reason="تقدير قصير من الخطوات والاتجاه؛ قد ينحرف.";
 // Force the timestamp and provenance at the GPS -> estimate transition.
 s.pos=point({...pos,t:now,accuracy:budget},"pdr");append(s,s.pos);
}
function startReturn(s){
 if(!s)return false;
 if(s.mode==="back")return true;
 let trace=[s.origin,...s.measurements];let last=trace.at(-1);
 if(s.source!=="lost"&&distance(last,s.pos)>1)trace.push({...s.pos});
 s.returnPath=trace.slice();s.mode="back";return true;
}
function restore(s){
 if(!s||s.version!==3||!s.origin||!Array.isArray(s.measurements))return null;
 s.source="lost";s.pendingGap=true;s.status="paused";s.cal=null;s.legs=[];s.steps=[];s.calPoints=[];s.reason="انقطعت الجلسة؛ المسار محفوظ لكن الموقع الحالي غير معروف.";return s;
}
return {MAX_FIX,MAX_AGE,MAX_PDR,MAX_BUDGET,newTrip,validFix,accept,addStep,interrupted,refresh,startReturn,restore};
});
