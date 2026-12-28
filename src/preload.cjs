const {ipcRenderer,contextBridge}=require('electron');
contextBridge.exposeInMainWorld('studio',{
 chromeLink:action=>ipcRenderer.invoke('chrome-link',action), onChrome:fn=>{
   ipcRenderer.on('from-chrome',async(_,key,packet)=>{
     let ok=false;try{ok=await fn(packet)}finally{await ipcRenderer.invoke('received',key,ok)}
   });
   return ipcRenderer.invoke('available')
 },
 backup:async options=>{const r=await ipcRenderer.invoke('create-copy',options);if(r.error)throw Error(r.error);return r},
 revealBackup:()=>ipcRenderer.invoke('show-copy'),
 help:()=>ipcRenderer.invoke('open-help'),
 direct:payload=>ipcRenderer.invoke('direct-forum',payload),
 toForum:payload=>ipcRenderer.invoke('to-forum',payload),
 pack:doc=>ipcRenderer.invoke('pack',doc),
 unpack:()=>ipcRenderer.invoke('unpack'),
 searchHistory:q=>ipcRenderer.invoke('searchHistory',q),
 snapshot:(state,label,kind)=>ipcRenderer.invoke('snapshot',state,label,kind),
 history:trash=>ipcRenderer.invoke('history',trash),
 manageVersions:(op,ids)=>ipcRenderer.invoke('manage-versions',op,ids),
 restore:id=>ipcRenderer.invoke('restore',id),
 asset:bytes=>ipcRenderer.invoke('asset',bytes),
 exportPNG:key=>ipcRenderer.invoke('export-png',key),
 readAsset:key=>ipcRenderer.invoke('readAsset',key),
 checkURL:value=>ipcRenderer.invoke('check-url',value),
 importPost:value=>ipcRenderer.invoke('import-post',value),
 picture:()=>ipcRenderer.invoke('picture'),
 init:()=>ipcRenderer.invoke('init'),
 save:(name,bytes)=>ipcRenderer.invoke('export',name,bytes),
 persist:state=>ipcRenderer.invoke('persist',state),
 openWeb:address=>ipcRenderer.invoke('open-web',address),
 copy:text=>ipcRenderer.invoke('copy',text),
 onCommand:fn=>ipcRenderer.on('command',(_,key)=>fn(key))
});
