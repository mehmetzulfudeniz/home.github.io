'use strict';
(()=>{
const $=id=>document.getElementById(id), a=$('aquariumAudio'), endpoint='https://prens-bal-kiz-muzik.mehmetzulfudeniz.chatgpt.site/', builtin={id:'iki-kalp',title:'İki Kalp · Akvaryum Teması'};
const localKey='prens-bal-music-v2';let prefs={volume:.4,track:'iki-kalp'},items=[builtin],revision='',current='',enabled=false,localFile=null,localUrl=null,pollTimer=null,pollFailures=0;
try{prefs={...prefs,...JSON.parse(localStorage.getItem(localKey)||'{}')}}catch{}
prefs.volume=Math.max(0,Math.min(1,Number(prefs.volume)||0));a.volume=prefs.volume;$('musicVolume').value=prefs.volume;
function save(){try{localStorage.setItem(localKey,JSON.stringify(prefs))}catch{}}
function name(x){return x?.id==='iki-kalp'?builtin.title:x?.title||'Müzik kapalı'}
function url(x){return x.id==='iki-kalp'?'assets/iki-kalp.mp3':endpoint+'audio/'+x.id+'.'+x.ext}
function err(text){$('musicError').textContent=text}
function render(){const x=(current==='local'?localFile:null)||items.find(x=>x.id===current)||items[0];$('musicTitle').textContent=x?name(x):'Canlı liste boş';$('musicPlay').textContent=a.paused?'▶':'Ⅱ';$('musicPlay').setAttribute('aria-label',a.paused?'Müziği başlat':'Müziği duraklat');const tracks=$('musicTracks');tracks.replaceChildren();if(!items.length&&!localFile){let p=document.createElement('p');p.textContent='Şu anda yayında müzik yok.';tracks.append(p)}for(let t of [...items,...(localFile?[localFile]:[])]){let b=document.createElement('button');b.className='music-track'+(t.id===current?' selected':'');let txt=document.createElement('span');txt.textContent=name(t);b.append(document.createTextNode(t.id===current&&!a.paused?'♫':'♪'),txt);b.onclick=()=>{enabled=true;select(t,true)};tracks.append(b)}}
async function play(){if(!a.src){const x=items.find(x=>x.id===prefs.track)||items[0];if(!x)return;select(x,false)}try{await a.play();enabled=true;err('')}catch{err('Tarayıcı müziği otomatik başlatamadı. Oynat düğmesine tekrar dokun.')}render()}
function select(x,doPlay){if(!x)return;const wanted=x.id==='local'?localUrl:url(x);if(current!==x.id||a.getAttribute('src')!==wanted){a.pause();current=x.id;if(x.id!=='local'){prefs.track=x.id;save()}a.src=wanted;a.load()}render();if(doPlay)play()}
function move(delta){const l=items;if(!l.length)return;const i=l.findIndex(t=>t.id===current);select(l[((i<0?0:i)+delta+l.length)%l.length],enabled&&!a.paused)}
function schedule(ms){clearTimeout(pollTimer);pollTimer=setTimeout(sync,ms)}
async function sync(){try{const r=await fetch(endpoint+'playlist.json',{cache:'no-store'});if(!r.ok)throw Error();const m=await r.json();if(m.version!==1||!Array.isArray(m.items))throw Error();pollFailures=0;$('musicStatus').textContent='Canlı liste · güncel';const next=m.items.filter(x=>x&&((x.id==='iki-kalp')||(/^[0-9a-f]{32}$/.test(x.id)&&['mp3','m4a','ogg','wav'].includes(x.ext)&&typeof x.title==='string')));if(m.revision!==revision){const playing=enabled;revision=m.revision;items=next;if(current!=='local'&&!items.some(x=>x.id===current)){if(items.length)select(items.find(x=>x.id===prefs.track)||items[0],playing);else{a.pause();a.removeAttribute('src');a.load();current='';}}render()}}catch{pollFailures++;$('musicStatus').textContent='Canlı bağlantı bekleniyor';}finally{schedule(Math.min(90000,8000*Math.max(1,pollFailures)))}}
$('musicPlay').onclick=()=>{if(a.paused){enabled=true;play()}else{enabled=false;a.pause();render()}};
$('musicPrev').onclick=()=>move(-1);$('musicNext').onclick=()=>move(1);
$('musicVolume').oninput=e=>{prefs.volume=Number(e.target.value);a.volume=prefs.volume;save()};
function open(){$('musicModal').hidden=false;render();$('musicClose').focus()}
function close(){$('musicModal').hidden=true}
$('musicList').onclick=open;$('musicNav').onclick=open;$('musicClose').onclick=close;$('musicModal').onclick=e=>{if(e.target===$('musicModal'))close()};document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
$('localMusic').onchange=e=>{let f=e.target.files[0];if(!f)return;if(localUrl)URL.revokeObjectURL(localUrl);localUrl=URL.createObjectURL(f);localFile={id:'local',title:f.name.replace(/\.[^.]+$/,'')};enabled=true;select(localFile,true);err('Bu müzik yalnızca bu cihazda dinlenir.')};
a.onplay=render;a.onpause=render;a.onended=()=>{if(enabled&&current==='local'){a.currentTime=0;play()}else if(enabled&&items.length){const i=items.findIndex(x=>x.id===current);select(items[(i+1)%items.length],true)}};a.onerror=()=>{err('Bu parça çalınamadı. Başka bir parça seçebilirsin.');render()};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});
select(items[0],false);sync();
})();
