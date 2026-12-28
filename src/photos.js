'use strict';
function imagePaste(e){
 if(dialog.open||e.target.matches('input')||!e.clipboardData)return;
 const file=Array.from(e.clipboardData.files).find(f=>f.type.startsWith('image/'));
 if(file){e.preventDefault();editPhoto(file)}
}
async function pastePicture(){
 try{
   const bytes=await api.picture();
   if(!bytes)return message('Скопируйте картинку или снимок в буфер обмена.');
   if(dialog.open&&$('addFiles'))editPhoto(new Blob([bytes],{type:'image/png'}))
 }catch{message('Не удалось прочитать снимок. Добавьте его файлом.')}
}
async function editPhoto(blob){
 const target=data,range=selectionRange();popup('Подготовить снимок');
 const canvas=el('canvas');canvas.id='photo';
 let bmp;
 try{bmp=await createImageBitmap(blob)}catch{return message('Не удалось прочитать изображение')}
 if(!dialog.open||target!==data||$('caption').textContent!=='Подготовить снимок'){bmp.close();return}
 if(bmp.width*bmp.height>32000000){bmp.close();return message('Сначала уменьшите снимок до 32 мегапикселей.')}
 const original=el('canvas');original.width=bmp.width;original.height=bmp.height;
 const ctx=original.getContext('2d');ctx.drawImage(bmp,0,0);bmp.close();
 const tools=el('div','fileActions'),changes=[],hint=el('p'),size=el('p');
 let mode='redact',start,boxRect;
 function choose(value){
   start=null;mode=value;renderPhoto();
   crop.setAttribute('aria-pressed',String(mode==='crop'));mask.setAttribute('aria-pressed',String(mode==='redact'));
   hint.textContent=mode==='crop'?'Выделите область, которую нужно оставить.':'Обведите личные данные. Прямоугольник будет полностью непрозрачным.'
 }
 const crop=action('Обрезать',()=>choose('crop')),mask=action('Скрыть данные',()=>choose('redact'));
 crop.id='crop';mask.id='redact';
 const undo=action('Отменить',()=>{changes.pop();renderPhoto()});tools.append(mask,crop,undo);
 box.append(tools,hint,canvas,size);
 function renderPhoto(rect){
   canvas.width=original.width;canvas.height=original.height;
   const c=canvas.getContext('2d');let x=0,y=0,w=original.width,h=original.height;
   for(const op of changes)if(op.mode==='crop'){x+=op.x;y+=op.y;w=op.w;h=op.h}
   canvas.width=w;canvas.height=h;c.drawImage(original,-x,-y);
   let ox=0,oy=0;
   for(const op of changes){
     if(op.mode==='crop'){ox+=op.x;oy+=op.y}
     else{c.fillStyle='#141b23';c.fillRect(op.x+ox-x,op.y+oy-y,op.w,op.h)}
   }
   if(rect){
     if(mode==='crop'){c.fillStyle='#122c4777';c.beginPath();c.rect(0,0,w,h);c.rect(rect.x,rect.y,rect.w,rect.h);c.fill('evenodd')}
     else{c.fillStyle='#141b23';c.fillRect(rect.x,rect.y,rect.w,rect.h)}
   }
   size.textContent=w+' × '+h+' пикс. В черновик попадёт только готовая картинка.';undo.disabled=!changes.length
 }
 function point(e){
   const r=boxRect;
   return [Math.max(0,Math.min(canvas.width,(e.clientX-r.x)*canvas.width/r.width)),Math.max(0,Math.min(canvas.height,(e.clientY-r.y)*canvas.height/r.height))]
 }
 function region(e){
   const [u,v]=point(e),x=Math.floor(Math.min(u,start[0])),y=Math.floor(Math.min(v,start[1]));
   return {mode,x,y,w:Math.ceil(Math.max(u,start[0]))-x,h:Math.ceil(Math.max(v,start[1]))-y}
 }
 canvas.onpointerdown=e=>{if(e.button!==0)return;canvas.setPointerCapture(e.pointerId);boxRect=canvas.getBoundingClientRect();start=point(e)};
 canvas.onpointermove=e=>{if(start)renderPhoto(region(e))};
 canvas.onpointerup=e=>{if(!start)return;const op=region(e);start=null;if(op.w>1&&op.h>1)changes.push(op);renderPhoto()};
 canvas.onpointercancel=()=>{start=null;renderPhoto()};
 choose(mode);
 submit('Вставить снимок',async()=>{
   if(start)throw Error('Завершите выделение');
   const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   if(!png||png.size>8388608)throw Error('Уменьшите область до 8 МБ');
   const key=await api.asset(new Uint8Array(await png.arrayBuffer()));
   if(!dialog.open||!canvas.isConnected||target!==data)return;
   target.files??=[];
   let f=target.files.find(i=>i.key===key);
   if(!f){f={name:'Снимок-'+key.slice(0,6)+'.png',key,log:false,id:'local-'+key.slice(0,12)};target.files.push(f)}
   dialog.close();replaceRange(range.start,range.end,attachmentToken(f))
 })
}
