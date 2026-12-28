const {app,BrowserWindow,Menu,session,dialog,ipcMain}=require('electron');
const webAddress=require('./address.js');
const path=require('node:path'), fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const entry=path.join(__dirname,'index.html');
const entryURL=pathToFileURL(entry).href;
app.setName('4PDA Редактор');
const normalData=path.join(app.getPath('appData'),'4PDAEditor');
const testing=!app.isPackaged && process.env.CURATOR_TEST==='yes';
const localDir=testing?fs.mkdtempSync(path.join(app.getPath('temp'),'curator-test-')):normalData;
app.setPath('userData',localDir);
app.commandLine.appendSwitch('disable-background-networking');
let win,editorReady=false;
if(!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance',()=>{if(win){win.restore();win.focus()}});
function openWindow(){
  if(win){win.show();return}
  win=new BrowserWindow({width:1450,height:960,minWidth:650,minHeight:460,title:'4PDA Редактор',
    backgroundColor:'#ffffff',show:false,icon:path.join(__dirname,app.isPackaged?'../icon.png':'../assets/icon.png'),
    webPreferences:{contextIsolation:true,sandbox:true,nodeIntegration:false,webviewTag:false,preload:path.join(__dirname,'preload.cjs')}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',event=>event.preventDefault());
  win.on('closed',()=>{win=null;editorReady=false});
  win.webContents.on('did-start-loading',()=>editorReady=false);
  win.once('ready-to-show',()=>win.show());
  win.loadFile(entry);
}
let helpWindow;
function openHelp(){
 if(helpWindow&&!helpWindow.isDestroyed()){
   if(helpWindow.isMinimized())helpWindow.restore();
   helpWindow.show();helpWindow.focus();return
 }
 const h=helpWindow=new BrowserWindow({width:1030,height:780,minWidth:375,minHeight:440,show:false,
   title:'Справка · 4PDA Редактор',autoHideMenuBar:true,
   webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,webviewTag:false}});
 h.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 h.webContents.on('will-navigate',e=>e.preventDefault());
 h.webContents.on('before-input-event',(e,key)=>{
   if(key.type!=='keyDown'||key.shift||key.alt||!(key.meta||key.control))return;
   if(key.code==='KeyW'){e.preventDefault();h.close()}
   if(key.code==='KeyF'){e.preventDefault();h.webContents.executeJavaScript('document.getElementById("q").select()')}
 });
 h.once('closed',()=>{helpWindow=null});
 h.once('ready-to-show',()=>h.show());
 h.loadFile(path.join(__dirname,'help.html'))
}
function local(name,fn){
 ipcMain.handle(name,(e,...args)=>{
   if(e.sender!==win?.webContents || e.senderFrame!==win.webContents.mainFrame || e.senderFrame.url!==entryURL) throw Error('Недоступно');
   return fn(...args);
 });
}
function send(cmd){if(win?.isFocused())win.webContents.send('command',cmd)}
app.whenReady().then(()=>{
  const dir=app.getPath('userData');
  local('open-help',openHelp);
  const forum=require('./forum.cjs').createForum(()=>win);
  local('direct-forum',packet=>packet?.op==='capture'?{error:'invalid'}:forum(packet));
  const copies=require('./copies.cjs').init({parent:()=>win,readAsset,dir,forum});
  local('create-copy',async options=>{try{return await copies.create(options)}catch(e){return {error:e.message}}});
  local('show-copy',copies.reveal);
  const receipts=new Map();
  local('to-forum',payload=>require('./inbound.cjs').toForum(dir,payload));
  local('available',()=>{editorReady=true});
  local('received',(key,ok)=>receipts.get(key)?.(ok===true));
  local('chrome-link',action=>require('./inbound.cjs').manage(action));{
    require('./inbound.cjs').start(dir,app,async packet=>{
      if(!win)openWindow();
      for(let i=0;i<100&&!editorReady;i++)await new Promise(r=>setTimeout(r,75));
      if(!win||!editorReady||receipts.size)return false;
      if(win.isMinimized())win.restore();win.show();win.focus();
      return new Promise(resolve=>{
        const key=require('node:crypto').randomUUID();
        const timer=setTimeout(()=>{receipts.delete(key);resolve(false)},6500);
        receipts.set(key,ok=>{clearTimeout(timer);receipts.delete(key);resolve(ok)});
        win.webContents.send('from-chrome',key,packet)
      })
    })
  }
  const history=require('./history.cjs').createHistory(dir);
  app.on('before-quit',()=>{try{history.flush()}catch(e){console.error(e.code)}});
  const sessionLocal=session.defaultSession;
  sessionLocal.setPermissionRequestHandler((wc,p,cb)=>cb(false));
  sessionLocal.setPermissionCheckHandler(()=>false);
  sessionLocal.webRequest.onBeforeRequest((d,done)=>done({cancel:!['file:','data:','devtools:'].includes(new URL(d.url).protocol)}));
  local('init',()=>{
    const sample={name:'Сообщение',base:'[b]Заголовок[/b]\n\n[spoiler=Описание]Текст сообщения[/spoiler]'};
    const initial=history.init();
    if(Array.isArray(initial.state?.recent))initial.state.recent=initial.state.recent.filter(r=>typeof r?.id==='string'&&/^\d{13}-[0-9a-f]{12}$/.test(r.id)&&fs.existsSync(getFile(r.id)));
    return {sample,...initial};
  });
  // Assets are private, immutable and shared across snapshots. Never trust a renderer path.
  const assets=path.join(dir,'attachments');
  function writeAsset(bytes){
    if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>8*1024*1024)throw Error('Размер файла');
    const key=require('node:crypto').createHash('sha256').update(bytes).digest('hex');
    fs.mkdirSync(assets,{recursive:true,mode:0o700});
    const dest=path.join(assets,key);
    if(!fs.existsSync(dest)){
      fs.writeFileSync(dest+'.tmp',bytes,{mode:0o600,flush:true});fs.renameSync(dest+'.tmp',dest)
    }
    return key
  }
  local('asset',writeAsset);
  function readAsset(key){
    if(typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key))throw Error('Неверный файл');
    const file=path.join(assets,key),st=fs.lstatSync(file);
    if(!st.isFile()||st.size>8*1024*1024)throw Error('Размер файла');
    const bytes=fs.readFileSync(file);
    if(require('node:crypto').createHash('sha256').update(bytes).digest('hex')!==key)throw Error('Файл изменён');
    return bytes
  }
  const portable=require('./portable.cjs');
  const archiveFilter=[{name:'4PDA Редактор',extensions:['4pda']}];
  local('pack',async doc=>{
    const bytes=portable.pack(doc,readAsset,dir);
    const pick=await dialog.showSaveDialog(win,{title:'Сохранить архив',defaultPath:'Черновик.4pda',filters:archiveFilter});
    if(pick.canceled)return false;
    const temp=pick.filePath+'.'+require('node:crypto').randomUUID()+'.tmp';
    try{fs.writeFileSync(temp,bytes,{mode:0o600,flag:'wx',flush:true});fs.renameSync(temp,pick.filePath)}
    finally{if(fs.existsSync(temp))fs.unlinkSync(temp)}
    return true
  });
  local('unpack',async()=>{
    const pick=await dialog.showOpenDialog(win,{title:'Открыть архив',filters:archiveFilter,properties:['openFile']});
    if(pick.canceled)return null;
    const f=pick.filePaths[0],st=fs.lstatSync(f);
    if(!st.isFile()||st.size>48*1024*1024)throw Error('Размер архива');
    return portable.unpack(fs.readFileSync(f),writeAsset)
  });
  local('readAsset',readAsset);
  local('export-png',async key=>{
    const bytes=readAsset(key);
    if(!bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))throw Error('Требуется PNG');
    const pick=await dialog.showSaveDialog(win,{title:'Сохранить снимок',defaultPath:'Снимок-'+key.slice(0,6)+'.png',filters:[{name:'PNG',extensions:['png']}]});
    if(pick.canceled)return false;
    fs.writeFileSync(pick.filePath,bytes,{mode:0o600,flush:true});return true
  });
  const versions=path.join(dir,'versions'),trash=path.join(dir,'trash');
  const getFile=id=>{
    if(typeof id!=='string'||!/^\d{13}-[0-9a-f]{12}$/.test(id))throw Error('Неизвестная версия');
    const auto=path.join(history.autoDir,id+'.json');
    return fs.existsSync(auto)?auto:path.join(versions,id+'.json');
  };
  local('snapshot',(state,title,kind='saved')=>{
    if(!['saved','closed','deleted'].includes(kind)||kind==='deleted'&&state?.pinned)throw Error('Недоступно');
    if(typeof state?.text!=='string'||typeof state.base!=='string'||typeof state.name!=='string'||typeof title!=='string')throw Error('Invalid snapshot');
    const id=Date.now()+'-'+require('node:crypto').randomBytes(6).toString('hex');
    const folder=kind==='deleted'?trash:versions;
    fs.mkdirSync(folder,{recursive:true,mode:0o700});
    const dest=path.join(folder,id+'.json');
    fs.writeFileSync(dest+'.tmp',JSON.stringify({kind,name:state.name,text:state.text,base:state.base,files:state.files,origin:state.origin,named:state.named,start:state.start,end:state.end,scroll:state.scroll,preview:state.preview,opened:state.opened,title:title.slice(0,100)}),{mode:0o600,flush:true,flag:'wx'});
    fs.renameSync(dest+'.tmp',dest);
    return id;
  });
  local('history',(deleted=false)=>{
    if(!deleted)history.flush();
    const folder=deleted?trash:versions;
    const saved=fs.existsSync(folder)?fs.readdirSync(folder):[];
    const autos=new Set(deleted?[]:history.autos());
    return [...saved,...autos].filter(f=>/^\d{13}-[0-9a-f]{12}\.json$/.test(f)).sort().reverse().map(f=>{
      const id=f.slice(0,-5),auto=autos.has(f);
      try{
        const {title,name,text,kind,auto:wasAuto}=JSON.parse(fs.readFileSync(path.join(auto?history.autoDir:folder,f),'utf8'));
        const closed=kind==='closed'||kind==='deleted'||(!kind&&title?.startsWith('Закрыт · '));
        const label=!deleted&&(kind==='deleted'||wasAuto&&!auto)?'Восстановлено · '+name:title;
        return {id,title:label,name,auto,closed,length:text.length,example:text.slice(0,92)}
      }catch{return {id,auto,unreadable:true}}
    });
  });
  local('manage-versions',(op,ids)=>{
    if(!['trash','restore','purge'].includes(op)||!Array.isArray(ids)||!ids.length||
      ids.some(id=>typeof id!=='string'||!/^\d{13}-[0-9a-f]{12}$/.test(id)))throw Error('Недопустимый запрос');
    const moved=[];
    const folder=op==='trash'?trash:versions;
    if(op!=='purge')fs.mkdirSync(folder,{recursive:true,mode:0o700});
    for(const id of new Set(ids)){
      try{
        const from=op==='trash'?getFile(id):path.join(trash,id+'.json');
        const target=path.join(folder,id+'.json');
        if(!fs.lstatSync(from).isFile())continue;
        if(op==='purge')fs.unlinkSync(from);
        else{
          if(fs.existsSync(target)||op==='restore'&&fs.existsSync(getFile(id)))continue;
          // Restored autos become saved versions, outside the 60-copy rotation.
          fs.renameSync(from,target)
        }
        moved.push(id)
      }catch{/* The renderer reports partial success and refreshes the list. */}
    }
    return moved
  });
  local('searchHistory',async query=>{
    if(typeof query!=='string'||!query||query.length>512)return [];
    const hits=[],files=[...(fs.existsSync(versions)?fs.readdirSync(versions):[]),...history.autos()].sort().reverse();
    for(const f of files){
      if(!/^\d{13}-[a-f0-9]{12}\.json$/.test(f))continue;
      try{
        const id=f.slice(0,-5),v=JSON.parse(await fs.promises.readFile(getFile(id),'utf8'));
        const pos=v.text.toLowerCase().indexOf(query);
        if(pos>=0||[v.name,v.title,v.origin?.name,v.origin?.post].some(n=>n?.toLowerCase().includes(query)))hits.push({id,name:v.name,pos,snippet:v.text.slice(Math.max(pos-32,0),pos+100)});
        if(hits.length===100)break
      }catch{}
    }
    return hits
  });
  local('restore',id=>{
    const {name,base,text,files,origin,named,start,end,scroll,preview,opened}=JSON.parse(fs.readFileSync(getFile(id),'utf8'));
    if(![name,base,text].every(x=>typeof x==='string'))throw Error('Invalid snapshot');
    return {name,base,text,files,origin,named,start,end,scroll,preview,opened};
  });
  local('persist',state=>{history.persist(state);return true});
  const network=require('./network.cjs');
  local('check-url',value=>network.checkURL(value));
  local('import-post',value=>network.importPost(value));
  local('picture',()=>{
    const image=require('electron').clipboard.readImage();
    if(image.isEmpty())return null;
    if(image.getSize().width*image.getSize().height>32000000)throw Error('Изображение слишком большое');
    return image.toPNG()
  });
  local('export',async(name,bytes)=>{
    if(!(bytes instanceof Uint8Array)||bytes.length>5000000)throw Error('Размер файла');
    const safe=String(name).replace(/[^\p{L}\p{N}_ .()-]/gu,'').slice(0,96).trim()||'Сообщение';
    const pick=await dialog.showSaveDialog(win,{title:'Сохранить копию',defaultPath:safe+'.txt',filters:[{name:'BBCode',extensions:['txt','bbcode']}]});
    if(pick.canceled)return false;
    fs.writeFileSync(pick.filePath,bytes,{mode:0o600,flush:true});return true;
  });
  local('open-web',async value=>{
    const address=webAddress(value);
    if(!address||address!==value)throw Error('Проверьте веб-адрес');
    await require('electron').shell.openExternal(address);
    return true
  });
  local('copy',text=>{if(typeof text==='string')require('electron').clipboard.writeText(text)});
  const item=(label,accelerator,key)=>({label,accelerator,click:()=>send(key)});
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform==='darwin'?[{label:'4PDA Редактор',submenu:[{role:'about'},{type:'separator'},{role:'hide'},{role:'quit'}]}]:[]),
    {label:'Файл',submenu:[item('Новый черновик','CmdOrCtrl+N','newTab'),item('Открыть…','CmdOrCtrl+O','load'),item('Сохранить как…','CmdOrCtrl+S','save'),{type:'separator'},{id:'closeTab',...item('Закрыть вкладку','CmdOrCtrl+W','closeTab')},item('Вернуть закрытую вкладку','CmdOrCtrl+Shift+T','reopen'),{role:'close',label:'Закрыть окно',accelerator:'CmdOrCtrl+Shift+W'}]},
    {label:'Правка',submenu:[{role:'undo',label:'Отменить'},{role:'redo',label:'Повторить'},{type:'separator'},{role:'cut',label:'Вырезать'},{role:'copy',label:'Копировать'},{role:'paste',label:'Вставить'},{role:'selectAll',label:'Выделить всё'},item('Найти…','CmdOrCtrl+F','search'),item('Поиск по вкладкам и версиям','CmdOrCtrl+Shift+F','globalSearch')]},
    {label:'Вид',submenu:[{role:'zoomIn',label:'Увеличить'},{role:'zoomOut',label:'Уменьшить'},{role:'resetZoom',label:'Исходный размер'},{role:'togglefullscreen',label:'Полный экран'}]},
    {label:'Справка',submenu:[{id:'guide',label:'Как пользоваться',accelerator:'F1',click:openHelp}]}
  ]));
  openWindow();
});
app.on('activate',()=>{if(app.isReady())openWindow()});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});
