'use strict';
const $=id=>document.getElementById(id), clamp=(v,min=0,max=100)=>Math.min(max,Math.max(min,v)), key='prens-bal-kiz-v1';
const fresh=()=>({created:Date.now(),updated:Date.now(), fish:[{h:85,m:92},{h:85,m:94}],quality:96,oxygen:94,temp:20,filter:true,air:true,light:true,theme:'emerald',love:0,care:0,logs:[],notes:[],lastFeed:0,test:null});
let state=fresh();try{const saved=JSON.parse(localStorage.getItem(key));if(saved&&Array.isArray(saved.fish)&&saved.fish.length===2){state={...fresh(),...saved};}}catch{}
const themes={emerald:'Zümrüt bahçesi',rose:'Pembe rüya',moon:'Ay ışığı',sunset:'Altın saat'};
if(!themes[state.theme])state.theme='emerald';
const aquarium=$('aquarium'), reduceMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
// Graphics are local to each phone. All tank actions and choreography still use the shared clock.
const graphicsProfiles={
 full:{fps:60,bodyFps:20,waterFps:26,scale:1.25,maxPixels:560000,trailStep:72,trailMax:210,segments:6,glow:true,bursts:5,hearts:13,sparks:14},
 balanced:{fps:30,bodyFps:15,waterFps:15,scale:.9,maxPixels:260000,trailStep:115,trailMax:132,segments:4,glow:false,bursts:3,hearts:8,sparks:6},
 lite:{fps:24,bodyFps:12,waterFps:12,scale:.65,maxPixels:150000,trailStep:165,trailMax:95,segments:3,glow:false,bursts:2,hearts:5,sparks:3},
 minimal:{fps:18,bodyFps:9,waterFps:9,scale:.55,maxPixels:105000,trailStep:230,trailMax:68,segments:2,glow:false,bursts:2,hearts:3,sparks:1}
};
const graphicsOrder=['full','balanced','lite','minimal'], graphicsLabels={full:'Yüksek',balanced:'Dengeli',lite:'Akıcı',minimal:'Hafif'};
const detectedGraphics=()=>{const cores=navigator.hardwareConcurrency||4,mem=navigator.deviceMemory||4;
 if(reduceMotion||navigator.connection?.saveData||mem<=2||cores<=4)return 'lite';
 return mem<=4||matchMedia('(pointer: coarse)').matches?'balanced':'full';
};
let graphicsPreference='auto';try{const v=localStorage.getItem('aquarium-graphics-v1');if(['auto','lite','full'].includes(v))graphicsPreference=v}catch{}
let autoGraphics=detectedGraphics(),graphicsTier=graphicsPreference==='auto'?autoGraphics:graphicsPreference,graphics=graphicsProfiles[graphicsTier];
let rafId=0,stageInView=true,stageRunning=false,nextFrameAt=0,rafPrevious=0,perfWindowStart=0,perfSamples=0,perfSlow=0,perfDrawCount=0,perfWork=0,perfFloorAt=0;
document.body.dataset.graphics=graphicsTier;aquarium.dataset.graphics=graphicsTier;aquarium.dataset.stageRunning='false';
function updateGraphicsLabel(){
 const select=$('graphicsMode'),status=$('graphicsModeStatus');
 if(select&&select.value!==graphicsPreference)select.value=graphicsPreference;
 if(status)status.textContent=graphicsPreference==='auto'?'Otomatik · '+graphicsLabels[graphicsTier]:graphicsLabels[graphicsTier]+' görünüm';
}
function setGraphicsTier(tier){
 if(!graphicsProfiles[tier])return;
 const changed=graphicsTier!==tier;graphicsTier=tier;graphics=graphicsProfiles[tier];
 document.body.dataset.graphics=tier;aquarium.dataset.graphics=tier;updateGraphicsLabel();
 if(changed){nextFrameAt=0;resizeStage();lastWaterDraw=0;lastTrailAt=0;perfWindowStart=0;perfFloorAt=performance.now();}
}
function graphicsChoice(value){
 if(!['auto','lite','full'].includes(value))return;
 graphicsPreference=value;
 try{localStorage.setItem('aquarium-graphics-v1',value)}catch{}
 if(value==='auto')autoGraphics=detectedGraphics();
 setGraphicsTier(value==='auto'?autoGraphics:value);
}
// Only degrade after sustained missed frames; no oscillation or graphics changes to shared state.
function frameTelemetry(t,gap,work,didDraw){
 if(!perfWindowStart){perfWindowStart=t;perfSamples=perfSlow=perfDrawCount=perfWork=0}
 if(gap>0&&gap<1000){perfSamples++;if(gap>(graphicsTier==='full'?29:45))perfSlow++;}
 if(didDraw){perfDrawCount++;perfWork+=work;}
 const span=t-perfWindowStart;if(span<3200)return;
 const observed=perfDrawCount*1000/Math.max(1,span);aquarium.dataset.renderFps=String(Math.round(observed));
 if(graphicsPreference==='auto'&&t-perfFloorAt>4000&&perfSamples>=25&&perfDrawCount>=10){
  const slowRate=perfSlow/perfSamples,averageWork=perfWork/perfDrawCount;
  if(slowRate>.24||averageWork>1000/graphics.fps*.62||observed<graphics.fps*.65){
   const index=graphicsOrder.indexOf(graphicsTier);if(index<graphicsOrder.length-1){autoGraphics=graphicsOrder[index+1];setGraphicsTier(autoGraphics)}
  }
 }
 perfWindowStart=t;perfSamples=perfSlow=perfDrawCount=perfWork=0;
}
function pollDelay(){return $('home').classList.contains('active')?(stageInView?livePollMs:1800):2500;}

function persist(){try{localStorage.setItem(key,JSON.stringify(state));}catch{}}
let toastTimer;function toast(t){$('toast').textContent=t;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2800)}
// The server, not any individual phone, owns the care state and aging clock.
let tankReady=false,tankOnline=false,tankBusy=false,tankGeneration=0,tankTimer=0,tankQueue=[],tankSeen=new Set(),tankRevision=-1,tankUpdated=-1,tankLastError=0,tempDraft=null;
const tankAuth=()=>window.aquariumPrivate?.isUnlocked()===true;
// Use a monotonic local clock mapped to the server clock, not the phone's wall clock.
const livePollMs=650,liveSceneMs={kiss:9000,hug:13000,surprise:14500,orbit:16500,heart:19500,follow:13500,glide:10000,sleep:17000};
let tankClockOffset=null,clockSamples=[],tankEvents=[],visualKey='',sharedScene=null,previewUntil=0,previewStarted=0;
const autoOccasionAttempts=new Set();
const sharedPrimary=new Set(['feed','play','touch','dance','night','occasion']);
function clockSample(serverTime,sent,received){
 if(!Number.isFinite(serverTime))return;
 const rtt=Math.max(0,received-sent),offset=serverTime-received+Math.min(160,rtt/2);
 clockSamples.push({rtt,offset});if(clockSamples.length>12)clockSamples.shift();
 const best=[...clockSamples].sort((a,b)=>a.rtt-b.rtt).slice(0,3).map(x=>x.offset).sort((a,b)=>a-b),estimate=best[Math.floor(best.length/2)];
 tankClockOffset=tankClockOffset===null?estimate:tankClockOffset+(estimate-tankClockOffset)*.35;
}
const liveNow=(t=performance.now())=>t+(tankClockOffset??(Date.now()-performance.now()));
function hashScene(id){let a=2166136261;for(const c of String(id))a=Math.imul(a^c.charCodeAt(0),16777619);return a>>>0}
function seededRandom(id){let v=hashScene(id)||1;return ()=>{v^=v<<13;v^=v>>>17;v^=v<<5;return (v>>>0)/4294967296}}
const automaticEntries=Object.entries(liveSceneMs),automaticTotal=automaticEntries.reduce((sum,[,duration])=>sum+duration,0);
function automaticScene(now){
 const cycle=Math.floor(now/automaticTotal)*automaticTotal;let start=cycle;
 for(const [kind,duration] of automaticEntries){if(now<start+duration)return {id:'auto:'+start,kind:'dance',value:kind,startAt:start,endAt:start+duration};start+=duration}
}
function syncStatus(kind,text){
 const el=$('syncStatus');if(!el)return;if(el.dataset.status!==kind)el.dataset.status=kind;const label=el.querySelector('span');if(label.textContent!==text)label.textContent=text;
}
function tankSeedPayload(){
 const {notes,revision,events,receipts,...initial}=state;return initial;
}
function scheduleTank(delay=pollDelay()){
 clearTimeout(tankTimer);if(tankAuth())tankTimer=setTimeout(runTankSync,delay);
}
function submitTank(type,value=null){
 if(!tankAuth()||!tankReady||!tankOnline){toast('Ortak akvaryuma bağlanıyoruz. Biraz sonra tekrar dene.');if(tankAuth())runTankSync();return}
 if(tankQueue.length>=8){toast('Önce işlemler eşitlensin. ♡');return}
 tankQueue.push({type,value,id:crypto.randomUUID()});
 syncStatus('busy','İşlem eşitleniyor…');runTankSync();
}
function applyTankSnapshot(data){
 if(!data?.initialized)return false;
 if(data.unchanged&&tankReady)return true;
 if(!Array.isArray(data.state?.fish)||data.state.fish.length!==2)return false;
 const snap=data.state,rev=Number(snap.revision)||0,updated=Number(snap.updated)||0;
 if(rev<tankRevision||(rev===tankRevision&&updated<tankUpdated))return true;
 if(Array.isArray(data.events))tankEvents=data.events.filter(e=>e&&Number.isFinite(e.startAt)&&Number.isFinite(e.endAt)&&e.endAt>e.startAt).sort((a,b)=>a.startAt-b.startAt||a.revision-b.revision);
 // Do not rebuild the interface 1–2 times per second if only the live clock changed.
 const changed=!tankReady||rev!==tankRevision||updated!==tankUpdated;
 if(changed){const notes=state.notes;state={...fresh(),...snap,notes:Array.isArray(notes)?notes:[]};tankRevision=rev;tankUpdated=updated;persist();render();}
 tankReady=true;return true;
}
async function tankRequest(method='GET',body){
 const sent=performance.now(),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8500);
 try{const opts={method,signal:controller.signal};if(body!==undefined){opts.headers={'Content-Type':'application/json'};opts.body=JSON.stringify(body)}
  const path=method==='GET'&&tankReady?'/aquarium?revision='+tankRevision+'&updated='+tankUpdated:'/aquarium';
  const data=await (await window.aquariumPrivate.request(path,opts)).json();clockSample(data.serverTime,sent,performance.now());return data;
 }finally{clearTimeout(timer)}
}
async function runTankSync(){
 if(!tankAuth()||tankBusy)return;if(document.hidden&&!tankQueue.length)return;
 clearTimeout(tankTimer);tankBusy=true;const gen=tankGeneration;
 let failed=false,op=tankQueue[0];
 try{
  let data;
  if(!tankReady){data=await tankRequest();if(gen!==tankGeneration||!tankAuth())return;if(!data.initialized)data=await tankRequest('POST',{type:'init',initial:tankSeedPayload()});}
  else if(op)data=await tankRequest('POST',op);
  else data=await tankRequest();
  if(gen!==tankGeneration||!tankAuth())return;
  if(!applyTankSnapshot(data))throw Error('Ortak durum okunamadı.');
  tankOnline=true;tankLastError=0;
  if(op&&data.result){
   if(tankQueue[0]?.id===op.id)tankQueue.shift();
   if(data.result.message)toast(data.result.message);
  }
  syncStatus(tankQueue.length?'busy':'online',tankQueue.length?'İşlem eşitleniyor…':'Ortak akvaryum · Canlı');
 }catch(error){
  if(gen!==tankGeneration||!tankAuth())return;
  failed=true;tankOnline=false;tankLastError++;
  syncStatus('offline',tankQueue.length?'Bağlantı bekleniyor · işlem sırada':'Bağlantı yok · son eşitlenen durum');
 }finally{
  if(gen===tankGeneration){tankBusy=false;scheduleTank(failed?Math.min(12000,1200+800*tankLastError):tankQueue.length?0:pollDelay())}
 }
}
function startTankSync(){
 tankGeneration++;clearTimeout(tankTimer);tankReady=false;tankOnline=false;tankBusy=false;tankQueue=[];tankSeen=new Set();tankRevision=-1;tankUpdated=-1;tankLastError=0;tankEvents=[];tankClockOffset=null;clockSamples=[];visualKey='';sharedScene=null;previewUntil=0;autoOccasionAttempts.clear();
 syncStatus('busy','Ortak akvaryuma bağlanılıyor…');runTankSync();
}
function stopTankSync(){
 tankGeneration++;clearTimeout(tankTimer);tankReady=false;tankOnline=false;tankBusy=false;tankQueue=[];tankSeen.clear();tempDraft=null;tankEvents=[];tankClockOffset=null;clockSamples=[];visualKey='';sharedScene=null;previewUntil=0;autoOccasionAttempts.clear();
 clearMeal();hidePairEffects();mode='';specialUntil=0;sociableSince=0;syncStatus('busy','Ortak akvaryuma bağlanılıyor…');
}
window.addEventListener('aquarium:unlock',startTankSync);
window.addEventListener('aquarium:lock',stopTankSync);
window.addEventListener('online',()=>{if(tankAuth())runTankSync()});
window.addEventListener('offline',()=>{tankOnline=false;if(tankAuth())syncStatus('offline',tankQueue.length?'Bağlantı bekleniyor · işlem sırada':'Bağlantı yok · son eşitlenen durum')});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&tankAuth())runTankSync()});
const percent=v=>Math.round(v)+'%';
// Relationship counter uses a private numeric calendar anchor; never display the start date.
const dayMs=86400000,togetherSince=20770*dayMs,anchor=new Date(togetherSince);
const togetherCalendar=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Istanbul',year:'numeric',month:'numeric',day:'numeric'});
function calendarParts(now=new Date()){
 const p=Object.fromEntries(togetherCalendar.formatToParts(now).map(p=>[p.type,p.value]));return {year:Number(p.year),month:Number(p.month),day:Number(p.day)};
}
function daysTogether(now=new Date()){
 const {year,month,day}=calendarParts(now);return Math.max(0,Math.round((Date.UTC(year,month-1,day)-togetherSince)/dayMs));
}
// Turkish calendar, independent of the visitor's own time zone.
function romanticOccasion(now=new Date()){
 const {year,month,day}=calendarParts(now),days=daysTogether(now),months=(year-anchor.getUTCFullYear())*12+month-anchor.getUTCMonth()-1;
 if(Date.UTC(year,month-1,day)<togetherSince)return null;
 const key=[year,String(month).padStart(2,'0'),String(day).padStart(2,'0')].join('-');
 let title='',message='',symbol='♥',tone='rose';
 if(month===anchor.getUTCMonth()+1&&day===anchor.getUTCDate()&&months>0){title=(year-anchor.getUTCFullYear())+'. yıl dönümümüz';message='Her yıl yeniden, yine birbirimizi seçiyoruz.';symbol='∞';tone='gold'}
 else if(month===2&&day===14){title='Sevgililer Günümüz';message='Bir fanusta, sonsuz sevgi.';symbol='♥'}
 else if(month===1&&day===1){title='Birlikte yeni bir yıl';message='Yeni yılımızın her günü sevgiyle dolsun.';symbol='✦';tone='gold'}
 else if(days>=50&&(days%100===0||days===50)){title=days+'. günümüz';message='Birlikte geçen her gün, ayrı bir mucize.';symbol='✦';tone='gold'}
 else if(day===anchor.getUTCDate()&&months>0){title=months+'. ayımız';message='Birlikte nice güzel aylara.';symbol='♥'}
 return title?{key,title,message,symbol,tone}:null;
}
function occasionChoices(){
 const custom=window.aquariumCalendar?.todayEvents()||[],builtin=romanticOccasion();return [...custom,...(builtin?[builtin]:[])];
}
function updateOccasionButton(){
 const events=occasionChoices(),btn=$('occasionBtn');if(!btn)return;btn.hidden=!events.length;if(events.length){const label=events.length===1?events[0].title+' · Sürpriz':events.length+' özel gün sürprizi';btn.querySelector('span').textContent=label;btn.title=label}else btn.title='';
}
window.aquariumRefreshOccasionButton=updateOccasionButton;

