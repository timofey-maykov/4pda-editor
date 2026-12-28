'use strict';
const {BrowserWindow,session}=require('electron');
const home='https://4pda.to/forum/index.php';
const valid=s=>typeof s==='string'&&/^[1-9]\d{0,11}$/.test(s);
const fail=code=>{throw Object.assign(Error(code),{forum:code})};

// Runs in a separate JS world. No preload or editor IPC in either forum window.
function inspectPage({page,id,topic,forum,send,view}){
 const here=new URL(location.href),q=here.searchParams;
 if(here.origin+here.pathname!==page)return {error:'login'};
 const own=document.querySelector('.user_home a[href*="showuser="]');
 const user=own&&new URL(own.href).searchParams.get('showuser');
 if(!user||new URL(own.href).origin!==here.origin||!/^\d+$/.test(user))return {error:'login'};
 const account=own.textContent.trim().slice(0,90);
 if(view){
   if(user!==view.user)return {error:'account'};
   if(view.type==='published'&&q.get('showtopic')!==view.topic)return {error:'changed'};
   const nodes=view.type==='published'
     ?document.querySelectorAll('#post-main-'+id+' #post-'+id+'.postcolor')
     :document.querySelectorAll('.postcolor');
   if(nodes.length!==1)return {error:'preview'};
   const root=nodes[0];
   // Return data only. No HTML, event attributes, stylesheets or active links enter the editor.
   const props=('color background-color font-family font-size font-style font-weight line-height text-decoration-line text-align text-indent white-space overflow-wrap vertical-align display padding margin border-top border-bottom border-left border-right list-style-type').split(' ');
   const allowed=new Set('div span a br b i u s strike strong em code pre font sub sup ul ol li hr blockquote img table tbody thead tr th td p small big h1 h2 h3 center'.split(' '));
   let count=0;
   function copy(node,depth){
     if(++count>22000||depth>90)throw Error('size');
     if(node.nodeType===3)return node.data;
     const tag=node.localName;
     if(!tag||/^(script|style|iframe|object|embed|input|select|button|textarea|svg|noscript|template)$/.test(tag))return null;
     const css=getComputedStyle(node),style={};
     for(const prop of props){
       const v=css.getPropertyValue(prop);
       if(v&&v.length<260&&!/url\(/i.test(v))style[prop]=v
     }
     const out={tag:allowed.has(tag)?tag:'span',style};
     if(tag==='a'&&node.href){
       try{const url=new URL(node.href);if(/^https?:$/.test(url.protocol)&&!url.username&&!url.password)out.href=url.href}catch{}
     }
     if(tag==='img'){
       out.alt=node.alt?.slice(0,150)||'Изображение';
       out.src=node.src;
       return out
     }
     if(node.classList.contains('spoil'))out.spoiler=true;
     if(node.classList.contains('block-title'))out.title=true;
     if(node.classList.contains('block-body'))out.body=true;
     out.children=Array.from(node.childNodes,n=>copy(n,depth+1)).filter(n=>n!==null);
     return out
   }
   let bg='white';
   for(let n=root;n;n=n.parentElement){
     const color=getComputedStyle(n).backgroundColor;
     if(color&&color!=='rgba(0, 0, 0, 0)'){bg=color;break}
   }
   const tree=copy(root,0);tree.style['background-color']=bg;
   return {view:tree}

 }
 if(!topic){
   const body=document.getElementById('post-main-'+id);
   const table=body?.closest('table.ipbtable');
   if(!table||table.querySelectorAll('td[id^="post-main-"]').length!==1)return {error:'post'};
   const t=q.get('showtopic');
   for(const a of table.querySelectorAll('a[href*="do=edit_post"]')){
     if(body.contains(a)||a.closest('.postcolor,.signature,blockquote,.post-block'))continue;
     const link=new URL(a.href),p=link.searchParams;
     if(link.origin+link.pathname!==page||p.get('act')!=='post'||p.get('p')!==id||p.get('t')!==t||p.get('do')!=='edit_post')continue;
     return {user,account,topic:t,forum:p.get('f'),author:table.querySelector('.normalname')?.textContent.trim().slice(0,90)||'',title:document.title.slice(0,160)}
   }
   return {error:'rights'}
 }
 if(q.get('t')!==topic||q.get('p')!==id||q.get('f')!==forum||q.get('do')!=='edit_post'||q.get('act')!=='post')return {error:'form'};
 const forms=document.querySelectorAll('form[name="REPLIER"]'),form=forms[0];
 if(forms.length!==1||form.method!=='post'||form.target&&!/^_self$/i.test(form.target))return {error:'form'};
 const action=new URL(form.action);
 if(action.origin+action.pathname!==page||action.username||action.password||form.querySelector('input[type=password]'))return {error:'form'};
 const field=k=>form.elements.namedItem(k);
 if(field('p')?.value!==id||field('t')?.value!==topic||field('f')?.value!==forum)return {error:'form'};
 const area=field('post'),why=field('post_edit_reason'),save=field('dosubmit');
 if(area?.id!=='ed-0_textarea'||area.type!=='textarea'||why?.type!=='text'||save?.type!=='submit'||
    !/^Отредактировать сообщение$/i.test(save.value.trim())||['formaction','formmethod','formtarget'].some(k=>save.hasAttribute(k))||
    [area,why,save].some(n=>n.disabled||n.readOnly||!n.isConnected||!form.contains(n)))return {error:'form'};
 if(!send)return {user,account,base:area.value};
 if(send.user!==user||area.value!==send.base)return {error:'changed'};
 if(send.preview){
   const btn=field('preview');
   if(btn?.type!=='submit'||btn.form!==form||btn.disabled||!form.contains(btn)||
      !/^Предварительный просмотр$/i.test(btn.value.trim())||['formaction','formmethod','formtarget','formenctype'].some(k=>btn.hasAttribute(k))||
      form.querySelectorAll('[name=preview]').length!==1||action.searchParams.has('dosubmit'))return {error:'preview'};
   if(field('poll_question')?.value?.trim())return {error:'poll'};
   if(area.maxLength>=0&&send.text.length>area.maxLength)return {error:'size'};
   area.value=send.text;
   if(area.value!==send.text||!form.checkValidity())return {error:'form'};
   const payload=new FormData(form,btn);
   if(payload.has('dosubmit')||payload.get('preview')!==btn.value||payload.get('post')!==send.text)return {error:'preview'};
   form.requestSubmit(btn);
   return {sent:true}
 }
 if((why.maxLength>=0&&send.reason.length>why.maxLength)||(area.maxLength>=0&&send.text.length>area.maxLength))return {error:'size'};
 area.value=send.text;why.value=send.reason;
 for(const n of [area,why])n.dispatchEvent(new Event('input',{bubbles:true}));
 if(area.value!==send.text||why.value!==send.reason||!form.checkValidity())return {error:'form'};
 save.click();
 return {sent:true}
}
function createForum(parent){
 const ses=session.fromPartition('persist:4pda-editor');
 const allowedImages=new Set();
 let login,busy=false,allowedPost=null,styled=null,previewPost=null,shotWindow=null;
 ses.setPermissionRequestHandler((wc,perm,cb)=>cb(false));
 ses.setPermissionCheckHandler(()=>false);
 ses.on('will-download',e=>e.preventDefault());
 ses.webRequest.onBeforeRequest((d,done)=>{
   const u=new URL(d.url),site=u.origin==='https://4pda.to'&&!u.username&&!u.password;
   if(login&&!login.isDestroyed()&&d.webContentsId===login.webContents.id){
     const asset=d.resourceType!=='mainFrame'&&u.protocol==='https:'&&/(^|\.)4pda\.(to|ws|ru)$/.test(u.hostname);
     return done({cancel:!(site||asset)})
   }
   if(styled!==null&&d.webContentsId===styled&&site&&d.method==='GET'&&d.resourceType==='stylesheet'&&u.pathname.startsWith('/s/')&&u.pathname.endsWith('.css'))return done({cancel:false});
   if(styled!==null&&d.method==='GET'&&allowedImages.has(u.href))return done({cancel:false});
   if(shotWindow!==null&&d.webContentsId===shotWindow&&d.resourceType==='image'&&d.method==='GET'&&u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&
     (site&&/^\/(forum\/(dl\/post|style_emoticons|style_images|uploads)|s)\//.test(u.pathname)||/(^|\.)4pda\.ws$/.test(u.hostname)&&/\.(png|jpe?g|gif|webp)$/i.test(u.pathname)))return done({cancel:false});
   const page=site&&d.resourceType==='mainFrame'&&u.pathname==='/forum/index.php';
   if(page&&d.method==='POST'&&previewPost!==null&&previewPost===d.webContentsId){
     previewPost=null;
     // A preview must carry the forum's explicit preview button, never the save field.
     const parts=d.uploadData||[];
     if(!parts.length||parts.some(p=>!p.bytes))return done({cancel:true});
     const raw=Buffer.concat(parts.map(p=>p.bytes)).toString('latin1');
     const keys=raw.startsWith('--')?[...raw.matchAll(/Content-Disposition: form-data; name="([^"]+)"/gi)].map(m=>m[1]):[...new URLSearchParams(raw).keys()];
     return done({cancel:keys.filter(k=>k==='preview').length!==1||keys.includes('dosubmit')||u.searchParams.has('dosubmit')})
   }
   if(page&&d.method==='POST'&&allowedPost!==null&&allowedPost===d.webContentsId){
     allowedPost=null;return done({cancel:false})
   }
   done({cancel:!page||d.method!=='GET'})
 });
 function windowFor(interactive){
   const w=new BrowserWindow({parent:parent(),width:1080,height:780,show:false,modal:false,
     title:'4PDA · Вход на 4pda.to',autoHideMenuBar:true,
     webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false,webviewTag:false,
       javascript:interactive,devTools:false,backgroundThrottling:false}});
   w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
   w.on('page-title-updated',e=>e.preventDefault());
   return w
 }
 // Only first-party forum images, no redirects to external sites or active documents.
 async function renderPost(inspect,view){
   const result=await inspect({view});
   const images=[];
   function collect(n){
     if(n.tag==='img'&&n.src)images.push(n);
     n.children?.forEach(collect)
   }
   collect(result.view);
   let budget=8*1024*1024;
   const signal=AbortSignal.timeout(7000);
   const queue=images.slice(0,32);
   async function worker(){
     while(queue.length&&budget>0&&!signal.aborted){
       const n=queue.shift();
       try{
         let url=new URL(n.src);
         for(let i=0;i<3;i++){
           if(url.protocol!=='https:'||url.port||url.username||url.password||
             !(url.hostname==='4pda.to'&&/^\/(forum\/(dl\/post|style_emoticons|style_images|uploads)|s)\//.test(url.pathname)||
               /^(?:[a-z0-9-]+\.)*4pda\.ws$/.test(url.hostname)&&/\.(?:jpe?g|gif|webp|png)$/i.test(url.pathname)))break;
           allowedImages.add(url.href);
           const r=await ses.fetch(url.href,{signal,redirect:'manual'});
           if(r.status>=300&&r.status<400&&r.headers.get('location')){url=new URL(r.headers.get('location'),url);continue}
           const type=r.headers.get('content-type')?.split(';')[0];
           if(!r.ok||!/^image\/(?:jpeg|png|gif|webp)$/.test(type)||+r.headers.get('content-length')>budget){await r.body?.cancel();break}
           const chunks=[];
           for await(const chunk of r.body){
             budget-=chunk.length;if(budget<0)break;
             chunks.push(chunk)
           }
           if(budget>=0)n.image='data:'+type+';base64,'+Buffer.concat(chunks).toString('base64');
           break
         }
       }catch{}
     }
   }
   await Promise.all([worker(),worker(),worker()]);
   for(const n of images)delete n.src;
   return result
 }
 async function perform({op,id,topic,user,base,text,reason,shot}){
   if(busy||login)return {error:'busy'};
   busy=true;
   let w,posting=false,timer;
   try{
     if(op==='login'){
       const auth=login=windowFor(true);
       auth.once('closed',()=>{login=null});
       auth.webContents.on('before-input-event',(event,key)=>{
         if(key.type==='keyDown'&&(key.meta||key.control)&&key.code==='KeyW'){
           event.preventDefault();auth.close()
         }
       });
       // The forum can replace its first navigation. Wait for the actual page.
       const loaded=await new Promise(resolve=>{
         auth.once('closed',()=>resolve('closed'));
         auth.webContents.once('dom-ready',()=>resolve('ready'));
         auth.webContents.on('did-fail-load',(_,code,desc,url,main)=>{if(main&&code!==-3)resolve('failed')});
         timer=setTimeout(()=>resolve('failed'),25000);
         auth.loadURL(home).catch(e=>{if(e.code!=='ERR_ABORTED'&&e.errno!==-3)resolve('failed')})
       });
       if(loaded==='failed'){if(!auth.isDestroyed())auth.destroy();fail('network')}
       if(!auth.isDestroyed())auth.show();
       return {ok:true}
     }
     if(op==='logout'){
       await ses.clearStorageData();await ses.clearCache();return {ok:true}
     }
     if(op==='capture'){
       if(!['post','header','page'].includes(shot?.kind)||(!valid(id)&&!valid(topic))||topic&&!valid(topic)||id&&!valid(id)||!/^\d{1,8}$/.test(shot.st))fail('post');
       w=windowFor(false);
       w.setContentSize(1240,920);
       styled=shotWindow=w.webContents.id;
       timer=setTimeout(()=>{if(!w.isDestroyed())w.destroy()},110000);
       const load=query=>w.webContents.loadURL(home+query,{extraHeaders:'Cache-Control: no-cache\r\n'});
       if(id)await load('?act=findpost&pid='+id);
       if(shot.kind==='header'&&id){
         const resolved=new URL(w.webContents.getURL()).searchParams.get('showtopic');
         if(!valid(resolved)||topic&&resolved!==topic)fail('post');
         topic=resolved
       }
       if(!id||shot.kind==='header')await load('?showtopic='+topic+'&st='+(shot.kind==='header'?'0':shot.st));
       return await require('./capture.cjs').capture(w.webContents,{kind:shot.kind,expand:!!shot.expand,id,topic,user})
     }
     const writing=op==='save',preview=op==='preview',published=op==='published';
     if(!valid(id)||(!writing&&!preview&&!published&&op!=='read'))fail('post');
     const safe=s=>typeof s==='string'&&s.trim()&&!s.includes('\0')&&s.length<=400000;
     if((preview||published)&&(!valid(topic)||!valid(user)||!safe(base)||(preview&&!safe(text))))fail('invalid');
     if(writing&&(!valid(topic)||!valid(user)||!safe(base)||!safe(text)||text===base||!safe(reason)||reason.length>250||/[\r\n]/.test(reason)))fail('invalid');
     w=windowFor(false);
     const wc=w.webContents;
     if(published)styled=wc.id;
     timer=setTimeout(()=>{if(!w.isDestroyed())w.destroy()},35000);
     const inspect=async args=>{
       const code='('+inspectPage.toString()+')('+JSON.stringify({page:home,id,...args})+')';
       const r=await wc.executeJavaScriptInIsolatedWorld(200,[{code}]);
       if(r?.error)fail(r.error);
       if(!r)fail('form');return r
     };
     await wc.loadURL(home+'?act=findpost&pid='+id,{extraHeaders:'Cache-Control: no-cache\r\n'});
     const meta=await inspect({});
     if(!valid(meta.topic)||!valid(meta.forum)||!valid(meta.user))fail('post');
     if((published||preview)&&user!==meta.user)fail('account');
     if((published||preview)&&topic!==meta.topic)fail('changed');
     if(published)return await renderPost(inspect,{type:op,user,topic});
     const target={topic:meta.topic,forum:meta.forum};
     const url=home+'?act=post&do=edit_post&f='+meta.forum+'&t='+meta.topic+'&p='+id+'&st=0';
     const read=async()=>{
       await wc.loadURL(url,{extraHeaders:'Cache-Control: no-cache\r\n'});
       const r=await inspect(target);
       if(r.user!==meta.user)fail('account');
       if(!safe(r.base))fail('size');
       return r.base
     };
     const current=await read();
     if(!writing&&!preview)return {...meta,base:current};
     if(user!==meta.user)fail('account');
     if(topic!==meta.topic||current!==base)fail('changed');
     // One submit only. A timeout or unexpected response must never cause a retry.
     const loaded=new Promise(resolve=>{
       wc.once('did-finish-load',()=>resolve(true));
       wc.once('did-fail-load',()=>resolve(false));
       wc.once('destroyed',()=>resolve(false))
     });
     if(preview){
       styled=wc.id;previewPost=wc.id;
       const sent=await inspect({...target,send:{user,base,text,preview:true}});
       if(!sent.sent||!await loaded||previewPost!==null)fail('preview');
       return await renderPost(inspect,{type:op,user,topic})
     }
     allowedPost=wc.id;posting=true;
     const sent=await inspect({...target,send:{user,base,text,reason}});
     if(!sent.sent)fail('form');
     const done=await loaded;
     if(!done||allowedPost!==null||await read()!==text)fail('uncertain');
     return {ok:true}
   }catch(e){return {error:posting?'uncertain':e.forum||'network'}}
   finally{clearTimeout(timer);allowedImages.clear();allowedPost=previewPost=styled=shotWindow=null;if(w&&!w.isDestroyed())w.destroy();busy=false}
 }
 return perform
}
module.exports={createForum};
