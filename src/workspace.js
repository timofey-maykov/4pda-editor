'use strict';
// The active draft stays at the top level for compatibility with the previous editor.
let recent=[],reopening=false;
let tabs=[],templates=[],saveUI,previewPick;
function sessionState(){
 updateEmptyButton();remember();
 return {...data,others:tabs.filter(t=>t!==data),active:tabs.indexOf(data),templates,recent}
}
function remember(){
 if(!data)return;
 Object.assign(data,{...selectionRange(),scroll:field.scrollTop,preview:$('canvas').scrollTop,opened:expanded().filter(d=>d.open).map(d=>d.dataset.index)})
}
function savePosition(){
 if(!data)return;
 clearTimeout(saveUI);saveUI=setTimeout(persist,230)
}
function initTabs(state){
 const {others=[],active=0,templates:saved=[],recent:closed=[],...current}=state;
 recent=Array.isArray(closed)?closed.filter(r=>r&&typeof r.id==='string'&&Number.isInteger(r.at)&&r.at>=0).slice(-30):[];
 tabs=others;templates=saved;tabs.splice(active,0,current);
 tabs.sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned));
 activate(current,true)
}
function togglePin(t){
 t.pinned=!t.pinned;
 tabs.sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned));
 drawTabs();persist()
}
function drawTabs(){
 const list=$('tabs');list.replaceChildren();
 const fixed=el('div','pinnedTabs'),free=el('div','normalTabs');
 for(const t of tabs){
   const button=el('button','tab',t.name);button.setAttribute('aria-pressed',String(t===data));
   button.title=t.name;button.onclick=()=>{if(t!==data)activate(t)};
   button.ondblclick=()=>renameTab(t);
   button.setAttribute('aria-haspopup','dialog');
   const wrap=el('div','tabPair'),close=action('×',()=>closeTab(t),'closeTab');
   wrap.oncontextmenu=e=>{
     e.preventDefault();
     const r=button.getBoundingClientRect();
     tabOptions(t,{x:e.clientX||r.left,y:e.clientY||r.bottom})
   };
   close.title='Закрыть вкладку '+t.name;close.setAttribute('aria-label',close.title);
   wrap.onmousedown=e=>{if(e.button===1)e.preventDefault()};
   wrap.onauxclick=e=>{if(e.button===1){e.preventDefault();closeTab(t)}};
   wrap.append(button);
   if(t===data||t.pinned){
     const pin=action('',()=>togglePin(t),'pinTab');pin.append(symbol('pin'));
     pin.title=(t.pinned?'Открепить':'Закрепить')+' вкладку '+t.name;
     pin.setAttribute('aria-label',pin.title);pin.setAttribute('aria-pressed',String(!!t.pinned));wrap.append(pin)
   }
   if(!t.pinned)wrap.append(close);
   (t.pinned?fixed:free).append(wrap)
 }
 if(fixed.childElementCount)list.append(fixed);
 if(free.childElementCount)list.append(free);
 updateEmptyButton();
 list.querySelector('.tab[aria-pressed=true]')?.parentElement.scrollIntoView({inline:'nearest',block:'nearest'});
 $('current').textContent=data.name;
}
function activate(t,initial=false){
 unfold();pauseSync();
 if(data)remember();
 clearTimeout(timer);clearTimeout(saveUI);clearHighlight();
 data=t;t.docId??=crypto.randomUUID();field.value=t.text;t.text=field.value;view='draft';toggle('versions',view,'v');
 $('find').hidden=true;$('query').value='';$('found').textContent='';
 $('post').replaceChildren();mode('split');drawTabs();render(undefined,new Set(t.opened));
 field.focus({preventScroll:true});field.setSelectionRange(t.start||0,t.end??t.start??0);
 field.scrollTop=t.scroll||0;$('canvas').scrollTop=t.preview||0;setPosition();
 if(!initial)persist()
}
function newDoc(t={},index=tabs.length){
 let number=tabs.length+1;
 while(tabs.some(tab=>tab.name==='Сообщение '+number))number++;
 const doc={name:'Сообщение '+number,base:'',...t,pinned:false,docId:crypto.randomUUID(),text:t.text??t.base??'',files:structuredClone(t.files||[])};
 const first=tabs.findIndex(t=>!t.pinned);
 tabs.splice(Math.max(first<0?tabs.length:first,index),0,doc);activate(doc)
}
function renameTab(t=data){
 ask('Название черновика','Название',t.name,v=>{if(v){t.name=v.slice(0,100);t.named=true;drawTabs();persist()}},'Переименовать')
}
function emptyTab(t){
 return !t.pinned&&!t.text&&!t.base&&!t.origin&&!t.files?.length&&!t.named&&/^Сообщение \d+$/.test(t.name)
}
function updateEmptyButton(){
 const count=tabs.filter(emptyTab).length;
 $('closeEmpty').hidden=count===0||tabs.length<2;
 $('closeEmpty').textContent='Закрыть пустые ('+count+')'
}
function removeTabs(remove){
 const at=tabs.indexOf(data);
 const neighbor=tabs.slice(at+1).find(t=>!remove.has(t))||tabs.slice(0,at).reverse().find(t=>!remove.has(t));
 tabs=tabs.filter(t=>!remove.has(t));
 if(!remove.has(data)){drawTabs();persist();return}
 if(neighbor)activate(neighbor);else newDoc()
}
function closeEmptyTabs(){
 const empty=tabs.filter(emptyTab);
 if(!empty.length)return;
 removeTabs(new Set(empty))
}
const closing=new WeakSet();
async function closeTab(t,archive=false,deleting=false){
 if(!tabs.includes(t)||closing.has(t))return;
 if(t.pinned)return notes('Вкладка закреплена. Нажмите на булавку, чтобы открепить её.');
 if(!archive&&emptyTab(t)){removeTabs(new Set([t]));return}
 closing.add(t);
 try{
   const contents=()=>JSON.stringify([t.text,t.base,t.files,t.name,t.origin]);
   const before=contents();
   if(t===data)remember();
   const id=await api.snapshot(t,(deleting?'Удалён · ':'Закрыт · ')+t.name,deleting?'deleted':'closed');
   if(!tabs.includes(t))return;
   if(t.pinned||before!==contents())return notes('Черновик изменился и остался открытым');
   if(!deleting){recent.push({id,at:tabs.indexOf(t)});recent=recent.slice(-30)}
   removeTabs(new Set([t]));
   notes(deleting?'Черновик в корзине раздела Версии':'Черновик сохранён в разделе Версии')
 }catch{notes('Не удалось сохранить версию. Черновик оставлен открытым')}
 finally{closing.delete(t)}
}
async function reopenTab(){
 if(reopening)return;
 if(!recent.length)return notes('Нет недавно закрытых черновиков');
 reopening=true;
 const item=recent.at(-1);
 try{
   const doc=await api.restore(item.id);
   recent=recent.filter(r=>r!==item);
   if(tabs.length===1&&emptyTab(data))tabs=[];
   newDoc(doc,item.at)
 }catch{notes('Копия недоступна. Проверьте раздел Версии.')}
 finally{reopening=false}
}
function tabOptions(t=data,point){
 popup(t.name);
 choice('Переименовать',()=>renameTab(t));
 choice('Создать копию',()=>newDoc({...t,name:t.name+' (копия)'}));
 choice(t.pinned?'Открепить вкладку':'Закрепить вкладку',()=>togglePin(t));
 if(!t.pinned)choice('Закрыть и сохранить в версиях',()=>closeTab(t,true));
 if(recent.length)choice('Вернуть закрытую вкладку',reopenTab);
 choice('Поиск по вкладкам и версиям',globalSearch);
 choice('Сверить с текстом форума',()=>{if(t!==data)activate(t);compareFresh()});
 if(tabs.length>1&&tabs.some(emptyTab))choice('Закрыть все пустые',closeEmptyTabs);
 choice('Новый черновик',()=>newDoc());
 choice('Версии и корзина',()=>{if(t!==data)activate(t);showVersions()});
 if(!t.pinned)choice('Удалить черновик…',()=>{
   popup('Удалить черновик?');
   message(t.name+' · '+t.text.length.toLocaleString('ru')+' симв.');
   message('Вкладка закроется. Вернуть черновик можно через Версии → Корзина. Ранее сохранённые копии останутся в версиях.');
   choice('Отмена',()=>{}).focus();
   choice('В корзину',()=>closeTab(t,true,true)).className='danger'
 }).className='danger';
 if(point){
   dialog.classList.add('context');
   dialog.style.left=Math.max(4,Math.min(point.x,innerWidth-dialog.offsetWidth-6))+'px';
   dialog.style.top=Math.max(4,Math.min(point.y,innerHeight-dialog.offsetHeight-6))+'px';
   box.querySelector('button').focus({preventScroll:true})
 }
}
function clearHighlight(){
 previewPick=null;$('mirror').hidden=true;$('mirror').replaceChildren();
}
function highlight(start,end,focus){
 unfold();pauseSync();
 const mirror=$('mirror'),mark=el('mark','',field.value.slice(start,end));
 mirror.replaceChildren(field.value.slice(0,start),mark,field.value.slice(end),'\u200b');
 mirror.hidden=false;mirror.style.width=field.clientWidth+'px';
 if(focus)selectRange(start,end);
 else field.setSelectionRange(start,end);
 const top=mark.getClientRects()[0]?.top;
 if(top!=null)field.scrollTop=Math.max(0,top-mirror.getBoundingClientRect().top+mirror.scrollTop-field.clientHeight*.35);
 mirror.scrollTop=field.scrollTop;setPosition();savePosition()
}
function rawOffset(node,offset){
 const info=result.positions.get(node);if(!info)return;
 let n=offset;
 if(!info.literal)for(const m of info.raw.matchAll(/&#(91|93|39|34|38|160);|&(amp|lt|gt|quot|nbsp);/gi)){
   if(m.index>=n)break;n+=m[0].length-1
 }
 return info.offset+n
}
function previewSelection(e){
 if(view!=='draft'||result.source!==field.value||e.target.closest('button'))return;
 const sel=window.getSelection();let start,end,text;
 if(sel.rangeCount&&!sel.isCollapsed){
   const range=sel.getRangeAt(0);
   if(!$('post').contains(range.commonAncestorContainer))return;
   start=rawOffset(range.startContainer,range.startOffset);end=rawOffset(range.endContainer,range.endOffset);
   if(start==null||end==null){
     const walker=document.createTreeWalker($('post'),NodeFilter.SHOW_TEXT);
     for(let n=walker.nextNode();n;n=walker.nextNode()){
       if(!result.positions.has(n)||!range.intersectsNode(n))continue;
       start??=rawOffset(n,0);if(range.endContainer.nodeType!==3||!result.positions.has(range.endContainer))end=rawOffset(n,n.length)
     }
   }
   text=sel.toString()
 }else{
   if(e.target.closest('.link,summary'))return;
   const cursor=document.caretPositionFromPoint(e.clientX,e.clientY),node=cursor?.offsetNode;
   if(!node||!result.positions.has(node))return;
   const at=Math.min(cursor.offset,node.length-1);
   const hit=document.createRange();hit.selectNodeContents(node);
   if(!Array.from(hit.getClientRects()).some(r=>r.left<=e.clientX&&r.right>=e.clientX&&r.top<=e.clientY&&r.bottom>=e.clientY))return;
   const word=new Intl.Segmenter('ru',{granularity:'word'}).segment(node.data).containing(at);
   if(!word)return;
   start=rawOffset(node,word.index);end=rawOffset(node,word.index+word.segment.length);text=word.segment
 }
 if(start==null||end==null||end<=start||!text.trim())return;
 if(activeMode!=='split')mode('split');
 highlight(start,end,e.type==='dblclick'||small.matches);
 previewPick={start,end,text}
}
function replaceRange(from,to,value){
 if(!['edit','split'].includes(activeMode))mode('split');
 clearHighlight();selectRange(from,to);
 const cmd=value?'insertText':'delete';
 if(!document.execCommand(cmd,false,value))field.setRangeText(value,from,to,'end');
 selectRange(from+value.length);change()
}
function labeled(label,id,value='',area=false){
 const wrap=el('label','',label),input=el(area?'textarea':'input');input.id=id;input.value=value;
 if(area)input.rows=5;wrap.append(input);box.append(wrap);return input
}
function action(label,fn,cls=''){
 const b=el('button',cls,label);b.onclick=fn;return b
}
function submit(label,fn){
 const err=el('p','error');err.setAttribute('role','alert');err.hidden=true;
 const b=action(label,async()=>{
   err.hidden=true;b.disabled=true;try{await fn()}catch(e){err.textContent=e.message;err.hidden=false;err.scrollIntoView({block:'nearest'})}finally{b.disabled=false}
 },'primary');
 box.append(err,b);return b
}
function postNumber(value){
 value=value.trim();if(/^\d+$/.test(value))return value;
 try{
   const url=new URL(value);if(!/^https?:$/.test(url.protocol)||!/(^|\.)4pda\.(to|ru)$/i.test(url.hostname))return '';
   return url.hash.match(/^#entry(\d+)$/)?.[1]||url.searchParams.get('p')||url.searchParams.get('pid')||''
 }catch{return ''}
}
function cite(){
 const {start,end}=selectionRange(),pick=previewPick;
 const doc=bbcode(field.value),q=doc.quotes.findLast(x=>x.pos<=start&&end<=x.end);
 const meta=q?.meta||data.origin||{},txt=pick?.text??field.value.slice(start,end);
 popup('Ответ с цитатой');
 const phrase=labeled('Цитата','phrase',txt,true);
 phrase.placeholder='Выделите фразу справа или вставьте цитату с форума';
 const author=labeled('Автор','author',meta.name),date=labeled('Дата и время','when',meta.date);
 const post=labeled('Ссылка на сообщение 4PDA или его номер','postId',meta.post);
 function parse(){
   const raw=phrase.value.trim();if(!/^\[quote[\s=\]]/i.test(raw))return;
   const parsed=bbcode(raw),quote=parsed.quotes[0];
   if(!quote||quote.end!==raw.length||!raw.toLowerCase().endsWith('[/quote]'))return;
   author.value=quote.meta.name||'';date.value=quote.meta.date||'';post.value=quote.meta.post||'';
   phrase.value=raw.slice(quote.body,-8).trim();
 }
 phrase.addEventListener('input',parse);if(!pick)parse();
 const label=el('label','','Куда добавить'),dest=el('select');dest.id='destination';
 dest.add(new Option('Новый ответ','new'));
 tabs.forEach((t,i)=>dest.add(new Option(t.name+(t===data?' (текущий)':''),i)));
 label.append(dest);box.append(label);
 message('Цитата добавится в конец выбранного черновика. Если номер не указан, обратной ссылки не будет.');
 submit('Вставить цитату',()=>{
   const id=postNumber(post.value),who=author.value.trim(),when=date.value.trim();
   if(!phrase.value.trim())throw Error('Выберите или введите фразу');
   if(post.value.trim()&&!/^[1-9]\d*$/.test(id))throw Error('Нужна ссылка на пост 4PDA или его номер');
   if(!who&&(id||when))throw Error('Укажите автора цитаты');
   if(/[\r\n\[\]]/.test(who+when))throw Error('Проверьте имя и дату');
   const safe=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;');
   const attrs=(who?' name="'+safe(who)+'"':'')+(when?' date="'+safe(when)+'"':'')+(id?' post='+id:'');
   let body=phrase.value.trim();
   if(pick&&phrase.value===pick.text)body=body.replaceAll('&','&amp;').replaceAll('[','&#91;').replaceAll(']','&#93;');
   const value='[quote'+attrs+']'+body+'[/quote]\n';
   if(bbcode(value).issues.some(i=>/закрыт|Лишний тег/.test(i.text)))throw Error('Выберите фразу без оборванных тегов');
   dialog.close();
   if(dest.value==='new')newDoc({name:who?'Ответ для '+who:'Ответ'});
   else if(tabs[+dest.value]!==data)activate(tabs[+dest.value]);
   const n=field.value.length;replaceRange(n,n,(n&&!field.value.endsWith('\n')?'\n':'')+value);field.scrollTop=field.scrollHeight
 });
 phrase.focus()
}
function setupWorkspace(){
 $('closeEmpty').onclick=closeEmptyTabs;
 $('newTab').onclick=()=>newDoc();$('tabMenu').onclick=()=>tabOptions();
 $('post').addEventListener('mouseup',previewSelection);$('post').ondblclick=previewSelection;
 $('post').addEventListener('keyup',e=>{if(e.shiftKey)previewSelection(e)});
 for(const id of ['cite','templates','files'])$(id).onmousedown=e=>e.preventDefault();
 $('cite').onclick=cite;$('templates').onclick=()=>templateMenu();$('files').onclick=()=>fileMenu();
 $('uploads').onchange=()=>{const files=[...$('uploads').files];$('uploads').value='';importFiles(files)};
 for(const name of ['mousedown','keydown','input'])field.addEventListener(name,clearHighlight);
 field.onscroll=()=>{$('mirror').scrollTop=field.scrollTop;savePosition()};
 $('post').addEventListener('toggle',savePosition,true);$('canvas').onscroll=savePosition;
 field.addEventListener('selectionchange',savePosition);
 new ResizeObserver(()=>{if(!$('mirror').hidden&&field.clientWidth)$('mirror').style.width=field.clientWidth+'px'}).observe(field);
}
function templateMenu(){
 popup('Личные шаблоны');
 const create=choice('Создать шаблон',()=>editTemplate());create.className='primary';
 if(!templates.length)message('Сохраните частые ответы с полями {{Устройство}}, {{Версия}} и {{Ссылка}}.');
 for(const t of templates){
   const row=el('div','row');row.append(action(t.title,()=>useTemplate(t)),action('Изменить',()=>editTemplate(t)));box.append(row)
 }
}
function editTemplate(t){
 popup(t?'Изменить шаблон':'Новый шаблон');
 const name=labeled('Название','tplTitle',t?.title),body=labeled('BBCode','tplBody',t?.body??field.value.slice(field.selectionStart,field.selectionEnd),true);
 body.placeholder='Для {{Устройство}} доступна версия {{Версия}}';
 message('Название в двойных фигурных скобках станет полем при вставке. Повторяющееся поле заполняется один раз.');
 submit('Сохранить шаблон',()=>{
   const title=name.value.trim();if(!title||!body.value.trim())throw Error('Введите название и текст');
   if(/\{\{\s*\}\}/.test(body.value))throw Error('Дайте имя каждому полю шаблона');
   if(templates.some(x=>x!==t&&x.title===title))throw Error('Название уже используется');
   if(t)Object.assign(t,{title,body:body.value});else templates.push({title,body:body.value});
   persist();templateMenu()
 });
 if(t)choice('Удалить шаблон',()=>{popup('Удалить шаблон '+t.title+'?');choice('Удалить',()=>{templates=templates.filter(x=>x!==t);persist();templateMenu()});choice('Отмена',templateMenu)});
 name.focus()
}
function useTemplate(t){
 const {start,end}=selectionRange();
 popup(t.title);const entries=new Map(),pattern=/\{\{([^{}\n]+)\}\}/g;
 for(const m of t.body.matchAll(pattern)){
   const key=m[1].trim();if(!entries.has(key))entries.set(key,labeled(key,'param'+entries.size))
 }
 const preview=el('pre','sample');box.append(preview);
 function refresh(){preview.textContent=t.body.replace(pattern,(raw,key)=>entries.get(key.trim()).value.trim()||raw)}
 refresh();for(const inp of entries.values())inp.oninput=refresh;
 submit('Вставить',()=>{
   for(const [key,input] of entries){
     if(!input.value.trim())throw Error('Заполните поле '+key);
     if(/^ссылка$/i.test(key)&&!webAddress(input.value.trim()))throw Error('Проверьте ссылку')
   }
   dialog.close();replaceRange(start,end,preview.textContent)
 })
}
function attachmentToken(f){return '[attachment="'+f.id+':'+f.name+'"]'}
function attachmentRefs(f){return bbcode(field.value,picture,new Set(),data.files).attachments.filter(a=>a.id===f.id)}
function replaceRefs(f,value){
 const refs=attachmentRefs(f);if(!refs.length)return;
 const from=refs[0].pos,to=refs.at(-1).end;let text=field.value.slice(from,to);
 for(const a of refs.reverse())text=text.slice(0,a.pos-from)+value+text.slice(a.end-from);
 replaceRange(from,to,text)
}
function logText(bytes){
 let text;
 try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{text=new TextDecoder('windows-1251').decode(bytes)}
 if(text.includes('\0'))throw Error('Нужен текстовый журнал');return text.replace(/\r\n?/g,'\n')
}
async function importFiles(list){
 const target=data,failures=[];
 for(const file of list){
   try{
     const ext=file.name.split('.').pop().toLowerCase(),log=/^(log|txt)$/.test(ext);
     if(!log&&!/^(jpeg|jpg|png|webp|gif)$/.test(ext))throw Error('Этот формат не поддерживается');
     if(!file.size||file.size>(log?400000:8388608))throw Error(log?'Нужен лог до 400 КБ':'Нужна картинка до 8 МБ');
     const bytes=new Uint8Array(await file.arrayBuffer());
     if(log)logText(bytes);else{
       const bitmap=await createImageBitmap(file);bitmap.close()
     }
     const key=await api.asset(bytes);target.files??=[];
     if(target.files.some(x=>x.key===key))throw Error('Файл уже есть в списке');
     target.files.push({key,log,id:'local-'+key.slice(0,12),name:file.name.replace(/[\[\]"\r\n:]/g,'_')})
   }catch(e){failures.push(file.name+' ('+e.message+')')}
 }
 persist();
 if(target===data)render();
 if(target===data&&dialog.open&&$('addFiles')){
   fileMenu();for(const failure of failures)box.append(el('p','error',failure))
 }else if(failures.length)notes(failures.join(', '))
}
const assetCache=new Map();
async function imageURL(key){
 if(!assetCache.has(key)){
   const bytes=await api.readAsset(key);
   const blob=new Blob([bytes]);const bmp=await createImageBitmap(blob);
   const canvas=el('canvas');const scale=Math.min(1,1600/bmp.width,1600/bmp.height);
   canvas.width=Math.max(1,Math.round(bmp.width*scale));canvas.height=Math.max(1,Math.round(bmp.height*scale));
   canvas.getContext('2d').drawImage(bmp,0,0,canvas.width,canvas.height);bmp.close();
   if(assetCache.size>=15)assetCache.delete(assetCache.keys().next().value);
   assetCache.set(key,canvas.toDataURL())
 }
 return assetCache.get(key)
}
async function paintFile(node,f){
 try{
   if(f.log){node.textContent='Файл · '+f.name;return}
   const img=el('img');img.alt=f.name;img.src=await imageURL(f.key);
   if(node.isConnected)node.replaceChildren(img)
 }catch{node.textContent='Нет локальной копии · '+f.name}
}
function fileMenu(){
 const range=selectionRange();popup('Вложения черновика');
 const add=action('Добавить файлы',()=>$('uploads').click(),'primary');add.id='addFiles';box.append(add,action('Вставить снимок из буфера',pastePicture));
 message('Картинки до 8 МБ, TXT и LOG до 400 КБ. Файлы хранятся локально. После загрузки на форум укажите присвоенный номер.');
 const files=data.files||[];
 if(files.length>1)box.append(action('Вставить все по порядку',()=>{
   dialog.close();replaceRange(range.start,range.end,files.map(attachmentToken).join('\n'))
 }));
 for(const [i,f] of files.entries()){
   const row=el('div','fileRow'),label=el('strong','',f.name),buttons=el('div','fileActions');
   const preview=el('span','mini');row.append(label,el('div','',f.id.startsWith('local-')?'Нужен номер вложения':'Вложение №'+f.id));
   if(!f.log){row.prepend(preview);paintFile(preview,f)}
   buttons.append(action('Вставить',()=>{dialog.close();replaceRange(range.start,range.end,attachmentToken(f))}));
   if(!f.log&&/\.png$/i.test(f.name))buttons.append(action('Сохранить PNG',async()=>{
     try{if(await api.exportPNG(f.key))message('Снимок сохранён на устройстве.')}catch{message('Не удалось сохранить снимок. Проверьте формат и доступ к папке.')}
   }));
   if(f.log)buttons.append(action('Вставить кодом',async()=>{
     try{
       const log=logText(await api.readAsset(f.key));if(!row.isConnected||!dialog.open)return;
       if(/\[\/code\]/i.test(log))throw Error('В логе есть закрывающий тег. Прикрепите файл отдельно.');
       dialog.close();replaceRange(range.start,range.end,'[code]'+log+'[/code]')
     }catch(e){message(e.message)}
   }));
   buttons.append(action(f.id.startsWith('local-')?'Указать номер':'Изменить номер',()=>{
     popup('Номер вложения на форуме');const num=labeled('Номер для '+f.name,'fileID',/^\d+$/.test(f.id)?f.id:'');
     submit('Применить',()=>{
       const id=num.value.trim();
       if(!/^[1-9]\d*$/.test(id)||files.some(x=>x!==f&&x.id===id))throw Error('Введите свободный числовой номер');
       dialog.close();replaceRefs(f,attachmentToken({...f,id}));f.id=id;render();persist()
     });num.focus()
   }));
   for(const step of [-1,1]){
     const other=files[i+step];if(!other)continue;
     buttons.append(action(step<0?'Выше':'Ниже',()=>{
       [files[i],files[i+step]]=[other,f];persist();fileMenu()
     }))
   }
   buttons.append(action('Убрать',()=>{
     popup('Убрать файл из черновика?');message(f.name+'. Его теги будут удалены из текста. Исходный файл останется на диске.');
     choice('Убрать',()=>{replaceRefs(f,'');files.splice(i,1);render();persist();fileMenu()});choice('Отмена',fileMenu)
   }));
   row.append(buttons);box.append(row)
 }
}
async function checkFiles(){
 const failures=[];
 for(const f of data.files||[])try{await api.readAsset(f.key)}catch{failures.push({pos:attachmentRefs(f)[0]?.pos||0,text:'Файл не найден или повреждён: '+f.name})}
 return failures
}
async function inspectDraft(copying=false,forum=false){
 render();const draft=data,source=field.value,report=result;
 const pending=(data.files||[]).filter(x=>x.id.startsWith('local-'));
 const problems=[...report.issues,...await checkFiles()];
 if(draft!==data||field.value!==source)return notes('Черновик изменился, повторите проверку');
 const local=report.attachments.some(x=>x.id.startsWith('local-'));
 const privacy=privateValues(source);
 if(forum){
   if(!source.trim())return notes('Сначала напишите сообщение');
   if(!privacy.length&&!pending.length&&!local&&!problems.some(x=>!x.warning))return forum==='direct'?reviewForum(draft,source,problems):forumDraft(draft,source);
   notes('Перед передачей проверьте данные, разметку и вложения')
 }
 if(copying&&!privacy.length&&!problems.length&&!pending.length&&!local)return copy(source);
 popup(copying?'Перед копированием':'Проверка разметки');
 message('Проверка выполняется на устройстве. Доступность страниц на сервере не проверяется.');
 if(privacy.length){
   box.append(el('strong','error','Возможно, в тексте есть пароли или ключи · '+privacy.length));
   message('Выбранные значения заменятся на *** только в копии текста. Проверьте остальные данные и вложения отдельно.');
   const skipped=new Set(),masked=()=>maskedCopy(source,privacy.filter((_,i)=>!skipped.has(i)));
   const safeCopy=choice('Скопировать со скрытыми данными',()=>copy(masked()));safeCopy.className='primary';
   const sample=el('details'),preview=el('pre','sample',masked()),opts=el('div','linkList');
   sample.append(el('summary','','Выбрать значения и проверить копию'),opts,preview);box.append(sample);
   let lineNo=1,prev=0;
   for(const [i,m] of privacy.slice(0,100).entries()){
     lineNo+=source.slice(prev,m.start).split('\n').length-1;prev=m.start;
     const label=el('label'),input=el('input');input.type='checkbox';input.checked=true;
     label.append(input,el('span','','Строка '+lineNo+' · значение '+(i+1)));opts.append(label);
     input.onchange=()=>{if(input.checked)skipped.delete(i);else skipped.add(i);safeCopy.disabled=skipped.size===privacy.length;preview.textContent=masked()}
   }
   if(privacy.length>100)opts.append(el('span','','Остальные значения будут скрыты автоматически.'))
 }
 if(report.links.some(x=>webAddress(x.address)))choice('Проверить ссылки в сети',()=>linksDialog(report));
 if(!problems.length&&!pending.length)message('Ошибок разметки не найдено.');
 if(pending.length){message('Загрузите на форум и укажите номера: '+pending.map(f=>f.name).join(', '));choice('Открыть вложения',fileMenu)}
 for(const warning of [false,true]){
   const rows=problems.filter(x=>!!x.warning===warning);if(!rows.length)continue;
   box.append(el('strong',warning?'':'error',(warning?'Рекомендации':'Ошибки')+' · '+rows.length));
   for(const i of rows.slice(0,100)){
     choice('Строка '+source.slice(0,i.pos).split('\n').length+' · '+i.text,()=>{
       const tag=source.slice(i.pos).match(/^\[[^\]\n]*\]/)?.[0];locate(i.pos,tag?.length||1)
     });
     if(i.fix)choice('Посмотреть исправление',()=>reviewEdit('Закрыть ссылку до вложенной',i.fix))
   }
   if(rows.length>100)message('Показаны первые 100 замечаний этой группы.')
 }
 choice('Показать адреса ссылок ('+report.links.length+')',()=>{
   popup('Ссылки в черновике');
   for(const i of report.links.slice(0,500))choice(i.text+' · '+i.address,()=>locate(i.pos,source.indexOf(']',i.pos)-i.pos+1))
 });
 if(copying)choice(privacy.length?'Скопировать оригинал без скрытия':local?'Скопировать с локальными метками':'Всё равно скопировать',()=>copy(source))
}
function reviewEdit(title,{from,to,value}){
 const old=field.value;popup(title);
 for(const [label,text,kind] of [['Было',old.slice(from,to),'del'],['Станет',value,'add']]){
   box.append(el('strong','',label),el('pre','sample '+kind,text))
 }
 choice('Применить',()=>{if(field.value!==old)return notes('Текст изменился');replaceRange(from,to,value);locate(from,value.length)}).className='primary';
 choice('Отмена',()=>{})
}

function sectionMenu(){
 render();popup('Разделы и якоря');
 const search=labeled('Поиск по названию','sectionQuery');
 const tree=el('div','tree');box.append(tree);
 function jump(pos,node){
   dialog.close();if(view!=='draft'){version('draft');node=result.parts.find(p=>p.pos===pos)?.node||[...result.anchors.values()].find(x=>x.pos===pos)?.node}
   for(let parent=node;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
   locate(pos,field.value.indexOf(']',pos)-pos+1);node?.scrollIntoView({block:'center'})
 }
 function move(a,b){
   if(b.pos<a.pos)[a,b]=[b,a];
   const text=field.value;
   reviewEdit('Поменять разделы местами',{from:a.pos,to:b.end,value:text.slice(b.pos,b.end)+text.slice(a.end,b.pos)+text.slice(a.pos,a.end)})
 }
 const groups=new Map();
 for(const p of result.parts){
   const parent=p.node.parentElement;
   if(!groups.has(parent))groups.set(parent,[]);
   groups.get(parent).push(p)
 }
 function build(){
   tree.replaceChildren();const q=search.value.trim().toLowerCase();
   const match=text=>text.toLowerCase().includes(q);
   if(!q)tree.append(action('Начало сообщения',()=>jump(0)));
   for(const p of result.parts){
     if(!match(p.text))continue;
     const row=el('div','row'),family=groups.get(p.node.parentElement),index=family.indexOf(p);
     let depth=0;for(let n=p.node.parentElement;n;n=n.parentElement)if(n.tagName==='DETAILS')depth++;
     row.style.paddingLeft=Math.min(depth,5)*14+'px';row.append(action(p.text,()=>jump(p.pos,p.node)));
     for(const step of [-1,1]){
       const other=family[index+step];if(!other)continue;
       const b=action(step<0?'Выше':'Ниже',()=>move(p,other));
       b.title='Поменять местами с разделом '+other.text;
       if(q||result.issues.some(i=>/Лишний тег|Не закрыт/.test(i.text)))b.disabled=true;
       row.append(b)
     }
     tree.append(row)
   }
   for(const [name,mark] of result.anchors)if(match(name))tree.append(action('Якорь · '+name,()=>jump(mark.pos,mark.node)));
   if(!q)tree.append(action('Конец сообщения',()=>jump(field.value.length)));
   if(!tree.childElementCount)tree.append(el('p','','Совпадений нет'))
 }
 search.oninput=build;build();search.focus()
}
function restorePiece(restored,range){
 popup('Фрагмент из версии');
 message('Выделите нужный фрагмент. Он заменит выделение в черновике или вставится на месте курсора.');
 const text=labeled(restored.name,'oldFragment',restored.text,true);text.rows=11;text.readOnly=true;
 submit('Посмотреть замену',()=>{
   if(text.selectionStart===text.selectionEnd)throw Error('Выделите текст в сохранённой версии');
   reviewEdit('Вернуть фрагмент',{from:range.start,to:range.end,value:text.value.slice(text.selectionStart,text.selectionEnd)})
 })
}
function changedText(text,other){
 if(other===undefined)return document.createTextNode(text||' ');
 let start=0,end=0,n=Math.min(text.length,other.length);
 while(start<n&&text[start]===other[start])start++;
 while(start+end<n&&text.at(-1-end)===other.at(-1-end))end++;
 if(start&&/[\ud800-\udbff]/.test(text[start-1]))start--;
 if(end&&/[\udc00-\udfff]/.test(text[text.length-end]))end--;
 const node=el('span','diffText');
 node.append(text.slice(0,start),el('mark','',text.slice(start,text.length-end)),text.slice(text.length-end));return node
}
