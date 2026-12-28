'use strict';
// Use the exact same canonical destination for display and for the operating system.
function webAddress(value){
 if(typeof value!=='string'||!/^https?:\/\//i.test(value)||/[\u0000-\u001f\u007f\\\u202a-\u202e\u2066-\u2069]/u.test(value))return null;
 const host=value.split('/')[2].split(/[?#]/)[0];
 if(!host||host.includes('@')||/\s/u.test(host))return null;
 try{
   const u=new URL(value);
   if(!u.hostname||u.username||u.password||!['https:','http:'].includes(u.protocol))return null;
   return u.href;
 }catch{return null}
}
if(typeof module!=='undefined')module.exports=webAddress;
