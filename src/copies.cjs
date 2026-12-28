'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),z=require('node:zlib');
const {dialog,shell}=require('electron'),portable=require('./portable.cjs'),{localCapture}=require('./capture.cjs');
const names={post:'Пост',header:'Шапка',page:'Страница темы',local:'Черновик',localBase:'Исходник',backup:'Резервная копия'};
const phases={before:'До правки',after:'После правки',now:'Текущее состояние'};
const valid=s=>typeof s==='string'&&/^[1-9]\d{0,11}$/.test(s);
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const winTable=new Map(Array.from(new TextDecoder('windows-1251').decode(Uint8Array.from({length:256},(_,i)=>i)),(v,i)=>[v,i]));
function parseTarget(link,kind){
 let u;
 try{u=new URL(link)}catch{}
 if(!u||u.protocol!=='https:'||u.username||u.password||u.port||!['4pda.to','4pda.ru','www.4pda.to','www.4pda.ru'].includes(u.hostname)||u.pathname!=='/forum/index.php')throw Error('Нужна ссылка на 4PDA');
 const q=u.searchParams,ids=[...q.getAll('p'),...q.getAll('pid')];
 if(u.hash.startsWith('#entry'))ids.push(u.hash.slice(6));
 const id=ids[0],topic=q.get('showtopic')||'',st=q.get('st')||'0';
 if(ids.some(n=>!valid(n)||n!==id)||topic&&!valid(topic)||!/^\d{1,8}$/.test(st)||!id&&(!topic||kind==='post'||kind==='backup'))throw Error('Проверь ссылку на конкретный пост или страницу темы');
 return {id,topic,st}
}
function init({parent,readAsset,dir,forum}){
 let last,busy=false;
 async function create({doc,kind,label,source,phase,expand,phone,url,withShot}){
   if(busy)throw Error('Копия уже создаётся');
   if(!Object.hasOwn(names,kind)||!Object.hasOwn(phases,phase)||!['both','original','draft','server'].includes(source))throw Error('Выбери тип копии');
   const name=String(label||'').replace(/[^\p{L}\p{N}_ .()-]/gu,'').replace(/\s+/g,' ').trim().slice(0,56)||names[kind];
   const output=new Map(),warnings=[],now=new Date(),date=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,19).replace('T',' ').replaceAll(':','-');
   const remote=['post','header','page'].includes(kind)||kind==='backup'&&source==='server';
   const ref=remote?parseTarget(url,kind):{};
   const user=ref.id&&ref.id===doc.origin?.post?doc.origin?.user:undefined;
   const opts={kind,name,expand:!!expand,phone:!!phone,st:ref.st||'0'};
   let info={kind,name,phase,time:now.toISOString(),source,post:doc.origin?.mode!=='reply'&&valid(doc.origin?.post)?doc.origin.post:'',topic:valid(doc.origin?.topic)?doc.origin.topic:'',author:doc.origin?.name||''};
   async function remoteShot(type){
     const r=await forum({op:'capture',...ref,user,shot:{...opts,kind:type}});
     if(r.error)throw Error(r.error==='login'?'Войди через Форум 4PDA':r.error==='busy'?'Дождись завершения запроса 4PDA':'Проверь ссылку, доступ и загрузку страницы');
     return r
   }
   function addShot({info:meta,pages}){
     info={...info,...meta,kind,screenshots:pages.length,expand:opts.expand};
     if(meta.missing)warnings.push('Не загрузилось изображений или вложений: '+meta.missing);
     if(meta.clipped)warnings.push('Часть содержимого шире панели, проверь края снимка');
     for(const [i,bytes] of pages.entries())output.set(names[meta.kind]+' - '+phases[phase]+' - '+String(i+1).padStart(2,'0')+'.png',bytes)
   }
   const warnMissing=(d,archive)=>{
     const files=JSON.parse(z.gunzipSync(archive).toString('utf8')).doc.files;
     const refs=Array.from((d.base+'\n'+d.text).matchAll(/\[attachment=["']?([^:"'\]]+)/gi),m=>m[1]);
     info.files=files.map(x=>({id:x.id,name:x.name}));
     info.missingFiles=[...new Set(refs)].filter(id=>!files.some(f=>f.id===id));
     if(info.missingFiles.length)warnings.push('Нет локальных файлов для вложений: '+info.missingFiles.join(', '));
     if(/\[img\b/i.test(d.base+d.text))warnings.push('Внешние картинки сохранены ссылками')
   };
   const textFile=(what,text)=>{
     output.set(what+' UTF-8.txt',Buffer.from(text));
     if(Array.from(text).every(ch=>winTable.has(ch)&&ch!=='\ufffd')){
       const bytes=Buffer.from(Array.from(text,ch=>winTable.get(ch)));
       if(new TextDecoder('windows-1251').decode(bytes)===text)output.set(name+' от '+now.toLocaleDateString('ru-RU')+' - '+what+' Windows-1251.txt',bytes)
     }else warnings.push(what+' сохранён в UTF-8, в Windows-1251 потерялись бы символы')
   };
   let out;
   busy=true;
   try{
     const pick=await dialog.showOpenDialog(parent(),{title:'Куда сохранить копию',buttonLabel:'Создать папку с копией',properties:['openDirectory','createDirectory']});
     if(pick.canceled)return {canceled:true};
     if(kind==='backup'){
       let d={...doc,name,files:doc.files||[]};
       if(source==='server'){
         const r=await forum({op:'read',id:ref.id});
         if(r.error||user&&r.user!==user||ref.topic&&ref.topic!==r.topic)throw Error('Не удалось проверить исходник, аккаунт или ссылку');
         d={name,text:r.base,base:r.base,files:ref.id===doc.origin?.post?d.files:[],origin:{post:ref.id,topic:r.topic,name:r.author,mode:'edit'}};
         info={...info,author:r.author,post:ref.id,topic:r.topic,title:r.title};
         if(withShot){
           addShot(await remoteShot('post'));
           const check=await forum({op:'read',id:ref.id});
           if(check.base!==r.base||check.user!==r.user||check.topic!==r.topic)throw Error('Пост изменился во время создания копии, проверь его ещё раз')
         }
       }
       if(source==='original')d.text=d.base;
       if(source==='draft')d.base=d.text;
       if(!d.text&&!d.base)throw Error('Нет текста для копии');
       if(source!=='both')d.files=d.files.filter(f=>d.text.includes(f.id+':'));
       const bytes=portable.pack(d,readAsset,dir);
       const restored=portable.unpack(bytes,()=>{});
       if(restored.text!==d.text||restored.base!==d.base)throw Error('Копия не совпала с исходником');
       output.set(name+'.4pda',bytes);warnMissing(d,bytes);
       if(source!=='draft'&&d.base)textFile('Исходник',d.base);
       if(source==='draft'||source==='both'&&d.text!==d.base)textFile('Черновик',d.text)
     }else if(remote)addShot(await remoteShot(kind));
     else{
       const d={...doc,files:doc.files||[],text:kind==='local'?doc.text:doc.base};
       if(!d.text)throw Error('Нет текста для снимка');
       const a=JSON.parse(z.gunzipSync(portable.pack(d,readAsset,dir)).toString());
       const files=a.doc.files.map((f,i)=>({...f,url:f.log?'':'data:image/'+(/\.jpe?g$/i.test(f.name)?'jpeg':/\.webp$/i.test(f.name)?'webp':/\.gif$/i.test(f.name)?'gif':'png')+';base64,'+a.contents[i]}));
       addShot(await localCapture({text:d.text,files},opts));
     }
     const link=info.post?'https://4pda.to/forum/index.php?act=findpost&pid='+info.post:info.topic?'https://4pda.to/forum/index.php?showtopic='+info.topic+'&st='+(info.st||0):'';
     info.link=link;info.warnings=warnings;
     const desc=[name,names[kind]+' · '+phases[phase],now.toLocaleString('ru-RU'),info.title,info.author&&'Автор · '+info.author,link,...warnings].filter(Boolean).join('\n');
     output.set('Сведения.txt',Buffer.from(desc+'\n'));
     info.sha256=Object.fromEntries([...output].map(([file,b])=>[file,hash(b)]));
     output.set('manifest.json',Buffer.from(JSON.stringify(info,null,2)));
     const prefix='4PDA '+name+' - '+phases[phase]+' - '+date+' - ';
     out=fs.mkdtempSync(path.join(pick.filePaths[0],prefix));
     for(const [file,bytes] of output){
       const dest=path.join(out,file);
       fs.writeFileSync(dest,bytes,{flag:'wx',mode:0o600,flush:true});
       if(hash(fs.readFileSync(dest))!==hash(bytes))throw Error('Запись копии не подтверждена')
     }
     last=out;
     return {folder:out,files:[...output.keys()],warnings,link}
   }finally{busy=false}
 }
 return {create,reveal:()=>{if(last)shell.showItemInFolder(path.join(last,'Сведения.txt'))}}
}
module.exports={init};
