'use strict';
const fs=require('node:fs'),path=require('node:path');
function validDraft(state){
 const valid=t=>t&&typeof t.name==='string'&&typeof t.text==='string'&&typeof t.base==='string'&&(!t.files||Array.isArray(t.files)&&t.files.every(f=>typeof f?.id==='string'&&typeof f.name==='string'&&typeof f.key==='string'));
 return valid(state)&&(!state.others||Array.isArray(state.others)&&state.others.every(valid))&&(!state.templates||Array.isArray(state.templates)&&state.templates.every(t=>typeof t?.title==='string'&&typeof t.body==='string'))
}
function createHistory(dir){
 const draft=path.join(dir,'draft.json'),previous=path.join(dir,'previous.json'),next=path.join(dir,'pending.json');
 const autoDir=path.join(dir,'automatic');
 let pending,timeout,signature,current;
 function read(file){
   try{const state=JSON.parse(fs.readFileSync(file,'utf8'));if(validDraft(state))return state}catch{}
 }
 function autos(){
   if(!fs.existsSync(autoDir))return [];
   return fs.readdirSync(autoDir).filter(name=>/^\d{13}-[0-9a-f]{12}\.json$/.test(name)).sort().reverse()
 }
 function flush(){
   clearTimeout(timeout);
   if(!pending)return;
   fs.mkdirSync(autoDir,{recursive:true,mode:0o700});
   const name=Date.now()+'-'+require('node:crypto').randomBytes(6).toString('hex')+'.json';
   const dest=path.join(autoDir,name);
   fs.writeFileSync(dest+'.tmp',JSON.stringify(pending),{mode:0o600,flush:true,flag:'wx'});
   fs.renameSync(dest+'.tmp',dest);pending=null;
   for(const f of autos().slice(60))fs.unlinkSync(path.join(autoDir,f))
 }
 function identity(d){return JSON.stringify([d.name,d.text,d.files])}
 function init(){
   const choices=[next,draft,previous]; // Copying the previous state can give it a newer mtime than the active draft.
   let state,recovered=false;
   for(const f of choices){
     state=read(f);if(!state)continue;
     recovered=f!==draft;
     if(f===next){if(read(draft))fs.copyFileSync(draft,previous);fs.renameSync(next,draft)}
     break
   }
   if(!state)for(const name of autos()){
     state=read(path.join(autoDir,name));
     if(state){recovered=true;break}
   }
   if(state){current=state.docId;signature=identity(state)}
   return {state,recovered}
 }
 function persist(state){
   if(!validDraft(state))throw Error('Invalid workspace');
   const encoded=JSON.stringify(state);
   if(fs.existsSync(draft)&&!read(draft))fs.renameSync(draft,path.join(dir,'unreadable-'+Date.now()+'.json'));
   fs.writeFileSync(next,encoded,{mode:0o600,flush:true});
   if(fs.existsSync(draft))fs.copyFileSync(draft,previous);
   fs.renameSync(next,draft);
   const id=identity(state);
   if(current!==state.docId){flush();current=state.docId;signature=null}
   if(signature===id)return;
   signature=id;
   if(!pending&&state.text===state.base&&!state.files?.length)return;
   const {name,text,base,files,origin,docId}=state;
   pending={name,text,base,files,origin,docId,named:state.named,title:'Авто · '+name,auto:true};
   clearTimeout(timeout);timeout=setTimeout(()=>{try{flush()}catch(e){console.error('Autosave:',e.code)}},1800)
 }
 return {init,persist,flush,autos,autoDir}
}
module.exports={createHistory};
