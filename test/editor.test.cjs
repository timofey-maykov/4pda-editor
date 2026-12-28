const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const {pack,unpack} = require('../src/portable.cjs');
const webAddress = require('../src/address.js');
const manifest = require('../chrome-extension/manifest.json');

test('Архив сохраняет текст, исходник и вложение',()=>{
  const bytes=Buffer.from('Пример\n');
  const key=crypto.createHash('sha256').update(bytes).digest('hex');
  const doc={name:'Проверка',base:'До',text:'[b]После[/b]',files:[{id:'1',name:'demo.txt',key}]};
  const archive=pack(doc,()=>bytes);
  const restored=unpack(archive,data=>assert.deepEqual(data,bytes));
  assert.equal(restored.text,doc.text);
  assert.equal(restored.base,doc.base);
  assert.throws(()=>unpack(archive.subarray(0,16),()=>{}));
});
test('Ссылка сохраняет параметры и якорь',()=>{
  const link='https://example.org/?a=1&b=2#post';
  assert.equal(webAddress(link),link);
  assert.equal(webAddress('file:///example.txt'),null);
});
test('Регистрация Chrome привязана к этому расширению',()=>{
  const id=crypto.createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex')
    .slice(0,32).replace(/./g,c=>String.fromCharCode(97+parseInt(c,16)));
  assert.ok(fs.readFileSync(require.resolve('../src/inbound.cjs'),'utf8').includes('chrome-extension://'+id+'/'));
  assert.deepEqual(manifest.permissions,['contextMenus','nativeMessaging']);
  assert.equal(manifest.version,require('../package.json').version);
});
