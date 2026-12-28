'use strict';
const fs=require('node:fs'),net=require('node:net'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const name='org.editor4pda.chrome',origin='chrome-extension://kgbhagcobcehoohjaonhffkmfajajffj/',win=process.platform==='win32';
const clients=new Set(),profiles=new Set();
let pending=null,server=null,endpoint,folder,registration,program,listener,appDir;
const key='HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\'+name;
function reg(...args){
 return cp.execFileSync(path.join(process.env.SystemRoot,'System32','reg.exe'),args,{windowsHide:true,encoding:'utf8',timeout:5000})
}
function atomic(fn,data,mode=0o600){
 const tmp=fn+'.'+crypto.randomUUID();
 try{fs.writeFileSync(tmp,data,{flag:'wx',mode});fs.renameSync(tmp,fn)}finally{fs.rmSync(tmp,{force:true})}
}
function owned(){
 if(!fs.existsSync(registration))return false;
 const j=JSON.parse(fs.readFileSync(registration,'utf8'));
 if(j.name!==name||j.allowed_origins?.length!==1||j.allowed_origins[0]!==origin||path.dirname(j.path)!==folder)throw Error('Другая регистрация');
 return true
}
function complete(status){
 if(!pending)return;
 clearTimeout(pending.timer);pending.resolve(status);pending=null
}
function write(sock,packet){
 const b=Buffer.from(JSON.stringify(packet));if(b.length>=1048576)return false;
 const h=Buffer.alloc(4);h.writeUInt32LE(b.length);sock.write(Buffer.concat([h,b]));return true
}
function accept(socket,secret){
 clients.add(socket);socket.setTimeout(12000,()=>socket.destroy());
 socket.on('error',()=>socket.destroy());
 socket.on('close',()=>{clients.delete(socket);profiles.delete(socket);if(pending?.socket===socket)complete('timeout')});
 let bytes=Buffer.alloc(0),auth=false,once=false;
 socket.on('data',chunk=>{
  try{
   bytes=Buffer.concat([bytes,chunk]);if(bytes.length>2500068)throw Error();
   if(!auth){
    if(bytes.length<64)return;
    if(bytes.subarray(0,64).toString()!==secret)throw Error();
    auth=true;bytes=bytes.subarray(64)
   }
   while(bytes.length>=4){
    const n=bytes.readUInt32LE();if(n<2||n>2500000)throw Error();
    if(bytes.length<n+4)return;
    const msg=JSON.parse(bytes.subarray(4,n+4).toString());bytes=bytes.subarray(n+4);
    if(profiles.has(socket)){
     if(pending?.socket===socket&&pending.key===msg.key&&typeof msg.status==='string')complete(msg.status.slice(0,32));
     continue
    }
    if(once)throw Error();once=true;
    if(msg.listen===true){socket.setTimeout(0);profiles.add(socket);continue}
    const {action,id,text,author,date}=msg;
    if(!['edit','header','quote'].includes(action)||typeof id!=='string'||!/^[1-9]\d{0,11}$/.test(id)||typeof text!=='string'||!text.trim()||text.length>400000||text.includes('\0')||typeof author!=='string'||author.length>80||typeof date!=='string'||date.length>40)throw Error();
    listener({action,id,text,author,date}).then(ok=>{if(!socket.destroyed){write(socket,{ok:ok===true});socket.end()}}).catch(()=>socket.destroy())
   }
  }catch{socket.destroy()}
 })
}
function stop(){
 for(const s of clients)s.destroy();profiles.clear();complete('timeout');
 if(server){server.close();server=null;try{fs.unlinkSync(endpoint)}catch{}}
}
async function enable(){
 if(server)return;
 const id=crypto.randomBytes(20).toString('hex'),secret=crypto.randomBytes(32).toString('hex');
 const address=win?'\\\\.\\pipe\\4pda-editor-'+id:'/tmp/4pda-editor-'+id+'.sock';
 const s=net.createServer(socket=>accept(socket,secret));
 await new Promise((res,rej)=>{s.once('error',rej);s.listen(address,res)});
 server=s;s.on('error',stop);
 try{
  if(!win)fs.chmodSync(address,0o600);
  atomic(endpoint,JSON.stringify({Address:address,Secret:secret}))
 }catch(e){stop();throw e}
}
function start(dir,app,receive){
 listener=receive;appDir=app.getPath('appData');
 folder=path.join(dir,'ChromeLink');endpoint=path.join(folder,'endpoint.json');
 const hosts=win?folder:path.join(appDir,process.platform==='darwin'?'Google/Chrome':'google-chrome','NativeMessagingHosts');
 registration=path.join(hosts,name+'.json');
 program=path.join(folder,'editor-bridge-'+app.getVersion()+(win?'.exe':''));
 app.once('before-quit',stop);
 try{if(owned()&&fs.existsSync(path.join(folder,'enabled')))enable().catch(()=>{})}catch{}
}
async function manage(action){
 try{
  if(action==='install'){
   if(!appDir||!listener)throw Error();
   owned();fs.mkdirSync(folder,{recursive:true,mode:0o700});
   fs.mkdirSync(path.dirname(registration),{recursive:true,mode:0o700});
   const binary=fs.readFileSync(path.join(process.resourcesPath,'editor-bridge'+(win?'.exe':'')));
   if(!fs.existsSync(program)||!fs.readFileSync(program).equals(binary))atomic(program,binary,0o700);
   const j={name,description:'4PDA Editor',type:'stdio',path:program,allowed_origins:[origin]};
   atomic(registration,JSON.stringify(j));
   if(win)reg('add',key,'/ve','/t','REG_SZ','/d',registration,'/f');
   await enable();atomic(path.join(folder,'enabled'),'1')
  }else if(action==='remove'){
   stop();fs.rmSync(path.join(folder,'enabled'),{force:true});
   if(owned()){
    if(win)reg('delete',key,'/ve','/f');
    fs.unlinkSync(registration)
   }
   for(const f of fs.existsSync(folder)?fs.readdirSync(folder):[])if(/^editor-bridge-[0-9.]+(?:\.exe)?$/.test(f)){try{fs.unlinkSync(path.join(folder,f))}catch{}}
  }else if(action!=='status')return {error:true};
  return {enabled:!!server,connected:profiles.size,installed:owned()}
 }catch{return {error:true}}
}
async function toForum(dir,{kind,id,text,base}){
 if(!['edit','reply'].includes(kind)||typeof id!=='string'||!/^[1-9]\d{0,11}$/.test(id)||typeof text!=='string'||!text.trim()||text.includes('\0')||typeof base!=='string'||(kind==='edit'&&!base))return 'invalid';
 if(profiles.size!==1)return profiles.size?'profiles':'missing';
 if(pending)return 'busy';
 if(text.length>400000)return 'size';
 const hash=kind==='edit'?crypto.createHash('sha256').update(base.replace(/\r\n?/g,'\n')).digest('hex'):'';
 const [socket]=profiles,key=crypto.randomUUID();
 return new Promise(resolve=>{
   pending={socket,key,resolve,timer:setTimeout(()=>complete('timeout'),26000)};
   if(!write(socket,{kind,id,text,hash,key}))complete('size')
 })
}
module.exports={start,manage,toForum};
