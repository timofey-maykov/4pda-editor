'use strict';
(()=>{
 const allowed=new Set(['https://4pda.to','https://4pda.ru']);
 if(!allowed.has(location.origin)||location.pathname!=='/forum/index.php')return;
 const postSelector='[id^="post-main-"],[id^="post-"],[id^="post_id_"],[data-post-id],article.post,table.post';
 const directId=n=>n?.dataset?.postId||n?.id?.match(/^(?:post-main-|post-|post_id_|msg-)(\d+)$/)?.[1];
 function idOf(n){
   if(!n?.matches('table.ipbtable'))return directId(n);
   const body=[...n.querySelectorAll('td[id^="post-main-"]')].filter(td=>td.closest('table.ipbtable')===n);
   return body.length===1?directId(body[0]):null
 }
 const valid=id=>typeof id==='string'&&/^[1-9]\d{0,11}$/.test(id);
 function postOf(el){
   for(let n=el?.closest('table.ipbtable');n;n=n.parentElement?.closest('table.ipbtable'))if(valid(idOf(n)))return n;
   for(let n=el;n;n=n.parentElement)if(valid(idOf(n))&&!n.id.startsWith('msg-'))return n;
   return el?.closest('[id^="msg-"]')||null
 }
 let click;
 document.addEventListener('contextmenu',e=>{
   if(!e.isTrusted)return;
   const node=e.target,sel=window.getSelection();
   const post=postOf(node);
   click={node,post,href:location.href,time:Date.now(),selection:post&&sel.rangeCount&&post.contains(sel.getRangeAt(0).commonAncestorContainer)?sel.toString():''}
 },true);
 function notify(message){
   const el=document.createElement('div');el.setAttribute('role','status');
   el.style.cssText='position:fixed;z-index:2147483647;bottom:20px;right:20px;max-width:min(380px,85vw);padding:14px 18px;border:1px solid #8ac6ff;background:#154875;color:white;font:14px/1.5 Verdana,sans-serif;box-shadow:0 4px 16px #0004';
   el.textContent=message;document.body.append(el);setTimeout(()=>el.remove(),6200)
 }
 function formText(root,id,fromEdit=false){
   for(const area of root.querySelectorAll('form textarea[name="Post"],form textarea[name="post"]')){
     const f=area.form;
     if(!f||f.querySelector('input[type=password]'))continue;
     const pid=f.querySelector('input[name=p],input[name=pid],input[name=post_id]')?.value;
     if(pid&&pid!==id)continue;
     const code=f.querySelector('input[name=CODE],input[name=code]')?.value;
     if(fromEdit&&f.name==='REPLIER'&&area.name==='post'&&area.id==='ed-0_textarea')return area.value;
     if(!pid&&code!=='09')continue;
     if(code&&code!=='09'&&code!=='08')continue;
     return area.value
   }
 }
 function editLink(post,id){
   for(const link of post.querySelectorAll('a[href]')){
     if(link.closest('.postcolor,.post_body,.post-body,.post-content,.signature,blockquote,.post-block'))continue;
     let u;try{u=new URL(link.getAttribute('href'),location.href)}catch{continue}
     const p=u.searchParams;
     const modern=p.get('do')==='edit_post';
     if(u.origin!==location.origin||u.pathname!=='/forum/index.php'||u.username||u.password||p.get('act')?.toLowerCase()!=='post'||(!modern&&p.get('CODE')!=='08')||p.get('p')!==id)continue;
     const safe=new URL(modern?'/forum/index.php?act=post&do=edit_post':'/forum/index.php?act=Post&CODE=08',location.origin);
     for(const k of ['f','t','p','st'])if(/^\d+$/.test(p.get(k)))safe.searchParams.set(k,p.get(k));
     return safe.href
   }
 }
 function postDate(post){
   const header=post?.matches('table.ipbtable')?post.rows[0]:post?.querySelector('.post-date,.post_date,time,.postdetails');
   const label=header?.textContent.replace(/\s+/g,' ').trim()||'';
   const absolute=label.match(/\d{2}\.\d{2}\.(?:\d{4}|\d{2}),? \d{2}:\d{2}/);
   if(absolute)return absolute[0];
   const relative=label.match(/(Сегодня|Вчера),? (\d{2}:\d{2})/i);
   if(!relative)return '';
   // Use the clock printed with the page, including in tabs left open overnight.
   for(const cell of [...document.querySelectorAll('td')].reverse()){
     if(cell.childElementCount||cell.closest('.postcolor,[id^="post-main-"]'))continue;
     const now=cell.textContent.trim().match(/^Сейчас:\s*(\d{2})\.(\d{2})\.(\d{2}|\d{4}),?\s+\d{2}:\d{2}$/i);
     if(!now)continue;
     const day=new Date(Date.UTC(now[3].length===2?2000+Number(now[3]):Number(now[3]),Number(now[2])-1,Number(now[1])));
     if(day.getUTCDate()!==Number(now[1])||day.getUTCMonth()+1!==Number(now[2]))return '';
     if(relative[1].toLowerCase()==='вчера')day.setUTCDate(day.getUTCDate()-1);
     const [y,m,d]=day.toISOString().slice(0,10).split('-');
     return d+'.'+m+'.'+y.slice(-now[3].length)+', '+relative[2]
   }
   return ''
 }
 async function collect(action){
   const ctx=click;click=null;
   if(!ctx?.node.isConnected||ctx.href!==location.href||Date.now()-ctx.time>120000)throw Error('Снова нажмите правой кнопкой по нужному сообщению.');
   const page=new URL(location.href);
   const openEdit=page.searchParams.get('act')?.toLowerCase()==='post'&&(page.searchParams.get('do')==='edit_post'||page.searchParams.get('CODE')==='08');
   if(!openEdit&&!page.searchParams.has('showtopic')&&page.searchParams.get('act')?.toLowerCase()!=='findpost')throw Error('Откройте тему или полную форму редактирования.');
   let post=ctx.post,id=idOf(post),text;
   if(openEdit&&action==='edit'){
     id=page.searchParams.get('p');
     if(valid(id))text=formText(document,id,true)
   }else if(action==='header'){
     const first=[...document.querySelectorAll('table.ipbtable,'+postSelector)].find(n=>valid(idOf(n)));
     const numbered=first&&[...first.querySelectorAll('.postdetails,.post-num,a,span')].some(n=>
       /^(?:Сообщение\s*)?(?:#|№)\s*1$/i.test(n.textContent.trim())&&!n.closest('.postcolor,.post-body,.post_body,blockquote,.post-block,.signature'));
     if(!numbered&&!first?.matches('[data-first-post="true"]'))throw Error('Не удалось подтвердить первый пост. Нажмите на саму шапку и выберите Редактировать пост.');
     post=first;id=idOf(first)
   }
   if(!valid(id))throw Error('Не удалось определить пост. Нажмите внутри него или откройте полную форму правки.');
   const author=post?.querySelector('.normalname,.post-user-name,.bigusername,[itemprop="author"],a[href*="showuser="]')?.textContent.trim().slice(0,80)||'';
   const date=postDate(post);
   if(action==='quote')text=ctx.selection;
   else if(!openEdit){
     text=formText(post,id);
     if(text===undefined){
       const href=editLink(post,id);
       if(!href)throw Error('Не найдена ссылка на правку. Если у вас есть права, откройте полную форму и повторите там.');
       const r=await fetch(href,{method:'GET',mode:'same-origin',credentials:'same-origin',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(12000)});
       if(!r.ok||!r.headers.get('content-type')?.includes('text/html'))throw Error('Форма недоступна. Проверьте вход и права.');
       const raw=await r.arrayBuffer();if(raw.byteLength>5242880)throw Error('Страница слишком большая');
       const cp=/charset\s*=\s*["']?(windows-|cp)1251/i.test(r.headers.get('content-type')+new TextDecoder().decode(raw.slice(0,4096)));
       const html=new TextDecoder(cp?'windows-1251':'utf-8',{fatal:true}).decode(raw);
       const template=document.createElement('template');template.innerHTML=html;
       text=formText(template.content,id,true)
     }
   }
   if(!text?.trim()||text.length>400000)throw Error(action==='quote'?'Выделите текст в пределах одного поста.':'Форма правки не найдена или слишком велика. Откройте её вручную.');
   return {action,id,author,date,text}
 }
 function formRoute({id,kind,topic}){
   if(!valid(id)||!valid(topic)||new URL(location.href).searchParams.get('showtopic')!==topic)return;
   const post=postOf(document.getElementById('post-main-'+id)||document.getElementById('post-'+id));
   if(!post||idOf(post)!==id)return;
   if(kind==='edit')return editLink(post,id);
   if(kind!=='reply')return;
   for(const a of document.querySelectorAll('a[href*="do=reply_post"]')){
     if(a.closest('.postcolor,.post_body,.post-content,blockquote,.post-block,.signature,[id^="post-main-"]'))continue;
     const link=new URL(a.href),p=link.searchParams;
     if(link.origin!==location.origin||link.pathname!==location.pathname||p.get('act')!=='post'||p.get('do')!=='reply_post'||p.get('t')!==topic||!valid(p.get('f')))continue;
     return location.origin+'/forum/index.php?act=post&do=reply_post&f='+p.get('f')+'&t='+topic
   }
 }
 async function fillDraft({url,kind,id,text,hash}){
   const here=new URL(location.href),p=here.searchParams;
   if(here.href!==url||!valid(id)||p.get('act')!=='post'||p.get('do')!==kind+'_post'||!['reply','edit'].includes(kind)||
      (kind==='edit'&&p.get('p')!==id)||!valid(p.get('t'))||typeof text!=='string'||!text.trim())return 'denied';
   if(document.readyState!=='complete')await new Promise(done=>window.addEventListener('load',done,{once:true}));
   await new Promise(done=>setTimeout(done,350));
   const fields=document.querySelectorAll('form[name="REPLIER"] textarea#ed-0_textarea[name="post"]');
   if(fields.length!==1)return 'denied';
   const area=fields[0],f=area.form,action=new URL(f.action);
   if(action.origin!==location.origin||action.pathname!==location.pathname||area.disabled||area.readOnly||!area.clientWidth||
      f.elements.namedItem('t')?.value!==p.get('t')||f.elements.namedItem('f')?.value!==p.get('f')||
      (kind==='edit'&&f.elements.namedItem('p')?.value!==id)||f.querySelector('input[type=password]')||
      (area.maxLength>=0&&text.length>area.maxLength))return 'denied';
   const before=area.value;
   if(kind==='reply'&&before!=='')return 'occupied';
   if(kind==='edit'){
     const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(before));
     if(Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')!==hash)return 'changed'
   }
   if(!area.isConnected||area.value!==before||location.href!==url)return 'changed';
   area.value=text;
   area.dispatchEvent(new Event('input',{bubbles:true}));
   area.focus();area.setSelectionRange(text.length,text.length);
   await new Promise(done=>setTimeout(done,250));
   return area.isConnected&&area.value===text&&location.href===url?'ok':'changed'
 }
 chrome.runtime.sendMessage({forumReady:true}).catch(()=>{});
 chrome.runtime.onMessage.addListener((m,sender,reply)=>{
   if(sender.id!==chrome.runtime.id)return;
   if(m.route){reply({url:formRoute(m)});return}
   if(m.fill){
     fillDraft(m).catch(()=>'denied').then(status=>{
       notify(({ok:'Текст вставлен. Проверьте его и отправьте вручную.',occupied:'В форме уже есть текст. Он оставлен без изменений.',changed:'Исходник изменился. Сравните версии перед правкой.'})[status]||'Не удалось проверить форму. Черновик остался в редакторе.');
       reply({status})
     });return true
   }
   if(m.notice){notify(m.notice);reply({});return}
   if(!['quote','edit','header'].includes(m.action))return;
   collect(m.action).then(packet=>reply({packet})).catch(e=>{notify(e.name==='Error'?e.message:'Не удалось открыть форму. Проверьте доступ и повторите.');reply({})});
   return true
 })
})();
