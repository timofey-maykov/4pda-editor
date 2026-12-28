'use strict';
function linksDialog(report){
 popup('Проверить ссылки в сети');
 const addresses=new Map();
 for(const l of report.links){
   const url=webAddress(l.address);if(!url)continue;
   const key=url.split('#')[0];if(!addresses.has(key))addresses.set(key,l)
 }
 const intro=el('p','','Выберите адреса. Проверка отправит запросы без авторизации. Ссылки с параметрами могут содержать личные данные. Не проверяйте ссылки входа или одноразовые адреса.');
 const list=el('div','linkList webLinks'),items=[];
 const all=action('Выбрать все',()=>{
   const check=items.some(t=>!t.input.checked);
   for(const i of items)i.input.checked=check;
   all.textContent=check?'Снять выбор':'Выбрать все'
 });
 box.append(intro,all,list);
 for(const [url,link] of addresses){
   const line=el('label'),input=el('input');input.type='checkbox';
   line.append(input,el('span','',url));list.append(line);items.push({url,link,input})
 }
 const status=el('p');status.setAttribute('role','status');status.hidden=true;box.append(status);
 const run=submit('Проверить выбранные',async()=>{
   const queue=items.filter(t=>t.input.checked);if(!queue.length)throw Error('Выберите хотя бы одну ссылку');
   if(queue.length>100)throw Error('Выберите до 100 адресов за один раз');
   const total=queue.length;let done=0;
   all.hidden=run.hidden=true;
   status.hidden=false;list.replaceChildren();
   intro.textContent='Нажмите на результат, чтобы найти ссылку в исходном тексте.';
   let skipped=0;
   const progress=()=>status.textContent='Проверено '+done+' из '+total+'. Закрытие окна остановит очередь.';
   progress();
   async function worker(){
     while(queue.length&&status.isConnected&&dialog.open){
       const {url,link}=queue.shift();let title,cls;
       try{
         const {status:code}=await api.checkURL(url);
         title=(code>=200&&code<300?'Доступна':code===404||code===410?'Не найдена':code===401||code===403?'Доступ ограничен':'Проверить вручную')+' · '+code;
         cls=code===404||code===410?'error':code>=200&&code<300?'available':''
       }catch(e){
         const reason=String(e.message);
         if(reason.includes('Служебный адрес DNS')){title='Служебный адрес DNS';skipped++}
         else if(reason.includes('Локальные адреса'))title='Локальный адрес пропущен';
         else if(/ETIMEDOUT|Время ожидания истекло/.test(reason))title='Время ожидания истекло';
         else title='Не удалось проверить'
       }
       if(!status.isConnected||!dialog.open)return;
       done++;progress();
       const row=action('',()=>{dialog.close();locate(link.pos,report.source.indexOf(']',link.pos)-link.pos+1)},cls);
       row.append(el('strong','',title),el('span','',url));list.append(row)
     }
   }
   await Promise.all([worker(),worker(),worker()]);
   if(status.isConnected&&dialog.open){
     status.textContent='Обработано '+done+' из '+total+'.';
     if(skipped)status.textContent+=' Пропущено из-за служебного адреса DNS: '+skipped+'. Такое бывает при включённом VPN. Доступность этих ссылок неизвестна.'
   }
 })
}
function parsePost(html,id){
 if(!/^\d+$/.test(id))throw Error('Нет номера сообщения');
 const page=new DOMParser().parseFromString(html,'text/html');
 const anchor=page.getElementById('entry'+id)||page.querySelector('a[name="entry'+id+'"]');
 let post=page.getElementById('post-main-'+id)||page.getElementById('post-'+id)||page.getElementById('post_id_'+id)||page.querySelector('[data-post-id="'+id+'"]');
 const direct=page.getElementById('msg-'+id)||page.getElementById('post-body-'+id);
 if(!post&&anchor)post=anchor.closest('table[id^="post-"],article,.post')||anchor.nextElementSibling;
 if(!post&&direct)post=direct.closest('table,article,.post')||direct;
 const selector='.postcolor,.post_body,.post-body,.postbody,.post-content,[itemprop="articleBody"]';
 const content=direct||post?.querySelector(selector)||(post?.matches(selector)?post:null);
 if(!content)throw Error('Сам пост не найден. Он может требовать входа. Вставьте BBCode вручную.');
 const clean=s=>s.replaceAll('&','&amp;').replaceAll('[','&#91;').replaceAll(']','&#93;');
 const name=post?.querySelector('.normalname,.post-user-name,.bigusername,[itemprop="author"],a[href*="showuser="]')?.textContent.trim().slice(0,80);
 const date=post?.querySelector('.post-date,.post_date,time,.postdetails')?.textContent.match(/\d{2}\.\d{2}\.\d{2,4},?\s+\d{2}:\d{2}/)?.[0];
 function convert(n,depth){
   if(depth>80)throw Error('Слишком глубокая разметка');
   if(n.nodeType===3)return clean(n.data);
   if(n.nodeType!==1||n.matches('script,style,link,object,iframe,svg,button,form,.signature,.post-edit-reason,.edit'))return '';
   const tag=n.localName;
   if(tag==='br')return '\n';
   if(tag==='img')return clean(n.getAttribute('alt')||'');
   if(n.matches('.post-block.spoiler,.post-block.quote,.post-block.code')){
     const body=n.querySelector(':scope > .block-body,:scope > .post-block-body');
     if(body){
       const key=n.classList.contains('code')?'code':n.classList.contains('quote')?'quote':'spoiler';
       const label=n.querySelector(':scope > .block-title,:scope > .post-block-title')?.textContent.trim().replace(/[\[\]\r\n]/g,'');
       return '['+key+(label?'='+label:'')+']'+convert(body,depth+1).trim()+'[/'+key+']\n'
     }
   }
   const text=Array.from(n.childNodes,c=>convert(c,depth+1)).join('');
   const simple={strong:'b',em:'i',b:'b',i:'i',u:'u',s:'s',del:'s',sup:'sup',sub:'sub',blockquote:'quote',pre:'code',code:'code',ul:'list',ol:'list'};
   if(simple[tag])return '['+simple[tag]+(tag==='ol'?'=1':'')+']'+text+'[/'+simple[tag]+']';
   if(tag==='li')return '[*]'+text;
   if(tag==='a'&&n.getAttribute('href')){
     try{
       const a=webAddress(new URL(n.getAttribute('href'),'https://4pda.to/forum/').href);
       if(a&&!/[\[\]"]/.test(a))return '[url="'+a+'"]'+(text||a)+'[/url]'
     }catch{}
   }
   return text+(['div','p','tr'].includes(tag)?'\n':'')
 }
 const base=convert(content,0).trim();if(!base||base.length>400000)throw Error('Пустое или слишком большое сообщение');
 return {name:(name||'4PDA')+' · №'+id,base,origin:{name,date,post:id}}
}
function importDialog(){
 popup('Импортировать пост 4PDA');
 message('При загрузке редактор запросит только публичную страницу 4PDA без входа. Разметка будет восстановлена из видимого текста. Скрытые блоки и вложения могут отсутствовать.');
 const input=labeled('Прямая ссылка на сообщение','forumURL');
 input.placeholder='https://4pda.to/forum/index.php?…#entry…';
 submit('Загрузить для просмотра',async()=>{
   const id=postNumber(input.value);
   if(!/^\d{1,12}$/.test(id)||!webAddress(input.value.trim()))throw Error('Нужна ссылка на конкретное сообщение 4PDA');
   let html;
   try{html=await api.importPost(id)}catch{throw Error('Не удалось загрузить страницу без авторизации. Проверьте адрес или вставьте BBCode вручную.')}
   if(!dialog.open||!input.isConnected)return;
   const doc=parsePost(html,id);
   popup(doc.name);box.append(el('pre','sample',doc.base));choice('Открыть в новой вкладке',()=>newDoc(doc)).className='primary';
   choice('Отмена',()=>{})
 });
 input.focus()
}
