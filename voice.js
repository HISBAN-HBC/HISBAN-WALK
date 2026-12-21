const voiceIndex={"on": [0.0, 1.7648526077097506], "lost": [1.8555555555555556, 3.898730158730159], "weak": [5.844988662131519, 1.938684807256236], "near": [7.87437641723356, 2.151473922902494], "home": [10.11655328798186, 2.6889795918367345], "estimate": [12.896235827664398, 1.5763718820861679], "remain": [14.563310657596372, 2.7466213151927437], "direct": [17.40063492063492, 2.6933333333333334], "wait": [20.18467120181406, 2.455374149659864], "after": [22.73074829931973, 0.9407256235827665], "close": [23.7621768707483, 1.1885260770975057], "turn_right": [25.04140589569161, 1.4052154195011337], "turn_left": [26.53732426303855, 1.4987301587301587], "turn_back": [28.126757369614513, 1.5434467120181405], "out_right": [29.760907029478457, 2.0138775510204083], "out_left": [31.865487528344673, 2.107437641723356], "out_ahead": [34.06362811791383, 1.5877097505668933], "out_back": [35.74204081632653, 1.5532879818594105], "back_right": [37.38603174603175, 1.8940136054421768], "back_left": [39.37074829931973, 1.9870748299319727], "back_ahead": [41.448526077097505, 1.4763265306122448], "back_back": [43.01555555555556, 1.4338321995464853], "5": [44.54009070294784, 1.248843537414966], "10": [45.87963718820862, 1.330748299319728], "15": [47.30108843537415, 1.7462131519274375], "20": [49.138004535147395, 1.2385034013605443], "25": [50.46721088435374, 1.9351473922902493], "30": [52.49306122448979, 1.3163718820861678], "40": [53.90013605442177, 1.296326530612245], "50": [55.28716553287982, 1.2180952380952381], "60": [56.59596371882086, 1.2726984126984127], "70": [57.95936507936508, 1.2638548752834466], "80": [59.31392290249433, 1.252063492063492], "90": [60.65668934240363, 1.1931972789115646], "100": [61.940589569161, 0.8556462585034014], "120": [62.8869387755102, 1.7620408163265306], "150": [64.73968253968253, 1.767845804988662], "200": [66.59823129251701, 0.9723809523809523], "250": [67.66131519274377, 1.957233560090703], "300": [69.70925170068027, 1.3370975056689343], "400": [71.13705215419502, 1.2773696145124716], "500": [72.50512471655328, 1.2695238095238095], "600": [73.8653514739229, 1.2076643990929705], "700": [75.16371882086167, 1.263310657596372], "800": [76.51773242630385, 1.256281179138322], "900": [77.86471655328798, 1.2327891156462585], "1000": [79.18820861678005, 1.5634920634920635], "1500": [80.8424036281179, 1.4419047619047618], "2000": [82.37501133786849, 1.07859410430839], "3000": [83.54430839002268, 1.8662131519274376], "4000": [85.50122448979592, 1.7299773242630385], "5000": [87.32190476190476, 1.6972789115646258], "6000": [89.1098866213152, 1.6824489795918367], "7000": [90.88303854875284, 1.8192290249433107], "8000": [92.79297052154195, 1.9383219954648525], "9000": [94.8219954648526, 1.6545124716553288], "10000": [96.56721088435374, 1.7486167800453514], "far": [98.4065306122449, 2.481950113378685]};
// Arabic voice clips generated offline with eSpeak NG. No network TTS.
(function(root){
'use strict';
const distances=Object.keys(voiceIndex).map(Number).filter(Number.isFinite);
function number(m){return m>10000?'far':String(distances.reduce((a,b)=>Math.abs(m-a)<=Math.abs(m-b)?a:b))}
function plan(c,s){
 if(!s||s.status!=='active')return null;
 if(s.source==='lost')return {key:'lost',clips:['lost'],urgent:true};
 if(!c)return null;
 if(c.off)return {key:'off'+c.off+(c.unsure?'weak':''),urgent:true,clips:['weak'],warning:true};
 const back=s.mode==='back'||c.suggested,approx=s.source==='pdr'||c.note.includes('تقديري');
 let clips=approx?['estimate']:[],key='',turn=Number.isFinite(c.turnMeters);
 if(c.dir==='none'){
  if(c.label.startsWith('قرب'))key=back?'home':'near';
  else if(c.note.includes('بانتظار'))return {key:'wait',clips:['wait'],silent:true};
  else key='weak';
  return {key,clips:clips.concat(key),urgent:true};
 }
 if(turn){
  key='turn'+c.turnAt+'-'+c.dir+'-'+(c.turnNear?'close':c.turnMeters<=25?'soon':c.turnMeters<=55?'mid':'far');
  clips.push('turn_'+c.dir);
  if(c.turnNear)clips.push('close');else clips.push('after',number(c.turnMeters));
 }else{
  key=(back?'back_':'out_')+c.dir;clips.push(key);
 }
 const speech=clips.slice();
 if(c.meters>=5&&(!turn||(!c.turnNear&&c.turnMeters>25)))speech.push(c.kind==='المسافة المباشرة'?'direct':'remain',number(c.meters));
 return {key:key+':'+s.source,clips:speech,short:clips,urgent:turn&&c.turnNear,meters:c.meters};
}
if(typeof module==='object'&&module.exports){module.exports={plan,number,voiceIndex};return}
const $=id=>document.getElementById(id),btn=$('voice');
let ctx,buffer,enabled=false,playing=[],token=0,latest=null,last='',candidate='',since=0,said=-Infinity,range=null,scope='',target=null;
let serial=0,protectedUntil=0,filter=null;
function nativeVoice(){
 try{return window.speechSynthesis?.getVoices().find(v=>v.localService&&/^ar([-_]|$)/i.test(v.lang))}catch{return null}
}
function cancel(){serial++;try{window.speechSynthesis?.cancel()}catch{}for(const node of playing)try{node.stop()}catch{}playing=[]}
function state(on){
 enabled=on;btn.setAttribute('aria-pressed',String(on));btn.textContent=on?'🔊 كتم الصوت':'🔇 تشغيل الصوت';
}
function reset(){cancel();last=candidate='';range=null;said=-Infinity}
function fail(){state(false);reset();$('audioError').hidden=false;$('audioError').textContent='تعذّر تشغيل الصوت. تحقق من مستوى صوت الوسائط وافتح التطبيق متصلًا مرة لتحميل الملف الصوتي.'}
function phrase(c,s,p){
 if(p.key==='lost')return 'فُقِدَ المَوقِع. توقّف التوجيه.';
 if(!c)return '';
 if(c.off)return (c.unsure?'انحراف محتمل. ':'تنبيه. خرجت عن مسار العودة. ')+'البُعد عن المسار نحو '+c.meters+' مترًا.';
 if(p.silent||c.dir==='none')return c.label+'. '+c.note;
 let words=(s.source==='pdr'||c.note.includes('تقديري')?'توجيه تقديري. ':'')+(c.suggested?'المسار المقترح. ':'');
 if(Number.isFinite(c.turnMeters)&&!c.turnNear)words+='بعد نحو '+Math.round(c.turnMeters)+' مترًا، ';
 words+=c.label+'. ';
 if(c.meters>=5&&!Number.isFinite(c.turnMeters))words+=c.kind+'، '+Math.round(c.meters)+' مترًا.';
 return words
}
function speak(text,clips){
 const v=nativeVoice();
 if(!v||!text||!window.SpeechSynthesisUtterance){play(clips);return}
 cancel();const id=serial;
 try{
  const u=new SpeechSynthesisUtterance(text);u.voice=v;u.lang=v.lang;u.rate=.88;u.volume=1;u.pitch=1;
  u.onerror=()=>{if(id===serial&&enabled)play(clips)};
  speechSynthesis.speak(u);
 }catch{play(clips)}
}
function play(clips){
 if(!enabled||!buffer||document.hidden)return;
 if(ctx.state!=='running'){fail();return}
 cancel();
 let at=ctx.currentTime+.03;
 try{for(let id of clips){
  let [offset,duration]=voiceIndex[id],node=ctx.createBufferSource();
  node.buffer=buffer;node.playbackRate.value=.94;node.connect(filter||ctx.destination);node.start(at,offset,duration);playing.push(node);at+=duration/.94+.17;
 }}catch{fail()}
}
function say(p,now){speak(p.words,p.clips);last=p.key;said=now;range=p.meters}
function update(c,s,d){
 const id=s?.origin?.t+'-'+s?.mode;
 if(scope!==id||target!==d){reset();scope=id;target=d}
 latest=plan(c,s);if(latest)latest.words=phrase(c,s,latest);
 if(!enabled||document.hidden)return;
 if(!latest){reset();return}
 const now=performance.now(),p=latest;
 if(now<protectedUntil&&p.key!=='lost'&&!p.warning)return;
 if(candidate!==p.key){candidate=p.key;since=now;if(p.silent||p.urgent)cancel()}
 if(p.silent)return;
 if(p.key===last){
  if(Number.isFinite(range)&&now-said>20000&&range-p.meters>=Math.max(25,Math.min(500,range*.2)))say(p,now);
  return;
 }
 if(p.urgent||(now-since>=650&&now-said>=3500))say(p,now);
}
async function enable(repeat){
 const id=++token;reset();$('audioError').hidden=true;
 try{
  if(!ctx)ctx=new (window.AudioContext||window.webkitAudioContext)();
  btn.disabled=true;await ctx.resume();
  if(!filter&&ctx.createDynamicsCompressor){
    filter=ctx.createDynamicsCompressor();filter.threshold.value=-20;filter.ratio.value=3;filter.attack.value=.005;
    const gain=ctx.createGain();gain.gain.value=1.25;filter.connect(gain);gain.connect(ctx.destination)
  }
  $('soundInfo').textContent=nativeVoice()?'الصوت العربي المحلي · '+nativeVoice().name:'التسجيل العربي المحفوظ · سرعة مخفّضة ووضوح محسّن';
  if(!buffer){const r=await fetch('./voice-ar.wav');if(!r.ok)throw Error();buffer=await ctx.decodeAudioData(await r.arrayBuffer())}
  if(token!==id)return;
  state(true);const now=performance.now();candidate=latest?.key||'';since=said=now;
  if(latest&&(repeat||!latest.silent))say(latest,now);else speak('تم تشغيل التوجيه الصوتي',['on']);
 }catch{if(token===id)fail()}finally{btn.disabled=false}
}
btn.onclick=()=>{if(enabled){++token;state(false);reset()}else enable(false)};
$('repeatVoice').onclick=()=>{if(!enabled||ctx.state!=='running')enable(true);else if(latest)say(latest,performance.now());else speak('تم تشغيل التوجيه الصوتي',['on'])};
document.addEventListener('visibilitychange',()=>{if(document.hidden)reset()});
root.WalkVoice={update,alertLow(text){
 if(!enabled||document.hidden)return;
 protectedUntil=performance.now()+5500;
 if(nativeVoice())speak('تنبيه. '+text.replace('%',' بالمئة'),['weak']);
 else if(ctx?.state==='running'){
   for(let i=0;i<3;i++){const tone=ctx.createOscillator(),gain=ctx.createGain();tone.frequency.value=710;gain.gain.value=.12;tone.connect(gain);gain.connect(ctx.destination);tone.start(ctx.currentTime+i*.35);tone.stop(ctx.currentTime+i*.35+.18)}
 }
}};
})(globalThis);
