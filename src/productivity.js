'use strict';
function saveArchive(){
 popup('Архив черновика');
 message('Один файл с текстом, оригиналом и локальными вложениями текущей вкладки. До 64 вложений и 32 МБ суммарно. Файл без шифрования, в нём могут быть личные данные. Не загружайте его на форум.');
 submit('Сохранить архив',async()=>{
   try{const saved=await api.pack(data);dialog.close();if(saved)notes('Архив сохранён')}
   catch{throw Error('Не удалось сохранить архив. Проверьте размер и доступность файлов.')}
 })
}
async function openArchive(){
 popup('Открыть архив черновика');
 const wait=el('span','','Выберите файл .4pda');box.append(wait);
 try{
   const doc=await api.unpack();if(!wait.isConnected||!dialog.open)return;
   dialog.close();if(doc)newDoc(doc)
 }catch{wait.className='error';wait.textContent='Не удалось прочитать архив. Проверьте формат, размер и целостность файла.'}
}
function globalSearch(){
 const range=selectionRange();
 popup('Поиск по вкладкам и версиям');
 const input=labeled('Ник, ссылка или фраза','everywhere'),info=el('p'),list=el('div','foundDocs');
 input.maxLength=512;box.append(info,list);input.focus();let serial=0,timer;
 const pick=(v,cls,title,callback)=>{
   const row=el('div','row'),b=action('',callback,cls);b.append(el('strong','',title),el('span','',v.snippet));row.append(b);list.append(row);
   if(v.id)row.append(action('Фрагмент',async()=>{
     try{const doc=await api.restore(v.id);if(!dialog.open||!row.isConnected)return;restorePiece(doc,range);
       if(v.pos>=0){const old=$('oldFragment');old.focus();old.setSelectionRange(v.pos,v.pos+input.value.trim().length)}
     }catch{info.textContent='Версия недоступна'}
   }))
 };
 input.oninput=()=>{
   const q=input.value.trim().toLowerCase(),token=++serial;clearTimeout(timer);list.replaceChildren();info.textContent='';
   if(!q)return;
   const jump=pos=>{if(pos>=0)locate(pos,q.length)};
   for(const t of tabs){
     const pos=t.text.toLowerCase().indexOf(q);
     if(pos<0&&![t.name,t.origin?.name,t.origin?.post].some(n=>n?.toLowerCase().includes(q)))continue;
     pick({snippet:t.text.slice(Math.max(0,pos-32),pos+100)},'hitTab','Вкладка · '+t.name,()=>{
       dialog.close();if(data!==t)activate(t);jump(pos)
     })
   }
   info.textContent='Ищу в версиях…';
   timer=setTimeout(async()=>{
     try{
       const old=await api.searchHistory(q);
       if(!input.isConnected||token!==serial||!dialog.open)return;
       for(const v of old)pick(v,'hitVersion','Версия · '+v.name+' · '+new Date(Number(v.id.slice(0,13))).toLocaleString('ru-RU'),async()=>{
         try{const doc=await api.restore(v.id);if(!dialog.open||!input.isConnected||token!==serial)return;dialog.close();newDoc(doc);jump(v.pos)}
         catch{info.textContent='Версия недоступна'}
       });
       info.textContent=list.childElementCount?'Найдено документов: '+list.childElementCount+(old.length===100?' · показаны первые 100 версий':''):'Ничего не найдено'
     }catch{info.textContent='Не удалось проверить версии'}
   },220)
 }
}
function changeGroups(base,next){
 const groups=[];
 for(const row of difference(base,next)){
   const at=row.type==='del'?row.line-1:row.origin;
   let g=groups.at(-1);
   if(!g||g.end!==at){g={start:at,end:at,lines:[]};groups.push(g)}
   if(row.type==='del')g.end++;else g.lines.push(row.text)
 }
 return groups
}
function compareFresh(){
 popup('Сверить с текстом форума');
 message('Вставьте актуальный BBCode из формы редактирования. Сравнение с исходником этой вкладки выполняется локально. Черновик не изменится.');
 const fresh=labeled('Текст форума','fresh','',true);fresh.rows=9;fresh.focus();
 submit('Сравнить',()=>{
   if(!fresh.value)throw Error('Вставьте исходный BBCode');
   const base=data.base,old=base.split('\n'),mine=changeGroups(base,field.value),other=changeGroups(base,fresh.value);
   popup('Сравнение с исходником');
   message('Показаны изменения относительно оригинала. Нажатие на строку в этом окне ничего не заменяет.');
   if(!other.length)message('Текст форума совпадает с исходником.');
   if(!mine.length)message('В черновике пока нет правок.');
   const groups=[...mine.map(g=>({...g,side:'Черновик'})),...other.map(g=>({...g,side:'Форум'}))].sort((a,b)=>a.start-b.start);
   if(groups.length>500){message('Слишком много изменений. Сравните текст по разделам.');return}
   for(const g of groups){
     const opposite=g.side==='Форум'?mine:other;
     const overlap=opposite.filter(h=>g.start===h.start||g.end>h.start&&h.end>g.start);
     const same=overlap.some(h=>h.start===g.start&&h.end===g.end&&JSON.stringify(h.lines)===JSON.stringify(g.lines));
     const conflict=overlap.length&&!same;
     const label=(g.start===g.end?'Вставка перед строкой ':'Строка ')+(g.start+1)+(g.end>g.start+1?'…'+g.end:'');
     const group=el('div',conflict?'conflict':'comparison');
     group.append(el('strong','',label+' · '+g.side+(conflict?' · правки пересекаются':same?' · одинаковая правка':'')));
     if(g.end>g.start)group.append(el('pre','sample del',old.slice(g.start,g.end).join('\n')));
     if(g.lines.length)group.append(el('pre','sample add',g.lines.join('\n')));
     box.append(group)
   }
 })
}
function privateValues(source){
 const parts=[];
 const patterns=[
   /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|$)/g,
   /\b(?:authorization|proxy-authorization|cookie|set-cookie)\s*:\s*([^\r\n\[]+)/gi,
   /(?:^|[\s"'?&;,{}\[\]])(?:password|passwd|passphrase|pass|pwd|psk|wifi_key|token|(?:access|refresh|api|auth|session)[_-]?(?:key|token|id)|secret|private[_-]?key|option\s+key|пароль|токен)["']?[ \t]*(?:[:=]|\s)[ \t]*("[^"\n]*"|'[^'\n]*'|[^\s,;&\[\]}]+)/giu,
   /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[\w]{30,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)\b/g,
   /\bhttps?:\/\/[^/@\s:]+:([^/@\s]+)@/gi
 ];
 for(const re of patterns)for(const m of source.matchAll(re)){
   const value=m[1]||m[0];if(!value.trim()||/^["']?\*+["']?$/.test(value))continue;
   const start=m.index+m[0].lastIndexOf(value);parts.push({start,end:start+value.length})
 }
 parts.sort((a,b)=>a.start-b.start);
 const ranges=[];
 for(const part of parts){
   const prev=ranges.at(-1);
   if(prev&&part.start<prev.end)prev.end=Math.max(prev.end,part.end);else ranges.push(part)
 }
 return ranges
}
function maskedCopy(source,parts){
 let cursor=0,masked='';
 for(const m of parts){
   if(m.end<=cursor)continue;
   masked+=source.slice(cursor,m.start)+'***'
   cursor=m.end
 }
 return masked+source.slice(cursor)
}
async function receiveChrome({action,id,author,date,text}){
 if(dialog.open){notes('Закройте диалог редактора и повторите передачу из Chrome');return false}
 const origin={post:id,name:author,date,mode:action==='quote'?'reply':'edit'};
 const source=text.replace(/\r\n?/g,'\n');
 if(action==='quote'){
   const name=author.replace(/[\[\]"\r\n]/g,'').trim(),safe=source.replaceAll('&','&amp;').replaceAll('[','&#91;').replaceAll(']','&#93;');
   const attrs=(name?' name="'+name+'"':'')+(date&&/^[\d., :]+$/.test(date)?' date="'+date+'"':'')+' post='+id;
   newDoc({name:'Ответ '+(name||'на пост №'+id),text:'[quote'+attrs+']'+safe+'[/quote]\n',origin});
   field.setSelectionRange(field.value.length,field.value.length)
 }else{
   const t=tabs.find(t=>t.origin?.post===id&&t.base===source);
   if(t)activate(t);
   else newDoc({name:(action==='header'?'Шапка':'Пост')+' №'+id,base:source,origin})
 }
 try{await api.persist(sessionState());notes('Получено из Chrome. Копия сохранена на устройстве');return true}
 catch{notes('Не удалось сохранить. Сохраните текст в файл');return false}
}

// Old Chrome drafts carried the post number but no explicit action.
async function forumDraft(draft,source){
 const {post,mode}=draft.origin||{};
 const button=$('toForum');
 async function deliver(id,kind){
   if(!/^[1-9]\d{0,11}$/.test(id||''))throw Error('Вставьте ссылку на конкретное сообщение или его номер');
   if(draft!==data||field.value!==source)throw Error('Текст изменился, повторите проверку');
   if(button.disabled)return;
   button.disabled=true;
   try{
     await api.persist(sessionState());
     notes(kind==='reply'?'Открываю ответ в Chrome…':'Открываю правку в Chrome…');
     const result=await api.toForum({id,kind,text:source,base:kind==='edit'?draft.base:''});
     if(result!=='ok')throw Error(({
       missing:'Откройте Chrome с обновлённым расширением 4PDA Редактор, затем повторите.',
       profiles:'Расширение запущено в нескольких профилях Chrome. Оставьте его в нужном профиле.',
       size:'Текст слишком большой для передачи. Используйте копирование BBCode.',
       occupied:'В форме уже есть ответ. Ваш текст в браузере сохранён без изменений.',
       changed:'Исходник в форме отличается от оригинала. Откройте актуальную копию из Chrome и сравните тексты.',
       denied:'Нет подходящей формы. Проверьте вход на форум и доступ к сообщению.',
       timeout:'Нет подтверждения от Chrome. Проверьте открытую вкладку перед повтором.',
       busy:'В Chrome уже открывается другая форма.'
     })[result]||'Не удалось подтвердить передачу. Проверьте форму в Chrome.');
     notes('Текст в Chrome. Проверьте форму перед отправкой.')
   }finally{button.disabled=false}
 }
 if(!post){
   popup('Ответ на форуме');
   message('Укажите сообщение в нужной теме. В Chrome откроется новый ответ без публикации.');
   const input=labeled('Ссылка на пост или номер сообщения','replyTarget');
   submit('Открыть ответ в Chrome',async()=>{await deliver(postNumber(input.value),'reply');dialog.close()});
   input.focus();return
 }
 try{await deliver(post,mode==='reply'||!draft.base?'reply':'edit')}
 catch(e){popup('Передача на форум');message(e.message);choice('Закрыть',()=>{})}
}
