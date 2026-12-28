'use strict';
function copiesMenu(){
 popup('Копии и снимки');
 message(data.name+' · '+(data.origin?.post?'Пост №'+data.origin.post:'Локальная вкладка'));
 choice('Резервная копия',()=>copyOptions(false)).id='backupChoice';
 choice('Снимок',()=>copyOptions(true)).id='shotChoice';
 message('Перед правкой спорного сообщения сделай снимок с форума. Если нужный текст под спойлером, раскрой его. Для шапки сохрани ещё и исходный BBCode.');
 choice('Открыть архив черновика',openArchive)
}
function copyOptions(shot){
 popup(shot?'Снимок':'Резервная копия');
 const draft=data,id=draft.origin?.mode==='reply'?'':draft.origin?.post;
 const select=(label,key,items,initial)=>{
   const wrap=el('label','',label),n=el('select');n.id=key;
   for(const [val,title] of items)n.add(new Option(title,val));
   n.value=initial;wrap.append(n);box.append(wrap);return n
 };
 const kind=shot?select('Что снять','shotKind',[['post','Пост на форуме'],['header','Шапка темы на форуме'],['page','Страница темы со всеми постами'],['local','Локальный черновик'],['localBase','Исходник на устройстве']],id?'post':'local'):null;
 const source=shot?null:select('Что сохранить','copySource',[['both','Исходник и текущий черновик'],['original','Только исходник на устройстве'],['draft','Только текущий черновик'],['server','Исходник прямо с форума']],id&&draft.origin?.mode==='edit'?'server':'both');
 const name=labeled('Название поста или модель устройства','copyLabel',draft.name);
 const url=labeled('Ссылка на пост или тему','shotURL',id?'https://4pda.to/forum/index.php?act=findpost&pid='+id:'');
 const phase=select('Этап','copyPhase',[['before','До правки'],['after','После правки'],['now','Текущее состояние']],'now');
 const check=(text,initial)=>{
   const wrap=el('label','optionLine'),n=el('input');n.type='checkbox';n.checked=initial;wrap.append(n,text);box.append(wrap);return n
 };
 const withShot=check('Добавить снимок поста с форума',true);
 const expand=check('Раскрыть спойлеры и длинные блоки кода',true);
 const phone=check('Ширина телефона',false);
 const info=el('p','');box.append(info);
 function update(){
   const online=shot?!kind.value.startsWith('local'):source.value==='server';
   withShot.parentElement.hidden=shot||!online;url.parentElement.hidden=!online;
   expand.parentElement.hidden=!shot&&(!online||!withShot.checked);
   phone.parentElement.hidden=!shot||online;
   info.textContent=shot?(online?'Снимок с 4PDA. '+(kind.value==='page'?'Будут сохранены посты одной страницы по ссылке. ':kind.value==='header'?'Откроется первый пост темы. ':'Нужна ссылка на конкретное сообщение. ')+'Проверь картинки в готовом PNG.':'Снимок с пометкой о локальной копии, на сайт текст не передаётся.'):(online?'Загружу опубликованный BBCode по ссылке. Несохранённые изменения останутся в редакторе. Нужна прямая ссылка на пост, для шапки на первый пост темы. ':'Создам архив .4pda и текстовые копии на компьютере. ')+'Сохраню доступные локальные вложения. Номера недостающих вложений укажу в отчёте.';
 }
 (kind||source).onchange=withShot.onchange=update;update();
 const btn=submit('Выбрать папку и сохранить',async()=>{
   if(data!==draft||!name.value.trim())throw Error('Проверь название и вкладку');
   const request={doc:{name:draft.name,text:field.value,base:draft.base,files:draft.files||[],origin:draft.origin},kind:kind?.value||'backup',source:source?.value||'both',phase:phase.value,label:name.value.trim(),url:url.value.trim(),expand:expand.checked,phone:phone.checked,withShot:withShot.checked};
   btn.textContent='Подготавливаю копию…';
   const controls=[...box.querySelectorAll('input,select')];for(const control of controls)control.disabled=true;
   try{
     if(liveRequest)await liveRequest.catch(()=>{});
     const r=await api.backup(request);
     if(r.canceled)return;
     if(!dialog.open||!btn.isConnected)return notes('Сохранено · '+r.folder);
     popup('Копия сохранена');
     const title=el('strong','','Проверено файлов · '+r.files.length);title.id='copyResult';box.append(title);
     message(r.folder);
     if(r.link)message(r.link);
     if(r.warnings.length)box.append(el('p','error',r.warnings.join('\n')));
     box.append(el('pre','sample',r.files.join('\n')));
     choice('Показать в папке',()=>api.revealBackup()).className='primary'
   }finally{for(const control of controls)control.disabled=false;btn.textContent='Выбрать папку и сохранить'}
 })
}
document.getElementById('copies').onclick=copiesMenu;
