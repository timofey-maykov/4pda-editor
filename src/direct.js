'use strict';
const forumMessages={
 preview:'4PDA не вернул ожидаемый предпросмотр. Проверьте пост или переключитесь на локальный режим.',
 poll:'У темы есть опрос. Для такой шапки используйте локальный просмотр.',
 login:'Войдите на 4PDA в редакторе и закройте окно входа.',
 busy:'Закройте окно входа или дождитесь завершения операции.',
 post:'Сообщение не найдено. Проверьте ссылку и права доступа.',
 rights:'Для этого сообщения нет ссылки на редактирование. Проверьте права.',
 form:'Форма 4PDA не распознана. Проверьте доступ или откройте пост вручную.',
 size:'Текст или причина правки не помещаются в форму.',
 account:'Сменился аккаунт 4PDA. Вернитесь в исходный аккаунт.',
 changed:'Исходник на форуме изменился. Загрузите его в отдельную вкладку и сравните.',
 network:'Не удалось открыть 4PDA. Проверьте подключение и вход.',
 uncertain:'Сохранение не подтверждено. Проверьте пост на 4PDA перед повтором. Автоматического повтора не будет.'
};
async function forumRequest(packet){
 const reply=await api.direct(packet).catch(()=>({error:packet.op==='save'?'uncertain':'network'}));
 if(reply.error)throw Error(forumMessages[reply.error]||'Проверьте данные формы.');
 return reply
}
function directPostId(value){
 try{
   const url=new URL(value.trim());
   if(url.protocol!=='https:'||!['4pda.to','4pda.ru','www.4pda.to','www.4pda.ru'].includes(url.hostname)||url.username||url.password||url.port||url.pathname!=='/forum/index.php')return;
   const ids=[...url.searchParams.getAll('pid'),...url.searchParams.getAll('p')];
   if(url.hash.startsWith('#entry'))ids.push(url.hash.slice(6));
   if(ids.length&&ids.every(id=>id===ids[0]&&/^[1-9]\d{0,11}$/.test(id)))return ids[0]
 }catch{}
}
function forumMenu(){
 popup('Форум 4PDA');choice('Расширение Chrome',()=>chromeLink());
 const target=data.origin?.mode==='edit'&&data.origin.post;
 if(target){
   message('Текущая вкладка · '+data.name+' · пост №'+target);
   choice('Сохранить на форуме…',()=>inspectDraft(false,'direct')).className='primary'
 }
 message('В отдельном окне нажмите Вход на сайте 4pda.to. После входа закройте окно. Расширение Chrome не требуется.');
 const login=action('Войти на 4PDA или проверить аккаунт',async()=>{
   const label=login.textContent;login.disabled=true;login.textContent='Открываю 4pda.to…';
   try{await forumRequest({op:'login'})}catch(e){notes(e.message)}finally{login.disabled=false;login.textContent=label}
 });
 box.append(login);
 const input=labeled('Ссылка на пост или шапку','directURL');
 input.placeholder='https://4pda.to/forum/index.php?showtopic=…#entry…';
 if(target)input.value='https://4pda.to/forum/index.php?act=findpost&pid='+target;
 const load=submit('Открыть исходник с форума',async()=>{
   const id=directPostId(input.value);
   if(!id)throw Error('Вставьте прямую ссылку на один пост 4PDA.');
   load.textContent='Загружаю исходник…';
   try{
     const r=await forumRequest({op:'read',id});
     if(!input.isConnected||!dialog.open||directPostId(input.value)!==id)return;
     const origin={mode:'edit',post:id,name:r.author,user:r.user,topic:r.topic};
     const prior=tabs.find(t=>t.origin?.post===id&&t.origin.user===r.user&&t.origin.topic===r.topic&&t.base===r.base);
     dialog.close();
     if(prior)activate(prior);
     else newDoc({name:(r.author||'Пост')+' · №'+id,base:r.base,origin});
     notes(prior?'Открыта ваша локальная правка':'Загружен исходник · '+r.account)
   }finally{load.textContent='Открыть исходник с форума'}
 });
 if(target)load.classList.remove('primary');
 choice('Удалить сеанс 4PDA на этом устройстве…',()=>{
   popup('Выйти из 4PDA в редакторе');
   message('Черновики и вход в Chrome сохранятся.');
   choice('Отмена',forumMenu);
   submit('Удалить сеанс',async()=>{await forumRequest({op:'logout'});dialog.close();notes('Сеанс удалён')})
 });
 if(!target)input.focus()
}
async function reviewForum(draft,source,warnings){
 const {post:id,topic,user}=draft.origin||{},base=draft.base;
 if(!base||draft.origin?.mode!=='edit'||!id)return notes('Откройте исходник по ссылке через Форум 4PDA');
 if(base===source)return notes('В этой вкладке нет изменений');
 popup('Проверка перед сохранением');
 const guard=el('p','','Сверяю аккаунт и текст на 4PDA…');box.append(guard);
 const current=()=>guard.isConnected&&dialog.open&&data===draft&&field.value===source&&draft.base===base;
 await pauseForSave();
 if(!current())return;
 let r;
 try{r=await forumRequest({op:'read',id})}catch(e){if(current())guard.textContent=e.message;return}
 if(!current())return;
 if((topic&&topic!==r.topic)||(user&&user!==r.user)){guard.textContent=forumMessages.account;return}
 if(r.base!==base){
   guard.textContent=forumMessages.changed;
   choice('Открыть текущий исходник отдельно',()=>newDoc({name:'Форум · №'+id,base:r.base,origin:{mode:'edit',post:id,name:r.author,user:r.user,topic:r.topic}}));
   return
 }
 $('caption').textContent='Сохранить правку на 4PDA';
 guard.textContent='Аккаунт '+r.account+' · '+r.title+' · сообщение №'+id+(r.author?' · автор '+r.author:'');
 const diff=el('div','forumDiff');
 for(const row of difference(base,source))diff.append(el('div',row.type,(row.type==='add'?'+ ':'− ')+row.line+'   '+row.text));
 box.append(diff);
 for(const i of warnings.slice(0,3))message(i.text);
 const reason=labeled('Причина редактирования','editReason');reason.maxLength=250;
 message('После подтверждения изменения появятся на форуме. Исходник останется в версиях.');
 const cancel=choice('Отмена',()=>{});
 const save=submit('Сохранить на форуме',async()=>{
   const why=reason.value.trim();
   if(!why||privateValues(why).length)throw Error('Укажите причину без паролей и ключей.');
   if(!current())throw Error('Черновик изменился. Повторите проверку.');
   try{
     await api.persist(sessionState());
     await api.snapshot({...draft,text:base},'До правки 4PDA · №'+id)
   }catch{throw Error('Не удалось сохранить резервную копию. Правка не отправлена.')}
   if(!current()||why!==reason.value.trim())return;
   const lock=e=>e.preventDefault();
   dialog.addEventListener('cancel',lock);$('close').disabled=cancel.disabled=reason.disabled=true;
   save.textContent='Сохраняю и проверяю…';
   try{
     const result=await forumRequest({op:'save',id,user:r.user,topic:r.topic,base,text:source,reason:why});
     if(!result?.ok)throw Error(forumMessages.uncertain);
     draft.base=source;Object.assign(draft.origin,{user:r.user,topic:r.topic});
     if(data===draft&&field.value===source)showPublished();
     try{await api.persist(sessionState())}
     catch{popup('Правка сохранена на 4PDA');message('Не удалось обновить локальную копию. Сохраните текст в файл.');return}
     dialog.close();notes('Сохранено на 4PDA. Исходник проверен.')
   }catch(e){
     popup('Сохранение на 4PDA');message(e.message);choice('Проверить исходник',forumMenu)
   }finally{dialog.removeEventListener('cancel',lock);$('close').disabled=false}
 });
 reason.focus()
}

