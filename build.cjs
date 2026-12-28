'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const esbuild = require('esbuild');
const {name, productName, version, description, main} = require('./package.json');
const manifest = require('./chrome-extension/manifest.json');

const platform = process.argv[2] || process.platform;
const arch = process.argv[3] || process.arch;
const targets = {darwin: 'icns', linux: 'png', win32: 'ico'};
if (!Object.hasOwn(targets, platform) || !['arm64','x64'].includes(arch)) {
  throw Error('Usage: npm run build -- [darwin|linux|win32] [arm64|x64]');
}
if (platform === 'darwin' && process.platform !== 'darwin') {
  throw Error('Mac packages require codesign on macOS.');
}
process.chdir(__dirname);
const out = path.resolve('dist');
const stage = path.join(out, 'stage');
const extension = path.join(out, '4PDA-Editor-Chrome');

function prepare() {
  for (const dir of [stage, extension]) {
    fs.rmSync(dir, {recursive:true, force:true});
    fs.mkdirSync(dir, {recursive:true});
  }
  fs.mkdirSync(path.join(stage,'src'));
  fs.copyFileSync('assets/icon.png', path.join(stage,'icon.png'));
  fs.writeFileSync(path.join(stage,'package.json'), JSON.stringify({name,productName,version,description,main}));
  for (const file of fs.readdirSync('src')) {
    if (!/^[a-z][a-z0-9-]*\.(?:html|css|js|cjs)$/i.test(file)) continue;
    const src = path.join('src',file);
    if (!fs.lstatSync(src).isFile()) continue;
    let text = fs.readFileSync(src,'utf8');
    if (!file.endsWith('.html')) {
      text = esbuild.transformSync(text, {
        loader:file.endsWith('.css')?'css':'js',target:'es2023',
        minify:true,charset:'utf8',legalComments:'none'
      }).code;
    }
    fs.writeFileSync(path.join(stage,src),text);
  }
  for (const file of ['background.js','forum.js']) {
    const text = fs.readFileSync(path.join('chrome-extension',file),'utf8');
    const js = esbuild.transformSync(text,{target:'chrome110',charset:'utf8',minify:true,legalComments:'none'}).code;
    fs.writeFileSync(path.join(extension,file),js);
  }
  fs.writeFileSync(path.join(extension,'manifest.json'),JSON.stringify({...manifest,version},null,2));
  fs.copyFileSync('chrome-extension/icon.png',path.join(extension,'icon.png'));
}

function buildBridge() {
  const id = crypto.createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex')
    .slice(0,32).replace(/./g,c=>String.fromCharCode(97+parseInt(c,16)));
  const origin = 'chrome-extension://'+id+'/';
  if (!fs.readFileSync('src/inbound.cjs','utf8').includes(origin)) throw Error('Unexpected Chrome extension ID');
  const file = platform==='win32'?'editor-bridge.exe':'editor-bridge';
  const bin = path.join(out,'host',platform+'-'+arch,file);
  fs.mkdirSync(path.dirname(bin),{recursive:true});
  execFileSync('go',['build','-trimpath','-buildvcs=false','-ldflags','-s -w -X main.origin='+origin,'-o',bin,'native.go'],{
    cwd:'bridge',stdio:'inherit',
    env:{...process.env,CGO_ENABLED:'0',GOOS:platform==='win32'?'windows':platform,GOARCH:arch==='x64'?'amd64':arch}
  });
  return bin;
}

async function build() {
  prepare();
  const bridge = buildBridge();
  const {packager} = await import('@electron/packager');
  const [dir] = await packager({
    dir:stage,out,platform,arch,name:productName,appBundleId:'org.4pda-editor.desktop',
    executableName:platform==='darwin'?productName:'4PDA-Editor',
    icon:path.resolve('assets/icon.'+targets[platform]),
    electronVersion:require('electron/package.json').version,
    electronZipDir:process.env.ELECTRON_ZIP_DIR || undefined,
    overwrite:true,asar:true,prune:false,osxSign:false
  });
  const bundle = path.join(dir,productName+'.app');
  const resources = platform==='darwin'?path.join(bundle,'Contents/Resources'):path.join(dir,'resources');
  const dest = path.join(resources,path.basename(bridge));
  fs.copyFileSync(bridge,dest);
  fs.chmodSync(dest,0o755);
  if (platform==='darwin') {
    execFileSync('codesign',['--force','--sign','-',dest]);
    execFileSync('codesign',['--force','--deep','--sign','-',bundle]);
    execFileSync('codesign',['--verify','--deep','--strict',bundle]);
  }
  console.log(dir,extension);
}
build().catch(err=>{ console.error(err); process.exitCode=1 });
