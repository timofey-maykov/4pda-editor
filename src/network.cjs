'use strict';
const dns=require('node:dns').promises,net=require('node:net');
const webAddress=require('./address.js');
const blocked=new net.BlockList();
for(const subnet of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16','172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24','192.168.0.0/16','198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3']){
 const [ip,bits]=subnet.split('/');blocked.addSubnet(ip,+bits)
}
function safeURL(value,forum){
 if(!webAddress(value)||value.length>4096)throw Error('Некорректный адрес');
 const u=new URL(value);
 if(u.port||u.hostname.startsWith('[')||/(^|\.)(local|internal|localhost|home|lan|localdomain|test|invalid|onion)\.?$/i.test(u.hostname)||!u.hostname.includes('.'))throw Error('Адрес недоступен для проверки');
 if(forum&&(u.protocol!=='https:'||!['4pda.to','www.4pda.to','4pda.ru','www.4pda.ru'].includes(u.hostname)||u.pathname!=='/forum/index.php'))throw Error('Переход за пределы форума');
 if(forum&&[...u.searchParams].some(([key,val])=>!(/^(act|view)$/.test(key)?val==='findpost':/^(showtopic|st|p|pid|t|start)$/.test(key)&&/^\d+$/.test(val))))throw Error('Неизвестный адрес поста');
 u.hash='';return u
}
async function request(value,forum,signal,steps=0){
 if(steps>5)throw Error('Слишком много переходов');
 const u=safeURL(value,forum);
 const {address}=await dns.lookup(u.hostname,{family:4});
 if(/^198\.(18|19)\./.test(address))throw Error('Служебный адрес DNS');
 if(!net.isIPv4(address)||blocked.check(address))throw Error('Локальные адреса пропущены');
 // Pin the address just checked. Each redirect gets its own lookup and check.
 const mod=u.protocol==='https:'?require('node:https'):require('node:http');
 return new Promise((resolve,reject)=>{
   const req=mod.request(u,{method:forum?'GET':'HEAD',signal,agent:false,family:4,
    lookup:(_host,_opts,done)=>done(null,address,4),
    headers:{'User-Agent':'4PDA-Editor/0.4','Accept-Encoding':'identity','Accept':forum?'text/html':'*/*'}},res=>{
     const status=res.statusCode;
     res.on('error',reject);
     if([301,302,303,307,308].includes(status)&&res.headers.location){
       res.resume();
       try{resolve(request(new URL(res.headers.location,u).href,forum,signal,steps+1))}catch(e){reject(e)}return
     }
     if(!forum){res.resume();resolve({status});return}
     if(status!==200||!/text\/html/i.test(res.headers['content-type']||'')){
       res.destroy();reject(Error('Форум не отдал страницу. HTTP '+status));return
     }
     let size=0;const parts=[];
     res.on('data',buf=>{
       size+=buf.length;if(size>5*1024*1024){res.destroy(Error('Слишком большая страница'));return}
       parts.push(buf)
     });
     res.on('end',()=>{
       const buf=Buffer.concat(parts);
       const encoding=/charset\s*=\s*["']?(windows-|cp)1251/i.test((res.headers['content-type']||'')+buf.subarray(0,4096).toString('ascii'))?'windows-1251':'utf-8';
       resolve(new TextDecoder(encoding).decode(buf))
     })
   });req.on('error',reject);req.end()
 })
}
let running=0;
async function fetchPublic(url,forum=false){
 if(running>=4)throw Error('Проверка занята');
 running++;
 const ctrl=new AbortController();let timer;
 try{
   return await Promise.race([request(url,forum,ctrl.signal),new Promise((_,reject)=>{
     timer=setTimeout(()=>{ctrl.abort();reject(Error('Время ожидания истекло'))},forum?15000:8000)
   })])
 }finally{clearTimeout(timer);running--}
}
module.exports={checkURL:url=>fetchPublic(url),importPost:id=>{
 if(typeof id!=='string'||!/^\d{1,12}$/.test(id))throw Error('Нужен номер сообщения');
 return fetchPublic('https://4pda.to/forum/index.php?act=findpost&pid='+id,true)
}};
