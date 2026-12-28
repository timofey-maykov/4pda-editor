'use strict';
// Opt-in is tied to this draft object and account. It never enters a backup or a copied tab.
const liveTabs=new WeakMap();
let liveJob,liveTimer,liveRequest,liveNext=0;
function liveIdentity(t){
 const o=t?.origin;
 return o?.mode==='edit'&&o.user&&o.topic&&o.post?[o.user,o.topic,o.post].join('/'):''
}
function stopLive(){
 clearTimeout(liveTimer);liveJob=null;
 document.getElementById('serverPost').shadowRoot?.replaceChildren()
}
function localOnly(){
 liveTabs.delete(data);stopLive();render()
}
function chooseLive(){
 const draft=data,key=liveIdentity(draft);
 if(!key){
   popup('Открыть пост для правки');
   message('Для просмотра на 4PDA нужен исходник из форума. Откройте пост по прямой ссылке. Этот черновик останется на устройстве.');
   choice('Отмена',()=>{});choice('Открыть по ссылке',forumMenu).className='primary';return
 }
 if(liveTabs.get(draft)?.auto)return;
 popup('Как на 4PDA');
 message('Пост №'+draft.origin.post+' · '+draft.name);
 message('После паузы в наборе текст этой вкладки будет передаваться на 4PDA для предпросмотра. На форуме сообщение изменится только после подтверждения сохранения.');
 message('Чтобы остановить передачу, нажмите Локально. После перезапуска предпросмотр снова локальный.');
 choice('Отмена',()=>{});
 choice('Включить предпросмотр',()=>{
   if(data!==draft||liveIdentity(data)!==key)return;
   liveTabs.set(data,{key,auto:true});stopLive();version('draft')
 }).className='primary'
}
function showPublished(){
 if(!liveTabs.has(data))liveTabs.set(data,{key:liveIdentity(data),auto:false});
 stopLive();
 if(!['split','preview'].includes(activeMode))mode(small.matches?'preview':'split');
 version('draft')
}
function drawRemote(tree){
 const host=$('serverPost'),expanded=new Set(),old=host.shadowRoot;
 if(old)for(const n of old.querySelectorAll('details[open]'))expanded.add(n.dataset.n);
 let number=0;
 function draw(n){
   if(typeof n==='string')return document.createTextNode(n);
   const tag=n.spoiler?'details':n.title&&n.inSpoiler?'summary':n.tag;
   const node=el(tag);
   for(const [prop,v] of Object.entries(n.style))node.style.setProperty(prop,v);
   if(n.spoiler){node.dataset.n=String(++number);node.open=expanded.has(node.dataset.n)}
   if(tag==='summary'){node.style.display='list-item';node.style.cursor='pointer'}
   if(n.inSpoiler&&n.body)node.style.display='block';
   if(n.href&&webAddress(n.href)){
     node.tabIndex=0;node.role='link';node.title=n.href;node.style.cursor='pointer';
     node.onclick=e=>{e.preventDefault();e.stopPropagation();showAddress(n.href)};
     node.onkeydown=e=>{if(e.key==='Enter')node.click()}
   }
   if(tag==='img'){
     node.alt=n.alt;node.style.maxWidth='100%';
     if(n.image)node.src=n.image;
     else return el('span','','['+n.alt+' · изображение не загружено]')
   }
   for(const c of n.children||[]){
     if(n.spoiler&&typeof c==='object')c.inSpoiler=true;
     node.append(draw(c))
   }
   return node
 }
 const root=draw(tree);root.style.padding='8px';root.style.minHeight='100%';root.style.boxSizing='border-box';
 root.style.overflowWrap='anywhere';
 (old||host.attachShadow({mode:'open'})).replaceChildren(root)
}
function reflectLive(force=false){
 const config=liveTabs.get(data),source=field.value,base=data.base;
 if(config&&(config.key!==liveIdentity(data)||!config.auto&&source!==base))liveTabs.delete(data);
 const on=liveTabs.has(data);
 $('localMode').setAttribute('aria-pressed',String(!on));
 $('forumMode').setAttribute('aria-pressed',String(on));
 $('right').classList.toggle('onlineView',on);
 $('post').hidden=on;$('serverPost').hidden=!on;
 $('liveTools').hidden=!on;$('localTools').hidden=on;
 if(!on){if(liveJob)stopLive();return}
 const published=base===source;
 const job=liveJob,host=$('serverPost');
 if(!force&&job?.draft===data&&job.source===source&&job.base===base)return;
 clearTimeout(liveTimer);
 if(job?.draft!==data||job?.base!==base)host.shadowRoot?.replaceChildren();
 const task=liveJob={draft:data,source,base};
 const current=()=>liveJob===task&&data===task.draft&&field.value===source&&data.base===base&&liveIdentity(data)===config.key;
 const status=(label,busy=false)=>{
   $('liveStatus').textContent=label;
   host.setAttribute('aria-busy',String(busy));
   $('liveRefresh').disabled=busy;
   $('liveSave').disabled=published||!source.trim()
 };
 const error=msg=>{
   status('Нет актуального просмотра');
   (host.shadowRoot||host.attachShadow({mode:'open'})).replaceChildren(el('p','',msg))
 };
 if(!published){
   if(!source.trim())return error('Введите текст для предпросмотра.');
   if(privateValues(source).length)return error('Возможны пароли или ключи. Текст не передан. Проверьте разметку и данные.');
   if(data.files?.some(f=>f.id.startsWith('local-'))||result.attachments.some(x=>x.id.startsWith('local-')))return error('Замените локальные вложения на номера файлов 4PDA. Текст не передан.')
 }
 status(published?'Загружаю пост…':'Правки не опубликованы · обновляю…',true);
 task.waiting=true;
 const run=async()=>{
   while(liveRequest)await liveRequest.catch(()=>{});
   if(!current())return;
   if(!published&&Date.now()<liveNext){liveTimer=setTimeout(run,liveNext-Date.now());return}
   task.waiting=false;
   const {post:id,user,topic}=data.origin;
   if(!published)liveNext=Date.now()+3000;
   try{
     const r=await (liveRequest=forumRequest({op:published?'published':'preview',id,user,topic,base,text:source}));
     if(!current())return;
     if(!r.view)throw Error(forumMessages.preview);
     drawRemote(r.view);
     status(published?(config.auto?'Опубликовано на 4PDA':'Опубликовано · дальше локально'):'Предпросмотр 4PDA · не опубликовано')
   }catch(e){if(current())error(e.message)}
   finally{liveRequest=null}
 };
 liveTimer=setTimeout(run,published||force?0:1200)
}
async function pauseForSave(){
 const pending=liveJob;
 clearTimeout(liveTimer);
 if(pending?.waiting){
   liveJob=null;
   dialog.addEventListener('close',()=>{
     if(!liveJob&&pending.draft===data&&pending.source===field.value&&pending.base===data.base)reflectLive()
   },{once:true})
 }
 if(liveRequest)await liveRequest.catch(()=>{})
}
function initLive(){
 $('localMode').onclick=localOnly;
 $('forumMode').onclick=chooseLive;
 $('liveRefresh').onclick=()=>reflectLive(true);
 $('liveSave').onclick=()=>inspectDraft(false,'direct')
}
