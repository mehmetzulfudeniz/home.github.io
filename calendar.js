'use strict';
(()=>{
 const $=id=>document.getElementById(id), names={bal:'Bal Kız',prens:'Küçük Prens'}, other=a=>a==='bal'?'prens':'bal';
 const fromName=a=>a==='bal'?'Bal Kız’dan':'Küçük Prens’ten',toName=a=>a==='bal'?'Bal Kız’a':'Küçük Prens’e';
 const animations={hug:'Sımsıkı sarılma',heart:'Kalp dansı',kiss:'Minik öpücük',orbit:'Dairesel aşk dansı',glide:'Yan yana süzülüş',sleep:'Birlikte uyku'};
 const gifts={heart:{label:'Işıldayan kalp',symbol:'♥',tone:'rose'},rose:{label:'Romantik gül',symbol:'🌹',tone:'rose'},star:{label:'Dilek yıldızı',symbol:'✦',tone:'gold'},letter:{label:'Mühürlü mektup',symbol:'✉',tone:'gold'}};
 const dayFormat=new Intl.DateTimeFormat('tr-TR',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'}),monthFormat=new Intl.DateTimeFormat('tr-TR',{timeZone:'UTC',month:'short'}),localDateFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit'});
 let rows=[],serverDay='',generation=0,loading=false,saving=false,edit=null,filter='upcoming',stamp='',focusBeforeLetter=null,retaining=false;
 const isOpen=()=>window.aquariumPrivate?.isUnlocked()===true;
 const request=(path,opts)=>window.aquariumPrivate.request(path,opts);
 const dateValue=d=>new Date(d+'T00:00:00Z');
 function localToday(){const p=Object.fromEntries(localDateFormat.formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day}
 const currentDay=()=>serverDay||localToday();
 const formatDate=d=>dayFormat.format(dateValue(d));
 const countdown=d=>Math.round((dateValue(d)-dateValue(currentDay()))/86400000);
 function el(tag,cls,text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node}
 function status(text='',error=false){$('calendarStatus').textContent=text;$('calendarStatus').classList.toggle('error',error)}
 function formStatus(text='',error=false){$('eventStatus').textContent=text;$('eventStatus').classList.toggle('error',error)}
 function openCalendar(){document.querySelector('[data-tab="calendar"]').click()}
 function eventFor(row,preview=false){
  const g=gifts[row.gift]||gifts.heart;
  return {key:preview?'preview':('custom:'+row.id+':'+(row.nextDate||serverDay||currentDay())),id:row.id,title:row.title,message:preview?'Romantik animasyon önizlemesi':row.hasMessage?fromName(row.author)+' '+toName(other(row.author))+' özel bir mektup.':fromName(row.author)+' sevgiyle.',symbol:g.symbol,tone:g.tone,gift:row.gift,author:row.author,animation:row.animation,preview,custom:true};
 }
 const todayRows=()=>rows.filter(row=>row.today&&row.unlocked);
 function todayEvents(){return isOpen()?todayRows().map(row=>eventFor(row)):[]}
 function refreshNotice(){
  const letters=todayRows().filter(row=>row.hasMessage);
  $('todayLetterNotice').hidden=!letters.length||!isOpen();
  $('todayLetterTitle').textContent=letters.length>1?'Bugün '+letters.length+' özel mektup var':'Bugün '+(letters[0]?fromName(letters[0].author)+' özel bir mektup var':'özel bir mektup var');
  $('todayLetterOpen').textContent=letters.length>1?'Mektupları aç ♡':'Mektubu aç ♡';
  window.aquariumRefreshOccasionButton?.();
 }
 function updateRecipient(){
  const author=$('eventForm').querySelector('[name=eventAuthor]:checked')?.value;
  $('eventRecipient').textContent=author?names[author]+' → '+names[other(author)]:'Kime gönderileceğini yukarıdan seç.';
 }
 function resetForm(){
  edit=null;retaining=false;$('eventForm').reset();$('eventDate').value=currentDay();$('eventFormTitle').textContent='Yeni özel gün';$('cancelEventEdit').hidden=true;$('sealedEdit').hidden=true;$('eventMessage').hidden=false;$('eventMessage').disabled=false;$('saveEvent').textContent='Özel günü kaydet ♡';updateRecipient();formStatus();
 }
 function setSaving(value){saving=value;$('saveEvent').disabled=value;$('previewEvent').disabled=value}
 function editRow(row){
  edit=row;retaining=!!row.hasMessage&&!row.unlocked;$('eventTitle').value=row.title;$('eventDate').value=row.date;$('eventYearly').checked=!!row.yearly;
  $('eventForm').querySelector('[name=eventAuthor][value="'+row.author+'"]').checked=true;$('eventAnimation').value=row.animation;$('eventGift').value=row.gift;$('eventMessage').value=row.message||'';
  $('sealedEdit').hidden=!retaining;$('eventMessage').hidden=retaining;$('eventMessage').disabled=retaining;
  $('eventFormTitle').textContent='Özel günü düzenle';$('cancelEventEdit').hidden=false;$('saveEvent').textContent='Değişiklikleri kaydet ♡';updateRecipient();formStatus();
  $('calendarEditor').scrollIntoView({behavior:'smooth',block:'start'});$('eventTitle').focus({preventScroll:true})
 }
 function currentDraft(){
  const author=$('eventForm').querySelector('[name=eventAuthor]:checked')?.value;
  return {title:$('eventTitle').value.trim(),date:$('eventDate').value,yearly:$('eventYearly').checked,author,animation:$('eventAnimation').value,gift:$('eventGift').value,message:retaining?null:$('eventMessage').value.trim()};
 }
 function actionButton(label,cls,fn){let b=el('button',cls,label);b.type='button';b.addEventListener('click',fn);return b}
 function closeLetter(){ $('letterModal').hidden=true;$('letterContent').replaceChildren();$('letterTitle').textContent='';$('letterFrom').textContent='';$('letterDate').textContent='';if(focusBeforeLetter?.isConnected&&!document.body.classList.contains('locked'))focusBeforeLetter.focus();focusBeforeLetter=null }
 function openLetter(row){
  if(!isOpen()||!row.unlocked||!row.hasMessage||typeof row.message!=='string')return;
  focusBeforeLetter=document.activeElement;$('letterTitle').textContent=row.title;$('letterFrom').textContent=fromName(row.author)+' '+toName(other(row.author));$('letterDate').textContent=formatDate(row.today?(row.nextDate||serverDay||currentDay()):row.date);$('letterContent').textContent=row.message;$('letterModal').hidden=false;$('closeLetter').focus();
 }
 function rowCard(row){
  const active=row.today, future=!row.unlocked, date=row.nextDate||row.date, card=el('article','event-card'+(active?' event-today':''));
  const header=el('div','event-card-head'),dateBox=el('div','event-date-box'),dt=dateValue(date);
  dateBox.append(el('strong','',String(dt.getUTCDate())),el('small','',monthFormat.format(dt)));const copy=el('div','event-main');
  copy.append(el('h3','',row.title),el('p','event-by',names[row.author]+' → '+names[other(row.author)]));
  let when=active?'Bugün':row.nextDate?(countdown(row.nextDate)===1?'Yarın':countdown(row.nextDate)+' gün kaldı'):'Geçmiş gün';
  if(row.yearly)when+=' · Her yıl';const info=el('div','event-date-line',formatDate(date)+' · '+when);copy.append(info);header.append(dateBox,copy);card.append(header);
  const details=el('div','event-details'),g=gifts[row.gift]||gifts.heart;
  details.append(el('span','',g.symbol+' '+g.label),el('span','','✧ '+(animations[row.animation]||'Romantik dans')));card.append(details);
  if(row.hasMessage){const seal=el('div','event-seal'+(future?' is-sealed':''));
   seal.append(el('span','',future?'🔒 Mektup '+formatDate(row.date)+' tarihinde açılacak.':'✉ '+fromName(row.author)+' bir mektup var.'));
   if(!future)seal.append(actionButton('Mektubu aç','event-mini',()=>openLetter(row)));card.append(seal)
  }
  const actions=el('div','event-card-actions');
  actions.append(actionButton(active?'Sürprizi izle':'Animasyon önizlemesi','event-mini',()=>window.aquariumPlayOccasion?.(eventFor(row,!active))),actionButton('Düzenle','event-mini',()=>editRow(row)),actionButton('Sil','event-mini event-delete',()=>removeRow(row)));
  card.append(actions);return card;
 }
 function render(force=false){
  if(!isOpen())return;
  const listId=JSON.stringify([serverDay,filter,rows.map(r=>[r.id,r.revision,r.unlocked,r.nextDate,r.today])]);if(!force&&listId===stamp){refreshNotice();return}stamp=listId;
  const sorted=rows.slice().sort((a,b)=>(a.nextDate||'9999').localeCompare(b.nextDate||'9999')||b.date.localeCompare(a.date)||a.created-b.created);
  let filtered=sorted.filter(r=>filter==='all'||filter==='upcoming'&&r.nextDate||filter==='past'&&!r.nextDate);
  const box=$('calendarList');box.replaceChildren();
  if(!filtered.length){const empty=el('div','calendar-empty');empty.append(el('span','','♡'),el('h3','',filter==='past'?'Henüz geçmiş özel gün yok.':filter==='upcoming'?'Henüz yaklaşan özel gün yok.':'Takviminiz henüz boş.'),el('p','',filter==='past'?'Kutladığınız tek seferlik özel günler burada kalacak.':'İlk özel gününüzü oluşturup bir sürpriz hazırlayın.'));box.append(empty)}
  else box.append(...filtered.map(rowCard));
  const next=sorted.find(r=>r.nextDate);$('calendarNext').textContent=next?(next.today?'Bugün: ':'Sıradaki: ')+next.title+' · '+formatDate(next.nextDate):'Kendi özel günlerinizi eklemeye başlayın.';
  refreshNotice();
 }
 async function load(quiet=false){
  if(!isOpen()||loading)return;const gen=generation;loading=true;$('refreshCalendar').disabled=true;if(!quiet)status('Ortak takvim yükleniyor…');
  try{const data=await (await request('/occasions')).json();if(gen!==generation||!isOpen())return;rows=Array.isArray(data.items)?data.items:[];serverDay=data.today||localToday();render();if(!quiet||$('calendarStatus').classList.contains('error'))status('Takvim güncel. ♡');}
  catch(err){if(gen===generation&&isOpen())status('Takvim yüklenemedi: '+err.message,true)}
  finally{if(gen===generation){loading=false;$('refreshCalendar').disabled=false}}
 }
 async function removeRow(row){
  if(!isOpen()||saving||!confirm('“'+row.title+'” özel gününü ve mesajını silmek istiyor musun?'))return;
  const gen=generation;setSaving(true);try{await request('/occasions/'+row.id,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:row.revision})});if(gen!==generation)return;rows=rows.filter(r=>r.id!==row.id);if(edit?.id===row.id)resetForm();render(true);status('Özel gün silindi.');}
  catch(error){if(gen===generation)status(error.message,true)}
  finally{if(gen===generation){setSaving(false);load(true)}}
 }
 $('eventForm').addEventListener('submit',async e=>{
  e.preventDefault();if(!isOpen()||saving)return;const gen=generation,draft=currentDraft(),id=edit?.id;if(!draft.title||!draft.author)return;
  if(id)draft.revision=edit.revision;setSaving(true);formStatus('Özel gün saklanıyor…');
  try{const saved=await (await request('/occasions'+(id?'/'+id:''),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(draft)})).json();if(gen!==generation||!isOpen())return;rows=[...rows.filter(x=>x.id!==saved.id),saved];filter='all';setFilterButtons();render(true);resetForm();formStatus('Özel gününüz ortak takvime kaydedildi. ♡');status('Takvim güncel. ♡');}
  catch(err){if(gen===generation)formStatus(err.message,true)}
  finally{if(gen===generation){setSaving(false);load(true)}}
 });
 function setFilterButtons(){document.querySelectorAll('[data-event-filter]').forEach(b=>{const yes=b.dataset.eventFilter===filter;b.classList.toggle('active',yes);b.setAttribute('aria-pressed',String(yes))})}
 document.querySelectorAll('[data-event-filter]').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.eventFilter;setFilterButtons();render(true)}));
 $('eventForm').addEventListener('change',updateRecipient);$('cancelEventEdit').onclick=resetForm;
 $('replaceSealed').onclick=()=>{retaining=false;$('eventMessage').hidden=false;$('eventMessage').disabled=false;$('sealedEdit').hidden=true;$('eventMessage').focus()};
 $('previewEvent').onclick=()=>{const draft=currentDraft();window.aquariumPlayOccasion?.(eventFor({...draft,title:draft.title||'Bizim özel günümüz',author:draft.author||'bal'},true))};
 $('refreshCalendar').onclick=()=>load();$('closeLetter').onclick=closeLetter;$('letterDone').onclick=closeLetter;
 $('letterModal').onclick=e=>{if(e.target===$('letterModal'))closeLetter()};document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('letterModal').hidden)closeLetter()});
 $('todayLetterOpen').onclick=()=>{const letters=todayRows().filter(r=>r.hasMessage);if(letters.length===1)openLetter(letters[0]);else{openCalendar();filter='upcoming';setFilterButtons();render(true)}};
 window.aquariumCalendar={todayEvents,onReveal:refreshNotice};
 window.addEventListener('aquarium:unlock',()=>{generation++;resetForm();load()});
 window.addEventListener('aquarium:lock',()=>{generation++;rows=[];serverDay='';stamp='';loading=false;setSaving(false);$('refreshCalendar').disabled=false;closeLetter();resetForm();$('calendarList').replaceChildren();$('calendarNext').textContent='';status();refreshNotice();window.aquariumClearOccasion?.()});
 document.querySelector('[data-tab="calendar"]').addEventListener('click',()=>load());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&isOpen())load(true)});
 setInterval(()=>{if(!document.hidden&&isOpen())load(true)},20000);
 resetForm();
})();
