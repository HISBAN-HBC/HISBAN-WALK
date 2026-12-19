/* An independent shadow estimate: initial anchor & calibrated stride only.
   Subsequent phone positions are kept in a comparison log, NEVER applied
   to the shadow estimate. GPS accuracy is provider-reported; comparison
   is not a certified absolute position error. */
(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory(require("./nav-math.js"),require("./desert-core.js"));else root.WalkValidation=factory(root.NavMath,root.Desert)})(globalThis,function(M,D){
"use strict";
function create(s,now,sensors){
 const r=D.readiness(s,now,sensors);if(!r.ok)return null;
 const e=D.newTrip({...s.lastFix},null);e.cal={...s.cal};e.steps=s.steps.filter(q=>q.t>e.lastFix.t).map(q=>({...q}));e.lastBad=s.lastBad;
 const v={version:1,started:now,updated:now,active:true,estimate:e,comparisons:[],reason:"",ended:null};
 D.refresh(e,now,sensors,true);return e.source==="pdr"?v:null;
}
function step(v,t,h){if(v?.active)D.addStep(v.estimate,t,h)}
function stop(v,now,reason){if(!v?.active)return;v.active=false;v.ended=now;v.reason=reason||"انتهت المقارنة."}
function tick(v,now,sensors){if(!v?.active)return;v.updated=now;D.refresh(v.estimate,now,sensors,true);if(v.estimate.source==="lost"||v.estimate.status!=="active")stop(v,now,v.estimate.reason)}
function interrupt(v,now){if(v?.active){D.interrupted(v.estimate,now);stop(v,now,"انقطعت عينات المستشعرات؛ أُوقفت المقارنة.")}}
function observe(v,f,now){
 if(!v?.active||!D.validFix(f,now)||f.accuracy>20||f.t<v.started+2500||now-f.t>2000||f.t>now||v.comparisons.length>=200)return;
 const e=v.estimate;if(e.source!=="pdr"||f.t<e.lastFix.t||v.comparisons.at(-1)?.t>=f.t)return;
 const steps=e.steps.filter(q=>q.t>e.lastFix.t&&q.t<=f.t);
 if(steps.length<3)return;
 let pos=e.lastFix;for(let q of steps)pos=M.forward(pos,M.wrap(q.h+e.cal.offset),e.cal.length);
 const d=M.inverse(pos,f).distance;
 v.comparisons.push({t:f.t,deltaM:d,referenceAccuracyM:f.accuracy,estimatedDistanceM:steps.length*e.cal.length,estimated:{...pos},reference:{lat:f.lat,lon:f.lon}});
}
function result(v){
 if(!v)return null;
 const ds=v.comparisons.map(q=>q.deltaM),n=ds.length;
 return {active:v.active,durationSec:Math.max(0,Math.round(((v.ended??v.updated)-v.started)/1000)),distanceM:v.estimate.estimated,samples:n,lastDifferenceM:n?ds.at(-1):null,maxDifferenceM:n?Math.max(...ds):null,meanDifferenceM:n?ds.reduce((a,b)=>a+b,0)/n:null,lastReferenceAccuracyM:n?v.comparisons.at(-1).referenceAccuracyM:null,reason:v.reason||""};
}
return {create,step,tick,interrupt,observe,stop,result};
});