function render(){
 const days=daysTogether();
 $('dayCount').textContent=days+' gün';updateOccasionButton();$('memoryDays').textContent=days;$('memoryLove').textContent=state.love;$('memoryCare').textContent=state.care;
 state.fish.forEach((f,i)=>{f.h=clamp(f.h);f.m=clamp(f.m);$('h'+i).textContent=percent(f.h);$('m'+i).textContent=percent(f.m);$('hb'+i).style.width=percent(f.h);$('mb'+i).style.width=percent(f.m);
 let good=f.h>=45&&f.m>=50&&state.quality>=55&&state.oxygen>=55&&state.temp>=18&&state.temp<=23;
 $('health'+i).textContent=good?'♡ Sağlıklı':'♡ Biraz ilgi istiyor';$('health'+i).style.color=good?'#a9e2c4':'#efca98';
 $('fish'+i+'Desc').textContent=f.h<40?'Acıkmış':f.m<55?'İlgi bekliyor':!state.light?'Dinleniyor':i===0?'Meraklı ve neşeli':'Huzurlu ve sevecen'});
 $('waterVal').textContent=percent(state.quality);$('wb').style.width=percent(state.quality);$('oxygenVal').textContent=percent(state.oxygen);$('ob').style.width=percent(state.oxygen);
 $('tempVal').textContent=state.temp+'°C';$('stageTemp').textContent=state.temp+'°C';$('tempLabel').textContent=(tempDraft??state.temp)+'°C';$('temperature').value=tempDraft??state.temp;
 $('filterState').textContent='Filtre '+(state.filter?'açık':'kapalı');$('filterDot').classList.toggle('off',!state.filter);$('lightState').textContent=state.light?'Gün ışığı':'Gece modu';$('lightDot').classList.toggle('off',!state.light);$('nightBtn').textContent=state.light?'☼':'☾';$('nightBtn').setAttribute('aria-pressed',String(!state.light));
 aquarium.classList.toggle('night',!state.light);aquarium.classList.toggle('romance-night',isRomanticNight());aquarium.classList.toggle('no-air',!state.air);aquarium.dataset.theme=state.theme;$('sceneName').textContent=themes[state.theme];document.querySelectorAll('button.theme-card').forEach(b=>{let yes=b.dataset.theme===state.theme;b.classList.toggle('active',yes);b.setAttribute('aria-pressed',String(yes))});
 updateDanceCaption();
 document.querySelector('[data-action="filterToggle"]').textContent=state.filter?'Filtreyi kapat':'Filtreyi aç';document.querySelector('[data-action="airToggle"]').textContent=state.air?'Hava motorunu kapat':'Hava motorunu aç';document.querySelector('[data-action="night"]').textContent=state.light?'Gece moduna geç':'Gün ışığını aç';
 const log=$('careLog');log.replaceChildren();if(!state.logs.length){let p=document.createElement('p');p.className='empty';p.textContent='İlk bakım anımızı bekliyoruz. ♡';log.append(p)}else state.logs.slice(0,12).forEach(l=>{let row=document.createElement('div');row.className='log-entry';let ico=document.createElement('i');ico.textContent=l.icon;let label=document.createElement('span');label.textContent=l.label;let time=document.createElement('time');time.textContent=new Date(l.date).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'});row.append(ico,label,time);log.append(row)});
 if(state.test){let r=$('testResult');r.replaceChildren();for(let [name,value] of Object.entries(state.test)){let div=document.createElement('div'),small=document.createElement('small'),strong=document.createElement('strong');small.textContent=name;strong.textContent=value;div.append(small,strong);r.append(div)}}else $('testResult').textContent='Henüz su testi yapılmadı.';

}
const care=[
 ['◉','orange','Beslenme','Küçük porsiyonları seç, iki balığı ayrı ayrı ya da birlikte besle.','feed','Yem ver'],
 ['◒','blue','Kısmi su değişimi','Su kalitesini iyileştir, taze ve güvenli su ekle.','water','Su değiştir'],
 ['◌','teal','Havalandırma','Oksijeni artırarak miniklerin rahat yüzmesini sağla.','oxygen','Havalandır'],
 ['◉','blue','Filtre kontrolü','Filtrenin çalışmasını kontrol et.','filterToggle','Filtreyi kapat'],
 ['✧','teal','Filtre bakımı','Filtreyi nazikçe temizle; yararlı bakterileri koru.','filterClean','Filtreyi temizle'],
 ['✦','blue','Dip temizliği','Yem artıklarını ve biriken atıkları uzaklaştır.','gravel','Dip temizle'],
 ['◇','teal','Cam ve dekor','Camın yosununu temizle, saklanma alanlarını düzenle.','glass','Camı temizle'],
 ['◌','blue','Hava motoru','Hava kabarcıklarının akışını değiştir.','airToggle','Hava motorunu kapat'],
 ['☾','pink','Işık ve dinlenme','Gündüz ve gece düzenini koru.','night','Gece moduna geç'],
 ['♡','pink','Sevgi ve oyun','Birbirlerine yakın yüzmelerini ve mutlu olmalarını sağla.','play','Oyun oyna'],
 ['⊕','orange','Sağlık kontrolü','İştah, yüzüş ve genel iyi oluşu gözlemle.','health','Kontrol et'],
 ['✿','teal','Bitki bakımı','Sanal bitki örtüsünü ve saklanma alanlarını düzenle.','plants','Bitkileri düzenle']
];
$('careGrid').innerHTML=care.map(([ic,c,n,d,a,l])=>'<article class="care-card"><span class="action-icon '+c+'">'+ic+'</span><h3>'+n+'</h3><p>'+d+'</p><button data-action="'+a+'">'+l+'</button></article>').join('');

// Continuous steering plus a deformable sprite: fish body and tail do not move as a rigid photograph.
let fishPos=[
 {x:72,y:51,vx:-6.4,vy:0,face:-1,flip:-1,angle:0,depth:.99,phase:0,goal:{x:57,y:48},wander:0},
 {x:29,y:45,vx:6.4,vy:0,face:1,flip:1,angle:0,depth:.94,phase:2.6,goal:{x:43,y:46},wander:2.2}
];
let specialUntil=0,mode='',target={x:50,y:46},activeFish=[0,1],lastFrame=performance.now(),lastWaterDraw=0,lastGoal=performance.now(),goalInterval=4500,stageSize={w:900,h:500};
const stageCan=$('waterFx'),stageCtx=stageCan.getContext('2d'),ripples=[],floating=[];
const fishNodes=[$('fish0'),$('fish1')],measuredFishWidth=[135,135],fishCanvases=[];
const spriteW=240,spriteH=160,atlasFrames=12,atlasCols=4,atlasRows=3;
let bakeScheduled=false,waterDirty=false,stageScale=1,lastCanvasW=0,lastCanvasH=0;
function resizeStage(){
 const w=aquarium.clientWidth,h=aquarium.clientHeight;if(w<=10||h<=10)return;
 const newSize=w!==stageSize.w||h!==stageSize.h;stageSize={w,h};
 for(let i=0;i<2;i++){const size=fishNodes[i].offsetWidth;if(size>0)measuredFishWidth[i]=size;}
 const d=Math.min(devicePixelRatio||1,graphics.scale,Math.sqrt(graphics.maxPixels/(w*h)));
 const cw=Math.max(1,Math.round(w*d)),ch=Math.max(1,Math.round(h*d));
 if(cw!==lastCanvasW||ch!==lastCanvasH){stageCan.width=cw;stageCan.height=ch;lastCanvasW=cw;lastCanvasH=ch;stageScale=d;stageCtx?.setTransform(d,0,0,d,0,0);waterDirty=false;}
 if(newSize){visualKey='';danceTrails.forEach(tr=>tr.splice(0));}
}
if('ResizeObserver' in window)new ResizeObserver(resizeStage).observe(aquarium);
else window.addEventListener('resize',resizeStage,{passive:true});
[0,1].forEach(i=>{
 const node=fishNodes[i],img=node.querySelector('img'),c=document.createElement('canvas');c.width=spriteW;c.height=spriteH;c.setAttribute('aria-hidden','true');node.insertBefore(c,img.nextSibling);
 const cx=c.getContext('2d',{alpha:true});const source=document.createElement('canvas');source.width=spriteW;source.height=spriteH;const sx=source.getContext('2d');
 const data={node,img,c,cx,source,ready:false,orig:i===0?1:-1,atlas:null,atlasCtx:null,built:0,cacheReady:false,lastIndex:-99,lastBody:0,pose:''};
 fishCanvases.push(data);
 function prepare(){
  if(!img.naturalWidth||!sx||!cx)return;
  const scale=Math.min(spriteW/img.naturalWidth,spriteH/img.naturalHeight)*.96,w=img.naturalWidth*scale,h=img.naturalHeight*scale;
  sx.clearRect(0,0,spriteW,spriteH);sx.drawImage(img,(spriteW-w)/2,(spriteH-h)/2,w,h);
  cx.clearRect(0,0,spriteW,spriteH);cx.drawImage(source,0,0);data.ready=true;data.lastIndex=-1;node.classList.add('rendered');queueSpriteBake();
 }
 if(img.complete)prepare();else img.addEventListener('load',prepare,{once:true});
});
// Paint each of the twelve deformed tail poses once, in small idle tasks, not on every animation frame.
function bakeSpriteFrame(d){
 if(!d.atlas){d.atlas=document.createElement('canvas');d.atlas.width=spriteW*atlasCols;d.atlas.height=spriteH*atlasRows;d.atlasCtx=d.atlas.getContext('2d',{alpha:true});}
 const ctx=d.atlasCtx;if(!ctx){d.cacheReady=false;d.built=atlasFrames;return}
 const index=d.built,ox=index%atlasCols*spriteW,oy=Math.floor(index/atlasCols)*spriteH,phase=index/atlasFrames*Math.PI*2,sw=12;
 ctx.save();ctx.beginPath();ctx.rect(ox,oy,spriteW,spriteH);ctx.clip();
 for(let x=0;x<spriteW;x+=sw){const tail=d.orig===1?1-x/spriteW:x/spriteW,influence=Math.pow(clamp((tail-.20)/.80,0,1),1.7);
  const wave=Math.sin(phase-tail*4.7)*4.8*influence+Math.sin(phase-tail*2.3)*(.22+influence*.52);
  const h=spriteH*(1+Math.sin(phase-tail*4.2)*influence*.019),slice=Math.min(sw+1,spriteW-x);
  ctx.drawImage(d.source,x,0,slice,spriteH,ox+x,oy+(spriteH-h)/2+wave,slice,h);
 }
 ctx.restore();d.built++;if(d.built>=atlasFrames){d.cacheReady=true;d.lastIndex=-99;}
}
function queueSpriteBake(){
 if(bakeScheduled||!stageRunning||reduceMotion||!fishCanvases.some(d=>d.ready&&d.built<atlasFrames))return;
 bakeScheduled=true;
 const run=()=>{bakeScheduled=false;if(!stageRunning)return;const d=fishCanvases.find(x=>x.ready&&x.built<atlasFrames);if(d)bakeSpriteFrame(d);queueSpriteBake()};
 if('requestIdleCallback' in window)window.requestIdleCallback(run,{timeout:220});else setTimeout(run,48);
}
// A single cached image copy per body pose; GPU transforms handle movement/turns.
function drawFish(f,i,t){
 const d=fishCanvases[i],node=d.ready?d.c:d.img;
 const resting=!mode&&socialMode==='sleep'&&sleepPair?.settled,embracing=!mode&&socialMode==='hug'&&hugPair?.settled;
 const tm=t*.001,yaw=f.yaw??(f.face===1?0:Math.PI),profile=Math.cos(yaw),roll=Math.sin(yaw);
 if(d.ready&&t-d.lastBody>=1000/graphics.bodyFps){
  const phase=(f.phase%(Math.PI*2)+Math.PI*2)%(Math.PI*2),index=d.cacheReady&&!resting&&!reduceMotion?Math.floor(phase/(Math.PI*2)*atlasFrames)%atlasFrames:-1;
  if(d.lastIndex!==index){
   d.cx.clearRect(0,0,spriteW,spriteH);
   if(index<0)d.cx.drawImage(d.source,0,0);else d.cx.drawImage(d.atlas,index%atlasCols*spriteW,Math.floor(index/atlasCols)*spriteH,spriteW,spriteH,0,0,spriteW,spriteH);
   d.lastIndex=index;
  }
  d.lastBody=t;
 }
 const mirror=(Math.abs(profile)<.16?.16*(profile<0?-1:1):profile)*d.orig;
 const breath=reduceMotion?0:Math.sin(tm*(resting?1.5:2.1)+i)*(resting?.009:embracing?.008:.012);
 const transform='rotate('+(f.angle+roll*3.1).toFixed(2)+'deg) scaleX('+mirror.toFixed(3)+') scaleY('+(1+breath+Math.abs(roll)*.025).toFixed(3)+')';
 if(d.pose!==transform){node.style.transform=transform;d.pose=transform;}
}
function ripple(x,y){if(reduceMotion)return;ripples.push({x,y,created:performance.now()});if(ripples.length>(graphicsTier==='full'?8:4))ripples.shift()}
function pose(){fishPos.forEach((f,i)=>{const node=fishNodes[i],x=f.x*stageSize.w/100,y=f.y*stageSize.h/100;
 const transform='translate3d('+x.toFixed(2)+'px,'+y.toFixed(2)+'px,0) translate(-50%,-50%) scale('+f.depth.toFixed(3)+')';
 if(node.style.transform!==transform)node.style.transform=transform;const z=String(f.y>fishPos[1-i].y?7:6);if(node.style.zIndex!==z)node.style.zIndex=z;
})}
function chooseGoal(f,i){const onward=f.x<48?1:-1;f.goal={x:clamp(f.x+onward*(22+Math.random()*30),20,80),y:32+Math.random()*34};f.wander=Math.random()*Math.PI*2}
function drawWater(t){
 if(!stageCtx||reduceMotion)return;const {w,h}=stageSize;
 const hasEffects=ripples.length||floating.length||danceTrails.some(tr=>tr.length>1);
 if(!hasEffects&&!waterDirty)return;stageCtx.clearRect(0,0,w,h);waterDirty=!!hasEffects;
 if(!hasEffects)return;drawDanceTrails(t,w,h);
 for(let j=ripples.length-1;j>=0;j--){const r=ripples[j],p=(t-r.created)/1300;if(p>=1){ripples.splice(j,1);continue}stageCtx.strokeStyle='rgba(199,246,249,'+(.35*(1-p))+')';stageCtx.lineWidth=1.4;stageCtx.beginPath();stageCtx.ellipse(r.x*w,r.y*h,10+75*p,4+35*p,0,0,Math.PI*2);stageCtx.stroke();}
 for(let j=floating.length-1;j>=0;j--){const f=floating[j],dt=(t-f.start)/1000;if(dt>f.life){floating.splice(j,1);continue}const x=f.x+Math.sin(dt*2+f.phase)*7,y=f.y-dt*15,size=f.size*(1+dt*.12);stageCtx.strokeStyle='rgba(222,253,252,'+(.42*(1-dt/f.life))+')';stageCtx.lineWidth=.8;stageCtx.beginPath();stageCtx.arc(x,y,size,0,Math.PI*2);stageCtx.stroke();}
}
let nextBubble=performance.now()+1500;
// Couple choreography: gentle transitions, a real parametric heart, orbit, kisses and free following.
const socialOrder=['kiss','hug','surprise','orbit','heart','follow','glide','sleep'];
const danceLabels={hug:'Birbirlerine sımsıkı sarılmaya gidiyorlar.',celebrate:'Bugün sevgilerinin özel bir günü…',kiss:'Birbirlerine minik bir öpücük…',orbit:'Birbirlerinin etrafında dans ediyorlar.',heart:'İki minik kalp, bir büyük kalp çiziyor.',follow:'Balıklar birbirlerini takip ediyor.',glide:'Yan yana, huzurla yüzüyorlar.',sleep:'Birlikte dinlenmek için yuvalarına gidiyorlar.',surprise:'Biri diğerine minik bir sürpriz hazırlıyor.'};
const nightDanceLabels={hug:'Ay ışığında sarılmak için buluşuyorlar.',celebrate:'Yıldızlar bugün iki kalp için parlıyor…',kiss:'Ay ışığında minik bir öpücük…',orbit:'Yıldızların altında romantik dans.',heart:'Ay ışığına bir kalp çiziyorlar.',follow:'Gece boyunca hep yan yana.',glide:'Ay ışığında sessizce süzülüyorlar.',sleep:'Ay ışığında birlikte uykuya dalıyorlar.',surprise:'Yıldızlardan küçük bir hediye hazırlıyorlar.'};
let sociableSince=0,socialMode='kiss',socialStart=0,socialEnd=0,leader=1,nearLast=false,lastAutoHeart=-Infinity,nearSince=0,orbitPhase=0,heartPhase=0,danceDirection=1,orbitEntry=[],kissLeft=1,kissShown=false,kissGap=0,curveEntry=2200,curveDuration=12000,lastTrailAt=0,heartComplete=false;
const danceTrails=[[],[]];
let gift=null,giftGiver=0,sleepPair=null,hugPair=null,celebration=null,meal=null,specialCaption='';
let occasionReadyAt=0,lastOccasionCheck=-Infinity,occasionCooldownUntil=0,suspendedAt=0;
let celebratedKeys=new Set();
try{const old=localStorage.getItem('bal-prens-occasion-v1');if(old)celebratedKeys.add(old);const saved=JSON.parse(localStorage.getItem('bal-prens-occasion-v2')||'[]');if(Array.isArray(saved))for(const key of saved.slice(-200))if(typeof key==='string')celebratedKeys.add(key)}catch{}
const fishName=i=>i===1?'Bal Kız':'Küçük Prens';
const loveGlowTimers=[0,0],nibbleTimers=[0,0];
function glowFish(i,ms=1400){const el=fishNodes[i];clearTimeout(loveGlowTimers[i]);el.classList.add('fish-loved');loveGlowTimers[i]=setTimeout(()=>el.classList.remove('fish-loved'),ms)}
function nibbleFish(i){const el=fishNodes[i];clearTimeout(nibbleTimers[i]);el.classList.add('fish-nibble');nibbleTimers[i]=setTimeout(()=>el.classList.remove('fish-nibble'),220)}

const pixelDistance=(a,b)=>Math.hypot((a.x-b.x)*stageSize.w/100,(a.y-b.y)*stageSize.h/100);
function activityCaption(c){specialCaption=c;const el=$('fishMood');if(el.textContent!==c)el.textContent=c}
function trackGoal(x,y,face){return {x,y,face,track:true,vx:0,vy:0}}
function fishWidth(i){return measuredFishWidth[i]||Math.min(stageSize.w<530?stageSize.w*.35:stageSize.w*.205,194)}
function noseOffset(i){return fishWidth(i)*fishPos[i].depth*(i===0?.414:.451)}
function nosePoint(i){const f=fishPos[i];return {x:f.x+f.face*noseOffset(i)/stageSize.w*100,y:f.y+1.2}}
function positionEffect(el,x,y){if(!el)return;const l=x.toFixed(2)+'%',r=y.toFixed(2)+'%';if(el.style.left!==l)el.style.left=l;if(el.style.top!==r)el.style.top=r}
function hidePairEffects(){
 for(const id of ['sleepDream','loveGift','hugAura','occasionMagic']){const el=$(id);if(el)el.hidden=true}
 [0,1].forEach(i=>$('fish'+i).classList.remove('fish-resting','fish-hugging'));sleepPair=null;hugPair=null;gift=null;celebration=null;specialCaption='';
}
function startHug(t){
 const left=sharedScene?1:fishPos[1].x<=fishPos[0].x?1:0,w=stageSize.w,h=stageSize.h;
 const gap=Math.max(59,Math.min(getKissDistance()*.79,fishWidth(0)*.80)),vertical=Math.max(14,Math.min(36,fishWidth(0)*.17));
 hugPair={left,settled:false,at:0,goals:[0,1].map(i=>({x:50+(i===left?-1:1)*gap/w*50,y:48+(i===left?-1:1)*vertical/h*50,face:i===left?1:-1,pitch:8}))};
 activityCaption(isRomanticNight()?'Ay ışığında birbirlerine yaklaşıyorlar…':'Birbirlerine sarılmak için yaklaşıyorlar…');
}
function hugGoals(t){
 const h=hugPair;if(!h)return null;
 const drift=h.settled?Math.sin((t-h.at)*.0014)*.75:0,bob=h.settled?Math.sin((t-h.at)*.0018)*.6:0;
 return h.goals.map(g=>({...trackGoal(g.x+drift,g.y+bob,g.face),pitch:g.pitch}));
}
function updateHug(t){
 const h=hugPair;if(!h)return;
 if(!h.settled&&(sharedScene?t-socialStart>=3900:(fishPos.every((f,i)=>pixelDistance(f,h.goals[i])<15&&f.face===h.goals[i].face&&Math.hypot(f.vx,f.vy)<3.4)||(reduceMotion&&t-socialStart>2000)))){
  h.settled=true;h.at=sharedScene?socialStart+3900:t;if(!sharedScene)socialEnd=Math.max(socialEnd,t+6200);lastAutoHeart=t;
  const e=$('hugAura');if(e)e.hidden=false;
  [0,1].forEach(i=>$('fish'+i).classList.add('fish-hugging'));
  if(!sharedScene||t-h.at<3500)hearts((fishPos[0].x+fishPos[1].x)/2,(fishPos[0].y+fishPos[1].y)/2-8,10,'hug',sharedScene?seededRandom(sharedScene.id+':hug'):Math.random,sharedScene?Math.max(0,t-h.at):0);
  activityCaption('Yüzgeçleri birbirlerine değdi; şimdi sımsıkı sarılıyorlar. ♡');
 }
 if(h.settled){positionEffect($('hugAura'),(fishPos[0].x+fishPos[1].x)/2,(fishPos[0].y+fishPos[1].y)/2-3)}
}
function revealOccasion(t){
 const event=celebration;if(!event||event.revealed)return;
 event.revealed=true;if(!event.preview){celebratedKeys.add(event.key);try{localStorage.setItem('bal-prens-occasion-v2',JSON.stringify([...celebratedKeys].slice(-200)))}catch{}}
 occasionCooldownUntil=t+24000;
 const el=$('occasionMagic');if(el){el.dataset.tone=event.tone;el.dataset.gift=event.gift||'heart';$('occasionTitle').textContent=event.title;$('occasionMessage').textContent=event.message;$('occasionSymbol').textContent=event.symbol;el.hidden=false}
 activityCaption(event.title+' — '+(event.preview?'Romantik animasyon önizlemesi.':'İki kalp, bir dünya. ♡'));if(!sharedScene)socialEnd=t+7400;if(event.custom&&!event.preview)window.aquariumCalendar?.onReveal(event);
 hearts(30,40,12,'celebration');hearts(70,40,12,'celebration');
}
function maybeOccasion(t){
 if(!tankReady||!tankOnline||t-lastOccasionCheck<1000)return;lastOccasionCheck=t;
 const event=occasionChoices().find(x=>!celebratedKeys.has(x.key)&&!autoOccasionAttempts.has(x.key));
 if(!event){occasionReadyAt=0;return}
 if(!occasionReadyAt)occasionReadyAt=t+2700;
 if(t>=occasionReadyAt&&t>=occasionCooldownUntil&&!mode&&socialMode!=='celebrate'){
  occasionReadyAt=0;autoOccasionAttempts.add(event.key);submitTank('occasion',{...event,auto:true});
 }
}
function playOccasion(event){
 if(!event||document.body.classList.contains('locked'))return;
 tab('home');history.replaceState(null,'','#home');const t=performance.now();resumeClock(t);
 aquarium.scrollIntoView({behavior:reduceMotion?'instant':'smooth',block:'center'});
 if(mode==='feed'){toast('Önce minikler birlikte yemeklerini bitirsin. ♡');return}
 if(!event.preview){submitTank('occasion',{...event,auto:false});return}
 // A draft preview is local; a saved special day's surprise is shared.
 previewUntil=t+22000;previewStarted=liveNow(t);visualKey='';sharedScene=null;
 mode='';specialUntil=0;occasionCooldownUntil=t+22000;startSocial(t,'celebrate',event);
}
window.aquariumPlayOccasion=playOccasion;
window.aquariumClearOccasion=()=>{hidePairEffects();$('occasionTitle').textContent='';$('occasionMessage').textContent='';occasionReadyAt=0;occasionCooldownUntil=0;if(mode!=='feed'){socialMode='kiss';sociableSince=0;socialEnd=0;visualKey='';sharedScene=null;previewUntil=0;}updateOccasionButton()};
function replayOccasion(){
 const choices=occasionChoices();if(!choices.length)return;if(choices.length===1){playOccasion(choices[0]);return}
 previousFocus=document.activeElement;dialog('Bugünün özel günleri','Bir sürpriz seç.',choices.map((e,i)=>[String(i),e.title]),i=>playOccasion(choices[Number(i)]));
}

function startGift(t){
 giftGiver=celebration?.author?celebration.author==='bal'?1:0:sharedScene?sharedScene.seed%2:1-giftGiver;const giver=giftGiver,receiver=1-giver,side=sharedScene?(giver===1?-1:1):fishPos[giver].x<fishPos[receiver].x?-1:1;
 const source={x:side<0?21:79,y:59},mid=50+(-side)*4,offset=(getKissDistance()+15)/stageSize.w*50;
 gift={giver,receiver,side,source,stage:'find',created:t,revealAt:0,goalGiver:{x:mid+side*offset,y:47},goalReceiver:{x:mid-side*offset,y:47.3},color:giver===1?'rose':'gold'};
 if($('loveGift')){$('loveGift').hidden=false;$('loveGift').dataset.color=celebration?celebration.tone:gift.color;$('loveGift').dataset.phase='find';$('loveGift').dataset.gift=celebration?.gift||'heart';$('giftSymbol').textContent=celebration?.symbol||(giver===1?'♥':'✦');positionEffect($('loveGift'),source.x,source.y)}
 activityCaption(celebration?fishName(giver)+' bugün için özel bir hediye hazırlıyor…':fishName(giver)+' küçük bir sürpriz arıyor…')
}
function giftGoals(){
 const g=gift;
 if(!g)return null;
 const gGoal=g.stage==='find'?trackGoal(clamp(g.source.x-g.side*noseOffset(g.giver)/stageSize.w*100,18,82),g.source.y-1.2,g.side):trackGoal(g.goalGiver.x,g.goalGiver.y,-g.side);
 return [0,1].map(i=>i===g.giver?gGoal:trackGoal(g.goalReceiver.x,g.goalReceiver.y,g.side));
}
function updateGift(t){
 const g=gift;if(!g)return;const el=$('loveGift'),f=fishPos[g.giver];
 if(g.stage==='find'&&(sharedScene?t-g.created>=4100:(pixelDistance(f,{x:clamp(g.source.x-g.side*noseOffset(g.giver)/stageSize.w*100,18,82),y:g.source.y-1.2})<20||t-g.created>4100))){
  g.stage='carry';if(el)el.dataset.phase='carry';activityCaption(fishName(g.giver)+' hediyesini '+fishName(g.receiver)+(g.receiver===1?'’a':'’e')+' götürüyor…');
 }
 if(g.stage==='carry'){
  const nose=nosePoint(g.giver);positionEffect(el,nose.x,nose.y-3);
  if(sharedScene?t-g.created>=8200:((pixelDistance(f,g.goalGiver)<23&&pixelDistance(fishPos[g.receiver],g.goalReceiver)<25)||(reduceMotion&&t-g.created>5500))){
   g.stage='give';g.revealAt=sharedScene?g.created+8200:t;if(el){el.dataset.phase='give';positionEffect(el,(f.x+fishPos[g.receiver].x)/2,45)}
   lastAutoHeart=t;hearts((f.x+fishPos[g.receiver].x)/2,44,11,'surprise');
   [g.giver,g.receiver].forEach(i=>{$('fish'+i).classList.add('fish-loved');setTimeout(()=>$('fish'+i).classList.remove('fish-loved'),2100)});
   activityCaption(fishName(g.receiver)+' sürprizine çok sevindi! ♡');if(!sharedScene)socialEnd=Math.max(socialEnd,t+2200);if(socialMode==='celebrate')revealOccasion(t);
  }
 }
 if(g.stage==='give'&&t-g.revealAt>2200&&el)el.hidden=true;
}
function startSleep(){
 const left=sharedScene?1:fishPos[1].x<=fishPos[0].x?1:0,offset=(getKissDistance()+17)/stageSize.w*50;
 sleepPair={left,goals:[0,1].map(i=>({x:50+(i===left?-offset:offset),y:65+(i===0?.5:0),face:i===left?1:-1})),settled:false,at:0};
}
function sleepGoals(t){
 if(!sleepPair)return null;return sleepPair.goals.map((g,i)=>trackGoal(g.x+(sleepPair.settled?Math.sin((t-socialStart)*.0012+i)*.24:0),g.y+(sleepPair.settled?Math.sin((t-socialStart)*.001+i)*.25:0),g.face))
}
function updateSleep(t){
 const s=sleepPair;if(!s)return;
 if(!s.settled&&(sharedScene?t-socialStart>=4500:(fishPos.every((f,i)=>pixelDistance(f,s.goals[i])<12&&Math.hypot(f.vx,f.vy)<3)||(reduceMotion&&t-socialStart>2500)))){
  s.settled=true;s.at=sharedScene?socialStart+4500:t;if(!sharedScene)socialEnd=Math.max(socialEnd,t+(isRomanticNight()?10000:6200));
  [0,1].forEach(i=>$('fish'+i).classList.add('fish-resting'));const el=$('sleepDream');if(el)el.hidden=false;
  activityCaption(isRomanticNight()?'Ay ışığında yan yana uyuyorlar. ♡':'Yan yana tatlı bir uykuya daldılar. ♡');
 }
 if(s.settled){const el=$('sleepDream');positionEffect(el,(fishPos[0].x+fishPos[1].x)/2,(fishPos[0].y+fishPos[1].y)/2-13)}
}

function isRomanticNight(){return !state.light||state.theme==='moon'}
function updateDanceCaption(){
 const el=$('fishMood');if(!el)return;
 let caption=specialCaption||(mode==='feed'?'Miniklerin ziyafet zamanı.':mode==='love'?'Sevgi, suya karıştı. ♡':mode==='play'?'Birlikte oyun oynuyorlar.':mode==='touch'?'İki minik kalp dokunuşuna doğru yüzüyor. ♡':sharedScene?(isRomanticNight()?nightDanceLabels:danceLabels)[socialMode]:state.fish.some(f=>f.h<40)?'Minikler biraz acıkmış.':state.quality<55?'Suyu tazeleme zamanı.':(isRomanticNight()?nightDanceLabels:danceLabels)[socialMode]);
 el.textContent=caption||'İki minik kalp, huzur içinde yüzüyor.';
}
function nearestCurvePhase(fn){
 let best=0,min=Infinity;
 for(let j=0;j<64;j++){let theta=j/64*Math.PI*2,a=fn(theta),b=fn(theta+Math.PI);
 const d=(a.x-fishPos[0].x)**2+(a.y-fishPos[0].y)**2+(b.x-fishPos[1].x)**2+(b.y-fishPos[1].y)**2;if(d<min){min=d;best=theta}}
 return best;
}
function orbitCurve(theta){
 const r=Math.min(stageSize.w*.285,stageSize.h*.215);
 return {x:50+Math.cos(theta)*r/stageSize.w*100,y:49+Math.sin(theta)*r/stageSize.h*100};
}
function heartCurve(theta){
 // A standard geometric heart: each fish completes one full curve, half a lap apart.
 const separation=Math.max(62,Math.min(123,stageSize.w*.15));
 const radius=Math.min(stageSize.w*.31,Math.max(stageSize.h*.31,separation*1.30));
 const h=13*Math.cos(theta)-5*Math.cos(2*theta)-2*Math.cos(3*theta)-Math.cos(4*theta);
 return {x:50+radius/stageSize.w*100*Math.sin(theta)**3,y:51-(h+2.5)*1.40};
}
function getKissDistance(){
 // Sprite noses sit just inside the visible canvas; estimate their actual mouth-to-center offsets.
 return fishWidth(0)*fishPos[0].depth*.414+fishWidth(1)*fishPos[1].depth*.451+2;
}
function nextSocial(){return socialMode==='celebrate'?(celebration?.animation&&socialOrder.includes(celebration.animation)?celebration.animation:'hug'):socialOrder[(socialOrder.indexOf(socialMode)+1)%socialOrder.length]}
function startSocial(t,which='kiss',occasion=null){
 hidePairEffects();socialMode=which==='celebrate'&&occasion?'celebrate':socialOrder.includes(which)?which:'kiss';if(socialMode==='celebrate')celebration={...occasion,revealed:false};socialStart=t;sociableSince=t||1;nearLast=false;nearSince=0;kissShown=false;heartComplete=false;
 const night=isRomanticNight(),factor=night?1.17:1;
 curveEntry=sharedScene?2600:2600*factor;curveDuration=sharedScene?Math.max(5000,sharedScene.endAt-sharedScene.startAt-curveEntry-(socialMode==='heart'?1600:0)):(socialMode==='heart'?14200:12000)*factor;
 orbitEntry=fishPos.map(f=>({x:f.x,y:f.y}));danceDirection=sharedScene?(sharedScene.seed%2?1:-1):leader===1?1:-1;
 if(socialMode==='orbit'){orbitPhase=sharedScene?0:nearestCurvePhase(orbitCurve);socialEnd=t+curveEntry+curveDuration}
 else if(socialMode==='heart'){heartPhase=sharedScene?Math.PI/2:nearestCurvePhase(heartCurve);socialEnd=t+curveEntry+curveDuration+1600;danceTrails.forEach(tr=>tr.splice(0));}
 else if(socialMode==='kiss'){kissLeft=sharedScene?1:fishPos[1].x<=fishPos[0].x?1:0;kissGap=getKissDistance();socialEnd=t+7800*factor}
 else if(socialMode==='hug'){socialEnd=t+10500*factor;startHug(t)}
 else if(socialMode==='surprise'||socialMode==='celebrate'){socialEnd=t+(socialMode==='celebrate'?18500:11500)*factor;startGift(t)}
 else if(socialMode==='sleep'){socialEnd=t+(night?15500:11300);startSleep()}
 else if(socialMode==='follow'){leader=sharedScene?sharedScene.seed%2:1-leader;if(!sharedScene)chooseGoal(fishPos[leader],leader);lastGoal=t;socialEnd=t+11000*factor}
 else socialEnd=t+8500*factor;
 if(sharedScene)socialEnd=sharedScene.end;
 aquarium.dataset.dance=socialMode;updateDanceCaption();
}
function curveGoals(t){
 const fn=socialMode==='heart'?heartCurve:orbitCurve,phase=socialMode==='heart'?heartPhase:orbitPhase;
 const sample=(i,at)=>{
 const age=Math.max(0,at-socialStart),enter=clamp(age/curveEntry,0,1),smooth=enter*enter*(3-2*enter);
 const theta=phase+i*Math.PI+danceDirection*Math.PI*2*clamp((age-curveEntry)/curveDuration,0,1);
 const p=fn(theta),from=orbitEntry[i];
 return {x:from.x+(p.x-from.x)*smooth,y:from.y+(p.y-from.y)*smooth};
 };
 return [0,1].map(i=>{const goal=sample(i,t),next=sample(i,t+80);return {...goal,vx:(next.x-goal.x)*12.5,vy:(next.y-goal.y)*12.5,track:true}})
}
function socialGoals(t){
 if(!sociableSince)startSocial(t);
 if(t>=socialEnd&&!sharedScene){if(socialMode==='celebrate')occasionCooldownUntil=Math.max(occasionCooldownUntil,t+18000);startSocial(t,nextSocial());}
 if(socialMode==='orbit'||socialMode==='heart')return curveGoals(t);
 if((socialMode==='surprise'||socialMode==='celebrate')&&gift)return giftGoals();
 if(socialMode==='hug'&&hugPair)return hugGoals(t);
 if(socialMode==='sleep'&&sleepPair)return sleepGoals(t);
 if(socialMode==='kiss'){
  // Hold the approach briefly at the center, then drift apart without changing the inward pose.
  const age=t-socialStart,retreat=clamp((age-(socialEnd-socialStart-1650))/1650,0,1);
  const gap=(kissGap||getKissDistance())+retreat*stageSize.w*.13;
  const offset=gap/stageSize.w*50;
  return [0,1].map(i=>({x:50+(i===kissLeft?-offset:offset),y:48.5+(i===0?0:-.4),face:i===kissLeft?1:-1,track:true,vx:0,vy:0}));
 }
 if(socialMode==='glide'){
  const age=t-socialStart,angle=age/(socialEnd-socialStart)*Math.PI*2;
  const center=50+Math.sin(angle)*13,offset=Math.min(100,Math.max(62,stageSize.w*.10))/stageSize.w*50;
  return [0,1].map(i=>({x:clamp(center+(i===0?offset:-offset),18,82),y:49+(i===0?9:-7)+Math.sin(angle+.5)*6,track:false}));
 }
 if(sharedScene){
  const duration=socialEnd-socialStart,age=t-socialStart;
  const sample=(i,dt)=>{const u=(age+dt-(i===leader?0:2400))/duration*Math.PI*2;return {x:50+24*Math.sin(u),y:48+10*Math.sin(u*2+.5)+(i===leader?-2:3)}};
  return [0,1].map(i=>{const a=sample(i,0),b=sample(i,80);return {...trackGoal(a.x,a.y),vx:(b.x-a.x)*12.5,vy:(b.y-a.y)*12.5}});
 }
 const lead=fishPos[leader],other=1-leader;
 if(t-lastGoal>4900||Math.hypot(lead.x-lead.goal.x,lead.y-lead.goal.y)<6){chooseGoal(lead,leader);lastGoal=t;}
 const trail=clamp(155/stageSize.w*100,13,27),direction=Math.abs(lead.vx)>.8?Math.sign(lead.vx):lead.face;
 const goal={x:clamp(lead.x-direction*trail,18,82),y:clamp(lead.y-4+Math.sin(t*.0013+other)*6,29,70)};
 return [0,1].map(i=>i===leader?lead.goal:goal);
}
function sampleDanceTrail(t){
 if(reduceMotion||t-lastTrailAt<graphics.trailStep||socialMode==='heart'&&t-socialStart<curveEntry)return;lastTrailAt=t;
 const active=mode===''&&!['sleep','hug','celebrate'].includes(socialMode)&&(socialMode==='heart'||socialMode==='orbit'||(graphicsTier==='full'&&isRomanticNight()));
 danceTrails.forEach((trail,i)=>{
  if(active)trail.push({x:fishPos[i].x,y:fishPos[i].y,t,heart:socialMode==='heart'});
  const lifetime=socialMode==='heart'?curveDuration+1800:isRomanticNight()?6800:3600;
  while(trail.length&&(trail.length>graphics.trailMax||t-trail[0].t>lifetime))trail.shift();
 });
}
function drawDanceTrails(t,w,h){
 for(let i=0;i<2;i++){
  const points=danceTrails[i];if(points.length<2)continue;
  const color=i===1?'255,177,220':'255,221,155',night=isRomanticNight(),long=socialMode==='heart'||points.some(p=>p.heart);
  const lifetime=long?curveDuration+1800:night?6800:3600;
  stageCtx.save();stageCtx.lineCap='round';stageCtx.lineJoin='round';
  // Draw the oldest tail gently fading, keeping the real heart contour visible for a full lap.
  const segments=graphics.segments;for(let segment=0;segment<segments;segment++){
   const a=Math.floor(segment*(points.length-1)/segments),b=Math.max(a+1,Math.floor((segment+1)*(points.length-1)/segments));if(b>=points.length)continue;
   const alpha=clamp(1-(t-points[a].t)/lifetime,0,1)*(long?.75:.50);if(alpha<=.01)continue;
   stageCtx.beginPath();stageCtx.moveTo(points[a].x*w/100,points[a].y*h/100);
   for(let j=a+1;j<=b;j++)stageCtx.lineTo(points[j].x*w/100,points[j].y*h/100);
   if(graphics.glow){stageCtx.strokeStyle='rgba('+color+','+(alpha*.28)+')';stageCtx.lineWidth=night?8:5;stageCtx.shadowColor='rgba('+color+',0.65)';stageCtx.shadowBlur=night?7:4;stageCtx.stroke();}
   stageCtx.shadowBlur=0;stageCtx.strokeStyle='rgba('+color+','+(alpha*.95)+')';stageCtx.lineWidth=night?2.4:1.8;stageCtx.stroke();
  }
  // Pinprick sparks travel along the wake, not the interface.
  if(graphics.glow)for(let j=9;j<points.length;j+=21){const p=points[j],a=clamp(1-(t-p.t)/lifetime,0,1)*(.48+.2*Math.sin(t*.003+j));if(a<=.01)continue;
   stageCtx.fillStyle='rgba('+color+','+a+')';stageCtx.beginPath();stageCtx.arc(p.x*w/100,p.y*h/100,night?1.9:1.3,0,Math.PI*2);stageCtx.fill();}
  stageCtx.restore();
 }
}
function finishDanceEffects(t){
 if(mode)return;
 if(socialMode==='sleep')updateSleep(t);
 if(socialMode==='hug')updateHug(t);
 if(socialMode==='surprise'||socialMode==='celebrate')updateGift(t);
 if(reduceMotion)return;
 if(socialMode==='kiss'&&!kissShown){
  const a=fishPos[0],b=fishPos[1],gap=Math.abs(a.x-b.x)*stageSize.w/100,dy=Math.abs(a.y-b.y)*stageSize.h/100;
  if(sharedScene?t-socialStart>=3600:(gap<=kissGap+10&&gap>=kissGap-12&&dy<15&&a.face===(kissLeft===0?1:-1)&&b.face===(kissLeft===1?1:-1))){
   kissShown=true;lastAutoHeart=t;if(!sharedScene||t-socialStart<7100)hearts((a.x+b.x)/2,(a.y+b.y)/2-4,10,'kiss',sharedScene?seededRandom(sharedScene.id+':kiss'):Math.random,sharedScene?Math.max(0,t-socialStart-3600):0);
   [0,1].forEach(i=>{glowFish(i,1700)});
   $('fishMood').textContent=isRomanticNight()?'Ay ışığında bir öpücük. ♡':'Minik bir öpücük, kocaman bir sevgi. ♡';
  }
 }
 if(socialMode==='heart'&&!heartComplete&&t-socialStart>=curveEntry+curveDuration-120){
  heartComplete=true;lastAutoHeart=t;hearts(50,48,10,'heart');
 }
}
// Keep both bodies distinct as they meet, overtake or turn. Work in real pixels.
function keepFishApart(){
 const a=fishPos[0],b=fishPos[1],w=stageSize.w/100,h=stageSize.h/100;
 const spacing=!mode&&socialMode==='hug'?Math.max(56,Math.min(getKissDistance()*.72,stageSize.w*.145)):Math.max(62,Math.min(123,stageSize.w*.15));
 for(let pass=0;pass<2;pass++){
  let dx=(a.x-b.x)*w,dy=(a.y-b.y)*h,d=Math.hypot(dx,dy);
  if(d>=spacing)break;
  if(d<.01){dx=1;dy=0;d=1}
  const nx=dx/d,ny=dy/d,shift=(spacing-d)*.52;
  a.x=clamp(a.x+nx*shift/w,18,82);a.y=clamp(a.y+ny*shift/h,26,73);
  b.x=clamp(b.x-nx*shift/w,18,82);b.y=clamp(b.y-ny*shift/h,26,73);
  const approach=((a.vx-b.vx)*w*nx+(a.vy-b.vy)*h*ny);
  if(approach<0){const correction=-approach*.47;
    a.vx+=nx*correction/w;a.vy+=ny*correction/h;b.vx-=nx*correction/w;b.vy-=ny*correction/h;
  }
 }
}
function nearbyLove(t){
 if(sharedScene){
  if(mode||!['follow','glide','orbit'].includes(socialMode)||sharedScene.nearShown||t-socialStart<5800)return;
  sharedScene.nearShown=true;lastAutoHeart=t;if(t-socialStart>=9300)return;
  hearts((fishPos[0].x+fishPos[1].x)/2,(fishPos[0].y+fishPos[1].y)/2-5,6,'',seededRandom(sharedScene.id+':near'),Math.max(0,t-socialStart-5800));
  return;
 }
 if(mode==='feed'||(!mode&&(['sleep','surprise','hug','celebrate'].includes(socialMode)||socialMode==='kiss'&&!kissShown)))return;
 const a=fishPos[0],b=fishPos[1],d=Math.hypot((a.x-b.x)*stageSize.w/100,(a.y-b.y)*stageSize.h/100);
 const threshold=Math.min(235,Math.max(105,stageSize.w*.25));
 const close=d<=threshold;
 if(close&&!nearLast)nearSince=t;
 if(close&&t-lastAutoHeart>7500&&(!nearLast||t-nearSince>650)){
  lastAutoHeart=t;hearts((a.x+b.x)/2,(a.y+b.y)/2-5,6);
  [0,1].forEach(i=>{glowFish(i,1400)});
 }
 nearLast=close;if(!close)nearSince=0;
}
function clearMeal(){
 const layer=$('mealLayer');if(layer)layer.replaceChildren();
 [0,1].forEach(i=>$('fish'+i).classList.remove('fish-eating','fish-waiting','fish-nibble'));meal=null;specialCaption='';
}
function startMeal(ids,t){
 hidePairEffects();clearMeal();
 const both=ids.length===2,left=sharedScene?1:fishPos[1].x<=fishPos[0].x?1:0,center=both?50:sharedScene?(ids[0]===1?36:64):clamp(fishPos[ids[0]].x,25,75);
 const gap=(getKissDistance()+26)/stageSize.w*50;
 const goals=[0,1].map(i=>both?trackGoal(center+(i===left?-gap:gap),42+(i===0?.5:0),i===left?1:-1):trackGoal(i===ids[0]?center:clamp(center+(center<50?28:-28),18,82),i===ids[0]?42:57,i===ids[0]?(fishPos[i].face||1):undefined));
 const first=both?(sharedScene?1:pixelDistance(fishPos[0],goals[0])<pixelDistance(fishPos[1],goals[1])?0:1):ids[0];
 meal={ids,both,first,goals,start:t,phase:'approach',firstAt:0,eatAt:0,eaten:0,particles:[],starts:fishPos.map(f=>({x:f.x,y:f.y})),lastNibble:-1};
 const layer=$('mealLayer');
 ids.forEach(i=>{
  const g=goals[i],noseX=g.x+g.face*noseOffset(i)/stageSize.w*100;
  for(let j=0;j<6;j++){const el=document.createElement('i');el.className='meal-pellet';el.style.setProperty('--s',(4.5+(j%3)*1.5)+'px');layer.append(el);meal.particles.push({el,i,j,x:noseX+g.face*(1.1+(j%3)*.9),y:g.y+.4+(j-2.5)*.75,drift:(j%3-1)*.9,consumed:false})}
 });
 activeFish=ids;mode='feed';specialUntil=t+16000;activityCaption(both?'Birlikte sofraya gidiyorlar…':'Minik ziyafet zamanı.');
}
function mealGoals(t){
 const m=meal;if(!m)return null;
 return m.goals.map((goal,i)=>{
  if(!m.ids.includes(i))return goal;
  if(m.both&&i!==m.first&&t-m.start<1150)return trackGoal(m.starts[i].x,m.starts[i].y,goal.face);
  if(m.phase==='eating'){const beat=(t-m.eatAt)%520/520,peck=Math.max(0,Math.sin(beat*Math.PI*2))*.6;return {...goal,x:goal.x+goal.face*peck,y:goal.y-Math.sin(beat*Math.PI)*.16}}
  return goal;
 });
}
function beginEating(t){
 const m=meal;if(!m||m.phase==='eating')return;m.phase='eating';m.eatAt=t;
 m.ids.forEach(i=>{$('fish'+i).classList.remove('fish-waiting');$('fish'+i).classList.add('fish-eating')});
 activityCaption(m.both?'Birlikte başladılar, afiyet olsun! ♡':fishName(m.ids[0])+' afiyetle yiyor.');
 if(m.both){hearts(50,36,4,'meal');lastAutoHeart=t}
}
function updateMeal(t){
 const m=meal;if(!m)return;
 const arrived=m.ids.filter(i=>pixelDistance(fishPos[i],m.goals[i])<17&&Math.hypot(fishPos[i].vx,fishPos[i].vy)<5.5);
 if(m.phase==='approach'||m.phase==='wait'){
  if(m.both&&(sharedScene?t-m.start>=2600:arrived.length>=1)&&!m.firstAt){m.firstAt=sharedScene?m.start+2600:t;m.phase='wait';const waiting=sharedScene?m.first:arrived.includes(m.first)?m.first:arrived[0];$('fish'+waiting).classList.add('fish-waiting');activityCaption(fishName(waiting)+' geldi; '+fishName(1-waiting)+(waiting===0?'’ı':'’i')+' bekliyor. ♡')}
  if(sharedScene?t-m.start>=5200:((arrived.length===m.ids.length&&(!m.both||t-m.firstAt>=1000))||(reduceMotion&&t-m.start>2100)||t-m.start>10000))beginEating(sharedScene?m.start+5200:t);
 }
 for(const p of m.particles){
  if(p.consumed)continue;
  const fall=clamp((t-m.start-p.j*85)/1250,0,1),smooth=1-Math.pow(1-fall,2);
  let x=p.x+p.drift*(1-smooth)+Math.sin(t*.0017+p.j)*.12,y=24+(p.y-24)*smooth+Math.sin(t*.002+p.j)*.18;
  if(m.phase==='eating'){
   const age=t-m.eatAt-p.j*500;
   if(age>=0){const point=nosePoint(p.i),progress=clamp(age/250,0,1);x=x+(point.x-x)*progress;y=y+(point.y-y)*progress;p.el.style.opacity=String(1-progress*.83);
    if(progress>=1){p.consumed=true;p.el.remove();m.eaten++;continue}
   }
  }
  positionEffect(p.el,x,y);
 }
 if(m.phase==='eating'){
  const beat=Math.floor((t-m.eatAt)/500);
  if(beat!==m.lastNibble&&beat>=0&&beat<6){m.lastNibble=beat;m.ids.forEach(i=>{const n=nosePoint(i);ripple(n.x/100,n.y/100);nibbleFish(i)})}
  if(t-m.eatAt>=3300){m.phase='finished';m.ids.forEach(i=>$('fish'+i).classList.remove('fish-eating','fish-nibble'));activityCaption(m.both?'Birlikte doyup birbirlerine gülümsediler. ♡':'Minik balığımız doydu.');if(!sharedScene)specialUntil=Math.min(specialUntil,t+1200)}
 }
}
function resumeClock(t){
 if(!suspendedAt)return;const dt=Math.max(0,t-suspendedAt);suspendedAt=0;
 if(tankReady&&tankClockOffset!==null){visualKey='';sharedScene=null;previewUntil=0;mode='';specialUntil=0;clearMeal();hidePairEffects();danceTrails.forEach(tr=>tr.splice(0));nextBubble=t+800;return;}
 if(sociableSince){socialStart+=dt;socialEnd+=dt}if(occasionCooldownUntil)occasionCooldownUntil+=dt;
 if(specialUntil)specialUntil+=dt;
 if(gift){gift.created+=dt;if(gift.revealAt)gift.revealAt+=dt}
 if(sleepPair?.at)sleepPair.at+=dt;if(hugPair?.at)hugPair.at+=dt;
 if(meal){meal.start+=dt;if(meal.firstAt)meal.firstAt+=dt;if(meal.eatAt)meal.eatAt+=dt}
 lastGoal+=dt;nextBubble=t+800;nearSince=0;occasionReadyAt=0;danceTrails.forEach(tr=>tr.splice(0));
}
function shouldRenderStage(){return !document.hidden&&!document.body.classList.contains('locked')&&$('home').classList.contains('active')&&stageInView}
function refreshStageLoop(){
 const wanted=shouldRenderStage();
 if(wanted&&!stageRunning){
  stageRunning=true;aquarium.dataset.stageRunning='true';resizeStage();lastFrame=performance.now();nextFrameAt=0;rafPrevious=0;perfWindowStart=0;lastWaterDraw=0;
  if(!rafId)rafId=requestAnimationFrame(animate);queueSpriteBake();if(tankAuth())runTankSync();
 }else if(!wanted&&stageRunning){
  stageRunning=false;aquarium.dataset.stageRunning='false';if(rafId)cancelAnimationFrame(rafId);rafId=0;
  if(!suspendedAt)suspendedAt=performance.now();
  // Release transient graphics; a returning device resumes the authoritative scene and current phase.
  ripples.length=0;floating.length=0;danceTrails.forEach(tr=>tr.splice(0));$('particles').replaceChildren();if(stageCtx)stageCtx.clearRect(0,0,stageSize.w,stageSize.h);waterDirty=false;
 }
}
function animate(t){
 rafId=0;if(!stageRunning||!shouldRenderStage()){refreshStageLoop();return}
 const gap=rafPrevious?t-rafPrevious:0;rafPrevious=t;
 const interval=1000/graphics.fps;
 if(nextFrameAt&&t+.5<nextFrameAt){frameTelemetry(t,gap,0,false);rafId=requestAnimationFrame(animate);return}
 nextFrameAt=nextFrameAt?Math.max(nextFrameAt+interval,t+interval*.25):t+interval;
 const begin=performance.now(),elapsed=clamp((t-lastFrame)/1000,0,.13);lastFrame=t;
 resumeClock(t);const live=tankReady&&tankClockOffset!==null;if(live)syncSharedMotion(t);maybeOccasion(t);let active=t<specialUntil;
 if(!active&&mode){if(mode==='feed')clearMeal();mode='';if(!live)startSocial(t,nextSocial());}
 const pairGoals=!active?socialGoals(t):mode==='feed'&&meal?mealGoals(t):null;
 fishPos.forEach((f,i)=>{
  const o=fishPos[1-i];let goal=pairGoals?pairGoals[i]:{...f.goal};if(active&&activeFish.includes(i)&&mode!=='feed'){
   if(mode==='love'||mode==='play'){goal={x:50+(i===0?-11:11),y:45+(i===0?-2:5)};if(mode==='play'){goal.x+=Math.sin((sharedScene?t-sharedScene.start:t)*.0017+i*1.1)*8;goal.y+=Math.cos((sharedScene?t-sharedScene.start:t)*.0018+i)*6}}
   else if(mode==='feed')goal={x:clamp(target.x+(i===0?-6:6),19,81),y:target.y+i*4};else goal={x:clamp(target.x+(i===0?-7:7),19,81),y:clamp(target.y+(i===0?-3:4),28,68)};
  }else if(active&&mode!=='feed'&&!state.light&&!activeFish.includes(i)){goal={x:f.x,y:f.y}}
  const w=stageSize.w/100,h=stageSize.h/100,dx=goal.x-f.x,dy=goal.y-f.y,dist=Math.hypot(dx*w,dy*h);
  const hunger=state.fish[i].h<45?.80:1,nightFactor=isRomanticNight()&&!active?.86:1;
  const swimPulse=.84+.16*Math.sin(f.phase*.49+i*1.8),pace=(active?clamp(stageSize.w*.15,55,150):clamp(stageSize.w*.091,38,92))*nightFactor*hunger*swimPulse;
  const approach=Math.min(1,dist/Math.max(25,stageSize.w*.05));let vx=dx*w/Math.max(1,dist)*pace*approach/w,vy=dy*h/Math.max(1,dist)*pace*approach/h;
  if(goal.track){vx=(goal.vx||0)+dx*1.72;vy=(goal.vy||0)+dy*1.72}
  // Swimming has momentum, with gentle anticipatory avoidance measured in real pixels.
  const ax=(f.x-o.x)*w,ay=(f.y-o.y)*h,d=Math.hypot(ax,ay),hugging=!mode&&socialMode==='hug';
  const minD=hugging?Math.max(56,Math.min(getKissDistance()*.72,stageSize.w*.145)):Math.max(62,Math.min(stageSize.w*.15,123));
  if(d<minD+14&&d>1){const k=Math.pow(clamp(1-d/(minD+14),0,1),1.4)*48;vx+=ax/d*k/w;vy+=ay/d*k/h}
  if(!reduceMotion){const sway=goal.track?.18:1;vy+=Math.sin(t*.0015+f.wander+i*.7)*.67*sway;vx+=Math.cos(t*.0011+f.wander)*.32*sway;}
  const limit=goal.track?clamp(stageSize.w*.24,96,185)*(isRomanticNight()?.86:1):pace*1.16;
  const projected=Math.hypot(vx*w,vy*h);if(projected>limit){vx*=limit/projected;vy*=limit/projected}
  const response=1-Math.exp(-elapsed*(goal.track?4.2:2.25));
  f.vx+=(vx-f.vx)*response;f.vy+=(vy-f.vy)*response;
  if(!reduceMotion){f.x+=f.vx*elapsed;f.y+=f.vy*elapsed}
  f.x=clamp(f.x,18,82);f.y=clamp(f.y,26,73);if(f.x<=18&&f.vx<0||f.x>=82&&f.vx>0)f.vx*=.3;
  // Direction hysteresis prevents a fish twitching when it hovers. Turns take ~0.55 s.
  const desiredFace=goal.face||((Math.abs(f.vx*w)>9)?Math.sign(f.vx):f.face);
  if(f.yaw===undefined)f.yaw=f.face===1?0:Math.PI;
  if(desiredFace!==f.face){if(goal.face||f.turnCandidate===desiredFace&&t-(f.turnCandidateAt||0)>140){f.face=desiredFace;f.turnCandidate=0}else if(f.turnCandidate!==desiredFace){f.turnCandidate=desiredFace;f.turnCandidateAt=t}}
  else f.turnCandidate=0;
  const yawTarget=f.face===1?0:Math.PI,maxTurn=elapsed*Math.PI/0.58;
  f.yaw+=clamp(yawTarget-f.yaw,-maxTurn,maxTurn);f.flip=Math.cos(f.yaw);
  const desiredPitch=goal.pitch??(goal.face?clamp(f.vy*h*.22,-8,8)*f.face:clamp(Math.atan2(f.vy*h,Math.max(9,Math.abs(f.vx*w)))*180/Math.PI,-18,18)*f.face);
  f.angle+=(desiredPitch-f.angle)*(1-Math.exp(-elapsed*3.1));
  const depth=.87+(f.y-27)/145+Math.sin(t*.0008+i*2)*.012;
  f.depth+=(depth-f.depth)*(1-Math.exp(-elapsed*1.5));
  const swimmingSpeed=Math.hypot(f.vx*w,f.vy*h);
  f.phase+=elapsed*((!mode&&socialMode==='sleep'&&sleepPair?.settled?1.1:!mode&&socialMode==='hug'&&hugPair?.settled?1.9:3.7)+Math.min(6,swimmingSpeed*.064));

 });
 if(t>=nextBubble&&state.air&&!reduceMotion&&graphicsTier!=='minimal'){nextBubble=t+(graphicsTier==='lite'?2600:graphicsTier==='balanced'?1600:900)+Math.random()*1900;let i=Math.random()<.5?0:1,f=fishPos[i];floating.push({x:(f.x+f.face*5)*stageSize.w/100,y:(f.y-3)*stageSize.h/100,start:t,life:2.8+Math.random()*1.6,size:2+Math.random()*3,phase:Math.random()*6});}
 if(!reduceMotion)keepFishApart();if(mode==='feed')updateMeal(t);finishDanceEffects(t);nearbyLove(t);sampleDanceTrail(t);pose();
 fishPos.forEach((f,i)=>drawFish(f,i,t));
 if(t-lastWaterDraw>=1000/graphics.waterFps){drawWater(t);lastWaterDraw=t;}
 frameTelemetry(t,gap,performance.now()-begin,true);if(stageRunning)rafId=requestAnimationFrame(animate);
}
pose();
for(let i=0;i<22;i++){let b=document.createElement('span');b.className='bubble';b.style.setProperty('--x',(5+Math.random()*90)+'%');b.style.setProperty('--sz',(3+Math.random()*11)+'px');b.style.setProperty('--dur',(5+Math.random()*9)+'s');b.style.setProperty('--delay',(-Math.random()*14)+'s');b.style.setProperty('--drift',((Math.random()-.5)*55)+'px');$('bubbles').append(b)}
// Fantasy night ambience: individually timed stars, drifting hearts and moon rays.
for(let i=0;i<32;i++){
 const star=document.createElement('i');star.className='night-star'+(i%8===0?' large':'');
 star.style.setProperty('--x',(6+(i*37.73)%88)+'%');star.style.setProperty('--y',(12+(i*23.41)%67)+'%');
 star.style.setProperty('--dur',(2.6+i%6*.63)+'s');star.style.setProperty('--delay',(-i*.73)+'s');star.style.setProperty('--sz',(i%8===0?4:1.4+i%3*.8)+'px');$('nightStars').append(star);
}
for(let i=0;i<8;i++){
 const mote=document.createElement('i');mote.className='night-heart';mote.textContent=i%3===0?'♡':'♥';
 mote.style.setProperty('--x',(10+i*11.3)+'%');mote.style.setProperty('--y',(40+(i*13)%43)+'%');
 mote.style.setProperty('--sz',(9+i%4*4)+'px');mote.style.setProperty('--dur',(8+i%4*1.6)+'s');mote.style.setProperty('--delay',(-i*2.35)+'s');$('nightFloat').append(mote);
}
// Katmanlı masalsı sevgi efekti: kalp, parıltılar, aura ve yumuşak su halkaları.
function hearts(x,y,n=5,kind='',random=Math.random,age=0){
 const layer=$('particles');if(!layer)return;
 while(layer.childElementCount>=graphics.bursts)layer.firstElementChild.remove();
 const burst=document.createElement('div');burst.className='magic-burst'+(kind?' magic-'+kind:'')+(isRomanticNight()?' magic-night':'');burst.style.left=x+'%';burst.style.top=y+'%';burst.setAttribute('aria-hidden','true');
 const part=(c,t='')=>{const e=document.createElement('span');e.className=c;if(t)e.textContent=t;burst.append(e);return e};
 const center=part('magic-central-heart','♥');center.style.setProperty('--heart-hue','338');
 if(reduceMotion){burst.classList.add('magic-still');layer.append(burst);setTimeout(()=>burst.remove(),1000);return}
 part('magic-halo');part('magic-ring ring-one');if(graphicsTier==='full')part('magic-ring ring-two');
 const hues=[330,348,42,282,188,316], count=Math.min(graphics.hearts,n+5),sparkCount=Math.min(graphics.sparks,n*2+4);
 const sizeScale=Math.min(1,Math.max(.63,stageSize.w/650));
 for(let i=0;i<count;i++){
  const heart=part('magic-mini-heart',i%4===0?'♡':'♥');
  const angle=(Math.PI*2*i/count)+(random()-.5)*.47, radius=(58+random()*95)*sizeScale;
  const dx=Math.cos(angle)*radius, dy=Math.sin(angle)*radius-(24+random()*45)*sizeScale;
  heart.style.setProperty('--mx',dx+'px');heart.style.setProperty('--my',dy+'px');
  heart.style.setProperty('--arc-x',dx*.7+'px');heart.style.setProperty('--arc-y',dy*.55+'px');
  heart.style.setProperty('--s',(12+random()*23)*sizeScale+'px');heart.style.setProperty('--heart-hue',hues[i%hues.length]);
  heart.style.setProperty('--rot',((random()-.5)*90)+'deg');heart.style.setProperty('--delay',(random()*.23)+'s');heart.style.setProperty('--duration',(1.75+random()*.7)+'s');
 }
 for(let i=0;i<sparkCount;i++){
  const spark=part('magic-spark',i%3===0?'✦':i%3===1?'✧':'•');
  const angle=random()*Math.PI*2,r=(40+random()*155)*sizeScale;
  spark.style.setProperty('--mx',Math.cos(angle)*r+'px');spark.style.setProperty('--my',(Math.sin(angle)*r-22*sizeScale)+'px');
  spark.style.setProperty('--delay',(random()*.55)+'s');spark.style.setProperty('--s',(4+random()*12)*sizeScale+'px');
  spark.style.setProperty('--heart-hue',hues[(i+2)%hues.length]);spark.style.setProperty('--duration',(1.3+random()*.9)+'s');
 }
 if(age>0)burst.classList.add('late-burst');burst.style.setProperty('--burst-age',(-Math.min(age,3000)/1000)+'s');layer.append(burst);ripple(x/100,y/100);setTimeout(()=>burst.remove(),Math.max(100,3200-age));
}
function showLove(indices=[0,1]){submitTank('love',indices)}
function feed(choice){submitTank('feed',choice)}
function water(choice){submitTank('water',Number(choice))}
function applySharedEffect(event,age){
 const v=event.value;
 if(event.kind==='love'&&Array.isArray(v)&&age<3500){
  const random=seededRandom(event.id);
  v.forEach(i=>{if(i!==0&&i!==1)return;hearts(fishPos[i].x,fishPos[i].y,8,'',random,age);glowFish(i,Math.max(100,1400-age));});
 }else if(event.kind==='water'&&age<1800){const flash=$('waterFlash');if(flash?.animate)flash.animate([{opacity:0},{opacity:.22},{opacity:0}],{duration:1100,delay:-Math.min(age,1050)});}
 else if(event.kind==='touch'&&v&&age<3500)hearts(v.x,v.y,4,'',seededRandom(event.id),age);
 else if(event.kind==='play'&&age<3500)hearts(50,47,10,'',seededRandom(event.id),age);
}
function syncSharedMotion(t){
 const now=liveNow(t);
 // Each effect uses the server's start time and plays once, including when it is from the other device.
 for(const event of tankEvents){
  if(event.startAt>now||tankSeen.has(event.id))continue;
  tankSeen.add(event.id);if(now<event.endAt)applySharedEffect(event,now-event.startAt);
 }
 if(tankSeen.size>300)tankSeen=new Set(tankEvents.filter(e=>e.startAt<=now).map(e=>e.id));
 let latest=null;
 for(const event of tankEvents)if(sharedPrimary.has(event.kind)&&event.startAt<=now)latest=event;
 const primary=latest&&now<latest.endAt?latest:null;
 if(previewUntil>t&&(!primary||primary.startAt<previewStarted))return;
 previewUntil=0;
 const scene=primary||automaticScene(now);if(!scene)return;
 const start=t-(now-scene.startAt),end=t+(scene.endAt-now);
 if(scene.id===visualKey){if(sharedScene){sharedScene.start=start;sharedScene.end=end;if(mode)specialUntil=end;else{socialStart=start;socialEnd=end;}}return;}
 visualKey=scene.id;sharedScene={...scene,start,end,seed:hashScene(scene.id),auto:!primary};
 aquarium.dataset.liveScene=scene.id;aquarium.dataset.liveKind=scene.kind==='dance'?scene.value:scene.kind;
 clearMeal();hidePairEffects();mode='';specialUntil=0;
 if(scene.kind==='feed'&&Array.isArray(scene.value)&&scene.value.length){startMeal(scene.value,start);specialUntil=end;}
 else if(scene.kind==='touch'&&scene.value){target=scene.value;mode='touch';activeFish=[0,1];specialUntil=end;activityCaption('İki minik kalp dokunuşuna doğru yüzüyor. ♡');}
 else if(scene.kind==='play'){mode='play';activeFish=[0,1];specialUntil=end;activityCaption('Birlikte oyun oynuyorlar. ♡');}
 else if(scene.kind==='occasion')startSocial(start,'celebrate',scene.value);
 else if(scene.kind==='night')startSocial(start,'sleep');
 else startSocial(start,scene.value);
 if(!mode){socialStart=start;socialEnd=end;}
}
let confirmAction=null;function dialog(title,desc,options,onConfirm){$('modalTitle').textContent=title;$('modalText').textContent=desc;const el=$('modalOptions');el.replaceChildren();options.forEach(([value,label],i)=>{let row=document.createElement('label'),input=document.createElement('input'),span=document.createElement('span');input.type='radio';input.name='option';input.value=value;input.checked=i===0;span.textContent=label;row.append(input,span);el.append(row)});confirmAction=onConfirm;$('modal').hidden=false;$('modalConfirm').focus()}
let previousFocus=null;function closeDialog(){ $('modal').hidden=true;confirmAction=null;if(previousFocus)previousFocus.focus() }
$('closeModal').addEventListener('click',closeDialog);$('modal').addEventListener('click',e=>{if(e.target===$('modal'))closeDialog()});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('modal').hidden)closeDialog()});$('modalConfirm').addEventListener('click',()=>{let value=$('modalOptions').querySelector('input:checked')?.value;let fn=confirmAction;closeDialog();if(fn)fn(value)});
function action(a){previousFocus=document.activeElement;switch(a){
 case'feed':dialog('Minik ziyafet','Az miktarda, keyifle. Hangi dostumuzu besleyelim?',[['both','İkisine birden'],['1','Bal Kız'],['0','Küçük Prens']],feed);break;
 case'water':dialog('Suyu tazeleyelim','Kısmi su değişimiyle sanal akvaryumun kalitesini iyileştir.',[['15','%15 kısmi değişim'],['25','%25 kısmi değişim']],water);break;
 case'health':{const good=state.fish.every(f=>f.h>=45&&f.m>=50)&&state.quality>=55&&state.oxygen>=55&&state.temp>=18&&state.temp<=23;dialog('Miniklerin sağlık kontrolü',good?'İştah, hareket ve sanal su dengesi iyi görünüyor.':'Minikler biraz bakım istiyor. Tokluk, su kalitesi, oksijen ve sıcaklık göstergelerine göz at.',[],()=>submitTank('health'));break}
 default:submitTank(a);break;
 }}
