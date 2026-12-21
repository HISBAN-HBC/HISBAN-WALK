(function(root,make){
 if(typeof module==='object'&&module.exports)module.exports=make(require('./nav-math.js'));
 else root.WalkGuide=make(root.NavMath);
})(globalThis,function(M){
'use strict';
const paths=new WeakMap();
function side(a){
 const d=M.lon(a);
 return Math.abs(d)>=150?'back':Math.abs(d)<25?'ahead':d>0?'right':'left';
}
function project(p,a,b){
 const k=Math.cos(p.lat*Math.PI/180)*111320;
 const x=M.lon(a.lon-p.lon)*k,y=(a.lat-p.lat)*111320;
 const u=M.lon(b.lon-a.lon)*k,v=(b.lat-a.lat)*111320;
 const t=Math.max(0,Math.min(1,-(x*u+y*v)/(u*u+v*v||1)));
 return {t,d:Math.hypot(x+t*u,y+t*v)};
}
function route(path){
 if(paths.has(path))return paths.get(path);
 if(path.length<2||path.some(q=>q.gap))return null;
 const pts=path.slice().reverse(),n=pts.length;
 // Keep corners, remove small lateral fluctuations. Split long ranges first.
 const keep=new Set([0,n-1]),todo=[[0,n-1]];
 while(todo.length){
  let [a,b]=todo.pop(),best=4,idx=-1;
  if(b-a>512)idx=(a+b)>>1;
  else for(let j=a+1;j<b;j++){
    let d=project(pts[j],pts[a],pts[b]).d;
    if(d>best){best=d;idx=j}
  }
  if(idx>0){keep.add(idx);todo.push([a,idx],[idx,b])}
 }
 let segments=[],total=0,prev=pts[0];
 for(let i of [...keep].sort((a,b)=>a-b).slice(1)){
   const q=pts[i],r=M.inverse(prev,q);
   if(r.distance<.2)continue;
   segments.push({a:prev,b:q,start:total,len:r.distance,h:r.bearing});
   total+=r.distance;prev=q;
 }
 let turns=[];
 for(let i=1;i<segments.length;i++){
  let a=segments[i-1],b=segments[i],delta=M.lon(b.h-a.h);
  if(Math.min(a.len,b.len)>=7&&Math.abs(delta)>=32)turns.push({at:b.start,dir:side(delta),out:b.h});
 }
 let result={segments,total,turns,estimated:path.some(p=>p.src==='pdr')};paths.set(path,result);return result;
}
function guide(s,dest,h,choice){
 if(!s)return null;
 const back=s.mode==='back',target=back?s.origin:dest;
 if(!target)return null;
 const quiet=(label,note,meters=null,kind='')=>({dir:'none',label,note,meters,kind});
 if(s.status!=='active'||s.source==='lost')return quiet('التوجيه متوقف','الموقع الحالي غير معروف');
 const p=s.pos,r=M.inverse(p,target),err=Math.max(4,p.accuracy||0);
 const direct='المسافة المباشرة',near=Math.max(6,err);
 const labels={right:'يمينًا',left:'يسارًا',ahead:'أمامك',back:'خلفك'};
 let prefix=s.source==='pdr'?'تقديري · ':'';
 if(!back&&choice&&r.distance>near&&s.source==='gps'){
   const road=guide({...s,mode:'back',returnPath:choice.reverse,origin:choice.path.at(-1)},null,h,true);
   if(road&&!road.label.startsWith('قرب')&&!road.off&&road.label!=='بعيد عن المسار'&&road.label!=='المسار غير مكتمل'){
     road.note='طريق مقترح · '+road.note.replace('حسب مسار الذهاب المسجّل','تحقّق من المرور');
     road.kind='حتى نهاية الطريق';road.suggested=true;
     if(road.label==='مسار العودة')road.label='الطريق المقترح';
     return road
   }
   prefix+='خارج خط الاقتراح · ';
 }
 if(!back){
  if(r.distance<=near)return quiet('قرب الوجهة','تحقّق من موقعك',r.distance,direct);
  if(!Number.isFinite(h)||r.bearing==null||err>20)return quiet('اتجاه الوجهة','بانتظار اتجاه حركة واضح',r.distance,direct);
  let dir=side(r.bearing-h);
  return {dir,label:dir==='ahead'?'مباشرة نحو الوجهة':'الوجهة '+labels[dir],note:prefix+'اتجاه مباشر فقط، تحقّق من الطريق',meters:r.distance,kind:direct};
 }
 const path=route(s.returnPath||[]);
 if(!path||!path.segments.length)return quiet('المسار غير مكتمل','تعذّر حساب المنعطفات',r.distance,direct);
 if(err>20)return quiet('دقة الموقع ضعيفة','التوجيه متوقف',r.distance,direct);
 let matches=path.segments.map(seg=>{let z=project(p,seg.a,seg.b);return {seg,d:z.d,at:seg.start+seg.len*z.t}});
 let best=matches.reduce((a,b)=>a.d<=b.d?a:b);
 if(!choice&&!path.estimated&&s.source==='gps'){
   let offset=Infinity;
   for(let i=1;i<s.returnPath.length;i++)offset=Math.min(offset,project(p,s.returnPath[i-1],s.returnPath[i]).d);
   const level=[500,100,10].find(v=>offset>=v);
   if(level){
     const unsure=err>level/2;
     return {dir:'none',label:unsure?'انحراف محتمل':'خارج مسار العودة',note:unsure?'دقة الموقع محدودة · تحقّق من الخريطة':'راجع المسار قبل المتابعة',meters:Math.round(offset),kind:'البعد عن المسار',off:level,unsure}
   }
 }
 if(best.d>Math.max(8,err*1.4))return quiet('بعيد عن المسار','راجع الخريطة قبل المتابعة',r.distance,direct);
 if(matches.some(m=>m.d<=best.d+Math.max(3,err*.65)&&Math.abs(m.at-best.at)>Math.max(18,2*err)))return quiet('المسار متداخل','تعذّر تحديد المقطع الحالي',r.distance,direct);
 const meters=path.total-best.at,kind='المتبقي على المسار';
 if(path.estimated&&!prefix)prefix='مسار تقديري · ';
 if(meters<=near&&r.distance<=near)return quiet('قرب الانطلاق','تحقّق من موقعك',meters,kind);
 if(!Number.isFinite(h))return quiet('مسار العودة','بانتظار اتجاه حركة واضح',meters,kind);
 let turn=path.turns.find(q=>q.at>=best.at-2);
 if(turn&&turn.at-best.at<near&&M.ang(h,turn.out)<25)turn=path.turns.find(q=>q.at>turn.at);
 const delta=M.lon(best.seg.h-h);
 if(Math.abs(delta)>=135)return {dir:'back',label:'المسار خلفك',note:prefix+'تحقّق من اتجاه العودة',meters,kind};
 if(turn&&turn.at-best.at<=120&&Math.abs(delta)<48){
   const left=turn.at-best.at;
   return {turnAt:turn.at,turnMeters:left,turnNear:left<=near,dir:turn.dir,label:turn.dir==='back'?'منعطف عكسي':(left<=near?'انحرف ':'انعطف ')+labels[turn.dir],note:prefix+(left<=near?'بالقرب منك':'بعد نحو '+Math.round(left)+' م'),meters,kind};
 }
 let dir=side(delta);
 return {dir,label:dir==='ahead'?'تابع مباشرة':'انحرف '+labels[dir],note:prefix+'حسب مسار الذهاب المسجّل',meters,kind};
}
return {guide,side,route};
});
