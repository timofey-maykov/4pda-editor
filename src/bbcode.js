'use strict';
// The renderer creates DOM nodes directly. Forum input never enters an HTML parser.
function el(tag,cls,text){
 const n=document.createElement(tag);
 if(cls)n.className=cls;
 if(text!=null)n.textContent=text;
 return n
}
function decoded(str){
 return str.replace(/&#(91|93|39|34|38|160);|&(amp|lt|gt|quot|nbsp);/gi,(m,v,k)=>v?String.fromCharCode(+v):({amp:'&',lt:'<',gt:'>',quot:'"',nbsp:'\u00a0'})[k.toLowerCase()])
}
function bbcode(source,picture,opened=new Set(),files=[]){
 const root=document.createDocumentFragment(),issues=[],parts=[],blocks=[],links=[],quotes=[],attachments=[];
 const stack=[{tag:'',node:root}];
 const cur=()=>stack[stack.length-1];
 function problem(pos,text,warning=false){
   const issue={pos,text,warning};issues.push(issue);return issue
 }
 const positions=new WeakMap(),anchors=new Map();
 const append=(str,offset)=>{
   const lines=str.split('\n');
   for(let i=0;i<lines.length;i++){
     if(i)cur().node.append(el('br'));
     if(lines[i]){
       const text=document.createTextNode(decoded(lines[i]));
       if(offset!==undefined)positions.set(text,{offset,raw:lines[i]});
       cur().node.append(text);
     }
     offset=offset===undefined?undefined:offset+lines[i].length+1;
   }
 };
 const clean=x=>(x||'').trim().replace(/^(['"])(.*)\1$/,'$2');
 const tag=/\[(\/?)([a-z][\w-]*|\*)(?:=([^\]\n]*)|[ \t]+((?:name|post|date)\s*=[^\]\n]*))?\]/gi;
 const names={b:'b',i:'i',u:'u',s:'del',sup:'sup',sub:'sub',offtop:'span',email:'a',color:'span',background:'span',size:'span',font:'span',left:'div',center:'div',right:'div',justify:'div',list:'ul',url:'a',spoiler:'details',hide:'div',cur:'div',quote:'div'};
 function link(node,address,pos){
   node.classList.add('link');node.title=address;node.dataset.address=address;node.dataset.pos=pos;
   node.tabIndex=0;node.setAttribute('role','button');
   links.push({pos,text:node.textContent||address,address});
 }
 function backLink(id,pos){
   const a=el('a','snapback','↗');
   if(!/^\d+$/.test(id)){problem(pos,'Ожидается номер сообщения');return el('span','missing',id)}
   link(a,'https://4pda.to/forum/index.php?act=findpost&pid='+id,pos);
   a.title='Перейти к сообщению';a.setAttribute('aria-label','Ссылка на сообщение '+id);return a
 }
 function quoteTitle(arg,attrs,pos){
   const head=el('div','boxtitle','Цитата');
   let text=decoded(arg),post;const meta=Object.create(null);
   if(attrs){

     for(const a of attrs.matchAll(/(?:^|\s)(name|date|post)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+))/gi)){
       meta[a[1].toLowerCase()]=decoded(a[2]??a[3]??a[4])
     }
     text=[meta.name,meta.date].filter(Boolean).join(' @ ');post=meta.post;
     if(!meta.name)problem(pos,'В цитате не указано имя автора')
   }
   if(arg)meta.name=decoded(arg);
   quotes.push({pos,meta,body:last});
   if(text||post){head.append(' ('+text);if(post)head.append(' ',backLink(post,pos));head.append(')')}
   return head
 }
 function close(){
   const t=stack.pop();
   if(['spoiler','quote','hide','list','cur'].includes(t.tag)&&m?.[2].toLowerCase()===t.tag)
     blocks.push({start:t.pos,end:last,label:t.arg||t.tag});
   if(t.tag==='spoiler')parts[+t.node.parentElement.dataset.index].end=last;
   if(t.quote){
     t.quote.end=last;
     if(t.node.textContent.length>600||t.node.querySelector('.quote,.code'))problem(t.pos,'Проверьте объём цитаты. Оставьте только нужную фразу.',true)
   }
   if(t.nested && t.nested.url && m && m[0].toLowerCase()==='[/url]' && t.tag==='url' && !source.slice(t.inner,t.nested.pos).includes('[')){
     let boundary=t.nested.pos;
     while(boundary>t.inner&&/\s/.test(source[boundary-1]))boundary--;
     if(boundary>t.inner)t.nested.fix={from:boundary,to:last,value:'[/url]'+source.slice(boundary,m.index)}
   }
   if(t.tag==='url'||t.tag==='email'){
     const address=(t.arg?decoded(t.arg):t.node.textContent).trim();
     if(t.tag==='email'){
       if(!/^[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+$/.test(address))problem(t.pos,'Проверьте адрес почты');
       link(t.node,'mailto:'+address,t.pos);return
     }
     const target=address.startsWith('//')?'https:'+address:address;
     link(t.node,target,t.pos);
     if(!webAddress(target))problem(t.pos,'Проверьте веб-адрес. Для якоря 4PDA нужна полная ссылка с параметром anchor')
   }
 }
 let last=0,m,count=0;
 while((m=tag.exec(source))){
   const gap=source.slice(last,m.index);
   if(!(cur().tag==='list'&&!gap.trim()))append(gap,last);
   const [raw,ending,n,a,attrs]=m, key=n.toLowerCase(),arg=clean(a),pos=m.index;
   last=tag.lastIndex;
   if(++count>14000||stack.length>85){problem(pos,'Слишком много тегов или уровней вложенности');last=pos;break}
   if(attrs&&key!=='quote'){problem(pos,'Неизвестный формат '+raw);append(raw,pos);continue}
   if(ending){
     if(key==='list'&&cur().tag==='*')close();
     const match=stack.map(x=>x.tag).lastIndexOf(key);
     if(match<1){problem(pos,'Лишний тег '+raw);append(raw,pos);continue}
     while(stack.length-1>match){problem(cur().pos,'Не закрыт ['+cur().tag+'] перед '+raw);close()}
     close();continue
   }
   if(key==='attachment'){
     const id=arg.split(':')[0],item=files.find(x=>x.id===id);
     attachments.push({id,pos,end:last});
     if(item){
       const slot=el('span','localFile',item.name);slot.dataset.asset=item.key;cur().node.append(slot);
       if(!/^\d+$/.test(id))problem(pos,'Нет номера на форуме у файла '+item.name);
       continue
     }
     {cur().node.append(el('span','missing','Вложение · '+arg));problem(pos,'Нет локальной копии вложения '+id)}
     continue
   }
   if(['code','img','anchor','snapback'].includes(key)){
     const re=new RegExp('\\[/'+key+'\\]','ig');re.lastIndex=last;
     const bodyPos=last,end=re.exec(source),body=source.slice(last,end?end.index:source.length);
     if(!end)problem(pos,'Не закрыт '+raw);
     last=tag.lastIndex=end?re.lastIndex:source.length;
     if(key==='anchor'){
       const name=decoded(body).trim(),mark=el('a','anchor','ˇ');mark.title=name;
       if(!name||/\s/.test(name))problem(pos,'Имя якоря должно быть непустым и без пробелов');
       else if(anchors.has(name))problem(pos,'Повтор якоря '+name);
       else anchors.set(name,{node:mark,pos});
       cur().node.append(mark)
     }else if(key==='snapback'){
       cur().node.append(backLink(body.trim(),pos))
     }else if(key==='img'){
       let item=el('span','missing','Внешнее изображение');item.title=body;cur().node.append(item);
       problem(pos,'Внешняя картинка не загружается в автономном режиме')
     }else{
       if(end)blocks.push({start:pos,end:last,label:arg||'code'});
       const b=el('div','box code'),title=el('button','boxtitle',arg?' ('+decoded(arg)+')':'');
       title.setAttribute('aria-expanded','false');title.setAttribute('aria-label','Код '+decoded(arg));
       title.onclick=()=>title.setAttribute('aria-expanded',String(b.classList.toggle('large')));
       const pre=el('pre','block',body.replace(/^\n/,''));
       if(pre.firstChild)positions.set(pre.firstChild,{offset:bodyPos+Number(body.startsWith('\n')),raw:pre.textContent,literal:true});
       b.append(title,pre);cur().node.append(b)
     }
     continue
   }
   if(key==='*'){
     if(cur().tag==='*')close();
     if(cur().tag!=='list'){problem(pos,'Маркер вне списка');append(raw,pos);continue}
     const li=el('li');cur().node.append(li);stack.push({node:li,tag:'*',pos});continue
   }

   if(!Object.hasOwn(names,key)){problem(pos,'Неизвестный тег '+raw);append(raw,pos);continue}
   if(key==='url'||key==='email'){
     const outer=stack.findLast(t=>t.tag==='url'||t.tag==='email');
     if(outer&&!outer.nested){outer.nested=problem(pos,'Вложенная ссылка. Проверьте, где заканчивается предыдущая ссылка.');outer.nested.url=key==='url'}
   }
   let node=el(key==='list'&&arg?'ol':names[key]);
   cur().node.append(node);
   switch(key){
     case 'list':
       if(arg&&/^[1IiAa]$/.test(arg))node.type=arg;
       else if(arg)problem(pos,'Варианты нумерации списка: 1, I, i, A, a');
       break;
     case 'left':case 'center':case 'right':case 'justify':node.style.textAlign=key;break;
     case 'color':case 'background':
       if(/^(#[a-f\d]{3,8}|[a-z]{1,25}|rgba?\([\d, .%]+\))$/i.test(arg)&&CSS.supports('color',arg))node.style[key==='color'?'color':'backgroundColor']=arg;
       else problem(pos,'Неизвестный цвет');break;
     case 'font':if(/^[\p{L}\d -]{1,55}$/u.test(arg))node.style.fontFamily=arg;else problem(pos,'Проверьте название шрифта');break;
     case 'offtop':node.className='off';break;
     case 'size':
       if(/^[1-9]\d*$/.test(arg)){node.style.fontSize=[0,8,10,12,14,18,24,36][Math.min(7,Number(arg))]+'pt';node.style.lineHeight='1'}
       else problem(pos,'Размер должен быть от 1 до 7');break;
     case 'spoiler':{
       const title=decoded(arg);
       const k=String(parts.length);node.dataset.index=k;node.open=opened.has(k);
       const summary=el('summary','',title);if(summary.firstChild)positions.set(summary.firstChild,{offset:pos+raw.indexOf(arg),raw:arg});summary.title='Открыть или закрыть. С Ctrl или ⌘ раскрыть все';node.append(summary);
       parts.push({text:title||'Спойлер',pos,node});const content=el('div','block');node.append(content);node=content;break
     }
     case 'cur':case 'quote':case 'hide':{
       node.className='box '+key;
       if(key==='hide'){
         if(arg&&!/^\d+$/.test(arg))problem(pos,'В HIDE укажите число сообщений');
         const title=el('div','boxtitle','Скрытый текст');
         title.title=arg?'Для участников с числом полезных сообщений от '+arg:'Для зарегистрированных участников';
         node.append(title);
       }else node.append(key==='cur'?el('div','boxtitle','K'):quoteTitle(arg,attrs,pos));
       const inside=el('div','block');node.append(inside);node=inside;break
     }
   }
   if(['quote','hide','spoiler','cur'].includes(key)&&source[last]==='\n')tag.lastIndex=++last;
   stack.push({node,tag:key,arg,pos,inner:last,quote:key==='quote'?quotes.at(-1):null})
 }
 append(source.slice(last),last);
 while(stack.length>1){if(cur().tag!=='*')problem(cur().pos,'Не закрыт ['+cur().tag+']');close()}
 for(const f of files)if(!attachments.some(a=>a.id===f.id))problem(0,'Файл не вставлен в текст: '+f.name,true);
 return {root,source,blocks,issues,parts,links,positions,anchors,quotes,attachments}
}
function encode1251(text){
 const map=new Map(Array.from(new TextDecoder('windows-1251').decode(Uint8Array.from({length:256},(_,i)=>i)),(v,i)=>[v,i]));
 const bytes=Uint8Array.from(Array.from(text,c=>{
   if(!map.has(c)||c==='\ufffd')throw Error('Символ '+c+' нельзя записать в Windows-1251. Выберите UTF-8.');
   return map.get(c)
 }));
 if(new TextDecoder('windows-1251').decode(bytes)!==text)throw Error('Сохраните в UTF-8 без потери символов');
 return bytes
}
function difference(a,b){
 const from=a.split('\n'),to=b.split('\n'),result=[];
 let i=0,j=0,old=from.length,n=to.length;
 while(i<old&&i<n&&from[i]===to[i]){i++;j++}
 while(old>i&&n>j&&from[old-1]===to[n-1]){old--;n--}
 const x=i,y=j;
 const rows=old-x,cols=n-y;
 const lcs=rows*cols<=1500000&&rows&&cols?Array.from({length:rows+1},()=>new Uint32Array(cols+1)):null;
 if(lcs)for(let p=rows-1;p>=0;p--)for(let q=cols-1;q>=0;q--)
   lcs[p][q]=from[x+p]===to[y+q]?1+lcs[p+1][q+1]:Math.max(lcs[p+1][q],lcs[p][q+1]);
 while(i<old||j<n){
   if(i<old&&j<n&&from[i]===to[j]){i++;j++;continue}
   if(i<old&&(j>=n||!lcs||lcs[i-x+1][j-y]>=lcs[i-x][j-y+1])){
     result.push({type:'del',line:i+1,target:j,text:from[i++]})
   }else{result.push({type:'add',line:j+1,target:j,origin:i,text:to[j++]})}
 }
 return result
}