async function chromeLink(action='status'){
 popup('Расширение Chrome');
 const slot=message('Проверяю подключение…');
 const res=await api.chromeLink(action);
 if(!dialog.open||$('caption').textContent!=='Расширение Chrome')return;
 box.replaceChildren();
 if(res.error)message('Не удалось настроить подключение. Проверьте доступ к папке профиля и повторите.');
 else if(res.connected>1)message('Расширение открыто в нескольких профилях Chrome. Оставьте один для передачи.');
 else if(res.connected)message('Chrome подключён. Можно передавать посты и ответы.');
 else if(res.enabled)message('Связь включена. Обновите вкладку с темой на 4PDA в Chrome.');
 else message('Связь с Chrome выключена. Нажмите Подключить Chrome, чтобы зарегистрировать локальный обработчик для текущего пользователя.');
 if(!res.enabled)choice('Подключить Chrome',()=>chromeLink('install')).className='primary';
 message('Скачайте расширение из того же выпуска, распакуйте архив. Откройте chrome://extensions, включите режим разработчика и загрузите папку с manifest.json.');
 message('Оставьте редактор открытым. Обновите тему и нажмите правой кнопкой на посте. Для обратной передачи выберите Через Chrome. Отправка в браузере остаётся за вами.');
 choice('Проверить подключение',()=>chromeLink());
 if(res.enabled||res.installed||res.error)choice('Отключить Chrome',()=>chromeLink('remove'))
}
