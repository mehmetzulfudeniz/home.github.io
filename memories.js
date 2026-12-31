'use strict';
(()=>{
const $=id=>document.getElementById(id),apiRoot='https://prens-bal-kiz-muzik.mehmetzulfudeniz.chatgpt.site/api/memory',sessionKey='bal-prens-private-session-v1';
const people={bal:{name:'Bal Kız',image:'assets/bal.webp'},prens:{name:'Küçük Prens',image:'assets/prens.webp'}};
let cameraStream=null,cameraJob=0,photoPreparing=false;
let token='',expires=0,items=[],cursor=null,photoData='',previewJob=0,loading=false,saving=false,stamp='',loginBusy=false,expiryTimer=0,photoCache=new Map(),sessionGeneration=0;
function stored(){try{return JSON.parse(sessionStorage.getItem(sessionKey)||'null')}catch{return null}}
function setSession(data){token=data.token;expires=data.expires;try{sessionStorage.setItem(sessionKey,JSON.stringify(data))}catch{}}
function gateStatus(message){$('gateStatus').textContent=message}
function memoryStatus(message,error=false){$('memoryStatus').textContent=message;$('memoryStatus').classList.toggle('error',error)}
function displayGate(message=''){sessionGeneration++;clearTimeout(expiryTimer);token='';expires=0;try{sessionStorage.removeItem(sessionKey)}catch{};document.body.classList.add('locked');window.dispatchEvent(new Event('aquarium:lock'));$('entryGate').hidden=false;$('gatePassword').value='';$('gatePassword').type='password';$('gateReveal').textContent='Göster';$('gateReveal').setAttribute('aria-label','Şifreyi göster');if(window.aquariumMusic)window.aquariumMusic.lock();else $('aquariumAudio').pause();$('modal').hidden=true;$('musicModal').hidden=true;items=[];cursor=null;stamp='';$('notes').replaceChildren();$('legacyNotes').replaceChildren();$('moreNotes').hidden=true;$('noteInput').value='';$('memoryForm').reset();clearPhoto();for(const url of photoCache.values())URL.revokeObjectURL(url);photoCache.clear();gateStatus(message);$('gatePassword').focus({preventScroll:true})}
function unlock(){const generation=++sessionGeneration;document.body.classList.remove('locked');$('entryGate').hidden=true;window.aquariumMusic?.unlock();window.dispatchEvent(new Event('aquarium:unlock'));gateStatus('');$('gatePassword').value='';clearTimeout(expiryTimer);expiryTimer=setTimeout(()=>{if(generation===sessionGeneration)displayGate('Oturumun sona erdi. Yeniden giriş yap.')},Math.max(0,expires-Date.now()));if($('memories').classList.contains('active'))loadNotes();$('dayCount').scrollIntoView({block:'nearest'});}
async function request(path,opts={}){
 const generation=sessionGeneration;const headers=new Headers(opts.headers||{});if(token)headers.set('Authorization','Bearer '+token);
 const res=await fetch(apiRoot+path,{...opts,headers,cache:'no-store',credentials:'omit',redirect:'error'});
 if(res.status===401&&path!=='/login'){if(generation===sessionGeneration)displayGate('Oturumun sona erdi. Yeniden giriş yap.');throw new Error('Oturum sona erdi.')}
 if(!res.ok){let data;try{data=await res.json()}catch{}throw new Error(data?.error||'Bağlantı kurulamadı. Lütfen tekrar dene.')}
 return res;
}
window.aquariumPrivate={request,isUnlocked:()=>!!token&&!document.body.classList.contains('locked')};
$('gateReveal').onclick=()=>{const show=$('gatePassword').type==='password';$('gatePassword').type=show?'text':'password';$('gateReveal').textContent=show?'Gizle':'Göster';$('gateReveal').setAttribute('aria-label',show?'Şifreyi gizle':'Şifreyi göster')};
$('gateForm').addEventListener('submit',async e=>{
 e.preventDefault();if(loginBusy)return;loginBusy=true;window.aquariumMusic?.prime();$('gateEnter').disabled=true;gateStatus('Kapımız açılıyor…');
 try{const password=$('gatePassword').value;const res=await request('/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});const data=await res.json();if(!data.token||!data.expires)throw Error('Giriş doğrulanamadı.');setSession(data);unlock();}
 catch(err){window.aquariumMusic?.cancel();gateStatus(err.message==='Failed to fetch'?'Bağlantı kurulamadı. İnternetini kontrol et.':err.message);$('gatePassword').select()}
 finally{loginBusy=false;$('gateEnter').disabled=false}
});
$('lockSite').onclick=()=>{displayGate('Dünyamız kilitlendi. Yeniden görüşmek için şifreni gir. ♡');window.scrollTo({top:0,behavior:'instant'});};
(async()=>{const previous=stored();if(previous?.token&&previous.expires>Date.now()){gateStatus('Oturumun kontrol ediliyor…');$('gateEnter').disabled=true;setSession(previous);try{await request('/session');unlock()}catch{displayGate('Yeniden giriş yap.')}finally{$('gateEnter').disabled=false}}})();
function setPhotoSources(open){$('photoSources').hidden=!open;$('photoPicker').setAttribute('aria-expanded',String(open))}
function stopCamera(){
 ++cameraJob;if(cameraStream){cameraStream.getTracks().forEach(track=>track.stop());cameraStream=null}
 $('cameraPhotoVideo').srcObject=null;$('cameraPhotoPanel').hidden=true;$('cameraShutter').disabled=true;$('cameraPhotoStatus').textContent='';
}
function clearPhoto(){++previewJob;photoPreparing=false;photoData='';$('notePhoto').value='';$('noteCamera').value='';$('photoPreviewImg').removeAttribute('src');$('photoPreview').hidden=true;setPhotoSources(false);stopCamera();$('saveNote').disabled=saving}
$('removePhoto').onclick=clearPhoto;
$('photoPicker').onclick=()=>setPhotoSources($('photoSources').hidden);
$('galleryPhotoBtn').onclick=()=>{stopCamera();$('notePhoto').value='';$('notePhoto').click()};
$('cameraCancel').onclick=()=>{stopCamera();setPhotoSources(true)};
$('cameraPhotoBtn').onclick=async()=>{
 stopCamera();
 // The native capture picker is best on mobile (including Android/iOS).
 if(matchMedia('(pointer: coarse)').matches||!navigator.mediaDevices?.getUserMedia){$('noteCamera').value='';$('noteCamera').click();return}
 const job=++cameraJob;setPhotoSources(false);$('cameraPhotoPanel').hidden=false;$('cameraPhotoStatus').textContent='Kamera açılıyor…';
 try{
  const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
  if(job!==cameraJob||!token){stream.getTracks().forEach(t=>t.stop());return}
  cameraStream=stream;const video=$('cameraPhotoVideo');video.srcObject=stream;await video.play();
  if(job!==cameraJob)return;$('cameraShutter').disabled=false;$('cameraPhotoStatus').textContent='Hazır olduğunda fotoğrafı çek. ♡';
 }catch(error){
  if(job!==cameraJob)return;stopCamera();setPhotoSources(true);memoryStatus('Kamera açılamadı. Kamera iznini kontrol et veya galeriden seç.',true)
 }
};
$('cameraShutter').onclick=()=>{
 const video=$('cameraPhotoVideo');if(!cameraStream||!video.videoWidth)return;
 const canvas=document.createElement('canvas');const scale=Math.min(1,1600/Math.max(video.videoWidth,video.videoHeight));canvas.width=Math.max(1,Math.round(video.videoWidth*scale));canvas.height=Math.max(1,Math.round(video.videoHeight*scale));canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
 const generation=sessionGeneration,job=++previewJob;photoPreparing=true;$('saveNote').disabled=true;stopCamera();canvas.toBlob(blob=>{if(generation!==sessionGeneration||job!==previewJob||!token)return;if(!blob){photoPreparing=false;$('saveNote').disabled=saving;memoryStatus('Fotoğraf çekilemedi. Tekrar dene.',true);return}preparePhoto(new File([blob],'kamera.jpg',{type:'image/jpeg'}))},'image/jpeg',.9);
};
window.addEventListener('pagehide',stopCamera);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&cameraStream)stopCamera()});
new MutationObserver(()=>{if(!$('memories').classList.contains('active'))stopCamera()}).observe($('memories'),{attributes:true,attributeFilter:['class']});
document.querySelectorAll('[data-tab]').forEach(button=>button.addEventListener('click',()=>{if(button.dataset.tab!=='memories')stopCamera()}));
window.addEventListener('hashchange',()=>{if(location.hash!=='#memories')stopCamera()});
function readImage(file){return new Promise((resolve,reject)=>{const url=URL.createObjectURL(file),im=new Image();im.onload=()=>{URL.revokeObjectURL(url);resolve(im)};im.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Fotoğraf okunamadı. JPG, PNG veya WEBP kullan.'))};im.src=url})}
async function compressedPhoto(file){
 if(!file.type.startsWith('image/')||file.size>20*1024*1024)throw Error('En fazla 20 MB boyutunda bir fotoğraf seç.');
 const im=await readImage(file);let scale=Math.min(1,1600/Math.max(im.naturalWidth,im.naturalHeight)),output='';
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 for(let i=0;i<5;i++){
  canvas.width=Math.max(1,Math.round(im.naturalWidth*scale));canvas.height=Math.max(1,Math.round(im.naturalHeight*scale));ctx.fillStyle='#f4eee9';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(im,0,0,canvas.width,canvas.height);
  output=canvas.toDataURL('image/jpeg',i===0?.88:.76);if(output.length<=1650000)return output;scale*=.78;
 }
 throw Error('Fotoğraf sıkıştırılamadı; daha küçük bir fotoğraf seç.');
}
async function preparePhoto(file){
 if(!file||!token||saving)return;const job=++previewJob;photoPreparing=true;photoData='';setPhotoSources(false);stopCamera();$('photoPreview').hidden=true;$('saveNote').disabled=true;memoryStatus('Fotoğraf hazırlanıyor…');
 try{const data=await compressedPhoto(file);if(job!==previewJob)return;photoData=data;$('photoPreviewImg').src=data;$('photoPreview').hidden=false;memoryStatus('Fotoğraf paylaşılmaya hazır.')}
 catch(error){if(job===previewJob){clearPhoto();memoryStatus(error.message,true)}}
 finally{if(job===previewJob){photoPreparing=false;$('saveNote').disabled=saving}}
}
for(const id of ['notePhoto','noteCamera'])$(id).addEventListener('change',e=>{const file=e.target.files?.[0];if(file)preparePhoto(file)});
function formatDate(date){return new Date(date).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})}
async function showPhoto(n,placeholder){
 const generation=sessionGeneration;try{let url=photoCache.get(n.id);if(!url){const res=await request('/photos/'+n.id),blob=await res.blob();if(!token||generation!==sessionGeneration)return;url=URL.createObjectURL(blob);const existing=photoCache.get(n.id);if(existing){URL.revokeObjectURL(url);url=existing}else photoCache.set(n.id,url)}
 if(generation!==sessionGeneration||!placeholder.isConnected)return;const img=document.createElement('img');img.className='note-photo';img.alt=(people[n.author]?.name||'')+' tarafından paylaşılan anı fotoğrafı';img.src=url;placeholder.replaceWith(img);
 }catch{if(placeholder.isConnected)placeholder.textContent='Fotoğraf yüklenemedi. Anıları yenile.'}
}
function card(n,local=false){
 const article=document.createElement('article');article.className='note';const head=document.createElement('div');head.className='note-head';const who=people[n.author];
 if(who){const pic=document.createElement('img');pic.src=who.image;pic.alt='';head.append(pic)}
 const meta=document.createElement('div'),name=document.createElement('strong'),date=document.createElement('small');name.textContent=who?.name||'Eski anı • Yazan belirtilmemiş';date.textContent=formatDate(n.date);meta.append(name,date);head.append(meta);
 const del=document.createElement('button');del.className='delete-note';del.textContent='Sil';del.type='button';del.setAttribute('aria-label','Anıyı sil');del.onclick=async()=>{if(!confirm('Bu anıyı silmek istediğine emin misin?'))return;del.disabled=true;try{if(local){window.removeAquariumLocalNote(n.id);renderLegacy()}else{await request('/notes/'+n.id,{method:'DELETE'});items=items.filter(x=>x.id!==n.id);if(photoCache.has(n.id)){URL.revokeObjectURL(photoCache.get(n.id));photoCache.delete(n.id)}renderNotes(true);memoryStatus('Anı silindi.')}}catch(error){memoryStatus(error.message,true)}finally{del.disabled=false}};
 article.append(head,del);if(n.text){const p=document.createElement('p');p.textContent=n.text;article.append(p)}
 if(n.photo&&!local){const p=document.createElement('p');p.className='note-photo-placeholder';p.textContent='Fotoğraf yükleniyor…';article.append(p);queueMicrotask(()=>showPhoto(n,p))}
 return article;
}
function renderLegacy(){const box=$('legacyNotes');box.replaceChildren();const old=window.aquariumLocalNotes?.()||[];if(!old.length)return;const h=document.createElement('h3');h.className='legacy-title';h.textContent='Bu cihazdaki eski anılar';box.append(h,...old.map(x=>card(x,true)))}
function renderNotes(force=false){
 const key=items.map(n=>n.id).join('|');if(!force&&key===stamp&&$('notes').childNodes.length)return;stamp=key;
 const box=$('notes');box.replaceChildren();if(!items.length){const p=document.createElement('p');p.className='empty';p.textContent='Henüz ortak anınız yok. İlk anıyı birlikte oluşturun. ♡';box.append(p)}else box.append(...items.map(n=>card(n)));
 $('moreNotes').hidden=!cursor;renderLegacy();
}
async function loadNotes(more=false,quiet=false){
 if(!token||loading)return;const generation=sessionGeneration;loading=true;$('refreshNotes').disabled=true;$('moreNotes').disabled=true;if(!quiet)memoryStatus('Anılar yükleniyor…');
 try{const res=await request('/notes'+(more&&cursor?'?cursor='+encodeURIComponent(cursor):''));const data=await res.json();if(generation!==sessionGeneration)return;const prev=items,first=data.items||[];
 items=more?[...prev,...first.filter(n=>!prev.some(p=>p.id===n.id))]:first;cursor=data.cursor;renderNotes();
 $('moreNotes').hidden=!cursor;if(!quiet)memoryStatus('Anılar güncel. ♡');
 }catch(error){if(generation===sessionGeneration)memoryStatus(error.message,true)}
 finally{loading=false;$('refreshNotes').disabled=false;$('moreNotes').disabled=false}
}
$('refreshNotes').onclick=()=>loadNotes();$('moreNotes').onclick=()=>loadNotes(true);
$('memoryForm').addEventListener('submit',async e=>{
 e.preventDefault();if(!token||saving||photoPreparing)return;const author=new FormData(e.target).get('author'),text=$('noteInput').value.trim();
 if(!author){memoryStatus('Anıyı yazan kişiyi seç.',true);return}
 if(!text&&!photoData){memoryStatus('Bir anı yaz veya fotoğraf ekle.',true);$('noteInput').focus();return}
 const generation=sessionGeneration;saving=true;$('saveNote').disabled=true;memoryStatus('Anın paylaşılıyor…');
 try{const res=await request('/notes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({author,text,image:photoData||null})});const entry=await res.json();if(generation!==sessionGeneration)return;items=[entry,...items.filter(n=>n.id!==entry.id)];$('noteInput').value='';clearPhoto();renderNotes(true);memoryStatus('Anınız ikiniz için saklandı. ♡')}
 catch(error){if(generation===sessionGeneration)memoryStatus(error.message,true)}
 finally{saving=false;$('saveNote').disabled=false}
});
document.querySelector('[data-tab="memories"]').addEventListener('click',()=>loadNotes());window.addEventListener('hashchange',()=>{if(location.hash==='#memories')loadNotes()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&token){if(Date.now()>=expires)displayGate('Oturumun sona erdi.');else if($('memories').classList.contains('active'))loadNotes(false,true)}});
setInterval(()=>{if(!document.hidden&&token&&$('memories').classList.contains('active')&&items.length<=24&&!saving)loadNotes(false,true)},30000);
})();
