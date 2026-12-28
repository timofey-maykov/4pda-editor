'use strict';
const $=id=>document.getElementById(id), field=$('source'),dialog=$('popup'),box=$('contents'),api=window.studio;
const small=matchMedia('(max-width:870px)');
let data,sample,picture,result,view='draft',timer,toastID,saveSerial=0,activeMode='split',stamp=0;
const notes=message=>{clearTimeout(toastID);$('toast').textContent=message;$('toast').hidden=false;toastID=setTimeout(()=>$('toast').hidden=true,3700)};
dialog.addEventListener('click',e=>{
 if(e.target!==dialog||!dialog.classList.contains('context'))return;
 const r=dialog.getBoundingClientRect();
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()
});
function popup(title){
 dialog.classList.remove('context');dialog.style.removeProperty('left');dialog.style.removeProperty('top');
 if(!dialog.open)dialog.showModal();
 box.replaceChildren();$('caption').textContent=title
}
function message(text){box.append(el('p','',text))}
function choice(name,fn){
 const b=el('button','',name);b.onclick=()=>{dialog.close();fn()};box.append(b);return b
}
function ask(title,label,initial,ok,action='Вставить'){
 popup(title);
 const l=el('label','',label),input=el('input');input.value=initial;l.append(input);box.append(l);
 const submit=choice(action,()=>ok(input.value.trim()));
 input.onkeydown=e=>{if(e.key==='Enter')submit.click()};input.select()
}
$('close').textContent='×';$('close').onclick=()=>dialog.close();$('help').textContent='?';
const toggle=(id,val,key)=>$(id).querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset[key]===val)));
function mode(name){
 if(small.matches&&name==='split') name='edit';
 activeMode=name;$('main').dataset.mode=name;toggle('views',name,'mode');
 if(name==='diff')diff();else requestAnimationFrame(measureLines)
}
$('views').onclick=e=>{const name=e.target.closest('button')?.dataset.mode;if(name)mode(name)};
small.onchange=()=>{if(activeMode==='split')mode('edit');else if(!small.matches&&activeMode==='edit')mode('split')};
$('return').onclick=()=>mode('split');
$('widths').onclick=e=>{const w=e.target.closest('button')?.dataset.width;if(!w)return;toggle('widths',w,'width');$('canvas').classList.toggle('phone',w==='phone')};
function version(v){clearHighlight();view=v;toggle('versions',view,'v');render()}
$('versions').onclick=e=>{if(e.target.dataset.v)version(e.target.dataset.v)};
function expanded(){return Array.from($('post').querySelectorAll('details'))}
function labelExpand(){
 const all=expanded();
 $('expand').disabled=!all.length;$('expand').textContent=all.length&&all.every(x=>x.open)?'Свернуть всё':'Раскрыть всё'
}
function expand(state){for(const d of expanded())d.open=state;labelExpand()}
$('expand').onclick=()=>expand(expanded().some(d=>!d.open));
$('post').addEventListener('toggle',labelExpand,true);
$('post').onclick=e=>{
 if(!window.getSelection().isCollapsed&&$('post').contains(window.getSelection().anchorNode)){e.preventDefault();return}
 const a=e.target.closest('.link');
 if(a){
   e.preventDefault();
   showAddress(a.dataset.address,+a.dataset.pos);return
 }
 if(e.target.closest('summary')&&(e.ctrlKey||e.metaKey)){e.preventDefault();$('expand').click()}
};
function showAddress(raw,pos){
   const address=webAddress(raw),mail=raw.startsWith('mailto:');
   popup(mail?'Электронная почта':'Адрес ссылки');
   const shownAddress=address||raw;
   const label=el('p','address');label.dir='ltr';
   if(address){
     const url=new URL(address);
     label.append(url.protocol+'//',el('strong','',url.host),url.href.slice(url.origin.length));
   }else label.textContent=shownAddress;
   box.append(label);
   if(address){
     const launch=choice('Открыть в браузере',async()=>{
       try{await api.openWeb(address)}
       catch{notes('Не удалось открыть браузер. Скопируйте адрес и откройте его вручную.')}
     });
     launch.className='primary';launch.prepend(symbol('url'))
   }else if(!mail)message('Можно открыть только веб-ссылки HTTP и HTTPS без логина и пароля.');
   choice('Скопировать адрес',()=>copy(mail?shownAddress.slice(7):raw));
   if(view==='draft'&&Number.isFinite(pos))choice('Перейти к коду ссылки',()=>locate(pos,field.value.indexOf(']',pos)-pos+1))
}
$('post').onkeydown=e=>{if(e.target.matches('.link')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click()}};
function setPosition(){
 const pos=field.selectionStart,prefix=field.value.slice(0,pos);
 $('position').textContent='Стр. '+prefix.split('\n').length+', ст. '+(pos-prefix.lastIndexOf('\n'))
}
function render(caret,restoreOpen){
 const opened=restoreOpen??new Set(expanded().filter(n=>n.open).map(n=>n.dataset.index));
 const y=$('canvas').scrollTop;
 result=bbcode(field.value,picture,opened,data.files);
 const shown=view==='base'?bbcode(data.base,picture,opened,data.files):result;
 $('post').replaceChildren(shown.root);
 for(const n of $('post').querySelectorAll('[data-asset]'))paintFile(n,data.files.find(x=>x.key===n.dataset.asset));
 $('files').textContent='Вложения'+(data.files?.length?' ('+data.files.length+')':'');
 let reveal;
 if(view==='draft'&&Number.isInteger(caret)){
   for(const part of shown.parts){
     if(part.pos<caret&&caret<part.end&&!part.node.open){part.node.open=true;reveal=part.node}
   }
 }
 $('canvas').scrollTop=y;
 if(reveal&&activeMode==='split')reveal.scrollIntoView({block:'nearest'});
 if(!$('post').hasChildNodes())$('post').append(el('div','empty','Введите BBCode, чтобы увидеть сообщение'));
 $('current').textContent=data.name;$('current').title=data.name;
 document.querySelector('#right .offline').textContent=view==='draft'?'Выделите фразу, чтобы найти её в коде':'Оригинал · только чтение';
 $('amount').textContent=field.value.length.toLocaleString('ru')+' симв.';
 $('count').textContent='Спойлеры · '+shown.parts.length+'     Ссылки · '+shown.links.length;
 $('reset').disabled=field.value===data.base;
 $('inspect').textContent=result.issues.length?'Замечания · '+result.issues.length:'Проверить разметку';
 $('inspect').classList.toggle('problem',!!result.issues.length);
 setPosition();labelExpand();reflectLive();indexPreview();paintSource()
}
function persist(){
 const id=++saveSerial;
 if(!api)return;
 api.persist(sessionState()).then(()=>{if(id===saveSerial)$('status').textContent='Сохранено на устройстве'}).catch(()=>{if(id===saveSerial)$('status').textContent='Ошибка записи. Сохраните файл вручную'})
}
function change(){
 unfold();
 clearHighlight();
 data.text=field.value;view='draft';toggle('versions',view,'v');
 clearTimeout(timer);timer=setTimeout(render,45,field.selectionStart);persist()
}
field.oninput=change;field.onselect=setPosition;field.onclick=setPosition;field.onkeyup=setPosition;
function selectRange(a,b=a){
 unfold();
 field.focus();field.setSelectionRange(a,b)
}
function locate(pos,len=0){
 unfold();
 if(!['edit','split'].includes(activeMode))mode('split');
 highlight(pos,pos+len,true)
}
function diff(){
 const rows=difference(data.base,field.value);$('patch').replaceChildren();
 if(!rows.length){$('patch').append(el('div','empty','Черновик совпадает с исходником'));return}
 const positions=[0];for(const m of field.value.matchAll(/\n/g))positions.push(m.index+1);
 for(const [i,r] of rows.slice(0,2000).entries()){
   const pair=r.type==='add'?rows[i-1]:rows[i+1];
   const other=pair&&pair.type!==r.type&&pair.target===r.target?pair.text:undefined;
   const line=el('button','line '+r.type);line.append(el('span','',(r.type==='add'?'+ ':'− ')+r.line),changedText(r.text,other));
   line.onclick=()=>locate(positions[r.target]??field.value.length,r.type==='add'?r.text.length:0);$('patch').append(line)
 }
 if(rows.length>2000)$('patch').append(el('div','empty','Показаны первые 2 000 изменений'))
}
const toolData=[
 ['undo','','Отменить'],['redo','','Повторить'],null,
 ['b','B','Жирный'],['i','I','Курсив'],['u','U','Подчёркивание'],['s','S','Зачёркивание'],['sub','x₂','Подстрочный текст'],['sup','x²','Надстрочный текст'],null,
 ['left','≡','Влево'],['center','≡','По центру'],['right','≡','Вправо'],null,['url','↗','Вставить гиперссылку'],['quote','❞','Вставить цитату'],['offtop','OFF','Оффтоп'],['code','CODE','Вставить код'],['spoiler','⊞','Спойлер с названием'],['plain','⊟','Спойлер'],['hide','◩','Скрытый текст'],['list','☷','Список'],['num','1.','Нумерованный список'],['cur','K','Сообщение куратора'],null,['color','Цвет','Цвет текста'],['size','Размер','Размер текста'],['search','⌕','Найти в коде']
];
function selectionRange(){return {start:field.selectionStart,end:field.selectionEnd}}
function wrap(tag,{start,end}=selectionRange()){
 const chosen=field.value.slice(start,end);
 const insert=(k,attr='',body=chosen)=>{
   const op='['+k+attr+']',full=op+body+'[/'+k+']';
   selectRange(start,end);
   if(!document.execCommand('insertText',false,full))field.setRangeText(full,start,end,'end');
   selectRange(start+op.length,start+op.length+body.length);change()
 };
 if(tag==='undo'||tag==='redo'){field.focus();document.execCommand(tag);return}
 switch(tag){
 case 'url':ask('Вставить ссылку','Адрес',/^https?:\/\//i.test(chosen)?chosen:'https://',v=>{
   try{if(!webAddress(v)||/["\]\r\n]/.test(v))throw Error();insert('url','="'+v+'"',chosen||'Название ссылки')}catch{notes('Проверьте адрес ссылки')}
 });break;
 case 'spoiler':ask('Вставить спойлер','Название','',v=>insert('spoiler','='+(v.replace(/[\[\]]/g,'')||'Подробнее')));break;
 case 'plain':insert('spoiler');break;
 case 'anchor':ask('Якорь','Имя без пробелов',chosen,v=>{
   if(!v||/[\s[\]]/.test(v))return notes('Задайте имя без пробелов и скобок');
   insert('anchor','',v)
 });break;
 case 'email':ask('Электронная почта','Адрес',chosen.includes('@')?chosen:'',v=>{
   if(!/^[^@\s[\]"]+@[^@\s[\]"]+\.[^@\s[\]"]+$/.test(v))return notes('Проверьте адрес почты');
   insert('email',chosen&&chosen!==v?'="'+v+'"':'',chosen||v)
 });break;
 case 'snapback':ask('Ссылка на сообщение','Идентификатор сообщения',chosen,v=>{
   if(!/^\d+$/.test(v))return notes('Укажите числовой идентификатор');
   insert('snapback','',v)
 });break;
 case 'font':ask('Шрифт','Название шрифта','Verdana',v=>{
   if(!/^[\p{L}\d -]{1,55}$/u.test(v))return notes('Проверьте название шрифта');
   insert('font','="'+v+'"')
 });break;
 case 'hide':ask('Скрытый текст','Минимум полезных сообщений. Оставьте пустым для зарегистрированных участников.','',v=>{
   if(v&&!/^\d+$/.test(v))return notes('Нужно целое число');
   insert('hide',v?'='+v:'')
 });break;
 case 'namedCode':case 'namedQuote':ask('Заголовок блока','Название','',v=>{
   insert(tag==='namedCode'?'code':'quote',v?'="'+v.replace(/["\[\]]/g,'')+'"':'')
 });break;
 case 'background':case 'color':case 'size':{
   popup(tag==='color'?'Цвет':tag==='background'?'Фон текста':'Размер');
   const colors=tag==='background'?{skyblue:'Голубой',lightyellow:'Жёлтый',palegreen:'Зелёный',mistyrose:'Розовый',silver:'Серый'}:{royalblue:'Синий',crimson:'Малиновый',OrangeRed:'Оранжево-красный',green:'Зелёный',black:'Чёрный',gray:'Серый'};
   for(const v of tag==='size'?['1','2','3','4','5','6','7']:Object.keys(colors)){
    const btn=choice(colors[v]||v,()=>insert(tag,'='+v));if(colors[v])btn.style.borderLeft='12px solid '+v;
   }break
 }
 case 'list':case 'num':{
   const items=(chosen||'Пункт').split('\n').map(x=>'[*]'+x).join('');
   if(tag==='list')insert('list','',items);
   else{
     popup('Нумерация списка');
     for(const [t,s] of [['1','1, 2, 3'],['I','I, II, III'],['i','i, ii, iii'],['A','A, B, C'],['a','a, b, c']])choice(s,()=>insert('list','='+t,items))
   }
   break
 }
 case 'search':search();break;
 default:insert(tag)
 }
}
for(const item of toolData){
 if(!item){$('tools').append(el('div','sep'));continue}
 const [k,s,title]=item,b=el('button',s.length>2?'small':'',s);b.title=title;b.setAttribute('aria-label',title);b.dataset.tag=k;
 if(symbols[k])b.replaceChildren(symbol(k));
 if(['left','center','right'].includes(k)){
  b.replaceChildren();
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 16 16');
  for(let i=0;i<4;i++){let path=document.createElementNS(svg.namespaceURI,'path'),x=i%2?{left:1,center:3,right:5}[k]:1;path.setAttribute('d','M'+x+' '+(3+i*3.5)+'h'+(i%2?10:14));path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.7');svg.append(path)}b.append(svg)
 }
 if(k==='i')b.style.fontStyle='italic';if(k==='u'||k==='s')b.style.textDecoration=k==='s'?'line-through':'underline';
 b.onmousedown=e=>e.preventDefault();b.onclick=()=>wrap(k);$('tools').append(b)
}
const extra=el('button','more','Ещё ▾');
extra.setAttribute('aria-label','Ещё инструменты');
extra.onmousedown=e=>e.preventDefault();
extra.onclick=()=>{
 // A closing dialog can briefly collapse the selection before the textarea regains focus.
 const range=selectionRange();
 popup('Ещё инструменты');
 for(const [key,title] of [['anchor','Якорь'],['snapback','Ссылка на сообщение по номеру'],['email','Электронная почта'],['background','Фон текста'],['font','Шрифт'],['namedQuote','Цитата с заголовком'],['namedCode','Код с заголовком'],['justify','Выровнять по ширине']])choice(title,()=>wrap(key,range));
 for(const item of toolData){
   if(!item)continue;
   const [key,,title]=item;
   if($('tools').querySelector('[data-tag="'+key+'"]').offsetWidth===0)choice(title,()=>wrap(key,range))
 }
};
$('tools').append(extra);
function search(){
 unfold();
 if(!['edit','split'].includes(activeMode))mode('split');
 $('find').hidden=false;$('query').select();$('query').focus()
}
function find(direction){
 const q=$('query').value.toLowerCase(),val=field.value.toLowerCase(),matches=[];
 if(q)for(let i=val.indexOf(q);i!==-1;i=val.indexOf(q,i+q.length))matches.push(i);
 if(!matches.length){$('found').textContent=q?'Нет совпадений':'';return}
 let i=direction<0?matches.findLastIndex(v=>v<field.selectionStart):matches.findIndex(v=>v>=field.selectionEnd);
 if(i<0)i=direction<0?matches.length-1:0;
 $('found').textContent=(i+1)+' из '+matches.length;locate(matches[i],q.length)
}
$('prev').onclick=()=>find(-1);$('next').onclick=()=>find(1);
$('query').oninput=()=>$('found').textContent='';
$('endFind').onclick=()=>{$('find').hidden=true;field.focus()};
$('query').onkeydown=e=>{if(e.key==='Enter'){find(e.shiftKey?-1:1);$('query').focus()}};
document.addEventListener('keydown',e=>{
 if(dialog.open)return;
 if(e.key==='Escape'&&!$('find').hidden)$('endFind').click();
 if(e.key==='F3'&&!$('find').hidden){e.preventDefault();find(e.shiftKey?-1:1);return}
 if(!(e.ctrlKey||e.metaKey))return;
 const key=e.code.slice(3).toLowerCase();
 if(e.shiftKey&&!e.altKey&&(key==='t'||key==='f')){
   e.preventDefault();if(!e.repeat)key==='t'?reopenTab():globalSearch();return
 }
 if(key==='w'&&!e.altKey&&!e.shiftKey&&(navigator.platform.startsWith('Mac')?e.metaKey&&!e.ctrlKey:e.ctrlKey&&!e.metaKey)){
   e.preventDefault();if(!e.repeat)closeTab(data);return
 }
 if(key==='f'){e.preventDefault();search();return}
 if(e.target===field&&['b','i','u','k'].includes(key)){e.preventDefault();wrap(key==='k'?'url':key)}
});
$('jump').onclick=sectionMenu;
$('inspect').onclick=()=>inspectDraft();
$('history').onclick=()=>showVersions();
async function showVersions(deleted=false,range=selectionRange(),filter='all',query='',status=''){
 popup(deleted?'Корзина':'Версии на устройстве');
 const top=el('div','row');
 if(!deleted){
   const save=action('Сохранить текущую версию…',()=>ask('Сохранить версию','Название',data.name,async title=>{
     try{await api.snapshot({...data},title||data.name);notes('Версия сохранена')}
     catch{notes('Не удалось записать версию')}
   },'Сохранить'),'primary');
   top.append(save)
 }
 top.append(action(deleted?'К версиям':'Корзина',()=>showVersions(!deleted,range)));
 box.append(top);
 if(status)message(status);
 if(deleted)message('Корзина хранится на этом устройстве. Восстановленные копии появятся в списке версий.');
 const tools=el('div','row'),search=el('input'),kind=el('select');
 search.id='versionQuery';search.type='search';search.placeholder='Название или начало текста';search.setAttribute('aria-label','Поиск в списке');search.value=query;
 kind.id='versionKind';kind.setAttribute('aria-label','Вид версии');
 for(const [id,title] of [['all','Все версии'],['closed','Закрытые'],['saved','Ручные'],['auto','Автокопии']])kind.add(new Option(title,id));
 kind.value=filter;tools.append(search);if(!deleted)tools.append(kind);
 const bar=el('div','versionBar'),label=el('label'),all=el('input'),count=el('span');
 all.id='selectVersions';all.type='checkbox';count.setAttribute('aria-live','polite');
 label.append(all,'Все в списке');bar.append(label,count);
 const list=el('div','versionsList'),selected=new Set();
 const remove=action(deleted?'Удалить навсегда…':'Удалить выбранные',()=>confirm(deleted?'purge':'trash'),'danger');
 const restore=action('Восстановить',()=>apply('restore'));
 if(deleted)bar.append(restore);
 bar.append(remove);box.append(tools,bar,list);
 let rows=[],visible=[];
 function state(){
   count.textContent='Выбрано '+selected.size+' из '+visible.length;
   all.checked=selected.size>0&&selected.size===visible.length;
   all.indeterminate=selected.size>0&&!all.checked;
   all.disabled=!visible.length;restore.disabled=remove.disabled=!selected.size
 }
 function confirm(op){
   const permanent=op==='purge';
   popup(permanent?'Удалить навсегда?':'Переместить в корзину?');
   message('Выбрано записей · '+selected.size);
   for(const r of visible.filter(r=>selected.has(r.id)).slice(0,4))message((r.title||r.name||'Запись')+' · '+new Date(+r.id.slice(0,13)).toLocaleString('ru-RU'));
   message(permanent?'Восстановить эти записи из корзины будет невозможно. Вложения на диске и открытые вкладки сохранятся.':'Открытые вкладки не изменятся. Копии можно будет восстановить из корзины.');
   choice('Отмена',()=>showVersions(deleted,range,kind.value,search.value)).focus();
   const yes=action(permanent?'Удалить навсегда':'В корзину',()=>{yes.disabled=true;apply(op)},'danger');box.append(yes)
 }
 async function apply(op){
   remove.disabled=restore.disabled=true;
   const ids=[...selected],panel=box.firstChild;
   for(const input of box.querySelectorAll('input,select,button'))input.disabled=true;
   let feedback;
   try{
     const moved=new Set(await api.manageVersions(op,ids));
     if(op==='trash'){recent=recent.filter(r=>!moved.has(r.id));persist()}
     feedback=({trash:'В корзине',restore:'Восстановлено',purge:'Удалено навсегда'})[op]+' · '+moved.size;
     if(moved.size!==ids.length)feedback+='. Не обработано · '+(ids.length-moved.size)+'. Проверьте список.'
   }catch{feedback='Не удалось изменить записи. Проверьте доступ к хранилищу.'}
   if(dialog.open&&panel.isConnected)showVersions(deleted,range,kind.value,search.value,feedback)
 }
 function draw(){
   selected.clear();list.replaceChildren();
   const q=search.value.trim().toLowerCase();
   visible=rows.filter(r=>(kind.value==='all'||kind.value===(r.auto?'auto':r.closed?'closed':'saved'))&&
     [r.title,r.name,r.example].some(s=>String(s||'').toLowerCase().includes(q)));
   state();
   if(!visible.length)list.append(el('p','',rows.length?'Нет совпадений':deleted?'Корзина пуста':'Сохранённых версий пока нет.'));
   for(const row of visible){
     const date=new Date(Number(row.id.slice(0,13))).toLocaleString('ru-RU');
     const line=el('div','versionRow'),check=el('input'),title=row.title||row.name||'Недоступная запись';
     check.type='checkbox';check.setAttribute('aria-label','Выбрать '+title+' '+date);
     check.onchange=()=>{if(check.checked)selected.add(row.id);else selected.delete(row.id);state()};
     const b=el(deleted||row.unreadable?'div':'button',row.auto?'revision autoVersion':'revision');
     b.append(el('strong','',title),el('span','',date+(row.unreadable?' · Не удалось прочитать файл':' · '+row.length.toLocaleString('ru')+' симв.')),el('span','',row.example));
     line.append(check,b);
     if(!deleted&&!row.unreadable){
       b.onclick=async()=>{
         try{const restored=await api.restore(row.id);if(dialog.open&&b.isConnected){dialog.close();newDoc(restored)}}
         catch{notes('Не удалось открыть файл версии')}
       };
       line.append(action('Фрагмент',async()=>{
         try{const restored=await api.restore(row.id);if(line.isConnected&&dialog.open)restorePiece(restored,range)}
         catch{notes('Не удалось открыть версию')}
       }))
     }else b.onclick=()=>check.click();
     list.append(line)
   }
 }
 all.onchange=()=>{
   selected.clear();if(all.checked)for(const v of visible)selected.add(v.id);
   for(const c of list.querySelectorAll('input'))c.checked=all.checked;
   state()
 };
 search.oninput=kind.onchange=draw;
 state();
 try{
   const entries=await api.history(deleted);
   if(!dialog.open||!list.isConnected)return;
   rows=entries.sort((a,b)=>Number(!!a.auto)-Number(!!b.auto));draw()
 }catch{if(list.isConnected)list.textContent='Не удалось прочитать список версий.'}
}
function replaceDoc(doc){
 const go=()=>{
   liveTabs.delete(data);delete data.origin;clearTimeout(timer);clearHighlight();Object.assign(data,doc,{text:doc.text??doc.base});
   field.value=data.text;field.scrollTop=0;$('post').replaceChildren();$('canvas').scrollTop=0;
   mode('split');version('draft');drawTabs();persist();field.focus()
 };
 if(field.value===data.base){go();return}
 popup('Заменить текущий черновик?');message('Текущий черновик останется в разделе Версии. Его можно будет открыть в любой момент.');
 choice('Сохранить и продолжить',async()=>{
   const state={...data};
   try{
     await api.snapshot(state,'Автокопия · '+data.name);
     if(data.text!==state.text||data.base!==state.base){notes('Текст изменился. Повторите действие.');return}
     go()
   }catch{notes('Не удалось сохранить версию. Черновик оставлен открытым')}
 });choice('Отмена',()=>{})
}
$('reset').onclick=()=>replaceDoc({...data,text:data.base});
$('load').onclick=()=>{
 popup('Открыть сообщение');
 choice('Открыть для правки на 4PDA',forumMenu);
 choice('Импортировать пост по ссылке',importDialog);
 choice('Открыть архив черновика',openArchive);
 choice('Выбрать файл BBCode или TXT',()=>$('input').click());
 choice('Новое сообщение',()=>newDoc());
 choice('Исходник · '+sample.name,()=>newDoc(sample));
 message('Кодировки UTF-8 и Windows-1251 определяются автоматически.')
};
$('input').onchange=async()=>{
 const f=$('input').files[0];$('input').value='';if(!f)return;
 try{
   if(f.size>400000)throw Error('Откройте текстовый файл до 400 КБ');
   const bytes=await f.arrayBuffer();let text;
   try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{text=new TextDecoder('windows-1251').decode(bytes)}
   if(text.includes('\0'))throw Error('Нужен текстовый файл');
   newDoc({name:f.name.replace(/\.[^.]+$/,''),base:text.replace(/\r\n?/g,'\n')})
 }catch(e){notes(e.message)}
};
async function save(win){
 try{
   const bytes=win?encode1251(field.value):new TextEncoder().encode(field.value);
   if(await api.save(data.name+' - '+(win?'4PDA':'UTF-8'),bytes))notes('Копия сохранена')
 }catch(e){notes(e.message)}
}
$('save').onclick=()=>{popup('Сохранить копию');choice('Для 4PDA · Windows-1251',()=>save(true));choice('Текстовый файл · UTF-8',()=>save(false));choice('Архив черновика',saveArchive);message('Для вложения на форуме выберите Windows-1251. Для эмодзи и любых языков используйте UTF-8.')};
async function copy(text){try{await api.copy(text);notes('Скопировано')}catch{notes('Не удалось записать в буфер обмена')}}
$('direct').onclick=forumMenu;
$('toForum').onclick=()=>inspectDraft(false,true);
$('copy').onclick=()=>inspectDraft(true);
$('help').onclick=()=>api.help().catch(()=>notes('Не удалось открыть справку'));
async function boot(){
 const boot=await api.init();sample=boot.sample;picture=boot.picture;
 // Migrate only the single verified local header, never pin arbitrary user drafts.
 const pinHeader=boot.state&&boot.state.pinned==null&&!boot.state.others?.length&&picture&&boot.state.name===sample.name&&boot.state.base===sample.base;
 if(pinHeader)boot.state.pinned=true;
 initLive();setupWorkspace();setupAdvanced();initTabs(boot.state||{...sample,text:sample.base});
 $('status').textContent=boot.state?'Черновик восстановлен':'Локальная копия';
 const commands={closeTab:()=>closeTab(data),reopen:reopenTab,search,globalSearch};
 api.onCommand(k=>{if(!dialog.open){if(commands[k])commands[k]();else $(k)?.click()}});
 if(pinHeader)persist();
 if(api.onChrome)await api.onChrome(receiveChrome);
 document.body.dataset.ready='yes';if(boot.recovered)notes('Восстановлена последняя читаемая копия. Все доступные версии в меню Версии.')
}
const divider=$('divider'),main=$('main');
function setSplit(value){
 const fraction=Math.max(25,Math.min(70,value||42));
 main.style.setProperty('--left',fraction+'%');divider.setAttribute('aria-valuenow',fraction);
 try{localStorage.setItem('editorWidth',String(fraction))}catch{}
}
try{setSplit(+localStorage.getItem('editorWidth'))}catch{setSplit(42)}
divider.onpointerdown=e=>{if(e.button===0)divider.setPointerCapture(e.pointerId)};
divider.onpointermove=e=>{
 if(!divider.hasPointerCapture(e.pointerId))return;
 setSplit(Math.round(100*(e.clientX-main.getBoundingClientRect().left-5)/main.clientWidth))
};
divider.ondblclick=()=>setSplit(42);
divider.onkeydown=e=>{
 const value=Number(divider.getAttribute('aria-valuenow'));
 const next={ArrowLeft:value-2,ArrowRight:value+2,Home:25,End:70,Enter:42}[e.key];
 if(next!==undefined){e.preventDefault();setSplit(next)}
};
boot().catch(e=>{$('status').textContent='Ошибка открытия локального черновика';console.error(e)});
