(function(root){
'use strict';
const M=root.NavMath,W=root.WalkMap;
let options=[],selected=0,signature='',message='',revision=0;
const distance=(a,b)=>M.inverse(a,b).distance;
function find(lines,a,b){
 const nodes=new Map(),lat0=a.lat,k=Math.cos(lat0*Math.PI/180)*111320;
 const x0=a.lon*1e5,y0=a.lat*1e5,x1=b.lon*1e5,y1=b.lat*1e5;
 const margin=850,west=Math.min(x0,x1)-margin/k*1e5,east=Math.max(x0,x1)+margin/k*1e5,south=Math.min(y0,y1)-margin/1.1132,north=Math.max(y0,y1)+margin/1.1132;
 for(const r of lines){
  if(![1,2,3,4].includes(r[0]))continue;
  let prev;
  for(let i=1;i<r.length;i+=2){
   const x=r[i],y=r[i+1];
   if(x<west||x>east||y<south||y>north){prev=null;continue}
   let id=x+','+y,v=nodes.get(id);
   if(!v){v={id,lat:y/1e5,lon:x/1e5,edges:new Map};nodes.set(id,v)}
   if(prev&&prev!==v){let len=Math.hypot((v.lat-prev.lat)*111320,(v.lon-prev.lon)*k);v.edges.set(prev,len);prev.edges.set(v,len)}
   prev=v
  }
 }
 function nearest(p){
  let best=75,point=null;
  for(let v of nodes.values()){
   if(!v.edges.size)continue;
   let d=Math.hypot((v.lat-p.lat)*111320,(v.lon-p.lon)*k);
   if(d<best){best=d;point=v}
  }return point
 }
 const start=nearest(a),end=nearest(b);
 if(!start||!end||start===end)return [];
 function search(penalty){
  let q=[],cost=new Map([[start,0]]),parent=new Map();
  function push(v,d){
   let i=q.length;q.push(null);
   while(i){let j=(i-1)>>1;if(q[j].d<=d)break;q[i]=q[j];i=j}
   q[i]={v,d}
  }
  push(start,0);
  while(q.length){
   const {v,d}=q[0],tail=q.pop();
   if(q.length){let i=0;while(i*2+1<q.length){let j=i*2+1;if(j+1<q.length&&q[j+1].d<q[j].d)j++;if(tail.d<=q[j].d)break;q[i]=q[j];i=j}q[i]=tail}
   if(d!==cost.get(v))continue;
   if(v===end)break;
   for(const [u,len] of v.edges){
    const n=d+len*(penalty?.get(v)===u?3:1);
    if(n<(cost.get(u)??Infinity)){cost.set(u,n);parent.set(u,v);push(u,n)}
   }
  }
  if(!parent.has(end))return null;
  let path=[],edges=new Map(),length=0,shared=0;
  for(let v=end;v;v=parent.get(v)){
   path.push({lat:v.lat,lon:v.lon});let prev=parent.get(v);
   if(prev){let len=v.edges.get(prev);length+=len;edges.set(prev,v);if(penalty?.get(prev)===v)shared+=len}
  }
  path.reverse();return {path,edges,length,shared}
 }
 const first=search();if(!first)return [];
 const second=search(first.edges),list=[first];
 if(second&&second.shared<.85*first.length&&second.length<1.8*first.length)list.push(second);
 return list.map(({path,length})=>({path,length,from:distance(a,start),to:distance(b,end),reverse:path.slice().reverse()}))
}
function paint(view){
 if(!options.length||view.z<10)return;
 let c=view.ctx;c.save();c.lineJoin='round';c.lineCap='round';
 for(let index of [1-selected,selected]){
  const p=options[index]?.path;if(!p)continue;
  c.beginPath();p.forEach((v,i)=>c[i?'lineTo':'moveTo'](...view.screen(v.lat,v.lon)));
  c.strokeStyle=index===selected?'#5645ac':'#948eac';c.lineWidth=index===selected?5:3;c.setLineDash(index===selected?[]:[5,6]);c.stroke()
 }c.restore()
}
function refresh(s,d,view,render,force=false){
 const box=document.getElementById('suggest'),info=document.getElementById('suggestText'),switcher=document.getElementById('alternate');
 const a=s?.origin,active=a&&d&&view&&!s.ride&&s.mode==='out';
 const sig=active?[a.t,a.lat,a.lon,d.lat,d.lon].join('/'):'';
 box.hidden=!active;
 if(force||signature!==sig){
  signature=sig;options=[];selected=0;message='';let rev=++revision;view?.schedule?.();
  if(!active)return null;
  if(distance(a,d)>5000)message='الاقتراح المحلي متاح حتى 5 كم · الاتجاه مباشر';
  else{
   message='جارٍ فحص الطرق القريبة…';
   (async()=>{
    let lines=[];
    for(let [x,y] of W.viewCells({west:Math.min(a.lon,d.lon)-.012,east:Math.max(a.lon,d.lon)+.012,south:Math.min(a.lat,d.lat)-.01,north:Math.max(a.lat,d.lat)+.01})){
     let pack=await view.pack.load(W.packKey(x,y),true);
     if(rev!==revision)return;
     lines.push(...(pack?.[W.cellKey(x,y)]||[]))
    }
    options=find(lines,a,d);message='لم نجد طريقًا متصلًا قريبًا · الاتجاه مباشر'
   })().catch(()=>{if(rev===revision)message='تعذّر فتح طرق المنطقة · احفظ الخريطة ثم أعد المحاولة'}).finally(()=>{if(rev===revision){view.schedule();render()}})
  }
 }
 if(!active)return null;
 let o=options[selected];switcher.hidden=options.length<2;
 const fmt=m=>m<1000?Math.round(m)+' م':(m/1000).toFixed(2)+' كم';
 info.textContent=o?(selected?'البديل':'الأقصر المتاح')+' · '+fmt(o.length)+' على الطريق البنفسجي · فاصل البداية '+fmt(o.from)+' والنهاية '+fmt(o.to)+' · تحقّق من إمكانية المرور':message;
 if(options.length>1){switcher.textContent=(selected?'الأقصر':'البديل')+' · '+fmt(options[1-selected].length);switcher.onclick=()=>{selected=1-selected;view.schedule();render()}}
 let retry=document.getElementById('routeRetry');retry.hidden=!!o||message.startsWith('جار')||distance(a,d)>5000;
 retry.onclick=()=>refresh(s,d,view,render,true);
 return o
}
root.LocalPaths={refresh,paint,find}
})(globalThis);