document.addEventListener('click',e=>{const btn=e.target.closest('[data-action]');if(btn)action(btn.dataset.action)});
$('danceBtn').addEventListener('click',()=>{
 previousFocus=document.activeElement;
 dialog('Birlikte dans edelim','Bal Kız ve Küçük Prens için bir hareket seç.',[['kiss','♡ Minik öpücük'],['hug','♡ Birbirlerine sarılsınlar'],['orbit','✧ Dairesel dans'],['heart','♥ Kalp dansı'],['follow','Birbirlerini takip etsinler'],['glide','Yan yana süzülsünler'],['sleep','☾ Birlikte uyusunlar'],['surprise','✦ Birbirlerine sürpriz yapsınlar']],choice=>{
  submitTank('dance',choice)
 });
});
$('occasionBtn').addEventListener('click',replayOccasion);
$('loveBtn').addEventListener('click',()=>showLove());$('nightBtn').addEventListener('click',()=>action('night'));
[0,1].forEach(i=>{
 const el=$('fish'+i);
 el.addEventListener('click',e=>{e.stopPropagation();showLove([i]);if(e.detail>0&&document.activeElement===el)el.blur()});
 el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!e.repeat)showLove([i])}});
 el.addEventListener('dragstart',e=>e.preventDefault());
});
aquarium.addEventListener('click',e=>{if(e.target.closest('button,.fish,.stage-header,.stage-bottom'))return;let r=aquarium.getBoundingClientRect();submitTank('touch',{x:clamp((e.clientX-r.left)/r.width*100,20,80),y:clamp((e.clientY-r.top)/r.height*100,30,66)})});
$('temperature').addEventListener('input',e=>{tempDraft=Number(e.target.value);$('tempLabel').textContent=tempDraft+'°C'});
$('temperature').addEventListener('change',e=>{const wanted=Number(e.target.value);tempDraft=null;render();submitTank('temperature',wanted)});
document.querySelectorAll('.theme-card').forEach(b=>b.addEventListener('click',()=>{submitTank('theme',b.dataset.theme);aquarium.scrollIntoView({behavior:'smooth',block:'nearest'})}));
function tab(name){if(!['home','memories','calendar'].includes(name))name='home';document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id===name));document.querySelectorAll('.nav-btn[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===name);b.setAttribute('aria-current',b.dataset.tab===name?'page':'false')});window.scrollTo({top:0,behavior:'smooth'});if(name==='home'&&tankAuth())runTankSync()}
document.querySelectorAll('.nav-btn[data-tab]').forEach(b=>b.addEventListener('click',()=>{tab(b.dataset.tab);history.replaceState(null,'','#'+b.dataset.tab)}));document.querySelector('.brand').addEventListener('click',()=>tab('home'));window.addEventListener('hashchange',()=>tab(location.hash.slice(1)));tab(location.hash.slice(1));
$('careLink').addEventListener('click',()=>$('care').scrollIntoView({behavior:'smooth'}));
$('fullscreen').addEventListener('click',()=>{if(document.fullscreenElement)document.exitFullscreen?.();else if(document.documentElement.requestFullscreen)document.documentElement.requestFullscreen().catch(()=>toast('Tarayıcı tam ekranı desteklemiyor.'));else toast('Tarayıcı tam ekranı desteklemiyor.')});
// Older browser-local notes stay on this device until explicitly reshared.
window.aquariumLocalNotes=()=>Array.isArray(state.notes)?state.notes.slice():[];
window.removeAquariumLocalNote=id=>{state.notes=state.notes.filter(n=>n.id!==id);persist();};
setInterval(()=>{if(!document.hidden)render()},30000);
window.addEventListener('pagehide',()=>{persist();stageInView=false;refreshStageLoop()});
window.addEventListener('pageshow',()=>{stageInView=true;refreshStageLoop()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)render();refreshStageLoop()});
window.addEventListener('aquarium:unlock',refreshStageLoop);window.addEventListener('aquarium:lock',refreshStageLoop);
new MutationObserver(refreshStageLoop).observe($('home'),{attributes:true,attributeFilter:['class']});
if('IntersectionObserver' in window){stageInView=false;new IntersectionObserver(entries=>{const visible=entries.some(e=>e.isIntersecting);if(visible!==stageInView){stageInView=visible;refreshStageLoop()}},{rootMargin:'0px',threshold:0}).observe(aquarium)}
$('graphicsMode').addEventListener('change',e=>graphicsChoice(e.target.value));updateGraphicsLabel();
render();refreshStageLoop();
