'use strict';
const patterns=chrome.runtime.getManifest().content_scripts[0].matches;
const menu={edit:'Редактировать пост',header:'Редактировать шапку',quote:'Ответить на выделенный текст'};
chrome.runtime.onInstalled.addListener(async()=>{
 await chrome.contextMenus.removeAll();
 for(const [id,title] of Object.entries(menu))chrome.contextMenus.create({id,title,documentUrlPatterns:patterns,contexts:id==='quote'?['selection']:['page','editable','link','image','selection']});
});
async function transfer(info,tab){
 if(info.frameId||!Object.hasOwn(menu,info.menuItemId)||!tab?.id)return;
 const send=msg=>chrome.tabs.sendMessage(tab.id,msg,{frameId:0});
 try{
   listen();const result=await send({action:info.menuItemId});
   if(!result?.packet)return;
   const ack=await chrome.runtime.sendNativeMessage('org.editor4pda.chrome',result.packet);
   if(!ack?.ok)throw Error();
   await send({notice:'Готово. Копия передана в 4PDA Редактор.'})
 }catch{
   await send({notice:'Не удалось передать текст. Откройте 4PDA Редактор, проверьте подключение Chrome и обновите вкладку.'}).catch(()=>{})
 }
}
chrome.contextMenus.onClicked.addListener(transfer);

// Return traffic never uses the clipboard, URL parameters or page messaging.
const forumOrigin='https://4pda.to';
let port,job;
function listen(){
 if(port)return;
 const conn=chrome.runtime.connectNative('org.editor4pda.chrome');port=conn;
 conn.onDisconnect.addListener(()=>{
   void chrome.runtime.lastError;
   if(port===conn){port=null;if(job)finish('timeout')}
 });
 conn.onMessage.addListener(async packet=>{
   if(port!==conn)return;
   const {key,id,kind,text,hash}=packet;
   if(job)return conn.postMessage({key,status:'busy'});
   if(!/^[1-9]\d{0,11}$/.test(id)||!['reply','edit'].includes(kind)||typeof text!=='string'||!text.trim()||text.length>400000||
     (kind==='edit'&&!/^[a-f0-9]{64}$/.test(hash)))return conn.postMessage({key,status:'denied'});
   const task=job={key,id,kind,text,hash,stage:'start',timer:setTimeout(()=>finish('timeout'),22000)};
   try{
     const tab=await chrome.tabs.create({active:true});
     if(task!==job)return;
     task.tab=tab.id;task.stage='topic';
     await chrome.tabs.update(tab.id,{url:forumOrigin+'/forum/index.php?act=findpost&pid='+id});
     if(tab.windowId>=0)await chrome.windows.update(tab.windowId,{focused:true}).catch(()=>{})
   }catch{if(task===job)finish('denied')}
 });
 conn.postMessage({listen:true})
}
function finish(status){
 if(!job)return;
 const {timer,key}=job;clearTimeout(timer);job=null;
 port?.postMessage({key,status})
}
chrome.runtime.onInstalled.addListener(listen);
chrome.runtime.onStartup.addListener(listen);
chrome.tabs.onRemoved.addListener(id=>{if(job?.tab===id)finish('denied')});
chrome.runtime.onMessage.addListener((message,sender)=>{
 if(!message?.forumReady||sender.id!==chrome.runtime.id||sender.frameId!==0||!sender.tab)return;
 listen();
 const task=job;
 if(task&&task.tab===sender.tab.id)route(task,sender).catch(()=>{if(job===task)finish('denied')})
});
async function route(task,sender){
 const page=new URL(sender.url);
 if(page.origin!==forumOrigin||page.pathname!=='/forum/index.php')return finish('denied');
 const send=msg=>chrome.tabs.sendMessage(task.tab,msg,{documentId:sender.documentId});
 const {kind,id}=task;
 if(task.stage==='topic'){
   task.stage='checking';
   const topic=page.searchParams.get('showtopic');
   if(!/^[1-9]\d{0,11}$/.test(topic))return finish('denied');
   const target=await send({route:true,id,kind,topic});
   if(task!==job)return;
   if(!target?.url)return finish('denied');
   const next=new URL(target.url),p=next.searchParams;
   if(next.origin!==forumOrigin||next.pathname!==page.pathname||p.get('t')!==topic||p.get('act')!=='post'||
      p.get('do')!==kind+'_post'||(kind==='edit'&&p.get('p')!==id))return finish('denied');
   task.url=next.href;task.stage='form';
   await chrome.tabs.update(task.tab,{url:task.url});return
 }
 if(task.stage!=='form'||task.url!==page.href)return finish('denied');
 task.stage='filling';
 const result=await send({fill:true,kind,id,url:task.url,text:task.text,hash:task.hash});
 if(task===job)finish(result?.status||'denied')
}
