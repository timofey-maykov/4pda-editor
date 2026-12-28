'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),z=require('node:zlib'),path=require('node:path');
const MB=1024*1024,hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function limits(d){
 if(typeof d?.name!=='string'||d.name.length>512||typeof d.base!=='string'||typeof d.text!=='string'||d.base.length>1000000||d.text.length>1000000||!Array.isArray(d.files)||d.files.length>64)throw Error('Недопустимое содержимое');
 const ids=new Set();
 for(const f of d.files){
   if(typeof f?.name!=='string'||!f.name||f.name.length>512||/[\[\]"\r\n:]/.test(f.name)||typeof f.id!=='string'||!/^([1-9]\d{0,18}|local-[0-9a-f]{12})$/.test(f.id)||ids.has(f.id)||typeof f.key!=='string'||!/^[0-9a-f]{64}$/.test(f.key))throw Error('Некорректное вложение');
   ids.add(f.id)
 }
}
function safeDoc(d){
 limits(d);
 const doc={name:d.name,base:d.base,text:d.text,named:true,files:d.files.map(({name,id,key,log})=>({name,id,key,log:!!log}))};
 if(d.origin&&typeof d.origin==='object'){
   doc.origin={};for(const k of ['name','date','post','mode'])if(typeof d.origin[k]==='string')doc.origin[k]=d.origin[k].slice(0,120)
 }
 return doc
}
function pack(d,read,dir){
 const doc=safeDoc({...d,files:d.files||[]});
 let total=0;
 const contents=doc.files.map(f=>{
   const b=read(f.key);
   if((total+=b.length)>32*MB||b.length>8*MB)throw Error('Слишком много данных');
   return b.toString('base64')
 });
 return z.gzipSync(JSON.stringify({format:'4pda-editor-1',doc,contents}),{level:2})
}
function unpack(bytes,store){
 if(bytes.length>48*MB)throw Error('Слишком большой архив');
 const archive=JSON.parse(z.gunzipSync(bytes,{maxOutputLength:64*MB}).toString('utf8'));
 if(archive.format!=='4pda-editor-1'||!Array.isArray(archive.contents))throw Error('Формат архива');
 const doc=safeDoc(archive.doc);if(doc.files.length!==archive.contents.length)throw Error('Нет вложений');
 let total=0;
 const assets=archive.contents.map((data,i)=>{
   if(typeof data!=='string'||data.length>12*MB)throw Error('Размер файла');
   const b=Buffer.from(data,'base64');
   if(!b.length||b.length>8*MB||(total+=b.length)>32*MB||hash(b)!==doc.files[i].key)throw Error('Повреждённое вложение');
   return b
 });
 for(const b of assets)store(b);
 return doc
}
module.exports={pack,unpack};
