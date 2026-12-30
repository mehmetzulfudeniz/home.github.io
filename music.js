'use strict';
(()=>{
const $=id=>document.getElementById(id), a=$('aquariumAudio'), endpoint='https://prens-bal-kiz-muzik.mehmetzulfudeniz.chatgpt.site/', builtin={id:'iki-kalp',title:'İki Kalp · Akvaryum Teması'};
const localKey='prens-bal-music-v2';let prefs={volume:.4,track:'iki-kalp'},items=[builtin],revision='',current='',enabled=false,localFile=null,localUrl=null,pollTimer=null,pollFailures=0,unlocked=false,primed=false,autoPending=false,userPaused=false,liveLabel='Canlı müzik';
try{prefs={...prefs,...JSON.parse(localStorage.getItem(localKey)||'{}')}}catch{}
prefs.volume=Math.max(0,Math.min(1,Number(prefs.volume)||0));a.volume=prefs.volume;$('musicVolume').value=prefs.volume;
function save(){try{localStorage.setItem(localKey,JSON.stringify(prefs))}catch{}}
function name(x){return x?.id==='iki-kalp'?builtin.title:x?.title||'Müzik kapalı'}
function url(x){return x.id==='iki-kalp'?'assets/iki-kalp.mp3':endpoint+'audio/'+x.id+'.'+x.ext}
function err(text){$('musicError').textContent=text}
function status(){const el=$('musicStatus');el.textContent=autoPending&&unlocked?'Müzik ilk dokunuşta başlar':liveLabel}
function chooseCurrent(){return items.find(x=>x.id===prefs.track)||items[0]}
function primeForLogin(){
 if(unlocked||primed||!items.length)return;
 // A real form submission is the user gesture. Prime quietly until authentication succeeds.
 primed=true;a.muted=true;
 if(!a.src)select(chooseCurrent(),false);
 if(a.src)Promise.resolve(a.play()).catch(()=>{});
}
function cancelPrime(){
 if(!unlocked){primed=false;enabled=false;autoPending=false;a.pause();a.muted=false;status();render()}
}
function openMusicSession(){
 unlocked=true;primed=false;userPaused=false;enabled=true;autoPending=true;a.muted=false;status();
 if(items.length||localFile)play(true);else{autoPending=false;status()}
}
function closeMusicSession(){
 unlocked=false;primed=false;enabled=false;autoPending=false;userPaused=false;a.pause();a.muted=false;status();render();
}
window.aquariumMusic={prime:primeForLogin,unlock:openMusicSession,lock:closeMusicSession,cancel:cancelPrime};
function render(){const x=(current==='local'?localFile:null)||items.find(x=>x.id===current)||items[0];$('musicTitle').textContent=x?name(x):'Canlı liste boş';$('musicPlay').textContent=a.paused?'▶':'Ⅱ';$('musicPlay').setAttribute('aria-label',a.paused?'Müziği başlat':'Müziği duraklat');const tracks=$('musicTracks');tracks.replaceChildren();if(!items.length&&!localFile){let p=document.createElement('p');p.textContent='Şu anda yayında müzik yok.';tracks.append(p)}for(let t of [...items,...(localFile?[localFile]:[])]){let b=document.createElement('button');b.className='music-track'+(t.id===current?' selected':'');let txt=document.createElement('span');txt.textContent=name(t);b.append(document.createTextNode(t.id===current&&!a.paused?'♫':'♪'),txt);b.onclick=()=>{userPaused=false;enabled=true;autoPending=false;select(t,true)};tracks.append(b)}}
async function play(auto=false){
 if(!unlocked||document.body.classList.contains('locked'))return;
 if(!a.src){const x=chooseCurrent();if(!x){autoPending=false;status();return}select(x,false)}
 try{a.muted=false;await a.play();if(!unlocked||userPaused){a.pause();return}enabled=true;autoPending=false;err('')}
 catch{if(!unlocked||userPaused)return;autoPending=true;err('Tarayıcı otomatik sesi engelledi. İlk dokunuşunda müzik başlayacak.')}
 status();render();
}
function select(x,doPlay){if(!x)return;const wanted=x.id==='local'?localUrl:url(x);if(current!==x.id||a.getAttribute('src')!==wanted){a.pause();current=x.id;if(x.id!=='local'){prefs.track=x.id;save()}a.src=wanted;a.load()}render();if(doPlay&&unlocked&&!userPaused)play(true)}
function move(delta){const l=items;if(!l.length)return;const i=l.findIndex(t=>t.id===current);select(l[((i<0?0:i)+delta+l.length)%l.length],enabled&&!a.paused)}
function schedule(ms){clearTimeout(pollTimer);pollTimer=setTimeout(sync,ms)}
async function sync(){try{const r=await fetch(endpoint+'playlist.json',{cache:'no-store'});if(!r.ok)throw Error();const m=await r.json();if(m.version!==1||!Array.isArray(m.items))throw Error();pollFailures=0;liveLabel='Canlı liste · güncel';status();const next=m.items.filter(x=>x&&((x.id==='iki-kalp')||(/^[0-9a-f]{32}$/.test(x.id)&&['mp3','m4a','ogg','wav'].includes(x.ext)&&typeof x.title==='string')));if(m.revision!==revision){const playing=enabled&&unlocked&&!userPaused;revision=m.revision;items=next;if(current!=='local'&&!items.some(x=>x.id===current)){if(items.length)select(items.find(x=>x.id===prefs.track)||items[0],playing);else{a.pause();a.removeAttribute('src');a.load();current='';autoPending=false;status();}}render()}}catch{pollFailures++;liveLabel='Canlı bağlantı bekleniyor';status();}finally{schedule(Math.min(90000,8000*Math.max(1,pollFailures)))}}
$('musicPlay').onclick=()=>{if(a.paused){userPaused=false;enabled=true;autoPending=false;play()}else{userPaused=true;enabled=false;autoPending=false;a.pause();status();render()}};
// Browsers may reject autoplay on a restored session or after a long network login.
// Retry only on a real first interaction, never re-enable music after a manual pause.
function retryAutoplay(e){if(!unlocked||userPaused||!autoPending||document.body.classList.contains('locked')||e.target?.closest?.('#musicPlay,#lockSite,#musicList,#musicNav'))return;if(!items.length&&!localFile)return;play(true)}
document.addEventListener('pointerdown',retryAutoplay,{capture:true,passive:true});
document.addEventListener('keydown',retryAutoplay,{capture:true});
$('musicPrev').onclick=()=>move(-1);$('musicNext').onclick=()=>move(1);
$('musicVolume').oninput=e=>{prefs.volume=Number(e.target.value);a.volume=prefs.volume;save()};
function open(){$('musicModal').hidden=false;render();$('musicClose').focus()}
function close(){$('musicModal').hidden=true}
$('musicList').onclick=open;$('musicNav').onclick=open;$('musicClose').onclick=close;$('musicModal').onclick=e=>{if(e.target===$('musicModal'))close()};document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
$('localMusic').onchange=e=>{let f=e.target.files[0];if(!f)return;if(localUrl)URL.revokeObjectURL(localUrl);localUrl=URL.createObjectURL(f);localFile={id:'local',title:f.name.replace(/\.[^.]+$/,'')};userPaused=false;enabled=true;autoPending=false;select(localFile,true);err('Bu müzik yalnızca bu cihazda dinlenir.')};
a.onplay=()=>{if(unlocked){autoPending=false;status()}render()};a.onpause=render;a.onended=()=>{if(!unlocked||userPaused)return;if(enabled&&current==='local'){a.currentTime=0;play()}else if(enabled&&items.length){const i=items.findIndex(x=>x.id===current);select(items[(i+1)%items.length],true)}};a.onerror=()=>{err('Bu parça çalınamadı. Başka bir parça seçebilirsin.');render()};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});
select(items[0],false);sync();if(!document.body.classList.contains('locked'))openMusicSession();
})();
