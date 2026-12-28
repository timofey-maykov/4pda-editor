'use strict';
const symbols={
 toForum:'M8 3H2v13h13v-6M9 9l7-7M10 2h6v6',
 pin:'M10 2l6 6M11 3L6 7H3l8 8v-3l4-5M7 11l-5 5',
 folder:'M2 15V3h5l2 2h6v3M2 15l2-7h13l-2 7Z',
 down:'M9 2v9m-4-4 4 4 4-4M2 12v3h14v-3',
 copy:'M6 6h9v10H6zM3 12H2V2h9v1',
 split:'M1.5 3h15v12h-15zM8 3v12',
 pen:'m3 11 9-9 4 4-9 9-5 1zM10 5l3 3',
 eye:'M1 9Q9-2 17 9Q9 20 1 9Zm11 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 diff:'M2 5h13l-3-3M16 13H3l3 3',
 list:'M2 4h1m3 0h10M2 9h1m3 0h10M2 14h1m3 0h10',
 history:'M2 3v5h5M2 8a7 7 0 1 1 1.5 6M9 5v4l3 2',
 desktop:'M1.5 2.5h15v10h-15ZM9 13v3m-3 0h6',
 phone:'M5 1.5h8v15H5ZM8 14h2',
 url:'m7 6-1 0-4 4a4 4 0 0 0 6 6l3-3M11 12l1 0 4-4a4 4 0 0 0-6-6L7 5M6 12l6-6',
 search:'M13 7.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 1 1 11 0M12 12l4 4',
 quote:'M3 8h4v5H2V8q0-4 5-5M12 8h4v5h-5V8q0-4 5-5',
 spoiler:'M2 3h14v12H2zM5 9h8M9 5v8',
 plain:'M2 3h14v12H2zM5 9h8',
 hide:'M2 8h14v8H2zM5 8V5a4 4 0 0 1 8 0v3m-4 3v2',
 code:'M5 5L1 9l4 4M13 5l4 4-4 4M11 3 7 15',
 undo:'M2 9V3m0 6h6M2 9C4 0 17 1 16 10q-1 6-10 5',
 redo:'M16 9V3m0 6h-6M16 9C14 0 1 1 2 10q1 6 10 5'
};
function symbol(name){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 for(const [k,v] of Object.entries({viewBox:'0 0 18 18',fill:'none',stroke:'currentColor','stroke-width':1.65,'stroke-linejoin':'round','stroke-linecap':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
 path.setAttribute('d',symbols[name]);svg.append(path);return svg
}
for(const button of document.querySelectorAll('button[data-icon]'))if(symbols[button.dataset.icon])button.prepend(symbol(button.dataset.icon));
