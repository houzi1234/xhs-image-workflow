'use strict';
// Simulate the shipped page without touching the host clipboard or opening an application.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const html=fs.readFileSync(path.join(process.env.HZ_TEST_VAULT,'00-双击开始.html'),'utf8');
function setup(url,loaded=true){
  const {window:w}=new JSDOM(html,{url:url+'/00-双击开始.html',runScripts:'outside-only'});
  const el=id=>w.document.getElementById(id);
  Object.defineProperties(el('teacher'),{complete:{value:true},naturalWidth:{value:loaded?640:0}});
  const code=w.document.querySelector('script').textContent;
  assert.ok(code.includes("location.href='obsidian://choose-vault'"));
  w.eval(code.replace("location.href='obsidian://choose-vault'","window.requested='obsidian://choose-vault'"));
  return {w,el};
}
(async()=>{
  for(const [url,expected,win] of [
    ['file:///Users/Test/My%20Notes/侯子猎人%20%23%25','/Users/Test/My Notes/侯子猎人 #%',false],
    ['file:///D:/课件%20(1)/侯子猎人图文工作台','D:\\课件 (1)\\侯子猎人图文工作台',true],
    ['file://server/共享/工作台','\\\\server\\共享\\工作台',true]
  ]){
    const {w,el}=setup(url);
    assert(!el('start').disabled);
    assert.equal(el('where').value,expected);
    assert.equal(el('mac').hidden,win);assert.equal(el('win').hidden,!win);
    assert.equal(new URL(el('again').href).searchParams.get('path'),expected+(win?'\\':'/'));
    let copied;
    w.document.execCommand=cmd=>{assert.equal(cmd,'copy');copied=el('where').value;return true};
    await el('start').onclick();assert.equal(copied,expected);
    assert.equal(w.requested,'obsidian://choose-vault');w.close();
  }
  for(const [url,loaded] of [['https://example.invalid',true],['file:///D:/临时',false],['file:///X:/a%0Ab',true]]){
    const {w,el}=setup(url,loaded);
    assert(el('start').disabled);assert(el('again').hidden);assert.match(el('result').textContent,/解压/);w.close();
  }
  const {w,el}=setup('file:///Users/Test/工作台');
  await el('start').onclick();assert(!w.requested);assert(el('fallback').open);
  assert.match(el('result').textContent,/手动复制/);
  let copied;
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async s=>{copied=s}}});
  await el('start').onclick();assert.equal(copied,'/Users/Test/工作台');assert.equal(w.requested,'obsidian://choose-vault');
  w.close();console.log('Launcher OK: macOS, Windows, UNC, missing assets, invalid paths, clipboard fallbacks');
})().catch(e=>{console.error(e);process.exitCode=1});
