'use strict';
const {BrowserWindow,nativeImage}=require('electron');
const path=require('node:path');
const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
const isolated=(wc,fn,input)=>wc.executeJavaScriptInIsolatedWorld(201,[{code:'('+fn.toString()+')('+JSON.stringify(input)+')'}]);
// The capture window has no editor preload. The forum remains script-disabled, even for spoilers.
async function selectContent({id,topic,kind,expand,user,local}){
 const u=new URL(location.href),q=u.searchParams;
 let rows=[],posts=[],images=[],author='',post='',title=document.title,expanded=0;
 if(local)rows=[document.getElementById('local')];
 else{
   if(u.origin!=='https://4pda.to'||u.pathname!=='/forum/index.php'||!/^\d+$/.test(q.get('showtopic'))||topic&&topic!==q.get('showtopic'))return {error:'post'};
   const own=document.querySelector('.user_home a[href*="showuser="]');
   if(!own)return {error:'login'};
   if(user&&new URL(own.href).searchParams.get('showuser')!==user)return {error:'account'};
   const bodies=Array.from(document.querySelectorAll('td[id^="post-main-"]')).filter(n=>/^post-main-\d+$/.test(n.id)&&n.closest('table.ipbtable')&&!n.closest('.postcolor,.signature'));
   if(!bodies.length)return {error:'post'};
   const chosen=kind==='header'?[bodies[0]]:kind==='page'?bodies:bodies.filter(n=>n.id==='post-main-'+id);
   if(!chosen.length||id&&kind==='page'&&!bodies.some(n=>n.id==='post-main-'+id))return {error:'post'};
   rows=chosen.map(n=>n.closest('table.ipbtable'));
   posts=chosen.map(n=>n.id.slice(10));post=kind==='page'?'':posts[0];
   if(post)author=rows[0].querySelector('.normalname')?.textContent.trim().slice(0,100)||'';
   topic=q.get('showtopic')
 }
 for(const row of rows){
   if(expand){
     for(const n of row.querySelectorAll('.post-block.spoil')){
       n.classList.remove('close');n.classList.add('open');
       const body=n.querySelector(':scope > .block-body');
       if(body){body.style.setProperty('display','block','important');body.style.removeProperty('height');expanded++}
     }
     for(const d of row.querySelectorAll('details')){d.open=true;expanded++}
   }
   for(const n of row.querySelectorAll('.postcolor pre,.post-block.code .block-body,article pre'))if(expand){
     n.style.setProperty('max-height','none','important');n.style.setProperty('height','auto','important')
   }
   for(const img of row.querySelectorAll('img')){
     if(img.closest('.postcolor,article')||local){
       img.loading='eager';images.push(img)
     }
   }
 }
 await Promise.race([Promise.allSettled(images.map(i=>i.decode())),new Promise(ok=>setTimeout(ok,4000))]);
 const bounds=rows.map(n=>n.getBoundingClientRect());
 const top=Math.floor(Math.min(...bounds.map(r=>r.top))+scrollY);
 const end=Math.ceil(Math.max(...bounds.map(r=>r.bottom))+scrollY);
 const x=Math.max(0,Math.floor(Math.min(...bounds.map(r=>r.left))+scrollX)),width=Math.min(innerWidth-x,Math.ceil(Math.max(...bounds.map(r=>r.right))+scrollX-x));
 const missing=images.filter(n=>!n.naturalWidth).length+rows.reduce((n,r)=>n+r.querySelectorAll('.missing').length,0);
 const clipped=rows.some(r=>r.getBoundingClientRect().right>innerWidth+1||[...r.querySelectorAll('pre,.postcolor,.block-body')].some(n=>n.scrollWidth>n.clientWidth+2));
 return {kind,post,topic,author,posts,title:title.slice(0,200),expanded,missing,clipped,x,width,top,end,st:q.get('st')||'0'}
}
async function capture(wc,options){
 const info=await isolated(wc,selectContent,options);
 if(info.error)throw Object.assign(Error(info.error),{forum:info.error});
 const {x,width,top,end}=info;
 if(width<=0||end<=top||end-top>160000)throw Error('Слишком длинная страница, выбери отдельный пост');
 const pages=[];
 // Capture only the post rectangle. A large page is split into consecutively numbered PNGs.
 for(let y=top;y<end;){
   const height=Math.min(4800,end-y);
   const bytes=Buffer.alloc(width*height*4);
   for(let offset=0;offset<height;){
     const pos=await isolated(wc,at=>{window.scrollTo({top:at,left:0,behavior:'instant'});return {y:Math.round(scrollY),height:document.documentElement.clientHeight}},y+offset);
     const delta=y+offset-pos.y,h=Math.min(pos.height-delta,height-offset);
     if(delta<0||h<=0)throw Error('Не удалось прокрутить страницу');
     await wait(95);
     const shot=await wc.capturePage({x,y:delta,width,height:h},{stayHidden:true,stayAwake:true});
     if(shot.isEmpty())throw Error('Не удалось получить снимок');
     let scaled=nativeImage.createFromBuffer(shot.toPNG());
     if(scaled.getSize().width!==width||scaled.getSize().height!==h)scaled=scaled.resize({width,height:h,quality:'best'});
     const part=scaled.toBitmap();
     if(part.length!==width*h*4)throw Error('Не удалось проверить размер снимка');
     part.copy(bytes,offset*width*4);offset+=h
   }
   pages.push(nativeImage.createFromBitmap(bytes,{width,height}).toPNG());y+=height;
   if(pages.reduce((n,p)=>n+p.length,0)>100*1024*1024)throw Error('Слишком большой снимок, выбери отдельный пост')
 }
 return {pages,info}
}
async function localCapture(doc,opts,picture){
 const w=new BrowserWindow({show:false,width:opts.phone?390:1100,height:880,useContentSize:true,webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true,backgroundThrottling:false}});
 try{
   await w.loadFile(path.join(__dirname,'capture.html'));
   const paint=({text,files,picture,title,expand})=>{
     document.getElementById('label').textContent=title;
     const post=document.getElementById('post');
     post.append(bbcode(text,picture,new Set(),files).root);
     for(const slot of post.querySelectorAll('[data-asset]')){
       const f=files.find(n=>n.key===slot.dataset.asset);
       if(f?.url){const img=new Image();img.alt=f.name;img.src=f.url;slot.replaceChildren(img)}
     }
     for(const d of post.querySelectorAll('details'))d.open=expand
   };
   const payload={text:doc.text,files:doc.files,picture,title:'Локальная копия · '+opts.name,expand:opts.expand};
   await w.webContents.executeJavaScript('('+paint.toString()+')('+JSON.stringify(payload)+')');
   return await capture(w.webContents,{...opts,local:true})
 }finally{if(!w.isDestroyed())w.destroy()}
}
module.exports={capture,localCapture};
