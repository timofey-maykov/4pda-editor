'use strict';
const ink=document.getElementById('ink'),gutter=document.getElementById('gutter'),compact=document.getElementById('compact');
let eagerRender=0,lines=[],mapped=[],folds=new Set(),painted=null,measuring=0,scrollJob=0,mutedUntil=0;
const enabled=()=>activeMode==='split'&&view==='draft'&&$('sync').getAttribute('aria-pressed')==='true'&&compact.hidden;
function pauseSync(){mutedUntil=performance.now()+100;cancelAnimationFrame(scrollJob)}
function indexPreview(){
 mapped=[];CSS.highlights.delete('origin');if($('post').hidden)return;
 const walker=document.createTreeWalker($('post'),NodeFilter.SHOW_TEXT);
 for(let node=walker.nextNode();node;node=walker.nextNode()){
   const info=result.positions.get(node);if(info)mapped.push({node,...info})
 }
 mapped.sort((a,b)=>a.offset-b.offset);
 if(document.activeElement===field&&!previewPick&&field.selectionEnd>field.selectionStart)previewRange()
}
function syntax(node,text){
 let last=0;
 for(const m of text.matchAll(/\[\/?(?:[a-z][\w-]*|\*)(?:[= \t][^\]\n]*)?\]/gi)){
   node.append(text.slice(last,m.index),el('span','syntaxTag',m[0]));last=m.index+m[0].length
 }
 node.append(text.slice(last))
}
function lineMarker(n){
 const marker=el('span','number');
 marker.append(el('span','digits',n));return marker
}
function paintSource(){
 if(painted===field.value){if(lines.length){ink.hidden=false;field.classList.remove('plainText')}measureLines();return}
 painted=field.value;ink.replaceChildren();gutter.replaceChildren();lines=[];
 let offset=0;
 const byLine=[...result.blocks].sort((a,b)=>a.start-b.start);let next=0;
 const sheet=document.createDocumentFragment(),nums=document.createDocumentFragment();
 const raw=painted.split('\n');
 // Avoid a layout node per blank line when opening exceptionally long logs.
 const big=raw.length>12000;
 ink.hidden=big;field.classList.toggle('plainText',big);gutter.hidden=big;
 if(big)return;
 for(const [i,text] of raw.entries()){
   const row=el('div','sourceLine');syntax(row,text);if(!text)row.append('\u200b');
   const line={row,offset,end:offset+text.length},num=lineMarker(i+1);
   while(byLine[next]?.start<=line.end){
     const b=byLine[next++];
     if(!line.block)line.block=b
   }
   if(line.block){
     const btn=action('−',()=>fold(line.block),'fold');btn.title='Свернуть '+line.block.label;
     btn.setAttribute('aria-label','Свернуть блок в строке '+(i+1));num.append(btn)
   }
   line.num=num;lines.push(line);sheet.append(row);nums.append(num);offset+=text.length+1
 }
 ink.append(sheet);gutter.append(nums);measureLines()
}
function measureLines(){
 cancelAnimationFrame(measuring);
 if(!field.clientWidth||!lines.length)return;
 if(!$('mirror').hidden)$('mirror').style.width=field.clientWidth+'px';
 ink.style.width=field.clientWidth+'px';ink.scrollTop=field.scrollTop;
 measuring=requestAnimationFrame(()=>{
   const heights=lines.map(l=>l.row.offsetTop);
   lines.forEach((l,i)=>{l.y=heights[i];l.num.style.top=heights[i]+'px'});
   gutter.style.setProperty('--sy',-field.scrollTop+'px');
 })
}
function unfold(){
 if(compact.hidden)return;
 compact.hidden=true;compact.replaceChildren();folds.clear();
}
function fold(block){
 const initial=compact.hidden,top=initial?field.scrollTop:compact.scrollTop;
 if(folds.has(block.start))folds.delete(block.start);else folds.add(block.start);
 if(!folds.size){unfold();return}
 compact.hidden=false;compact.replaceChildren();
 const sorted=[...result.blocks].sort((a,b)=>a.start-b.start);
 let until=-1;
 for(const [i,l] of lines.entries()){
   if(l.end<until)continue;
   const row=el('div','compactRow'),body=el('span','codeText');
   row.append(lineMarker(i+1),body);
   let at=Math.max(l.offset,until);
   for(const b of sorted){
     if(b.start<at)continue;if(b.start>l.end)break;
     if(!folds.has(b.start))continue;
     syntax(body,field.value.slice(at,b.start));
     const badge=action('＋ '+b.label+' · '+field.value.slice(b.start,b.end).split('\n').length+' стр.',()=>fold(b),'folded');
     body.append(badge);until=at=b.end
   }
   if(at<=l.end)syntax(body,field.value.slice(at,l.end));
   if(l.block&&!folds.has(l.block.start)&&l.block.start>=Math.max(0,l.offset))
     row.firstChild.append(action('−',()=>fold(l.block),'fold'));
   body.tabIndex=0;body.title='Открыть строку для редактирования';
   body.onclick=e=>{if(!e.target.closest('button')&&window.getSelection().isCollapsed)locate(l.offset)};
   body.onkeydown=e=>{if(e.key==='Enter'&&e.target===body)locate(l.offset)};
   compact.append(row)
 }
 compact.scrollTop=top;
}
function displayIndex(info,pos){
 const raw=info.raw,limit=Math.max(0,Math.min(pos-info.offset,raw.length));
 if(info.literal||!raw.includes('&'))return limit;
 return decoded(raw.slice(0,limit)).length
}
function previewRange(){
 CSS.highlights.delete('origin');
 if(activeMode!=='split'||view!=='draft'||!compact.hidden||result.source!==field.value||document.activeElement!==field||previewPick)return;
 let {start,end}=selectionRange();
 if(start===end){
   const text=field.value;
   if(!text.length)return;
   const lo=Math.max(0,start-80),sub=text.slice(lo,start+80),w=new Intl.Segmenter('ru',{granularity:'word'}).segment(sub).containing(Math.min(start-lo,sub.length-1));
   if(!w||!w.segment.trim())return;
   start=lo+w.index;end=start+w.segment.length
 }
 const h=new Highlight();let first;
 for(const info of mapped){
   if(info.offset>=end)break;if(info.offset+info.raw.length<=start)continue;
   const a=displayIndex(info,start),b=displayIndex(info,end);
   if(a>=b||b>info.node.length)continue;
   const range=new Range();range.setStart(info.node,a);range.setEnd(info.node,b);
   if(!first){
     for(let n=info.node.parentElement;n;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;
     first=range
   }
   h.add(range)
 }
 if(first){
   CSS.highlights.set('origin',h);const r=first.getBoundingClientRect(),c=$('canvas'),bounds=c.getBoundingClientRect();
   if(r.top<bounds.top||r.top>bounds.bottom-20){pauseSync();c.scrollTop+=r.top-bounds.top-c.clientHeight*.32}
 }
}
function syncScroll(fromCode){
 if(!enabled()||performance.now()<mutedUntil)return;
 cancelAnimationFrame(scrollJob);
 scrollJob=requestAnimationFrame(()=>{
   if(!enabled())return;
   const c=$('canvas'),src=fromCode?field:c,dst=fromCode?c:field;
   const extent=src.scrollHeight-src.clientHeight,total=dst.scrollHeight-dst.clientHeight;
   if(extent<=0||total<=0)return;
   let target=total*src.scrollTop/extent;
   if(src.scrollTop>2&&src.scrollTop<extent-2&&mapped.length&&lines.length){
     const points=[[0,0]],base=c.getBoundingClientRect().top;
     let j=0;
     for(const m of mapped){
       while(j+1<lines.length&&lines[j+1].offset<=m.offset)j++;
       if(!lines[j].y||m.node.parentElement.closest('details:not([open]) .block'))continue;
       if(lines[j].y<=points.at(-1)[0])continue;
       const r=new Range();r.selectNodeContents(m.node);const rect=r.getClientRects()[0];if(!rect)continue;
       const y=rect.top-base+c.scrollTop;
       if(y>points.at(-1)[1])points.push([lines[j].y,y])
     }
     points.push([field.scrollHeight,c.scrollHeight]);
     const x=fromCode?0:1,pos=src.scrollTop+src.clientHeight*.3;
     const i=points.findIndex(a=>a[x]>=pos);
     if(i>0){
       const a=points[i-1],b=points[i];
       target=a[1-x]+(b[1-x]-a[1-x])*(pos-a[x])/(b[x]-a[x])-dst.clientHeight*.3
     }
   }
   dst.scrollTop=target;dst.dataset.syncTop=String(dst.scrollTop)
 })
}
function changeTheme(dark){
 document.documentElement.dataset.theme=dark?'dark':'light';
 $('theme').textContent=dark?'Светлая тема':'Тёмная тема';localStorage.setItem('theme',document.documentElement.dataset.theme)
}
function substitutions(all){
 const query=$('query').value;if(!query)return $('query').focus();
 const value=$('replacement').value;
 const rx=new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu');
 const hits=[...field.value.matchAll(rx)];
 if(!hits.length){$('found').textContent='Нет совпадений';return}
 if(all){
   if(field.value.length+hits.length*(value.length-query.length)>1000000)return notes('Слишком большой результат замены');
   reviewEdit('Заменить совпадения ('+hits.length+')',{from:0,to:field.value.length,value:field.value.replace(rx,()=>value)})
 }else{
   const match=hits.find(x=>x.index>=field.selectionStart)||hits[0];
   replaceRange(match.index,match.index+match[0].length,value);$('found').textContent='Заменено одно совпадение'
 }
}
function setLineNumbers(show){
 $('lineNumbers').setAttribute('aria-pressed',String(show));
 $('lineNumbers').title=show?'Скрыть номера строк':'Показать номера строк';
 field.closest('.typing').classList.toggle('noNumbers',!show);
 measureLines()
}
function setupAdvanced(){
 setLineNumbers(localStorage.getItem('lineNumbers')!=='false');
 $('lineNumbers').onclick=()=>{
   const show=$('lineNumbers').getAttribute('aria-pressed')!=='true';
   setLineNumbers(show);localStorage.setItem('lineNumbers',String(show))
 };
 changeTheme(localStorage.getItem('theme')==='dark');
 $('theme').onclick=()=>changeTheme(document.documentElement.dataset.theme!=='dark');
 $('sync').setAttribute('aria-pressed',String(localStorage.getItem('sync')!=='false'));
 $('sync').onclick=()=>{const value=String($('sync').getAttribute('aria-pressed')!=='true');$('sync').setAttribute('aria-pressed',value);localStorage.setItem('sync',value);if(value==='false')pauseSync()};
 $('replaceOne').onclick=()=>substitutions(false);$('replaceAll').onclick=()=>substitutions(true);
 $('replacement').onkeydown=e=>{if(e.key==='Enter')substitutions(false)};
 field.addEventListener('input',()=>{
   unfold();
   if(field.value.length>45000||eagerRender){ink.hidden=true;field.classList.add('plainText');return}
   eagerRender=requestAnimationFrame(()=>{
     eagerRender=0;
     if(result.source!==field.value){clearTimeout(timer);render(field.selectionStart)}
     else paintSource()
   })
 });
 field.addEventListener('selectionchange',previewRange);
 field.addEventListener('mouseup',previewRange);
 $('post').addEventListener('mousedown',()=>CSS.highlights.delete('origin'));
 field.addEventListener('focus',unfold);
 compact.addEventListener('keydown',e=>{if(e.key==='Escape'){unfold();field.focus()}});
 new ResizeObserver(measureLines).observe(field);
 for(const node of [field,$('canvas')])node.addEventListener('scroll',()=>{
   if(node===field){ink.scrollTop=field.scrollTop;gutter.style.setProperty('--sy',-field.scrollTop+'px')}
   const expected=Number(node.dataset.syncTop);delete node.dataset.syncTop;
   if(expected!==node.scrollTop)syncScroll(node===field)
 });
 document.addEventListener('paste',imagePaste);
}
