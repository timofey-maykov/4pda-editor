'use strict';
const by=id=>document.getElementById(id),field=by('q'),article=by('article'),nav=by('topics');
const get=id=>guide.find(x=>x.id===id);
const node=(tag,text='',cls='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n};
let page='start',cursor=-1,trail=[];
const mac=navigator.platform.startsWith('Mac');
const theme=()=>document.documentElement.dataset.theme=localStorage.getItem('theme')==='dark'?'dark':'light';
theme();window.addEventListener('storage',theme);
by('lookup').prepend(symbol('search'));by('hint').textContent=mac?'⌘ F':'Ctrl F';
function rich(n,text){
 text.split('*').forEach((part,i)=>n.append(i%2?node('strong',part):part));return n
}
function link(target,cls='',label){
 const item=get(target),b=node('button','',cls);b.dataset.go=target;
 if(!cls||cls==='route')b.append(symbol(item.icon));
 b.append(node('span',label||item.title));b.onclick=()=>go(target);return b
}
let currentGroup='';
for(const item of guide){
 if(item.group!==currentGroup){currentGroup=item.group;nav.append(node('h2',currentGroup))}
 nav.append(link(item.id))
}
function menu(open){
 document.body.classList.toggle('open',open);by('menu').setAttribute('aria-expanded',String(open))
}
function render(id){
 const item=get(id);article.dataset.page=id;article.replaceChildren(node('div',item.group||'4PDA Редактор','crumb'),node('h1',item.question),rich(node('p','','lead'),item.lead));
 if(id==='start'){
   for(const [to,label,desc] of [
     ['open','Поправить пост или шапку','Открыть по ссылке, сохранить копию и проверить результат'],
     ['reply','Написать ответ','Взять фразу из поста и ответить с цитатой'],
     ['recover','Вернуть черновик','Если закрыл вкладку, удалил её или потерял часть текста']
   ]){
     const b=link(to,'route','');const wrap=b.querySelector('span');
     wrap.replaceChildren(node('b',label),node('small',desc));article.append(b)
   }
   article.append(node('h2','Что увидят на форуме?'),rich(node('p'),'*Локально* оставляет текст на компьютере. В режиме *Как на 4PDA* форум обрабатывает черновик, но пост остаётся прежним до подтверждения сохранения'))
 }
 if(item.flow){
   const f=node('div','','flow');
   for(const word of item.flow.split('|')){if(f.childNodes.length)f.append(node('i','→'));f.append(node('span',word))}
   article.append(f)
 }
 if(item.steps.length){const list=node('ol');for(const step of item.steps)list.append(rich(node('li'),step));article.append(list)}
 if(item.code)article.append(node('pre',item.code));
 if(item.note)article.append(rich(node('p','','note'),item.note));
 const related=node('div','','related');related.append(node('h2',id==='start'?'Быстрые переходы':'Ещё по теме'));
 for(const target of id==='start'?['online','backup','shot','keys']:item.more)related.append(link(target,'next',get(target).question));
 article.append(related);
 by('notice').textContent=item.question
}
const norm=s=>s.toLowerCase().replaceAll('ё','е').replaceAll('4пда','4pda').replace(/[^\p{L}\d]+/gu,' ').trim();
const tokens=s=>norm(s).split(' ').filter(t=>t.length>1&&!['как','что','где','для','мне','это','или','на','при','почему','из','по','сделать','создать','сделаю','могу','хочу','можно','нужно','мои','мой','тут','там','этот'].includes(t));
function results(query){
 const terms=tokens(query),parts=terms.length?terms:[norm(query)];
 const found=[];
 for(const a of guide){
   const title=norm(a.title+' '+a.question),tags=norm(a.keys);
   const lines=[a.lead,a.flow,...a.steps,a.note,a.code||''].map(x=>x.replaceAll('*','').replaceAll('|',' → '));
   const text=norm(lines.join(' '));
   const score=parts.map(t=>{
     const stem=t.length>=5?t.replace(/(ая|ую|ой|ые|ии|ию|ов|ить|ать|а|и|у|ы|е)$/u,''):t;
     return title.includes(t)?10:tags.includes(t)?8:title.includes(stem)||tags.includes(stem)?5:text.includes(stem)?2:0
   });
   if(!score.every(Boolean))continue;
   const rank=score.reduce((x,y)=>x+y,0)+(title.includes(norm(query))?35:tags.includes(norm(query))?25:0);
   const line=lines.find(l=>parts.every(t=>norm(l).includes(t)))||lines.find(l=>parts.some(t=>norm(l).includes(t)))||a.lead;
   found.push({a,rank,line})
 }
 article.dataset.page='results';article.replaceChildren(node('div','Поиск по справке','crumb'),node('h1',found.length?'Найдено разделов · '+found.length:'Ничего не нашлось'));
 by('notice').textContent=article.querySelector('h1').textContent;
 if(!found.length){
   const p=node('p','Попробуй одно слово, например вкладка, скрин или ссылка. Можно сразу открыть нужный раздел ниже');p.id='empty';article.append(p);
   for(const id of ['start','open','recover','shot'])article.append(link(id,'next',get(id).question))
 }
 function marked(tag,line){
   const n=node(tag);
   for(const word of line.split(/([\p{L}\d]+)/gu))n.append(parts.some(t=>t&&norm(word).includes(t))?node('mark',word):word);
   return n
 }
 for(const {a,line} of found.sort((a,b)=>b.rank-a.rank)){
   const btn=link(a.id,'result'),wrap=btn.querySelector('span');wrap.replaceChildren(marked('b',a.question),marked('small',line));article.append(btn)
 }
}
function viewState(){
 const state=trail[cursor];page=state.id;field.value=state.query;menu(false);
 if(state.query.trim())results(state.query);else render(page);
 for(const b of nav.querySelectorAll('button')){
   if(!state.query.trim()&&b.dataset.go===page){b.setAttribute('aria-current','page');b.scrollIntoView({block:'nearest'})}
   else b.removeAttribute('aria-current')
 }
 by('back').disabled=cursor<=0;by('forward').disabled=cursor===trail.length-1;
 by('content').scrollTop=state.scroll||0
}
function go(id,query=''){
 if(!get(id))return;
 const last=trail[cursor];
 if(last)last.scroll=by('content').scrollTop;
 if(!(query&&last?.query)&&!(last?.id===id&&last.query===query)){
   trail.splice(cursor+1);cursor++
 }
 trail[cursor]={id,query};viewState();
 if(!query&&document.activeElement!==field)article.focus({preventScroll:true})
}
function move(byN){
 if(!trail[cursor+byN])return;
 trail[cursor].scroll=by('content').scrollTop;cursor+=byN;viewState();
 if(field.value)field.focus();else article.focus({preventScroll:true})
}
field.oninput=()=>go(page,field.value);
field.onkeydown=e=>{
 if(e.key==='Enter')article.querySelector('.result')?.click();
 if(e.key==='Escape'){e.preventDefault();go(page);field.focus()}
};
by('home').onclick=()=>go('start');by('back').onclick=()=>move(-1);by('forward').onclick=()=>move(1);
by('menu').onclick=()=>menu(!document.body.classList.contains('open'));
document.addEventListener('keydown',e=>{
 if((e.ctrlKey||e.metaKey)&&e.code==='KeyF'){e.preventDefault();field.focus();field.select()}
 if(e.altKey&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();move(e.key==='ArrowLeft'?-1:1)}
 if(e.key==='Escape')menu(false)
});
go('start');field.focus()
